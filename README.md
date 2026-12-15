# Vistoria da Frota

Sistema web para vistoria de veículos da frota. O vistoriador usa o celular para registrar a placa, os dados do veículo, o hodômetro, quatro fotos obrigatórias e as avarias encontradas. Os gestores consultam o histórico com fotos, a ficha de cada veículo e geram o relatório em PDF.

Feito no padrão do Portal de Soluções LOG20: Node.js 22 + Express, PostgreSQL do servidor e um único container (R1).

## Funcionalidades

- **Nova vistoria em 4 etapas** (pensada para celular): placa → dados do veículo e hodômetro → 4 fotos obrigatórias (placa, hodômetro, frente 45°, traseira 45°) → avarias.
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

## Planilha da frota

Use a aba `Veiculos` (ou a primeira aba), com cabeçalho na primeira linha. A coluna **Placa** é obrigatória. Colunas reconhecidas (com ou sem acento, maiúsculas ou minúsculas): `Placa`, `Marca`, `Modelo`, `Ano_Modelo`, `Tipo_Veiculo`, `Unidade`, `Numero_Frota`. Só o formato `.xlsx` é aceito: um arquivo `.xls` precisa ser salvo como `.xlsx` no Excel antes.

Placas que não estão no cadastro também podem ser vistoriadas. O veículo entra no cadastro com os dados informados na vistoria.

## Variáveis de ambiente (R8)

Estão todas em [`.env.example`](.env.example):

| Variável | Uso |
|---|---|
| `DATABASE_URL` | PostgreSQL. SSL só com `sslmode=require` (R5). Preenchida pelo portal |
| `SESSION_SECRET` | Segredo da sessão. Gerado pelo portal (`segredos`) |
| `ADMIN_INICIAL_LOGIN`, `ADMIN_INICIAL_NOME`, `ADMIN_INICIAL_SENHA` | Primeiro administrador |
| `PORT` | Porta interna (padrão 8080) |
| `UPLOAD_DIR` | Pasta das fotos (padrão `/app/uploads`, que é o volume) |
| `COOKIE_SEGURO` | `true` só se o acesso for exclusivamente por HTTPS |
| `TZ` | `America/Sao_Paulo` |
| `PG_DEV_SENHA` | Só desenvolvimento: senha do PostgreSQL local do `docker-compose.dev.yml` |
| `API_DEV` | Só desenvolvimento: endereço da API para o proxy do Vite (`npm run dev:web`) |

## Banco de dados: PostgreSQL do portal (R5)

O sistema usa o PostgreSQL 17 do servidor do portal (container `log20-postgres`). Nada precisa ser criado à mão:

1. Com `[banco]` no manifesto, o portal cria no primeiro início o banco `vistoria_frota` e o usuário `app_vistoria_frota`, dono do banco e **sem superusuário**, com senha aleatória.
2. O portal preenche `DATABASE_URL` como `postgresql://app_vistoria_frota:<senha>@log20-postgres:5432/vistoria_frota?sslmode=disable`. A conexão não usa SSL porque não sai da rede interna do Docker.
3. A cada início, `scripts/migrate.js` aplica as migrações novas (R6), primeiro em `antes_de_iniciar` e depois no início do container. Uma trava no banco (`pg_advisory_lock`) impede execuções simultâneas.
4. O banco e o volume `uploads` entram no backup diário do portal.

Conexões: pool de no máximo 8, tempo limite de 2,5 s para conectar e `application_name = vistoria-frota`, que identifica as conexões no pgAdmin do portal. Para apontar para outro banco, troque `DATABASE_URL` nas configurações da solução (com `?sslmode=require` se ele exigir SSL); o portal não sobrescreve.

## Uso no aplicativo Android (WebView)

O sistema é usado principalmente dentro de um WebView Android. O código web já está ajustado para isso (janelas próprias no lugar de `confirm()`, botão voltar, fotos reduzidas na decodificação, rascunho que sobrevive ao Android encerrar o app). O aplicativo precisa cumprir o checklist em [docs/webview-android.md](docs/webview-android.md): sem ele, a câmera e o download do PDF não funcionam.

