import express from 'express';
import multer from 'multer';
import ExcelJS from 'exceljs';
import { query, transacao } from '../db.js';
import { exigirPerfil } from '../auth.js';
import { normalizarPlaca, placaValida, texto, TIPOS_VEICULO } from '../util.js';

export const rotasVeiculos = express.Router();

// Avarias em aberto = avarias registradas na vistoria mais recente do veículo
export async function avariasEmAberto(placa) {
  const { rows } = await query(
    `WITH ultima AS (
       SELECT id FROM vistorias WHERE placa = $1 ORDER BY concluida_em DESC LIMIT 1
     )
     SELECT a.id, coalesce(a.origem_id, a.id) AS origem_id, a.peca, a.problema, a.observacao, a.foto_id,
            a.vista, a.pos_x, a.pos_y,
            o_v.concluida_em AS registrada_em, o_u.nome AS registrada_por
       FROM avarias a
       JOIN ultima ON ultima.id = a.vistoria_id
       LEFT JOIN avarias o ON o.id = coalesce(a.origem_id, a.id)
       LEFT JOIN vistorias o_v ON o_v.id = o.vistoria_id
       LEFT JOIN usuarios o_u ON o_u.id = o_v.usuario_id
      ORDER BY a.criado_em`,
    [placa],
  );
  return rows;
}

// Placas ativas do cadastro (todos os perfis): usadas para confirmar a leitura da placa por foto
rotasVeiculos.get('/placas', async (_req, res, next) => {
  try {
    const { rows } = await query('SELECT placa FROM veiculos WHERE ativo ORDER BY placa');
    res.json(rows.map(r => r.placa));
  } catch (e) { next(e); }
});

rotasVeiculos.get('/tipos', (_req, res) => res.json(TIPOS_VEICULO));

rotasVeiculos.get('/unidades', async (_req, res, next) => {
  try {
    const { rows } = await query(
      `SELECT DISTINCT unidade FROM (
         SELECT unidade FROM veiculos UNION SELECT unidade FROM usuarios UNION SELECT unidade FROM vistorias
       ) u WHERE unidade IS NOT NULL AND unidade <> '' ORDER BY unidade`,
    );
    res.json(rows.map(r => r.unidade));
  } catch (e) { next(e); }
});

// Consulta pela placa (todos os perfis): dados do cadastro, última vistoria e avarias em aberto
rotasVeiculos.get('/consulta/:placa', async (req, res, next) => {
  try {
    const placa = normalizarPlaca(req.params.placa);
    if (!placaValida(placa)) return res.status(400).json({ erro: 'Placa inválida.' });
    const v = await query('SELECT * FROM veiculos WHERE placa = $1', [placa]);
    const ult = await query(
      `SELECT v.id, v.concluida_em, v.hodometro, u.nome AS vistoriador
         FROM vistorias v JOIN usuarios u ON u.id = v.usuario_id
        WHERE v.placa = $1 ORDER BY v.concluida_em DESC LIMIT 1`,
      [placa],
    );
    res.json({ placa, veiculo: v.rows[0] || null, ultima: ult.rows[0] || null, avarias: await avariasEmAberto(placa) });
  } catch (e) { next(e); }
});

// Ficha do veículo (gestor e admin)
rotasVeiculos.get('/ficha/:placa', exigirPerfil('gestor'), async (req, res, next) => {
  try {
    const placa = normalizarPlaca(req.params.placa);
    const v = await query('SELECT * FROM veiculos WHERE placa = $1', [placa]);
    if (!v.rowCount) return res.status(404).json({ erro: 'Veículo não encontrado.' });
    const hist = await query(
      `SELECT v.id, v.concluida_em, v.hodometro, v.unidade, u.nome AS vistoriador,
              count(a.id) FILTER (WHERE a.situacao = 'nova') AS avarias_novas,
              count(a.id) AS avarias_total
         FROM vistorias v JOIN usuarios u ON u.id = v.usuario_id
         LEFT JOIN avarias a ON a.vistoria_id = v.id
        WHERE v.placa = $1 GROUP BY v.id, u.nome ORDER BY v.concluida_em DESC LIMIT 100`,
      [placa],
    );
    res.json({ veiculo: v.rows[0], vistorias: hist.rows, avarias: await avariasEmAberto(placa) });
  } catch (e) { next(e); }
});

rotasVeiculos.get('/', exigirPerfil('gestor'), async (req, res, next) => {
  try {
    const params = [];
    let where = 'WHERE true';
    if (req.query.inativos !== '1') where += ' AND ativo';
    if (req.query.busca) {
      params.push(`%${String(req.query.busca).trim()}%`);
      where += ` AND (placa ILIKE $1 OR marca ILIKE $1 OR modelo ILIKE $1 OR numero_frota ILIKE $1 OR unidade ILIKE $1)`;
    }
    const { rows } = await query(`SELECT * FROM veiculos ${where} ORDER BY placa LIMIT 2000`, params);
    res.json(rows);
  } catch (e) { next(e); }
});

function dadosVeiculo(b) {
  const tipo = texto(b.tipo, 60);
  return {
    marca: texto(b.marca, 80), modelo: texto(b.modelo, 120), ano_modelo: texto(b.ano_modelo, 20),
    tipo: TIPOS_VEICULO.includes(tipo) ? tipo : 'Carro/Utilitário',
    unidade: texto(b.unidade, 120), numero_frota: texto(b.numero_frota, 40),
  };
}

