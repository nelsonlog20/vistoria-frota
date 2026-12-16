// Leitura da placa por foto (OCR) no próprio aparelho.
// O Tesseract é baixado do próprio sistema (/ocr/, copiado no build) só na primeira leitura
// e fica guardado no aparelho: as leituras seguintes não baixam nada de novo.
// A leitura é assistiva: a placa lida sempre aparece no campo para o vistoriador conferir.
import { abrirReduzida } from './util.js';

let workerPromise = null;
let aoProgredir = null;

async function obterLeitor() {
  workerPromise ||= (async () => {
    const { createWorker } = await import('tesseract.js');
    const w = await createWorker('eng', 1, {
      workerPath: '/ocr/worker.min.js',
      corePath: '/ocr/',
      langPath: '/ocr',
      gzip: true,
      workerBlobURL: false,
      logger: m => aoProgredir?.(m),
    });
    await w.setParameters({ tessedit_char_whitelist: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789' });
    return w;
  })();
  try { return await workerPromise; }
  catch (e) { workerPromise = null; throw e; }
}

// Foto em tons de cinza com contraste esticado, no tamanho pedido; recorte opcional (frações da imagem).
// O tamanho importa: com a placa enquadrada de perto, as letras ficam grandes demais para o leitor,
// por isso a foto é lida em mais de um tamanho.
function preparar(fonte, maxLado, recorte = null) {
  const W = fonte.width || fonte.naturalWidth, H = fonte.height || fonte.naturalHeight;
  const [rx, ry, rw, rh] = recorte || [0, 0, 1, 1];
  const sx = Math.round(W * rx), sy = Math.round(H * ry), sw = Math.round(W * rw), sh = Math.round(H * rh);
  const escala = Math.min(1, maxLado / Math.max(sw, sh));
  const c = document.createElement('canvas');
  c.width = Math.round(sw * escala); c.height = Math.round(sh * escala);
  const ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(fonte, sx, sy, sw, sh, 0, 0, c.width, c.height);
  const img = ctx.getImageData(0, 0, c.width, c.height);
  const d = img.data;
  let min = 255, max = 0;
  for (let i = 0; i < d.length; i += 4) {
    const y = (d[i] * 0.299 + d[i + 1] * 0.587 + d[i + 2] * 0.114) | 0;
    d[i] = y;
    if (y < min) min = y;
    if (y > max) max = y;
  }
  const f = max > min ? 255 / (max - min) : 1;
  for (let i = 0; i < d.length; i += 4) { const v = (d[i] - min) * f; d[i] = d[i + 1] = d[i + 2] = v; }
  ctx.putImageData(img, 0, 0);
  return c;
}

// Confusões comuns do OCR, corrigidas conforme a posição na placa (AAA9A99 / AAA9999)
const PARA_LETRA = { 0: 'O', 1: 'I', 2: 'Z', 3: 'E', 4: 'A', 5: 'S', 6: 'G', 7: 'T', 8: 'B' };
const PARA_NUMERO = { O: '0', Q: '0', D: '0', U: '0', I: '1', L: '1', J: '1', Z: '2', E: '3', A: '4', S: '5', G: '6', T: '7', B: '8' };

function corrigir(trecho) {
  let trocas = 0;
  const out = [...trecho].map((ch, i) => {
    const letra = i < 3;
    const numero = i === 3 || i >= 5;
    if (letra && /[0-9]/.test(ch)) { trocas++; return PARA_LETRA[ch] || null; }
    if (numero && /[A-Z]/.test(ch)) { trocas++; return PARA_NUMERO[ch] || null; }
    return ch;
  });
  if (out.includes(null)) return null;
  const placa = out.join('');
  return /^[A-Z]{3}[0-9][A-Z0-9][0-9]{2}$/.test(placa) ? { placa, trocas } : null;
}

function candidatos(texto) {
  const vistos = new Map();
  const linhas = texto.toUpperCase().split(/\n+/).map(l => l.replace(/[^A-Z0-9]/g, '').replace(/BRASIL|MERCOSUL/g, ''));
  linhas.push(linhas.join(''));
  linhas.forEach((l, idx) => {
    for (let i = 0; i + 7 <= l.length; i++) {
      const c = corrigir(l.slice(i, i + 7));
      if (!c) continue;
      // Linha com exatamente 7 caracteres é a mais provável de ser a placa
      const peso = c.trocas + (idx === linhas.length - 1 ? 0.5 : 0) + (l.length === 7 ? -0.5 : 0);
      if (!vistos.has(c.placa) || vistos.get(c.placa) > peso) vistos.set(c.placa, peso);
    }
  });
  return [...vistos.entries()].sort((a, b) => a[1] - b[1]).map(([placa]) => placa);
}

const distancia = (a, b) => [...a].reduce((n, ch, i) => n + (ch !== b[i]), 0);

// Escolhe a placa: primeiro uma que exista no cadastro; depois a leitura mais provável
function escolher(lista, frota) {
  if (!lista.length) return null;
  if (frota?.size) {
    const exata = lista.find(p => frota.has(p));
    if (exata) return { placa: exata, cadastro: true };
    const perto = [...frota].filter(f => distancia(f, lista[0]) === 1);
    if (perto.length === 1) return { placa: perto[0], cadastro: true, aproximada: true };
  }
  return { placa: lista[0], cadastro: false };
}

/**
 * Lê a placa de uma foto.
 * @param {Blob} arquivo foto original da câmera
 * @param {Set<string>} frota placas do cadastro (opcional) para confirmar a leitura
 * @param {(texto: string) => void} status mensagens de andamento
 */
export async function lerPlaca(arquivo, frota, status = () => {}) {
  aoProgredir = m => {
    if (m.status === 'loading tesseract core' || m.status === 'loading language traineddata') status('Preparando o leitor (só na primeira vez)…');
    else if (m.status === 'recognizing text') status(`Lendo a placa… ${Math.round((m.progress || 0) * 100)}%`);
  };
  const leitor = await obterLeitor();
  const fonte = await abrirReduzida(arquivo, 1800);
  // Foto inteira em três tamanhos, procurando textos soltos; por último, a faixa central como uma linha
  const tentativas = [
    { max: 1000, psm: '11' },
    { max: 640, psm: '11' },
    { max: 1500, psm: '11' },
    { max: 800, psm: '7', recorte: [0.1, 0.3, 0.8, 0.4] },
  ];
  const todos = [];
  try {
    for (const [i, t] of tentativas.entries()) {
      const canvas = preparar(fonte, t.max, t.recorte);
      await leitor.setParameters({ tessedit_pageseg_mode: t.psm });
      const { data } = await leitor.recognize(canvas);
      for (const p of candidatos(data.text || '')) if (!todos.includes(p)) todos.push(p);
      const escolha = escolher(todos, frota);
      // Para cedo quando a placa está no cadastro; fora dele, depois de duas leituras que concordem
      if (escolha && (escolha.cadastro || !frota?.size || i >= 1)) return { ...escolha, candidatos: todos };
    }
  } finally { fonte.close?.(); }
  const escolha = escolher(todos, frota);
  return escolha ? { ...escolha, candidatos: todos } : { placa: null, candidatos: [] };
}
