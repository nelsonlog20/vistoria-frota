import { api } from '../api.js';
import { acharVista, svgVista, legendaDiagrama } from '../diagramas.js';
import { pode, ir } from '../estado.js';
import { html, render, $, avisar, dataHora, km, formatarPlaca, abrirModal, confirmar } from '../util.js';

const NOMES_FOTO = { placa: 'Placa', hodometro: 'Hodômetro', frente: 'Frente 45°', traseira: 'Traseira 45°' };
const filtros = { placa: '', de: '', ate: '', unidade: '', com_avaria_nova: false };

export async function telaHistorico(el) {
  const gestor = pode('gestor');
  const unidades = gestor ? await api('/veiculos/unidades').catch(() => []) : [];
  render(el, html`
    <div class="page-title"><div><h1>${gestor ? 'Histórico de vistorias' : 'Minhas vistorias'}</h1>
      <p>${gestor ? 'Consulte as vistorias registradas, com fotos e avarias.' : 'Vistorias que você registrou.'}</p></div></div>
    <article class="panel">
      <form class="filtros" id="filtros">
        <label>Placa<input name="placa" value="${filtros.placa}" placeholder="ABC1D23" autocapitalize="characters"></label>
        <label>De<input name="de" type="date" value="${filtros.de}"></label>
        <label>Até<input name="ate" type="date" value="${filtros.ate}"></label>
        ${gestor ? html`<label>Unidade<select name="unidade"><option value="">Todas</option>${unidades.map(u => html`<option ${u === filtros.unidade ? 'selected' : ''}>${u}</option>`)}</select></label>` : ''}
        <label class="check"><input type="checkbox" name="com_avaria_nova" ${filtros.com_avaria_nova ? 'checked' : ''}> Só com avaria nova</label>
        <button class="primary" type="submit">Buscar</button>
      </form>
      <div id="lista"></div>
    </article>`);
  const form = $('#filtros');
  const buscar = async () => {
    Object.assign(filtros, { placa: form.placa.value.trim(), de: form.de.value, ate: form.ate.value, unidade: form.unidade?.value || '', com_avaria_nova: form.com_avaria_nova.checked });
    const q = new URLSearchParams();
    for (const [k, v] of Object.entries(filtros)) if (v) q.set(k, v === true ? '1' : v);
    const lista = await api(`/vistorias?${q}`);
    render($('#lista'), lista.length ? html`${lista.map(v => html`
      <a class="history-card" href="#/vistoria/${v.id}">
        <div><b>${formatarPlaca(v.placa)} · ${[v.marca, v.modelo].filter(Boolean).join(' ')}</b>
          <small>${dataHora(v.concluida_em)} · ${v.vistoriador} · ${v.unidade || 'Sem unidade'} · ${km(v.hodometro)}</small></div>
        ${Number(v.avarias_novas) ? html`<span class="tag vermelha">${v.avarias_novas} avaria(s) nova(s)</span>` : html`<span class="tag">${Number(v.avarias_total) ? `${v.avarias_total} já existente(s)` : 'Sem avarias'}</span>`}
      </a>`)}${lista.length >= 300 ? html`<p class="hint">Mostrando as 300 mais recentes. Use os filtros para refinar.</p>` : ''}`
      : html`<p class="empty">Nenhuma vistoria encontrada.</p>`);
  };
  form.addEventListener('submit', e => { e.preventDefault(); buscar().catch(err => avisar(err.message)); });
  await buscar();
}

function ampliar(src, titulo) {
  abrirModal(html`<div class="section-heading"><h2>${titulo}</h2><button class="icon-button" data-fechar type="button" aria-label="Fechar">✕</button></div><img class="foto-ampliada" src="${src}" alt="${titulo}">`);
}

