# 42 — Relatório pré-fatia: ciclo da OS do servidor na tela

Exigido pelo `AGENTS.md` antes de qualquer código. **30/11/2026: Q1 = A; decisões no `adr/ADR-018`.** A declaração de pagamento ausente é 400 (violação de schema), e não o 409 previsto em D6.

| Campo | Valor |
|---|---|
| `task_id` | F-01 / ciclo-da-os-na-tela |
| `baseline_commit` | `9788fbb` |
| `requirements` | FR-003, FR-003a (cancelamento, Q9), FR-018, **FR-020**, FR-021, NFR-011 |
| `next_gate` | P1: **Q1 bloqueante (dinheiro)** |

## 1. Por que esta fatia

Desde o ADR-017, a recepção mostra as OS do servidor, mas não deixa fazer nada com elas. Confirmar o reparo, entregar, cancelar e encerrar a visita só se fazem pelo console do navegador, como no ensaio do P3. Sem encerrar a visita, o mesmo carro não pode voltar (FR-003), e o reaproveitamento de veículo fica inútil na prática.

## 2. Arquivos examinados

`lib/core/repositorio.mjs` (`confirmarReparo`, `entregar`, `cancelar`, `encerrarVisitaSePronta`), `lib/core/rotas.mjs` (comandos e `/close`), `01_REQUISITOS.md` (FR-018, FR-020, FR-021), `38_DECISOES_Q1_A_Q4_E_CONSEQUENCIAS.md`, `07_OPENAPI_ASYNCAPI.md` (`executeWorkOrderCommand`, `getDeliveryReadiness`, `WorkOrderView`), `specs/SPEC-009`, `drizzle/pg/0001_core_f01.sql`.

## 3. Fatos comprovados

1. **O servidor já tem os comandos.** `ConfirmRepair` (gestor ou revisor), `DeliverOrder` (gestor, só depois da confirmação) e `CancelOrder` (gestor, com motivo obrigatório), todos com `If-Match` e `Idempotency-Key`. `POST /v1/visits/{id}/close` encerra a visita se não houver OS aberta, e só OS com status `open` seguram a visita.
2. **A oficina de uma pessoa só já está prevista** (doc 38): se a conta tem um único usuário ativo, a entrega por quem confirmou o reparo é aceita e marcada `entrega_sem_segregacao = 1`, visível na auditoria.
3. **A FR-020 exige verificar o saldo na entrega**: *"verificar atomicamente a mesma revisão de escopo, jobs, casos, avarias e saldo"*. **O `DeliverOrder` atual não verifica saldo nenhum**, porque o ledger (SPEC-008) não existe. Nenhum documento registra essa dispensa. **É uma divergência que já está no código hoje**, e expô-la na tela a transforma em uso.
4. **O `WorkOrderView` não diz se o reparo foi confirmado.** `confirmado_em` existe no banco, mas não no contrato. Sem isso, a tela não sabe se oferece "Confirmar reparo" ou "Liberar entrega".
5. **`getDeliveryReadiness` está declarado e não implementado.** Pelo próprio contrato, ele é informativo e o `DeliverOrder` revalida tudo.

## 4. Pergunta bloqueante

**Q1 — dinheiro.** Liberar a entrega na tela antes de existir o ledger?

- **A — sim, com a exceção registrada (recomendo):** segue o precedente do doc 38 para a falta de segregação. A entrega exige que o gestor **declare** na tela que o pagamento foi acertado fora do sistema. A declaração vai para a OS (`entrega_sem_saldo_verificado = 1`) e para a auditoria. Não é verificação, é registro do que uma pessoa autenticada afirmou. Quando a SPEC-008 existir, a verificação real substitui a declaração.
- **B — não:** nesta fatia, só confirmar reparo, cancelar e encerrar visita. Uma OS do servidor não consegue ser entregue até a SPEC-008. A única saída do pátio fica sendo cancelar, o que distorce o histórico: um carro que saiu pago apareceria como "cancelado".
- **Em qualquer opção:** a divergência do fato 3 é registrada no ADR. A dispensa existe hoje no código sem estar escrita em lugar nenhum.

## 5. Decisões propostas (ADR-018, depois da Q1)

| # | Decisão |
|---|---|
| D1 | `WorkOrderView.repairConfirmedAt` (anulável) e `deliveredWithoutSegregation` (booleano) |
| D2 | Botões no modal da OS do servidor, conforme o estado: **Confirmar reparo** (aberta e não confirmada); **Liberar entrega** (aberta e confirmada, só para gestor); **Cancelar OS** (aberta, só para gestor, com motivo obrigatório numa caixa de texto) |
| D3 | Depois de entregar ou cancelar, a tela tenta encerrar a visita e diz o resultado: "veículo liberado do pátio" ou "a visita ainda tem N OS abertas" (FR-020: a saída física é da visita) |
| D4 | Cada ação usa a **etag do servidor**. Se der 412 (outra aba mexeu), a tela recarrega a projeção e avisa, sem tentar de novo às cegas |
| D5 | Os botões dependem do papel vindo de `/v1/me/tenants`, mas o servidor continua decidindo: esconder o botão é conforto, não autorização |
| D6 | Se Q1 = A: `DeliverOrder` exige `paymentSettledOutsideSystem: true`; sem isso, 409 com uma mensagem que explica o motivo. Coluna e auditoria novas |

## 6. Testes (escritos antes da implementação)

- **Isolamento entre contas:** os comandos sobre a OS de B com `X-Tenant-Id` de A dão 404 nos três comandos, e de B dão 403; `/close` da visita de B dá 404. A linha de B não muda. No PostgreSQL, sob `garage_app`, um UPDATE cru de status na OS de B altera zero linhas.
- **Regra:** entregar sem confirmação dá 409. Com Q1 = A, entregar sem a declaração dá 409 e com ela dá 200, gravando a marca. Cancelar sem motivo dá 400. Revisor não entrega nem cancela (403).
- **Contrato:** `repairConfirmedAt` aparece depois do `ConfirmRepair`.
- **Adaptador:** cada ação manda `If-Match` com a etag atual e uma chave de idempotência nova. Um 412 recarrega a projeção. Uma entrega bem-sucedida chama `/close`, e a projeção reflete o novo status.
- **Tela:** a decisão de quais botões aparecem é uma função pura, testada por estado e por papel.

## 7. Riscos, custo, rollback

- **Risco principal:** com Q1 = A, o carro sai sem o sistema verificar pagamento. Mitigação: a declaração explícita e auditada, e a marca visível na OS. **O risco não desaparece, fica registrado.** Uso real com clientes continua bloqueado pelo OB-26 (backup).
- **Custo:** zero.
- **Migration:** só se Q1 = A, com `ordem_servico.entrega_sem_saldo_verificado` aditiva e default 0. Rollback: a coluna é ignorada pelo código antigo, e as entregas feitas durante o rollback ficam com 0 sem a declaração, o que é **falso**. Por isso o runbook mandará conferir as entregas feitas no período.
- **Desconhecido:** como a SPEC-009 quer o comprovante de entrega (o "snapshot imutável" da FR-020). Fica fora desta fatia, registrado.
