# ADR-018 — Ciclo da OS do servidor na tela, e entrega sem ledger declarada

Status: **ACEITO** em 30/11/2026, por decisão do responsável: Q1 = A do `42_RELATORIO_PRE_FATIA_CICLO_DA_OS_NA_TELA.md`. Relaciona-se a FR-003a, FR-018, **FR-020**, o doc `38` (quatro olhos por usuário) e o `ADR-017`.

## Contexto

Ver o documento `42`. Além do que ele registra, a leitura do contrato para escrever os testes mostrou que **a rota de comandos inteira divergia do contrato normativo**:

| Contrato `07` | Implementação até `5862e66` |
|---|---|
| Discriminador `type`, com `commandId` e `payload` | Campo `command`, sem `commandId` nem `payload` |
| `DeliverOrder` exige `releasedTo` e um checklist humano (`qualityReviewed`, `itemsReturned`, `instructionsGiven`, todos `true`) | Nada disso era pedido nem conferido |
| `ConfirmRepair` e `CancelOrder` | **Não existiam no contrato**, embora fossem os comandos reais da F-01 |
| `CommandResult` exige `workOrderId` e `eventIds`; `outcome` é `applied` ou `replayed` | Sem esses campos, com um `etag` fora do schema e `applied` também no replay |

## Decisão

1. **A implementação passa a seguir o contrato**, porque o contrato é normativo. `ConfirmRepair` e `CancelOrder` entram no contrato como os comandos da F-01 que já eram.
2. **A entrega exige uma declaração de pagamento**: `DeliverOrder.payload.paymentSettledOutsideSystem: true`. **Isso não é verificação.** É o registro de que um gestor autenticado afirmou que o pagamento foi acertado fora do sistema. Sem a declaração, a resposta é 400, por violar o schema. A OS grava `entrega_sem_saldo_verificado = 1`, e a auditoria grava a ação `os.entregar`.
3. **O checklist humano e `releasedTo` passam a valer.** Quem retirou o veículo fica em `ordem_servico.entregue_a`. É dado pessoal, então fica na OS e **nunca** na auditoria (NFR-011).
4. **A precondição entra no hash da idempotência** também nos comandos, como no `updateClient`.
5. **O replay devolve `outcome: "replayed"`.**
6. **`WorkOrderView` passa a ter** `repairConfirmedAt`, `deliveredAt`, `deliveredWithoutSegregation` e `deliveredWithoutBalanceCheck`.
7. **Na tela**, o modal da OS do servidor oferece as ações permitidas pelo estado e pelo papel. Os botões são conforto: **quem decide é o servidor**. Depois de entregar ou cancelar, a tela tenta encerrar a visita e diz o resultado. Um 412 recarrega a projeção e avisa, sem tentar de novo.

## Divergência registrada, que existia antes desta ADR

**A FR-020 exige verificar o saldo na entrega, e o `DeliverOrder` nunca verificou.** Até aqui, isso estava no código sem estar escrito em lugar nenhum. A partir desta ADR, a falta de verificação é **declarada, gravada e visível** em cada OS entregue. Ela só deixa de existir quando o ledger da SPEC-008 substituir a declaração pela verificação.

## Consequências

- A migration marca `entrega_sem_saldo_verificado = 1` nas OS já entregues. Isso é **fato**: nenhuma entrega anterior verificou saldo.
- Quem chamava `{command: ...}` passa a receber 400. A única chamadora era a própria tela, que muda junto.

## P3 — 08/12/2026

Deploy de `9844a64` na VPS, com a migration `0005` e o ensaio da tela (confirmar reparo, entrega recusada sem a declaração, entrega com checklist e declaração, visita encerrada). **Resultado relatado pelo responsável: "tudo ok". As saídas não foram anexadas**, então `entregue_a`, as duas marcas e as ações de auditoria sem o nome de quem retirou não estão registradas aqui como evidência.

Não ensaiado: o rollback desta versão e o 412 entre duas abas em produção.

### Correção do P3 — 08/12/2026, mais tarde

**O registro acima está errado.** No deploy da ADR-019, o `git pull` na VPS mostrou `37f1933..4ab35ed`: a VPS estava na versão da ADR-017. **`9844a64` nunca foi implantado, a migration `0005` nunca rodou**, e o ensaio relatado não pode ter usado esta versão. A falha apareceu como erro 500 (`42703`, coluna inexistente) na lista de OS, porque o código novo lê `entrega_sem_saldo_verificado`.

**P3 desta ADR: `not_run`.** A partir daqui, o P3 só é registrado com a saída de `git log --oneline -1` da VPS anexada.
