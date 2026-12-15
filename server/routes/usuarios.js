import express from 'express';
import bcrypt from 'bcryptjs';
import { query } from '../db.js';
import { PERFIS, usuarioPublico, validarSenha } from '../auth.js';
import { texto } from '../util.js';

// Só administradores (o exigirPerfil('admin') é aplicado no index)
export const rotasUsuarios = express.Router();

rotasUsuarios.get('/', async (_req, res, next) => {
  try {
    const { rows } = await query('SELECT * FROM usuarios ORDER BY ativo DESC, nome');
    res.json(rows.map(usuarioPublico));
  } catch (e) { next(e); }
});

rotasUsuarios.post('/', async (req, res, next) => {
  try {
    const b = req.body || {};
    const login = String(b.login || '').trim().toLowerCase();
    if (!/^[a-z0-9._-]{3,40}$/.test(login)) return res.status(400).json({ erro: 'Login: 3 a 40 caracteres (letras, números, ponto, hífen).' });
    const nome = texto(b.nome, 120);
    if (!nome) return res.status(400).json({ erro: 'Informe o nome.' });
    if (!PERFIS.includes(b.perfil)) return res.status(400).json({ erro: 'Perfil inválido.' });
    const problema = validarSenha(b.senha);
    if (problema) return res.status(400).json({ erro: problema });
    const hash = await bcrypt.hash(b.senha, 12);
    const r = await query(
      `INSERT INTO usuarios (login, nome, senha_hash, perfil, unidade, trocar_senha)
       VALUES ($1,$2,$3,$4,$5,true) ON CONFLICT (login) DO NOTHING RETURNING *`,
      [login, nome, hash, b.perfil, texto(b.unidade, 120)],
    );
    if (!r.rowCount) return res.status(409).json({ erro: 'Já existe um usuário com esse login.' });
    console.log(`Usuário ${r.rows[0].id} criado pelo usuário ${req.usuario.id}`);
    res.status(201).json(usuarioPublico(r.rows[0]));
  } catch (e) { next(e); }
});

rotasUsuarios.put('/:id', async (req, res, next) => {
  try {
    // Id fora do formato (ex.: /api/usuarios/abc) é "não encontrado", não erro interno do banco
    if (!/^\d{1,9}$/.test(req.params.id)) return res.status(404).json({ erro: 'Usuário não encontrado.' });
    const id = Number(req.params.id);
    const b = req.body || {};
    const atual = (await query('SELECT * FROM usuarios WHERE id = $1', [id])).rows[0];
    if (!atual) return res.status(404).json({ erro: 'Usuário não encontrado.' });
    const nome = texto(b.nome, 120) || atual.nome;
    const perfil = PERFIS.includes(b.perfil) ? b.perfil : atual.perfil;
    const ativo = typeof b.ativo === 'boolean' ? b.ativo : atual.ativo;
    if (id === req.usuario.id && (!ativo || perfil !== 'admin')) {
      return res.status(400).json({ erro: 'Você não pode desativar nem rebaixar o próprio usuário.' });
    }
    let hash = atual.senha_hash;
    let trocar = atual.trocar_senha;
    if (b.senha) {
      const problema = validarSenha(b.senha);
      if (problema) return res.status(400).json({ erro: problema });
      hash = await bcrypt.hash(b.senha, 12);
      trocar = true;
    }
    const unidade = 'unidade' in b ? texto(b.unidade, 120) : atual.unidade;
    const r = await query(
      `UPDATE usuarios SET nome=$1, perfil=$2, unidade=$3, ativo=$4, senha_hash=$5, trocar_senha=$6, atualizado_em=now()
        WHERE id=$7 RETURNING *`,
      [nome, perfil, unidade, ativo, hash, trocar, id],
    );
    if (!ativo || b.senha) await query(`DELETE FROM sessao WHERE (sess->>'usuarioId')::int = $1`, [id]);
    res.json(usuarioPublico(r.rows[0]));
  } catch (e) { next(e); }
});
