-- Fatia F-01 — núcleo transacional: conta, filial, membership, visita e OS.
--
-- Motor: SQLite (Cloudflare D1), por `adr/ADR-013` — orçamento zero.
--
-- ISOLAMENTO: D1 não tem RLS. Toda tabela de negócio tem `conta_id NOT NULL` e
-- todo índice de busca começa por ele, mas isso NÃO isola nada sozinho: a
-- separação entre oficinas depende inteiramente da aplicação, e a prova são os
-- testes adversariais de tests/isolamento-conta.test.mjs (OB-21, OB-22).
--
-- Esta migration é a ÚNICA fonte de verdade do schema da fatia. Não há
-- definição espelhada em db/schema.ts de propósito: sem poder rodar
-- drizzle-kit aqui, duas fontes divergiriam em silêncio.

PRAGMA foreign_keys = ON;

CREATE TABLE conta (
  id         TEXT PRIMARY KEY,
  nome       TEXT NOT NULL,
  criado_em  TEXT NOT NULL
);

CREATE TABLE filial (
  id         TEXT PRIMARY KEY,
  conta_id   TEXT NOT NULL REFERENCES conta(id),
  nome       TEXT NOT NULL,
  criado_em  TEXT NOT NULL
);
CREATE INDEX ix_filial_conta ON filial(conta_id);

CREATE TABLE usuario (
  id         TEXT PRIMARY KEY,
  email      TEXT NOT NULL,
  nome       TEXT,
  criado_em  TEXT NOT NULL
);
CREATE UNIQUE INDEX ux_usuario_email ON usuario(email);

-- Papel é por membership (pessoa x conta), nunca por pessoa (Q3).
-- Revogar é preencher revogado_em: o efeito é imediato porque papel e escopo
-- são resolvidos a cada requisição (ADR-011).
CREATE TABLE membership (
  id          TEXT PRIMARY KEY,
  usuario_id  TEXT NOT NULL REFERENCES usuario(id),
  conta_id    TEXT NOT NULL REFERENCES conta(id),
  filial_id   TEXT REFERENCES filial(id),
  papel       TEXT NOT NULL CHECK (papel IN ('gestor', 'revisor')),
  criado_em   TEXT NOT NULL,
  revogado_em TEXT
);
CREATE UNIQUE INDEX ux_membership_ativo ON membership(usuario_id, conta_id)
  WHERE revogado_em IS NULL;
CREATE INDEX ix_membership_conta ON membership(conta_id);

CREATE TABLE cliente (
  id            TEXT PRIMARY KEY,
  conta_id      TEXT NOT NULL REFERENCES conta(id),
  nome          TEXT NOT NULL,
  telefone      TEXT NOT NULL,
  email         TEXT,
  criado_em     TEXT NOT NULL,
  atualizado_em TEXT NOT NULL
);
CREATE INDEX ix_cliente_conta ON cliente(conta_id);

-- Placa não é chave de autenticação nem identificador universal (FR-002).
-- Não há unicidade de placa por conta: a mesma placa pode ter histórico de
-- vários cadastros, e fundir é decisão humana, nunca automática (AUD-06).
CREATE TABLE veiculo (
  id         TEXT PRIMARY KEY,
  conta_id   TEXT NOT NULL REFERENCES conta(id),
  cliente_id TEXT NOT NULL REFERENCES cliente(id),
  placa      TEXT NOT NULL,
  marca      TEXT NOT NULL,
  modelo     TEXT NOT NULL,
  cor        TEXT NOT NULL,
  ano        INTEGER NOT NULL,
  km         INTEGER NOT NULL,
  criado_em  TEXT NOT NULL
);
CREATE INDEX ix_veiculo_conta_placa ON veiculo(conta_id, placa);

