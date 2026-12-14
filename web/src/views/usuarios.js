import { api } from '../api.js';
import { estado } from '../estado.js';
import { html, render, $, avisar, abrirModal } from '../util.js';

const PERFIS = { vistoriador: 'Vistoriador', gestor: 'Gestor', admin: 'Administrador' };

function formulario(u, unidades) {
  const novo = !u;
  u ||= { perfil: 'vistoriador', ativo: true };
  return html`
    <div class="section-heading"><h2>${novo ? 'Novo usuário' : `Editar ${u.login}`}</h2><button class="icon-button" data-fechar type="button" aria-label="Fechar">✕</button></div>
    <form id="form-usuario">
      ${novo ? html`<label>Login *<input name="login" required autocapitalize="none" placeholder="ex.: joao.silva"></label>` : ''}
      <label>Nome *<input name="nome" required value="${u.nome || ''}"></label>
      <div class="grid two">
        <label>Perfil<select name="perfil">${Object.entries(PERFIS).map(([k, n]) => html`<option value="${k}" ${k === u.perfil ? 'selected' : ''}>${n}</option>`)}</select></label>
        <label>Unidade<input name="unidade" list="lista-unid" value="${u.unidade || ''}" placeholder="Vazio = todas (gestor)"></label>
      </div>
      <datalist id="lista-unid">${unidades.map(x => html`<option value="${x}">`)}</datalist>
      <label>${novo ? 'Senha temporária *' : 'Nova senha temporária (deixe vazio para manter)'}<input name="senha" type="text" minlength="8" autocomplete="off" ${novo ? 'required' : ''}></label>
      <p class="hint">A pessoa será obrigada a trocar a senha temporária no primeiro acesso.</p>
      ${novo ? '' : html`<label class="check"><input type="checkbox" name="ativo" ${u.ativo ? 'checked' : ''}> Usuário ativo</label>`}
      <div class="modal-actions"><button class="secondary" data-fechar type="button">Cancelar</button><button class="primary" type="submit">Salvar</button></div>
    </form>`;
}

export async function telaUsuarios(el) {
  const unidades = await api('/veiculos/unidades').catch(() => []);
  render(el, html`
    <div class="page-title"><div><h1>Usuários</h1><p>Quem pode entrar no sistema e o que cada um pode fazer.</p></div>
      <button class="primary" id="novo" type="button">＋ Novo usuário</button></div>
    <article class="panel">
      <p class="hint"><b>Vistoriador:</b> faz vistorias e vê as próprias. <b>Gestor:</b> vê as vistorias da sua unidade (ou de todas, se sem unidade), gera PDF e mantém a frota. <b>Administrador:</b> tudo, inclusive usuários e exclusão de vistorias.</p>
      <div class="table-wrap"><table><thead><tr><th>Nome</th><th>Login</th><th>Perfil</th><th>Unidade</th><th>Situação</th></tr></thead><tbody id="linhas"></tbody></table></div>
    </article>`);
  let lista = [];
  const carregar = async () => {
    lista = await api('/usuarios');
    render($('#linhas'), html`${lista.map(u => html`
      <tr class="clicavel ${u.ativo ? '' : 'inativo'}" data-id="${u.id}">
        <td><b>${u.nome}</b></td><td>${u.login}</td><td>${PERFIS[u.perfil]}</td><td>${u.unidade || 'Todas'}</td>
        <td>${!u.ativo ? 'Inativo' : u.trocar_senha ? 'Aguardando 1º acesso' : 'Ativo'}</td>
      </tr>`)}`);
  };
  const abrir = u => abrirModal(formulario(u, unidades), (card, fechar) => {
    const f = $('#form-usuario', card);
    f.addEventListener('submit', async e => {
      e.preventDefault();
      const corpo = { nome: f.nome.value, perfil: f.perfil.value, unidade: f.unidade.value };
      if (f.senha.value) corpo.senha = f.senha.value;
      try {
        if (u) { corpo.ativo = f.ativo.checked; await api(`/usuarios/${u.id}`, { metodo: 'PUT', corpo }); }
        else { corpo.login = f.login.value; await api('/usuarios', { metodo: 'POST', corpo }); }
        fechar(); avisar('Usuário salvo.'); carregar();
        if (u?.id === estado.usuario.id) Object.assign(estado.usuario, { nome: corpo.nome, unidade: corpo.unidade });
      } catch (err) { avisar(err.message); }
    });
  });
  $('#novo').addEventListener('click', () => abrir(null));
  $('#linhas').addEventListener('click', e => { const tr = e.target.closest('[data-id]'); if (tr) abrir(lista.find(u => u.id === Number(tr.dataset.id))); });
  await carregar();
}
