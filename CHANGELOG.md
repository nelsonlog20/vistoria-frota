# Histórico de versões

## 1.2.0 — leitura da placa por foto e avarias no desenho do veículo

**Migração nova:** `002_avarias_no_desenho.sql` (colunas `vista`, `pos_x` e `pos_y` em `avarias`). Roda sozinha ao **Atualizar**; avarias antigas continuam aparecendo na lista, sem marcador.

### Etapa 1 — identificação
- **Removido o campo Unidade / filial.** A unidade da vistoria passa a vir do cadastro do veículo; se o veículo não tiver unidade, vale a do usuário.
- **Botão "Fotografar e ler a placa".** O celular lê a placa da foto (OCR) e preenche o campo para o vistoriador conferir. A leitura testa a foto em três tamanhos, corrige trocas comuns pela posição na placa (O/0, I/1, B/8, S/5…) e prefere uma placa que exista no cadastro (nova rota `GET /api/veiculos/placas`, para todos os perfis). A foto já conta como "Foto da placa" da etapa 3.
- O leitor (Tesseract 7, ≈ 7 MB) é copiado no build para `/ocr/` e servido pelo próprio sistema, sem CDN; o navegador guarda os arquivos depois da primeira leitura. A política de segurança da página passou a permitir WebAssembly (`script-src 'self' 'wasm-unsafe-eval'`). Os pacotes do leitor são só de build: a imagem final não fica maior.

### Etapa 4 — avarias
- **Desenho clicável** do cavalo mecânico e da carreta, em quatro vistas (lado esquerdo, lado direito, frente, traseira), conforme o tipo escolhido na etapa 2. Ao tocar numa peça, abre a janela com a peça já preenchida: o vistoriador escolhe o problema (Amassado, Quebrado e Riscado em destaque; Trincado, Peça ausente, Desgaste, Vazamento e Outro) e tira a foto, que continua obrigatória.
- Marcadores numerados no desenho (vermelho = avaria nova; cinza com letra = já registrada) e peças com avaria destacadas. No celular, as vistas laterais ficam maiores, com rolagem lateral.
- Avaria confirmada como "continua" herda a vista e o ponto da primeira marcação.
- Outros tipos de veículo continuam com a lista de peças; nos desenhos também há "Registrar avaria sem marcar no desenho".
- **Detalhe da vistoria** mostra os desenhos com os marcadores, com a mesma numeração da lista; o **PDF** informa a vista em que cada avaria foi marcada.
- As avarias passam a ser gravadas com hora própria (`clock_timestamp()`), mantendo a ordem de registro.

### Arquivos alterados

| Arquivo | Mudança |
|---|---|
| `migrations/002_avarias_no_desenho.sql` | Novo: vista e ponto da avaria |
| `web/src/ocr.js`, `scripts/copiar-ocr.js` | Novos: leitor de placas e cópia dos arquivos no build |
| `web/src/diagramas.js` | Novo: desenhos, vistas e marcadores |
| `web/src/views/nova.js` | Etapa 1 sem unidade e com leitura da placa; etapa 4 com desenho |
| `web/src/views/historico.js` | Desenhos com marcadores no detalhe |
| `web/src/util.js` | `abrirReduzida()` exportada; ordem dos problemas |
| `web/src/local.js` | Envia vista e ponto de cada avaria |
| `server/routes/vistorias.js`, `server/routes/veiculos.js` | Grava e devolve vista e ponto; rota de placas |
| `server/index.js` | WebAssembly na política de segurança; cache de `/ocr/` |
| `server/pdf.js` | Vista da avaria no relatório |
| `package.json` | Versão 1.2.0; `tesseract.js` e `@tesseract.js-data/eng` (build); build copia o leitor |

## 1.1.0 — uso em WebView Android, segurança e banco do portal

Versão compatível com a 1.0.0: **sem migração nova de banco**. Instalação que já usa `DATABASE_URL` continua funcionando; basta **Atualizar** a solução. Instalação nova pelo assistente: marque **usar o banco do servidor**.

### Acesso sem o login do portal

