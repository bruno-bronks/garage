# SPEC-009 — Conferência final, entrega e retorno

Status: PROPOSTO, revisão 1.0. Baseline referenciada: 2b01de05447e235c7e5505eee697c47f62adc825. Requisitos: FR-004, FR-020.

## Intenção e autoridade

Ator: Responsável de entrega. Dono do contrato/estado: Workshop Core.
Entregar a mesma revisão conferida com saldo/escopo/jobs/casos/avarias consistentes. Preservar snapshot e criar outra visita em retorno.

## Fluxo e dados

Readiness informativo → checklist humano → DeliverOrder transacional → comprovante → pátio exclui → nova OS relacionada em retorno.
Contexto obrigatório no alvo: tenant autorizado, recurso/OS, revisão, request/command ID; ator resolvido no servidor. Dados de evidência e variantes preservam origem/revisão. Confiar em uma seleção de UI não satisfaz essa precondição.

## Aceitação por exemplos

- Dado o contexto e o papel autorizados, quando o fluxo válido é executado, então o resultado preserva os invariantes de 03_NOTACAO_Z e registra a transição/resultado com a revisão correspondente.
- Cenário discriminante: Nova pendência concorrente faz o comando falhar/reavaliar; job terminado com caso não validado bloqueia.
- Negativa/limite: Não editar comprovante passado; situação legada incoerente é pendência de reconciliação, não aprovação automática.
- Dado recurso de outro tenant ou comando de estado/revisão obsoletos, quando houver tentativa, então rejeitar sem gravar nem revelar dados fora do escopo.

## Contratos e eventos

DeliveryRecorded. Seguir 07_OPENAPI_ASYNCAPI para HTTP/idempotência e versionamento. Eventos são fatos pós-commit; não autorizam ação humana ou financeira por si só. Contratos complementares desta spec ainda precisam ser formalizados/revisados antes de G07 da fatia; não preencher payload com objeto arbitrário para acelerar a implementação.

## Estado atual e migração

Ler: `public/order-workflow.js; public/fleet-data.js; public/reception-state.js` (lista de caminhos separados por ponto e vírgula). Comparar os comportamentos com a baseline e caracterizar diferenças. A existência do arquivo atual não significa que o estado servidor/tenant futuro já existe. Importação segue 24_MIGRACAO e mantém origem/limites dos dados legados.

## Testes e observabilidade

Planejados: TST-009, TST-010. Adicionar contrato, concorrência/replay onde aplicável, indisponibilidade e acesso negado. Spans/metrics usam operação/resultado, sem foto, segredo, nome ou placa como label. Testes de mundo físico são separados dos testes de software.

## Saída para o próximo agente

Spec revision; requisitos; arquivos efetivamente lidos; exemplos e contraexemplos; invariantes/POs aplicáveis; schemas/eventos revisados; risco; lacunas; plano de migração/rollback; matriz de testes e evidência. Gates permanecem pendentes até revisão. Não há autorização de implementação ou produção implícita neste arquivo.
