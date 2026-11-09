# 39 — Recorte de escopo: o que vale agora, o que fica adiado e com que critério volta

Status: **PROPOSTO.** Não aprova gate. A seção 3 **propõe alterar o `AGENTS.md`** e por isso depende de decisão do responsável; o resto é recorte de escopo dentro do que as ADRs já decidiram.

Data: 09/11/2026. Contexto: orçamento zero (Q5), uma oficina, dois papéis, aplicação em Cloudflare Workers com D1 (`adr/ADR-013`).

## 1. Por que este documento existe

O pacote tem 38 documentos, 13 ADRs e **zero linha do sistema novo**. A cadeia obrigatória do `AGENTS.md` tem 19 etapas e prevê microsserviços, Kubernetes, service mesh, broker, GraphRAG, DAST e prova formal em Z.

O próprio `AGENTS.md` manda não implantar nada disso só por constar do pacote: *"Justificar com requisito, ADR, operação e teste"*. Este documento faz essa justificativa uma vez, em bloco, em vez de adiá-la etapa a etapa.

O risco que ele tenta conter não é falta de especificação. É o planejamento nunca virar sistema rodando.

## 2. As 19 etapas

Legenda: **AGORA** — vale nesta fatia. **MÍNIMO** — vale numa forma reduzida, descrita. **ADIADO** — não se faz, com gatilho de volta.

| # | Etapa | Decisão | Forma reduzida / por quê |
|---|---|---|---|
| 01 | Requisitos | **AGORA** | Base de tudo. Precisa de três correções já conhecidas: FR-003 (OB-14 da ADR-012), os oito papéis reduzidos a dois (seção 3 de `38`) e o enum com `cancelled` (OB-16) |
| 02 | Spec-Driven Development | **MÍNIMO** | A governança vale; o número de gates não. Ver seção 3 |
| 03 | Notação Z | **ADIADO** | As invariantes que importam são INV-02 e o isolamento entre contas. A primeira é uma constraint `UNIQUE`; a segunda, sem RLS, é teste adversarial (ADR-013). Prova formal não acrescenta garantia que o banco e os testes não deem, e exige toolchain e competência que o projeto não tem. **Volta se** houver exigência de certificação ou alegação de segurança crítica |
| 04 | Arquitetura | **MÍNIMO** | Já decidida pelas ADRs 011, 012 e 013: um Worker, um D1, sem fila, sem serviço separado. Resta descrever, não decidir |
| 05 | C4 | **MÍNIMO** | Contexto e contêiner são úteis e cabem numa página. Componente e código não se sustentam num sistema de um Worker |
| 06 | Design patterns | **MÍNIMO** | Vale como orientação de desenho. Não é lista de biblioteca a instalar — o próprio `06` já diz isso |
| 07 | OpenAPI / AsyncAPI | **OpenAPI AGORA · AsyncAPI ADIADO** | O OpenAPI é contrato real e precisa das correções D-02, D-03 e D-04 de `36`. O AsyncAPI descreve eventos que **não existem**: não há broker nem consumidor. **Volta se** houver broker ou integração assíncrona real |
| 08 | Microsserviços | **ADIADO** | Um Worker atende uma oficina com folga. Dividir agora cria fronteira de rede, latência e modo de falha sem nenhum ganho. **Volta se** houver equipes separadas com ciclos de entrega independentes, ou gargalo medido |
| 09 | TDD | **AGORA** | É o coração do trabalho e já existe: 166 testes passando. Sem RLS, os testes de isolamento **são** a segurança (ADR-013) |
| 10 | SAST / SBOM | **MÍNIMO** | De graça e vale a pena: `npm audit`, Dependabot e CodeQL são gratuitos em repositório público. Ferramenta paga, não |
| 11 | Quality gates | **MÍNIMO** | Ver seção 3 |
| 12 | CI/CD | **MÍNIMO** | GitHub Actions gratuito em repositório público. Um fluxo: instalar, lint, `node --test tests/*.test.mjs`. **Fixar o glob** — `node --test tests/` falha com código de saída 0 (R-21 de `37`) |
| 13 | DAST | **ADIADO** | Varredura dinâmica custa, e hoje não há login público nem dado real. **Volta quando** o login de ADR-011 estiver no ar com dados de cliente reais |
| 14 | GitOps | **ADIADO** | Um repositório, um ambiente, um deploy. **Volta se** houver ambiente de homologação separado |
| 15 | Cloud / Kubernetes | **FORA** | A aplicação roda em Workers. Kubernetes para uma oficina é maquinário de equipe de plataforma. Não tem gatilho previsível de volta |
| 16 | OpenTelemetry | **ADIADO** | Backend de telemetria é custo. **Volta quando** houver orçamento ou um problema de desempenho que o log não explique |
| 17 | Observabilidade | **MÍNIMO** | Log estruturado do Workers, sem segredo e sem dado pessoal. **Não confundir com a trilha de auditoria de NFR-011, que é requisito e está em AGORA** |
| 18 | Feedback | **AGORA** | Custa zero: é conversar com quem usa a oficina |
| 19 | Melhoria contínua | **AGORA** | Revisar este recorte quando algum gatilho disparar |

