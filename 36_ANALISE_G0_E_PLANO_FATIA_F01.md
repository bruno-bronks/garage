# 36 — Análise de entrada, divergências e plano da fatia F-01

Status: ANÁLISE. Não aprova gate, não autoriza implementação, não declara aprovação humana.
Data: 09/11/2026. Produzido em resposta ao prompt de `ANTIGRAVITY_START.md`.

## Handoff

| Campo | Valor |
|---|---|
| `task_id` | G0-ANALISE-2026-11-09 |
| `baseline_commit` | **NÃO VERIFICÁVEL.** O diretório aberto não é repositório git (`git rev-parse HEAD` → `fatal: not a git repository`). Commit auditado declarado nos documentos: `2b01de05447e235c7e5505eee697c47f62adc825`. Não foi possível comparar. |
| `requirements` | FR-001, FR-002, FR-003, FR-005, FR-021, FR-022, FR-026; NFR-001, NFR-002, NFR-011, NFR-012 |
| `spec_revision` | SPEC-001 rev 1.0; SPEC-010 rev 1.0; contrato 07 rev 0.1.0 |
| `next_gate` | G01 da fatia F-01, bloqueado por Q1, Q2 e Q3 |
| `decisions` | Nenhuma decisão de arquitetura tomada nesta rodada. Nenhum ADR alterado. |

### `files_read`

Lidos integralmente: `README.md`, `AGENTS.md`, `ANTIGRAVITY_START.md`, `00_ESTADO_ATUAL_E_AUDITORIA.md`, `MASTER_SPEC.md`, `01_REQUISITOS.md`, `02_SPEC_DRIVEN_DEVELOPMENT.md`, `03_NOTACAO_Z.md`, `04_ARQUITETURA.md`, `05_C4_MODEL.md`, `06_DESIGN_PATTERNS.md`, `08_MICROSSERVICOS.md`, `09_TDD.md`, `11_QUALITY_GATES.md`, `20_DADOS_E_SINCRONIZACAO.md`, `23_SEGURANCA_PRIVACIDADE.md`, `24_MIGRACAO.md`, `25_BACKLOG.md`, `26_RASTREABILIDADE.md`, `28_RISCOS.md`, `31_DECISOES_ABERTAS.md`, `32_INVENTARIO_FONTE.md`, `33_VARIAVEIS_E_DEPENDENCIAS.md`, `34_ASSETS_E_LICENCAS.md`, `35_CATALOGO_DE_CONTRATOS.md`, `VALIDACAO_DOCUMENTAL.md`, `specs/SPEC-001`, `specs/SPEC-010`, `adr/ADR-001`, `adr/ADR-002`, `adr/ADR-003`, `adr/ADR-008`, `playbooks/QA_E_HANDOFF.md`, `MANIFESTO_DOCUMENTAL.md`.

Lidos parcialmente: `07_OPENAPI_ASYNCAPI.md` (política de comandos, catálogo complementar, paths e operações completas, schemas `Error`, `Evidence`, `ScopeItem`, `CreateWorkOrder`, `WorkOrderView`, `CommandResult`, `WorkOrderCommand`, cabeçalho AsyncAPI e mensagem `WorkOrderCreated`; os corpos dos demais schemas foram verificados por parser, não por leitura linha a linha).

**Não lidos** (fora do caminho desta fatia; precisam de leitura antes dos gates correspondentes): `10`, `12` a `19`, `21`, `22`, `27`, `29`, `30`, `SPEC-002` a `SPEC-009`, `SPEC-011`, `SPEC-012`, `ADR-004` a `ADR-007`, demais playbooks. O `AGENTS.md` exige `09`–`19` antes de planejar testes e entrega: a matriz da seção 12 abaixo é portanto **preliminar** e precisa de revisão após a leitura de `10`–`19`.

---

## 1. Bloqueio principal

**B-01 — O código-fonte e os GLBs não estão disponíveis. Severidade: bloqueante para a maior parte do escopo desta rodada.**

Evidência obtida no diretório aberto:

| Verificação | Comando | Resultado |
|---|---|---|
| Repositório git | `git rev-parse HEAD` | `fatal: not a git repository` |
| Arquivos por extensão | `find . -type f \| sed 's/.*\.//' \| sort \| uniq -c` | `67 md` e nada mais |
| Código/assets | `find . -type f \( -name '*.js' -o -name '*.ts' -o -name '*.tsx' -o -name '*.html' -o -name '*.json' -o -name '*.glb' -o -name '*.sql' ... \)` | zero resultados |
| Pastas esperadas | `ls` | `public/`, `lib/`, `worker/`, `tests/`, `db/`, `app/`, `components/`, `scripts/`, `drizzle/` **ausentes**; existem apenas `adr/`, `specs/`, `playbooks/` |

Consequências, conforme a instrução explícita de `ANTIGRAVITY_START.md` de registrar o bloqueio e não recriar um aplicativo fictício a partir dos documentos:

- O **mapa do código não foi produzido** e não será inferido. A seção 4 descreve o procedimento de verificação a executar quando o código chegar, não um mapa.
- As **divergências entre documentação e código não foram verificadas**. As divergências da seção 5 são divergências *internas à documentação* (requisito × Z × contrato × spec), comprováveis com o material presente. Nenhuma delas afirma algo sobre o código.
- Os 149 testes da baseline **não foram reexecutados**. Status: `not_run`.
- O checklist do operador em `ANTIGRAVITY_START.md` (código completo aberto; GLBs disponíveis separadamente) **não foi cumprido** para este diretório.

**B-02 — O item E00 do backlog não pode ser aceito.** `25_BACKLOG.md` define o primeiro aceite de E00 como "149 testes reproduzidos e diferenças reportadas". Com B-01 ativo, E00 permanece aberto e E01/E02 não têm pré-requisito satisfeito. O planejamento da seção 11 é, por isso, um plano condicionado à resolução de B-01.

---

## 2. Evidências que esta rodada produziu

