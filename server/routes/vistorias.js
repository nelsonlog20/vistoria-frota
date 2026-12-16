import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import express from 'express';
import multer from 'multer';
import { query, transacao } from '../db.js';
import { exigirPerfil } from '../auth.js';
import { gerarPdf } from '../pdf.js';
import {
  UPLOAD_DIR, TMP_DIR, FOTOS_OBRIGATORIAS, TIPOS_VEICULO, normalizarPlaca, placaValida, texto,
  removerArquivo, caminhoSeguro, filtroVisibilidade,
} from '../util.js';

export const rotasVistorias = express.Router();

const MIMES = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };
const upload = multer({
  storage: multer.diskStorage({
    destination: TMP_DIR,
    filename: (_req, _file, cb) => cb(null, crypto.randomUUID()), // nunca usa o nome enviado (LGPD/segurança)
  }),
  limits: { fileSize: 8 * 1024 * 1024, files: 40, fields: 5, fieldSize: 512 * 1024 },
  fileFilter: (_req, file, cb) => cb(null, Boolean(MIMES[file.mimetype])),
});

// Vista e ponto do desenho: só aceitos juntos e dentro de limites razoáveis
function posicao(a) {
  const vista = typeof a.vista === 'string' && /^[a-z0-9-]{1,40}$/.test(a.vista) ? a.vista : null;
  const x = Number(a.pos_x), y = Number(a.pos_y);
  if (!vista || !Number.isFinite(x) || !Number.isFinite(y) || x < 0 || y < 0 || x > 2000 || y > 2000) return { vista: null, x: null, y: null };
  return { vista, x, y };
}

const uuidOk = s => typeof s === 'string' && /^[0-9a-f-]{36}$/i.test(s);
const dataOk = s => (s && !Number.isNaN(Date.parse(s)) ? new Date(s) : null);