rotasVeiculos.put('/:placa', exigirPerfil('gestor'), async (req, res, next) => {
  try {
    const placa = normalizarPlaca(req.params.placa);
    if (!placaValida(placa)) return res.status(400).json({ erro: 'Placa inválida.' });
    const d = dadosVeiculo(req.body || {});
    const ativo = req.body?.ativo !== false;
    const { rows } = await query(
      `INSERT INTO veiculos (placa, marca, modelo, ano_modelo, tipo, unidade, numero_frota, ativo)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
       ON CONFLICT (placa) DO UPDATE SET marca=$2, modelo=$3, ano_modelo=$4, tipo=$5, unidade=$6,
         numero_frota=$7, ativo=$8, atualizado_em=now()
       RETURNING *`,
      [placa, d.marca, d.modelo, d.ano_modelo, d.tipo, d.unidade, d.numero_frota, ativo],
    );
    res.json(rows[0]);
  } catch (e) { next(e); }
});

// Importação da planilha (.xlsx) da frota
const uploadPlanilha = multer({ storage: multer.memoryStorage(), limits: { fileSize: 10 * 1024 * 1024, files: 1 } });

function textoCelula(v) {
  if (v === null || v === undefined) return '';
  if (v instanceof Date) return String(v.getFullYear());
  if (typeof v === 'object') {
    if (v.richText) return v.richText.map(t => t.text).join('');
    if ('result' in v) return textoCelula(v.result);
    if (v.text) return String(v.text);
    return '';
  }
  return String(v).trim();
}
const chave = s => String(s).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]/g, '');

rotasVeiculos.post('/importar', exigirPerfil('gestor'), uploadPlanilha.single('arquivo'), async (req, res, next) => {
  try {
    if (!req.file) return res.status(400).json({ erro: 'Envie a planilha (.xlsx).' });
    const wb = new ExcelJS.Workbook();
    try { await wb.xlsx.load(req.file.buffer); }
    catch { return res.status(400).json({ erro: 'Não foi possível ler o arquivo. Salve a planilha como .xlsx e tente de novo.' }); }
    const ws = wb.worksheets.find(w => chave(w.name) === 'veiculos') || wb.worksheets[0];
    if (!ws) return res.status(400).json({ erro: 'A planilha não tem abas.' });

    const cabecalho = {};
    ws.getRow(1).eachCell((cell, col) => { cabecalho[chave(textoCelula(cell.value))] = col; });
    const col = (...nomes) => nomes.map(n => cabecalho[n]).find(Boolean);
    const cols = {
      placa: col('placa', 'plate'), marca: col('marca', 'brand'), modelo: col('modelo', 'model'),
      ano_modelo: col('anomodelo', 'ano', 'year'), tipo: col('tipoveiculo', 'tipo', 'vehicletype'),
      unidade: col('unidade', 'filial', 'unit'), numero_frota: col('numerofrota', 'frota', 'fleetnumber'),
    };
    if (!cols.placa) return res.status(400).json({ erro: 'Coluna "Placa" não encontrada na primeira linha.' });

    const veiculos = new Map();
    const invalidas = [];
    ws.eachRow((row, n) => {
      if (n === 1) return;
      const get = k => (cols[k] ? textoCelula(row.getCell(cols[k]).value) : '');
      const bruta = get('placa');
      if (!bruta) return;
      const placa = normalizarPlaca(bruta);
      if (!placaValida(placa)) { invalidas.push(bruta); return; }
      veiculos.set(placa, { placa, ...dadosVeiculo({
        marca: get('marca'), modelo: get('modelo'), ano_modelo: get('ano_modelo'), tipo: get('tipo'),
        unidade: get('unidade'), numero_frota: get('numero_frota'),
      }) });
    });
    if (!veiculos.size) return res.status(400).json({ erro: 'Nenhuma placa válida encontrada.' });

    const inativar = req.body?.inativar_ausentes === 'true';
    const lista = [...veiculos.values()];
    const resultado = await transacao(async c => {
      for (let i = 0; i < lista.length; i += 500) {
        const lote = lista.slice(i, i + 500);
        await c.query(
          `INSERT INTO veiculos (placa, marca, modelo, ano_modelo, tipo, unidade, numero_frota, ativo)
           SELECT x.placa, x.marca, x.modelo, x.ano_modelo, x.tipo, x.unidade, x.numero_frota, true
             FROM jsonb_to_recordset($1::jsonb) AS x(placa text, marca text, modelo text, ano_modelo text,
                  tipo text, unidade text, numero_frota text)
           ON CONFLICT (placa) DO UPDATE SET marca=EXCLUDED.marca, modelo=EXCLUDED.modelo,
             ano_modelo=EXCLUDED.ano_modelo, tipo=EXCLUDED.tipo, unidade=EXCLUDED.unidade,
             numero_frota=EXCLUDED.numero_frota, ativo=true, atualizado_em=now()`,
          [JSON.stringify(lote)],
        );
      }
      let inativados = 0;
      if (inativar) {
        const r = await c.query(
          'UPDATE veiculos SET ativo = false, atualizado_em = now() WHERE ativo AND NOT (placa = ANY($1))',
          [lista.map(v => v.placa)],
        );
        inativados = r.rowCount;
      }
      await c.query(
        'INSERT INTO importacoes (arquivo, usuario_id, quantidade, inativados) VALUES ($1,$2,$3,$4)',
        [texto(req.file.originalname, 200) || 'planilha.xlsx', req.usuario.id, lista.length, inativados],
      );
      return { importados: lista.length, inativados };
    });
    console.log(`Importação da frota por usuário ${req.usuario.id}: ${resultado.importados} veículos`);
    res.json({ ...resultado, invalidas: invalidas.slice(0, 20), total_invalidas: invalidas.length });
  } catch (e) { next(e); }
});