Somente o que foi efetivamente executado. Ferramentas: Python 3.13.13, PyYAML 6.0.3, Node v24.14.1, `sha256sum` (GNU coreutils via Git Bash), Windows 11.

| Verificação | Comando | Resultado | Alcance |
|---|---|---|---|
| Integridade documental | `sha256sum -c` contra as 66 linhas extraídas de `MANIFESTO_DOCUMENTAL.md` | **66/66 OK**, zero divergências | Confirma que o pacote recebido é byte-idêntico ao distribuído. Não é assinatura de autoria. |
| Contagem de arquivos | `find`/`wc` | 67 `.md` (66 com hash + o manifesto, que se lista sem hash) | Consistente com o declarado no manifesto. |
| Parse dos contratos | `yaml.safe_load` nos 2 blocos de `07` | **ambos PARSE OK**; `openapi: 3.1.2`, `asyncapi: 3.0.0` | Parse, não validação normativa. |
| Resolução de `$ref` | resolução recursiva de ponteiros `#/` | OpenAPI **27/27 resolvem**; AsyncAPI **15/15 resolvem**; zero quebrados | Corrobora estruturalmente o relatório de `VALIDACAO_DOCUMENTAL.md`. |
| Inventário de operações | extração de `paths` | 6 operações, listadas na seção 5, D-02 | — |

**Não executado nesta rodada** (`not_run`, nunca `passed`): `openapi-spec-validator`, validação contra o schema oficial AsyncAPI 3.0.0, lint de contrato, type check Z, model checking, build, testes da baseline, SAST, SCA, SBOM, DAST, teste de carga, QA visual/GPU, renderização de GLB, ensaio físico.

Observação sobre o alcance: parse bem formado e `$ref` resolvido **não** significam contrato coerente. As divergências D-01, D-02 e D-04 estão todas dentro de um documento que passa no parser e, conforme `VALIDACAO_DOCUMENTAL.md`, passou também na validação normativa. Validade sintática e coerência de domínio são gates distintos.

---

## 3. Coerências confirmadas

Registradas para não serem reabertas sem motivo:

- `00_ESTADO_ATUAL_E_AUDITORIA.md` afirma que `db/schema.ts` não é banco operacional. O inventário `32` é consistente: `db/schema.ts` tem 9 linhas/474 bytes e `drizzle/0000_wide_dorian_gray.sql` tem 8 linhas/213 bytes — dimensão compatível com a única tabela `integration_secrets` descrita, e incompatível com um schema de domínio de oficina.
- A ausência de endpoints de CRUD de OS é consistente entre `00` (rotas existentes: vision, mechanical, oem, technical, integrations/olp) e `worker/index.ts` com 40 linhas/2213 bytes no inventário.
- `32` lista `app/chatgpt-auth.ts` e `.openai/hosting.json`, o que corrobora AUD-10 (identidade do cofre dependente de cabeçalhos da hospedagem) e torna a decisão aberta nº 4 de `31` um pré-requisito real, não teórico.
- A separação hipótese → confirmação pelo mecânico → execução → validação pós-reparo está consistente em `01` (FR-011, FR-012, FR-017, FR-018), `03` (`confirmed`/`accepted`/`passedTests`), `07` (`ValidateCase outcome=failed/inconclusive` mantém o caso aberto) e `23`. Nenhuma divergência encontrada nesse eixo — é o ponto mais sólido do pacote.

---

## 4. Mapa do código — NÃO PRODUZIDO

Bloqueado por B-01. Procedimento a executar quando o código estiver aberto, antes de qualquer alteração:

1. `git rev-parse HEAD` e `git status --porcelain`. Comparar com `2b01de05447e235c7e5505eee697c47f62adc825`. Se divergir, gerar `git diff --stat` contra o commit auditado antes de ler qualquer módulo.
2. Recalcular SHA-256 dos 191 arquivos de `32_INVENTARIO_FONTE.md` e conferir um a um. Reportar: arquivos ausentes, arquivos novos não inventariados, hashes divergentes. Atenção a falso positivo por conversão CRLF/LF no transporte — confirmar `git config core.autocrlf` antes de declarar divergência de conteúdo.
3. `node --test tests/*.test.mjs`. Registrar comando, versão do Node, exit code e contagem. Comparar com os 149 declarados. Divergência de contagem é achado, não ruído.
4. Inventariar os GLBs e conferir contra os 14 hashes de `34_ASSETS_E_LICENCAS.md`.
5. Somente então ler, na ordem de SPEC-001 e SPEC-010: `public/app.js`, `public/reception-state.js`, `public/reception-page.js`, `public/photo-store.js`, `db/schema.ts`, `lib/olp-vault.mjs`, `worker/index.ts`.
6. Caracterizar, com teste e não com leitura: formato real do `localStorage` `bronks-garage-v1`, chaves do IndexedDB `bronks-garage-assets`, numeração atual da OS, e o que a exportação JSON de `app.js` inclui e omite (AUD-02).

Até o passo 3 ter evidência registrada, nenhum gate da fatia pode sair de `pending`.

---

## 5. Divergências internas à documentação

Todas verificáveis no material presente. Nenhuma afirma algo sobre o código.

### D-01 — O número da OS não existe no modelo formal nem no contrato. Severidade: alta.

FR-003 exige "OS única por tenant, com condições, contato e horário". INV-02 exige "OS/visita tem identidade e número únicos por tenant". A resposta `201` de `createWorkOrder` descreve "instante de recebimento do servidor e **número único** registrados".

Porém:

- O schema Z `Orders` (`03`) declara `orders : ℱ OrderKey`, `phase`, `revision`, `quote`, `approved`, `authHistory`. **Não há função `orderNumber`** e nenhuma condição de injetividade por tenant.
- `WorkOrderView` (`07`) tem exatamente `id`, `revision`, `vehicleId`, `status`, `etag`. **Não há campo de número.**
- A tabela de obrigações de prova de `03` vai de PO-01 a PO-09 e **não tem PO para INV-02**. O mapeamento observado é PO-02→INV-03, PO-03→INV-03, PO-04→INV-04, PO-05→INV-06, PO-06→INV-09, PO-07→INV-08, PO-08→INV-01, PO-09→INV-10.

