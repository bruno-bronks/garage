# 02 — Spec-Driven Development e governança

O repositório de especificações é a fonte de intenção; o código atual é evidência do estado presente. Divergências precisam de decisão explícita, não de edição retroativa para fazer parecer que tudo estava previsto.

## Unidade de trabalho

Uma fatia vertical tem: problema, ator, requisitos, dados, cenário feliz, alternativas, falhas, concorrência, segurança, critérios de aceitação, invariantes Z, contrato, eventos, migração, observabilidade, testes e definição de pronto. IDs nunca são reciclados. Alteração material incrementa revisão e registra impacto nos consumidores.

## Gates da cadeia obrigatória

| Gate | Etapa | Saída verificável | Revisor responsável | Estado inicial |
|---|---|---|---|---|
| G01 | Requisitos | Escopo, atores, critérios e perguntas bloqueantes | Produto + oficina | PENDENTE |
| G02 | SDD | Spec, rastreabilidade e processo de revisão | Tech lead | PENDENTE |
| G03 | Notação Z | Tipos, invariantes, precondições, frames e obrigações de prova | Engenheiro formal | PENDENTE |
| G04 | Arquitetura | Trade-offs, ADRs e fronteiras de confiança | Arquiteto | PENDENTE |
| G05 | C4 | Contexto, containers, componentes, dinâmica e deployment | Arquiteto + time | PENDENTE |
| G06 | Patterns | Padrões ligados a problemas e testes | Tech lead | PENDENTE |
| G07 | OpenAPI + AsyncAPI | Contratos revisados e validados com ferramentas compatíveis | Donos de API/eventos | PENDENTE |
| G08 | Microserviços | Propriedade de dados, deploy, consistência e operação | Arquitetura + plataforma | PENDENTE |
| G09 | TDD | RED/GREEN/refactor, regressões, concorrência | Engenharia + QA | PENDENTE |
| G10 | SAST + SBOM | Relatórios, inventário, licenças e provenance | Segurança | PENDENTE |
| G11 | Quality Gates | Evidências completas e política sem bypass silencioso | QA + segurança | PENDENTE |
| G12 | CI/CD | Artefato imutável e pipeline verificável | Plataforma | PENDENTE |
| G13 | DAST | Staging, autorização do alvo, resultados e correções | Segurança | PENDENTE |
| G14 | GitOps | Estado declarativo e promoção rastreada | Plataforma | PENDENTE |
| G15 | Cloud / Kubernetes | Isolamento, backup, rollout e teste operacional | SRE | PENDENTE |
| G16 | OpenTelemetry | Contexto e sinais correlacionados sem dados sensíveis | Engenharia + SRE | PENDENTE |
| G17 | Observabilidade | SLO, dashboards, alertas e runbooks exercitados | SRE + produto | PENDENTE |
| G18 | Feedback | Feedback classificado, consentimento e incidente | Produto + oficina | PENDENTE |
| G19 | Melhoria contínua | Hipótese de melhoria, experimento e revisão de resultado | Time | PENDENTE |

Todos estão PENDENTES para a arquitetura alvo. As specs deste pacote são drafts substanciais para revisão; não são um registro de aprovação humana. G01–G08 precedem código de negócio da fatia. G09 permite implementação limitada ao contrato revisado, via TDD. G10–G19 regem segurança, entrega e operação da mesma fatia; não são uma autorização genérica para implantar tudo.

## Registro de passagem

Cada gate guarda: ID, versão da spec, commit, artefatos/links, comando/ferramenta e versão quando houver, resultado, lacunas, revisor e instante. Resultados possíveis: `pending`, `in_review`, `passed`, `blocked`, `waived`. Waiver precisa de risco, justificativa, responsável, controle compensatório e expiração; não é adequado para vazamento de tenant ou liberação insegura de veículo.

## Change control

1. Abrir mudança ligada a FR/NFR e spec.
2. Comparar impacto em invariantes, contratos e dados.
3. Atualizar ADR e exemplos/contraexemplos.
4. Revisar a mudança; se quebrar contrato, versionar/expandir antes de retirar o antigo.
5. Só então executar a fatia. Anexar evidências, nunca somente um texto dizendo que passou.

## Definition of Ready

Dados e fixtures disponíveis; autoridade e tenant definidos; fonte/licença identificadas; testes de aceitação enumerados; limites e falhas definidos; contrato consistente com Z; rollback/migração desenhados. Se faltar OEM para um procedimento específico, a UI permanece ilustrativa e a análise não inventa a referência.

## Definition of Done

Todos os gates aplicáveis da fatia possuem evidência; testes críticos e isolamento aprovados; compatibilidade de dados; documentação atualizada; artefato assinado; staging/DAST; promoção controlada; sinais observáveis e procedimento de retorno testado. Declarações físicas da oficina continuam atribuídas aos profissionais, não ao CI ou ao agente.
