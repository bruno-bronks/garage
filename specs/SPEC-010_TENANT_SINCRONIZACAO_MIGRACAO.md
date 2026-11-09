# SPEC-010 — Identidade, sincronização e importação

Status: PROPOSTO, revisão 1.0. Baseline referenciada: 2b01de05447e235c7e5505eee697c47f62adc825. Requisitos: FR-001, FR-005, FR-021, FR-022, FR-026.

## Intenção e autoridade

Ator: Administrador e operadores autorizados. Dono do contrato/estado: Core + Media + identidade.
Autoridade no servidor por tenant; múltiplos dispositivos usam revisões. Importar JSON e blobs sem perda/duplicação.

## Fluxo e dados

Membership → acesso escopado → leitura/cache com frescor → comandos idempotentes → outbox → projeções. Migração começa em dry-run.
Contexto obrigatório no alvo: tenant autorizado, recurso/OS, revisão, request/command ID; ator resolvido no servidor. Dados de evidência e variantes preservam origem/revisão. Confiar em uma seleção de UI não satisfaz essa precondição.

## Aceitação por exemplos

- Dado o contexto e o papel autorizados, quando o fluxo válido é executado, então o resultado preserva os invariantes de 03_NOTACAO_Z e registra a transição/resultado com a revisão correspondente.
- Cenário discriminante: Dois tenants com IDs locais iguais não se misturam; lote repetido não duplica; blob ausente é reportado.
- Negativa/limite: Sem copiar chave do cofre na exportação; relógios legados e nomes digitados não viram identidade autenticada retroativamente.
- Dado recurso de outro tenant ou comando de estado/revisão obsoletos, quando houver tentativa, então rejeitar sem gravar nem revelar dados fora do escopo.

## Contratos e eventos

WorkOrderCreated e eventos de migração/projeção a especificar. Seguir 07_OPENAPI_ASYNCAPI para HTTP/idempotência e versionamento. Eventos são fatos pós-commit; não autorizam ação humana ou financeira por si só. Contratos complementares desta spec ainda precisam ser formalizados/revisados antes de G07 da fatia; não preencher payload com objeto arbitrário para acelerar a implementação.

## Estado atual e migração

Ler: `public/app.js; public/photo-store.js; db/schema.ts; lib/olp-vault.mjs` (lista de caminhos separados por ponto e vírgula). Comparar os comportamentos com a baseline e caracterizar diferenças. A existência do arquivo atual não significa que o estado servidor/tenant futuro já existe. Importação segue 24_MIGRACAO e mantém origem/limites dos dados legados.

## Testes e observabilidade

Planejados: TST-001, TST-011, TST-016, TST-017, TST-018. Adicionar contrato, concorrência/replay onde aplicável, indisponibilidade e acesso negado. Spans/metrics usam operação/resultado, sem foto, segredo, nome ou placa como label. Testes de mundo físico são separados dos testes de software.

## Saída para o próximo agente

Spec revision; requisitos; arquivos efetivamente lidos; exemplos e contraexemplos; invariantes/POs aplicáveis; schemas/eventos revisados; risco; lacunas; plano de migração/rollback; matriz de testes e evidência. Gates permanecem pendentes até revisão. Não há autorização de implementação ou produção implícita neste arquivo.
