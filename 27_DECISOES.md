# 27 — Índice de decisões arquiteturais

Todas as ADRs estão PROPOSTAS. Um agente não pode aprová-las por ter escrito o documento.

- [ADR-001 — Manter invariantes críticas no Workshop Core e extrair IA/mídia/integrações como serviços reais.](adr/ADR-001_FRONTEIRAS_E_CORE_TRANSACIONAL.md)
- [ADR-002 — PostgreSQL como autoridade e objetos imutáveis para anexos.](adr/ADR-002_PERSISTENCIA_TENANT_E_LEDGER.md)
- [ADR-003 — OpenAPI/AsyncAPI versionados e outbox/inbox com entrega ao menos uma vez.](adr/ADR-003_CONTRATOS_EVENTOS_E_IDEMPOTENCIA.md)
- [ADR-004 — LangGraph para análises que precisam de checkpoint/interrupção; regras finais fora do LLM.](adr/ADR-004_IA_DURAVEL_E_REVISAO_HUMANA.md)
- [ADR-005 — RAG híbrido filtrado por aplicabilidade antes de GraphRAG.](adr/ADR-005_RAG_E_GRAPH_RAG.md)
- [ADR-006 — Separar carroceria, esquema funcional e geometria interna validada.](adr/ADR-006_ASSETS_E_FIDELIDADE_ESPACIAL.md)
- [ADR-007 — Kubernetes gerenciado como destino com GitOps e dados gerenciados.](adr/ADR-007_PLATAFORMA_E_GITOPS.md)
- [ADR-008 — Reusar React/Three.js e introduzir TypeScript/domínio servidor por fatias.](adr/ADR-008_STACK_E_EVOLUCAO_DO_FRONTEND.md)

Mudança de decisão registra substituição e impacto em FR, contrato, teste, operação e migração. Não apagar decisões antigas.
