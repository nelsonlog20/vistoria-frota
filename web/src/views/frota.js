import { api } from '../api.js';
import { ir } from '../estado.js';
import { html, render, $, avisar, dataHora, km, formatarPlaca, normalizarPlaca, placaValida, abrirModal, confirmar, TIPOS } from '../util.js';

export function editarVeiculo(v, aoSalvar) {
  const novo = !v;
  v ||= { placa: '', tipo: 'Carro/Utilitário', ativo: true };
  abrirModal(html`
    <div class="section-heading"><h2>${novo ? 'Novo veículo' : `Editar ${formatarPlaca(v.placa)}`}</h2><button class="icon-button" data-fechar type="button" aria-label="Fechar">✕</button></div>
    <form id="form-veiculo">
      ${novo ? html`<label>Placa *<input name="placa" required autocapitalize="characters" maxlength="8"></label>` : ''}
      <div class="grid two">
        <label>Tipo<select name="tipo">${TIPOS.map(t => html`<option ${t === v.tipo ? 'selected' : ''}>${t}</option>`)}</select></label>
        <label>Marca<input name="marca" value="${v.marca || ''}"></label>
        <label>Modelo<input name="modelo" value="${v.modelo || ''}"></label>
        <label>Ano/modelo<input name="ano_modelo" value="${v.ano_modelo || ''}"></label>
        <label>Unidade<input name="unidade" value="${v.unidade || ''}"></label>
        <label>Nº da frota<input name="numero_frota" value="${v.numero_frota || ''}"></label>
      </div>
      <label class="check"><input type="checkbox" name="ativo" ${v.ativo ? 'checked' : ''}> Veículo ativo na frota</label>
      <div class="modal-actions"><button class="secondary" data-fechar type="button">Cancelar</button><button class="primary" type="submit">Salvar</button></div>
    </form>`,
  (card, fechar) => {
    const f = $('#form-veiculo', card);
    f.addEventListener('submit', async e => {
      e.preventDefault();
      const placa = novo ? normalizarPlaca(f.placa.value) : v.placa;
      if (!placaValida(placa)) { avisar('Placa inválida.'); return; }
      const corpo = Object.fromEntries(['tipo', 'marca', 'modelo', 'ano_modelo', 'unidade', 'numero_frota'].map(k => [k, f[k].value]));
      corpo.ativo = f.ativo.checked;
      try { const salvo = await api(`/veiculos/${placa}`, { metodo: 'PUT', corpo }); fechar(); avisar('Veículo salvo.'); aoSalvar(salvo); }
      catch (err) { avisar(err.message); }
    });
  });
}

export async function telaFrota(el) {
  render(el, html`
    <div class="page-title"><div><h1>Cadastro da frota</h1><p>Importe a planilha da empresa ou cadastre veículos um a um.</p></div>
      <button class="primary" id="novo" type="button">＋ Novo veículo</button></div>
    <article class="panel"><h2>Importar planilha Excel (.xlsx)</h2>
      <p>Use a aba <b>Veiculos</b> (ou a primeira) com a coluna obrigatória <b>Placa</b>. Também são lidas: Marca, Modelo, Ano_Modelo, Tipo_Veiculo, Unidade e Numero_Frota. Placas já cadastradas são atualizadas.</p>
      <form class="toolbar" id="form-import">
        <input type="file" name="arquivo" accept=".xlsx" required>
        <label class="check"><input type="checkbox" name="inativar"> Inativar veículos que não estão na planilha</label>
        <button class="primary" type="submit">Importar</button>
      </form>
      <p id="status-import" class="hint"></p>
    </article>
    <article class="panel">
      <div class="section-heading"><h2>Veículos</h2><span id="total" class="counter">—</span></div>
      <div class="toolbar"><input id="busca" placeholder="Buscar por placa, marca, modelo, frota ou unidade"><label class="check"><input type="checkbox" id="inativos"> Mostrar inativos</label></div>
      <div class="table-wrap"><table><thead><tr><th>Placa</th><th>Marca</th><th>Modelo</th><th>Ano</th><th>Tipo</th><th>Unidade</th><th>Frota</th><th></th></tr></thead><tbody id="linhas"></tbody></table></div>
    </article>`);

  let timer;
  const carregar = async () => {
    const q = new URLSearchParams({ busca: $('#busca').value.trim() });
    if ($('#inativos').checked) q.set('inativos', '1');
    const lista = await api(`/veiculos?${q}`);
    $('#total').textContent = `${lista.length} veículo(s)`;
    render($('#linhas'), lista.length ? html`${lista.map(v => html`
      <tr class="clicavel ${v.ativo ? '' : 'inativo'}" data-placa="${v.placa}">
        <td><b>${formatarPlaca(v.placa)}</b></td><td>${v.marca || '—'}</td><td>${v.modelo || '—'}</td><td>${v.ano_modelo || '—'}</td>
        <td>${v.tipo}</td><td>${v.unidade || '—'}</td><td>${v.numero_frota || '—'}</td><td>${v.ativo ? '' : 'Inativo'}</td>
      </tr>`)}` : html`<tr><td colspan="8" class="empty">Nenhum veículo.</td></tr>`);
  };
  $('#busca').addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(() => carregar().catch(e => avisar(e.message)), 300); });
  $('#inativos').addEventListener('change', carregar);
  $('#linhas').addEventListener('click', e => { const tr = e.target.closest('[data-placa]'); if (tr) ir(`#/veiculo/${tr.dataset.placa}`); });
  $('#novo').addEventListener('click', () => editarVeiculo(null, v => ir(`#/veiculo/${v.placa}`)));

  const f = $('#form-import');
  f.addEventListener('submit', async e => {
    e.preventDefault();
    const arquivo = f.arquivo.files[0];
    if (!arquivo) return;
    if (f.inativar.checked && !(await confirmar('Veículos que não estão na planilha serão marcados como inativos.', { titulo: 'Inativar veículos ausentes?', ok: 'Importar e inativar', perigo: true }))) return;
    const form = new FormData();
    form.append('arquivo', arquivo);
    form.append('inativar_ausentes', f.inativar.checked ? 'true' : 'false');
    const st = $('#status-import');
    st.textContent = 'Importando…';
    try {
      const r = await api('/veiculos/importar', { metodo: 'POST', form });
      st.textContent = `${r.importados} veículo(s) importado(s)${r.inativados ? `, ${r.inativados} inativado(s)` : ''}.` +
        (r.total_invalidas ? ` ${r.total_invalidas} linha(s) com placa inválida ignorada(s): ${r.invalidas.join(', ')}` : '');
      avisar('Importação concluída.');
      f.reset();
      carregar();
    } catch (err) { st.textContent = `Erro: ${err.message}`; }
  });
  await carregar();
}

