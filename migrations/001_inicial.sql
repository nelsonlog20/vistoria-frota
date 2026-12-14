-- Estrutura inicial da Vistoria da Frota (R6: idempotente, só para frente)

CREATE TABLE IF NOT EXISTS usuarios (
  id            serial PRIMARY KEY,
  login         text NOT NULL UNIQUE,
  nome          text NOT NULL,
  senha_hash    text NOT NULL,
  perfil        text NOT NULL CHECK (perfil IN ('vistoriador', 'gestor', 'admin')),
  unidade       text,
  ativo         boolean NOT NULL DEFAULT true,
  trocar_senha  boolean NOT NULL DEFAULT true,
  criado_em     timestamptz NOT NULL DEFAULT now(),
  atualizado_em timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS veiculos (
  placa         text PRIMARY KEY,
  marca         text,
  modelo        text,
  ano_modelo    text,
  tipo          text NOT NULL DEFAULT 'Carro/Utilitário',
  unidade       text,
  numero_frota  text,
  ativo         boolean NOT NULL DEFAULT true,
  atualizado_em timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS veiculos_unidade_idx ON veiculos (unidade);

CREATE TABLE IF NOT EXISTS vistorias (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  id_cliente    uuid UNIQUE,                 -- evita duplicar quando o celular reenvia
  placa         text NOT NULL REFERENCES veiculos (placa) ON UPDATE CASCADE,
  usuario_id    integer NOT NULL REFERENCES usuarios (id),
  unidade       text,
  tipo_veiculo  text,
  marca         text,
  modelo        text,
  ano_modelo    text,
  numero_frota  text,
  hodometro     integer NOT NULL CHECK (hodometro >= 0),
  observacoes   text,
  iniciada_em   timestamptz,
  concluida_em  timestamptz NOT NULL DEFAULT now(),
  recebida_em   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS vistorias_placa_idx   ON vistorias (placa, concluida_em DESC);
CREATE INDEX IF NOT EXISTS vistorias_unidade_idx ON vistorias (unidade, concluida_em DESC);
CREATE INDEX IF NOT EXISTS vistorias_usuario_idx ON vistorias (usuario_id, concluida_em DESC);

CREATE TABLE IF NOT EXISTS fotos (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  vistoria_id  uuid NOT NULL REFERENCES vistorias (id) ON DELETE CASCADE,
  categoria    text NOT NULL CHECK (categoria IN ('placa', 'hodometro', 'frente', 'traseira', 'avaria')),
  caminho      text NOT NULL,               -- relativo a UPLOAD_DIR (R10)
  mime         text NOT NULL,
  bytes        integer NOT NULL,
  tirada_em    timestamptz,
  criado_em    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS fotos_vistoria_idx ON fotos (vistoria_id);

CREATE TABLE IF NOT EXISTS avarias (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  vistoria_id  uuid NOT NULL REFERENCES vistorias (id) ON DELETE CASCADE,
  peca         text NOT NULL,
  problema     text NOT NULL,
  observacao   text,
  situacao     text NOT NULL CHECK (situacao IN ('nova', 'existente')),
  origem_id    uuid REFERENCES avarias (id) ON DELETE SET NULL,  -- primeira vez em que foi registrada
  foto_id      uuid REFERENCES fotos (id) ON DELETE SET NULL,
  criado_em    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS avarias_vistoria_idx ON avarias (vistoria_id);
CREATE INDEX IF NOT EXISTS avarias_origem_idx   ON avarias (origem_id);

CREATE TABLE IF NOT EXISTS importacoes (
  id          serial PRIMARY KEY,
  arquivo     text NOT NULL,
  usuario_id  integer REFERENCES usuarios (id),
  quantidade  integer NOT NULL,
  inativados  integer NOT NULL DEFAULT 0,
  criado_em   timestamptz NOT NULL DEFAULT now()
);

-- Sessões do login próprio (connect-pg-simple)
CREATE TABLE IF NOT EXISTS sessao (
  sid    varchar NOT NULL PRIMARY KEY,
  sess   json NOT NULL,
  expire timestamp(6) NOT NULL
);
CREATE INDEX IF NOT EXISTS sessao_expire_idx ON sessao (expire);
