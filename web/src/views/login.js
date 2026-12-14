import { api } from '../api.js';
import { html, render, $, avisar } from '../util.js';

export function telaLogin(app, aoEntrar) {
  render(app, html`
    <div class="login-wrap">
      <form class="panel login-card" id="form-login">
        <div class="brand brand-login"><span class="mark">VF</span><div><strong>Vistoria da Frota</strong><small>Inspeção e registro de avarias</small></div></div>
        <label>Login<input name="login" autocomplete="username" autocapitalize="none" required></label>
        <label>Senha<input name="senha" type="password" autocomplete="current-password" required></label>
        <p class="erro" id="erro-login" hidden></p>
        <button class="primary large largura-total" type="submit">Entrar</button>
      </form>
    </div>`);
  const form = $('#form-login');
  form.login.focus();
  form.addEventListener('submit', async e => {
    e.preventDefault();
    const btn = form.querySelector('button');
    btn.disabled = true;
    try {
      const { usuario } = await api('/auth/login', { metodo: 'POST', corpo: { login: form.login.value, senha: form.senha.value } });
      aoEntrar(usuario);
    } catch (err) {
      const el = $('#erro-login');
      el.hidden = false;
      el.textContent = err.message;
    } finally { btn.disabled = false; }
  });
}

export function telaSenha(app, obrigatoria, aoTrocar) {
  render(app, html`
    <div class="login-wrap">
      <form class="panel login-card" id="form-senha">
        <h2>${obrigatoria ? 'Crie sua senha' : 'Trocar senha'}</h2>
        <p>${obrigatoria ? 'Primeiro acesso: troque a senha temporária por uma senha só sua.' : ''}</p>
        <label>Senha atual<input name="atual" type="password" autocomplete="current-password" required></label>
        <label>Nova senha (mínimo 8 caracteres)<input name="nova" type="password" autocomplete="new-password" minlength="8" required></label>
        <label>Repita a nova senha<input name="repete" type="password" autocomplete="new-password" minlength="8" required></label>
        <p class="erro" id="erro-senha" hidden></p>
        <button class="primary large largura-total" type="submit">Salvar senha</button>
      </form>
    </div>`);
  const form = $('#form-senha');
  form.addEventListener('submit', async e => {
    e.preventDefault();
    const el = $('#erro-senha');
    if (form.nova.value !== form.repete.value) { el.hidden = false; el.textContent = 'As senhas novas não conferem.'; return; }
    try {
      const { usuario } = await api('/auth/trocar-senha', { metodo: 'POST', corpo: { atual: form.atual.value, nova: form.nova.value } });
      avisar('Senha alterada.');
      aoTrocar(usuario);
    } catch (err) { el.hidden = false; el.textContent = err.message; }
  });
}
