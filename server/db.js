// Pool de conexões com o PostgreSQL do servidor (R5): pool máx. 8, SSL só com sslmode=require.
// De onde vem a conexão (DATABASE_URL ou DB_*): ver server/conexao.js.
import pg from 'pg';
import { configConexao, descreverConexao, MSG_SEM_BANCO } from './conexao.js';

let conexao;
try { conexao = configConexao(); } catch (e) { console.error(e.message); process.exit(1); }
if (!conexao) {
  console.error(MSG_SEM_BANCO);
  process.exit(1);
}
console.log(`Banco: ${descreverConexao(conexao)}`);

export const pool = new pg.Pool({
  ...conexao,
  max: 8,
  // R12: com o banco travado, /api/health responde 503 em até ~2,5 s em vez de ficar pendurada
  connectionTimeoutMillis: 2500,
  // Devolve conexões ociosas: o PostgreSQL do portal é dividido entre todas as soluções
  idleTimeoutMillis: 30_000,
  // Identifica as conexões no pgAdmin do portal (pg_stat_activity)
  application_name: 'vistoria-frota',
});

pool.on('error', e => console.error('Erro no pool do banco:', e.message));

export const query = (text, params) => pool.query(text, params);

export async function transacao(fn) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const r = await fn(client);
    await client.query('COMMIT');
    return r;
  } catch (e) {
    await client.query('ROLLBACK').catch(() => {});
    throw e;
  } finally {
    client.release();
  }
}

export async function esperarBanco() {
  for (let i = 1; ; i++) {
    try { await pool.query('SELECT 1'); return; }
    catch (e) {
      if (i >= 10) throw e;
      await new Promise(r => setTimeout(r, 3000));
    }
  }
}
