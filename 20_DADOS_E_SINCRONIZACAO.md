# 20 — Dados, identidade, concorrência e sincronização

## Modelo canônico proposto

| Entidade | Identidade/relacionamento | Regras |
|---|---|---|
| Tenant / Membership | tenant_id + subject_id + papéis | autoridade do servidor; revogação e cache de sessão limitados |
| Customer | tenant_id + customer_id | contatos versionados; dados históricos em snapshot da OS |
| Vehicle | tenant_id + vehicle_id | identidade física persistente; placa/VIN como atributos com histórico, não auto-merge |
| VehicleVariant | variant_revision_id | marca/família/ano/mercado/motor/configuração e estado de conferência |
| WorkOrder / Visit | tenant_id + order_id + número | veículo/cliente; revisão monotônica; visita nova não sobrescreve antiga |
| Asset / AssetRevision | asset_id + sha256 + objeto | origem, licença, MIME, tamanho, quarentena e acesso por tenant |
| Evidence | evidence_id + revision | literal/unidade/condições/fonte/localização e ligação a caso/OS |
| Damage | damage_id + image evidence | peça/lado, revisão humana, vínculo espacial e progresso |
| MechanicalCase | case_id + order_id | hipóteses, confirmação, teste de aceitação e job explícito |
| CatalogRevision / QuoteRevision | IDs imutáveis | descrição comercial separada de identidade; itens e desconto em centavos |
| ScopeItem / ExecutionUnit | scope_item_id + unidade | quantidade, autorização e execução rastreáveis; nome igual não é identidade |
| Job | job_id + scope item | profissional, previsão, início/término, revisões e eventos |
| Receipt / Reversal | entry_id + referência original | append-only; centavos; canal e evidência; reconciliação |
| Delivery | delivery_id + order revision | snapshot imutável e referência aos estados conferidos |
| Outbox / Inbox / Idempotency | IDs próprios com tenant e hash | unicidade, replay e retenção compatível com recuperação |

## Persistência e atomicidade

**Revisado em 09/11/2026 (OB-19 e OB-20 de `adr/ADR-013`).** O texto original especificava PostgreSQL com RLS. A resposta a Q5 foi orçamento zero, e `adr/ADR-013` decidiu Cloudflare D1. O que se mantém e o que muda:

**Mantido:** constraints de tenant, `UNIQUE (conta_id, numero)` para o número da OS, chaves compostas, integridade referencial e atomicidade dos comandos. Tudo isso existe em SQLite e a garantia de INV-02 não é afetada.

**Perdido, conscientemente, em troca de custo zero:** **RLS não existe no D1 e não há equivalente.** O isolamento entre contas passa a depender inteiramente da aplicação — um erro de consulta vaza dados entre oficinas, sem segunda camada para conter. Controles compensatórios obrigatórios, todos testáveis:

- SQL somente dentro de um módulo de repositório; nenhum `prepare` fora dele (OB-21).
- `conta_id NOT NULL` em toda tabela de negócio; tenant é parâmetro obrigatório de toda função, resolvido no servidor e nunca recebido do cliente.
- Todo índice de busca começa por `conta_id`.
- **Os testes adversariais F01-T01 e F01-T02 são bloqueantes de G07 (OB-22).** Sem RLS, eles não são a verificação da segurança: são a segurança.

**Restrição de motor:** D1 não tem transação interativa, apenas `batch()` atômico. A alocação do número da OS usa `UPDATE contador … RETURNING` + `INSERT` no mesmo batch, com a constraint `UNIQUE` como garantia real e repetição em caso de colisão — o contador é otimização, a constraint é a prova (OB-24).

**Gatilho de reabertura:** havendo orçamento, mais de uma conta com dados reais de clientes, estouro dos limites da faixa gratuita ou incidente de vazamento entre contas, `adr/ADR-013` volta à mesa e PostgreSQL com RLS é o destino natural. Na escala atual, migrar depois custa quase nada.

Entrega bloqueia a revisão da OS e confere todos os estados relevantes. O mesmo lock/controle de versão é respeitado por alteração de orçamento, criação de caso/job/avaria e lançamento de ledger; senão uma corrida poderia criar pendência depois da conferência. Definir lock order e retry limitado para deadlock/serialization failure. Não prometer atomicidade sobre projeções assíncronas.

## Ledger

Valores inteiros em centavos da moeda definida por tenant/OS. Nenhuma conversão silenciosa ou float de moeda. Parcelas, estorno de lançamento e reembolso externo são tipos distintos. Unique reference/idempotency conforme regra de negócio; dupla requisição não cria dois recebimentos. Saldo é projeção reconciliável dos lançamentos e do escopo autorizado. Redução do total abaixo do liquidado exige tratamento explícito de crédito/reconciliação.

## Offline e múltiplos dispositivos

Cache local indica quando foi sincronizado. Alterações offline são intenções com base revision, command ID e device timestamp declarado. Reenvio ao servidor usa chave idempotente e controle de versão; conflito abre revisão, não last-write-wins. Operações de aceite financeiro, confirmação/validação e entrega não ganham autoridade apenas por estarem enfileiradas offline. O servidor revalida ao reconectar.

GET por cursor/ETag; notificações via SSE/WebSocket podem invalidar caches, mas não são fonte de saldo. Tela mostra revisão/frescor quando isso afeta decisão. Dois usuários trabalhando na mesma OS recebem conflito explicável e opção de recarregar/reaplicar sem sobrescrever história.

## Retenção e evidência

Política de retenção por classe e tenant, com revisão de privacidade/jurídica. Comprovantes operacionais têm retenção e acesso específicos; anexos podem ter tombstone/remoção conforme política sem falsificar a linha histórica. Não implementar uma proibição eterna de exclusão por usar append-only; governança define o que é necessário preservar e como anonimizar quando permitido.

## Índices e acesso

Índices por tenant/order/revision/status e pelos cursores reais. Busca por placa/cliente passa por filtro autorizado e política de proteção de dados. Não usar texto de documento ou ID de tenant como label de métrica. JSONB auxilia snapshots, mas não elimina constraints nos campos críticos.
