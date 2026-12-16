# Vistoria da Frota

Sistema web para vistoria de veículos da frota. O vistoriador usa o celular para registrar a placa, os dados do veículo, o hodômetro, quatro fotos obrigatórias e as avarias encontradas. Os gestores consultam o histórico com fotos, a ficha de cada veículo e geram o relatório em PDF.

Feito no padrão do Portal de Soluções LOG20: Node.js 22 + Express, PostgreSQL do servidor e um único container (R1).

## Funcionalidades

- **Nova vistoria em 4 etapas** (pensada para celular): placa → dados do veículo e hodômetro → 4 fotos obrigatórias (placa, hodômetro, frente 45°, traseira 45°) → avarias. A unidade da vistoria vem do cadastro do veículo (ou do usuário), sem campo para digitar.
- **Leitura da placa por foto:** na etapa 1, o vistoriador fotografa a placa e o próprio celular lê os caracteres (Tesseract, OCR em WebAssembly). A leitura corrige confusões comuns pela posição (O/0, I/1, B/8…) e é confirmada pelas placas do cadastro. A placa lida aparece no campo para conferir, e a foto já vale como "Foto da placa" da etapa 3. Os arquivos do leitor (≈ 7 MB) são servidos pelo próprio sistema em `/ocr/`, baixados só na primeira leitura e guardados no aparelho; sem eles (ou sem leitura), a placa é digitada.
- **Avarias no desenho do veículo:** para **Cavalo mecânico** e **Carreta/Implemento** (tipo escolhido na etapa 2), a etapa 4 mostra o desenho do veículo em quatro vistas (lado esquerdo, lado direito, frente, traseira). O vistoriador toca na parte danificada; abre uma janela com a peça já preenchida para escolher o problema (amassado, quebrado, riscado, trincado…) e tirar a foto. Cada avaria vira um marcador numerado no desenho, que aparece também no detalhe da vistoria e na próxima vistoria do veículo (marcador cinza, para conferir). Nos demais tipos, a avaria é registrada pela lista de peças.
- **Avarias novas × já existentes:** ao abrir a vistoria, o sistema mostra as avarias registradas na vistoria anterior do veículo. O vistoriador marca se cada uma **continua** ou **foi reparada** e registra só o que é novo, sempre com foto. Cada avaria guarda quem a registrou primeiro.
- **Fotos tiradas pela câmera do aparelho** (`<input capture>`), que **funciona sem HTTPS**. Antes do envio, o celular reduz cada foto para no máximo 1600 px (cerca de 300 KB) e grava a data e a hora na imagem.
- **Sem perda de dados no pátio:** o rascunho fica guardado no aparelho (IndexedDB) a cada passo. Se a conexão cair na hora de salvar, a vistoria entra numa fila local e é enviada sozinha quando a internet volta. Os reenvios não duplicam a vistoria.
- **Alertas no hodômetro:** o sistema avisa se o valor for menor que o da última vistoria ou mais de 50.000 km acima dele.
- **Histórico** com filtros (placa, período, unidade, só com avaria nova), detalhe com fotos ampliáveis e **PDF** gerado no servidor.
- **Ficha do veículo:** avarias em aberto e linha do tempo de vistorias e quilometragem.
- **Cadastro da frota:** importação de planilha `.xlsx` (atualiza as placas existentes e pode inativar as que saíram da planilha) e edição de cada veículo.
- **Usuários** com perfis e senha temporária que precisa ser trocada no primeiro acesso.

## Perfis e permissões (R3)

| Ação | Vistoriador | Gestor | Administrador |
|---|:-:|:-:|:-:|
| Fazer vistorias | ✓ | ✓ | ✓ |
| Ver as próprias vistorias e gerar PDF | ✓ | ✓ | ✓ |
| Ver fotos das avarias em aberto do veículo que está vistoriando | ✓ | ✓ | ✓ |
| Ver todas as vistorias | — | Só da sua unidade (todas, se ficar sem unidade) | ✓ |
| Ficha do veículo | — | ✓ | ✓ |
| Importar planilha, cadastrar e editar veículos | — | ✓ | ✓ |
| Criar, editar e desativar usuários | — | — | ✓ |
| Excluir vistoria (apaga as fotos) | — | — | ✓ |

- O vistoriador é sempre o usuário logado. Não existe campo para digitar o nome de outra pessoa.
- Usuário desativado ou com senha redefinida perde a sessão na hora.

## Primeiro acesso (R7)

1. No portal, preencha `ADMIN_INICIAL_LOGIN`, `ADMIN_INICIAL_NOME` e `ADMIN_INICIAL_SENHA` e clique em **Instalar e iniciar**.
2. Entre com esse login. O sistema pede a troca da senha temporária.
3. Em **Usuários**, cadastre gestores e vistoriadores, cada um com uma senha temporária.
4. Em **Frota**, importe a planilha de veículos.

