-- Fatia F-01 — a km da entrada é da VISITA (adr/ADR-017). PostgreSQL.
--
-- Mesmo conteúdo e motivos de `drizzle/0006_km_na_visita.sql`; ler lá.
-- Aplicar como SUPERUSUÁRIO: com FORCE RLS, outro papel veria zero linhas na
-- trava e no backfill, e os dois "passariam" sem ter olhado nada. Por isso a
-- conferência final exige que toda visita tenha km.

DO $$
DECLARE
  reaproveitados bigint;
BEGIN
  SELECT count(*) INTO reaproveitados
    FROM (SELECT veiculo_id FROM visita GROUP BY veiculo_id HAVING count(*) > 1) x;
  IF reaproveitados > 0 THEN
    RAISE EXCEPTION
      'trava: % veiculo(s) com mais de uma visita; backfill de km_entrada inventaria passado.',
      reaproveitados;
  END IF;
END
$$;

ALTER TABLE visita ADD COLUMN km_entrada integer
  CHECK (km_entrada IS NULL OR (km_entrada >= 0 AND km_entrada <= 2000000));

UPDATE visita v
   SET km_entrada = ve.km
  FROM veiculo ve
 WHERE ve.id = v.veiculo_id
   AND v.km_entrada IS NULL;

DO $$
DECLARE
  sem_km bigint;
BEGIN
  SELECT count(*) INTO sem_km FROM visita WHERE km_entrada IS NULL;
  IF sem_km > 0 THEN
    RAISE EXCEPTION
      'backfill incompleto: % visita(s) sem km_entrada. Aplicar como superusuario (RLS com FORCE).',
      sem_km;
  END IF;
END
$$;
