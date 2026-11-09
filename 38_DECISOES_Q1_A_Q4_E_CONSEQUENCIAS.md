# 38 — Respostas a Q1–Q4, decisões derivadas e o que elas abrem

Status: DECISÕES REGISTRADAS E CONSEQUÊNCIAS. Não aprova gate, não autoriza implementação.
Data: 09/11/2026. Registra as respostas do responsável às perguntas bloqueantes de `36` e `37`.

## Handoff

| Campo | Valor |
|---|---|
| `task_id` | G0-DECISOES-2026-11-09 |
| `baseline_commit` | `d7113cf` (primeiro commit do repositório; a rastreabilidade até `2b01de05…` segue perdida — R-19 de `37`) |
| `requirements` | FR-001, FR-002, FR-003, FR-021, FR-026; NFR-011, NFR-012 |
| `decisions` | Q1 → `adr/ADR-011`. Q2, Q3, Q4 → seções 2, 3 e 4 deste documento |
| `open_questions` | Q5 e Q6 de `36`. Q8 decidida por `adr/ADR-012` (proposto, aguardando veto); Q9 e a regra de quatro olhos confirmadas pelo responsável em 09/11/2026 |
| `next_gate` | G01 da F-01, agora destravado quanto a Q1–Q4; depende de revisão humana das consequências abaixo |

Nenhum documento existente do pacote foi alterado. `31_DECISOES_ABERTAS.md` continua listando as decisões 1 e 4 como abertas; elas estão respondidas aqui, e `31` só deve ser editado quando houver uma revisão do pacote que também refaça `MANIFESTO_DOCUMENTAL.md`.

---

## 1. Q1 — Identidade. Respondida: "decisão sua, porém tem que ser gratuita"

Decidida em `adr/ADR-011`: Auth.js v5 auto-hospedado (MIT, sem teto de usuários), credencial por OIDC externo sem senha própria, **sessão com estado em PostgreSQL** para que a revogação seja um `DELETE` com efeito imediato, e papéis resolvidos no servidor a cada requisição.

**Não haverá migração de usuários.** Os únicos "usuários" de hoje são valores de `owner_id` vindos do cabeçalho forjável; importá-los seria importar vínculos de procedência incerta. Cada pessoa se cadastra de novo e recadastra sua chave de API.

**O limite da gratuidade, repetido aqui porque é fácil de ler errado:** a ADR torna gratuito o *mecanismo de identidade*, para sempre, sem custo por usuário. Ela não torna o sistema gratuito. Hospedar a aplicação e hospedar o PostgreSQL de ADR-010 continuam a custar; os planos grátis de banco pausam por inatividade e têm teto de armazenamento, o que serve para ensaio e não para operação. Se Q5 responder que não há orçamento nenhum para banco, **ADR-010 e ADR-011 precisam ser reabertas juntas**.

---

## 2. Q2 — Número da OS. Respondida: `OFI`/`PIN` + ano + 5 dígitos

> "se for Oficina é OFI+ano+número OS com 0000, exemplo: OFI202600001. Se for pintura e lanternagem PIN+ano+OS com 0000, exemplo PIN202600001"

### Formato fixado

`^(OFI|PIN)\d{4}\d{5}$` — prefixo de 3 letras, ano com 4 dígitos, sequência com 5 dígitos preenchidos com zero à esquerda. Sem separador. Comprimento total: 12 caracteres.

### Decisões derivadas, necessárias para que o formato funcione

Nenhuma delas estava na resposta; todas são forçadas por ela e precisam de confirmação.

**D2.1 — A sequência é por (conta, tipo, ano) e reinicia a cada ano.** O ano está embutido no número; se a sequência não reiniciasse, o ano seria enfeite, que é precisamente o defeito D-12 da baseline atual. `OFI` e `PIN` têm sequências independentes: `OFI202600001` e `PIN202600001` coexistem e são OS diferentes.

