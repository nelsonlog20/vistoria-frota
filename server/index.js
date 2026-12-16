import path from 'node:path';
import fs from 'node:fs';
import express from 'express';
import session from 'express-session';
import connectPg from 'connect-pg-simple';
import helmet from 'helmet';
import { pool, esperarBanco } from './db.js';
import { rotasAuth, carregarUsuario, exigirLogin, exigirPerfil, criarAdminInicial } from './auth.js';
import { rotasVeiculos } from './routes/veiculos.js';
import { rotasVistorias, rotasFotos } from './routes/vistorias.js';
import { rotasUsuarios } from './routes/usuarios.js';
import { limparTemporarios } from './util.js';
import { exigirMesmaOrigem } from './origem.js';

if (!process.env.SESSION_SECRET) {
  console.error('SESSION_SECRET não configurado (R8).');
  process.exit(1);
}

const app = express();
app.set('trust proxy', 1);
app.disable('x-powered-by');

// R11: precisa abrir em http://IP:porta (sem HSTS nem upgrade-insecure-requests)
app.use(helmet({
  hsts: false,
  crossOriginOpenerPolicy: false,
  originAgentCluster: false,
  contentSecurityPolicy: {
    directives: {
      upgradeInsecureRequests: null,
      imgSrc: ["'self'", 'data:', 'blob:'],
      // Leitor de placas (Tesseract em WebAssembly, servido pelo próprio sistema em /ocr/)
      scriptSrc: ["'self'", "'wasm-unsafe-eval'"],
      workerSrc: ["'self'", 'blob:'],
    },
  },
}));

// Toda resposta de /api leva este cabeçalho. O frontend usa a ausência dele para saber que um 401/403
// veio do portal (sessão do portal vencida ou acesso retirado), e não do login próprio (R2).
app.use('/api', (_req, res, next) => { res.set('X-Vistoria-Frota', '1'); next(); });

// Pedidos que alteram dados só da própria origem (ver server/origem.js)
app.use('/api', exigirMesmaOrigem);

// R12: saúde sem login
app.get('/api/health', async (_req, res) => {
  try { await pool.query('SELECT 1'); res.json({ ok: true }); }
  catch { res.status(503).json({ ok: false }); }
});

const PgStore = connectPg(session);
app.use(session({
  name: 'vistoria-frota_sessao', // R11: cookie <id>_sessao
  secret: process.env.SESSION_SECRET,
  store: new PgStore({ pool, tableName: 'sessao', createTableIfMissing: false }),
  resave: false,
  saveUninitialized: false,
  rolling: true,
  cookie: {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.COOKIE_SEGURO === 'true',
    maxAge: 12 * 60 * 60 * 1000,
  },
}));

app.use('/api', express.json({ limit: '1mb' }), carregarUsuario);
app.use('/api/auth', rotasAuth);
app.use('/api/veiculos', exigirLogin, rotasVeiculos);
app.use('/api/vistorias', exigirLogin, rotasVistorias);
app.use('/api/fotos', exigirLogin, rotasFotos);
app.use('/api/usuarios', exigirLogin, exigirPerfil('admin'), rotasUsuarios);
app.use('/api', (req, res) => res.status(req.usuario ? 404 : 401).json({ erro: req.usuario ? 'Rota não encontrada.' : 'Entre novamente para continuar.' }));

// Frontend compilado (R1)
const dist = path.resolve('dist');
if (fs.existsSync(dist)) {
  app.use('/assets', express.static(path.join(dist, 'assets'), { immutable: true, maxAge: '1y' }));
  // Leitor de placas: arquivos grandes (≈ 7 MB) que só mudam com a versão do sistema
  app.use('/ocr', express.static(path.join(dist, 'ocr'), { maxAge: '30d' }));
  app.use(express.static(dist, { index: false, maxAge: 0 }));
  app.get('*', (_req, res) => res.sendFile(path.join(dist, 'index.html')));
}

app.use((err, _req, res, _next) => {
  if (err?.name === 'MulterError') {
    const msg = err.code === 'LIMIT_FILE_SIZE' ? 'Foto grande demais (máx. 8 MB).' : 'Envio de arquivos inválido.';
    return res.status(400).json({ erro: msg });
  }
  console.error('Erro:', err?.message || err);
  res.status(500).json({ erro: 'Erro interno. Tente novamente.' });
});

await esperarBanco();
await criarAdminInicial();

// Fotos temporárias de envios interrompidos (queda do processo no meio do upload) não devem
// se acumular no volume, que entra no backup (R10)
limparTemporarios();
setInterval(limparTemporarios, 60 * 60 * 1000).unref();

const porta = Number(process.env.PORT || 8080);
const servidor = app.listen(porta, '0.0.0.0', () => console.log(`Vistoria da Frota ouvindo na porta ${porta}`));
const parar = () => servidor.close(() => pool.end().then(() => process.exit(0)));
process.on('SIGTERM', parar);
process.on('SIGINT', parar);
