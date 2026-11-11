# 37 — Mapa do código, caracterização da baseline e divergências documentação × código

Status: ANÁLISE E CARACTERIZAÇÃO. Não aprova gate, não autoriza implementação, não declara aprovação humana.
Data: 09/11/2026. Executa os passos 1 a 6 da seção 4 de `36_ANALISE_G0_E_PLANO_FATIA_F01.md`.

## Handoff

| Campo | Valor |
|---|---|
| `task_id` | G0-MAPA-2026-11-09 |
| `baseline_commit` | **NÃO VERIFICÁVEL.** O diretório continua sem ser repositório git (`git rev-parse HEAD` → `fatal: not a git repository`). O commit declarado `2b01de05447e235c7e5505eee697c47f62adc825` não pôde ser confirmado nem contestado. |
| `requirements` | FR-001, FR-002, FR-003, FR-021, FR-022, FR-026; NFR-001, NFR-002, NFR-011, NFR-012 |
| `spec_revision` | SPEC-001 rev 1.0; SPEC-010 rev 1.0; contrato 07 rev 0.1.0 |
| `next_gate` | G01 da fatia F-01, bloqueado por Q1, Q2, Q3 e Q4 |
| `decisions` | **ADR-010** (proposto): PostgreSQL é a autoridade desde a F-01; D1 congelado só com `integration_secrets`. Responde Q7. Nenhum ADR existente alterado. |
| `open_questions` | Q1, Q2, Q3, Q4 de `36` permanecem abertas e bloqueantes. Q7 foi respondida por ADR-010, que continua sujeita a Q5. |

### `files_read`

Lidos integralmente nesta rodada: `db/schema.ts`, `drizzle/0000_wide_dorian_gray.sql`, `drizzle.config.ts`, `worker/index.ts`, `lib/olp-vault.mjs`, `app/chatgpt-auth.ts`, `public/photo-store.js`, `public/reception-state.js`.

Lidos por extração dirigida, não linha a linha: `public/app.js` (carga, `persist`, exportação, handler de `storage`, tela de ajustes), `public/capture.js`, `public/reception-photos.js`, `public/mechanical-page.js`, `public/powertrain-page.js`, `public/demo-data.js`, `public/service-time.js`. Arquivos de 500 a 1300 caracteres por linha; a extração foi por padrão ancorado, e cada afirmação deste documento que depende deles está coberta por um teste da seção 6.

**Não lidos:** `public/reception-page.js`, `public/mechanical-page.js` integral, `public/powertrain-*`, `public/scene.js`, `public/order-workflow*`, `lib/vision-agents.mjs`, `lib/mechanical-agents.mjs`, `lib/oem-api.mjs`, `lib/olp-api.mjs`, `lib/damage-vision.mjs`, `lib/vision-verification.mjs`, `lib/connector-*`, `app/page.tsx`, `app/layout.tsx`, `scripts/*`, `vendor/*`. Documentos `10`, `12` a `19`, `21`, `22`, `27`, `29`, `30`; `SPEC-002` a `SPEC-009`, `SPEC-011`, `SPEC-012`; `ADR-004` a `ADR-007`.

Consequência: **a matriz de testes da seção 12 de `36` continua preliminar.** O `AGENTS.md` exige `09`–`19` antes de planejar testes e entrega, e `12`–`19` seguem não lidos.

---

## 1. B-01 está resolvido

O código e os assets estão presentes. Isto encerra o bloqueio B-01 de `36`, que impedia os passos 2 a 6.

| Verificação | Comando | Resultado |
|---|---|---|
| Arquivos por extensão | `find` + `uniq -c` | 548 `js`, 77 `md`, 64 `tsx`, 37 `mjs`, 17 `ts`, 14 `glb`, 13 `png`, 13 `json`, 9 `py`, 3 `wasm`, 1 `sql` |
| Pastas antes ausentes | `ls` | `app/`, `lib/`, `worker/`, `tests/`, `db/`, `components/`, `public/`, `scripts/`, `drizzle/` presentes |
| GLBs | `find -name '*.glb'` | 14, os mesmos 14 nomes de `34_ASSETS_E_LICENCAS.md` |

O passo 1 da seção 4 (`git rev-parse HEAD`, `git status --porcelain`, `git diff --stat` contra o commit auditado) **não foi executável**: não há repositório. A comparação com a baseline auditada segue impossível, e nenhuma alteração neste diretório é reversível por git. Ver R-19 na seção 8.

