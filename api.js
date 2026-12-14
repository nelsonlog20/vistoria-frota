// Chamadas sempre relativas (/api/...) — R11
export class ErroApi extends Error {
  constructor(status, msg, codigo) { super(msg); this.status = status; this.codigo = codigo; }
}

let aoSair = () => {};
export function quandoSessaoExpirar(fn) { aoSair = fn; }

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
    const erro = new ErroApi(r.status, dados?.erro || `Erro ${r.status}`, dados?.codigo);
    if (r.status === 401 && !caminho.startsWith('/auth/')) aoSair(erro);
    if (r.status === 403 && dados?.codigo === 'TROCAR_SENHA') aoSair(erro);
    throw erro;
  }
  return dados;
}
