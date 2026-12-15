// Configuração da conexão com o PostgreSQL (R5), usada pelo servidor e pelas migrações.
//
// Duas formas, nesta ordem:
// 1. DATABASE_URL (string completa). SSL só com ?sslmode=require (ex.: banco fora do servidor).
// 2. DB_HOST, DB_PORT, DB_NAME, DB_USER e DB_PASSWORD. É a forma que o assistente "Nova solução"
//    do portal reconhece para oferecer o banco do servidor: com [banco] no manifesto, o portal cria
//    o banco vistoria_frota e o usuário app_vistoria_frota (sem superusuário) e preenche essas
//    variáveis (host log20-postgres, porta 5432). Sem SSL: a conexão não sai da rede interna.
//
// Exceção à R5 (que pede DATABASE_URL), aprovada pelo responsável em 15/12/2026: o assistente do
// portal não oferece o banco do servidor para projetos com Dockerfile que leem só DATABASE_URL.

export function configConexao() {
  const url = (process.env.DATABASE_URL || '').trim();
  if (url) {
    let ssl = false;
    try { ssl = new URL(url).searchParams.get('sslmode') === 'require' ? { rejectUnauthorized: false } : false; }
    catch { throw new Error('DATABASE_URL inválida.'); }
    return { connectionString: url, ssl };
  }
  const host = (process.env.DB_HOST || '').trim();
  const database = (process.env.DB_NAME || '').trim();
  const user = (process.env.DB_USER || '').trim();
  if (host && database && user) {
    return {
      host, database, user,
      port: Number(process.env.DB_PORT || 5432),
      password: process.env.DB_PASSWORD || '',
      ssl: false,
    };
  }
  return null;
}

// Para logs: onde o sistema está conectando, sem senha
export function descreverConexao(cfg) {
  if (cfg.connectionString) {
    const u = new URL(cfg.connectionString);
    return `${u.hostname}:${u.port || 5432}${u.pathname} (DATABASE_URL${cfg.ssl ? ', SSL' : ''})`;
  }
  return `${cfg.host}:${cfg.port}/${cfg.database} (DB_*)`;
}

export const MSG_SEM_BANCO = 'Banco não configurado: preencha DATABASE_URL ou DB_HOST, DB_NAME, DB_USER e DB_PASSWORD (R5).';
