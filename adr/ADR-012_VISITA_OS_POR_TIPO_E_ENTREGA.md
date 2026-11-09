# ADR-012 — Visita como fronteira física, uma OS por tipo de serviço, entrega condicionada à visita

Status: **PROPOSTO, AGUARDANDO VETO.** Responde Q8 de `38`. Diferente de ADR-010 e ADR-011, esta decisão **altera um requisito existente** (FR-003) e é cara de desfazer depois que números forem emitidos. Registrada para seguir o trabalho, não para encerrar a discussão.

Data: 09/11/2026. Relaciona-se a FR-003, FR-021, Q2, Q4, INV-02 e `adr/ADR-010`.

## Contexto

O responsável fixou dois prefixos de número de OS: `OFI` para oficina mecânica e `PIN` para pintura e lanternagem. O prefixo é escolhido no instante da criação do número.

Q8: um carro que entra para mecânica **e** para pintura na mesma visita gera uma OS ou duas? É o caso comum de uma batida — funilaria e suspensão no mesmo atendimento.

O problema é que `01_REQUISITOS.md`, FR-003, já diz: *"Cada visita gera OS única por tenant, com condições, contato e horário; uma placa não abre duas visitas ativas sem tratamento explícito."* Uma OS por visita. Qualquer resposta que admita duas OS para o mesmo carro na mesma estadia **altera FR-003**.

Há ainda uma restrição física que nenhuma das opções remove: **o carro sai do pátio uma vez só.**

## Decisão

**1. A `visita` passa a ser entidade de primeira classe.** Representa a estadia física do veículo: entrou no pátio, saiu do pátio. Carrega placa, veículo, cliente, filial, instante declarado de entrada e instante de servidor. É ela que FR-003 protege contra duplicidade — uma placa não tem duas visitas ativas.

**2. Uma visita tem de uma a duas OS, no máximo uma por tipo.** `OFI` e `PIN`. Cada OS tem seu próprio número, seu próprio escopo, seu próprio orçamento e seu próprio ciclo `open → delivered`.

**3. A numeração não muda.** Continua como D2.1 a D2.6 de `38`: sequência por `(conta, tipo, ano)`, alocada na conta, ano do relógio do servidor. Uma visita de batida consome um `OFI` e um `PIN`, cada um de sua sequência.

**4. O tipo é imutável depois de emitido o número.** Se o diagnóstico revelar escopo do outro tipo, **abre-se a segunda OS na mesma visita** — nunca se troca o prefixo, porque isso seria renumerar.

**5. O veículo só deixa o pátio quando todas as OS da visita estiverem `delivered`.** Q4 continua valendo OS a OS: nenhuma encerra sem entrega. A regra nova é da visita, não da OS: a visita encerra quando a última OS encerra. A liberação física é uma só, e é a dela.

**6. O cliente enxerga a visita.** Um número de atendimento para conversar, consultar e receber aviso. Os números `OFI`/`PIN` são internos e aparecem no orçamento e na nota, onde a separação importa.

## Fundamento

O responsável escolheu dois prefixos **de propósito**. Isso só faz sentido se mecânica e funilaria forem tratadas como operações distintas — e elas são: equipes diferentes, prazos diferentes (cabine de pintura é dias; mecânica costuma ser horas), centros de custo diferentes e, com frequência, **pagadores diferentes** — funilaria é muitas vezes sinistro de seguradora, mecânica raramente é.

Forçar uma OS só obrigaria a escolher um prefixo para um atendimento que é dos dois. O prefixo passaria a mentir em todo caso misto, que é justamente o caso em que a distinção mais importa. E como o tipo não pode mudar depois (seria renumerar), a mentira seria permanente.

A alternativa de inventar um terceiro prefixo para "misto" foi descartada: cria uma categoria que não corresponde a equipe, prazo nem pagador, e multiplica sequências sem resolver a separação de orçamento.

## Consequências

**Alteração de requisito.** FR-003 muda de "cada visita gera OS única" para "cada visita gera de uma a duas OS, no máximo uma por tipo; a unicidade de número é por `(conta, tipo, ano)`". A proteção contra placa duplicada migra da OS para a visita, **sem enfraquecer**: continua havendo exatamente uma visita ativa por placa.

**INV-02 ganha precisão.** A identidade única deixa de ser "por tenant" e passa a ser `UNIQUE (conta_id, numero)`, com o número já carregando tipo e ano. A obrigação de prova ausente para INV-02, apontada em D-01 de `36`, passa a ter alvo concreto.

**Custo honesto:** uma entidade a mais no modelo, nas telas e nos testes. Em troca, o pátio passa a ter dono claro — hoje `vehicle.status` faz esse papel informalmente, e C-07 de `37` mostra que o modelo atual cria um veículo novo a cada entrada, o que é exatamente a visita disfarçada de veículo. **A entidade não está sendo inventada; está sendo nomeada.**

| ID | Obrigação | Onde fecha |
|---|---|---|
| OB-10 | Tabela `visita` com unicidade de visita ativa por `(conta_id, placa)` | G03, G07 |
| OB-11 | Constraint que impeça duas OS do mesmo tipo na mesma visita | G07 |
| OB-12 | Teste: visita com `OFI` entregue e `PIN` aberta **não** libera o veículo | G07 |
| OB-13 | Teste: diagnóstico que revela escopo do outro tipo abre segunda OS e **não** altera o número da primeira | G07 |
| OB-14 | FR-003 reescrito em `01_REQUISITOS.md`, com revisão de `MANIFESTO_DOCUMENTAL.md` | G01 |

## Alternativas descartadas

**A. Uma OS por visita, tipo predominante escolhido na recepção.** Preserva FR-003 sem alteração. Descartada: a recepção escolheria o prefixo **antes do diagnóstico existir**, e o tipo é imutável. Todo caso misto ficaria com prefixo errado para sempre, e orçamento de seguradora e de cliente conviveriam no mesmo documento.

**C. Duas OS sem entidade de visita, ligadas por referência mútua.** Mais barata no modelo. Descartada: sem dono único da estadia, a regra "o carro sai uma vez" não tem onde morar, e a proteção de placa ativa de FR-003 ficaria duplicada nas duas OS, com risco de divergirem.

## O que esta ADR não decide

Se a oficina trabalha com seguradora e como o sinistro se liga à OS `PIN` — é decisão nº 5 de `31`, sobre autorização e dinheiro, ainda aberta. Nem como a visita aparece na interface atual, que ADR-008 mantém navegável por adapter sem reescrita nesta fatia.
