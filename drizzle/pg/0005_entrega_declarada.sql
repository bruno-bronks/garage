-- Fatia F-01 — entrega com pagamento DECLARADO, sem ledger (adr/ADR-018).
-- PostgreSQL. Motivos em `drizzle/0007_entrega_declarada.sql`.
--
-- Aplicar como SUPERUSUÁRIO: com FORCE RLS, outro papel veria zero OS no
-- backfill e deixaria entregas antigas marcadas como se tivessem verificado
-- saldo. A conferência final pega isso.

ALTER TABLE ordem_servico ADD COLUMN entregue_a text;
ALTER TABLE ordem_servico ADD COLUMN entrega_sem_saldo_verificado integer NOT NULL DEFAULT 0
  CHECK (entrega_sem_saldo_verificado IN (0, 1));

UPDATE ordem_servico SET entrega_sem_saldo_verificado = 1 WHERE status = 'delivered';

DO $$
DECLARE
  falsas bigint;
BEGIN
  SELECT count(*) INTO falsas FROM ordem_servico
   WHERE status = 'delivered' AND entrega_sem_saldo_verificado = 0;
  IF falsas > 0 THEN
    RAISE EXCEPTION
      'backfill incompleto: % entrega(s) marcadas como se tivessem verificado saldo. Aplicar como superusuario.',
      falsas;
  END IF;
END
$$;
