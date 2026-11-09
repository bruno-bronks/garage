# 06 — Design Patterns ligados ao problema

| Padrão | Aplicação concreta | Evidência exigida / armadilha |
|---|---|---|
| Ports and Adapters | Core independe do browser, Cloudflare, IA e fornecedor técnico | teste do domínio sem rede; não esconder SQL cruzado atrás de um nome de adapter |
| Aggregate + Unit of Work | revisão de OS/escopo e transições de entrega | commit atômico; identificar quais linhas precisam de lock |
| Command + optimistic concurrency | iniciar job, autorizar, receber, validar e entregar | expected revision, resposta 412 e replay; não usar POST genérico para substituir a OS inteira |
| Transactional Outbox + Inbox | eventos publicados após commit e consumidores idempotentes | crash entre commit/publicação, duplicação e reordenação |
| State Machine | casos, execução e análise durável | tabelas de transição e estados inválidos; cor da UI não é estado de domínio |
| CQRS seletivo | projeções do pátio/dashboard, comando consistente no core | frescor e recomposição; não implantar dois bancos por hábito |
| Append-only ledger | recebimentos/correções, referência externa e responsável | não deletar ou modificar o lançamento original |
| Snapshot imutável | autorização e comprovante de entrega | mudança posterior não altera documento; hash/versionamento não equivale a assinatura legal |
| Strategy/Adapter | provedores IA, referências e scanners importados | contratos normalizados, quotas e origem preservadas |
| Circuit breaker / bulkhead | fornecedor lento não paralisa o core | teste de timeout, limites de fila e política de retry |
| Strangler Fig | extrair autoridade do frontend em fatias | um único escritor ativo por comando; reconciliação antes de desligar legado |
| Saga (condicional) | somente quando um fluxo realmente atravessar donos transacionais | compensação não significa apagar história ou estornar dinheiro automaticamente |

Não adotar event sourcing integral, service mesh, GraphRAG global ou banco por entidade sem requisito e ensaio. Histórico de eventos de negócio e outbox não tornam o sistema automaticamente event sourced. Reprocessamento de evento não reexecuta pagamento ou entrega.

Cada ADR especifica contexto, alternativas, consequências, teste de falha e condição de revisão. Patterns são instrumentos de desenho, não uma lista de dependências a instalar.
