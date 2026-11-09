# 09 — TDD, caracterização e avaliação

Antes de implementar a fatia, G01–G08 revisados; depois: RED reproduz o requisito/defeito, GREEN implementa a menor solução, REFACTOR preserva contratos. Não escrever testes que apenas repitam a implementação ou dependam de rede paga para passar.

## Pirâmide e ferramentas propostas

Domínio: testes puros/property-based em TypeScript e Python; integração: PostgreSQL/broker/objetos reais em ambiente efêmero; contratos: OpenAPI e AsyncAPI; E2E: Playwright com identidades sintéticas; IA: corpus versionado com avaliações determinísticas e revisão profissional. Ferramentas exatas são fixadas em lockfiles/ADR; nenhum framework conta como cobertura por estar instalado.

## Caracterização da baseline

Preservar os testes de `tests/reception*`, `mechanical*`, `order-workflow*`, `vision*`, `powertrain*`, `vehicle-xray*`, `olp*` e `technical-query-state*`. Os 149 aprovados são referência inicial. A autoridade passa ao servidor, portanto os novos testes precisam tentar contornar a UI; desabilitar um botão não prova segurança.

## Suítes obrigatórias do alvo

| ID | Cenário e resultado esperado |
|---|---|
| TST-001 | Nenhum endpoint, objeto, cache, busca ou evento permite outro tenant. |
| TST-002 | Número de OS único sob duas criações concorrentes; retorno preserva visita anterior. |
| TST-003 | Repetir Idempotency-Key/payload retorna o original; payload diferente conflita; resposta perdida não duplica gravação. |
| TST-004 | Dois StartJob concorrentes geram um início; job sem escopo/revisão autorizada é rejeitado. |
| TST-005 | Alterar quantidade/preço/item invalida aprovação; nomes iguais não autorizam serviço diferente. |
| TST-006 | Término sem início falha; tempo real não é preenchido pela previsão; caso continua não validado. |
| TST-007 | DTC isolado, evidência inventada ou teste de outro caso não confirmam/validam reparo. |
| TST-008 | Dois recebimentos concorrentes pelo saldo inteiro produzem um sucesso; estorno duplo e valor fracionário inválido falham. |
| TST-009 | Entrega bloqueia casos/avarias/jobs/saldo pendentes e mudança concorrente da revisão. |
| TST-010 | Snapshot entregue permanece igual após alterações futuras; pátio exclui entregue; nova visita tem outra OS. |
| TST-011 | Importação perde conexão/repete lote: nenhum registro duplicado; blobs órfãos/ausentes são reportados. |
| TST-012 | Imagem de chão, reflexo, lado contraditório e TRIP não produzem dado confirmado. |
| TST-013 | Documento sem licença/aplicabilidade ou prompt injection não vira especificação técnica nem ferramenta privilegiada. |
| TST-014 | Mapping com motor/revisão divergentes não produz destaque exato; validar um caso não apaga outro. |
| TST-015 | Timeout/429/redirecionamento não repete consulta paga nem expõe credencial; falha não retorna mock real. |
| TST-016 | Outbox crash, redelivery e evento fora de ordem preservam uma transição e projeção reconciliável. |
| TST-017 | UI completa em dispositivos/zoom alvo com teclado; WebGL perdido tem fallback e limpeza de recursos. |
| TST-018 | Restore, rollout/rollback, perda de pod e DLQ têm evidência de recuperação sem perda silenciosa. |

## Dados de teste

Fixtures são sintéticas e rotuladas. Corpus de IA separa treino/desenvolvimento/teste por veículo/captura, evitando vazamento entre fotos quase iguais. Guardar hashes, licença, anotação de peça/lado/visibilidade e divergência entre anotadores. Amostras reais precisam de política de uso e remoção definida; nunca entram em Git sem revisão.

Cobertura por linha não é suficiente: a suíte de invariantes precisa cobrir negativas, concorrência, retry, identidade e estado obsoleto. Gates propostos: 100% dos cenários críticos enumerados; branch coverage ≥90% nos módulos críticos novos e mutation score ≥80% nesses módulos, sujeitos a confirmação do baseline e custo. Não transformar a meta numérica em substituto da revisão.
