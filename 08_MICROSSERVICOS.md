# 08 — Microserviços e ownership

Microserviços são obrigatórios no alvo. A extração começa por fronteiras com escala e falhas próprias, sem pulverizar cada entidade.

| Serviço | APIs/eventos principais | Dono | Independência e consistência |
|---|---|---|---|
| Workshop Core | OS, catálogo aplicado, escopo, jobs, evidências aceitas, ledger, entrega | equipe de domínio | transação única para invariantes críticas |
| AI Orchestrator | AnalysisRequested, AnalysisCompleted, revisão/interrupção | equipe IA | resultado candidato; checkpoints por tenant e run |
| Media/Spatial | upload, scan, derivados, versões GLB, mapping | equipe mídia/3D | arquivos imutáveis; eventos de disponibilidade |
| Integration Gateway | OLP/OEM e adaptadores MCP/HTTP | integrações | origens allowlisted; cofre e quotas; não é fonte de confirmação |
| Web/BFF | sessão e composição de leitura | frontend/plataforma | valida contrato; core reaplica autorização |

Cada serviço possui imagem, pipeline, identidade de workload, health/readiness, SLO, contrato, owner e runbook. Shared library só contém contratos/utilidades estáveis; não contém acesso a tabelas dos outros. A instância PostgreSQL pode ser compartilhada por custo, mas usuários e schemas impedem acesso indevido entre donos.

## Topologia de mensagens

Core grava estado+auditoria+outbox na mesma transação. Publisher usa ID original estável; broker entrega ao menos uma vez. Inbox deduplica por consumidor/tenant/evento. Sequence por agregado permite detectar lacunas; consumidores recuperam estado pelo contrato, sem tomar o evento atrasado como autorização atual.

## O que fica junto e por quê

OS, autorização, job, validação e ledger manual permanecem no Workshop Core inicialmente. Isso mantém a entrega atômica. O serviço IA pode cair sem perder capacidade de registrar entrada ou executar trabalho já autorizado. Mídia pesada não ocupa o caminho síncrono do core. Gateway lento não bloqueia a gravação de uma evidência já revisada.

## Condições para extração adicional

Separar Finance quando houver integração bancária, escala/equipe próprias e protocolo de reconciliação/reserva definido. Separar Workforce quando otimização de agenda justificar. Separar Knowledge quando corpus/ingestão exigir operação dedicada. Todas exigem ADR e testes de consistência distribuída; não retirar as validações locais do core antes de existir substituição consistente.

## Cancelamento, retry e ordem

Uma análise pode ser cancelada ou substituída por revisão mais nova; resultado antigo é guardado, mas não aplicado automaticamente. Timeout de POST não autoriza repetir sem chave idempotente. Reprocessar DLQ preserva IDs e atribui operador, motivo e novo trace. Comandos financeiros externos futuros precisam de reconciliação de resultado desconhecido antes de qualquer tentativa.
