# 25 — Backlog por dependência, sem pular a engenharia

Todos os itens são propostos; estimativas em horas e custos dependem do time e da infraestrutura e não foram inventadas.

| Épico | Entrega verificável | Depende de | Primeiro aceite |
|---|---|---|---|
| E00 — baseline | código completo, docs lidos, regressão caracterizada, licenças inventariadas | acesso ao projeto | 149 testes reproduzidos e diferenças reportadas |
| E01 — especificação | G01–G08 revisados para a fatia inicial | E00 e decisões bloqueantes | contratos e modelo formal revisados, sem código precipitado |
| E02 — identidade/dados | tenant, papéis, criação/leitura de OS no core e importação seca | E01 | duas oficinas não acessam dados uma da outra |
| E03 — autoridade operacional | escopo/autorização/jobs/ledger/entrega transacionais | E02 | corridas/replay não duplicam nem liberam indevidamente |
| E04 — anexos e 3D | objetos duráveis, catálogo/licenças, derivados e mappings | E02 | JSON+blobs importados e asset compatível/rastreável |
| E05 — IA rastreável | tarefas duráveis, revisão, corpus e RAG aplicável | E02/E04 + fontes licenciadas | avaliações e abstenção; nenhuma confirmação automática |
| E06 — operação | pipelines, segurança, staging, GitOps, K8s e OTel | contratos de cada serviço | gates 9–17 comprovados por fatia |
| E07 — retorno e cliente | novas visitas relacionadas e eventual aceite remoto | E03 + política comercial | histórico anterior preservado; identidade do aprovador |
| E08 — AR/VR | alinhamento de bancada, tracking e exploração | E04 + mapeamento validado | erro/drift medidos, fallback seguro |
| E09 — otimização | GraphRAG ou serviços adicionais, se benchmark justificar | E05/E06 e hipótese medida | ganho demonstrado sem piora de segurança/custo |

## Primeira fatia recomendada

Identidade/tenant + criação/leitura de OS + dry-run de importação. Não começar pelo efeito visual AR ou por dividir ledger em serviços. Cenário mínimo: dois usuários da mesma oficina veem uma OS central, outro tenant não vê; retry da criação retorna a mesma OS; frontend legado continua navegável por adapter. Não migrar dados reais na primeira prova.

## Sequenciamento dentro de cada épico

Requisito e spec → Z aplicável → arquitetura/ADR/C4 → contratos → ownership → TDD → controles e operação. E06 é transversal ao rollout, não uma fase tardia onde segurança é adicionada depois de produção.
