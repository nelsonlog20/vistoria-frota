// Chamadas sempre relativas (/api/...) — R11
export class ErroApi extends Error {
  constructor(status, msg, codigo) { super(msg); this.status = status; this.codigo = codigo; }
}

let aoSair = () => {};
export function quandoSessaoExpirar(fn) { aoSair = fn; }

// O servidor marca toda resposta de /api com este cabeçalho. Um 401/403 sem ele veio do portal
// (Caddy): a sessão do portal venceu ou o acesso ao sistema foi retirado. Nesse caso o login
// próprio não resolve; é preciso recarregar a página para o portal mostrar o login dele.
const CABECALHO_SISTEMA = 'X-Vistoria-Frota';
const CHAVE_RECARGA = 'vistoria-frota:recarga-portal';

function recarregarParaPortal() {
  // Evita laço de recargas se algo no caminho remover o cabeçalho (no máximo 1 a cada 30 s)
  try {
    const ultima = Number(sessionStorage.getItem(CHAVE_RECARGA) || 0);
    if (Date.now() - ultima < 30_000) return false;
    sessionStorage.setItem(CHAVE_RECARGA, String(Date.now()));
  } catch { /* armazenamento indisponível no WebView: recarrega mesmo assim */ }
  setTimeout(() => location.reload(), 1200);
  return true;
}

export async function api(caminho, { metodo = 'GET', corpo, form } = {}) {
  const opcoes = { method: metodo, credentials: 'same-origin', headers: { Accept: 'application/json' } };
  if (form) opcoes.body = form;
  else if (corpo !== undefined) {
    opcoes.headers['Content-Type'] = 'application/json';
    opcoes.body = JSON.stringify(corpo);
  }
  let r;
  try { r = await fetch(`/api${caminho}`, opcoes); }
  catch { throw new ErroApi(0, 'Sem conexão com o servidor.'); }
  let dados = null;
  try { dados = await r.json(); } catch { /* resposta sem JSON */ }
  if (!r.ok) {
    if ((r.status === 401 || r.status === 403) && !r.headers.get(CABECALHO_SISTEMA)) {
      const msg = recarregarParaPortal()
        ? 'Sessão do portal encerrada. Abrindo o login do portal…'
        : 'Sessão do portal encerrada. Feche e abra o aplicativo para entrar de novo.';
      throw new ErroApi(r.status, msg, 'PORTAL');
    }
    const erro = new ErroApi(r.status, dados?.erro || `Erro ${r.status}`, dados?.codigo);
    if (r.status === 401 && !caminho.startsWith('/auth/')) aoSair(erro);
    if (r.status === 403 && dados?.codigo === 'TROCAR_SENHA') aoSair(erro);
    throw erro;
  }
  return dados;
}
