# ADR-008 — Reusar React/Three.js e introduzir TypeScript/domínio servidor por fatias.

Status: PROPOSTO. Data: 09/11/2026. Revisores: arquitetura, owner de domínio, segurança/plataforma conforme impacto. Não há aprovação presumida.

## Contexto
Reescrever toda a UI junto da migração de dados aumenta regressão e atrasa a autoridade necessária.

## Alternativas
Alternativas: rewrite total imediato; preservar JS indefinidamente; adapters e tipagem incremental.

## Decisão proposta
BFF/Core TS/Fastify propostos, IA Python/FastAPI; versões e toolchain revisados, contratos independentes.

## Consequências e condição de revisão
Fase de coexistência exige um único escritor por comando e testes; escolha de framework estável continua revisável.

## Evidências necessárias
Contrato e ownership; cenários negativos/concorrentes; custo/latência medidos quando aplicável; migração/retorno; fonte/licença; revisão de segurança. Registrar a decisão final e o motivo de rejeitar alternativas, não apenas trocar PROPOSTO por APROVADO automaticamente.
