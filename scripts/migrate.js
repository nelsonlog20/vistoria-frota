// Aplica as migrações de migrations/ em ordem (R6). Seguro rodar mais de uma vez.
// No portal roda duas vezes por atualização: em `antes_de_iniciar` (container temporário com a
// imagem nova) e no CMD do container. A trava abaixo impede que duas execuções se sobreponham.
import fs from 'node:fs';
import path from 'node:path';
import pg from 'pg';

if (!process.env.DATABASE_URL) {
  console.error('DATABASE_URL não configurada.');
  process.exit(1);
}

const url = new URL(process.env.DATABASE_URL);
const client = new pg.Client({
  connectionString: process.env.DATABASE_URL,
  ssl: url.searchParams.get('sslmode') === 'require' ? { rejectUnauthorized: false } : false,
  connectionTimeoutMillis: 5000,
  application_name: 'vistoria-frota-migracoes',
});

// O banco do portal pode subir alguns segundos depois do sistema (reinício do servidor)
for (let i = 1; ; i++) {
  try { await client.connect(); break; }
  catch (e) {
    if (i >= 10) { console.error(`Banco indisponível: ${e.message}`); process.exit(1); }
    await new Promise(r => setTimeout(r, 3000));
  }
}

// Trava de sessão: liberada no fim ou automaticamente se o processo cair
await client.query("SELECT pg_advisory_lock(hashtext('vistoria-frota:migracoes'))");

await client.query('CREATE TABLE IF NOT EXISTS schema_migrations (nome text PRIMARY KEY, aplicada_em timestamptz NOT NULL DEFAULT now())');
const pasta = path.resolve('migrations');
for (const nome of fs.readdirSync(pasta).filter(f => f.endsWith('.sql')).sort()) {
  const { rowCount } = await client.query('SELECT 1 FROM schema_migrations WHERE nome = $1', [nome]);
  if (rowCount) continue;
  await client.query('BEGIN');
  try {
    await client.query(fs.readFileSync(path.join(pasta, nome), 'utf8'));
    await client.query('INSERT INTO schema_migrations (nome) VALUES ($1)', [nome]);
    await client.query('COMMIT');
    console.log(`Migração aplicada: ${nome}`);
  } catch (e) {
    await client.query('ROLLBACK');
    console.error(`Falha na migração ${nome}: ${e.message}`);
    process.exit(1);
  }
}
await client.query("SELECT pg_advisory_unlock(hashtext('vistoria-frota:migracoes'))");
await client.end();
console.log('Migrações em dia.');
