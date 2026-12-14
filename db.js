// Conexão com o PostgreSQL do servidor (R5): DATABASE_URL, pool máx. 8, SSL só com sslmode=require
import pg from 'pg';

if (!process.env.DATABASE_URL) {
  console.error('DATABASE_URL não configurada.');
  process.exit(1);
}

const url = new URL(process.env.DATABASE_URL);

export const pool = new pg.Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: url.searchParams.get('sslmode') === 'require' ? { rejectUnauthorized: false } : false,
  max: 8,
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
