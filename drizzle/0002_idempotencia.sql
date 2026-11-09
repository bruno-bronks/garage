-- Fatia F-01 — registro de idempotência (NFR-002, F01-T06 e F01-T07).
--
-- O contrato 07 exige `Idempotency-Key` em toda criação. Sem este registro, um
-- reenvio após resposta perdida criaria uma segunda OS — e, com a numeração de
-- D2.1, consumiria um número a mais em silêncio.
--
-- A chave é POR CONTA e por rota: a mesma string em contas diferentes são
-- requisições diferentes, e duas contas nunca se bloqueiam. Essa é a mesma
-- regra de isolamento de todo o resto; aqui ela vale também para a chave.

CREATE TABLE idempotencia (
  conta_id     TEXT NOT NULL REFERENCES conta(id),
  chave        TEXT NOT NULL,
  rota         TEXT NOT NULL,
  -- Hash do corpo. Mesma chave com corpo diferente é 409: a intenção mudou,
  -- então repetir a resposta antiga seria mentir sobre o que foi gravado.
  hash_payload TEXT NOT NULL,
  status_http  INTEGER NOT NULL,
  corpo        TEXT NOT NULL,
  criado_em    TEXT NOT NULL,
  PRIMARY KEY (conta_id, chave, rota)
);
