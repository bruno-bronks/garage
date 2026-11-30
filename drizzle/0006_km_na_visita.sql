-- Fatia F-01 — a km da entrada é da VISITA (adr/ADR-017).
--
-- Até aqui a km só existia em `veiculo.km`. Reaproveitar o veículo numa nova
-- entrada obrigaria a perder a km nova ou reescrever a antiga — o mesmo defeito
-- que o ADR-016 corrigiu para o telefone do cliente.
--
-- Backfill: cada visita existente recebe a km do seu veículo. Isso só é
-- VERDADE porque, até esta migration, nenhum veículo foi reaproveitado — cada
-- um nasceu na sua visita, com a km daquela entrada. A trava abaixo confere e
-- ABORTA se algum veículo tiver mais de uma visita: nesse caso o backfill
-- daria a todas a km da primeira, inventando passado.
--
-- A trava usa uma tabela temporária com CHECK porque o SQLite não tem RAISE
-- fora de trigger. É feio e é de propósito: falha ruidosa.

CREATE TEMP TABLE _trava_km_um_por_veiculo (reaproveitados INTEGER CHECK (reaproveitados = 0));
INSERT INTO _trava_km_um_por_veiculo
  SELECT count(*) FROM (SELECT veiculo_id FROM visita GROUP BY veiculo_id HAVING count(*) > 1);
DROP TABLE _trava_km_um_por_veiculo;

ALTER TABLE visita ADD COLUMN km_entrada INTEGER
  CHECK (km_entrada IS NULL OR (km_entrada >= 0 AND km_entrada <= 2000000));

UPDATE visita
   SET km_entrada = (SELECT v.km FROM veiculo v WHERE v.id = visita.veiculo_id)
 WHERE km_entrada IS NULL;