Esta é exatamente a invariante central da fatia proposta. O próprio `03` admite que o schema composto cobre apenas "um núcleo de INV-01/03/04/06/08/09", o que é honesto, mas a lacuna não aparece em `26_RASTREABILIDADE.md` como item a fechar. Impacto: G03 e G07 da fatia F-01 não fecham sem expandir Z e o contrato.

### D-02 — Respostas HTTP declaradas em operações que não podem produzi-las. Severidade: média.

Extraído por parser das 6 operações de `07`:

| Operação | Parâmetros | Respostas declaradas |
|---|---|---|
| `POST /v1/work-orders` | Tenant, Idempotency | 201, 400, 401, 403, 404, 409, **412, 428**, 429, 503 |
| `GET /v1/work-orders/{orderId}` | Tenant, OrderId | 200, 400, 401, 403, 404, **409, 412, 428**, 429, 503 |
| `POST /v1/work-orders/{orderId}/commands` | Tenant, OrderId, Idempotency, **IfMatch** | 200, 400, 401, 403, 404, 409, 412, 428, 429, 503 |
| `GET /v1/work-orders/{orderId}/delivery-readiness` | Tenant, OrderId | 200, 400, 401, 403, 404, **409, 412, 428**, 429, 503 |
| `POST /v1/analyses` | Tenant, Idempotency | 202, 400, 401, 403, 404, 409, **412, 428**, 429, 503 |
| `POST /v1/assets/upload-grants` | Tenant, Idempotency | 201, 400, 401, 403, 404, 409, **412, 428**, 429, 503 |

A política do próprio `07` diz: "Mutação de OS existente exige If-Match do agregado; ausente 428, divergente 412". Apenas `executeWorkOrderCommand` declara o parâmetro `IfMatch`. As outras cinco operações declaram 412 e 428 sem ter precondição a verificar; os dois GET declaram 409 adicionalmente. O conjunto de respostas foi aplicado em bloco a todas as operações.

Risco concreto: SDK e cliente gerados recebem tratamento de erro morto, e um revisor de G07 pode concluir que `createWorkOrder` tem controle de concorrência que ele não tem — quando a proteção real da criação é a `Idempotency-Key`, mecanismo diferente. Corrigir antes de extrair os blocos para arquivos canônicos.

### D-03 — A fatia proposta não é executável com o contrato validado. Severidade: alta.

`CreateWorkOrder` exige `clientId` e `vehicleId` como UUID em `required`. Portanto cliente e veículo precisam existir antes da OS. Mas as rotas que os criam existem apenas como linha de catálogo em `35_CATALOGO_DE_CONTRATOS.md`, cujo status é "PROPOSTO ... schemas completos, exemplos, erros e validação normativa são exigidos antes de G07" e que declara explicitamente não descrever endpoints existentes.

Contratos que a fatia F-01 precisa e que **não estão no núcleo validado**:

| Capacidade | Rota alvo (só em `35`) | Necessária para |
|---|---|---|
| Sessão/membership | `GET /v1/me/tenants` | FR-001, seleção de tenant |
| Clientes | `GET/POST /v1/clients`, `PATCH /v1/clients/{id}` | FR-002, pré-requisito de `CreateWorkOrder` |
| Veículos | `GET/POST /v1/vehicles` | FR-002, pré-requisito de `CreateWorkOrder` |
| Lista de OS | `GET /v1/work-orders` | FR-021, tela de pátio |
| Importação | `POST /v1/imports/dry-runs`, `POST /v1/imports/{id}/commit` | FR-022, dry-run da migração |

Do escopo da fatia, somente `createWorkOrder` e `getWorkOrder` têm contrato validado. G07 da F-01 exige formalizar e validar pelo menos cinco recursos adicionais antes do ciclo TDD.

### D-04 — `WorkOrderView` não sustenta a leitura que a fatia precisa. Severidade: média.

`WorkOrderView` = `{id, revision, vehicleId, status, etag}`, com `additionalProperties: false`. Não expõe: número da OS (D-01), `clientId`, `complaint`, `keysReceived`, `belongings`, o `reportedReceivedAt` declarado nem o instante de recebimento gravado pelo servidor.

AUD-04 exige preservar separados o instante declarado pelo operador e o instante autenticado do servidor. O contrato aceita `reportedReceivedAt` na entrada e não devolve nenhum dos dois na leitura. Consequência prática para F-01: `getWorkOrder` não permite remontar a tela de recepção, logo o adapter que deveria manter o frontend legado navegável não tem contrato de leitura suficiente. O `status` com enum `open|delivered` está correto e alinhado a `OrderPhase` de `03`.

### D-05 — Cinco dos onze comandos contratados não têm schema Z. Severidade: média.

`WorkOrderCommand` em `07` é um `oneOf` de 11 comandos com discriminator. O `03` formaliza três em notação de schema (`AuthorizeQuote`, `StartJob`, `FinishJob`) e três em prosa (aceitar caso, `RecordPayment`, `Deliver`).

Sem schema nem prosa: **`ReviseQuote`**, `CreateJob`, `AppendEvidence`, `ConfirmCase`, `ReverseReceipt`.

A ausência mais grave é `ReviseQuote`. A invariante de entrega de `Garage` exige `approved(k) = quote(k)`, e `RecordPayment` tem precondição `paid(k) + amount? ≤ value(quote(k))`. `ReviseQuote` é precisamente a operação que pode romper as duas — o caso de orçamento reduzido abaixo do já liquidado é tratado em uma frase de prosa ("bloquear a alteração simples e exigir fluxo explícito de crédito/reconciliação") sem schema, sem precondição formal e sem PO. `26_RASTREABILIDADE.md` não rastreia cobertura Z por comando, então a lacuna não é visível na matriz.

