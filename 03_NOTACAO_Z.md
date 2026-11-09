# 03 — Notação Z: modelo abstrato das transições críticas

Status: especificação formal preliminar, NÃO verificada por type checker/prover nesta entrega. O modelo abaixo usa a forma textual de schemas Z e abreviações explicitadas. Não é código de produção nem prova de segurança física. Antes de G03, transcrever para a sintaxe concreta do toolchain Z escolhido, expandir abreviações, checar tipos/precondições e registrar as obrigações de prova.

## Escopo e tipos

```text
[TENANT, ORDER, ACTOR, SNAPSHOT, SCOPEITEM, JOB, CASE, EVIDENCE, TEST, DELIVERYCOPY]
OrderKey == TENANT × ORDER
JobKey   == TENANT × JOB
CaseKey  == TENANT × CASE
Role ::= Reception | Inspector | Mechanic | Manager | Cashier | Release
OrderPhase ::= Open | Delivered
JobPhase ::= Planned | Running | Completed
```

`first(k)` é a projeção do tenant de uma chave-par. `items : SNAPSHOT → ℱ SCOPEITEM` e `value : SNAPSHOT → ℕ` são funções abstratas totais sobre snapshots válidos. Um SNAPSHOT identifica conteúdo imutável, não um nome de orçamento; preço, desconto, quantidade ou composição diferentes produzem outro snapshot. `ℱ` é conjunto finito; `⇸` é função parcial; `⊕` é sobrescrita funcional; `↦` constrói par; `dom/ran` são domínio/imagem; `Δ` inclui estado anterior/posterior; `Ξ` exige igualdade do subestado. Tempo é ordinal monotônico `ℕ`, não data formatada do browser.

## Schemas de estado

```text
Identity
  membership : ℙ (TENANT × ACTOR × Role)

Orders
  orders      : ℱ OrderKey
  phase       : OrderKey ⇸ OrderPhase
  revision    : OrderKey ⇸ ℕ
  quote       : OrderKey ⇸ SNAPSHOT
  approved    : OrderKey ⇸ SNAPSHOT
  authHistory : ℙ (OrderKey × SNAPSHOT)
where
  dom phase = orders ∧ dom revision = orders
  dom quote ⊆ orders ∧ dom approved ⊆ dom quote
  ∀ k : dom approved • (k, approved(k)) ∈ authHistory

Jobs
  jobs        : ℱ JobKey
  jobOrder    : JobKey ⇸ OrderKey
  jobScope    : JobKey ⇸ SCOPEITEM
  jobPhase    : JobKey ⇸ JobPhase
  started     : ℱ JobKey
  ended       : ℱ JobKey
  startProof  : JobKey ⇸ SNAPSHOT
  startAt     : JobKey ⇸ ℕ
  finishAt    : JobKey ⇸ ℕ
where
  dom jobOrder = jobs ∧ dom jobScope = jobs ∧ dom jobPhase = jobs
  ended ⊆ started ⊆ jobs
  dom startProof = started ∧ dom startAt = started ∧ dom finishAt = ended
  ∀ j : jobs • (jobPhase(j) = Planned ⇔ j ∉ started)
  ∀ j : jobs • (jobPhase(j) = Running ⇔ j ∈ started ∖ ended)
  ∀ j : jobs • (jobPhase(j) = Completed ⇔ j ∈ ended)
  ∀ j : ended • finishAt(j) ≥ startAt(j)

Cases
  cases             : ℱ CaseKey
  caseOrder         : CaseKey ⇸ OrderKey
  caseJob           : CaseKey ⇸ JobKey
  confirmed         : ℱ CaseKey
  accepted          : ℱ CaseKey
  confirmationProof : CaseKey ⇸ EVIDENCE
  acceptanceTest    : CaseKey ⇸ TEST
  testCase          : TEST ⇸ CaseKey
  passedTests       : ℱ TEST
where
  dom caseOrder = cases ∧ dom caseJob ⊆ cases
  accepted ⊆ confirmed ⊆ cases
  dom confirmationProof = confirmed ∧ dom acceptanceTest = accepted
  ∀ c : accepted • acceptanceTest(c) ∈ passedTests ∩ dom testCase ∧ testCase(acceptanceTest(c)) = c

Ledger
  paid : OrderKey ⇸ ℕ

Deliveries
  delivered : ℱ OrderKey
  copies    : OrderKey ⇸ DELIVERYCOPY
where
  dom copies = delivered
```

