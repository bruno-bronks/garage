# ADR-014 — PostgreSQL auto-hospedado na VPS é a autoridade; o RLS volta

Status: **PROPOSTO.** **Substitui `adr/ADR-013`** no que toca ao motor de banco. **Restaura `adr/ADR-002`** e `adr/ADR-010` no essencial — PostgreSQL como autoridade, isolamento imposto pelo banco. **Não altera `adr/ADR-011`** no mecanismo de identidade nem `adr/ADR-012`.

Data: 10/11/2026. Responde à existência de uma VPS contratada (Hostinger), informada pelo responsável. Relaciona-se a Q5, FR-001, INV-02, NFR-001, OB-19 a OB-24.

## Contexto

A `ADR-013` escolheu Cloudflare D1 por um motivo único e declarado: **orçamento zero**. Ela registrou, sem disfarce, o que isso custava:

> *"o isolamento entre oficinas perde a defesa em profundidade. Um erro de programação numa consulta vaza dados entre contas, e não há segunda camada para conter. Em PostgreSQL com RLS, o mesmo erro seria barrado pelo banco."*

E escreveu o gatilho de reabertura: *"quando houver orçamento para banco gerenciado"*, entre outros.

**O gatilho foi atendido em substância, não ao pé da letra, e a diferença é o assunto desta ADR.** Existe infraestrutura paga disponível — uma VPS já contratada, com capacidade ociosa. Mas um PostgreSQL instalado nela **não é um banco gerenciado**. Ninguém faz backup por você, ninguém aplica correção de segurança, ninguém avisa que o disco encheu, ninguém restaura a ponto no tempo.

A premissa que fez o D1 ganhar era: *"PostgreSQL deixa de ser gratuito e a que já está paga é a que está em uso"*. Essa premissa mudou de forma — agora **há duas opções já pagas**, e uma delas tem RLS.

### O que esta decisão realmente troca

Não é "de graça para pago". É **de custo em dinheiro para custo em operação**, e o segundo recai sobre a mesma pessoa que, neste projeto, ocupa todos os papéis — o que o próprio `AGENTS.md` já identificou como limite ao reduzir oito portões a três.

| | Cloudflare D1 | PostgreSQL na VPS |
|---|---|---|
| Isolamento entre contas | **Só aplicação** | **RLS + aplicação** |
| Backup | Da plataforma (OB-23, nunca confirmado) | **Seu** |
| Correção de segurança do motor | Da plataforma | **Sua** |
| Disco cheio, processo morto, VPS fora do ar | Da plataforma | **Seu** |
| Transação interativa | Não tem; só `batch()` | **Tem** |
| Custo marginal em dinheiro | Zero | Zero (VPS já paga) |

## Decisão

**1. PostgreSQL auto-hospedado na VPS passa a ser a autoridade de todo dado de negócio.** Substitui o D1 nessa função.

**2. O isolamento entre contas passa a ser imposto pelo banco, via Row-Level Security.** Toda tabela de negócio recebe `ENABLE ROW LEVEL SECURITY` e política baseada no tenant corrente da sessão. A aplicação continua filtrando por `conta_id` — **as duas camadas, não uma substituindo a outra.**

**3. Os controles compensatórios da ADR-013 permanecem obrigatórios.** Ponto único de SQL (OB-21), `conta_id NOT NULL`, índices compostos começando por `conta_id`, e os testes adversariais F01-T01/T02. **Nada disso é afrouxado por o RLS existir.** O RLS devolve a segunda camada; não dispensa a primeira.

**4. Os testes adversariais mudam de papel, e isso precisa ser dito com precisão.** Hoje o `AGENTS.md` afirma: *"Sem RLS (`adr/ADR-013`), os testes adversariais de isolamento entre contas não são verificação da segurança: são a segurança."* Com o RLS ativo e provado, eles voltam a ser **verificação**. Essa frase do `AGENTS.md` precisa de revisão — mas **só depois** de o RLS estar implantado e testado, nunca antes (OB-29).

**5. Nada muda no mecanismo de identidade.** `ADR-011` permanece íntegra: Auth.js/OIDC, sessão com estado, revogação por efeito imediato. Muda só onde a tabela `sessao` mora.

**6. `ADR-012` permanece íntegra.** Visita, até duas OS por visita, numeração `OFI`/`PIN`.

**7. O D1 não é apagado nesta ADR.** Continua existindo com `integration_secrets`, como a `ADR-010` já previa. Removê-lo é decisão separada, depois de a migração estar provada.

## Alternativa que eu considero mais forte do que a escolhida, e por que não é a decidida

**PostgreSQL gerenciado em faixa gratuita (Neon).** A `ADR-013` o descartou por somar *"uma segunda plataforma, uma segunda conta e um segundo modo de falha"*. **Esse argumento enfraqueceu**: a VPS também é uma segunda plataforma, uma segunda conta e um segundo modo de falha — com a diferença de que o modo de falha dela é operado por você.

Um Postgres gerenciado entregaria **exatamente o mesmo ganho de segurança** (RLS) **sem** transferir backup, patch e monitoramento para uma pessoa só.

Registro isto porque uma ADR serve para a decisão poder ser contestada depois, não para justificar a que foi tomada. **A escolha pela VPS foi do responsável, informada desta objeção, e é legítima:** controle total, sem teto de armazenamento, sem depender de faixa gratuita que muda de regra, e sem terceira conta. O que esta ADR exige em troca é que o custo operacional seja tratado como obrigação com prova, e não como detalhe — é o que as obrigações abaixo fazem.