---

## 2. Conferência de hashes — passos 2 e 4

Ferramenta: Python 3.13.13, `hashlib.sha256` sobre bytes crus, sem normalização de fim de linha.

| Inventário | Linhas conferidas | OK | Ausentes | Divergentes |
|---|---|---|---|---|
| `34_ASSETS_E_LICENCAS.md` (GLBs, em `public/assets/`) | 14 | **14** | 0 | 0 |
| `32_INVENTARIO_FONTE.md` (fontes) | 191 | **190** | 0 | **1** |

### A-05 — `README.md` do pacote documental sobrescreveu o `README.md` do código. Severidade: média.

Único achado da conferência, e não é falso positivo de CRLF/LF: são dois arquivos distintos com o mesmo nome.

| | Linhas | Bytes | SHA-256 |
|---|---|---|---|
| `README.md` presente | 59 | 3807 | `b26dc58f591a9d4b34e68797f74cedc1bf8b561a7d5d241f574ba59afef22c3e` |
| Esperado por `MANIFESTO_DOCUMENTAL.md` | — | — | `b26dc58f…` — **bate** |
| Esperado por `32_INVENTARIO_FONTE.md` | 274 | 54529 | `6d4c7f39f51336aef2a7ee5e1a21d32d258c435ca993045d91facc6287d684e9` — **ausente** |

O README do código-fonte (274 linhas) não existe neste diretório e não é recuperável daqui. A extração do pacote de documentação na raiz do projeto o substituiu. Os outros 190 arquivos inventariados estão byte-idênticos, então o dano conhecido se limita a este arquivo — mas a colisão de nomes entre os dois pacotes é um risco de processo, não um acidente isolado, porque qualquer reextração o repete.

---

## 3. Reexecução dos testes da baseline — passo 3

| Campo | Valor |
|---|---|
| Comando | `node --test tests/*.test.mjs` |
| Node | v24.14.1 |
| Arquivos de teste | 15 |
| Resultado | **tests 149 · pass 149 · fail 0 · cancelled 0 · skipped 0 · todo 0** |
| Duração | ≈ 7,1 s |
| `node_modules` | ausente; a suíte não depende de dependências instaladas |

Confere exatamente com os 149 declarados em `09_TDD.md` e em `00_ESTADO_ATUAL_E_AUDITORIA.md`. Nenhuma divergência de contagem.

Observação de alcance, não de otimismo: `node --test tests/` (diretório, sem glob) falha com `MODULE_NOT_FOUND` e reporta `tests 1 · fail 1` com **exit code 0**. Quem puser o comando no CI nessa forma terá um verde falso e uma suíte que não rodou. Registrar em `12_CI_CD.md` antes de automatizar.

**Isto satisfaz o primeiro critério de aceite de E00** em `25_BACKLOG.md` ("149 testes reproduzidos e diferenças reportadas"). E00 não está aceito: falta a parte de divergências documentação × código, parcialmente coberta pela seção 5 deste documento e ainda incompleta pelos arquivos não lidos.

---

## 4. Mapa do código — passo 5

### Fronteira de servidor

`worker/index.ts`, 40 linhas, despacha cinco grupos de rota e delega o resto ao framework:

| Rota | Módulo |
|---|---|
| `/api/vision/status`, `/api/vision/analyze` | `lib/damage-vision.mjs` |
| `/api/mechanical/extract`, `/api/mechanical/analyze` | `lib/mechanical-agents.mjs` |
| `/api/oem/status`, `/api/oem/query` | `lib/oem-api.mjs` |
| `/api/technical/status`, `/api/technical/query` | `lib/olp-api.mjs` |
| `/api/integrations/olp` | `lib/olp-vault.mjs` |

**Confirmado:** não existe nenhuma rota de criação, leitura, listagem ou comando de ordem de serviço. Não existe `/v1/work-orders` em forma alguma. A lista de rotas de `00_ESTADO_ATUAL_E_AUDITORIA.md` está correta e completa.

### Persistência de servidor

`db/schema.ts`, 9 linhas, declara uma única tabela, `integration_secrets`, com chave primária composta `(owner_id, provider)` e as colunas `ciphertext`, `nonce`, `updated_at`. O comentário no próprio arquivo diz: *"Only encrypted provider credentials. User IDs come from Sites authentication."*

