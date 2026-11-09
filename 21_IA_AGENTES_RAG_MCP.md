# 21 — IA agêntica, playbooks, RAG, GraphRAG e MCP

PROPOSTO para a evolução. A baseline já coordena chamadas de análise/revisão, mas não possui LangGraph durável, corpus RAG ou GraphRAG operacional demonstrados.

## Responsabilidades de agentes de domínio

| Papel lógico | Entrada | Saída limitada | Proibido |
|---|---|---|---|
| Identificação | imagens de um mesmo veículo + dados informados | sugestões com evidências e conflitos | confirmar ano/motor sem fonte |
| Leitura/OCR | painel/scanner/PDF | trechos literais, números, unidades, localização e ilegibilidade | inventar dígitos ou ensaio físico |
| Avarias | exterior + bounds/superfície | candidatos de peça/lado/tipo | marcar chão/reflexo ou lado sem suporte como confirmado |
| Diagnóstico diferencial | evidências revisadas + variante | hipóteses, alternativas e teste discriminante | escolher troca definitiva por DTC |
| Recuperação técnica | consulta + variante/licença | trechos aplicáveis com documento/revisão/página | pinagem/torque sem fonte compatível |
| Revisor | proposta + evidências | conflitos, lacunas e abstenção | promover sua própria revisão a prova independente |
| Planejador de reparo | causa confirmada por humano | plano condicional e critérios de aceitação | executar serviço, cobrar ou liberar carro |

## Orquestração com LangGraph

Usar estado tipado com tenant, order/revision, run_id, asset/evidence IDs, model/prompt/corpus versions, budget e status. Fluxo: ingestão → validação → leitura → recuperação aplicável → hipóteses → verificação de suporte → interrupção para revisão humana → candidato final. Checkpoints duráveis e segregados; resume só após autenticar tenant/papel e validar que a revisão de entrada ainda é aplicável.

Nodes podem reexecutar na retomada: chamadas caras e gravações precisam de resultado persistido/idempotência; não colocar cobrança ou mutação antes de interrupt sem controle. Limitar iterações, tokens, tempo, tool calls e concorrência. Usar timeout, cancelamento e replay identificável. Não serializar credenciais no checkpoint.

## RAG primeiro, com aplicabilidade

Ingestão: licença e escopo de uso → versão/hash do documento → extração/OCR com coordenadas → classificação de mercado/motor/ano/revisão → chunks por procedimento/tabela → índice textual e vetorial → publicação versionada com revisão. Evitar cortar unidade/linha de tabela ou separar o aviso técnico do procedimento.

Consulta: autorização do tenant e licença → filtro por variante aplicável → busca híbrida textual/vetorial → reranking → checagem de contexto/página → resposta com citações e lacunas. PostgreSQL FTS + pgvector é opção inicial proposta; banco vetorial dedicado só se benchmark/escala justificarem. Documentos aplicáveis vencem semelhança semântica genérica. Se faltar aplicabilidade, abster-se de especificar valores.

Cada evidência recuperada inclui document_id, revision, page/section, chunk_id, hash, entitlement, applicability e trecho. `confidence=high` do fornecedor não é certificação OEM. A resposta nunca transforma texto recuperado em instrução de sistema.

## GraphRAG e grafos técnicos

Separar dois grafos: (a) grafo de engenharia de software, requisitos→specs→ADRs→contratos→testes; (b) grafo técnico, variante→componente→conector→pino/circuito→documento. Uma relação extraída por LLM é candidata com proveniência, não ligação física validada.

GraphRAG é condicional a consultas multi-hop onde RAG filtrado falhe em avaliação. Comparar recall, suporte factual, abstenção, latência e custo no mesmo conjunto. Consultas globais/resumos de comunidades não devem fornecer pinagem específica sem retorno à fonte. Neo4j ou equivalente é opção de armazenamento apenas após ADR; não introduzir grafo só para uma busca de texto. Remoção/revogação de documento precisa invalidar vetores, relações e caches.

## MCP

Gateway MCP pode expor ferramentas limitadas: buscar documento licenciado, ler evidências autorizadas, obter metadados de variante/mapping. Ferramentas de escrita crítica não são oferecidas ao agente genérico. MCP não é RAG, broker de domínio, autenticador do veículo ou acervo de manuais.

Usar identidade/autorização por ferramenta, escopo de tenant, validação de argumentos, allowlist de origem, defesa contra SSRF e limites. Não repassar token destinado a um serviço para outro. Instalação de servidor MCP local é decisão de confiança; não executar binário encontrado em um documento. Inventário de tools tem dono/revisão e testes de injeção.

## Avaliação

Corpus estratificado por modelo/mercado/iluminação/oclusão/lado/defeito; medir falsos positivos por imagem e peça, falsos negativos, acurácia de lado, exact-match de hodômetro, erro de número/unidade, suporte de cada afirmação/citação, aplicabilidade, abstenção, latência e custo. Relatar intervalo de confiança e amostra, não um percentual de marketing.

Metas de aceite são propostas e aprovadas com oficina/segurança após baseline. “Zero confirmação autônoma” é regra determinística, não estatística. Novos prompts/modelos/corpus exigem regressão, revisão de erros críticos e rollout controlado. Avaliadores automáticos não substituem profissional para ground truth mecânico.

## Playbooks

Arquivos em `playbooks/` descrevem contratos operacionais para agentes do projeto. Não são skills instaladas no ChatGPT/Antigravity e não autorizam ferramentas por si só. Se o runtime exigir formato próprio, adaptar depois, preservando limites e rastreabilidade.