Ledger é uma abstração do saldo liquidado; o refinamento para lançamentos append-only e estornos está em SPEC-008. Não implementar `paid` como um campo que qualquer cliente pode editar.

## Schema composto e invariantes

```text
Garage
  Identity; Orders; Jobs; Cases; Ledger; Deliveries
where
  ran jobOrder ⊆ orders ∧ ran caseOrder ⊆ orders
  dom paid = orders
  ∀ j : jobs • first(j) = first(jobOrder(j))
  ∀ c : cases • first(c) = first(caseOrder(c))
  ∀ c : dom caseJob • caseJob(c) ∈ jobs ∧ jobOrder(caseJob(c)) = caseOrder(c)
  ∀ j : started • (jobOrder(j), startProof(j)) ∈ authHistory
                    ∧ jobScope(j) ∈ items(startProof(j))
  ∀ c : accepted • c ∈ dom caseJob ∧ jobPhase(caseJob(c)) = Completed
  delivered = { k : orders | phase(k) = Delivered }
  ∀ k : delivered • k ∈ dom quote ∩ dom approved ∧ approved(k) = quote(k)
                      ∧ paid(k) = value(quote(k))
                      ∧ (∀ j : jobs | jobOrder(j) = k • jobPhase(j) = Completed)
                      ∧ (∀ c : cases | caseOrder(c) = k • c ∈ accepted)
```

| ID | Obrigação de domínio |
|---|---|
| INV-01 | Tenant de chave, membership e recurso coincidem; consultas não vazam outro tenant. |
| INV-02 | OS/visita tem identidade e número únicos por tenant; retorno não reutiliza fechamento anterior. |
| INV-03 | Início usa snapshot autorizado e item/quantidade de escopo; igualdade de nome não prova identidade. |
| INV-04 | Execução é Planned → Running → Completed, com um início e término ordenados; retries não criam outra execução. |
| INV-05 | Evidência e referência aplicáveis precedem confirmação; IA não fornece a autoridade humana. |
| INV-06 | Aceitação pós-reparo pertence ao mesmo caso e depende do job concluído; trabalho concluído não implica aceitação. |
| INV-07 | Marcações só são exatas com mapping/variante/revisão validados; outro caso ativo mantém destaque. |
| INV-08 | Entrega confere uma revisão consistente e preserva cópia imutável; nenhuma mutação normal modifica OS entregue. |
| INV-09 | Saldo deriva do ledger e das correções; dinheiro é inteiro; nenhuma duplicidade ou sobrepagamento silencioso. |
| INV-10 | Evento/projeção defasados não ampliam autoridade; revisão e idempotência preservam consistência. |

O schema composto cobre um núcleo de INV-01/03/04/06/08/09. Evidência textual completa, licenças, quantidades, avarias, membership de cada operação, idempotência e geometria precisam dos refinamentos abaixo. Não alegar prova de todos os requisitos apenas com esse núcleo.

## Operação AuthorizeQuote

```text
AuthorizeQuote
  Δ Orders; Ξ Identity; Ξ Jobs; Ξ Cases; Ξ Ledger; Ξ Deliveries
  k? : OrderKey; a? : ACTOR; expected? : ℕ; s? : SNAPSHOT
where
  k? ∈ dom quote ∧ phase(k?) = Open ∧ expected? = revision(k?)
  (first(k?), a?, Manager) ∈ membership
  s? = quote(k?)
  approved' = approved ⊕ { k? ↦ s? }
  authHistory' = authHistory ∪ { (k?, s?) }
  revision' = revision ⊕ { k? ↦ revision(k?) + 1 }
  orders' = orders ∧ phase' = phase ∧ quote' = quote
```

Há dois atores distintos no refinamento: quem manifestou consentimento e quem registrou a evidência autenticado. `Manager` representa a permissão de registrar; não significa que o gestor pode inventar aceite do cliente. Recusa/revogação retiram a aprovação vigente e preservam authHistory.

## Operação StartJob

```text
StartJob
  Δ Jobs; Ξ Orders; Ξ Identity; Ξ Cases; Ξ Ledger; Ξ Deliveries
  j? : JobKey; a? : ACTOR; now? : ℕ
where
  j? ∈ jobs ∧ jobPhase(j?) = Planned
  phase(jobOrder(j?)) = Open
  jobOrder(j?) ∈ dom quote ∩ dom approved
  approved(jobOrder(j?)) = quote(jobOrder(j?))
  jobScope(j?) ∈ items(approved(jobOrder(j?)))
  (first(j?), a?, Mechanic) ∈ membership
  jobPhase' = jobPhase ⊕ { j? ↦ Running }
  started' = started ∪ { j? }
  startProof' = startProof ⊕ { j? ↦ approved(jobOrder(j?)) }
  startAt' = startAt ⊕ { j? ↦ now? }
  jobs' = jobs ∧ jobOrder' = jobOrder ∧ jobScope' = jobScope
  ended' = ended ∧ finishAt' = finishAt
```