**Confirmado:** `db/schema.ts` não é banco de domínio. Não há tabela de OS, cliente, veículo, tenant, membership, auditoria ou ledger. A afirmação de `00` é exata.

### Persistência de negócio

Toda ela no navegador, sem autoridade de servidor:

| Meio | Chave | Conteúdo |
|---|---|---|
| `localStorage` | `bronks-garage-v1` | um JSON único com `version`, `vehicles`, `services`, `damages`, `history`, `settings`, `quote` e, após a primeira normalização, `clients`, `workOrders`, `nextWorkOrderNumber` |
| IndexedDB | `bronks-garage-assets` v1, store `assets`, `keyPath: 'id'`, sem índice secundário | fotos, modelos GLB importados, modelos de motor e documentos de engenharia — todos com `blob` |

### Identidade

Dois pontos, ambos lendo cabeçalhos de requisição injetados pela hospedagem:

- `app/chatgpt-auth.ts` — `oai-authenticated-user-id`, `oai-authenticated-user-email`, `oai-authenticated-user-full-name` e seu cabeçalho de codificação.
- `lib/olp-vault.mjs`, função `olpIdentity` — os dois primeiros, com o `id` limitado a 200 caracteres.

Ver D-10 na seção 5: isto é mais grave do que AUD-10 registra.

---

## 5. Divergências documentação × código

Novas, verificadas no código presente. Numeração continua a de `36` (que ia até D-09).

### D-10 — O `owner_id` do cofre vem de um cabeçalho de requisição e é também a chave de derivação criptográfica. Severidade: alta.

Em `lib/olp-vault.mjs`, `olpIdentity(request)` devolve o valor cru de `oai-authenticated-user-id`. Esse valor é usado em três lugares:

1. como `owner_id` nas consultas `SELECT` e `DELETE` em `integration_secrets`;
2. como `owner_id` no `INSERT … ON CONFLICT DO UPDATE`;
3. como **dado associado (AAD) do AES-GCM**, em `enc.encode('garage-v1:olp:'+owner)`, em `sealOlpKey` e `openOlpKey`.

Não há validação de assinatura, issuer, audience ou expiração. Não há verificação de que o cabeçalho tenha sido posto pelo ingress e não pelo cliente. As defesas presentes — checagem de `origin`, cabeçalho `X-Garage-Intent: configure-olp`, `Content-Type`, limite de 2048 bytes no corpo, regex na chave — protegem contra CSRF e contra entrada malformada, não contra forja de identidade.

Consequência, delimitada: se qualquer caminho permitir ao cliente controlar `oai-authenticated-user-id`, a troca do cabeçalho faz o servidor agir como o usuário daquele id. O AAD não é obstáculo — é derivado do mesmo valor forjado.

**O que a forja NÃO permite.** A chave em claro não sai pela API. `olpVaultRequest` em `GET` devolve apenas `{saved, updatedAt, environmentConfigured, storage, authenticated}`, nunca o segredo. `resolveOlpKey` entrega a chave só para dentro de `lib/olp-api.mjs`, que a usa como cabeçalho `x-api-key` na chamada ao fornecedor e ainda **redige a resposta** antes de devolvê-la, com `JSON.stringify(result).split(key).join('[redigido]')`, caso o fornecedor ecoe a chave. Essa é uma defesa deliberada e bem-feita, e ela se mantém mesmo sob identidade forjada.

**O que a forja permite.** Quatro ações sobre a conta de outro usuário:

| Caminho | Efeito |
|---|---|
| `POST /api/technical/query` | consultas ao fornecedor **debitadas na cota e no contrato da vítima** |
| `PUT /api/integrations/olp` | sobrescreve a chave da vítima |
| `DELETE /api/integrations/olp` | apaga a chave da vítima; a resposta avisa que ela não foi revogada no fornecedor |
| `GET /api/integrations/olp` | revela se a vítima tem chave e quando a atualizou |

Ou seja: representação, consumo financeiro e destruição — não exfiltração do segredo. A severidade continua alta porque gasta dinheiro de terceiro e derruba a integração dele, mas o dano é reversível (recadastrar a chave) e o segredo permanece confinado ao servidor.