- Manifesto com `login_portal = false`: o endereço abre direto e quem pede login é o próprio sistema, como na Central do Colaborador. Vistoriadores usam o app Android sem conta no portal. Exige aprovação do administrador do portal e vale para o manifesto publicado pelo Git (`solucoes/vistoria-frota/` do portal); o assistente **Nova solução** não grava essa opção.
- Limite de tentativas de login por IP (30 erros em 15 minutos, qualquer login), além do limite por IP + login, porque o login do sistema passa a ser a única barreira. O bloqueio é registrado no log.

### Segurança

- **Pedidos de outra origem são recusados** (`server/origem.js`). POST, PUT e DELETE em `/api` só são aceitos quando o cabeçalho `Origin` é o do próprio sistema. Todos os sistemas do portal ficam no mesmo endereço, mudando só a porta; para o navegador eles são o "mesmo site", e o cookie `sameSite=lax` não impedia que a página de outro sistema criasse vistorias ou importasse a planilha (inclusive inativando veículos) com a sessão de quem estava logado. Pedidos recusados são registrados no log.
- `POST /api/auth/logout` sem login passa a responder 401, como as demais rotas (critério de pronto, R14).
- O controle de tentativas de login passa a limpar as entradas vencidas a cada 15 minutos e tem teto de 10.000 chaves.

### Banco de dados (PostgreSQL do portal)

- **Conexão por `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER` e `DB_PASSWORD`** (`server/conexao.js`), usada pelo servidor e pelas migrações. O assistente **Nova solução** do portal não oferecia "usar o banco do servidor": em projetos com Dockerfile, ele só reconhece a conexão em variáveis separadas, e não `DATABASE_URL`. Com `DB_*`, o assistente oferece o banco e o portal preenche as variáveis sozinho. `DATABASE_URL` continua aceita para outro banco e tem prioridade quando preenchida. É uma exceção à R5, aprovada pelo responsável em 15/12/2026.
- **Atenção ao atualizar uma instalação que já usa `DATABASE_URL`:** ela continua valendo e tem prioridade; nada muda. Em instalação nova pelo assistente, deixe `DATABASE_URL` vazia.
- Pool com tempo limite de 2,5 s para conectar: com o banco travado, `/api/health` responde 503 em vez de ficar pendurada (R12).
- Conexões ociosas devolvidas após 30 s, porque o PostgreSQL do portal é dividido entre todas as soluções.
- Conexões identificadas como `vistoria-frota` (e `vistoria-frota-migracoes`) no pgAdmin do portal.
- `scripts/migrate.js` usa uma trava no banco (`pg_advisory_lock`): a execução em `antes_de_iniciar` e a do início do container nunca se sobrepõem.
- Manifesto (`docs/portal-solucao.toml`): versão 1.1.0, descrição, banco por `DB_*` (`{db_host}`, `{db_porta}`, `{db_nome}`, `{db_usuario}`, `{db_senha}`), `DATABASE_URL` opcional e `padrao = "false"` em `COOKIE_SEGURO`. Validado com `python -m marketplace validar` do portal, sem erros.
- **Ambiente local igual ao do portal** (`docker-compose.dev.yml` e `dev/postgres-init.sh`): PostgreSQL 17 com o nome `log20-postgres` e o banco `vistoria_frota` com o usuário `app_vistoria_frota` sem superusuário, criados pelos mesmos comandos do portal (`marketplace/banco.py`).

### Uso no WebView Android

- **Janelas próprias no lugar de `confirm()`** (hodômetro fora do esperado, descartar vistoria, excluir avaria, excluir vistoria, inativar veículos na importação). No WebView, `confirm()` só aparece se o app tratar diálogos JavaScript; sem isso ele responde "não" na hora, e quem vistoria não conseguia confirmar um hodômetro menor que o anterior.
- **Sessão do portal vencida.** Toda resposta de `/api` leva o cabeçalho `X-Vistoria-Frota: 1`. Um 401/403 sem ele veio do portal, e a página é recarregada para o portal mostrar o login dele, com proteção contra recargas em laço. Antes, o sistema mostrava o próprio login, que também falhava, e a pessoa ficava presa.
- **Fotos reduzidas já na decodificação.** Fotos de câmeras de 48 a 108 MP eram abertas no tamanho cheio antes de serem reduzidas, o que pode esgotar a memória do WebView em aparelhos de entrada. Há uma proteção para aparelhos que reduzem a foto antes de girá-la: nesse caso, volta ao método anterior.
- **Avaria em preenchimento guardada no aparelho.** A foto e os campos da avaria vão para o rascunho assim que são preenchidos. Se o Android encerrar o app enquanto a câmera está aberta, a janela da avaria reabre como estava. As 4 fotos obrigatórias já eram guardadas assim.
- **Botão voltar fecha a janela aberta** (foto ampliada, avaria, edição de veículo ou usuário, confirmações), em vez de sair da tela.
- **Layout:** altura pela área visível (`100dvh`) com o teclado aberto, margens seguras para telas de borda a borda (Android 15) e botões e abas que quebram linha com a fonte do sistema em tamanho grande.

