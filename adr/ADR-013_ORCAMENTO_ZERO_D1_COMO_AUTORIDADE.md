# ADR-013 — Orçamento zero: D1 passa a ser a autoridade; isolamento de tenant sem RLS

> **SUBSTITUIDA EM 10/11/2026 por `adr/ADR-014`**, no que toca ao motor de banco.
> O gatilho de reabertura escrito abaixo foi atendido em substancia: existe
> infraestrutura paga disponivel (VPS). PostgreSQL auto-hospedado volta a ser a
> autoridade e o RLS volta junto. O que esta ADR registrou como perda de
> seguranca deixa de valer; o que ela registrou como controle compensatorio
> **continua obrigatorio**. Identidade (ADR-011) e visita/OS (ADR-012) nao mudam.

Status: **PROPOSTO, SUBSTITUIDA.** Responde Q5 ("no momento orçamento 0"). **Substitui `adr/ADR-010`**, **emenda `adr/ADR-011`** e **contradiz `adr/ADR-002`**, que precisa de revisão formal. Confirma `adr/ADR-012`, não vetada.

Data: 09/11/2026. Relaciona-se a Q5, D-11, L-08, FR-001, INV-02, `20_DADOS_E_SINCRONIZACAO.md`.

## Contexto

ADR-010 decidiu PostgreSQL como autoridade e registrou, na alternativa C, a condição exata deste momento: *"se a resposta de Q5 tornar PostgreSQL inviável, esta ADR deve ser reaberta, não contornada"*. A resposta chegou: **orçamento zero, no momento**.

O argumento central da ADR-010 era que começar em PostgreSQL **não custava nada**, porque o domínio tem zero linhas e não havia nada a migrar. Com orçamento zero, PostgreSQL deixa de ser gratuito e o argumento se inverte: agora é a opção que cobra, e a que já está paga é a que está em uso.

## Decisão

**1. Cloudflare D1 passa a ser a autoridade de todo dado de negócio.** É o banco que o projeto já usa para `integration_secrets`, na mesma plataforma onde a aplicação roda.

**2. ADR-002 (PostgreSQL como autoridade) fica contraditada e precisa de revisão formal.** Não a revogo por conta própria: ADR-002 é documento do pacote auditado. Registro a contradição e a obrigação OB-19.

**3. ADR-011 permanece válida no mecanismo; muda só o armazenamento.** Auth.js v5, OIDC externo, sem senha própria, **sessão com estado** e revogação por `DELETE` imediato — tudo isso se mantém. As sessões passam a viver em D1, com o adaptador D1 do Auth.js.

**4. Login apenas por provedor OIDC gratuito, sem link por e-mail.** Enviar e-mail exige remetente, e remetente é custo ou mais uma faixa gratuita a administrar. Consequência a aceitar: **toda pessoa da oficina precisa de uma conta no provedor escolhido.** Se isso não servir na prática, vira custo e Q5 precisa ser reaberta.

**5. ADR-012 segue valendo integralmente.** Visita, até duas OS por visita, numeração `OFI`/`PIN`. A escolha de banco não a afeta.

## Como as garantias são mantidas sem PostgreSQL

Esta é a parte que a alternativa C da ADR-010 exigia demonstrar. Sem isso, a decisão seria troca de banco por preço, que não basta.

### INV-02 — unicidade do número da OS

**Mantida integralmente.** SQLite tem `UNIQUE` composto. A garantia é `UNIQUE (conta_id, numero)`, exatamente como seria em PostgreSQL. O número já carrega tipo e ano (D2.1 a D2.6 de `38`), então a unicidade por `(conta, tipo, ano)` sai de graça da unicidade do número.

A alocação da sequência precisa de atenção: **D1 não tem transação interativa**. O padrão é `batch()`, que é atômico. A alocação vira um batch com `UPDATE contador ... RETURNING` seguido do `INSERT` da OS, e a constraint `UNIQUE` é a rede de segurança — em colisão, o batch falha inteiro e a operação é repetida. **A constraint é a garantia; o contador é só a otimização.**

### FR-001 — isolamento entre contas. Aqui há perda real, e eu não vou disfarçar

`20_DADOS_E_SINCRONIZACAO.md` trata RLS como defesa adicional. **D1 não tem RLS e não tem equivalente.** O isolamento passa a depender inteiramente da aplicação. Esta é uma perda de segurança concreta, trocada conscientemente por custo zero.

Controles compensatórios, obrigatórios e testáveis:

