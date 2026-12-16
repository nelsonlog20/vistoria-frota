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
// Lê largura e altura (já com a rotação do EXIF) sem desenhar a imagem
function carregarImagem(arquivo) {
  return new Promise((ok, falha) => {
    const url = URL.createObjectURL(arquivo);
    const img = new Image();
    img.onload = () => { URL.revokeObjectURL(url); ok(img); };
    img.onerror = e => { URL.revokeObjectURL(url); falha(e); };
    img.src = url;
  });
}

// Câmeras de 48 a 108 MP geram fotos que, abertas no tamanho cheio, podem esgotar a memória do
// WebView em aparelhos de entrada. Por isso a foto é decodificada já no tamanho final.
export async function abrirReduzida(arquivo, maxLado) {
  const ref = await carregarImagem(arquivo);
  const w0 = ref.naturalWidth, h0 = ref.naturalHeight;
  const escala = Math.min(1, maxLado / Math.max(w0, h0));
  if (escala === 1 || typeof createImageBitmap !== 'function') return ref;
  try {
    const bmp = await createImageBitmap(arquivo, {
      imageOrientation: 'from-image', resizeQuality: 'high',
      resizeWidth: Math.round(w0 * escala), resizeHeight: Math.round(h0 * escala),
    });
    // Proteção: se o aparelho reduzir antes de girar a foto, a proporção sai trocada (imagem deformada)
    if (Math.abs(bmp.width / bmp.height - w0 / h0) < 0.02) return bmp;
    bmp.close();
  } catch { /* aparelho sem suporte a redução na decodificação */ }
  return ref;
}

export async function comprimirFoto(arquivo, maxLado = 1600, qualidade = 0.8) {
  let fonte;
  try { fonte = await abrirReduzida(arquivo, maxLado); }
  catch { throw new Error('Não foi possível abrir a foto. Tire outra.'); }
  const w = fonte.width || fonte.naturalWidth, h = fonte.height || fonte.naturalHeight;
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

// ---------- Janelas (modais) ----------
// Cada janela aberta cria uma entrada no histórico, para o botão "voltar" do Android (WebView)
// fechar a janela em vez de sair da tela. Fechar pelo botão da janela desfaz essa entrada.
const modais = [];
let contadorModal = 0;
let esperaHistorico = Promise.resolve();
// Quem navega logo depois de fechar uma janela espera o history.back() terminar (ver estado.ir)
export const historicoEstavel = () => esperaHistorico;

window.addEventListener('popstate', () => {
  const topo = modais.at(-1);
  if (topo && history.state?.modal !== topo.id) topo.remover();
});
// Mudou de tela com janela aberta (ex.: sessão expirou): fecha todas sem mexer no histórico
window.addEventListener('hashchange', () => { [...modais].reverse().forEach(m => m.remover()); });

export function abrirModal(conteudo, aoMontar, aoFechar) {
  const id = ++contadorModal;
  const fundo = document.createElement('div');
  fundo.className = 'modal';
  render(fundo, html`<div class="modal-card" role="dialog" aria-modal="true">${conteudo}</div>`);
  document.body.append(fundo);
  history.pushState({ ...(history.state || {}), modal: id }, '');

  let aberta = true;
  const item = {
    id,
    remover() {
      if (!aberta) return;
      aberta = false;
      fundo.remove();
      modais.splice(modais.indexOf(item), 1);
      aoFechar?.();
    },
  };
  modais.push(item);

  const fechar = () => {
    if (aberta && history.state?.modal === id) {
      esperaHistorico = new Promise(ok => {
        const fim = () => { window.removeEventListener('popstate', fim); clearTimeout(t); ok(); };
        const t = setTimeout(fim, 500);
        window.addEventListener('popstate', fim);
      });
      history.back();
    }
    item.remover();
    return esperaHistorico;
  };
  fundo.addEventListener('click', e => { if (e.target === fundo || e.target.closest('[data-fechar]')) fechar(); });
  aoMontar?.(fundo.firstElementChild, fechar);
  return fechar;
}

// Substitui window.confirm(): no WebView, confirm() só aparece se o app tratar diálogos JavaScript;
// sem isso ele devolve "não" na hora e a ação fica impossível de confirmar.
export function confirmar(mensagem, { titulo = 'Confirmar', ok = 'Confirmar', cancelar = 'Cancelar', perigo = false } = {}) {
  return new Promise(resolver => {
    let resposta = false;
    abrirModal(
      html`<h2>${titulo}</h2><p class="confirmar-texto">${mensagem}</p>
        <div class="modal-actions"><button class="secondary" data-fechar type="button">${cancelar}</button>
        <button class="${perigo ? 'primary perigo-forte' : 'primary'}" data-ok type="button">${ok}</button></div>`,
      (card, fechar) => {
        const b = $('[data-ok]', card);
        b.addEventListener('click', () => { resposta = true; fechar(); });
        b.focus();
      },
      () => { esperaHistorico.then(() => resolver(resposta)); },
    );
  });
}

export const PECAS = ['Para-choque dianteiro', 'Para-choque traseiro', 'Farol esquerdo', 'Farol direito', 'Lanterna esquerda',
  'Lanterna direita', 'Para-brisa', 'Retrovisor esquerdo', 'Retrovisor direito', 'Porta dianteira esquerda',
  'Porta dianteira direita', 'Porta traseira esquerda', 'Porta traseira direita', 'Capô', 'Teto', 'Para-lama esquerdo',
  'Para-lama direito', 'Tampa traseira', 'Vidro traseiro', 'Pneu dianteiro esquerdo', 'Pneu dianteiro direito',
  'Pneu traseiro esquerdo', 'Pneu traseiro direito', 'Estepe', 'Tanque de combustível', 'Chassi', 'Carroceria', 'Baú',
  'Lona', 'Interior / bancos', 'Painel', 'Outra peça'];
export const PROBLEMAS = ['Amassado', 'Quebrado', 'Riscado', 'Trincado', 'Peça ausente', 'Desgaste', 'Vazamento', 'Outro'];
export const TIPOS = ['Carro/Utilitário', 'Caminhão', 'Cavalo mecânico', 'Carreta/Implemento', 'Moto'];
export const FOTOS = [
  ['placa', 'Foto da placa', 'Enquadre a placa inteira'],
  ['hodometro', 'Foto do hodômetro', 'Mostre o painel e a quilometragem'],
  ['frente', 'Frente em 45°', 'Fotografe a dianteira em ângulo'],
  ['traseira', 'Traseira em 45°', 'Fotografe a traseira em ângulo'],
];