**D2.2 — A sequência é alocada na CONTA, não na filial.** Esta é a consequência mais importante, e vem do cruzamento com Q3. O formato **não tem componente de filial**. Se cada filial contasse por si, duas filiais da mesma conta emitiriam `OFI202600001` no mesmo ano — colisão garantida. Portanto o contador vive na conta e é compartilhado pelas filiais: a filial da OS é um campo do registro, não parte do número.

Consequência operacional a aceitar conscientemente: **o número não diz em que filial o carro está**, e a numeração de cada filial terá buracos, porque as filiais consomem a mesma sequência. Se for necessário ler a filial no número, o formato precisa mudar agora — depois de emitido, número não se renumera.

**D2.3 — O ano vem do instante do servidor, não da data declarada pelo operador.** Hoje o código usa `enteredAt`, a data que o recepcionista digita (C-01, C-02 de `37`). Isso permitiria lançar uma entrada com data do ano passado e consumir um número de uma sequência já encerrada. AUD-04 já manda separar instante declarado de instante autenticado; aqui a regra fica: **o número usa o instante do servidor; a data declarada continua gravada à parte**, e pode divergir do ano do número.

**D2.4 — Lacunas são permitidas e registradas.** Transação revertida consome número. Alternativa seria reaproveitar, que é como se cria colisão. Lacuna não é erro; cada alocação fica registrada com ator, instante e resultado.

**D2.5 — Teto explícito.** 5 dígitos dão 99.999 OS por tipo, por ano, por conta. Ao esgotar, o sistema **recusa a criação e alerta**; não estende o número nem reinicia. Esgotar é evento operacional, não exceção silenciosa.

**Estado: D2.1 a D2.6 CONFIRMADAS pelo responsável em 09/11/2026**, incluindo D2.2 e sua consequência explícita de que o número não identifica a filial.

**D2.6 — OS legadas não são renumeradas.** As da baseline têm formato `OS-2026-00001` — prefixo `OS-` com hífen, que **não colide** com `OFI`/`PIN`. Decisão: a OS importada preserva seu número original num campo próprio (`numeroLegado`) e não recebe número novo. Isto resolve o cenário de teste F01-T09 ("número legado colidindo com a sequência nova") de forma estrutural: os espaços de numeração são disjuntos por construção.

### Efeito sobre os achados de `37`

D-12 fica resolvido no desenho, não no código: a unicidade passa a ser imposta por constraint `UNIQUE (conta_id, numero)` no PostgreSQL de ADR-010, e a sequência deixa de ser um campo de JSON. Os testes C-01 a C-04 continuam válidos como caracterização da baseline, e passam a ser o retrato do que a fatia F-01 substitui.

### Q8 — aberta por esta resposta

| ID | Pergunta | Por quê | Gate |
|---|---|---|---|
| **Q8** | Um mesmo veículo que entra para **mecânica e para pintura/lanternagem na mesma visita** gera uma OS ou duas? Se uma, qual prefixo ela recebe? Se duas, elas se referenciam, e quem autoriza a entrega — as duas juntas? | O formato obriga a escolher o tipo no instante da criação, antes de o diagnóstico existir. É o caso comum numa batida: funilaria e suspensão no mesmo atendimento. Se a resposta for "duas OS", Q4 ("não encerra sem entrega") passa a valer para as duas, e a entrega do carro depende de ambas | G01, G03 |

---

## 3. Q3 — Tenant. Respondida: "é uma conta. pode ter filial. Papel de gestor ou revisor"

### Modelo fixado

- **Conta** = oficina = tenant. É a fronteira de isolamento: duas contas nunca se enxergam.
- **Filial** pertence a uma conta. **Não é fronteira de isolamento** — é escopo dentro da conta.
- **Papéis: `gestor` e `revisor`**, atribuídos por membership (pessoa × conta), não por pessoa.

Isto confirma a assumption A-04 de `36` na parte da conta e a **refuta na parte da filial**: há filial, e o modelo de dados precisa dela desde a primeira migration. Acrescentar filial depois significaria reescrever todos os índices por tenant — o impacto que a própria A-04 previa.

