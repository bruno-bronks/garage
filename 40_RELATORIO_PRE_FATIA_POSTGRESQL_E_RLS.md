# 40 — Relatório pré-fatia: PostgreSQL na VPS e retorno do RLS

Exigido por `AGENTS.md`, seção "Antes de implementar qualquer fatia". Nada aqui declara gate aprovado. Nada aqui autoriza deploy.

- **`baseline_commit`**: `e51122e02409a10808937ded0cc06fbc16314ae3`
- **`spec_revision`**: `adr/ADR-014` (PROPOSTO, 10/11/2026)
- **`next_gate`**: P1 — Decisão. Este documento é o insumo; o portão não está fechado.
- **Data**: 10/11/2026

---

## 1. Arquivos examinados

Lidos integralmente para este relatório:

| Arquivo | Para quê |
|---|---|
| `lib/core/repositorio.mjs` | Superfície de banco consumida; SQL específico de dialeto |
| `drizzle/0001_core_f01.sql` a `0004_recepcao.sql` | Construções que mudam de dialeto |
| `drizzle/seed_local_dev.sql` | Idem |
| `tests/apoio/d1-sqlite.mjs` | Forma do adaptador existente e o que ele declara não provar |
| `tests/isolamento-conta.test.mjs` | Guarda OB-21 e o que os adversariais cobrem hoje |
| `adr/ADR-010`, `ADR-013`, `ADR-014`, `ADR-002` | Cadeia de decisão sobre autoridade de persistência |
| `worker/index.ts`, `lib/core/*.mjs` | Acoplamento à plataforma |

---

## 2. Fatos comprovados

Medidos neste commit, não estimados.

### 2.1 A superfície de banco é pequena e está num arquivo só

O repositório consome **seis métodos** do binding:

| Método | Ocorrências |
|---|---|
| `.prepare(` | 32 |
| `.bind(` | 32 |
| `.first(` | 12 |
| `.run(` | 14 |
| `.all(` | 4 |
| `.batch(` | 1 |

**Comprovado por varredura:** há `prepare(` em apenas dois arquivos do projeto fora de `public/vendor` — `lib/core/repositorio.mjs` e `lib/olp-vault.mjs` (legado, já na lista de exceções do teste OB-21). O ponto único de SQL está de fato valendo.

### 2.2 O núcleo quase não é do Cloudflare

APIs de plataforma usadas em `lib/core/`: `crypto.randomUUID` (7), `crypto.subtle` (2), `crypto.getRandomValues` (2). **Todas globais no Node 20+.** Nenhum uso de KV, R2, Durable Objects, `caches` ou `waitUntil`. `ExecutionContext` aparece só em `worker/index.ts`, que é a borda, não o núcleo. O núcleo não importa nenhuma biblioteca externa.

### 2.3 Três pontos de porte, dentro do repositório

Não são do seed; estão no código que roda.

| Local | Construção | O que PostgreSQL exige |
|---|---|---|
| `repositorio.mjs:170` | `INSERT OR IGNORE INTO contador_os` | `ON CONFLICT DO NOTHING` |
| `repositorio.mjs:686` | `INSERT OR IGNORE INTO idempotencia` | `ON CONFLICT DO NOTHING` |
| `repositorio.mjs:385, 790-791` | `(? IS NULL OR coluna = ?)` | **Cast explícito.** Parâmetro sem tipo em `IS NULL` faz o PostgreSQL responder *"could not determine data type of parameter"* |

O terceiro é o mais traiçoeiro: não é erro de sintaxe, é erro em tempo de execução que só aparece quando aquele filtro específico é exercitado.

### 2.4 Outras diferenças de dialeto, no schema

- **Placeholders**: 59 ocorrências de `?`. `node-postgres` usa `$1..$n`. Tradução é posicional e mecânica — o adaptador pode fazê-la, já que `bind()` recebe os argumentos em ordem.
- **`PRAGMA foreign_keys = ON`** (`0001:14`): não existe em PostgreSQL; FKs são sempre impostas. Linha sai.
- **`TEXT PRIMARY KEY`**: válido em PostgreSQL. Nenhuma mudança.
- **Índices parciais** (3: `ux_membership_ativo`, `ux_visita_ativa_placa`, `ix_sessao_usuario`): **PostgreSQL suporta nativamente.** Nenhuma perda — e é deles que depende FR-003.
- **`entrega_sem_segregacao INTEGER NOT NULL DEFAULT 0`** usado como booleano: funciona como `smallint`, mas o natural é `boolean`. Mudar exige ajustar a leitura no repositório.
- **`meta.changes`** (2 ocorrências, em `revogarSessao` e `revogarSessoesDoUsuario`): `node-postgres` devolve `rowCount`. O adaptador precisa mapear, ou a revogação passa a relatar sempre zero — **sem quebrar nada visivelmente**, que é o pior tipo de defeito.

### 2.5 Dependência nova

`pg` **não está instalado** (verificado por `require.resolve`). É dependência nova, gratuita, mas é a primeira do núcleo — que hoje não importa nada externo. Consequência: o núcleo deixa de rodar só com a biblioteca padrão, e a suíte passa a exigir `node_modules`.

