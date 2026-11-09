# 28 — Registro de riscos

| ID | Risco / gatilho | Mitigação e evidência | Owner |
|---|---|---|---|
| R01 | Perda de JSON/anexos ao trocar de navegador | backup conjunto, importação seca e reconciliação; TST-011 | dados |
| R02 | Vazamento entre oficinas em API/RAG/cache/objetos | escopo de ponta a ponta e teste adversarial; TST-001 | segurança |
| R03 | Diagnóstico confiante sem ensaio aplicável | abstenção, proveniência e confirmação humana; TST-007/013 | oficina + IA |
| R04 | Falso positivo de chão/reflexo/lado | corpus estratificado e revisão; TST-012 | visão |
| R05 | Entrega concorrente com nova pendência/saldo | transação/revisão compartilhada e locks; TST-009 | core |
| R06 | Dupla cobrança ou registro duplicado | idempotência/reconciliação; gateway bancário futuro separado; TST-008 | financeiro |
| R07 | Documento ou asset sem direito de uso | licença/entitlement e retirada de derivados/índices | produto + jurídico |
| R08 | AR parece precisa, mas drift/mapping são errados | medição por tarefa, tracking perdido suspende overlay | spatial |
| R09 | Microserviços aumentam custo e falhas | ownership pequeno, core coeso, contratos e observabilidade | arquitetura |
| R10 | Prompt injection usa MCP para ação privilegiada | tools restritas, autenticação, SSRF, nenhuma escrita crítica por LLM | segurança + IA |
| R11 | Modelo/prompt novo altera precisão | versões, corpus isolado e gate de regressão | IA |
| R12 | Reverter app perde/contradiz dados novos | expand-contract e plano de preservação do delta | plataforma |
| R13 | Falha de fornecedor consome cota/retorna sem cobertura | timeouts, quotas, sem mock silencioso e sem retry indiscriminado | integrações |
| R14 | “Entregue” perde imutabilidade por edição externa | autoridade servidor, snapshots e permissões | core |

Priorizar por impacto e exposição reais em revisão; esta tabela não atribui probabilidades inventadas. Risco aceito tem responsável, prazo e controle compensatório. Não aceitar como normal um risco que permita IA liberar reparo ou tenant acessar outro tenant.
