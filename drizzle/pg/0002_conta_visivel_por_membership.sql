-- Corrige a circularidade da politica de `conta` (e de `filial`).
--
-- O DEFEITO, encontrado em producao em 16/11/2026:
--
-- `/v1/me/tenants` devolvia `{"items":[]}` com o membership gravado no banco.
-- `listarMembership` faz `JOIN conta` para trazer o nome da oficina, e a
-- politica de `conta` exigia `id = app_conta_atual()` — mas nesse momento
-- `app.conta_id` ainda NAO foi definido, porque e justamente esta consulta que
-- descobre qual conta usar. O JOIN devolvia zero.
--
-- Medido na VPS, com SET ROLE garage_app e so o app.usuario_id definido:
--   membership visivel: 1
--   conta visivel:      0
--   com o JOIN da rota: 0
--
-- E a mesma circularidade que `0001` ja tratava para `membership` — "a tabela
-- que RESOLVE o escopo nao pode depender dele" — e que eu nao estendi para as
-- tabelas que o `/v1/me/tenants` LE JUNTO.
--
-- ---------------------------------------------------------------------------
-- A CORRECAO NAO AFROUXA O ISOLAMENTO
--
-- A leitura passa a ser permitida em duas situacoes, nao uma:
--   1. a conta esta no escopo corrente (como antes); OU
--   2. o ATOR CORRENTE tem membership ativo nela.
--
-- A segunda nao abre nada novo: ver o nome de uma oficina a que a pessoa
-- pertence e precisamente o que `/v1/me/tenants` existe para responder. Conta
-- de terceiro continua invisivel, e `app.usuario_id` vem da sessao validada no
-- servidor, nunca de cabecalho.
--
-- O `WITH CHECK` continua ESTRITO: escrever em `conta` segue exigindo escopo
-- corrente. A flexibilizacao e so de LEITURA.
-- ---------------------------------------------------------------------------

DROP POLICY IF EXISTS escopo_conta ON conta;

CREATE POLICY escopo_conta ON conta
  USING (
    id = app_conta_atual()
    OR EXISTS (
      SELECT 1 FROM membership m
       WHERE m.conta_id = conta.id
         AND m.usuario_id = app_usuario_atual()
         AND m.revogado_em IS NULL
    )
  )
  WITH CHECK (id = app_conta_atual());

-- `filial` tem o mesmo problema, com sintoma mais silencioso: o
-- `listarMembership` usa LEFT JOIN, entao a filial bloqueada nao derruba a
-- linha — devolve `branchName: null`. Dado faltando sem erro e pior que erro.
DROP POLICY IF EXISTS escopo_conta ON filial;

CREATE POLICY escopo_conta ON filial
  USING (
    conta_id = app_conta_atual()
    OR EXISTS (
      SELECT 1 FROM membership m
       WHERE m.conta_id = filial.conta_id
         AND m.usuario_id = app_usuario_atual()
         AND m.revogado_em IS NULL
    )
  )
  WITH CHECK (conta_id = app_conta_atual());