-- A visita é a estadia física do veículo (ADR-012). É ela que FR-003 protege
-- contra duplicidade, e é dela que depende a saída do pátio.
CREATE TABLE visita (
  id                TEXT PRIMARY KEY,
  conta_id          TEXT NOT NULL REFERENCES conta(id),
  filial_id         TEXT REFERENCES filial(id),
  cliente_id        TEXT NOT NULL REFERENCES cliente(id),
  veiculo_id        TEXT NOT NULL REFERENCES veiculo(id),
  placa             TEXT NOT NULL,
  -- AUD-04: instante declarado pelo operador e instante autenticado do
  -- servidor são colunas distintas e podem divergir. O ano do número da OS
  -- sai de entrada_servidor, nunca de entrada_declarada (D2.3).
  entrada_declarada TEXT NOT NULL,
  entrada_servidor  TEXT NOT NULL,
  encerrada_em      TEXT
);
-- FR-003: uma placa não tem duas visitas ATIVAS na mesma conta. Índice parcial,
-- não constraint simples: visitas encerradas podem repetir a placa à vontade.
CREATE UNIQUE INDEX ux_visita_ativa_placa ON visita(conta_id, placa)
  WHERE encerrada_em IS NULL;
CREATE INDEX ix_visita_conta ON visita(conta_id);

CREATE TABLE ordem_servico (
  id                  TEXT PRIMARY KEY,
  conta_id            TEXT NOT NULL REFERENCES conta(id),
  visita_id           TEXT NOT NULL REFERENCES visita(id),
  tipo                TEXT NOT NULL CHECK (tipo IN ('OFI', 'PIN')),
  numero              TEXT NOT NULL,
  sequencia           INTEGER NOT NULL,
  ano                 INTEGER NOT NULL,
  status              TEXT NOT NULL CHECK (status IN ('open', 'delivered', 'cancelled')),
  motivo_cancelamento TEXT,
  reclamacao          TEXT NOT NULL,
  chaves              INTEGER NOT NULL CHECK (chaves BETWEEN 0 AND 10),
  pertences           TEXT,
  -- Quatro olhos por usuário, não por papel: entregar exige usuário diferente
  -- de quem confirmou. Conta de um usuário só é permitida, mas fica marcada.
  confirmado_por      TEXT REFERENCES usuario(id),
  confirmado_em       TEXT,
  entregue_por        TEXT REFERENCES usuario(id),
  entregue_em         TEXT,
  entrega_sem_segregacao INTEGER NOT NULL DEFAULT 0,
  revisao             INTEGER NOT NULL DEFAULT 1,
  criado_em           TEXT NOT NULL,
  -- Q9: cancelar exige motivo. Cancelar não é entregar.
  CHECK (status <> 'cancelled' OR motivo_cancelamento IS NOT NULL),
  CHECK (status <> 'delivered' OR entregue_por IS NOT NULL)
);
-- INV-02. ESTA é a garantia de unicidade do número; o contador abaixo é só
-- otimização. Se o contador falhar, esta constraint segura (OB-24).
CREATE UNIQUE INDEX ux_os_numero ON ordem_servico(conta_id, numero);
-- ADR-012: no máximo uma OS por tipo na mesma visita.
CREATE UNIQUE INDEX ux_os_visita_tipo ON ordem_servico(visita_id, tipo);
CREATE INDEX ix_os_conta_status ON ordem_servico(conta_id, status);

-- Sequência por (conta, tipo, ano) — D2.1 e D2.2. Alocada na CONTA, não na
-- filial: o número não tem componente de filial, então contar por filial
-- colidiria entre filiais da mesma conta.
CREATE TABLE contador_os (
  conta_id TEXT NOT NULL REFERENCES conta(id),
  tipo     TEXT NOT NULL CHECK (tipo IN ('OFI', 'PIN')),
  ano      INTEGER NOT NULL,
  valor    INTEGER NOT NULL DEFAULT 0 CHECK (valor >= 0 AND valor <= 99999),
  PRIMARY KEY (conta_id, tipo, ano)
);

-- NFR-011. Não pode ser cortada por orçamento (39, seção 2).
-- Proibido como conteúdo: segredo, foto, nome, telefone, placa.
CREATE TABLE auditoria (
  id         TEXT PRIMARY KEY,
  conta_id   TEXT NOT NULL,
  ator_id    TEXT NOT NULL,
  acao       TEXT NOT NULL,
  ordem_id   TEXT,
  revisao    INTEGER,
  request_id TEXT NOT NULL,
  origem     TEXT NOT NULL,
  instante   TEXT NOT NULL,
  detalhe    TEXT
);
CREATE INDEX ix_auditoria_conta_instante ON auditoria(conta_id, instante);
