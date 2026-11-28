-- Fatia F-01 — `updateClient` e o retrato do cliente na visita. PostgreSQL.
--
-- Mesmo conteúdo e mesmos motivos de `drizzle/0005_cliente_revisao_e_retrato.sql`;
-- ler o cabeçalho de lá. Aqui só o que muda por ser PostgreSQL.
--
-- RLS: as políticas de `cliente` e `visita` (0001) valem para todo comando,
-- inclusive UPDATE, com USING e WITH CHECK. Nenhuma política nova é necessária,
-- e nenhuma é afrouxada.
--
-- ARMADILHA DO BACKFILL: as tabelas têm FORCE ROW LEVEL SECURITY. Se esta
-- migration for aplicada por um papel que NÃO é superusuário (o dono, por
-- exemplo), o UPDATE abaixo enxerga zero linhas — `app.conta_id` não está
-- definido — e "conclui" sem preencher nada. Por isso o bloco final confere e
-- FALHA em voz alta em vez de deixar visita sem retrato.

ALTER TABLE cliente ADD COLUMN revisao integer NOT NULL DEFAULT 1 CHECK (revisao >= 1);

ALTER TABLE visita ADD COLUMN cliente_nome text;
ALTER TABLE visita ADD COLUMN cliente_telefone text;

UPDATE visita v
   SET cliente_nome = c.nome,
       cliente_telefone = c.telefone
  FROM cliente c
 WHERE c.id = v.cliente_id
   AND v.cliente_nome IS NULL;

DO $$
DECLARE
  sem_retrato bigint;
BEGIN
  SELECT count(*) INTO sem_retrato FROM visita WHERE cliente_nome IS NULL;
  IF sem_retrato > 0 THEN
    RAISE EXCEPTION
      'backfill incompleto: % visita(s) sem retrato do cliente. Aplicar como superusuario (RLS com FORCE).',
      sem_retrato;
  END IF;
END
$$;
