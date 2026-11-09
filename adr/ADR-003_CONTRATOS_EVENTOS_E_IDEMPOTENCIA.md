# ADR-003 — OpenAPI/AsyncAPI versionados e outbox/inbox com entrega ao menos uma vez.

Status: PROPOSTO. Data: 09/11/2026. Revisores: arquitetura, owner de domínio, segurança/plataforma conforme impacto. Não há aprovação presumida.

## Contexto
Retry e publicação podem falhar em momentos diferentes do commit.

## Alternativas
Alternativas: publicar antes do commit; assumir exactly-once; outbox com deduplicação e reconciliação.

## Decisão proposta
IDs estáveis, chave idempotente por tenant/payload, If-Match e sequência por agregado.

## Consequências e condição de revisão
Mais metadados/rotinas de reconciliação; elimina suposição de exactly-once ponta a ponta.

## Evidências necessárias
Contrato e ownership; cenários negativos/concorrentes; custo/latência medidos quando aplicável; migração/retorno; fonte/licença; revisão de segurança. Registrar a decisão final e o motivo de rejeitar alternativas, não apenas trocar PROPOSTO por APROVADO automaticamente.