**Pergunta de escopo que resolvi por decisão, por ser reversível:** o membership é por conta, e a filial é um escopo opcional dentro dele. Uma pessoa pode ser gestor da conta inteira ou gestor de uma filial específica. O isolamento duro continua sendo a conta.

### O conflito com `01_REQUISITOS.md` — precisa de decisão humana

`01_REQUISITOS.md` descreve **oito papéis**: recepção, inspetor, mecânico, gestor, caixa, responsável de qualidade/entrega, administrador e cliente. A resposta reduz a dois. O mapeamento possível:

| Função em `01` | Papel atribuído |
|---|---|
| recepção, inspetor, mecânico | `revisor` |
| gestor, caixa, qualidade/entrega, administrador | `gestor` |
| cliente | não é membership; é autorização remota, decisão nº 5 de `31`, fora deste escopo |

**A consequência que não posso deixar passar:** o `AGENTS.md` exige que confirmar causa, validar reparo, liberar entrega e autorizar pagamento passem por "regras determinísticas e atores humanos autenticados", e `01` separa de propósito quem confirma o reparo de quem libera a entrega e de quem recebe o dinheiro. **Com dois papéis, essa separação desaparece:** um `gestor` sozinho libera a entrega, aceita a conferência de qualidade e registra o recebimento.

Para uma oficina pequena isso é a realidade — não há oito pessoas. Mas então o controle não pode vir do papel. Proposta concreta, barata e que preserva a intenção de `01` sem criar papéis novos:

> **Quatro olhos por usuário, não por papel.** A liberação da entrega precisa ser feita por um usuário **diferente** daquele que confirmou o reparo. Dois gestores bastam. Quando a conta tem um único usuário ativo, o sistema **registra explicitamente** que a entrega foi liberada sem segregação, e esse registro aparece na auditoria. Não bloqueia a oficina de um dono só; torna a exceção visível em vez de invisível.

**CONFIRMADO pelo responsável em 09/11/2026.** A regra de quatro olhos por usuário passa a valer: a liberação da entrega exige usuário diferente de quem confirmou o reparo, e a conta de usuário único registra explicitamente a ausência de segregação na auditoria. Obrigação OB-15: teste que prove que o mesmo usuário não consegue confirmar e liberar, e que o registro de exceção é gravado quando a conta tem um só usuário ativo.

---

## 4. Q4 — Encerramento sem entrega. Respondida: "Não"

**Toda OS termina em entrega.** Não existe estado "encerrada sem entrega".

Efeitos diretos:

- **L-01 e D-07 fecham.** O ciclo de vida é `open → delivered`, exatamente o enum `open|delivered` já declarado em `WorkOrderView` no contrato `07` e o `OrderPhase` de `03`. Contrato e modelo formal **não precisam mudar** neste ponto — o que é a melhor notícia desta rodada.
- **O cenário F01-T15 de `36` cai.** Ele testava "OS encerrada sem entrega, se Q4 autorizar o estado". Q4 não autoriza. O teste deve ser substituído pelo seu oposto: provar que **não existe transição** que tire a OS do pátio sem passar por entrega.
- Uma OS só sai do pátio por entrega liberada por humano autenticado, com a regra de quatro olhos da seção 3 se ela for aprovada.

### Q9 — aberta por esta resposta

| ID | Pergunta | Por quê | Gate |
|---|---|---|---|
| **Q9** | E a OS **aberta por engano** — placa errada, cliente desistiu antes de qualquer serviço, veículo abandonado no pátio há meses? Cancelamento é a mesma coisa que "encerrar sem entrega"? | "Não encerra sem entrega" responde o fluxo normal, mas deixa o erro e o abandono sem saída: hoje essas OS ficariam abertas para sempre, poluindo o pátio e as métricas. Cancelar **não** é encerrar — é anular. São transições diferentes, com efeitos diferentes no histórico e no saldo | G01, G03 |

**RESPONDIDA — CONFIRMADO pelo responsável em 09/11/2026.** Cancelamento é transição distinta de encerramento e fica permitido **somente antes de qualquer execução de serviço**, por `gestor`, com motivo obrigatório, preservando o registro e o número consumido — não há reaproveitamento, por D2.4.

