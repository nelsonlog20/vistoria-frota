// Login próprio do sistema (R2), perfis (R3) e primeiro administrador (R7)
import express from 'express';
import bcrypt from 'bcryptjs';
import { query } from './db.js';

export const PERFIS = ['vistoriador', 'gestor', 'admin'];
const NIVEL = { vistoriador: 1, gestor: 2, admin: 3 };

export function usuarioPublico(u) {
  return {
    id: u.id, login: u.login, nome: u.nome, perfil: u.perfil,
    unidade: u.unidade, ativo: u.ativo, trocar_senha: u.trocar_senha,
  };
}

export function validarSenha(senha) {
  if (typeof senha !== 'string' || senha.length < 8) return 'A senha deve ter pelo menos 8 caracteres.';
  if (senha.length > 200) return 'Senha longa demais.';
  return null;
}

// R7: cria o primeiro administrador a partir das variáveis, só se não existir
export async function criarAdminInicial() {
  const login = (process.env.ADMIN_INICIAL_LOGIN || '').trim().toLowerCase();
  const nome = (process.env.ADMIN_INICIAL_NOME || '').trim() || 'Administrador';
  const senha = process.env.ADMIN_INICIAL_SENHA || '';
  if (!login || !senha) {
    const { rowCount } = await query("SELECT 1 FROM usuarios WHERE perfil = 'admin' AND ativo");
    if (!rowCount) console.error('Nenhum administrador cadastrado: preencha ADMIN_INICIAL_LOGIN e ADMIN_INICIAL_SENHA.');
    return;
  }
  const hash = await bcrypt.hash(senha, 12);
  const r = await query(
    `INSERT INTO usuarios (login, nome, senha_hash, perfil, trocar_senha)
     VALUES ($1, $2, $3, 'admin', true) ON CONFLICT (login) DO NOTHING`,
    [login, nome, hash],
  );
  if (r.rowCount) console.log(`Primeiro administrador criado: ${login}`);
}

// Carrega o usuário da sessão a cada pedido (respeita desativação e troca de perfil)
export async function carregarUsuario(req, _res, next) {
  req.usuario = null;
  const id = req.session?.usuarioId;
  if (!id) return next();
  try {
    const { rows } = await query('SELECT * FROM usuarios WHERE id = $1', [id]);
    if (rows[0]?.ativo) req.usuario = rows[0];
    else req.session.destroy(() => {});
    next();
  } catch (e) { next(e); }
}

export function exigirLogin(req, res, next) {
  if (!req.usuario) return res.status(401).json({ erro: 'Entre novamente para continuar.' });
  if (req.usuario.trocar_senha) return res.status(403).json({ erro: 'Troque sua senha para continuar.', codigo: 'TROCAR_SENHA' });
  next();
}

export const exigirPerfil = minimo => (req, res, next) => {
  if (NIVEL[req.usuario?.perfil] >= NIVEL[minimo]) return next();
  res.status(403).json({ erro: 'Seu perfil não tem permissão para esta ação.' });
};

// Limite de tentativas de login, em memória: 10 erros por IP + login e 30 por IP (qualquer login)
// em 15 minutos. Com login_portal = false o sistema fica aberto na rede e este login é a única
// barreira; o limite por IP impede testar muitos logins diferentes a partir do mesmo aparelho.
const JANELA_MS = 15 * 60 * 1000;
const MAX_CHAVES = 10_000;
const MAX_POR_LOGIN = 10;
const MAX_POR_IP = 30;
const tentativas = new Map();
function bloqueado(chave, limite = MAX_POR_LOGIN) {
  const t = tentativas.get(chave);
  if (!t) return false;
  if (Date.now() - t.inicio > JANELA_MS) { tentativas.delete(chave); return false; }
  return t.n >= limite;
}
function falhou(chave) {
  const t = tentativas.get(chave);
  if (!t || Date.now() - t.inicio > JANELA_MS) {
    tentativas.delete(chave);
    // Teto de memória: descarta a chave mais antiga (o Map mantém a ordem de inserção)
    if (tentativas.size >= MAX_CHAVES) tentativas.delete(tentativas.keys().next().value);
    tentativas.set(chave, { n: 1, inicio: Date.now() });
  } else t.n++;
}
// Remove as janelas vencidas periodicamente, para a tabela não crescer sem limite
setInterval(() => {
  const limite = Date.now() - JANELA_MS;
  for (const [chave, t] of tentativas) if (t.inicio < limite) tentativas.delete(chave);
}, JANELA_MS).unref();

export const rotasAuth = express.Router();

rotasAuth.post('/login', async (req, res, next) => {
  try {
    const login = String(req.body?.login || '').trim().toLowerCase();
    const senha = String(req.body?.senha || '');
    const chave = `${req.ip}|${login}`;
    const chaveIp = `ip|${req.ip}`;
    if (bloqueado(chave) || bloqueado(chaveIp, MAX_POR_IP)) {
      return res.status(429).json({ erro: 'Muitas tentativas. Aguarde 15 minutos.' });
    }
    const { rows } = await query('SELECT * FROM usuarios WHERE login = $1', [login]);
    const u = rows[0];
    if (!u || !u.ativo || !(await bcrypt.compare(senha, u.senha_hash))) {
      falhou(chave);
      falhou(chaveIp);
      if (bloqueado(chaveIp, MAX_POR_IP)) console.error(`Login: IP ${req.ip} bloqueado por 15 minutos após ${MAX_POR_IP} tentativas erradas`);
      return res.status(401).json({ erro: 'Login ou senha incorretos.' });
    }
    tentativas.delete(chave);
    req.session.regenerate(err => {
      if (err) return next(err);
      req.session.usuarioId = u.id;
      res.json({ usuario: usuarioPublico(u) });
    });
  } catch (e) { next(e); }
});

// Critério de pronto (R14): sem login, toda rota de /api, exceto saúde e login, responde 401
rotasAuth.post('/logout', (req, res) => {
  const conectado = Boolean(req.usuario);
  req.session.destroy(() => {
    if (!conectado) return res.status(401).json({ erro: 'Não conectado.' });
    res.json({ ok: true });
  });
});

rotasAuth.get('/me', (req, res) => {
  if (!req.usuario) return res.status(401).json({ erro: 'Não conectado.' });
  res.json({ usuario: usuarioPublico(req.usuario) });
});

rotasAuth.post('/trocar-senha', async (req, res, next) => {
  try {
    if (!req.usuario) return res.status(401).json({ erro: 'Não conectado.' });
    const { atual, nova } = req.body || {};
    if (!(await bcrypt.compare(String(atual || ''), req.usuario.senha_hash))) {
      return res.status(400).json({ erro: 'Senha atual incorreta.' });
    }
    const problema = validarSenha(nova);
    if (problema) return res.status(400).json({ erro: problema });
    if (nova === atual) return res.status(400).json({ erro: 'A nova senha deve ser diferente da atual.' });
    const hash = await bcrypt.hash(nova, 12);
    const { rows } = await query(
      'UPDATE usuarios SET senha_hash = $1, trocar_senha = false, atualizado_em = now() WHERE id = $2 RETURNING *',
      [hash, req.usuario.id],
    );
    res.json({ usuario: usuarioPublico(rows[0]) });
  } catch (e) { next(e); }
});
