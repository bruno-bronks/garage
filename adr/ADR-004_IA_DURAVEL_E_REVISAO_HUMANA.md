# ADR-004 — LangGraph para análises que precisam de checkpoint/interrupção; regras finais fora do LLM.

Status: PROPOSTO. Data: 09/11/2026. Revisores: arquitetura, owner de domínio, segurança/plataforma conforme impacto. Não há aprovação presumida.

## Contexto
Análises têm latência/custo, podem reexecutar e precisam de revisão antes de virar evidência aceita.

## Alternativas
Alternativas: chat sem estado, agente irrestrito que confirma/atua, grafo tipado limitado.

## Decisão proposta
Grafo propõe; Core e profissional confirmam. Limites de tokens/tools/tempo e estado por tenant.

## Consequências e condição de revisão
Exige persistência de checkpoints e teste de retomada; não usar framework em tarefa simples sem necessidade.

## Evidências necessárias
Contrato e ownership; cenários negativos/concorrentes; custo/latência medidos quando aplicável; migração/retorno; fonte/licença; revisão de segurança. Registrar a decisão final e o motivo de rejeitar alternativas, não apenas trocar PROPOSTO por APROVADO automaticamente.
