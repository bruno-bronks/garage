# Prompt inicial para o Antigravity

Copie o texto abaixo após abrir o projeto e disponibilizar esta pasta de documentação.

> Continue o projeto Bronk’s Garage a partir do código existente e do pacote de engenharia. Leia AGENTS.md, README.md, MASTER_SPEC.md e a auditoria da baseline antes de qualquer alteração. Confirme qual commit está aberto e compare com o commit auditado. Se o código ou os GLBs não estiverem disponíveis, registre o bloqueio; não recrie um aplicativo fictício a partir dos documentos.
>
> Siga obrigatoriamente: requisitos, Spec-Driven Development, Notação Z, arquitetura, C4, patterns, OpenAPI/AsyncAPI, microserviços, TDD, SAST/SBOM, quality gates, CI/CD, DAST, GitOps, cloud/Kubernetes, OpenTelemetry, observabilidade, feedback e melhoria contínua.
>
> Nesta primeira rodada produza apenas análise e refinamento das especificações. Entregue: mapa do código; divergências com a documentação; lacunas dos requisitos; revisão dos schemas Z e suas obrigações de prova; revisão dos contratos e ADRs; riscos; perguntas bloqueantes; plano da primeira fatia e matriz de testes. Não gere implementação nem declare gates aprovados. A primeira fatia proposta é identidade/tenant e persistência de OS, com importação controlada dos dados locais, sem quebrar o frontend existente.
>
> Use os papéis e playbooks descritos quando agregarem valor. LangGraph serve para coordenação durável e revisão humana, RAG para documentos licenciados aplicáveis e MCP para acesso limitado a ferramentas. Avalie GraphRAG por benchmark, sem introduzi-lo por padrão. Preserve a distinção entre hipótese, confirmação pelo mecânico, execução e validação pós-reparo. Depois da revisão dos gates, apresente a menor implementação verificável para aprovação do plano.

## Checklist para o operador

- Código completo aberto; `public/`, `lib/`, `worker/`, `tests/`, arquivos de build e licenças disponíveis.
- GLBs e fotos de teste disponíveis separadamente. Este ZIP de documentação não os inclui.
- Não copiar credenciais temporárias de acesso ao repositório para a documentação; usar o mecanismo de autenticação do seu ambiente.
- Não fornecer `.env` real ao agente como contexto textual. Segredos ficam no gerenciador apropriado.
- Manter os dados reais da oficina fora das fixtures e dos exemplos de teste.
- Se usar um agente que não lê AGENTS automaticamente, anexar explicitamente este arquivo e exigir confirmação dos arquivos efetivamente lidos.
