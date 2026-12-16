// Desenhos clicáveis do veículo (etapa 4): cada parte do desenho tem o nome da peça.
// Ao tocar, o sistema guarda a vista e o ponto tocado (em unidades do desenho) junto com a avaria.
import { html, raw } from './util.js';

const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// Formas: r = retângulo, c = círculo, p = caminho. Lado: {o} esquerdo/direito, {a} esquerda/direita, {os} plural.
const r = (x, y, w, h, peca, cls = '', rx = 4) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${rx}" class="pc ${cls}" data-peca="${peca}"/>`;
const c = (cx, cy, raio, peca, cls = '') => `<circle cx="${cx}" cy="${cy}" r="${raio}" class="pc ${cls}" data-peca="${peca}"/>`;
const p = (d, peca, cls = '') => `<path d="${d}" class="pc ${cls}" data-peca="${peca}"/>`;
const roda = (cx, cy, raio, peca) => `${c(cx, cy, raio, peca, 'pneu')}<circle cx="${cx}" cy="${cy}" r="${raio * 0.45}" class="aro" pointer-events="none"/>`;

// ---------- Cavalo mecânico ----------
const cavaloLateral = [
  p('M60 22 h120 q16 0 18 14 l2 10 h-142 z', 'Defletor / teto da cabine'),
  p('M42 60 q0-14 14-14 h146 v130 h-162 z', 'Lateral {a} da cabine'),
  r(72, 70, 98, 104, 'Porta {a}', 'porta', 6),
  r(82, 78, 78, 40, 'Vidro da porta {a}', 'vidro', 4),
  r(28, 74, 12, 40, 'Retrovisor {o}', '', 3),
  r(205, 40, 12, 136, 'Escapamento / tomada de ar', '', 5),
  r(36, 150, 18, 20, 'Farol {o}', 'luz', 3),
  r(30, 176, 34, 22, 'Para-choque dianteiro', '', 4),
  r(96, 176, 58, 12, 'Degrau / estribo {o}', '', 3),
  r(40, 190, 530, 14, 'Longarina {a} do chassi'),
  r(212, 178, 92, 36, 'Tanque de combustível {o}', 'tanque', 16),
  r(312, 180, 48, 30, 'Caixa de bateria / ferramentas', '', 4),
  r(420, 176, 100, 10, 'Quinta roda', 'metal', 3),
  p('M72 214 a43 43 0 0 1 86 0 h-10 a33 33 0 0 0 -66 0 z', 'Para-lama dianteiro {o}'),
  p('M386 214 a46 46 0 0 1 84 -6 l8 0 a46 46 0 0 1 84 6 h-10 a36 36 0 0 0 -72 0 h-16 a36 36 0 0 0 -68 0 z', 'Para-lama traseiro {o}'),
  roda(115, 222, 33, 'Pneu dianteiro {o}'),
  roda(428, 222, 33, 'Pneus traseiros {os} (1º eixo)'),
  roda(510, 222, 33, 'Pneus traseiros {os} (2º eixo)'),
  r(552, 194, 18, 12, 'Lanterna traseira {a}', 'luz', 3),
  r(556, 208, 8, 40, 'Para-barro traseiro {o}', '', 2),
].join('');

const cavaloFrente = [
  r(100, 10, 200, 34, 'Defletor / teto da cabine', '', 10),
  r(80, 44, 240, 166, 'Frente da cabine', '', 14),
  r(96, 54, 208, 76, 'Para-brisa', 'vidro', 8),
  r(130, 142, 140, 52, 'Grade frontal', 'grade', 6),
  r(88, 150, 36, 30, 'Farol direito', 'luz', 6),
  r(276, 150, 36, 30, 'Farol esquerdo', 'luz', 6),
  r(48, 56, 20, 56, 'Retrovisor direito', '', 4),
  r(332, 56, 20, 56, 'Retrovisor esquerdo', '', 4),
  r(86, 252, 44, 40, 'Pneu dianteiro direito', 'pneu', 8),
  r(270, 252, 44, 40, 'Pneu dianteiro esquerdo', 'pneu', 8),
  r(70, 212, 260, 38, 'Para-choque dianteiro', '', 8),
].join('');