### D-06 — Quantidades de escopo são inexpressáveis no modelo Z, contra requisito explícito. Severidade: alta.

O `03` define `items : SNAPSHOT → ℱ SCOPEITEM` — um **conjunto finito** — e `jobScope : JobKey ⇸ SCOPEITEM`, um único item por job.

Contra isso:

- FR-016 exige que "quantidade de itens não seja confundida com um único job".
- INV-03 exige "início usa snapshot autorizado e **item/quantidade** de escopo".
- AUD-03 é achado P1 sobre correspondência por nome e pede "testes de colisão **e quantidade**".
- PO-03 exige como contraprova obrigatória "item **sem quantidade disponível**".
- `20_DADOS_E_SINCRONIZACAO.md` define `ScopeItem / ExecutionUnit` com "quantidade, autorização e execução rastreáveis".

Um conjunto de `SCOPEITEM` não distingue "3 unidades do item X" de "1 unidade", e não há função de quantidade nem de unidades consumidas. PO-03 pede uma contraprova que o modelo atual não consegue formular. O `03` reconhece que "os schemas de quantidades ... devem ser expandidos antes de declarar G03 aprovado", o que é correto; o ponto registrado aqui é que a estrutura escolhida (`ℱ`, e não multiconjunto ou função para `ℕ₁`) precisa mudar, não apenas ganhar schemas adicionais. Fora da fatia F-01, mas bloqueante para E03.

### D-07 — Não existe estado terminal além de `Delivered`. Severidade: média, com lacuna de requisito associada.

O `03` define `OrderPhase ::= Open | Delivered` e `delivered = { k : orders | phase(k) = Delivered }`. `Deliver` exige orçamento aprovado vigente, todos os jobs concluídos, todos os casos aceitos, avarias revisadas e `paid(k) = value(quote(k))`.

Logo, a única saída de uma OS é a entrega com saldo integralmente liquidado. Não há representação para: cliente que recusa o orçamento e retira o veículo, OS aberta por engano, veículo abandonado no pátio, perda total, ou desistência após diagnóstico pago. FR-015 menciona "recusa/revogação" da autorização, mas nenhum FR trata do encerramento da OS sem entrega. Uma OS recusada fica `Open` indefinidamente e permanece no pátio — e FR-021 com TST-010 definem que o pátio exclui apenas entregues.

Esta é uma lacuna de requisito de negócio (L-01), não apenas de modelo. Afeta a fatia F-01, porque o ciclo de vida da OS é o que ela persiste.

### D-08 — Os 16 NFRs não têm rastreabilidade para teste. Severidade: média.

`26_RASTREABILIDADE.md` mapeia FR-001 a FR-026 para IDs TST. **Nenhuma linha cobre NFR-001 a NFR-016.** O documento diz "Para NFRs, registrar ambiente, perfil de carga, dataset, ferramenta e medição", mas não há de onde partir: `11_QUALITY_GATES.md` cobra critérios que referenciam NFRs sem um ID de teste do qual exigir evidência. Há cobertura implícita (TST-017 ↔ NFR-007/008, TST-018 ↔ NFR-006/016, TST-001 ↔ NFR-001, TST-003 ↔ NFR-002), nunca declarada. Fechar antes de G11 de qualquer fatia.

### D-09 — Os blocos YAML estão serializados por máquina, com âncoras geradas. Severidade: baixa, mas com efeito em codegen.

Os blocos usam âncoras e aliases no padrão `&id001` / `*id010` / `&id011`, nomeação característica de `yaml.dump` em Python. São YAML válido e resolvem corretamente (verificado: 42 `$ref` resolvidos no total), mas aliases são expandidos de forma diferente por geradores de SDK e linters, e a nomeação sequencial dificulta a revisão humana do diff — `clientId: *id010` não informa ao revisor qual schema está sendo reutilizado.

`11_QUALITY_GATES.md` já exige "contratos extraídos do Markdown e validados antes de serem promovidos a arquivos canônicos", o que cobre o risco. A recomendação concreta é: na extração, reserializar com `$ref` nomeados para `components/schemas` em vez de aliases, e só então rodar o validador e o lint.

---

## 6. Lacunas de requisitos

| ID | Lacuna | Afeta | Onde resolver |
|---|---|---|---|
| L-01 | Encerramento de OS sem entrega: recusa de orçamento com retirada do veículo, abertura por engano, abandono, perda total. Ver D-07. | FR-003, FR-015, FR-021, modelo Z, fatia F-01 | novo FR + `OrderPhase` + SPEC-001/SPEC-009 |
| L-02 | Política do número da OS: escopo (tenant ou tenant+ano), formato, sequência, se admite lacunas, e tratamento de colisão entre número legado importado e nova sequência. Ver D-01 e TST-011. | FR-003, FR-022, INV-02 | SPEC-001 + `24_MIGRACAO` |
| L-03 | Ciclo de vida da sessão: duração, renovação, revogação de membership em sessão ativa, efeito da revogação em comando em trânsito. O `20` cita "revogação e cache de sessão limitados" sem requisito correspondente. | FR-001, NFR-011 | SPEC-010 + decisão nº 4 de `31` |
| L-04 | Quantidades e unidades de execução no modelo formal. Ver D-06. | FR-016, INV-03, PO-03 | `03` + SPEC-006/SPEC-007 |
| L-05 | Origem da moeda do tenant/OS. O `20` define "moeda definida por tenant/OS"; nenhum FR define onde é configurada nem se pode mudar com ledger aberto. | FR-019, INV-09 | SPEC-008 (fora de F-01) |
| L-06 | Rastreabilidade de NFR para teste. Ver D-08. | todos os NFR | `26` |
| L-07 | Cobertura Z por comando contratado. Ver D-05. | FR-015 a FR-020 | `03` + `26` |

---

## 7. Revisão dos schemas Z e das obrigações de prova

