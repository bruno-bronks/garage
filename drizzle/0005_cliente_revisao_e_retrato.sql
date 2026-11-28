-- Fatia F-01 — `updateClient` (contrato 07) e o retrato do cliente na visita.
--
-- POR QUE EXISTE, em duas partes:
--
-- 1. `cliente.revisao`. O contrato declara `If-Match` em `updateClient`, e
--    precondição sem revisão gravada é cerimônia: não há contra o que comparar.
--    Sem ela, duas pessoas editando o mesmo cadastro se sobrescrevem em
--    silêncio — o defeito D-14 da baseline, agora no servidor.
--
-- 2. `visita.cliente_nome` e `visita.cliente_telefone`. O contrato promete que
--    editar o cliente "não reescreve o clientSnapshot de OS já gravadas". Até
--    esta migration esse retrato NÃO EXISTIA: a visita só guardava
--    `cliente_id`, e qualquer leitura via junção mostraria o cadastro de hoje
--    como se fosse o de quem trouxe o carro. Ver adr/ADR-016.
--
-- Backfill: as visitas que já existem recebem o cadastro ATUAL. Isso só é
-- verdade porque, até aqui, não havia rota de edição — o cadastro atual é o da
-- entrada. Rodar este backfill depois de existir edição seria inventar passado.
--
-- Nullable nas colunas da visita, e não NOT NULL: o ALTER do SQLite exige
-- default constante para NOT NULL, e um default inventado seria pior que nulo.
-- Quem garante o preenchimento das linhas novas é o repositório, e o teste
-- RET-01 cobra isso.

ALTER TABLE cliente ADD COLUMN revisao INTEGER NOT NULL DEFAULT 1 CHECK (revisao >= 1);

ALTER TABLE visita ADD COLUMN cliente_nome TEXT;
ALTER TABLE visita ADD COLUMN cliente_telefone TEXT;

UPDATE visita
   SET cliente_nome     = (SELECT c.nome     FROM cliente c WHERE c.id = visita.cliente_id),
       cliente_telefone = (SELECT c.telefone FROM cliente c WHERE c.id = visita.cliente_id)
 WHERE cliente_nome IS NULL;
