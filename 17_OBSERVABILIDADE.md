# 17 — Observabilidade e SRE

## SLIs/SLOs propostos

| Jornada | SLI | Objetivo inicial |
|---|---|---|
| Comandos do core | sucesso de solicitações válidas e autorizadas | 99,9% mensal, a validar com produto |
| API transacional | p95 de latência sob perfil acordado | ≤500 ms sem uploads/IA |
| Integridade | ocorrências confirmadas de tenant leak/duplicidade/liberação indevida | zero; incidente prioritário |
| Análises | tempo de fila, conclusão/abstenção/falha e custo | baseline por modelo/corpus antes de fixar SLO |
| Recuperação | perda máxima e tempo real de restore | RPO 15 min / RTO 4 h como proposta |

Não excluir erros de dependência do SLI sem política, nem contar requisição rejeitada corretamente por permissão como falha de disponibilidade. Error budget de 99,9% é a fração 0,1% do período medido, com janelas explicitadas, não número fixo inventado de incidentes permitidos.

## Dashboards

Visão de operação da oficina; saúde de APIs; filas/outbox/DLQ; storage/derivados; banco/locks; autorização/revisões; ledger/reconciliação; IA/avaliações/custos; segurança. Valor financeiro e detalhes de cliente têm acesso restrito; dashboard técnico não é extrato de clientes.

## Alertas

Burn rate de disponibilidade/latência; idade do outbox; DLQ crescente; discrepância de ledger; falha de restore; suspeita de isolamento; pico de falsos positivos validado em amostras. Cada alerta tem owner, severidade, ação, link ao runbook e condição de encerramento. Não paginar o time por toda abstenção correta da IA.

## Incidente

Conter risco → preservar evidência sanitizada → limitar funcionalidade perigosa → reconciliar estado → comunicar conforme política → corrigir e retestar → postmortem sem culpa com ações rastreáveis. Em erro de diagnóstico, suspender a automação candidata e preservar decisão humana/contexto; não apagar o caso para melhorar métricas.