**O que está sólido.** A separação `started`/`ended` com `ended ⊆ started ⊆ jobs` e a derivação bidirecional de `jobPhase` eliminam estado inconsistente por construção. `startProof : JobKey ⇸ SNAPSHOT` com a invariante `(jobOrder(j), startProof(j)) ∈ authHistory ∧ jobScope(j) ∈ items(startProof(j))` é a resposta formal correta a AUD-03: o testemunho de autorização fica preservado no job e, como `authHistory` é append-only, uma revisão posterior do orçamento não invalida retroativamente um job já iniciado, mas também não permite entregar sem reautorizar (`approved(k) = quote(k)` na invariante de entrega). `accepted ⊆ confirmed` com `testCase(acceptanceTest(c)) = c` impede aproveitar teste de outro caso. A projeção de tenant `first(k)` aplicada em `∀ j : jobs • first(j) = first(jobOrder(j))` fecha a não interferência no nível das chaves. Tempo como `ℕ` monotônico, e não data do browser, é a decisão certa dado AUD-04.

**O que precisa de trabalho antes de G03**, além de D-01, D-05, D-06 e D-07:

| Item | Observação |
|---|---|
| Expansão de abreviações | O `03` declara que a forma é textual e precisa ser transcrita para a sintaxe concreta do toolchain. O toolchain **não foi escolhido** (`31`, decisões técnicas a validar). Sem ferramenta definida, G03 não tem como produzir evidência de type check. Escolher o toolchain é pré-requisito, não detalhe. |
| `items` e `value` como funções totais | Declaradas "totais sobre snapshots válidos", sem definição de `SNAPSHOT` válido. Para o model checking, precisa de domínio explícito. |
| `Ledger` como `paid : OrderKey ⇸ ℕ` | O refinamento para lançamentos append-only está em SPEC-008; a relação de refinamento entre `paid` e a lista de lançamentos não está escrita. PO-06 exige conservação de valor e idempotência sobre um estado que o schema abstrato não tem. |
| Ausência de PO para INV-02, INV-05 e INV-07 | Coerente com a admissão de cobertura parcial, mas deve constar como item rastreado em `26`. Para F-01, INV-02 é o que importa. |
| `Role` sem autoridade de membership por operação | `membership : ℙ (TENANT × ACTOR × Role)` é adequado, mas nenhuma operação modela concessão ou revogação de membership. Ver L-03. |

**Obrigações de prova necessárias para a fatia F-01**, a acrescentar:

| PO novo | O que demonstrar | Contraprova obrigatória |
|---|---|---|
| PO-10 | `CreateWorkOrder` preserva `Garage` e a unicidade de número por tenant | duas criações concorrentes no mesmo tenant; mesmo número em tenants distintos deve ser permitido |
| PO-11 | Idempotência da criação: mesma chave e mesmo payload não produzem segunda OS | resposta perdida e replay; mesma chave com payload diferente deve conflitar |
| PO-12 | Importação em lote preserva unicidade e não cria OS órfã de anexo | lote repetido; número legado colidindo com a sequência nova; blob ausente no manifest |

---

## 8. Revisão dos contratos e dos ADRs

Achados em D-01, D-02, D-03, D-04 e D-09. Pontos adicionais:

- **A política de comandos de `07` é boa e deve ser preservada.** `Idempotency-Key` ligada a tenant + rota + hash canônico do payload; replay verificado **antes** de rejeitar um `If-Match` antigo de comando já concluído (detalhe correto e fácil de errar); 403 para permissão e 404 para mascarar recurso fora de escopo; `CommandResult.outcome ∈ {applied, replayed}` expondo o replay ao cliente. Isso cobre INV-10 e TST-003 no nível do contrato.
- **`X-Tenant-Id` como seleção validada por membership, não como prova**, está correto e alinhado ao `AGENTS.md`.
- **Readiness declarado informativo**, com `DeliverOrder` revalidando tudo na mesma transação, fecha R05 no contrato.
- **AsyncAPI**: canal único `garage.workshop.events.v1` com 7 mensagens, `aggregateVersion` para detectar lacuna, `correlationId` em `commandId`, headers restritos a `traceparent`/`tracestate`, `additionalProperties: false` no payload e ausência de foto, nome, telefone ou URL assinada no envelope. Alinhado a NFR-011 e a R02. Um ponto a decidir antes de G07: canal único para sete tipos de evento obriga todo consumidor a filtrar por `eventType` e impede retenção e autorização diferenciadas por tipo — aceitável no início, mas deve ser decisão registrada em ADR-003, não efeito colateral.
- **Falta no núcleo**: nenhuma operação de leitura de auditoria, nenhum `GET /v1/work-orders` paginado, e nenhuma definição de janela de retenção da `Idempotency-Key`. O `35` cobre as duas primeiras como pendentes; a janela de retenção não aparece em nenhum documento e é necessária para TST-003 e para a reconciliação de `24`.

**ADRs.** Os oito estão em PROPOSTO, com contexto, alternativas, consequência e condição de revisão — formato adequado. ADR-001 (core coeso para invariantes críticas, IA/mídia/integrações como serviços reais) é bem fundamentado: a entrega precisa de visão consistente de escopo, jobs, casos, avarias e saldo, e distribuir isso cedo cria janela inconsistente. ADR-008 (reusar React/Three.js, tipar e migrar por fatias) é a decisão de menor risco dado o objetivo de não quebrar o frontend existente.

Observação sobre ADR-002: decide PostgreSQL como autoridade e objetos imutáveis para anexos, mas **não decide o provedor de identidade**, que está em `31` como decisão aberta nº 4. Como a fatia F-01 é identidade/tenant, falta um ADR específico — proponho **ADR-009 — mecanismo de identidade e substituição do gate da hospedagem**, a redigir antes de G04 da F-01. Não foi criado nesta rodada: a decisão é do responsável, não do agente.

Nenhum ADR foi alterado, aprovado ou criado nesta rodada.

---