export async function telaDetalhe(el, id) {
  const v = await api(`/vistorias/${id}`);
  const novas = v.avarias.filter(a => a.situacao === 'nova');
  const existentes = v.avarias.filter(a => a.situacao === 'existente');
  // Números das novas (1, 2…) e letras das já existentes (A, B…), iguais no desenho e na lista
  const marca = new Map();
  novas.forEach((a, i) => marca.set(a.id, { n: i + 1, tipo: 'nova' }));
  existentes.forEach((a, i) => marca.set(a.id, { n: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'[i] || '•', tipo: 'existente' }));
  const vistas = [...new Set(v.avarias.filter(a => a.vista && a.pos_x != null && acharVista(a.vista)).map(a => a.vista))].map(acharVista);
  const itemAvaria = a => html`
    <div class="damage-item">
      <span class="num ${marca.get(a.id).tipo === 'existente' ? 'existente' : ''}">${marca.get(a.id).n}</span>
      ${a.foto_id ? html`<img src="/api/fotos/${a.foto_id}" data-ampliar="${a.peca} — ${a.problema}" alt="">` : html`<span class="thumb-vazio">—</span>`}
      <div><b>${a.peca} — ${a.problema}</b>
        <small>${a.vista && acharVista(a.vista) ? `${acharVista(a.vista).nome} · ` : ''}${a.observacao || 'Sem observações'}</small>
        ${a.situacao === 'existente' && a.registrada_em ? html`<small>Primeiro registro: ${a.origem_vistoria_id ? html`<a href="#/vistoria/${a.origem_vistoria_id}">${dataHora(a.registrada_em)}</a>` : dataHora(a.registrada_em)} por ${a.registrada_por}</small>` : ''}
      </div>
    </div>`;
  render(el, html`
    <div class="page-title"><div><h1>Vistoria ${formatarPlaca(v.placa)}</h1><p>${dataHora(v.concluida_em)} · ${v.vistoriador}</p></div>
      <div class="botoes">
        <a class="secondary botao" href="/api/vistorias/${v.id}/pdf" target="_blank" rel="noopener">PDF</a>
        ${pode('gestor') ? html`<a class="secondary botao" href="#/veiculo/${v.placa}">Ficha do veículo</a>` : ''}
        ${pode('admin') ? html`<button class="secondary perigo" id="excluir" type="button">Excluir</button>` : ''}
      </div></div>
    <article class="panel">
      <div class="dados">
        <div><span>Veículo</span><b>${[v.marca, v.modelo, v.ano_modelo].filter(Boolean).join(' ') || '—'}</b></div>
        <div><span>Tipo</span><b>${v.tipo_veiculo || '—'}</b></div>
        <div><span>Nº da frota</span><b>${v.numero_frota || '—'}</b></div>
        <div><span>Unidade</span><b>${v.unidade || '—'}</b></div>
        <div><span>Hodômetro</span><b>${km(v.hodometro)}</b></div>
        <div><span>Início → envio</span><b>${v.iniciada_em ? dataHora(v.iniciada_em) : '—'} → ${dataHora(v.recebida_em)}</b></div>
      </div>
      ${v.observacoes ? html`<p class="mt"><b>Observações:</b> ${v.observacoes}</p>` : ''}
    </article>
    <article class="panel"><h2>Fotografias</h2>
      <div class="galeria">${v.fotos.map(f => html`<figure><img src="/api/fotos/${f.id}" data-ampliar="${NOMES_FOTO[f.categoria]}" alt="${NOMES_FOTO[f.categoria]}" loading="lazy"><figcaption>${NOMES_FOTO[f.categoria]}</figcaption></figure>`)}</div>
    </article>
    ${vistas.length ? html`<article class="panel"><h2>Avarias no desenho</h2>
      <div class="galeria-vistas">${vistas.map(vi => html`<figure><figcaption>${vi.nome}</figcaption><div class="diagrama">${svgVista(vi,
        v.avarias.filter(a => a.vista === vi.id && a.pos_x != null).map(a => ({ x: a.pos_x, y: a.pos_y, ...marca.get(a.id) })), { clicavel: false })}</div></figure>`)}</div>
      ${legendaDiagrama()}</article>` : ''}
    <article class="panel"><h2>Avarias novas (${novas.length})</h2>
      <div class="damage-list">${novas.length ? novas.map(itemAvaria) : html`<p class="empty">Nenhuma avaria nova nesta vistoria.</p>`}</div>
    </article>
    ${existentes.length ? html`<article class="panel"><h2>Avarias já existentes confirmadas (${existentes.length})</h2><div class="damage-list">${existentes.map(itemAvaria)}</div></article>` : ''}`);
  el.addEventListener('click', e => {
    const img = e.target.closest('[data-ampliar]');
    if (img) ampliar(img.src, img.dataset.ampliar);
  });
  $('#excluir')?.addEventListener('click', async () => {
    if (!(await confirmar('A vistoria e as fotos dela serão apagadas. Não é possível desfazer.', { titulo: 'Excluir permanentemente?', ok: 'Excluir', perigo: true }))) return;
    try { await api(`/vistorias/${v.id}`, { metodo: 'DELETE' }); avisar('Vistoria excluída.'); ir('#/historico'); }
    catch (err) { avisar(err.message); }
  });
}