`AUD-10` descreve isto como "identidade do cofre dependente de cabeçalhos da hospedagem". A formulação é correta mas subdimensiona: o cabeçalho não é só o gate de autenticação, é a **fronteira de isolamento entre segredos de usuários distintos**. Isto eleva a prioridade de Q1 e torna a remoção de cabeçalhos no ingress, exigida por `23_SEGURANCA_PRIVACIDADE.md`, um pré-requisito de qualquer implantação própria, não um item da fatia F-01.

Limite desta afirmação: **não foi testado** se a hospedagem atual sobrescreve o cabeçalho recebido do cliente. Essa é uma propriedade da plataforma, não do código, e não é verificável a partir deste diretório. Até haver ensaio, trate como exposta, não como explorada — e não como segura.

### D-11 — ADR-002 decide PostgreSQL; o código implementa SQLite. Severidade: média.

`adr/ADR-002` tem como título "PostgreSQL como autoridade e objetos imutáveis para anexos". `20_DADOS_E_SINCRONIZACAO.md` especifica "PostgreSQL com constraints de tenant, unique de número de OS … RLS é defesa adicional".

O código: `db/schema.ts` importa de `drizzle-orm/sqlite-core`; `drizzle.config.ts` declara `dialect: "sqlite"`; `lib/olp-vault.mjs` usa `env.DB.prepare(…).bind(…).first()`, a API do Cloudflare D1.

Não é contradição de decisão — ADR-002 decide o destino, e o SQLite é o estado herdado. A divergência é que **nenhum documento registra o SQLite/D1 como ponto de partida**, e portanto nenhum plano de migração cobre os registros de `integration_secrets` já existentes. `24_MIGRACAO.md` trata da migração do `localStorage`, não desta. Lacuna L-08.

Observação sobre RLS: `20` admite "ou política equivalente", mas D1/SQLite não tem RLS. Se a autoridade permanecer em D1 por qualquer período, o isolamento de tenant fica inteiramente na aplicação, sem a defesa adicional que `20` pressupõe.

### D-12 — O número da OS existe no código, com formato e garantias que nenhum documento descreve. Severidade: alta.

`36`/D-01 registra que o número da OS não existe em Z nem no contrato. O achado complementar: **ele existe no código**, e seu comportamento real contradiz o que INV-02 exige. Caracterizado por teste na seção 6. Formato: `OS-<ano>-<sequência com 5 dígitos>`, por exemplo `OS-2026-00001`.

Três propriedades que a especificação de Q2 precisa tratar, nenhuma documentada:

1. **O prefixo de ano é decorativo.** Vem de `enteredAt`, o instante declarado pelo operador, mas a sequência é global e nunca reinicia. Uma OS declarada em 2025 depois de duas de 2026 recebe `OS-2025-00003`. Dois números com anos diferentes nunca colidem por acaso, mas a leitura humana "terceira OS de 2025" é falsa.
2. **A unicidade não é verificada em nenhum ponto.** Não há checagem de colisão ao emitir, nem ao importar, nem ao receber dados de outra aba. Duas origens independentes emitem `OS-2026-00001` e os dois registros coexistem sem erro.
3. **O único guarda contra reemissão é um campo do próprio JSON.** `nextWorkOrderNumber` é monotônico enquanto sobrevive — `normalizeReception` o inclui no `Math.max`, então remover a última OS cria lacuna, não reemissão. Mas se o campo for perdido ou se `sequence` não for numérica, o contador é reconstruído apenas de `max(sequence)` e **números já emitidos são reemitidos**. Esse é exatamente o caminho de um lote legado importado.

### D-13 — A exportação JSON não é backup e não declara o que omite. Severidade: média. Confirma AUD-02.

O handler de `#export-data` em `public/app.js` faz `JSON.stringify(db, null, 2)` e baixa `bronks-garage-dados-demo.json`. Não chama `asset()` em nenhum ponto.

O agravante não é só a omissão dos blobs: **o db do `localStorage` não contém referência alguma aos assets.** O vínculo é inverso — cada registro do IndexedDB carrega `vehicleId` e `workOrderId`. Logo a exportação não perde apenas as fotos: perde também qualquer registro de que elas existiram. Não há manifesto, lista de ids nem contagem a conferir na importação. Quatro tipos se perdem: `photo`, `model`, `engine-model`, `engineering-document`.

