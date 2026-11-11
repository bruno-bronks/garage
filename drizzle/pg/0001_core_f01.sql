-- Fatia F-01 em PostgreSQL — núcleo transacional com Row-Level Security.
--
-- `adr/ADR-014`. Tradução de `drizzle/0001_core_f01.sql` (SQLite/D1), com a
-- diferença que justifica a migração inteira: **o isolamento entre contas
-- passa a ser imposto pelo banco**, não só pela aplicação.
--
-- ---------------------------------------------------------------------------
-- COMO O RLS SABE DE QUEM É A REQUISIÇÃO
--
-- Duas variáveis de sessão, definidas pelo adaptador em momentos diferentes
-- (ver o cabeçalho de `lib/core/pg-adapter.mjs`):
--
--   app.usuario_id  — da sessão validada NO SERVIDOR. Define quem é a pessoa.
--   app.conta_id    — definida SÓ DEPOIS de o membership provar que aquela
--                     pessoa pertence àquela conta. Define o escopo dos dados.
--
-- A alegação do cliente (`X-Tenant-Id`) nunca vira `app.conta_id` diretamente.
-- Se virasse, o RLS liberaria exatamente a conta que o atacante escolhesse, e
-- a proteção estaria invertida.
--
-- `current_setting(..., true)` devolve NULL quando a variável não foi definida,
-- em vez de lançar. Isso é deliberado: esquecer de definir o escopo resulta em
-- ZERO linhas, nunca em todas. O modo de falha é fechado (PG-03).
-- ---------------------------------------------------------------------------
--
-- SOBRE `FORCE ROW LEVEL SECURITY`: sem ele, o RLS **não se aplica ao dono da
-- tabela**. Como as tabelas são criadas por um papel administrativo, omitir o
-- FORCE deixaria a política escrita no esquema e inativa na prática — e os
-- testes passariam com a proteção desligada. É a armadilha de OB-27.

-- ---------------------------------------------------------------------------
-- Papéis
-- ---------------------------------------------------------------------------
-- A aplicação NUNCA conecta como dono nem superusuário (OB-27). `garage_app`
-- tem apenas DML sobre as tabelas de negócio; não pode alterar esquema, criar
-- política nem desligar RLS.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'garage_app') THEN
    CREATE ROLE garage_app NOLOGIN;
  END IF;
END
$$;

-- ---------------------------------------------------------------------------
-- Funções de escopo
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION app_conta_atual() RETURNS text
  LANGUAGE sql STABLE AS
$$ SELECT NULLIF(current_setting('app.conta_id', true), '') $$;

CREATE OR REPLACE FUNCTION app_usuario_atual() RETURNS text
  LANGUAGE sql STABLE AS
$$ SELECT NULLIF(current_setting('app.usuario_id', true), '') $$;

-- ---------------------------------------------------------------------------
-- Tabelas
-- ---------------------------------------------------------------------------

CREATE TABLE conta (
  id         text PRIMARY KEY,
  nome       text NOT NULL,
  criado_em  text NOT NULL
);

CREATE TABLE filial (
  id         text PRIMARY KEY,
  conta_id   text NOT NULL REFERENCES conta(id),
  nome       text NOT NULL,
  criado_em  text NOT NULL
);
CREATE INDEX ix_filial_conta ON filial(conta_id);

-- `usuario` NÃO tem conta_id: uma pessoa pode pertencer a várias oficinas.
-- O escopo dela é o próprio id, não um tenant.
CREATE TABLE usuario (
  id         text PRIMARY KEY,
  email      text NOT NULL,
  nome       text,
  criado_em  text NOT NULL
);
CREATE UNIQUE INDEX ux_usuario_email ON usuario(email);

CREATE TABLE membership (
  id          text PRIMARY KEY,
  usuario_id  text NOT NULL REFERENCES usuario(id),
  conta_id    text NOT NULL REFERENCES conta(id),
  filial_id   text REFERENCES filial(id),
  papel       text NOT NULL CHECK (papel IN ('gestor', 'revisor')),
  criado_em   text NOT NULL,
  revogado_em text
);
CREATE UNIQUE INDEX ux_membership_ativo ON membership(usuario_id, conta_id)
  WHERE revogado_em IS NULL;