export async function telaVeiculo(el, placa) {
  const { veiculo: v, vistorias, avarias } = await api(`/veiculos/ficha/${placa}`);
  render(el, html`
    <div class="page-title"><div><h1>${formatarPlaca(v.placa)}</h1><p>${[v.marca, v.modelo, v.ano_modelo].filter(Boolean).join(' ') || 'Sem marca/modelo'} · ${v.tipo}${v.ativo ? '' : ' · INATIVO'}</p></div>
      <button class="secondary" id="editar" type="button">Editar</button></div>
    <article class="panel"><div class="dados">
      <div><span>Unidade</span><b>${v.unidade || '—'}</b></div>
      <div><span>Nº da frota</span><b>${v.numero_frota || '—'}</b></div>
      <div><span>Vistorias</span><b>${vistorias.length}</b></div>
      <div><span>Último hodômetro</span><b>${vistorias[0] ? km(vistorias[0].hodometro) : '—'}</b></div>
    </div></article>
    <article class="panel"><h2>Avarias em aberto (${avarias.length})</h2>
      <p class="hint">Conforme a vistoria mais recente.</p>
      <div class="damage-list">${avarias.length ? avarias.map(a => html`
        <div class="damage-item">
          ${a.foto_id ? html`<img src="/api/fotos/${a.foto_id}" alt="" loading="lazy">` : html`<span class="thumb-vazio">—</span>`}
          <div><b>${a.peca} — ${a.problema}</b><small>Registrada em ${dataHora(a.registrada_em)} por ${a.registrada_por || '—'}${a.observacao ? ` · ${a.observacao}` : ''}</small></div>
        </div>`) : html`<p class="empty">Nenhuma avaria em aberto.</p>`}</div>
    </article>
    <article class="panel"><h2>Histórico de vistorias</h2>
      ${vistorias.length ? html`<div class="table-wrap"><table><thead><tr><th>Data</th><th>Vistoriador</th><th>Unidade</th><th>Hodômetro</th><th>Avarias novas</th></tr></thead><tbody>
        ${vistorias.map(x => html`<tr class="clicavel" data-id="${x.id}"><td>${dataHora(x.concluida_em)}</td><td>${x.vistoriador}</td><td>${x.unidade || '—'}</td><td>${km(x.hodometro)}</td><td>${Number(x.avarias_novas) ? html`<span class="tag vermelha">${x.avarias_novas}</span>` : '0'}</td></tr>`)}
      </tbody></table></div>` : html`<p class="empty">Nenhuma vistoria ainda.</p>`}
    </article>`);
  $('#editar').addEventListener('click', () => editarVeiculo(v, () => ir(`#/veiculo/${v.placa}`)));
  el.querySelector('tbody')?.addEventListener('click', e => { const tr = e.target.closest('[data-id]'); if (tr) ir(`#/vistoria/${tr.dataset.id}`); });
}
