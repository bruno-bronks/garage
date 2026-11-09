# ADR-002 — PostgreSQL como autoridade e objetos imutáveis para anexos.

Status: PROPOSTO. Data: 09/11/2026. Revisores: arquitetura, owner de domínio, segurança/plataforma conforme impacto. Não há aprovação presumida.

## Contexto
Estado local e IndexedDB não suportam confiança/conciliação multiusuário.

## Alternativas
Alternativas: continuar localStorage, banco documental para tudo, relacional com snapshots JSONB e objetos.

## Decisão proposta
Tenant, constraints, versão e ledger append-only; snapshots não substituem campos transacionais.

## Consequências e condição de revisão
Necessita migração, backup e operação. Reavaliar particionamento/instâncias por tenant com escala/risco reais.

## Evidências necessárias
Contrato e ownership; cenários negativos/concorrentes; custo/latência medidos quando aplicável; migração/retorno; fonte/licença; revisão de segurança. Registrar a decisão final e o motivo de rejeitar alternativas, não apenas trocar PROPOSTO por APROVADO automaticamente.
