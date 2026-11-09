# ADR-006 — Separar carroceria, esquema funcional e geometria interna validada.

Status: PROPOSTO. Data: 09/11/2026. Revisores: arquitetura, owner de domínio, segurança/plataforma conforme impacto. Não há aprovação presumida.

## Contexto
GLBs externos e transparência não contêm todas as conexões reais.

## Alternativas
Alternativas: pintar carroceria como se fosse motor; gerar geometria por plausibilidade; mapping segmentado com proveniência.

## Decisão proposta
Versão/motor/asset/malha/transform/revisor obrigatórios para precisão. AR após registro e ensaio.

## Consequências e condição de revisão
Demanda assets/licenças especializados e QA; mantém fallback ilustrativo quando faltar evidência.

## Evidências necessárias
Contrato e ownership; cenários negativos/concorrentes; custo/latência medidos quando aplicável; migração/retorno; fonte/licença; revisão de segurança. Registrar a decisão final e o motivo de rejeitar alternativas, não apenas trocar PROPOSTO por APROVADO automaticamente.
