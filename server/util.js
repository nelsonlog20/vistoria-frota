import fs from 'node:fs';
import path from 'node:path';

// R10: arquivos só em /app/uploads (volume). UPLOAD_DIR permite apontar outra pasta no teste local.
export const UPLOAD_DIR = path.resolve(process.env.UPLOAD_DIR || '/app/uploads');
export const TMP_DIR = path.join(UPLOAD_DIR, 'tmp');
fs.mkdirSync(TMP_DIR, { recursive: true });

export const TIPOS_VEICULO = ['Carro/Utilitário', 'Caminhão', 'Cavalo mecânico', 'Carreta/Implemento', 'Moto'];
export const FOTOS_OBRIGATORIAS = ['placa', 'hodometro', 'frente', 'traseira'];

export function normalizarPlaca(v) {
  return String(v || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
}
export function placaValida(p) {
  return /^[A-Z]{3}[0-9][A-Z0-9][0-9]{2}$/.test(p);
}
export function texto(v, max = 200) {
  if (v === null || v === undefined) return null;
  const s = String(v).trim();
  return s ? s.slice(0, max) : null;
}
export function removerArquivo(caminhoAbs) {
  fs.promises.unlink(caminhoAbs).catch(() => {});
}
// Apaga de TMP_DIR os arquivos com mais de 1 hora (envios interrompidos)
export async function limparTemporarios(idadeMaxMs = 60 * 60 * 1000) {
  try {
    const limite = Date.now() - idadeMaxMs;
    let apagados = 0;
    for (const nome of await fs.promises.readdir(TMP_DIR)) {
      const caminho = path.join(TMP_DIR, nome);
      const info = await fs.promises.stat(caminho).catch(() => null);
      if (info?.isFile() && info.mtimeMs < limite) { await fs.promises.unlink(caminho).catch(() => {}); apagados++; }
    }
    if (apagados) console.log(`Arquivos temporários antigos removidos: ${apagados}`);
  } catch (e) { console.error('Falha ao limpar temporários:', e.message); }
}
// Garante que o caminho guardado no banco fica dentro de UPLOAD_DIR
export function caminhoSeguro(relativo) {
  const abs = path.resolve(UPLOAD_DIR, relativo);
  if (!abs.startsWith(UPLOAD_DIR + path.sep)) throw new Error('Caminho inválido');
  return abs;
}

const FUSO = 'America/Sao_Paulo';
export function dataHora(d) {
  if (!d) return '—';
  return new Intl.DateTimeFormat('pt-BR', { timeZone: FUSO, dateStyle: 'short', timeStyle: 'short' }).format(new Date(d));
}

// Visibilidade das vistorias por perfil (R3)
export function filtroVisibilidade(usuario, params, alias = 'v') {
  if (usuario.perfil === 'admin') return '';
  if (usuario.perfil === 'gestor') {
    if (!usuario.unidade) return '';
    params.push(usuario.unidade);
    return ` AND ${alias}.unidade = $${params.length}`;
  }
  params.push(usuario.id);
  return ` AND ${alias}.usuario_id = $${params.length}`;
}
