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

PostgreSQL com constraints de tenant, unique de número de OS, chaves compostas ou política equivalente, integridade referencial e funções/transações para comandos. RLS é defesa adicional, não substitui autorização da aplicação. Contexto de tenant é definido por conexão/transação; não vaza em pool entre requisições.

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