No refinamento transacional, a revisão esperada do agregado também é verificada/incrementada. A separação de subestados acima abstrai esse contador para destacar o job; expandir o schema concreto de comando com o controle de concorrência, sem tratá-lo como prova já feita.

## Operação FinishJob

```text
FinishJob
  Δ Jobs; Ξ Orders; Ξ Identity; Ξ Cases; Ξ Ledger; Ξ Deliveries
  j? : JobKey; a? : ACTOR; now? : ℕ
where
  j? ∈ started ∖ ended ∧ jobPhase(j?) = Running
  phase(jobOrder(j?)) = Open ∧ now? ≥ startAt(j?)
  (first(j?), a?, Mechanic) ∈ membership
  jobPhase' = jobPhase ⊕ { j? ↦ Completed }
  ended' = ended ∪ { j? }
  finishAt' = finishAt ⊕ { j? ↦ now? }
  jobs' = jobs ∧ jobOrder' = jobOrder ∧ jobScope' = jobScope
  started' = started ∧ startProof' = startProof ∧ startAt' = startAt
```

## Aceitar caso pós-reparo

Precondições: caso confirmado; OS aberta; job do caso concluído; teste pertence ao caso; resultado aprovado com condições, critério, fonte, responsável e data; ator com permissão de validação. Pós: adicionar o caso a `accepted` e o teste em `acceptanceTest`; os demais casos e testes ficam iguais. O resultado do LLM não pode alimentar `passedTests` por conta própria. Essa entrada representa declaração humana auditada, não prova física do mundo real.

## Recebimento e entrega

`RecordPayment(k?, amount?)`: OS aberta, ator Cashier, snapshot autorizado vigente, `amount? ∈ ℕ₁`, `paid(k?) + amount? ≤ value(quote(k?))`; pós acrescenta lançamento único e atualiza a projeção paid. Estorno referencia exatamente um lançamento não estornado. Decrementar paid sem evento é proibido.

`Deliver(k?, expected?)`: OS aberta, ator Release, revisão esperada atual; orçamento aprovado vigente; todos os itens de serviço cobertos/concluídos; jobs terminados; casos aceitos; avarias revisadas/concluídas; saldo zero; checklist humano. Pós: phase(k?)=Delivered; criar DELIVERYCOPY da mesma revisão; demais OS iguais. O refinamento inclui atomicamente auditoria, idempotência e outbox.

Se a mudança de orçamento reduzir o total abaixo do já liquidado, bloquear a alteração simples e exigir fluxo explícito de crédito/reconciliação. Estorno de lançamento e reembolso bancário são operações distintas.

## Obrigações de prova e validação

| PO | O que demonstrar | Contraprova/teste obrigatório |
|---|---|---|
| PO-01 | Estado inicial satisfaz Garage | conjuntos vazios e funções de domínio coerente |
| PO-02 | AuthorizeQuote preserva invariantes | snapshot desatualizado/ator de outro tenant |
| PO-03 | StartJob preserva testemunho de autorização | mesmo nome com outro ID, revisão velha, item sem quantidade disponível |
| PO-04 | FinishJob não cria aceitação do caso | término sem início, segunda conclusão, relógio anterior |
| PO-05 | ValidateCase exige teste e job próprios | teste de outro caso ou mesmo sistema com outro caso ativo |
| PO-06 | Ledger conserva valor e idempotência | dois recebimentos concorrentes pelo saldo inteiro |
| PO-07 | Deliver preserva saldo/escopo e imutabilidade | alteração de orçamento/caso entre conferência e commit |
| PO-08 | Refinamento de tenant preserva não interferência | mesmo ID local em dois tenants |
| PO-09 | Outbox/replay não duplica transição | crash após commit antes da resposta/publicação |

Executar checagem de tipos Z e análise/model checking dos refinamentos com ferramenta compatível escolhida pelo engenheiro formal. Registrar versão, entrada, saída e limitações; não substituir esse trabalho por teste unitário ou texto de LLM. Os schemas de quantidades, avarias, ledger e idempotência devem ser expandidos antes de declarar G03 aprovado.