CREATE INDEX ix_membership_conta ON membership(conta_id);

CREATE TABLE cliente (
  id            text PRIMARY KEY,
  conta_id      text NOT NULL REFERENCES conta(id),
  nome          text NOT NULL,
  telefone      text NOT NULL,
  email         text,
  criado_em     text NOT NULL,
  atualizado_em text NOT NULL
);
CREATE INDEX ix_cliente_conta ON cliente(conta_id);

CREATE TABLE veiculo (
  id         text PRIMARY KEY,
  conta_id   text NOT NULL REFERENCES conta(id),
  cliente_id text NOT NULL REFERENCES cliente(id),
  placa      text NOT NULL,
  marca      text NOT NULL,
  modelo     text NOT NULL,
  cor        text NOT NULL,
  ano        integer NOT NULL,
  km         integer NOT NULL,
  modelo_ref text,
  criado_em  text NOT NULL
);
CREATE INDEX ix_veiculo_conta_placa ON veiculo(conta_id, placa);

CREATE TABLE visita (
  id                text PRIMARY KEY,
  conta_id          text NOT NULL REFERENCES conta(id),
  filial_id         text REFERENCES filial(id),
  cliente_id        text NOT NULL REFERENCES cliente(id),
  veiculo_id        text NOT NULL REFERENCES veiculo(id),
  placa             text NOT NULL,
  entrada_declarada text NOT NULL,
  entrada_servidor  text NOT NULL,
  encerrada_em      text
);
-- FR-003: índice parcial, igual ao SQLite. PostgreSQL suporta nativamente.
CREATE UNIQUE INDEX ux_visita_ativa_placa ON visita(conta_id, placa)
  WHERE encerrada_em IS NULL;
CREATE INDEX ix_visita_conta ON visita(conta_id);

CREATE TABLE ordem_servico (
  id                  text PRIMARY KEY,
  conta_id            text NOT NULL REFERENCES conta(id),
  visita_id           text NOT NULL REFERENCES visita(id),
  tipo                text NOT NULL CHECK (tipo IN ('OFI', 'PIN')),
  numero              text NOT NULL,
  sequencia           integer NOT NULL,
  ano                 integer NOT NULL,
  status              text NOT NULL CHECK (status IN ('open', 'delivered', 'cancelled')),
  motivo_cancelamento text,
  reclamacao          text NOT NULL,
  chaves              integer NOT NULL CHECK (chaves BETWEEN 0 AND 10),
  pertences           text,
  recebido_por        text,
  combustivel         text,
  observacoes         text,
  confirmado_por      text REFERENCES usuario(id),
  confirmado_em       text,
  entregue_por        text REFERENCES usuario(id),
  entregue_em         text,
  -- Continua integer, e não boolean, para o repositório não precisar mudar
  -- junto com o motor. Trocar o tipo é melhoria separada, com teste próprio.
  entrega_sem_segregacao integer NOT NULL DEFAULT 0,
  revisao             integer NOT NULL DEFAULT 1,
  criado_em           text NOT NULL,
  CHECK (status <> 'cancelled' OR motivo_cancelamento IS NOT NULL),
  CHECK (status <> 'delivered' OR entregue_por IS NOT NULL)
);
-- INV-02. Esta é a garantia; o contador é otimização (OB-24).
CREATE UNIQUE INDEX ux_os_numero ON ordem_servico(conta_id, numero);
CREATE UNIQUE INDEX ux_os_visita_tipo ON ordem_servico(visita_id, tipo);
CREATE INDEX ix_os_conta_status ON ordem_servico(conta_id, status);

CREATE TABLE contador_os (
  conta_id text NOT NULL REFERENCES conta(id),
  tipo     text NOT NULL CHECK (tipo IN ('OFI', 'PIN')),
  ano      integer NOT NULL,
  valor    integer NOT NULL DEFAULT 0 CHECK (valor >= 0 AND valor <= 99999),
  PRIMARY KEY (conta_id, tipo, ano)
);