A UI diz "As alterações ficam apenas neste navegador" e o arquivo se chama `…-demo.json`, o que é honesto quanto ao escopo. Mas `24_MIGRACAO.md` e F01-T10 pressupõem um manifesto que referencie blobs do IndexedDB; esse manifesto **não existe** e precisa ser construído, não lido.

### D-14 — O evento `storage` substitui o estado inteiro entre abas, sem reconciliação. Severidade: média.

`public/app.js`, último listener: ao ver mudança na chave `bronks-garage-v1`, valida que `vehicles`, `services` e `damages` são arrays e então faz `db = normalizeReception(…incoming…)` — substituição total. Não compara revisão, versão nem instante; não funde; não detecta conflito. Se um diálogo estiver aberto, ele é fechado com aviso ao operador.

Dentro do modelo atual (um navegador, um operador) é coerente. Mas é o mecanismo concreto que a assumption A-01 de `36` precisa neutralizar: com duas abas e a feature flag do Core ligada, há dois escritores em last-write-wins — o que `24` e ADR-008 proíbem. Some-se D-12: a aba que perde a corrida pode ter emitido um número que a outra também emitiu.

### D-15 — Um veículo novo por entrada, confirmado; e o nome do cliente é reescrito retroativamente. Severidade: baixa a média.

`saveReception` cria `{id:'V-'+uuid()}` sempre que não está editando uma OS existente. Duas visitas da mesma placa produzem dois cadastros de veículo — AUD-06 confirmado por teste.

Achado adicional não registrado em `00`: a linha `for(const v of db.vehicles) if(v.clientId===client.id) v.client=client.name` reescreve o rótulo de contato em **todos** os veículos daquele cliente, inclusive de atendimentos encerrados. O `clientSnapshot` da OS preserva nome, telefone e e-mail do momento da recepção, então a OS está íntegra; a ficha do veículo não. Para FR-002 e para qualquer trilha de auditoria, decidir qual das duas é a leitura canônica.

---

## 6. Caracterização por teste — passo 6

Conforme o passo 6 exige, o comportamento foi caracterizado **por teste, não por leitura**. 17 testes, todos passando contra a baseline atual.

| Campo | Valor |
|---|---|
| Comando | `node --test numeracao.test.mjs persistencia.test.mjs` |
| Node | v24.14.1 |
| Resultado | **tests 17 · pass 17 · fail 0** |
| Localização | **promovidos para `tests/`** em 09/11/2026, por decisão do responsável: `tests/caracterizacao-numeracao.test.mjs` (C-01 a C-08) e `tests/caracterizacao-persistencia.test.mjs` (C-09 a C-15). |

Natureza destes testes: são de caracterização. Documentam o comportamento **real**, não o desejado. Vários descrevem comportamento que a fatia F-01 pretende substituir. Uma falha futura significa "a baseline mudou", não "um defeito foi corrigido".

| ID | Caracteriza |
|---|---|
| C-01 | Formato `OS-<ano do enteredAt>-<sequência 5 dígitos>` |
| C-02 | Sequência global; não reinicia por ano; prefixo de ano decorativo |
| C-03a | Contador não anda para trás se `nextWorkOrderNumber` sobrevive: remoção cria lacuna |
| C-03b | Número **é reemitido** se o contador for perdido: guarda reconstruída só de `max(sequence)` |
| C-03c | `sequence` não numérica zera o contador e reemite `OS-…-00001` sobre uma OS preservada |
| C-04 | Nenhuma verificação de unicidade: duas origens colidem e os dois registros coexistem |
| C-05 | Nenhum campo de tenant em OS, veículo ou cliente |
| C-06 | Instante declarado e instante de gravação coexistem, mas ambos vêm do relógio do cliente |
| C-07 | Um veículo novo por entrada (AUD-06) |
| C-08 | Nome do cliente reescrito em todos os veículos; `clientSnapshot` da OS preservado |
| C-09 | Formato do `localStorage`: `version: 1` e sete chaves no topo do seed |
| C-10 | A guarda de carga exige só `version===1` e 4 arrays; `workOrders` e `clients` não entram nela |
| C-11 | O db não referencia nenhum asset; o vínculo mora no registro do IndexedDB |
| C-12 | IndexedDB: `bronks-garage-assets` v1, store `assets`, `keyPath: 'id'`, sem índice secundário |
| C-13 | A exportação serializa só o db; o handler não toca em `asset()` |
| C-14 | Quatro kinds no IndexedDB, cada um ancorado no seu ponto de `put` |
| C-15 | O evento `storage` substitui o db inteiro, sem reconciliação |

