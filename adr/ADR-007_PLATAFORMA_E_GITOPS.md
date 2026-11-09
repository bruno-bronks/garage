# ADR-007 — Kubernetes gerenciado como destino com GitOps e dados gerenciados.

Status: PROPOSTO. Data: 09/11/2026. Revisores: arquitetura, owner de domínio, segurança/plataforma conforme impacto. Não há aprovação presumida.

## Contexto
Múltiplos serviços precisam de identidade, rollout, limites, observabilidade e recuperação.

## Alternativas
Alternativas: VPS única sem reconciliação; PaaS multi-serviço; Kubernetes gerenciado.

## Decisão proposta
Desenhar o alvo K8s exigido, mas decidir cloud/região/custo antes de provisionar; Argo CD proposto.

## Consequências e condição de revisão
Custo e especialização operacional; não implementar service mesh/GPU sem requisito e benchmark.

## Evidências necessárias
Contrato e ownership; cenários negativos/concorrentes; custo/latência medidos quando aplicável; migração/retorno; fonte/licença; revisão de segurança. Registrar a decisão final e o motivo de rejeitar alternativas, não apenas trocar PROPOSTO por APROVADO automaticamente.