### Configuração e documentação

- Nenhuma variável nova: o proxy do Vite (só desenvolvimento) usa a porta padrão, e o PostgreSQL local do compose não usa senha. Assim o assistente **Nova solução** não oferece variáveis de desenvolvimento como configuração.
- README sem senha em string de conexão (o assistente do portal apontava erro em `README.md`).
- Fotos temporárias com mais de 1 hora (envios interrompidos) são apagadas no início e a cada hora, para não irem para o backup do volume `uploads`.
- `.gitattributes`: scripts `.sh` sempre com fim de linha LF.
- README: seções "Banco de dados: PostgreSQL do portal" e "Uso no aplicativo Android (WebView)", e teste local pelo `docker-compose.dev.yml`.
- Novo [docs/webview-android.md](docs/webview-android.md): checklist e roteiro de teste para quem desenvolve o aplicativo Android.

### Arquivos alterados

| Arquivo | Mudança |
|---|---|
| `server/index.js` | Cabeçalho `X-Vistoria-Frota`, checagem de origem, limpeza de temporários |
| `server/origem.js` | Novo: checagem de origem |
| `server/auth.js` | Logout 401 sem login; limpeza e teto das tentativas de login; limite por IP |
| `server/conexao.js` | Novo: conexão por `DATABASE_URL` ou `DB_*` |
| `server/db.js` | Usa `server/conexao.js`; tempos limite do pool, `application_name` |
| `server/util.js` | `limparTemporarios()` |
| `scripts/migrate.js` | Usa `server/conexao.js`; trava `pg_advisory_lock`, tempo limite de conexão |
| `web/src/api.js` | Detecção do 401/403 do portal |
| `web/src/util.js` | Janelas com histórico (botão voltar), `confirmar()`, redução da foto na decodificação |
| `web/src/estado.js` | `ir()` espera o histórico assentar depois de fechar uma janela |
| `web/src/views/nova.js` | `confirmar()`, avaria em preenchimento no rascunho |
| `web/src/views/historico.js`, `web/src/views/frota.js` | `confirmar()` |
| `web/src/styles.css` | `dvh`, margens seguras, fonte grande, estilo da confirmação |
| `docs/portal-solucao.toml` | Versão 1.1.0, descrição, banco por `DB_*`, `login_portal = false`, `padrao` em `COOKIE_SEGURO` |
| `docker-compose.dev.yml`, `dev/postgres-init.sh`, `.gitattributes` | Novos: ambiente local igual ao do portal |
| `.env.example`, `vite.config.js`, `package.json`, `README.md` | Comentários do banco, proxy de desenvolvimento, versão 1.1.0, documentação |

### Como verificar antes de publicar (critério de pronto, R14)

1. `docker compose -f docker-compose.dev.yml up --build`: o sistema sobe e `GET /api/health` responde 200.
2. `docker compose -f docker-compose.dev.yml restart app`: as migrações rodam de novo sem erro e o administrador não é recriado.
3. Sem login, `curl -X POST http://localhost:8080/api/auth/logout` responde 401.
4. Um POST com `-H "Origin: http://outro:1234"` responde 403.
5. No celular, seguir o roteiro de teste de [docs/webview-android.md](docs/webview-android.md).

## 1.0.0

Primeira versão: vistoria em 4 etapas, fotos obrigatórias, avarias novas e existentes, fila offline, histórico, ficha do veículo, importação da frota e PDF.