rotasVistorias.post('/', upload.any(), async (req, res, next) => {
  const arquivos = new Map((req.files || []).map(f => [f.fieldname, f]));
  const limparTmp = () => arquivos.forEach(f => removerArquivo(f.path));
  try {
    let d;
    try { d = JSON.parse(req.body?.dados || '{}'); }
    catch { limparTmp(); return res.status(400).json({ erro: 'Dados da vistoria inválidos.' }); }

    // Reenvio da fila offline: se já recebemos, só confirma
    if (uuidOk(d.id_cliente)) {
      const ja = await query('SELECT id FROM vistorias WHERE id_cliente = $1', [d.id_cliente]);
      if (ja.rowCount) { limparTmp(); return res.json({ id: ja.rows[0].id, repetida: true }); }
    }

    const erros = [];
    const placa = normalizarPlaca(d.placa);
    if (!placaValida(placa)) erros.push('placa válida');
    const hodometro = Number.parseInt(String(d.hodometro ?? '').replace(/\D/g, ''), 10);
    if (!Number.isFinite(hodometro) || hodometro < 0 || hodometro > 9_999_999) erros.push('hodômetro');
    const fotos = d.fotos || {};
    for (const cat of FOTOS_OBRIGATORIAS) {
      if (!arquivos.has(fotos[cat]?.campo)) erros.push(`foto: ${cat}`);
    }
    const avarias = Array.isArray(d.avarias) ? d.avarias.slice(0, 30) : [];
    avarias.forEach((a, i) => {
      if (!texto(a.peca) || !texto(a.problema)) erros.push(`avaria ${i + 1}: peça e problema`);
      if (a.situacao === 'nova' && !arquivos.has(a.campo)) erros.push(`avaria ${i + 1}: foto`);
      if (a.situacao === 'existente' && !uuidOk(a.origem_id)) erros.push(`avaria ${i + 1}: origem`);
      if (!['nova', 'existente'].includes(a.situacao)) erros.push(`avaria ${i + 1}: situação`);
    });
    if (erros.length) { limparTmp(); return res.status(400).json({ erro: `Pendências: ${erros.join(', ')}.` }); }

    const tipo = TIPOS_VEICULO.includes(d.tipo_veiculo) ? d.tipo_veiculo : 'Carro/Utilitário';
    const unidade = texto(d.unidade, 120) || req.usuario.unidade || null;
    const agora = new Date();
    const pasta = path.join('vistorias', String(agora.getFullYear()), String(agora.getMonth() + 1).padStart(2, '0'));
    fs.mkdirSync(path.join(UPLOAD_DIR, pasta), { recursive: true });
    const movidos = [];

    const mover = f => {
      const rel = path.join(pasta, `${crypto.randomUUID()}.${MIMES[f.mimetype]}`);
      fs.renameSync(f.path, path.join(UPLOAD_DIR, rel));
      movidos.push(path.join(UPLOAD_DIR, rel));
      return rel;
    };

    try {
      const id = await transacao(async c => {
        // Veículo fora do cadastro: entra com os dados informados na vistoria
        await c.query(
          `INSERT INTO veiculos (placa, marca, modelo, ano_modelo, tipo, unidade, numero_frota)
           VALUES ($1,$2,$3,$4,$5,$6,$7) ON CONFLICT (placa) DO NOTHING`,
          [placa, texto(d.marca, 80), texto(d.modelo, 120), texto(d.ano_modelo, 20), tipo, unidade, texto(d.numero_frota, 40)],
        );
        const v = await c.query(
          `INSERT INTO vistorias (id_cliente, placa, usuario_id, unidade, tipo_veiculo, marca, modelo, ano_modelo,
             numero_frota, hodometro, observacoes, iniciada_em, concluida_em)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13) RETURNING id`,
          [uuidOk(d.id_cliente) ? d.id_cliente : null, placa, req.usuario.id, unidade, tipo, texto(d.marca, 80),
           texto(d.modelo, 120), texto(d.ano_modelo, 20), texto(d.numero_frota, 40), hodometro,
           texto(d.observacoes, 2000), dataOk(d.iniciada_em), dataOk(d.concluida_em) || agora],
        );
        const vid = v.rows[0].id;
        const inserirFoto = async (f, categoria, tiradaEm) => {
          const rel = mover(f);
          const r = await c.query(
            'INSERT INTO fotos (vistoria_id, categoria, caminho, mime, bytes, tirada_em) VALUES ($1,$2,$3,$4,$5,$6) RETURNING id',
            [vid, categoria, rel, f.mimetype, f.size, dataOk(tiradaEm)],
          );
          return r.rows[0].id;
        };
        for (const cat of FOTOS_OBRIGATORIAS) await inserirFoto(arquivos.get(fotos[cat].campo), cat, fotos[cat].tirada_em);

        for (const a of avarias) {
          let fotoId = null;
          let origem = null;
          // Ponto marcado no desenho do veículo (opcional)
          let local = posicao(a);
          if (a.situacao === 'existente') {
            const o = await c.query(
              `SELECT a.id, a.foto_id, a.vista, a.pos_x, a.pos_y FROM avarias a JOIN vistorias v ON v.id = a.vistoria_id
                WHERE a.id = $1 AND v.placa = $2`,
              [a.origem_id, placa],
            );
            if (!o.rowCount) throw Object.assign(new Error('Avaria anterior não encontrada para este veículo.'), { status: 400 });
            origem = o.rows[0].id;
            fotoId = o.rows[0].foto_id;
            local = { vista: o.rows[0].vista, x: o.rows[0].pos_x, y: o.rows[0].pos_y };
          }
          if (arquivos.has(a.campo)) fotoId = await inserirFoto(arquivos.get(a.campo), 'avaria', a.tirada_em);
          await c.query(
            // clock_timestamp(): cada avaria com hora própria, para manter a ordem de registro (numeração 1, 2, 3…)
            `INSERT INTO avarias (vistoria_id, peca, problema, observacao, situacao, origem_id, foto_id, vista, pos_x, pos_y, criado_em)
             VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10, clock_timestamp())`,
            [vid, texto(a.peca, 80), texto(a.problema, 80), texto(a.observacao, 1000), a.situacao, origem, fotoId,
             local.vista, local.x, local.y],
          );
        }
        return vid;
      });
      limparTmp();
      res.status(201).json({ id });
    } catch (e) {
      movidos.forEach(removerArquivo);
      limparTmp();
      if (e.code === '23505' && uuidOk(d.id_cliente)) {
        const ja = await query('SELECT id FROM vistorias WHERE id_cliente = $1', [d.id_cliente]);
        if (ja.rowCount) return res.json({ id: ja.rows[0].id, repetida: true });
      }
      if (e.status === 400) return res.status(400).json({ erro: e.message });
      throw e;
    }
  } catch (e) { next(e); }
});

rotasVistorias.get('/', async (req, res, next) => {
  try {
    const params = [];
    let where = 'WHERE true';
    const placa = normalizarPlaca(req.query.placa);
    if (placa) { params.push(`%${placa}%`); where += ` AND v.placa LIKE $${params.length}`; }
    if (/^\d{4}-\d{2}-\d{2}$/.test(req.query.de || '')) {
      params.push(req.query.de); where += ` AND v.concluida_em >= ($${params.length}::date)::timestamp AT TIME ZONE 'America/Sao_Paulo'`;
    }
    if (/^\d{4}-\d{2}-\d{2}$/.test(req.query.ate || '')) {
      params.push(req.query.ate); where += ` AND v.concluida_em < ($${params.length}::date + 1)::timestamp AT TIME ZONE 'America/Sao_Paulo'`;
    }
    if (req.query.unidade) { params.push(String(req.query.unidade)); where += ` AND v.unidade = $${params.length}`; }
    if (/^\d+$/.test(req.query.usuario || '')) { params.push(Number(req.query.usuario)); where += ` AND v.usuario_id = $${params.length}`; }
    if (req.query.com_avaria_nova === '1') where += ` AND EXISTS (SELECT 1 FROM avarias x WHERE x.vistoria_id = v.id AND x.situacao = 'nova')`;
    where += filtroVisibilidade(req.usuario, params);
    const { rows } = await query(
      `SELECT v.id, v.placa, v.marca, v.modelo, v.unidade, v.hodometro, v.concluida_em, u.nome AS vistoriador,
              count(a.id) FILTER (WHERE a.situacao = 'nova') AS avarias_novas, count(a.id) AS avarias_total
         FROM vistorias v JOIN usuarios u ON u.id = v.usuario_id
         LEFT JOIN avarias a ON a.vistoria_id = v.id
         ${where}
        GROUP BY v.id, u.nome ORDER BY v.concluida_em DESC LIMIT 300`,
      params,
    );
    res.json(rows);
  } catch (e) { next(e); }
});