| Controle | O que exige |
|---|---|
| Ponto único de acesso | **Nenhuma consulta SQL fora de um módulo de repositório.** Nenhum `env.DB.prepare` espalhado por rota, como hoje acontece em `lib/olp-vault.mjs` |
| `conta_id` obrigatório | Toda tabela de negócio tem `conta_id NOT NULL`, e toda função do repositório **recebe o tenant como parâmetro obrigatório**, resolvido do servidor, nunca do cliente |
| Chave e índice compostos | Todo índice de busca começa por `conta_id` |
| Teste adversarial | F01-T01 e F01-T02 de `36` deixam de ser desejáveis e passam a ser **a única prova de isolamento que existe** |

Sem RLS, esses testes são a camada de segurança, não a verificação dela. Isto precisa estar escrito no gate: **G07 não passa sem eles.**

### Transações

D1 não tem transação interativa; tem `batch()` atômico. Comandos que hoje seriam uma transação multi-passo precisam caber num batch ou ser redesenhados como máquina de estado idempotente — o que a `Idempotency-Key` do contrato `07` já exige de qualquer forma. **Restrição real de desenho, registrada para não ser descoberta no meio da implementação.**

### Backup

A ser confirmado na documentação da plataforma antes do G15, não afirmado aqui: qual a janela de recuperação do D1 na faixa gratuita e se ela cobre restauração a ponto no tempo. **Enquanto não confirmado, trate como ausente** e preveja exportação periódica própria.

## Por que D1 e não um PostgreSQL de faixa gratuita

| Opção | Por que não |
|---|---|
| Supabase faixa gratuita | **Pausa o projeto após dias sem uso** e exige religar à mão. Uma semana de recesso e o sistema da oficina está fora do ar |
| Neon faixa gratuita | PostgreSQL de verdade, com RLS — tecnicamente o melhor dos gratuitos. Descartado por somar **uma segunda plataforma, uma segunda conta e um segundo modo de falha** a um projeto sem orçamento, e por exigir camada de conexão para funcionar bem com Workers. Com teto de armazenamento e sem suporte, o custo reaparece como risco operacional |
| **D1** | **Escolhido.** Já está no projeto, na mesma plataforma da aplicação. Sem conta nova, sem camada de conexão, sem modo de falha novo |

### O argumento decisivo: não é porta de mão única

Na escala de uma oficina — algumas centenas de OS por ano, alguns MB de texto — **migrar SQLite para PostgreSQL depois custa quase nada**. O esquema é o mesmo via Drizzle, o volume cabe num `INSERT` em lote, e a janela de indisponibilidade é de minutos.

Escolher D1 agora **não fecha a porta do PostgreSQL**; adia a decisão para quando houver orçamento, e aí ela se toma com dados reais em mãos em vez de projeção. O inverso seria pior: assumir custo hoje, não conseguir pagar, e descobrir no meio.

## Consequências

**O que piora, dito sem rodeio:** o isolamento entre oficinas perde a defesa em profundidade. Um erro de programação numa consulta vaza dados entre contas, e não há segunda camada para conter. Em PostgreSQL com RLS, o mesmo erro seria barrado pelo banco.

**O que não muda:** ADR-011 inteira no mecanismo de identidade; ADR-012 inteira; as decisões D2.1 a D2.6 da numeração; quatro olhos na entrega; cancelamento só antes da execução.

**O que fica pendente de revisão documental:** ADR-002 e `20_DADOS_E_SINCRONIZACAO.md` descrevem PostgreSQL e RLS como dados. Enquanto não revisados, qualquer leitor que siga só esses dois documentos planeja sobre premissa falsa.

| ID | Obrigação | Onde fecha |
|---|---|---|
| OB-19 | ADR-002 revisada, registrando D1 como autoridade e esta ADR como origem da mudança | G04 |
| OB-20 | `20_DADOS_E_SINCRONIZACAO.md` revisado: sem RLS, com os controles compensatórios desta seção | G04 |
| OB-21 | Módulo de repositório como ponto único de SQL; teste que falhe se houver `prepare` fora dele | G07 |
| OB-22 | F01-T01 e F01-T02 promovidos a bloqueantes de G07 | G07 |
| OB-23 | Janela de backup do D1 confirmada na documentação; se insuficiente, rotina de exportação própria | G15 |
| OB-24 | Teste de alocação de número sob concorrência, provando que a constraint `UNIQUE` segura a colisão quando o contador falha | G07 |

## Gatilho de reabertura

Esta ADR deve ser reaberta quando **qualquer um** acontecer: houver orçamento para banco gerenciado; a oficina passar a ter mais de uma conta com dados de clientes distintos em produção; os limites da faixa gratuita do D1 forem atingidos; ou um incidente de vazamento entre contas mostrar que o controle só por aplicação não bastou.

## O que esta ADR não decide

Hospedagem da aplicação além do que já existe. Qual provedor OIDC específico — é escolha de quem opera, e todos os candidatos gratuitos servem. Onde ficam as fotos e os GLBs: continuam fora do banco, e o armazenamento de objetos com orçamento zero é decisão própria, ainda não tomada.