## Outras alternativas descartadas

**A. Continuar no D1.** Descartada: mantém a perda de segurança que a própria `ADR-013` registrou, agora sem o motivo que a justificava.

**B. SQLite em arquivo na VPS.** Descartada: porte menor, mas não recupera o RLS e ainda assume a operação. Paga o custo sem comprar o benefício.

**C. Migrar depois, quando houver dados reais.** Descartada pelo argumento original da `ADR-010`: **o domínio tem zero linhas de dado de negócio**. Migrar agora é o momento mais barato que vai existir. A `ADR-013` sugeriu decidir *"com dados reais em mãos"*, mas dados reais são exatamente o que torna a migração arriscada.

## Como as garantias ficam

### FR-001 / NFR-001 — isolamento entre contas

**Melhora.** É o ponto da decisão. Um erro de programação numa consulta passa a ser barrado pelo banco, não só pela revisão do código.

**Advertência que não pode faltar:** RLS **não funciona para o papel dono da tabela nem para superusuário**, a menos que `FORCE ROW LEVEL SECURITY` esteja ativo. A aplicação **não pode** conectar como dono nem como superusuário — se conectar, o RLS existe no esquema e não protege nada, e os testes podem passar enquanto a proteção está desligada. Isto é a parte mais fácil de errar desta ADR (OB-27).

### INV-02 — unicidade do número da OS

**Mantida, e com margem maior.** `UNIQUE (conta_id, numero)` é idêntico. A alocação da sequência, que no D1 precisava caber num `batch()` por falta de transação interativa, passa a poder usar transação de verdade. O contador continua sendo otimização e a constraint continua sendo a garantia (OB-24 segue valendo).

### Backup — aqui a situação PIORA, e é a contrapartida honesta

A `ADR-013` deixou OB-23 em aberto: confirmar a janela de backup do D1 na faixa gratuita, e *"enquanto não confirmado, trate como ausente"*. Nunca foi confirmado.

Com PostgreSQL auto-hospedado, **não há sequer a possibilidade de haver backup gerenciado**. Ele passa a existir somente se for construído. Numa oficina, o dado é o registro do que foi feito no carro de um cliente — perdê-lo não é inconveniência técnica (OB-26).

### Transações

**Melhora.** Transação interativa volta a existir. A restrição de desenho registrada pela `ADR-013` deixa de valer — mas a `Idempotency-Key` do contrato `07` **continua obrigatória**, porque ela protege contra repetição do cliente, não contra falha parcial do banco.

## Obrigações

| ID | Obrigação | Onde fecha |
|---|---|---|
| OB-25 | Adaptador de banco com a mesma superfície hoje consumida pelo repositório (`prepare`/`bind`/`first`/`all`/`run`/`batch`), sobre PostgreSQL, com teste provando equivalência de comportamento com o duplo atual | G07 |
| OB-26 | Rotina de backup automatizada **com restauração ensaiada**, não só configurada. Backup nunca restaurado não é backup | G15 |
| OB-27 | Teste que prove que a aplicação **não** conecta como dono da tabela nem superusuário, e que `FORCE ROW LEVEL SECURITY` está ativo. Sem isso o RLS pode estar desligado sem ninguém notar | G07 |
| OB-28 | Teste adversarial que, com o filtro de `conta_id` da aplicação **deliberadamente removido**, ainda assim não devolva linha de outra conta. É a única prova de que o RLS está fazendo efeito | G07 |
| OB-29 | `AGENTS.md`, `20_DADOS_E_SINCRONIZACAO.md` e `adr/ADR-002` revisados — **depois** de OB-27 e OB-28 passarem, nunca antes | G04 |
| OB-30 | TLS com certificado válido e renovação automática. O cookie `__Host-` exige `Secure`; sem HTTPS o login não funciona, e IP nu não serve | G15 |
| OB-31 | PostgreSQL **não exposto à internet**: escuta em `localhost` ou rede privada. Banco com porta aberta é o modo de falha mais comum de VPS | G15 |
| OB-32 | Monitoramento mínimo de disco e de processo, com alerta que chegue a uma pessoa | G15 |

## Gatilho de reabertura

Esta ADR deve ser reaberta quando **qualquer um** acontecer: a operação do banco se mostrar custosa demais para uma pessoa só (backup falhando, patch atrasado, incidente de disco); a VPS deixar de ser paga ou for desativada; houver orçamento para banco **gerenciado**, caso em que a alternativa registrada acima volta à mesa com vantagem; ou um incidente mostrar que o RLS estava inativo sem ninguém ter notado.

## O que esta ADR NÃO decide

- Onde a aplicação roda. Portar o Worker para a VPS é decisão separada; o Core pode continuar no Cloudflare falando com o Postgres, ou mudar junto. **Nada aqui autoriza deploy.**
- Qual distribuição, versão do PostgreSQL, ou se roda em contêiner. Escolha de quem opera.
- Onde ficam fotos e GLBs. Continuam fora do banco; segue indecidido.
- Migração de `integration_secrets`. Continua vinculada à resolução de Q1, como a `ADR-010` decidiu.
- Qualquer aprovação de gate. Nenhum gate é declarado aprovado por esta ADR existir.