## 9. Riscos adicionais ao registro de `28`

| ID | Risco | Mitigação proposta |
|---|---|---|
| R15 | Documentação validada sintaticamente ser tomada como coerente. D-01 a D-04 estão dentro de um contrato que passa no parser e na validação normativa. | Gate de revisão humana de coerência requisito × Z × contrato, separado da validação de schema, com checklist por FR da fatia |
| R16 | Pacote de documentação ser tratado como o projeto. Este diretório contém 67 `.md` e nenhum código; um agente que não verifique isso reconstruiria um app fictício a partir das specs — exatamente o que `ANTIGRAVITY_START.md` proíbe. | Verificação obrigatória de commit e inventário como primeiro passo de toda sessão; B-01 registrado |
| R17 | `vinext 1.0.0-beta.5` e os adapters da hospedagem atual como dependência de build de um sistema que precisa migrar de identidade. Beta somado a AUD-10 na mesma fronteira. | Avaliar portabilidade antes de E02; ADR-009 junto com a decisão de identidade |
| R18 | Número de OS legado colidir com a sequência nova na importação, produzindo OS duplicada ou renumeração silenciosa do histórico. | L-02 resolvida antes do dry-run; PO-12 e cenário F01-T09 |

---

## 10. Perguntas bloqueantes

Classificadas conforme a política de `31`: prosseguir com análise e contratos não depende delas, mas o gate indicado não fecha sem resposta. Q1, Q2 e Q3 bloqueiam a fatia F-01.

| ID | Pergunta | Gate bloqueado | Por quê |
|---|---|---|---|
| **Q1** | Qual mecanismo de identidade substitui o gate da hospedagem atual, como os usuários existentes são mapeados e como a revogação funciona? (decisão nº 4 de `31`) | G01 e G04 da F-01 | A fatia **é** identidade/tenant. AUD-10 mostra que a confiança atual está em cabeçalhos da hospedagem, que o `23` determina remover no novo ingress. Sem essa decisão não há o que especificar, e L-03 não fecha. |
| **Q2** | Qual a política do número da OS: escopo, formato, sequência, lacunas permitidas e tratamento de colisão com números legados na importação? | G03 e G07 da F-01 | É a invariante INV-02 da fatia. Hoje não existe em Z (D-01) nem no contrato, e determina PO-10, PO-12 e F01-T09. |
| **Q3** | Qual a granularidade do tenant: uma oficina é um tenant? Há filiais? Quem é administrador e quem pode confirmar e entregar? (decisão nº 1 de `31`) | G01 da F-01 | Define `membership`, a tabela de papéis e o critério de aceite "duas oficinas não acessam dados uma da outra" de E02. |
| **Q4** | Uma OS pode ser encerrada sem entrega? Em quais situações, e com qual efeito no pátio e no saldo? | G01 e G03 da F-01 | L-01 e D-07. O ciclo de vida da OS é o que a fatia persiste; descobrir isso depois obriga a migrar dados já gravados. |
| Q5 | Cloud, região, orçamento, e quais dados podem sair para IA (decisão nº 3 de `31`) | G04, G15 | Não bloqueia G01–G03 nem a especificação de contratos |
| Q6 | Volume e estado reais dos dados locais e do IndexedDB; onde ficam os anexos originais e seus backups (decisão nº 6 de `31`) | G09 da importação real | O dry-run pode ser especificado e testado com fixtures sintéticas |

**Assumptions** registradas para prosseguir, com impacto e owner, sem preencher lacuna com especificação plausível:

| ID | Assumption | Impacto se errada | Owner |
|---|---|---|---|
| A-01 | Durante a coexistência, o Core é o **único escritor** da criação e leitura de OS, atrás de feature flag, e a escrita local correspondente é desabilitada na mesma entrega (`24`, etapa 8) | Dois escritores em last-write-wins; proibido por `24` e por ADR-008 | arquitetura |
| A-02 | A primeira prova **não** migra dados reais da oficina; fixtures sintéticas e rotuladas (`25`: "não migrar dados reais na primeira prova") | Dado real sem política de consentimento em ambiente de teste | dados |
| A-03 | O frontend legado permanece navegável via adapter, sem reescrita de UI nesta fatia (ADR-008) | Regressão de UI somada a migração de autoridade | frontend |
| A-04 | Um tenant por oficina, sem filial, até Q3 ser respondida | Remodelagem de `membership` e de todos os índices por tenant | produto |

---

## 11. Plano da fatia F-01 — preliminar

**Condicionado a B-01 resolvido, E00 aceito, e Q1/Q2/Q3 respondidas.** Nenhum gate é declarado aprovado. Nenhuma implementação é autorizada por este documento.

### Escopo

Dentro: identidade autenticada e seleção de tenant por membership (FR-001); cliente e veículo com identidade persistente (FR-002); criação e leitura de OS com número único por tenant, idempotência e revisão (FR-003); listagem de OS do pátio (FR-021); **dry-run** de importação com relatório de conflitos, sem commit em destino real (FR-022); auditoria das transições da fatia (FR-026); anexos apenas no nível de metadados e inventário, sem pipeline de mídia (FR-005 parcial).

Fora: autorização de orçamento, jobs, execução, casos, validação, ledger e entrega (E03); upload e derivados (E04); IA (E05); AR/VR (E08); Kubernetes, broker e GraphRAG — nenhum deles entra por constar do pacote. A fatia precisa de PostgreSQL, OIDC e um Core implantável; o outbox entra como tabela na mesma transação, com o publicador podendo ficar para E03 desde que a decisão seja registrada.

### Sequência de gates, com o artefato que cada um exige

