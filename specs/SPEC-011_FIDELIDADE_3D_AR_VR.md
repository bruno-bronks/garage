# SPEC-011 — 3D interno, AR e VR

Status: PROPOSTO, revisão 1.0. Baseline referenciada: 2b01de05447e235c7e5505eee697c47f62adc825. Requisitos: FR-024.

## Intenção e autoridade

Ator: Profissional e revisor de geometria. Dono do contrato/estado: Media/Spatial + Web.
Distinguir catálogo externo, esquema interno, malha segmentada validada e AR registrada. Permitir exploração sem fingir diagnóstico.

## Fluxo e dados

Fonte/licença → asset versionado → mapping/variante → revisão → render → calibração/ensaio AR quando aplicável.
Contexto obrigatório no alvo: tenant autorizado, recurso/OS, revisão, request/command ID; ator resolvido no servidor. Dados de evidência e variantes preservam origem/revisão. Confiar em uma seleção de UI não satisfaz essa precondição.

## Aceitação por exemplos

- Dado o contexto e o papel autorizados, quando o fluxo válido é executado, então o resultado preserva os invariantes de 03_NOTACAO_Z e registra a transição/resultado com a revisão correspondente.
- Cenário discriminante: Motor ou asset revision diferentes invalidam precisão; tracking perdido suspende overlay; outro caso ativo mantém marcação.
- Negativa/limite: Foto única não revela conexões ocultas; teto/capô ausente requer correção de asset/material, não afirmação falsa de raio-X.
- Dado recurso de outro tenant ou comando de estado/revisão obsoletos, quando houver tentativa, então rejeitar sem gravar nem revelar dados fora do escopo.

## Contratos e eventos

MappingReviewed em contrato espacial específico. Seguir 07_OPENAPI_ASYNCAPI para HTTP/idempotência e versionamento. Eventos são fatos pós-commit; não autorizam ação humana ou financeira por si só. Contratos complementares desta spec ainda precisam ser formalizados/revisados antes de G07 da fatia; não preencher payload com objeto arbitrário para acelerar a implementação.

## Estado atual e migração

Ler: `public/engine-mapping.js; public/vehicle-xray.js; public/powertrain-scene.js` (lista de caminhos separados por ponto e vírgula). Comparar os comportamentos com a baseline e caracterizar diferenças. A existência do arquivo atual não significa que o estado servidor/tenant futuro já existe. Importação segue 24_MIGRACAO e mantém origem/limites dos dados legados.

## Testes e observabilidade

Planejados: TST-014, TST-017. Adicionar contrato, concorrência/replay onde aplicável, indisponibilidade e acesso negado. Spans/metrics usam operação/resultado, sem foto, segredo, nome ou placa como label. Testes de mundo físico são separados dos testes de software.

## Saída para o próximo agente

Spec revision; requisitos; arquivos efetivamente lidos; exemplos e contraexemplos; invariantes/POs aplicáveis; schemas/eventos revisados; risco; lacunas; plano de migração/rollback; matriz de testes e evidência. Gates permanecem pendentes até revisão. Não há autorização de implementação ou produção implícita neste arquivo.