const cavaloTraseira = [
  r(100, 14, 200, 116, 'Traseira da cabine', '', 10),
  r(150, 156, 100, 18, 'Quinta roda', 'metal', 6),
  r(160, 174, 80, 30, 'Chassi / travessa traseira'),
  r(36, 190, 46, 90, 'Pneus traseiros esquerdos (externo)', 'pneu', 10),
  r(86, 190, 46, 90, 'Pneus traseiros esquerdos (interno)', 'pneu', 10),
  r(268, 190, 46, 90, 'Pneus traseiros direitos (interno)', 'pneu', 10),
  r(318, 190, 46, 90, 'Pneus traseiros direitos (externo)', 'pneu', 10),
  r(30, 172, 108, 16, 'Para-lama traseiro esquerdo', '', 5),
  r(262, 172, 108, 16, 'Para-lama traseiro direito', '', 5),
  r(140, 210, 32, 20, 'Lanterna traseira esquerda', 'luz', 4),
  r(228, 210, 32, 20, 'Lanterna traseira direita', 'luz', 4),
  r(176, 210, 48, 22, 'Placa traseira', 'placa', 3),
  r(144, 240, 18, 46, 'Para-barro esquerdo', '', 3),
  r(238, 240, 18, 46, 'Para-barro direito', '', 3),
].join('');

// ---------- Carreta / implemento ----------
const carretaLateral = [
  r(20, 10, 640, 14, 'Teto do baú', '', 4),
  r(20, 24, 213, 146, 'Lateral {a} do baú — dianteira', 'bau', 2),
  r(233, 24, 214, 146, 'Lateral {a} do baú — central', 'bau', 2),
  r(447, 24, 213, 146, 'Lateral {a} do baú — traseira', 'bau', 2),
  c(100, 160, 6, 'Lanterna lateral {a}', 'luz'),
  c(340, 160, 6, 'Lanterna lateral {a}', 'luz'),
  c(580, 160, 6, 'Lanterna lateral {a}', 'luz'),
  r(20, 170, 640, 14, 'Longarina {a} do chassi'),
  r(56, 184, 30, 10, 'Pino rei', 'metal', 3),
  r(178, 184, 18, 52, 'Pé de apoio {o}', 'metal', 3),
  r(220, 192, 200, 12, 'Protetor lateral {o}', '', 3),
  r(436, 182, 220, 10, 'Para-lama {o}', '', 4),
  roda(474, 220, 29, 'Pneus {os} (1º eixo)'),
  roda(546, 220, 29, 'Pneus {os} (2º eixo)'),
  roda(618, 220, 29, 'Pneus {os} (3º eixo)'),
  r(656, 196, 8, 46, 'Para-barro {o}', '', 2),
  r(640, 186, 32, 10, 'Para-choque traseiro', '', 3),
].join('');

const carretaFrente = [
  r(50, 14, 300, 180, 'Painel frontal do baú', 'bau', 4),
  c(66, 28, 7, 'Lanterna delimitadora direita', 'luz'),
  c(334, 28, 7, 'Lanterna delimitadora esquerda', 'luz'),
  r(176, 150, 48, 30, 'Conexões de ar e elétrica', 'metal', 4),
  r(50, 194, 300, 14, 'Travessa dianteira'),
  r(188, 208, 24, 12, 'Pino rei', 'metal', 3),
  r(84, 208, 22, 72, 'Pé de apoio direito', 'metal', 3),
  r(294, 208, 22, 72, 'Pé de apoio esquerdo', 'metal', 3),
].join('');

const carretaTraseira = [
  r(50, 14, 150, 176, 'Porta traseira esquerda', 'bau', 2),
  r(200, 14, 150, 176, 'Porta traseira direita', 'bau', 2),
  r(120, 60, 10, 90, 'Trava / dobradiça das portas', 'metal', 3),
  r(270, 60, 10, 90, 'Trava / dobradiça das portas', 'metal', 3),
  r(50, 190, 300, 16, 'Travessa traseira'),
  r(56, 208, 92, 74, 'Pneus traseiros esquerdos', 'pneu', 10),
  r(252, 208, 92, 74, 'Pneus traseiros direitos', 'pneu', 10),
  r(64, 212, 36, 18, 'Lanterna traseira esquerda', 'luz', 4),
  r(300, 212, 36, 18, 'Lanterna traseira direita', 'luz', 4),
  r(170, 212, 60, 22, 'Placa traseira', 'placa', 3),
  r(46, 244, 308, 16, 'Para-choque traseiro', '', 5),
].join('');

