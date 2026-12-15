// Pedidos que alteram dados só são aceitos da própria origem. Os sistemas do portal ficam todos no
// mesmo endereço, mudando só a porta: para o navegador são o "mesmo site", e o cookie sameSite=lax
// não impede que a página de outro sistema envie um formulário para cá com a sessão do usuário.
const METODOS_SEGUROS = new Set(['GET', 'HEAD', 'OPTIONS']);

export function origemAceita(req) {
  if (METODOS_SEGUROS.has(req.method)) return true;
  const origem = req.get('origin');
  if (origem) {
    // O Caddy do portal repassa o Host original; X-Forwarded-Host cobre proxies que o reescrevem
    const hosts = [req.get('host'), req.get('x-forwarded-host')].filter(Boolean).map(h => h.toLowerCase());
    try { return hosts.includes(new URL(origem).host); } catch { return false; }
  }
  // Sem Origin (cliente fora do navegador): recusa só se o navegador indicar outro site
  return !['cross-site', 'same-site'].includes(req.get('sec-fetch-site'));
}

export function exigirMesmaOrigem(req, res, next) {
  if (origemAceita(req)) return next();
  console.error(`Pedido ${req.method} ${req.originalUrl} recusado: origem ${req.get('origin') || 'ausente'} diferente do sistema`);
  res.status(403).json({ erro: 'Pedido recusado: origem diferente do sistema.' });
}