### Efeito da promoção sobre a contagem da suíte

A suíte passou de **149 para 166 testes** (`node --test tests/*.test.mjs` → tests 166 · pass 166 · fail 0, Node v24.14.1). Os 149 originais seguem passando, sem alteração.

Isto tem três consequências que precisam ser absorvidas, não ignoradas:

1. **`09_TDD.md` e `00_ESTADO_ATUAL_E_AUDITORIA.md` citam 149** como número da baseline. A partir daqui, 149 é a contagem da baseline herdada e 166 a da suíte atual. Qualquer verificação futura que compare com 149 precisa dizer qual das duas está medindo.
2. **`32_INVENTARIO_FONTE.md` tem 191 linhas e não inclui os dois arquivos novos.** O inventário fica desatualizado por acréscimo conhecido — não por divergência de conteúdo: os 190 arquivos conferidos continuam byte-idênticos, e `README.md` segue com a divergência A-05.
3. **Sete dos dezessete testes são estáticos** (leem o fonte com `readFileSync` e casam padrão). Estão marcados com `[estático]` no próprio nome. Provam a forma do código, não o comportamento em execução. São frágeis a reformatação do fonte por desenho: se alguém reformatar `public/app.js`, eles quebram, e quebrar é o comportamento correto — a afirmação do documento 37 que eles sustentam teria deixado de ser verificável.

Duas hipóteses minhas foram refutadas pelos próprios testes e estão corrigidas acima: eu supus que remover a última OS fizesse o contador andar para trás (não faz — C-03a), e que `observation` fosse um tipo de asset perdido na exportação (é tipo de evidência, vai para o `localStorage`). Registrado porque a versão errada apareceria como achado de severidade maior do que a real.

### Não caracterizado

- **Volume e estado reais** dos dados de `localStorage` e IndexedDB em uso na oficina: Q6 de `36`. Tudo acima usa fixtures sintéticas, conforme A-02.
- **Comportamento sob `QuotaExceededError`**: há tratamento em `capture.js` e `reception-photos.js`, incluindo rollback dos ids já gravados, mas não foi exercitado.
- **Caminhos que dependem de DOM, canvas e WebGL**: `photoBlob`, `checkGLB`, renderização, captura de vista. `checkGLB` tem validação de cabeçalho GLB 2.0, recursos incorporados e rejeição de Draco/Meshopt que merece teste próprio.
- **Se a hospedagem sobrescreve `oai-authenticated-user-id`** recebido do cliente: ver limite em D-10.

---

## 7. Pergunta bloqueante nova

| ID | Pergunta | Estado | Gate |
|---|---|---|---|
| **Q7** | A autoridade de persistência do Core será PostgreSQL desde a fatia F-01, ou haverá período com D1/SQLite? Se houver, o que isola tenants sem RLS, e o que acontece com os registros de `integration_secrets` já gravados? | **RESPONDIDA** por `adr/ADR-010`, proposto em 09/11/2026 | G04 e G09 |

**ADR-010, em resumo:** PostgreSQL é a autoridade de todo dado de negócio desde a primeira linha da F-01; nenhuma tabela de domínio é criada em D1, nem transitoriamente. D1 fica congelado só com `integration_secrets`, cuja migração acontece junto com a identidade (Q1), não antes. Os dois armazenamentos ficam disjuntos: nenhum join, nenhuma transação, nenhuma chave estrangeira.

Por que foi decidido pelo agente e não escalado: é escolha interna reversível dentro do que ADR-002 já decidiu, e o `AGENTS.md` dispensa pergunta repetida nesse caso. O domínio tem **zero linhas** em D1 hoje, então não há compatibilidade a preservar — um período em D1 seria criar o que depois teria de migrar, num armazenamento sem RLS nem as constraints que `20` exige, justamente no requisito (FR-001) que a fatia existe para implementar.

Limites explícitos do que ADR-010 decide: **não** decide identidade (Q1), número da OS (Q2), granularidade de tenant (Q3) nem cloud/orçamento (Q5). A ADR assume PostgreSQL disponível; se a resposta de Q5 o tornar inviável, ela deve ser **reaberta, não contornada**. A exposição D-10 do cofre permanece idêntica — congelar ou migrar não a altera, porque ela está em `olpIdentity`, não no banco.

