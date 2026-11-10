-- Fatia F-01 — sessoes (ADR-011).
--
-- Sessao COM ESTADO, nao JWT apatrida. A razao esta na ADR: Q1 pergunta como a
-- revogacao funciona, e JWT nao revoga sem lista de bloqueio. Aqui revogar e um
-- UPDATE, com efeito na requisicao seguinte, porque a sessao e consultada a
-- cada requisicao e nao ha cache.
--
-- Guarda-se apenas o SHA-256 do token. O token em claro existe so no cookie do
-- navegador. Vazamento desta tabela nao entrega sessao utilizavel a ninguem —
-- diferente de `integration_secrets`, onde o segredo mora no banco.

CREATE TABLE sessao (
  token_hash  TEXT PRIMARY KEY,
  usuario_id  TEXT NOT NULL REFERENCES usuario(id),
  criada_em   TEXT NOT NULL,
  expira_em   TEXT NOT NULL,
  revogada_em TEXT
);
CREATE INDEX ix_sessao_usuario ON sessao(usuario_id) WHERE revogada_em IS NULL;