function lado(formas, l) {
  const esq = l === 'esquerdo';
  return formas.replaceAll('{os}', esq ? 'esquerdos' : 'direitos')
    .replaceAll('{o}', esq ? 'esquerdo' : 'direito')
    .replaceAll('{a}', esq ? 'esquerda' : 'direita');
}

export const MODELOS = {
  'Cavalo mecânico': {
    nome: 'cavalo mecânico',
    vistas: [
      { id: 'cavalo-esquerdo', nome: 'Lado esquerdo', w: 600, h: 260, formas: lado(cavaloLateral, 'esquerdo'), frente: 'esq' },
      { id: 'cavalo-direito', nome: 'Lado direito', w: 600, h: 260, formas: lado(cavaloLateral, 'direito'), espelhar: true, frente: 'dir' },
      { id: 'cavalo-frente', nome: 'Frente', w: 400, h: 300, formas: cavaloFrente },
      { id: 'cavalo-traseira', nome: 'Traseira', w: 400, h: 300, formas: cavaloTraseira },
    ],
  },
  'Carreta/Implemento': {
    nome: 'carreta',
    vistas: [
      { id: 'carreta-esquerdo', nome: 'Lado esquerdo', w: 690, h: 260, formas: lado(carretaLateral, 'esquerdo'), frente: 'esq' },
      { id: 'carreta-direito', nome: 'Lado direito', w: 690, h: 260, formas: lado(carretaLateral, 'direito'), espelhar: true, frente: 'dir' },
      { id: 'carreta-frente', nome: 'Frente', w: 400, h: 300, formas: carretaFrente },
      { id: 'carreta-traseira', nome: 'Traseira', w: 400, h: 300, formas: carretaTraseira },
    ],
  },
};

export const modeloDoTipo = tipo => MODELOS[tipo] || null;
export function acharVista(id) {
  for (const m of Object.values(MODELOS)) {
    const v = m.vistas.find(x => x.id === id);
    if (v) return v;
  }
  return null;
}

/**
 * SVG de uma vista com os marcadores.
 * pinos: [{ x, y, n, tipo: 'nova' | 'existente' }]
 */
export function svgVista(vista, pinos = [], { clicavel = true } = {}) {
  const formas = vista.espelhar ? `<g transform="translate(${vista.w} 0) scale(-1 1)">${vista.formas}</g>` : vista.formas;
  const frente = vista.frente
    ? `<text x="${vista.frente === 'esq' ? 8 : vista.w - 8}" y="${vista.h - 6}" text-anchor="${vista.frente === 'esq' ? 'start' : 'end'}" class="rotulo">${vista.frente === 'esq' ? '◀ FRENTE' : 'FRENTE ▶'}</text>` : '';
  const marcas = pinos.map(m => `<g class="pino ${m.tipo}" transform="translate(${Number(m.x)} ${Number(m.y)})"><circle r="13"/><text y="4" text-anchor="middle">${esc(m.n)}</text></g>`).join('');
  return raw(`<svg class="diagrama-svg ${clicavel ? 'clicavel' : ''} ${vista.w > 500 ? 'larga' : ''}" viewBox="0 0 ${vista.w} ${vista.h}" role="img" aria-label="${esc(vista.nome)}" data-vista="${esc(vista.id)}">${formas}${frente}<g pointer-events="none">${marcas}</g></svg>`);
}

// Converte o toque na tela em coordenadas do desenho
export function pontoNoDesenho(svg, evento) {
  const pt = svg.createSVGPoint();
  pt.x = evento.clientX; pt.y = evento.clientY;
  const m = svg.getScreenCTM();
  if (!m) return null;
  const q = pt.matrixTransform(m.inverse());
  return { x: Math.round(q.x * 10) / 10, y: Math.round(q.y * 10) / 10 };
}

export const legendaDiagrama = () => html`<div class="legenda"><span><i class="bola nova"></i>Avaria nova</span><span><i class="bola existente"></i>Já registrada</span></div>`;