export async function carregarVistoria(id, usuario) {
  if (!uuidOk(id)) return null;
  const params = [id];
  const filtro = filtroVisibilidade(usuario, params);
  const v = await query(
    `SELECT v.*, u.nome AS vistoriador, u.login AS vistoriador_login
       FROM vistorias v JOIN usuarios u ON u.id = v.usuario_id WHERE v.id = $1 ${filtro}`,
    params,
  );
  if (!v.rowCount) return null;
  const fotos = await query(
    `SELECT id, categoria, mime, bytes, tirada_em, caminho FROM fotos WHERE vistoria_id = $1 AND categoria <> 'avaria'
      ORDER BY array_position(ARRAY['placa','hodometro','frente','traseira'], categoria)`,
    [id],
  );
  const avarias = await query(
    `SELECT a.id, a.peca, a.problema, a.observacao, a.situacao, a.foto_id, f.caminho AS foto_caminho,
            a.vista, a.pos_x, a.pos_y,
            o_v.id AS origem_vistoria_id, o_v.concluida_em AS registrada_em, o_u.nome AS registrada_por
       FROM avarias a
       LEFT JOIN fotos f ON f.id = a.foto_id
       LEFT JOIN avarias o ON o.id = a.origem_id
       LEFT JOIN vistorias o_v ON o_v.id = o.vistoria_id
       LEFT JOIN usuarios o_u ON o_u.id = o_v.usuario_id
      WHERE a.vistoria_id = $1 ORDER BY a.situacao DESC, a.criado_em`,
    [id],
  );
  return { ...v.rows[0], fotos: fotos.rows, avarias: avarias.rows };
}

const semCaminho = v => ({
  ...v,
  fotos: v.fotos.map(({ caminho, ...f }) => f),
  avarias: v.avarias.map(({ foto_caminho, ...a }) => a),
});

rotasVistorias.get('/:id', async (req, res, next) => {
  try {
    const v = await carregarVistoria(req.params.id, req.usuario);
    if (!v) return res.status(404).json({ erro: 'Vistoria não encontrada.' });
    res.json(semCaminho(v));
  } catch (e) { next(e); }
});

rotasVistorias.get('/:id/pdf', async (req, res, next) => {
  try {
    const v = await carregarVistoria(req.params.id, req.usuario);
    if (!v) return res.status(404).json({ erro: 'Vistoria não encontrada.' });
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `inline; filename="vistoria_${v.placa}_${v.concluida_em.toISOString().slice(0, 10)}.pdf"`);
    gerarPdf(v, res);
  } catch (e) { next(e); }
});

rotasVistorias.delete('/:id', exigirPerfil('admin'), async (req, res, next) => {
  try {
    if (!uuidOk(req.params.id)) return res.status(404).json({ erro: 'Vistoria não encontrada.' });
    const fotos = await query('SELECT caminho FROM fotos WHERE vistoria_id = $1', [req.params.id]);
    const r = await query('DELETE FROM vistorias WHERE id = $1', [req.params.id]);
    if (!r.rowCount) return res.status(404).json({ erro: 'Vistoria não encontrada.' });
    fotos.rows.forEach(f => { try { removerArquivo(caminhoSeguro(f.caminho)); } catch { /* ignora */ } });
    console.log(`Vistoria ${req.params.id} excluída pelo usuário ${req.usuario.id}`);
    res.json({ ok: true });
  } catch (e) { next(e); }
});

// Fotos: vistoriador vê fotos das próprias vistorias e fotos de avarias (para conferir avarias em aberto)
export const rotasFotos = express.Router();
rotasFotos.get('/:id', async (req, res, next) => {
  try {
    if (!uuidOk(req.params.id)) return res.status(404).end();
    const params = [req.params.id];
    const filtro = filtroVisibilidade(req.usuario, params);
    const { rows } = await query(
      `SELECT f.caminho, f.mime FROM fotos f JOIN vistorias v ON v.id = f.vistoria_id
        WHERE f.id = $1 AND (f.categoria = 'avaria' OR (true ${filtro}))`,
      params,
    );
    if (!rows.length) return res.status(404).end();
    res.setHeader('Content-Type', rows[0].mime);
    res.setHeader('Cache-Control', 'private, max-age=86400');
    res.sendFile(caminhoSeguro(rows[0].caminho), err => { if (err && !res.headersSent) res.status(404).end(); });
  } catch (e) { next(e); }
});