## Arquitetura

```
server/index.js        Express: segurança HTTP, sessão, /api, serve o frontend de dist/
server/auth.js         Login próprio, perfis, primeiro administrador
server/origem.js       Recusa POST/PUT/DELETE vindos de outra origem (outros sistemas do portal)
server/routes/*.js     Veículos, vistorias/fotos, usuários
server/pdf.js          Relatório PDF (pdfkit)
migrations/*.sql       Estrutura do banco (aplicada na inicialização)
scripts/migrate.js     Aplica as migrações (idempotente)
web/                   Frontend (Vite, JavaScript puro), compilado para dist/
docs/portal-solucao.toml  Manifesto sugerido para o portal
```

- Fotos em `/app/uploads/vistorias/AAAA/MM/<uuid>.jpg` (R10). O banco guarda só o caminho e os metadados. O nome do arquivo enviado nunca é usado.
- Sessão no PostgreSQL (tabela `sessao`), cookie `vistoria-frota_sessao` (R11).
- `GET /api/health` responde sem login (R12). Todas as outras rotas de `/api` exigem login, exceto o próprio login.
- Toda resposta de `/api` leva o cabeçalho `X-Vistoria-Frota: 1`. Um 401/403 sem ele veio do portal (sessão do portal vencida ou acesso retirado), e o frontend recarrega a página para o portal mostrar o login dele.
- POST, PUT e DELETE só são aceitos quando o cabeçalho `Origin` é o do próprio sistema. Os sistemas do portal ficam no mesmo endereço, mudando só a porta, e o cookie `sameSite` não os separa.

## Teste local com PostgreSQL 17

**Igual ao portal (recomendado):** o `docker-compose.dev.yml` sobe um PostgreSQL 17 com o nome `log20-postgres`, cria o banco e o usuário sem superusuário pelos mesmos comandos do portal e roda o sistema pela imagem do Dockerfile.

```bash
cp .env.example .env   # preencha SESSION_SECRET, ADMIN_INICIAL_SENHA e PG_DEV_SENHA
docker compose -f docker-compose.dev.yml up --build     # http://<ip-da-máquina>:8080
docker compose -f docker-compose.dev.yml down -v        # apaga o banco e as fotos de teste
```

**Manual:**

```bash
docker run -d --name pg-dev -e POSTGRES_PASSWORD=dev -p 5432:5432 postgres:17
docker exec pg-dev psql -U postgres -c "CREATE ROLE app_vistoria_frota LOGIN PASSWORD 'dev'"
docker exec pg-dev psql -U postgres -c "CREATE DATABASE vistoria_frota OWNER app_vistoria_frota ENCODING 'UTF8' TEMPLATE template0"

cp .env.example .env   # ajuste DATABASE_URL para o banco acima e defina as senhas
```

**Pelo container (igual ao portal):**

```bash
docker build -t vistoria-frota .
docker run --rm -p 8080:8080 --env-file .env --add-host=host.docker.internal:host-gateway \
  -e DATABASE_URL="postgresql://app_vistoria_frota:dev@host.docker.internal:5432/vistoria_frota?sslmode=disable" \
  -v vistoria-uploads:/app/uploads vistoria-frota
```

**Desenvolvimento (sem container):**

```bash
npm ci
set -a; . ./.env; set +a
export UPLOAD_DIR=./uploads
npm run migrate && npm run build && npm start      # http://<ip-da-máquina>:8080
```

Para testar no celular, acesse pelo IP da máquina na mesma rede. A câmera abre pelo botão de foto do próprio aparelho, sem precisar de HTTPS.

## Publicação no portal

1. Suba o código no `main` do seu GitHub e adicione `fatura.ti@log20.com.br` como colaborador (R13).
2. A LOG20 faz o fork e publica pelo assistente **Nova solução** com o id `vistoria-frota`, usando `docs/portal-solucao.toml` como base. A porta pública é definida pelo assistente.
3. A cada nova versão: trabalhe num branch, faça merge no `main` só do que foi testado e avise a LOG20, informando o que mudou e se há migração nova.