### 2.6 O duplo de teste não é adaptador de produção

`tests/apoio/d1-sqlite.mjs` declara, no próprio cabeçalho, o que **não** prova: semântica real de `batch()` sob concorrência e falha parcial, comportamento de driver, limites, timeouts, erros de rede. Isso continua valendo, e passa a valer para o PostgreSQL também.

---

## 3. Divergências

| ID | Divergência | Estado |
|---|---|---|
| **D-16** | `adr/ADR-002` e `20_DADOS_E_SINCRONIZACAO.md` foram revisados em 09/11 para dizer "D1, sem RLS". A ADR-014 os contradiz de novo. **Quem ler só esses dois documentos planeja sobre premissa falsa, de novo.** | Aberta — OB-29 fecha, mas só depois de OB-27 e OB-28 |
| **D-17** | `AGENTS.md` afirma que os testes adversariais **são** a segurança. Com RLS ativo, voltam a ser verificação. Revisar antes de provar o RLS seria declarar aprovado por ter gerado documento. | Aberta por decisão — OB-29 |
| **D-18** | `drizzle.config.ts` declara `dialect: "sqlite"`. É a mesma classe de divergência que a ADR-010 registrou como D-11 em 09/11. | Aberta |
| **D-19** | `OB-23` (janela de backup do D1) nunca foi confirmada e agora deixa de fazer sentido — mas é substituída por OB-26, que é mais exigente. | Substituída |

---

## 4. Requisitos afetados

| Requisito | Efeito |
|---|---|
| **FR-001** (identidade e oficina) | **Melhora.** Isolamento passa a ter duas camadas |
| **NFR-001** (isolamento, teste adversarial por endpoint) | **Muda de natureza.** Deixa de ser a única barreira |
| **INV-02** (número único por tenant) | **Mantida.** `UNIQUE (conta_id, numero)` é idêntico |
| **FR-003** (uma visita ativa por placa) | **Mantida.** Índice parcial é suportado nativamente |
| **NFR-002** (idempotência) | **Mantida.** Continua obrigatória: protege contra repetição do cliente, não contra falha do banco |
| **FR-020 / quatro olhos** | Sem efeito |
| **NFR-011** (auditoria) | Sem efeito no conteúdo; muda onde a tabela mora |

---

## 5. Invariantes que a fatia não pode quebrar

1. Nenhuma leitura ou escrita de negócio sem tenant e escopo autorizados **no servidor**.
2. `conta_id` do cliente é alegação, nunca prova.
3. Ponto único de SQL (OB-21) — **vale mais, não menos**: é onde a sessão do banco recebe o tenant corrente.
4. O número da OS é imutável e único por conta; a constraint é a garantia, o contador é otimização.
5. Resposta idêntica para "não existe" e "é de outra conta".

---

## 6. Contratos

**Nenhuma mudança no contrato `07`.** A troca de motor não altera rota, schema, código de erro nem semântica de `If-Match`/`Idempotency-Key`. É substituição interna atrás do repositório — que é precisamente o que o ponto único de SQL torna possível.

Uma exceção a vigiar: a tradução de violação de constraint em código de domínio (`CONFLITOS` em `repositorio.mjs`) casa contra **mensagens do SQLite**. PostgreSQL emite outro texto e usa `error.constraint`. **Se não for portada, todo 409 de domínio vira `CONFLICT` genérico** — e o teste R-10, que guarda o vazamento de schema, continuaria passando, porque ele verifica o que *não* aparece, não o código correto.

---

## 7. Alternativas e ADR

Registradas em `adr/ADR-014`: continuar no D1; SQLite em arquivo na VPS; **PostgreSQL gerenciado em faixa gratuita** — que a ADR registra como *mais forte que a escolhida*, por entregar o mesmo RLS sem transferir operação para uma pessoa só. A escolha pela VPS foi do responsável, informada dessa objeção.

---

## 8. Cenários de teste

Antes da implementação (P2). Os dois primeiros são a razão de ser da fatia.

| ID | Cenário | Por que é a prova |
|---|---|---|
| **PG-01** (OB-28) | Com o filtro `conta_id` da **aplicação deliberadamente removido**, consulta no tenant A não devolve linha do tenant B | Única prova de que o RLS faz efeito em vez de só existir |
| **PG-02** (OB-27) | A conexão da aplicação **não** é dono da tabela nem superusuário, e `FORCE ROW LEVEL SECURITY` está ativo | Sem isto o RLS pode estar desligado e os testes passarem |
| **PG-03** | Esquecer de definir o tenant da sessão resulta em **zero linhas**, nunca em todas | O modo de falha tem de ser fechado, não aberto |
| **PG-04** | Os 289 testes atuais passam contra o adaptador PostgreSQL, sem alteração de asserção | Equivalência comportamental (OB-25) |
| **PG-05** | `INSERT OR IGNORE` portado: reaplicar o contador não duplica nem falha | §2.3 |
| **PG-06** | Filtros opcionais (`listarOS`, `listarVeiculos`) com valor nulo e não nulo | §2.3, o erro de tipo que só aparece em execução |
| **PG-07** | `revogarSessao` relata a contagem correta | §2.4, defeito que não quebra nada visivelmente |
| **PG-08** | Violação de cada constraint devolve o **código de domínio** certo, não `CONFLICT` genérico | §6 |
| **PG-09** | Alocação concorrente de número: a constraint segura quando o contador mente | OB-24, agora com transação real |
| **PG-10** | Restauração de backup num banco vazio reproduz o estado | OB-26 — backup nunca restaurado não é backup |

