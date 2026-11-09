# ADR-001 — Manter invariantes críticas no Workshop Core e extrair IA/mídia/integrações como serviços reais.

Status: PROPOSTO. Data: 09/11/2026. Revisores: arquitetura, owner de domínio, segurança/plataforma conforme impacto. Não há aprovação presumida.

## Contexto
Entrega consulta escopo, jobs, casos, avarias e saldo da mesma revisão; distribui-los cedo produz janelas inconsistentes.

## Alternativas
Alternativas: microserviço por entidade (rejeitado inicialmente), monólito único permanente (não atende alvo), core coeso com serviços especializados (proposto).

## Decisão proposta
PostgreSQL/transação do core decide liberação; eventos alimentam trabalho/projeções.

## Consequências e condição de revisão
Menor independência interna de financeiro/execução; compensada por consistência. Nova separação exige protocolo de reserva/reconciliação e testes de corrida.

## Evidências necessárias
Contrato e ownership; cenários negativos/concorrentes; custo/latência medidos quando aplicável; migração/retorno; fonte/licença; revisão de segurança. Registrar a decisão final e o motivo de rejeitar alternativas, não apenas trocar PROPOSTO por APROVADO automaticamente.
