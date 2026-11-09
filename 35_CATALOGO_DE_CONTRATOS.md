# 35 — Catálogo de contratos por capacidade

Status: PROPOSTO. Complementa o contrato de núcleo validado em 07_OPENAPI_ASYNCAPI. As entradas abaixo definem o escopo de contratos restantes; schemas completos, exemplos, erros e validação normativa são exigidos antes de G07 da fatia correspondente. Este catálogo não descreve endpoints existentes na versão 30.

## Convenções obrigatórias

Toda rota usa contexto autenticado de tenant. Toda lista tem cursor opaco, limite com máximo aprovado e ordenação estável. Mutação usa Idempotency-Key e revisão do recurso/OS quando existente. Payloads têm additionalProperties=false, limites e campos canônicos. Nenhum endpoint aceita substituir o estado inteiro enviado pelo navegador. Identidade/ator e permissão vêm do servidor.

| Capacidade | Método e caminho alvo | Entrada → saída | Autoridade / spec |
|---|---|---|---|
| Sessão/membership | GET /v1/me/tenants | identidade validada → memberships autorizadas | identity, SPEC-010 |
| Clientes | GET /v1/clients | cursor/filtro autorizado → página de ClientView | recepção, SPEC-001 |
| Cliente novo | POST /v1/clients | ClientCreate → ClientView com id/revision | recepção, SPEC-001 |
| Corrigir contato | PATCH /v1/clients/{id} | patch permitido + If-Match → nova revisão | recepção, SPEC-001 |
| Veículos | GET/POST /v1/vehicles | filtro ou VehicleCreate → VehicleView | recepção, SPEC-001 |
| Variante | GET /v1/variants/{id} | ID autorizado → mercado/motor/ano/configuração/revisão e estado de conferência | técnico, SPEC-005 |
| Confirmar variante | POST /v1/work-orders/{id}/variant-reviews | evidência documental e variant revision → associação revisada | profissional autorizado, SPEC-002/005 |
| OS/visitas | GET /v1/work-orders | cursor/status → página de WorkOrderView | equipe autorizada, SPEC-001 |
| Criar OS | POST /v1/work-orders | CreateWorkOrder → WorkOrderView | contrato no arquivo 07 |
| Comandos críticos | POST /v1/work-orders/{id}/commands | WorkOrderCommand → CommandResult | tipos no arquivo 07 |
| Retorno | POST /v1/work-orders/{id}/returns | nova entrada, motivo e referência anterior → nova OS | recepção; anterior permanece entregue, SPEC-009 |
| Catálogo | GET/POST /v1/catalog-revisions | filtro ou revisão de item → CatalogRevisionView | gestor, SPEC-006 |
| Revisões de orçamento | GET /v1/work-orders/{id}/quote-revisions | contexto → revisões imutáveis | gestor/cliente com autorização específica |
| Jobs | GET /v1/work-orders/{id}/jobs | contexto → jobs/unidades de escopo e horários | equipe, SPEC-007 |
| Casos | GET /v1/work-orders/{id}/cases | contexto → evidências/hipóteses/estado/validação | mecânico, SPEC-004 |
| Novo caso | POST /v1/work-orders/{id}/cases | sintoma, variante conhecida e IDs de evidência → caso em investigação | mecânico; sem confirmação automática |
| Ledger | GET /v1/work-orders/{id}/ledger | contexto → lançamentos, saldo e revisão de escopo | caixa/gestor, SPEC-008 |
| Readiness | GET /v1/work-orders/{id}/delivery-readiness | contexto → pendências e revisão conferida | responsável; informativo |
| Comprovante | GET /v1/work-orders/{id}/delivery | contexto → snapshot imutável e comprovante renderizável | acesso restrito, SPEC-009 |
| Upload | POST /v1/assets/upload-grants | UploadRequest → UploadGrant | contrato no arquivo 07 |
| Concluir upload | POST /v1/assets/{id}/complete | hash declarado/ETag do objeto → AssetView em validação/quarentena | mídia, SPEC-010 |
| Consultar asset | GET /v1/assets/{id} | contexto → metadados, hash, revisão e processamento | mídia/owner |
| Download | POST /v1/assets/{id}/download-grants | finalidade autorizada → URL curta restrita | política de objeto e licença |
| Solicitar análise | POST /v1/analyses | AnalysisRequest → AnalysisView 202 | contrato no arquivo 07 |
| Acompanhar análise | GET /v1/analyses/{id} | contexto → status/source revision/resultado e limites | IA, SPEC-012 |
| Cancelar | POST /v1/analyses/{id}/cancel | motivo/revisão → estado terminal ou cancel requested | usuário autorizado; não apagar resultado anterior |
| Revisar resultado | POST /v1/analyses/{id}/reviews | candidatos selecionados/correções/motivos → revisão humana versionada | inspetor/mecânico; não equivale a ConfirmCase |
| Referências | POST /v1/technical-queries | recurso/mercado/variante/entitlement → consulta ou falha explícita | gateway, SPEC-005 |
| Documentos | GET /v1/licensed-documents/{id}/revisions/{revision} | entitlement → fonte/versão/localização/conteúdo permitido | knowledge/gateway |
| Mapping | GET/POST /v1/spatial-mappings | variante/asset/componentes/transformações → revisão candidata | spatial, SPEC-011 |
| Revisar mapping | POST /v1/spatial-mappings/{id}/reviews | verificação técnica e fonte → revisão aprovada/rejeitada | profissional autorizado |
| Pátio/dashboard | GET /v1/read-models/patio e /v1/read-models/overview | tenant/filtro → projeção com frescor/revisão | leitura eventual, SPEC-010 |
| Atualizações | GET /v1/events/stream | sessão e cursor autorizado → SSE de invalidação/estado | sem dados de outros tenants |
| Auditoria | GET /v1/audit | filtro/paginação autorizados → eventos sanitizados | papéis restritos, SPEC-010 |
| Migração | POST /v1/imports/dry-runs e POST /v1/imports/{id}/commit | manifest/hashes e plano revisado → relatório/lote idempotente | administrador; operação real tem gate próprio |
| Exportação | POST /v1/exports | escopo autorizado → tarefa + manifest de JSON e objetos | privacidade/admin, sem credenciais |

## Campos mínimos a refinar

ClientCreate: nome/contato conforme política, sem actorId confiado. VehicleCreate: fabricante/modelo informados, placa/VIN quando disponíveis, origem dos dados; variante pode permanecer incerta. AssetView: owner scope, hash, MIME, tamanho, licença, quarentena/scan e revision. CaseView: evidências estáveis, status e confirmação atribuída ao profissional. MappingView: estrutura completa de 22_3D_AR_VR_MOTION.

## Catálogo de eventos complementar

AnalysisRequested, AnalysisCompleted, AnalysisAbstained e AnalysisCancelled incluem run ID, source revision, modelo/prompt/corpus versions e IDs de artefatos, sem textos/fotos. AssetReady/AssetRejected incluem asset hash/revision e motivo categorizado. DamageReviewed e MappingReviewed incluem IDs e estado de revisão. ProjectionUpdated inclui revisão/frescor, não autoridade de entrega. ImportBatchCommitted inclui mapping e contagens, sem dados pessoais no broker. Cada evento precisa de schema versionado e consumidor declarado no contrato do serviço proprietário.

Nenhum evento de análise executa ConfirmCase, ValidateCase, RecordReceipt ou DeliverOrder automaticamente. Adicionar eventos sem consumidor, política de retenção e teste de replay não completa a engenharia.
