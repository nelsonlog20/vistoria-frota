import './styles.css';
import { api, quandoSessaoExpirar } from './api.js';
import { estado, pode, ir } from './estado.js';
import { html, render, $, avisar } from './util.js';
import { processarFila, listarFila } from './local.js';
import { telaLogin, telaSenha } from './views/login.js';
import { telaNova } from './views/nova.js';
import { telaHistorico, telaDetalhe } from './views/historico.js';
import { telaFrota, telaVeiculo } from './views/frota.js';
import { telaUsuarios } from './views/usuarios.js';


const rotas = [
  [/^#\/nova$/, telaNova, 'vistoriador'],
  [/^#\/historico$/, telaHistorico, 'vistoriador'],
  [/^#\/vistoria\/([0-9a-f-]{36})$/, telaDetalhe, 'vistoriador'],
  [/^#\/frota$/, telaFrota, 'gestor'],
  [/^#\/veiculo\/([A-Z0-9]{7})$/, telaVeiculo, 'gestor'],
  [/^#\/usuarios$/, telaUsuarios, 'admin'],
];


function cabecalho(ativo) {
  const u = estado.usuario;
  const aba = (hash, rotulo) => html`<a class="tab ${ativo === hash ? 'active' : ''}" href="${hash}">${rotulo}</a>`;
  return html`
    <header>
      <div class="brand"><span class="mark">VF</span><div><strong>Vistoria da Frota</strong><small>${u.nome} · ${u.perfil}${u.unidade ? ` · ${u.unidade}` : ''}</small></div></div>
      <nav>
        ${aba('#/nova', 'Nova vistoria')}
        ${aba('#/historico', pode('gestor') ? 'Histórico' : 'Minhas vistorias')}
        ${pode('gestor') && aba('#/frota', 'Frota')}
        ${pode('admin') && aba('#/usuarios', 'Usuários')}
        <button class="tab" id="sair" type="button">Sair</button>
      </nav>
    </header>
    <div id="fila-aviso" class="fila-aviso" hidden></div>
    <main id="conteudo"></main>`;
}

async function atualizarFila(tentarEnviar = true) {
  if (!estado.usuario) return;
  let pendentes;
  if (tentarEnviar && navigator.onLine) {
    const r = await processarFila(estado.usuario.id);
    if (r.enviadas) avisar(`${r.enviadas} vistoria(s) pendente(s) enviada(s).`);
    pendentes = r.pendentes;
  } else {
    pendentes = (await listarFila()).filter(i => i.usuario_id === estado.usuario.id).length;
  }
  const el = $('#fila-aviso');
  if (!el) return;
  el.hidden = !pendentes;
  if (pendentes) {
    render(el, html`<span>⏳ ${pendentes} vistoria(s) guardada(s) neste aparelho aguardando conexão.</span><button class="secondary" id="enviar-fila" type="button">Enviar agora</button>`);
    $('#enviar-fila').onclick = () => atualizarFila(true);
  }
}

async function navegar() {
  const app = $('#app');
  if (!estado.usuario) return telaLogin(app, entrar);
  if (estado.usuario.trocar_senha) return telaSenha(app, true, u => { estado.usuario = u; ir('#/nova'); });
  const hash = location.hash || '#/nova';
  const rota = rotas.find(([re]) => re.test(hash));
  if (!rota || !pode(rota[2])) { location.hash = '#/nova'; return; }
  const base = '#/' + hash.split('/')[1];
  const ativo = { '#/vistoria': '#/historico', '#/veiculo': '#/frota' }[base] || base;
  render(app, cabecalho(ativo));
  $('#sair').onclick = sair;
  atualizarFila(false);
  try { await rota[1]($('#conteudo'), ...hash.match(rota[0]).slice(1)); }
  catch (e) { if (e.status !== 401) render($('#conteudo'), html`<article class="panel"><p class="erro">${e.message}</p></article>`); }
}

function entrar(usuario) {
  estado.usuario = usuario;
  if (!location.hash || location.hash === '#/') location.hash = '#/nova';
  navegar();
  setTimeout(() => atualizarFila(true), 500);
}

async function sair() {
  await api('/auth/logout', { metodo: 'POST' }).catch(() => {});
  estado.usuario = null;
  navegar();
}

quandoSessaoExpirar(erro => {
  if (erro.codigo === 'TROCAR_SENHA') { estado.usuario = { ...estado.usuario, trocar_senha: true }; navegar(); return; }
  estado.usuario = null;
  avisar('Sua sessão terminou. Entre novamente — a vistoria em andamento continua guardada.');
  navegar();
});

window.addEventListener('hashchange', navegar);
window.addEventListener('online', () => atualizarFila(true));
window.addEventListener('fila-mudou', () => atualizarFila(false));
setInterval(() => atualizarFila(true), 60_000);

(async () => {
  try { estado.usuario = (await api('/auth/me')).usuario; }
  catch { estado.usuario = null; }
  navegar();
  if (estado.usuario) atualizarFila(true);
})();
