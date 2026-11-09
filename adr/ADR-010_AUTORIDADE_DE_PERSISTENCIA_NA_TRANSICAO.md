# ADR-010 — PostgreSQL é a autoridade desde a F-01; D1 fica congelado e só com `integration_secrets`

Status: **PROPOSTO.** Decisão técnica reversível, tomada pelo agente dentro do que ADR-002 já decidiu, conforme o `AGENTS.md` ("escolhas internas reversíveis seguem os ADRs e não exigem perguntas repetidas"). Não é aprovação de gate. A parte de identidade **não** está decidida aqui: continua bloqueada por Q1.

Data: 09/11/2026. Responde Q7 de `37_MAPA_DO_CODIGO_E_CARACTERIZACAO.md`. Relaciona-se a ADR-002, D-11 e L-08.

## Contexto

ADR-002 decidiu PostgreSQL como autoridade. O código implementa outra coisa: `db/schema.ts` importa `drizzle-orm/sqlite-core`, `drizzle.config.ts` declara `dialect: "sqlite"` e `lib/olp-vault.mjs` usa a API D1 (`env.DB.prepare(…).bind(…).first()`). Nenhum documento registrava esse ponto de partida (D-11), logo nenhum plano de migração o cobria (L-08). `24_MIGRACAO.md` trata da saída do `localStorage`, não desta.

Dois fatos que estreitam a decisão:

1. **O domínio de negócio tem zero linhas em D1.** A única tabela é `integration_secrets`, com `(owner_id, provider)` como chave primária e três colunas de dado. Não existe tabela de OS, cliente, veículo, tenant, membership, auditoria ou ledger. Não há dado de negócio a migrar — há dado de negócio a **criar**.
2. **`owner_id` é exatamente o valor que Q1 vai substituir.** Ele vem do cabeçalho `oai-authenticated-user-id` e é, além de chave primária, o AAD do AES-GCM (D-10).

## Decisão

**1. PostgreSQL é a autoridade de todo dado de negócio desde a primeira linha da fatia F-01.** Nenhuma tabela de domínio é criada em D1/SQLite, nem em caráter transitório.

**2. D1 fica congelado, exclusivamente com `integration_secrets`.** Nenhuma tabela nova, nenhuma coluna nova, nenhuma leitura cruzada com o Core.

**3. A migração de `integration_secrets` acontece junto com a identidade, não antes.** É um passo da resolução de Q1, não da F-01.

**4. Os dois armazenamentos permanecem disjuntos durante a coexistência.** Nenhum join, nenhuma transação, nenhuma chave estrangeira entre eles. O Core nunca lê D1; o cofre nunca lê PostgreSQL.

## Fundamento

Um período com o domínio em D1 seria **criar** tabelas novas num armazenamento que não sustenta as garantias que a própria fatia exige, para migrá-las em seguida. Custo de migração sem benefício de compatibilidade: não há nada a preservar.

`20_DADOS_E_SINCRONIZACAO.md` pede, nome por nome: constraints de tenant, unique de número de OS, chaves compostas, integridade referencial e funções/transações para comandos. Esse é o conteúdo de INV-02 e da fatia F-01 inteira — e D-12 mostra que hoje a unicidade do número não é verificada em ponto algum. Começar em PostgreSQL é a diferença entre a invariante ser imposta pelo armazenamento e ser imposta por um campo de JSON.

Sobre RLS: `20` a trata como defesa adicional e admite "política equivalente". D1/SQLite não tem RLS e não tem equivalente. Com o domínio em D1, o isolamento de tenant ficaria inteiramente na aplicação, sem a segunda camada que `20` pressupõe — justamente no requisito, FR-001, que a fatia existe para implementar.

Sobre migrar `integration_secrets` agora: a chave primária é derivada de um cabeçalho não autenticado (D-10). Migrá-la antes de Q1 transportaria a chave quebrada para o armazenamento novo e obrigaria a uma segunda migração quando a identidade mudasse. Congelar é mais barato e não aumenta exposição: a exposição é a mesma em qualquer armazenamento, porque está no `olpIdentity`, não no banco.

## Consequências

**Aceitas:**

- Dois armazenamentos operados em paralelo durante a coexistência, com dois backups, dois runbooks e duas trilhas de acesso. Aceitável porque são disjuntos: nenhuma consistência cruzada a garantir.
- `drizzle.config.ts` passa a precisar de dois dialetos, ou o Core usa toolchain próprio. Decisão de implementação, não de arquitetura.
- O cofre continua exposto a D-10 até Q1. Isto **não** é consequência desta decisão — seria idêntico migrando hoje — mas é registrado para não parecer resolvido.

**Obrigações que esta decisão cria:**

| ID | Obrigação | Onde fecha |
|---|---|---|
| OB-01 | `24_MIGRACAO.md` ganha a etapa de migração de `integration_secrets`, condicionada a Q1 | G09 |
| OB-02 | ADR-002 é revisado para registrar D1/SQLite como ponto de partida real e apontar para esta ADR | G04 |
| OB-03 | Teste que prove que nenhuma tabela de domínio foi criada em D1 e que o Core não lê `env.DB` | G07 |
| OB-04 | `29_RUNBOOKS.md` cobre backup e restauração dos dois armazenamentos enquanto coexistirem | G15 |

## Alternativas descartadas

**A. Domínio em D1 durante a F-01, migrando depois.** Descartada: cria o que depois terá de migrar, e entrega a fatia de isolamento de tenant sem RLS nem as constraints que `20` exige. Não há dado legado em D1 que justifique a compatibilidade.

**B. Migrar `integration_secrets` para PostgreSQL já na F-01.** Descartada: transporta uma chave primária derivada de cabeçalho não autenticado e exige segunda migração quando Q1 for respondida. Não reduz exposição a D-10.

**C. Reverter ADR-002 e adotar D1 como autoridade definitiva.** Descartada, mas é a alternativa honesta se a plataforma-alvo for Cloudflare e o custo de operar PostgreSQL for proibitivo. Exigiria reabrir ADR-002, demonstrar como INV-02 e o isolamento de tenant são impostos sem RLS, e revisar `20` inteiro. Nada no pacote sustenta isso hoje, e Q5 (cloud, região, orçamento) segue aberta — se a resposta de Q5 tornar PostgreSQL inviável, **esta ADR deve ser reaberta, não contornada**.

## O que esta ADR NÃO decide

- Qual mecanismo de identidade substitui o cabeçalho da hospedagem (Q1). Bloqueante, humano.
- Política do número da OS (Q2) — escopo, formato, sequência, lacunas, colisão com legado.
- Granularidade do tenant e papéis (Q3).
- Cloud, região e orçamento (Q5). Esta ADR assume PostgreSQL disponível; Q5 pode invalidá-la.
- Se a hospedagem atual sobrescreve `oai-authenticated-user-id` recebido do cliente. Não ensaiado; decide se D-10 é exposição teórica ou ativa.