Consequências: `cancelled` é um terceiro estado do ciclo de vida, e **isto altera o enum `open|delivered`** hoje declarado em `WorkOrderView` no contrato `07` e em `OrderPhase` de `03`. A boa notícia da seção 4 fica parcialmente desfeita: o enum precisa de um valor a mais. A distinção que se preserva é a que importa — cancelar não é entregar, e uma OS cancelada nunca contou como atendimento concluído.

O veículo abandonado permanece **fora do escopo de software**: é questão jurídica, e nenhuma transição do sistema o resolve. Registrado como limite, não como lacuna.

| ID | Obrigação | Onde fecha |
|---|---|---|
| OB-16 | `cancelled` acrescentado a `OrderPhase` em `03` e ao enum de `WorkOrderView` em `07` | G03, G07 |
| OB-17 | Teste: cancelamento recusado depois da primeira execução de serviço | G07 |
| OB-18 | Teste: número de OS cancelada não é reaproveitado | G07 |

---

## 5. Estado dos bloqueios

| Pergunta | Estado |
|---|---|
| Q1 — identidade | **Respondida.** `adr/ADR-011` |
| Q2 — número da OS | **Respondida** no formato. Seis decisões derivadas (D2.1 a D2.6) aguardam confirmação |
| Q3 — tenant e papéis | **Respondida.** A segregação de funções precisa de decisão (seção 3) |
| Q4 — encerramento sem entrega | **Respondida.** Fecha L-01 e D-07 |
| Q5 — cloud, região, orçamento | **Respondida em 09/11/2026: "no momento orçamento 0".** Consequência em `adr/ADR-013`: D1 passa a ser a autoridade, ADR-010 é substituída, ADR-011 é emendada (só muda o armazenamento da sessão) e ADR-002 fica contraditada, pendente de revisão |
| Q6 — volume real dos dados locais | Aberta. Não bloqueia o dry-run com fixtures |
| Q7 — autoridade de persistência | Respondida por `adr/ADR-010` |
| **Q8** — mecânica e pintura na mesma visita | **Decidida e não vetada** em 09/11/2026. `adr/ADR-012`: visita como entidade, até duas OS por visita (uma por tipo), veículo só sai quando todas forem entregues. **Altera FR-003** (OB-14) |
| **Q9** — cancelamento de OS aberta por engano | **Confirmada.** Acrescenta o estado `cancelled`; altera o enum do contrato `07` e de `03` |
| Quatro olhos na entrega | **Confirmada.** Por usuário, não por papel |

**Gates:** todos permanecem `pending`. Respostas a perguntas bloqueantes removem o bloqueio; não produzem evidência nem aprovação. G01 ainda exige revisão por produto e oficina das consequências das seções 2, 3 e 4 — em especial D2.2 (número não identifica filial), a segregação de funções e as duas perguntas novas.

## 6. Próximos passos

1. **Responsável:** confirmar que o login só por provedor OIDC gratuito serve na prática — **toda pessoa da oficina precisará de uma conta nesse provedor**, porque link por e-mail exige remetente e remetente é custo (ADR-013, decisão 4). Se não servir, Q5 volta a ficar aberta.
2. **Agente:** confirmar na documentação da plataforma a janela de backup do D1 na faixa gratuita (OB-23). Enquanto não confirmada, tratar como ausente.
3. **Agente:** com Q8 e Q9 respondidas, atualizar a matriz de testes da seção 12 de `36` — ela segue preliminar enquanto `12`–`19` não forem lidos — e substituir F01-T15 pelo seu oposto.
4. **Engenheiro formal:** expandir o schema Z com o número da OS e a injetividade por `(conta, tipo, ano)`, fechando D-01 e a obrigação de prova ausente para INV-02.
5. **Donos de API:** corrigir D-02 e D-04 e formalizar os cinco recursos de D-03, conforme `36`. O enum `open|delivered` fica como está — Q4 o confirmou.