---

## 9. Riscos

| ID | Risco | Gravidade | Mitigação |
|---|---|---|---|
| **R-24** | RLS presente no esquema mas **inativo** para a conexão da aplicação (dono/superusuário) | **Alta** | PG-02, PG-03 |
| **R-25** | Banco exposto à internet | **Alta** | OB-31: escuta em `localhost`/rede privada |
| **R-26** | Backup configurado e nunca restaurado | **Alta** | PG-10 exige ensaio |
| **R-27** | Tradução de constraint não portada: 409 vira genérico | Média | PG-08 |
| **R-28** | `rowCount` não mapeado: revogação relata zero em silêncio | Média | PG-07 |
| **R-29** | Dois bancos vivos ao mesmo tempo durante a transição | **Alta** | §11: nunca os dois autoritativos — mesma regra de A-01/ADR-008 |
| **R-30** | VPS é ponto único de falha, sem SLA | Média | **Aceito e declarado.** Mitigação é OB-26 e OB-32, não redundância |
| **R-31** | Operação (patch, disco, monitoramento) recai sobre uma pessoa | Média | **Aceito.** Gatilho de reabertura da ADR-014 |

---

## 10. Custo operacional previsto

**Em dinheiro:** zero marginal — a VPS já é paga.

**Em operação, que é o custo real:**

| Tarefa | Frequência | Quem |
|---|---|---|
| Correção de segurança do PostgreSQL e do SO | Mensal, ou urgente em CVE | Responsável |
| Verificar que o backup rodou | Diária (automatizável) | Responsável |
| **Ensaiar restauração** | Trimestral, no mínimo | Responsável |
| Renovação de TLS | Automatizável; verificar | Responsável |
| Espaço em disco e processo vivo | Contínuo, com alerta | Responsável |

**Desconhecidos, marcados como desconhecidos:**
- Especificação da VPS (CPU, RAM, disco) — **não informada, não verificada**.
- Se há domínio apontando para ela — **desconhecido**. Sem domínio e TLS, o cookie `__Host-` não funciona (OB-30).
- Latência entre onde a aplicação roda e a VPS — **desconhecida**, e relevante se o Worker continuar no Cloudflare.
- Onde a aplicação vai rodar — **a ADR-014 explicitamente não decide isso.**

---

## 11. Plano de migração e rollback

### Migração

**Premissa verificada:** o domínio tem **zero linhas de dado de negócio real**. O único conteúdo do D1 local é fixture sintética. **Não há dado de cliente a migrar** — é o mesmo argumento que a ADR-010 usou, e continua verdadeiro. Isto torna a migração barata e é a razão de fazê-la agora.

Ordem, cada passo verificável antes do seguinte:

1. Adaptador PostgreSQL com os seis métodos (OB-25). **Sem tocar no repositório.**
2. Migrations traduzidas, com `ENABLE` **e** `FORCE ROW LEVEL SECURITY` e políticas por tenant.
3. PG-01 a PG-03 — **a fatia para aqui se não passarem.**
4. PG-04: os 289 contra o adaptador novo.
5. Portes pontuais: `INSERT OR IGNORE`, filtros opcionais, `rowCount`, tradução de constraint (PG-05 a PG-08).
6. Só então operação: TLS, banco fechado, backup com restauração ensaiada, monitoramento.

**Regra inegociável, herdada de A-01 e ADR-008:** em nenhum momento D1 e PostgreSQL são ambos autoridade. A troca é por configuração, de uma vez, e o D1 fica somente-leitura a partir do corte.

### Rollback

| Passo | Como reverter | Custo |
|---|---|---|
| 1–5 (até o corte) | Reverter o commit; nada em produção mudou | Minutos |
| Corte da autoridade | Reapontar a configuração para o D1 | Minutos — **enquanto não houver dado real** |
| Depois de dados reais | **Deixa de ser rollback simples.** Exige exportar do PostgreSQL e importar no D1 | **Desconhecido — não ensaiado** |

**O rollback só é barato antes de existir dado real.** Depois disso, a reversão é uma migração no sentido inverso, com as mesmas exigências. Isto é mais uma razão para fazer a troca agora.

---

## 12. O que este relatório NÃO afirma

- Não declara nenhum gate aprovado. P1 não está fechado por este documento existir.
- Não autoriza deploy, nem compra, nem migração de dado real.
- Não afirma que o adaptador PostgreSQL funciona: ele **não existe** neste commit.
- Não afirma nada sobre a VPS: capacidade, domínio, TLS e latência são **desconhecidos**.
- Não substitui ensaio em veículo nem validação profissional.