O administrador é criado só se o login ainda não existir. Reiniciar o sistema não o recria nem altera a senha.

## Acesso sem o login do portal

O manifesto usa `login_portal = false`: o endereço do sistema abre direto, sem o login do portal, e quem pede login é o próprio sistema (como na Central do Colaborador). Assim, vistoriadores entram pelo app Android sem ter conta no portal.

- O Caddy continua sendo a entrada (é a única porta aberta no servidor), mas não consulta o portal. A sessão do portal não chega ao sistema e o cabeçalho `X-Portal-Usuario` é removido.
- O login do sistema passa a ser a única barreira. Senhas com bcrypt, troca obrigatória da senha temporária e limite de tentativas: 10 erros por IP + login e 30 por IP em 15 minutos (o bloqueio dura 15 minutos e aparece no log).
- Na tela **Acessos** do portal, a liberação só decide quem vê o atalho em **Meus sistemas**.
- Exige aprovação do administrador do portal. O assistente **Nova solução** não grava essa opção: ela vale quando o manifesto é publicado pelo Git, em `solucoes/vistoria-frota/` do repositório do portal.
- Aparelhos atrás do mesmo IP público (por exemplo, o Wi-Fi de um pátio acessando pela internet) dividem o limite de 30 tentativas por IP.

## Planilha da frota

Use a aba `Veiculos` (ou a primeira aba), com cabeçalho na primeira linha. A coluna **Placa** é obrigatória. Colunas reconhecidas (com ou sem acento, maiúsculas ou minúsculas): `Placa`, `Marca`, `Modelo`, `Ano_Modelo`, `Tipo_Veiculo`, `Unidade`, `Numero_Frota`. Só o formato `.xlsx` é aceito: um arquivo `.xls` precisa ser salvo como `.xlsx` no Excel antes.

Placas que não estão no cadastro também podem ser vistoriadas. O veículo entra no cadastro com os dados informados na vistoria.

## Variáveis de ambiente (R8)

Estão todas em [`.env.example`](.env.example):

| Variável | Uso |
|---|---|
| `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER`, `DB_PASSWORD` | PostgreSQL do servidor, sem SSL. Preenchidas pelo portal |
| `DATABASE_URL` | Opcional: outro banco, por string de conexão. Tem prioridade sobre `DB_*`. SSL só com `sslmode=require` |
| `SESSION_SECRET` | Segredo da sessão. Gerado pelo portal (`segredos`) |
| `ADMIN_INICIAL_LOGIN`, `ADMIN_INICIAL_NOME`, `ADMIN_INICIAL_SENHA` | Primeiro administrador |
| `PORT` | Porta interna (padrão 8080) |
| `UPLOAD_DIR` | Pasta das fotos (padrão `/app/uploads`, que é o volume) |
| `COOKIE_SEGURO` | `true` só se o acesso for exclusivamente por HTTPS |
| `TZ` | `America/Sao_Paulo` |

## Banco de dados: PostgreSQL do portal (R5)

O sistema usa o PostgreSQL 17 do servidor do portal (container `log20-postgres`). Nada precisa ser criado à mão:

1. No assistente **Nova solução**, marque **usar o banco do servidor** (ou use `[banco]` no manifesto). No primeiro início, o portal cria o banco `vistoria_frota` e o usuário `app_vistoria_frota`, dono do banco e **sem superusuário**, com senha aleatória.
2. O portal preenche `DB_HOST` (`log20-postgres`), `DB_PORT` (`5432`), `DB_NAME`, `DB_USER` e `DB_PASSWORD`. A conexão não usa SSL porque não sai da rede interna do Docker.
3. A cada início, `scripts/migrate.js` aplica as migrações novas (R6), primeiro em `antes_de_iniciar` e depois no início do container. Uma trava no banco (`pg_advisory_lock`) impede execuções simultâneas.
4. O banco e o volume `uploads` entram no backup diário do portal.

Para usar outro banco, preencha `DATABASE_URL` nas configurações da solução (com `?sslmode=require` se ele exigir SSL). Ela tem prioridade sobre `DB_*`, e o portal não sobrescreve valores já preenchidos. O log de início mostra qual conexão está em uso, sem a senha.

**Exceção à R5.** A R5 pede `DATABASE_URL`, mas o assistente do portal só oferece o banco do servidor para projetos com Dockerfile quando a conexão vem em variáveis separadas. Por isso o sistema lê `DB_*` e aceita `DATABASE_URL` como alternativa (decisão do responsável em 15/12/2026; código em `server/conexao.js`).

