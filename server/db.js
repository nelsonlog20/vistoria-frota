// Conexão com o PostgreSQL do servidor (R5): DATABASE_URL, pool máx. 8, SSL só com sslmode=require.
// No portal, DATABASE_URL vem de [banco.configuracoes] no manifesto:
//   postgresql://app_vistoria_frota:<senha>@log20-postgres:5432/vistoria_frota?sslmode=disable
// (banco e usuário criados pelo portal; o usuário é dono do banco e não é superusuário).
import pg from 'pg';

if (!process.env.DATABASE_URL) {
  console.error('DATABASE_URL não configurada.');
  process.exit(1);
}

export const sslDaUrl = url => (new URL(url).searchParams.get('sslmode') === 'require' ? { rejectUnauthorized: false } : false);

export const pool = new pg.Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: sslDaUrl(process.env.DATABASE_URL),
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