| Gate | Saída exigida nesta fatia | Pré-requisito |
|---|---|---|
| G01 | Escopo, atores e critérios revisados por produto e oficina; L-01, L-02 e L-03 fechadas; Q1–Q4 respondidas | B-01, E00 |
| G02 | SPEC-001 e SPEC-010 em revisão 1.1 incorporando D-01, D-03, D-04, L-01, L-02, L-03 | G01 |
| G03 | `03` expandido com `orderNumber` e injetividade por tenant, schema de `CreateWorkOrder`, PO-10 a PO-12; toolchain Z escolhido e type check executado com versão e saída registradas | G02, escolha do toolchain |
| G04 | **ADR-009** (identidade) decidido; ADR-001, ADR-002 e ADR-008 revisados para o escopo da fatia | Q1 |
| G05 | C3 do Core limitado a OS, cliente, veículo e importação; deployment sem componente não usado na fatia | G04 |
| G06 | Patterns da fatia: Aggregate + Unit of Work, Command + optimistic concurrency, Outbox, Strangler Fig. Sem Saga, sem CQRS | G05 |
| G07 | Contratos de `/v1/me/tenants`, `/v1/clients`, `/v1/vehicles`, `GET /v1/work-orders` e `/v1/imports/dry-runs` formalizados; D-02 corrigido; D-09 aplicado na extração; validador e lint executados com versão e exit code | G03, G06 |
| G08 | Ownership de dados do Core, schemas e usuários de banco, health e readiness | G07 |
| G09 | Ciclo TDD sobre a matriz da seção 12, RED antes de GREEN | G01–G08 **com evidência revisada e aprovação registrada** |
| G10–G19 | Conforme `10`–`19`, a planejar **após leitura desses documentos** | G09 |

### Migração e rollback

Dry-run apenas, conforme `24` etapas 1 a 3: backup versionado do JSON e inventário de anexos sem alterar a origem; manifest com baseline, schemaVersion, tenant de destino validado, IDs de origem, hashes e contagem; relatório de duplicidade, vínculo, valores, horários e blobs ausentes, **sem gravar no destino real**. Instantes e atores legados entram como `legacy_declared`, nunca como autenticação retroativa. Rollback nesta fatia é trivial e deve permanecer assim: enquanto não houver escrita central real, a origem fica intacta e basta desligar a flag. A partir do primeiro commit de importação, vale a regra de `24` — voltar ao JSON antigo perde dados e exige export e reconciliação do delta.

### Observabilidade

Spans e métricas por operação e resultado. Proibido como label: foto, segredo, nome, telefone, placa e ID de tenant (`20` e `26`). Cada transição registra ator, tenant, OS, revisão, request ID, instante e origem — NFR-011.

---

## 12. Matriz de testes da fatia F-01 — preliminar

Refina TST-001, TST-002, TST-003 e TST-011 de `09_TDD.md`. **Preliminar**: o `09` exige leitura de `10`–`19` antes do planejamento de testes e entrega, e `12`–`19` não foram lidos. Nenhum destes testes foi escrito ou executado; todos em `not_run`.

| ID | TST | Requisito | Cenário | Resultado esperado |
|---|---|---|---|---|
| F01-T01 | TST-001 | FR-001, NFR-001 | Ator do tenant A pede `GET /v1/work-orders/{id}` de OS do tenant B, com `X-Tenant-Id` de A, depois de B, depois omitido | Nenhuma leitura. A resposta não revela existência de recurso de outro tenant. Nenhum registro gravado |
| F01-T02 | TST-001 | FR-001 | `X-Tenant-Id` de tenant onde o ator não tem membership | Rejeição por membership resolvido no servidor; o cabeçalho não é prova |
| F01-T03 | TST-001 | FR-001, NFR-012 | Requisição com cabeçalhos de identidade forjados pelo cliente, do tipo que a hospedagem atual injeta (AUD-10) | Ingress remove os cabeçalhos recebidos; identidade vem apenas de token validado com issuer, audience e expiry |
| F01-T04 | TST-002 | FR-003, INV-02, PO-10 | Duas criações de OS concorrentes no mesmo tenant | Dois números distintos, duas OS, nenhuma colisão. Constraint de unicidade exercitada de fato, não apenas o caminho felizmente serializado |
| F01-T05 | TST-002 | FR-003, INV-02 | Mesmo número de OS existindo em dois tenants | Permitido. Unicidade é por tenant, não global |
| F01-T06 | TST-003 | FR-003, NFR-002, PO-11 | Replay de `POST /v1/work-orders` com mesma `Idempotency-Key` e mesmo payload, incluindo o caso de resposta perdida antes de chegar ao cliente | Uma única OS. Retorna o resultado original |
| F01-T07 | TST-003 | NFR-002 | Mesma `Idempotency-Key` com payload diferente | 409. Nenhuma gravação |
| F01-T08 | TST-003 | FR-003 | `CreateWorkOrder` com `clientId` ou `vehicleId` de outro tenant | Rejeição. Depende de D-03 resolvida |
| F01-T09 | TST-011 | FR-022, L-02, PO-12, R18 | Dry-run de importação com número legado colidindo com a sequência nova | Relatório de conflito explícito. Nenhuma renumeração silenciosa e nenhuma OS duplicada |
| F01-T10 | TST-011 | FR-022, AUD-02 | Dry-run de lote cujo manifest referencia blob ausente no IndexedDB | Blob ausente reportado. Nenhuma referência falsa criada |
| F01-T11 | TST-011 | FR-022 | Lote de dry-run repetido, e dry-run interrompido por perda de conexão e reenviado | Nenhum registro duplicado. Relatório idempotente |
| F01-T12 | TST-011 | FR-022, A-02 | Dry-run com dois tenants usando o mesmo ID local de origem | Mapping separado por tenant. Nenhuma mistura |
| F01-T13 | TST-011 | FR-002 | Importação de duas visitas da mesma placa, vindas do modelo legado que cria cadastro de veículo por entrada (AUD-06) | Conflito apresentado ao operador. Nenhum merge automático por placa |
| F01-T14 | — | FR-003, D-04 | `getWorkOrder` após criação | Devolve número, cliente, veículo, revisão, `etag`, instante declarado e instante do servidor separados (AUD-04). Depende de D-04 resolvida |
| F01-T15 | — | FR-021, L-01 | OS encerrada sem entrega, se Q4 autorizar o estado | Sai do pátio sem ser `delivered` e preserva histórico. Depende de L-01 e D-07 |
| F01-T16 | — | FR-026, NFR-011 | Toda transição da fatia | Auditoria com ator, tenant, OS, revisão, request ID, instante e origem. Nenhum segredo e nenhum dado pessoal em log ou label de métrica |
| F01-T17 | — | A-01, A-03 | Frontend legado navegando com a flag ligada | Único escritor é o Core. A escrita local correspondente está desabilitada, não concorrente |