### O que **não** pode ser cortado, mesmo com orçamento zero

Não é orçamento que decide estes; são segurança, dinheiro e lei.

1. **Testes de isolamento entre contas** (F01-T01, F01-T02). Sem RLS, são a única camada. Bloqueantes de G07 por OB-22.
2. **Trilha de auditoria de NFR-011** — ator, tenant, OS, revisão, instante, origem. É requisito de negócio, não observabilidade.
3. **Validação de identidade no servidor** (ADR-011) e remoção dos cabeçalhos `oai-*` no ingress (OB-06). Fecha D-10.
4. **Unicidade do número da OS** por constraint, não por campo de JSON (D-12, OB-24).
5. **Nenhum segredo em log, métrica, commit ou documento.**
6. **Evidência de licença dos GLBs** antes de qualquer distribuição. Por isso eles estão fora do repositório público (seção 9 de `37`).

## 3. A proposta que depende de você: menos gates

O `AGENTS.md` exige que **os gates 1 a 8 de cada fatia tenham evidência revisada e aprovação registrada antes do ciclo TDD**. São oito aprovações por fatia, com papéis distintos — analista, engenheiro formal, arquiteto, contratos, segurança, engenharia, QA, plataforma.

Isso foi desenhado para uma equipe. Aqui, a mesma pessoa ocupa todos os papéis, e o próprio `AGENTS.md` reconhece que *"revisão não conta como prova física ou independência humana"*. Oito aprovações assinadas pela mesma pessoa não produzem a independência que os oito gates existem para criar — produzem oito registros.

**Proposta: três portões por fatia, com a mesma exigência de evidência.**

| Portão | Substitui | Exige |
|---|---|---|
| **P1 — Decisão** | gates 1 a 4 | Requisito identificado, ADR quando houver escolha, contrato escrito e validado. Perguntas bloqueantes respondidas |
| **P2 — Prova** | gates 5 a 8 | Testes escritos **antes**, incluindo os adversariais de isolamento. Implementação. Suíte verde com contagem registrada |
| **P3 — Operação** | gates posteriores | Implantado atrás de flag, auditoria gravando, rollback ensaiado |

O que **não** muda: evidência continua obrigatória e verificável; `not_run` nunca vira `passed` por inferência; nada é declarado aprovado por ter gerado documento; e as decisões sobre segurança, dinheiro, privacidade e autoridade de diagnóstico continuam bloqueantes e humanas.

**Isto exige alterar o `AGENTS.md`, que é instrução vinculante do projeto. Não vou alterá-lo por conta própria.** Se você aprovar, eu edito; se preferir manter os oito, mantenho e sigo com eles.

## 4. O que fica para fazer, nesta ordem

1. **Corrigir `01_REQUISITOS.md`**: FR-003 (OB-14), papéis reduzidos a dois, `cancelled` no ciclo de vida.
2. **Corrigir o contrato `07`**: D-02 (respostas declaradas em operações que não podem produzi-las), D-03 (cinco recursos que a fatia precisa e não existem), D-04 (`WorkOrderView` insuficiente), mais `cancelled` no enum.
3. **Revisar ADR-002 e `20`** (OB-19, OB-20): hoje descrevem PostgreSQL e RLS, que ADR-013 contradiz. Quem ler só esses dois planeja sobre premissa falsa.
4. **CI mínimo** no GitHub Actions, com o glob certo.
5. **Primeira fatia de código**: login real, tabelas `conta`, `filial`, `membership`, `visita`, `ordem_servico`, e um caminho só — receber um carro e gravar a OS com número `OFI202600001` de verdade, atrás de flag, com a escrita local desligada na mesma entrega.

Os itens 1 a 3 são correções de documento que destravam o resto; o 5 é o que transforma 39 documentos em sistema.

## 5. Limites deste recorte

Ele vale para **esta escala e este orçamento**. Não é julgamento sobre as etapas adiadas: Kubernetes, microsserviços e prova formal resolvem problemas reais que este projeto não tem hoje.

Nada aqui aprova gate. E continua valendo o que `36`, `37` e `38` já dizem: **nenhum CI verde substitui ensaio do veículo ou validação profissional.**

Dois itens continuam sem resposta e não dependem de orçamento: se o login só por provedor OIDC gratuito serve na prática (ADR-013, decisão 4), e a leitura de `10` e `12` a `19`, que o `AGENTS.md` exige antes de planejar testes e entrega — por isso a matriz de testes da seção 12 de `36` segue **preliminar**.
