-- Fatia F-01 — entrega com pagamento DECLARADO, sem ledger (adr/ADR-018).
--
-- `entregue_a`: quem retirou o veículo (`DeliverOrder.payload.releasedTo`).
-- Dado pessoal: fica na OS, e NUNCA na auditoria (NFR-011).
--
-- `entrega_sem_saldo_verificado`: a FR-020 exige verificar saldo na entrega, e
-- sem o ledger (SPEC-008) isso não acontece. A coluna torna a falta visível em
-- cada OS entregue, em vez de silenciosa.
--
-- Backfill = 1 nas OS já entregues. Não é suposição: NENHUMA entrega feita até
-- esta migration verificou saldo, porque o código nunca o fez.

ALTER TABLE ordem_servico ADD COLUMN entregue_a TEXT;
ALTER TABLE ordem_servico ADD COLUMN entrega_sem_saldo_verificado INTEGER NOT NULL DEFAULT 0
  CHECK (entrega_sem_saldo_verificado IN (0, 1));

UPDATE ordem_servico SET entrega_sem_saldo_verificado = 1 WHERE status = 'delivered';