Q1, Q2, Q3 e Q4 de `36` permanecem abertas e bloqueantes. D-12 e D-10 acrescentam substância a Q2 e Q1 respectivamente: ambas agora têm comportamento real documentado a confrontar, e não apenas lacuna de especificação.

---

## 8. Lacuna e risco novos

| ID | Lacuna | Fecha em |
|---|---|---|
| L-08 | Nenhum documento registra SQLite/D1 como persistência de partida nem a migração de `integration_secrets` | Q7, ADR-002 revisado, `24_MIGRACAO.md` |

| ID | Risco | Severidade | Mitigação |
|---|---|---|---|
| R-19 | O diretório não era repositório git: nenhuma alteração era reversível | alta | **MITIGADO** em 09/11/2026: `git init`, `core.autocrlf=false` e `.gitattributes` com `* -text`, de modo que um clone preserva os bytes e os hashes de `32` continuam conferíveis. A rastreabilidade até o commit auditado `2b01de05…` **permanece perdida** e não é recuperável daqui |
| R-22 | O repositório `github.com/bruno-bronks/garage` é **público**: o push publica o acervo e os documentos para qualquer pessoa | alta | Os 14 GLBs foram **excluídos** do primeiro push (ver seção 9). A publicação de D-10 é tratada abaixo |
| R-23 | **Revisado em 11/11/2026 — ver nota abaixo da tabela.** `37` descreve D-10 em detalhe — identidade forjável por cabeçalho — e está num repositório público antes de a exposição ser ensaiada ou corrigida | média | Decisão do responsável. Registrado para que a escolha seja consciente: se o ensaio do passo 3 da seção 10 mostrar que a hospedagem **não** sobrescreve o cabeçalho, o documento publicado descreve uma falha explorável de um sistema em operação. Severidade revista de alta para média depois da delimitação de D-10: o que está publicado não é caminho para extrair segredo, e sim para gastar cota e apagar integração alheia |
| R-20 | Colisão de `README.md` entre pacote documental e código (A-05); qualquer reextração a repete | média | Decidir o destino do pacote documental (subpasta `docs/engenharia/`, por exemplo) antes da próxima entrega |
| R-21 | `node --test tests/` sem glob reporta falha com exit code 0 | média | Fixar `node --test tests/*.test.mjs` em `12_CI_CD.md` e exigir conferência da contagem, não só do exit code |

---


> **Nota de 11/11/2026 — R-23 revisado para baixo, com medição.**
>
> O risco foi escrito sobre a premissa de que `bruno-bronks/garage` era um
> repositório **público**. Medido pela API do GitHub nesta data: o repositório
> responde `404` sem autenticação e **não** aparece entre os 15 repositórios
> públicos do dono. É privado.
>
> O agravante — "uma falha explorável descrita em documento aberto ao mundo" —
> **não se sustenta**. O que permanece: D-10 existe no código, e o documento
> continua descrevendo-a para quem tiver acesso ao repositório.
>
> Severidade revista de **média** para **baixa**, pela exposição, não pela
> falha. Reduzir severidade sem evidência seria tão errado quanto infla-la; a
> evidência está acima e é reproduzível.
>
> **Volta a subir se o repositório for tornado público** antes de D-10 ser
> corrigida. A `adr/ADR-015` elimina D-10 na origem ao sair da hospedagem que
> injeta o cabeçalho — depois disso, R-23 pode ser encerrado.
>
> Consequência que não é documental: repositório privado tem **cota mensal de
> minutos** no GitHub Actions, enquanto público é ilimitado. O job `postgres`
> acrescentado em 11/11/2026 sobe um contêiner e roda a suíte inteira. Com
> orçamento zero (Q5), isso é decisão a tomar, não detalhe.

## 9. Estado final: implementado, verificado, proposto, bloqueado

**Implementado:** nenhum endpoint, componente, migration, manifest ou dependência de produção. Nenhum arquivo de código ou documento existente foi alterado. Acréscimos ao projeto, todos de análise, teste ou versionamento:

| Arquivo | Natureza |
|---|---|
| `37_MAPA_DO_CODIGO_E_CARACTERIZACAO.md` | este documento |
| `adr/ADR-010_AUTORIDADE_DE_PERSISTENCIA_NA_TRANSICAO.md` | ADR proposto, responde Q7 |
| `tests/caracterizacao-numeracao.test.mjs` | 8 testes de caracterização (C-01 a C-08) |
| `tests/caracterizacao-persistencia.test.mjs` | 9 testes de caracterização (C-09 a C-15) |
| `.gitattributes`, `.gitignore` (acréscimo) | versionamento; preservação de bytes |

Como `36`, nenhum deles consta de `MANIFESTO_DOCUMENTAL.md`, que continua válido para os 66 arquivos que lista.

### Publicação em `github.com/bruno-bronks/garage`

O repositório é **público** e estava vazio. O primeiro commit leva 806 arquivos, 25,3 MB.

**Os 14 GLBs foram deixados de fora.** `34_ASSETS_E_LICENCAS.md` registra o status de licença de cada asset como PENDENTE de auditoria documental e manda validar autor, licença exata, atribuição e permissão de derivados "antes de redistribuir"; o `AGENTS.md` exige evidência de licença para modelos 3D. Publicar 165 MB de modelos de veículos de marca num repositório público é redistribuição, e é irreversível: um clone público não se retira do mundo depois. Excluir é reversível na direção certa.

Consequência prática a não esconder: **um clone limpo não roda a aplicação com os veículos**. O `.gitignore` traz o comentário e o comando para incluí-los quando a auditoria de `34` fechar, ou se o repositório passar a privado.

Os bytes dos 190 arquivos conferidos em `32` são preservados no clone por `core.autocrlf=false` e `.gitattributes` com `* -text`. `README.md` continua com a divergência A-05: o repositório publica o README do pacote documental, não o do código, que não existe mais neste diretório.

**Verificado com evidência:**

- B-01 resolvido: código e 14 GLBs presentes.
- 14/14 hashes de GLB conferem com `34`.
- 190/191 hashes de fonte conferem com `32`; a única divergência é `README.md` (A-05), com causa identificada.
- Baseline: 149/149 testes passam, Node v24.14.1, 0 falhas.
- 17/17 testes de caracterização passam, cobrindo numeração da OS, formato do `localStorage`, chaves do IndexedDB e omissões da exportação.
- Ausência de rota de OS e de schema de domínio no servidor — confirmada por leitura integral de `worker/index.ts` e `db/schema.ts`.
- Identidade por cabeçalho de requisição em `app/chatgpt-auth.ts` e `lib/olp-vault.mjs` — confirmada por leitura integral.

**Proposto para revisão humana:** D-10 a D-15; A-05; L-08; R-19 a R-21; Q7; e a promoção dos 17 testes de caracterização para `tests/`.

**Bloqueado:**

- Passo 1 da seção 4 (comparação com o commit auditado) — por R-19, sem solução a partir deste diretório.
- Mapa completo do código e divergências restantes — pelos arquivos não lidos listados em `files_read`.
- Aceite de E00 — parcialmente desbloqueado: os 149 testes estão reproduzidos; o levantamento de divergências está incompleto.
- G01, G03, G04, G07 da fatia F-01 — por Q1, Q2, Q3, Q4 e agora Q7.

**Gates:** todos permanecem `pending`. Nada neste documento constitui evidência de gate, aprovação de ADR, prova formal ou autorização de implementação, migração, publicação ou operação. Nenhum CI verde substituiria ensaio do veículo ou validação profissional.

---

## 10. Próximos passos

1. **Operador:** `git init` e commit do estado atual, antes de qualquer edição (R-19). Decidir o destino do pacote documental (R-20).
2. **Produto, oficina, segurança, arquitetura:** responder Q1, Q2, Q3, Q4 e Q7. Q1 e Q2 agora têm comportamento real documentado a confrontar — D-10 e D-12.
3. **Segurança:** ensaiar se a hospedagem atual sobrescreve `oai-authenticated-user-id` enviado pelo cliente. É o único ponto que decide se D-10 é exposição teórica ou ativa.
4. **Agente:** ler `10`, `12` a `19` e os módulos não lidos; completar o mapa e o levantamento de divergências para fechar E00.
5. **Donos de API:** corrigir D-02 e D-04 e formalizar os cinco recursos de D-03 antes de qualquer TDD, conforme `36`.