-- NFR-011. Proibido como conteúdo: segredo, foto, nome, telefone, placa.
CREATE TABLE auditoria (
  id         text PRIMARY KEY,
  conta_id   text NOT NULL,
  ator_id    text NOT NULL,
  acao       text NOT NULL,
  ordem_id   text,
  revisao    integer,
  request_id text NOT NULL,
  origem     text NOT NULL,
  instante   text NOT NULL,
  detalhe    text
);
CREATE INDEX ix_auditoria_conta ON auditoria(conta_id, instante);

CREATE TABLE idempotencia (
  conta_id     text NOT NULL,
  chave        text NOT NULL,
  rota         text NOT NULL,
  hash_payload text NOT NULL,
  status_http  integer NOT NULL,
  corpo        text NOT NULL,
  criado_em    text NOT NULL,
  PRIMARY KEY (conta_id, chave, rota)
);

-- Sessão guarda SÓ o hash do token. Vazar a tabela não entrega sessão.
CREATE TABLE sessao (
  token_hash  text PRIMARY KEY,
  usuario_id  text NOT NULL REFERENCES usuario(id),
  criada_em   text NOT NULL,
  expira_em   text NOT NULL,
  revogada_em text
);
CREATE INDEX ix_sessao_usuario ON sessao(usuario_id) WHERE revogada_em IS NULL;

-- ---------------------------------------------------------------------------
-- Row-Level Security
-- ---------------------------------------------------------------------------
-- ENABLE liga; FORCE faz valer também para o dono da tabela (OB-27).
-- Sem o FORCE, a política existe e não protege nada.

-- Tabelas de negócio: escopo é a conta CONFIRMADA.
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'conta', 'filial', 'cliente', 'veiculo', 'visita',
    'ordem_servico', 'contador_os', 'auditoria', 'idempotencia'
  ] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON %I TO garage_app', t);
  END LOOP;
END
$$;

-- `conta` é filtrada pelo próprio id; as demais, por conta_id.
CREATE POLICY escopo_conta ON conta
  USING (id = app_conta_atual())
  WITH CHECK (id = app_conta_atual());

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'filial', 'cliente', 'veiculo', 'visita',
    'ordem_servico', 'contador_os', 'auditoria', 'idempotencia'
  ] LOOP
    -- USING filtra a LEITURA; WITH CHECK impede ESCREVER para outra conta.
    -- Só USING deixaria um INSERT plantar linha em conta alheia.
    EXECUTE format(
      'CREATE POLICY escopo_conta ON %I USING (conta_id = app_conta_atual()) '
      'WITH CHECK (conta_id = app_conta_atual())', t);
  END LOOP;
END
$$;

-- `membership` é a tabela que RESOLVE o escopo, então não pode depender dele:
-- seria circular. Ela é filtrada pelo USUÁRIO, que vem da sessão validada no
-- servidor antes de qualquer coisa. É isto que permite descobrir a que contas
-- a pessoa pertence sem já estar dentro de uma.
ALTER TABLE membership ENABLE ROW LEVEL SECURITY;
ALTER TABLE membership FORCE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE, DELETE ON membership TO garage_app;
CREATE POLICY escopo_usuario ON membership
  USING (usuario_id = app_usuario_atual())
  WITH CHECK (usuario_id = app_usuario_atual());

-- `usuario` e `sessao` sustentam a autenticação, que acontece ANTES de existir
-- conta. Escopo é o próprio usuário.
ALTER TABLE usuario ENABLE ROW LEVEL SECURITY;
ALTER TABLE usuario FORCE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE, DELETE ON usuario TO garage_app;
-- Leitura por e-mail no login acontece antes de haver usuário corrente, então
-- a política precisa permitir esse caso. É deliberado e limitado: `usuario`
-- não guarda dado de negócio, só identidade e nome.
CREATE POLICY escopo_usuario ON usuario
  USING (app_usuario_atual() IS NULL OR id = app_usuario_atual())
  WITH CHECK (true);

ALTER TABLE sessao ENABLE ROW LEVEL SECURITY;
ALTER TABLE sessao FORCE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE, DELETE ON sessao TO garage_app;
-- Idem: validar sessão é o que DESCOBRE o usuário corrente.
CREATE POLICY escopo_sessao ON sessao
  USING (app_usuario_atual() IS NULL OR usuario_id = app_usuario_atual())
  WITH CHECK (true);
