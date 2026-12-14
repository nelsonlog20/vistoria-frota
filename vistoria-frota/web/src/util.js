// Utilidades do frontend

// Template HTML que escapa tudo por padrão (evita injeção de HTML)
class Raw { constructor(s) { this.s = s; } toString() { return this.s; } }
export const raw = s => new Raw(String(s));
const escapar = v => String(v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const valor = v => {
  if (v === null || v === undefined || v === false) return '';
  if (v instanceof Raw) return v.s;
  if (Array.isArray(v)) return v.map(valor).join('');
  return escapar(v);
};
export function html(partes, ...valores) {
  let s = partes[0];
  valores.forEach((v, i) => { s += valor(v) + partes[i + 1]; });
  return new Raw(s);
}
export function render(el, conteudo) { el.innerHTML = String(conteudo); }

export const $ = (sel, raiz = document) => raiz.querySelector(sel);
export const $$ = (sel, raiz = document) => [...raiz.querySelectorAll(sel)];

let toastTimer;
export function avisar(msg, ms = 3500) {
  const el = $('#toast');
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), ms);
}

const FUSO = 'America/Sao_Paulo';
export function dataHora(v) {
  if (!v) return '—';
  return new Date(v).toLocaleString('pt-BR', { timeZone: FUSO, dateStyle: 'short', timeStyle: 'short' });
}
export const km = n => (n === null || n === undefined || n === '' ? '—' : `${Number(n).toLocaleString('pt-BR')} km`);

export function normalizarPlaca(v) { return String(v || '').toUpperCase().replace(/[^A-Z0-9]/g, ''); }
export function placaValida(p) { return /^[A-Z]{3}[0-9][A-Z0-9][0-9]{2}$/.test(p); }
export function formatarPlaca(p) { return p && p.length === 7 && /^[A-Z]{3}[0-9]{4}$/.test(p) ? `${p.slice(0, 3)}-${p.slice(3)}` : p; }

export function uuid() {
  if (crypto.randomUUID) return crypto.randomUUID();
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6] & 0x0f) | 0x40; b[8] = (b[8] & 0x3f) | 0x80;
  const h = [...b].map(x => x.toString(16).padStart(2, '0')).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

// Reduz a foto no próprio celular antes de enviar (≈ 300 KB em vez de vários MB)
export async function comprimirFoto(arquivo, maxLado = 1600, qualidade = 0.8) {
  let fonte;
  try { fonte = await createImageBitmap(arquivo, { imageOrientation: 'from-image' }); }
  catch {
    fonte = await new Promise((ok, falha) => {
      const img = new Image();
      img.onload = () => ok(img);
      img.onerror = falha;
      img.src = URL.createObjectURL(arquivo);
    });
  }
  const w = fonte.width, h = fonte.height;
  const escala = Math.min(1, maxLado / Math.max(w, h));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(w * escala);
  canvas.height = Math.round(h * escala);
  const ctx = canvas.getContext('2d');
  ctx.drawImage(fonte, 0, 0, canvas.width, canvas.height);
  // Carimbo de data/hora na própria imagem, como evidência
  const carimbo = new Date().toLocaleString('pt-BR', { timeZone: FUSO });
  const fs = Math.max(14, Math.round(canvas.width / 45));
  ctx.font = `600 ${fs}px sans-serif`;
  const tw = ctx.measureText(carimbo).width;
  ctx.fillStyle = 'rgba(0,0,0,.55)';
  ctx.fillRect(canvas.width - tw - fs * 1.2, canvas.height - fs * 1.9, tw + fs * 1.2, fs * 1.9);
  ctx.fillStyle = '#fff';
  ctx.fillText(carimbo, canvas.width - tw - fs * 0.6, canvas.height - fs * 0.6);
  if (fonte.close) fonte.close();
  const blob = await new Promise(ok => canvas.toBlob(ok, 'image/jpeg', qualidade));
  if (!blob) throw new Error('Não foi possível processar a foto.');
  return blob;
}

// Abre a câmera do aparelho (funciona também sem HTTPS)
export function tirarFoto() {
  return new Promise(ok => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'image/*';
    input.setAttribute('capture', 'environment');
    input.className = 'oculto';
    input.addEventListener('change', () => { ok(input.files?.[0] || null); input.remove(); });
    input.addEventListener('cancel', () => { ok(null); input.remove(); });
    document.body.append(input);
    input.click();
  });
}

const urls = new WeakMap();
export function urlDoBlob(blob) {
  if (!blob) return '';
  if (!urls.has(blob)) urls.set(blob, URL.createObjectURL(blob));
  return urls.get(blob);
}

export function abrirModal(conteudo, aoMontar) {
  const fundo = document.createElement('div');
  fundo.className = 'modal';
  render(fundo, html`<div class="modal-card" role="dialog" aria-modal="true">${conteudo}</div>`);
  document.body.append(fundo);
  const fechar = () => fundo.remove();
  fundo.addEventListener('click', e => { if (e.target === fundo || e.target.closest('[data-fechar]')) fechar(); });
  aoMontar?.(fundo.firstElementChild, fechar);
  return fechar;
}

export const PECAS = ['Para-choque dianteiro', 'Para-choque traseiro', 'Farol esquerdo', 'Farol direito', 'Lanterna esquerda',
  'Lanterna direita', 'Para-brisa', 'Retrovisor esquerdo', 'Retrovisor direito', 'Porta dianteira esquerda',
  'Porta dianteira direita', 'Porta traseira esquerda', 'Porta traseira direita', 'Capô', 'Teto', 'Para-lama esquerdo',
  'Para-lama direito', 'Tampa traseira', 'Vidro traseiro', 'Pneu dianteiro esquerdo', 'Pneu dianteiro direito',
  'Pneu traseiro esquerdo', 'Pneu traseiro direito', 'Estepe', 'Tanque de combustível', 'Chassi', 'Carroceria', 'Baú',
  'Lona', 'Interior / bancos', 'Painel', 'Outra peça'];
export const PROBLEMAS = ['Amassado', 'Riscado', 'Quebrado', 'Trincado', 'Peça ausente', 'Desgaste', 'Vazamento', 'Outro'];
export const TIPOS = ['Carro/Utilitário', 'Caminhão', 'Cavalo mecânico', 'Carreta/Implemento', 'Moto'];
export const FOTOS = [
  ['placa', 'Foto da placa', 'Enquadre a placa inteira'],
  ['hodometro', 'Foto do hodômetro', 'Mostre o painel e a quilometragem'],
  ['frente', 'Frente em 45°', 'Fotografe a dianteira em ângulo'],
  ['traseira', 'Traseira em 45°', 'Fotografe a traseira em ângulo'],
];