Conexões: pool de no máximo 8, tempo limite de 2,5 s para conectar e `application_name = vistoria-frota`, que identifica as conexões no pgAdmin do portal.

## Uso no aplicativo Android (WebView)

O sistema é usado principalmente dentro de um WebView Android. O código web já está ajustado para isso (janelas próprias no lugar de `confirm()`, botão voltar, fotos reduzidas na decodificação, rascunho que sobrevive ao Android encerrar o app). O aplicativo precisa cumprir o checklist em [docs/webview-android.md](docs/webview-android.md): sem ele, a câmera e o download do PDF não funcionam.

## Arquitetura

```
server/index.js        Express: segurança HTTP, sessão, /api, serve o frontend de dist/
server/conexao.js      De onde vem a conexão com o banco (DATABASE_URL ou DB_*)
server/auth.js         Login próprio, perfis, primeiro administrador
server/origem.js       Recusa POST/PUT/DELETE vindos de outra origem (outros sistemas do portal)
server/routes/*.js     Veículos, vistorias/fotos, usuários
server/pdf.js          Relatório PDF (pdfkit)
web/src/ocr.js         Leitura da placa por foto (Tesseract, no aparelho)
web/src/diagramas.js   Desenhos clicáveis do cavalo mecânico e da carreta (vistas, peças, marcadores)
scripts/copiar-ocr.js  Copia o leitor de placas para web/public/ocr antes do build
migrations/*.sql       Estrutura do banco (aplicada na inicialização)
scripts/migrate.js     Aplica as migrações (idempotente)
web/                   Frontend (Vite, JavaScript puro), compilado para dist/
docs/portal-solucao.toml  Manifesto sugerido para o portal
```

- Fotos em `/app/uploads/vistorias/AAAA/MM/<uuid>.jpg` (R10). O banco guarda só o caminho e os metadados. O nome do arquivo enviado nunca é usado.
- Sessão no PostgreSQL (tabela `sessao`), cookie `vistoria-frota_sessao` (R11).
- `GET /api/health` responde sem login (R12). Todas as outras rotas de `/api` exigem login, exceto o próprio login.
- Toda resposta de `/api` leva o cabeçalho `X-Vistoria-Frota: 1`. Um 401/403 sem ele veio do portal (sessão do portal vencida ou acesso retirado), e o frontend recarrega a página para o portal mostrar o login dele. Com `login_portal = false` o portal não responde por esses pedidos, e a proteção só entra em ação se a solução voltar a exigir o login do portal.
- POST, PUT e DELETE só são aceitos quando o cabeçalho `Origin` é o do próprio sistema. Os sistemas do portal ficam no mesmo endereço, mudando só a porta, e o cookie `sameSite` não os separa.

## Teste local com PostgreSQL 17

O `docker-compose.dev.yml` reproduz o servidor do portal: sobe um PostgreSQL 17 com o nome `log20-postgres`, cria o banco `vistoria_frota` e o usuário `app_vistoria_frota` (sem superusuário) pelos mesmos comandos do portal e roda o sistema pela imagem do Dockerfile.

```bash
cp .env.example .env   # preencha SESSION_SECRET e ADMIN_INICIAL_SENHA
docker compose -f docker-compose.dev.yml up --build     # http://<ip-da-máquina>:8080
docker compose -f docker-compose.dev.yml down -v        # apaga o banco e as fotos de teste
```

O PostgreSQL de desenvolvimento aceita conexões sem senha (`trust`) e só fica acessível nesta máquina (`127.0.0.1:5432`). Não use esse arquivo em servidor.

**Desenvolvimento sem container** (com o PostgreSQL do compose no ar: `docker compose -f docker-compose.dev.yml up -d postgres`):

```bash
npm ci
set -a; . ./.env; set +a
export DB_HOST=127.0.0.1 DB_PORT=5432 DB_NAME=vistoria_frota DB_USER=app_vistoria_frota
export UPLOAD_DIR=./uploads
npm run migrate && npm run build && npm start      # http://<ip-da-máquina>:8080
```

Para testar no celular, acesse pelo IP da máquina na mesma rede. A câmera abre pelo botão de foto do próprio aparelho, sem precisar de HTTPS.

## Publicação no portal

1. Suba o código no `main` do seu GitHub e adicione `fatura.ti@log20.com.br` como colaborador (R13).
2. A LOG20 faz o fork e publica pelo assistente **Nova solução** com o id `vistoria-frota`, usando `docs/portal-solucao.toml` como base. A porta pública é definida pelo assistente.
3. A cada nova versão: trabalhe num branch, faça merge no `main` só do que foi testado e avise a LOG20, informando o que mudou e se há migração nova.