Caracterização a preservar de `09`: `tests/reception.test.mjs` e `tests/reception-vision.test.mjs` devem continuar passando, e os novos testes precisam **tentar contornar a UI** — botão desabilitado não é controle de segurança.

---

## 13. LangGraph, RAG, MCP e GraphRAG na fatia F-01

O prompt de `ANTIGRAVITY_START.md` pede posição sobre essas quatro tecnologias. Posição: **nenhuma das quatro entra na fatia F-01.**

Fundamento, não preferência: F-01 é identidade, tenant e persistência de OS. Não há fluxo de IA, corpus ou ferramenta externa no seu escopo. Introduzir qualquer uma delas aqui violaria a regra do `AGENTS.md` de não implantar biblioteca apenas por constar do pacote, e contraria `33_VARIAVEIS_E_DEPENDENCIAS.md`, explícito: "não adicionar LangGraph, pgvector, broker ou SDK MCP antes do ADR e da fatia correspondente". O `06` acrescenta que patterns são instrumentos de desenho, não lista de dependências a instalar.

| Tecnologia | Quando se justifica | Pré-requisito e armadilha |
|---|---|---|
| LangGraph | E05, quando houver análise durável que precise de checkpoint, interrupção e retomada para revisão humana — o caso de uso descrito em `04`. | ADR-004 decidido. Antes de existir estado durável a guardar, é máquina de estado sem estado; o `04` também proíbe biblioteca de IA no core transacional. |
| RAG | E05, restrito a documento licenciado aplicável. | Decisão aberta nº 2 de `31` (quais mercados, marcas, anos e motorizações têm cobertura licenciada verificável). Sem licença não há corpus: `34` registra os 14 GLBs e os manuais como PENDENTE de auditoria documental, e `07`/TST-013 exigem que documento sem licença ou aplicabilidade não se torne especificação técnica. |
| MCP | Integration Gateway, somente leitura e com allowlist de destinos. | R10 e `23`. O `AGENTS.md` trata resultado de MCP como dado não confiável que não amplia privilégio. Nunca na fronteira de escrita do Core; nenhuma escrita crítica por LLM. |
| GraphRAG | E09, e apenas se benchmark demonstrar ganho sem piora de segurança ou custo. | `06` proíbe GraphRAG global sem requisito e ensaio; `31` o lista entre as decisões técnicas a validar. Nenhuma evidência disponível hoje justifica propô-lo, portanto não é proposto. |

Consequência para o plano: a seção 11 não inclui nenhuma dessas dependências, e a fatia F-01 precisa apenas de PostgreSQL, OIDC e um Core implantável. A distinção entre hipótese, confirmação pelo mecânico, execução e validação pós-reparo — que o prompt manda preservar — está verificada como consistente no pacote e registrada na seção 3; nenhuma das quatro tecnologias é necessária para mantê-la, e `35` já determina que nenhum evento de análise executa `ConfirmCase`, `ValidateCase`, `RecordReceipt` ou `DeliverOrder` automaticamente.

---

## 14. Estado final: implementado, verificado, proposto, bloqueado

**Implementado nesta rodada:** nada. Nenhum endpoint, componente, migration, manifest ou dependência. Nenhum documento existente do pacote foi alterado. Este arquivo é o único acréscimo e não consta de `MANIFESTO_DOCUMENTAL.md` — o manifesto continua válido para os 66 arquivos que lista.

**Verificado com evidência:** integridade de 66/66 arquivos do pacote contra o manifesto; parse dos dois blocos de contrato com PyYAML 6.0.3; resolução de 27 `$ref` do OpenAPI e 15 do AsyncAPI, zero quebrados; inventário das 6 operações do núcleo com seus parâmetros e respostas; ausência total de código, assets e repositório git no diretório aberto.

**Proposto para revisão humana:** as divergências D-01 a D-09; as lacunas L-01 a L-07; os riscos R15 a R18; as obrigações de prova PO-10 a PO-12; o ADR-009; o plano da seção 11, a matriz da seção 12 e a posição sobre LangGraph, RAG, MCP e GraphRAG da seção 13.

**Bloqueado:** mapa do código, divergências documentação × código, reexecução dos 149 testes, conferência dos hashes de `32` e dos GLBs de `34`, e o aceite de E00 — todos por B-01. G01, G03, G04 e G07 da fatia F-01 — por Q1, Q2, Q3 e Q4.

**Gates:** todos permanecem `pending`. Nada neste documento constitui evidência de gate, aprovação de ADR, prova formal, resultado de teste ou autorização de implementação, migração, publicação ou operação. Nenhum CI verde substituiria ensaio do veículo ou validação profissional.

---

## 15. Próximos passos

1. **Operador:** abrir o código completo e os GLBs, conforme o checklist de `ANTIGRAVITY_START.md`, resolvendo B-01. Sem isso, a próxima rodada repetiria esta.
2. **Produto, oficina, segurança e arquitetura:** responder Q1, Q2, Q3 e Q4.
3. **Agente, com o código aberto:** executar o procedimento da seção 4 e produzir o mapa do código, as divergências reais e o aceite de E00.
4. **Engenheiro formal:** escolher o toolchain Z e avaliar D-01, D-05, D-06 e as obrigações de prova novas.
5. **Donos de API:** corrigir D-02 e D-04 e formalizar os cinco recursos de D-03 antes de qualquer TDD.
