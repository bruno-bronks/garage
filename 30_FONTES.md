# 30 — Fontes primárias consultadas e política de atualização

Consulta em 09/11/2026. Links são referências técnicas, não prova de que a plataforma foi certificada ou de que as ferramentas já foram implantadas. Resumos são curtos; os desenhos deste pacote são propostas específicas do projeto.

| Tema | Referência primária | Uso no pacote |
|---|---|---|
| Z | [Spivey — publicação](https://www.oriel.ox.ac.uk/people/michael-spivey/) e [manual do autor em repositório acadêmico](https://people.cs.nott.ac.uk/pszrq/files/ZnotationManual.pdf) | base de schemas, tipos e invariantes; verificar concretização com toolchain próprio |
| C4 | [C4 Model](https://c4model.com/) e [diagramas](https://c4model.com/diagrams) | níveis de abstração e vistas de apoio |
| OpenAPI | [3.1.2](https://spec.openapis.org/oas/v3.1.2.html) e [3.2.1](https://spec.openapis.org/oas/v3.2.1.html) | baseline 3.1.2 proposta por compatibilidade; não alegada como última versão |
| AsyncAPI | [3.0.0](https://www.asyncapi.com/docs/reference/specification/v3.0.0) | baseline proposta para contratos de evento; rever suporte a versões posteriores no toolchain |
| LangGraph | [interrupt](https://reference.langchain.com/python/langgraph/types/interrupt) | retomada e necessidade de checkpoint; efeitos podem reexecutar |
| GraphRAG | [indexação](https://microsoft.github.io/graphrag/index/overview/) e [consulta](https://microsoft.github.io/graphrag/query/overview/) | alternativa condicional; distinguir recuperação local de resumos globais |
| MCP | [segurança](https://modelcontextprotocol.io/docs/2026-07-28/tutorials/security/security_best_practices) | escopo de ferramentas, SSRF e não repassar tokens indevidamente |
| Kubernetes | [multi-tenancy](https://kubernetes.io/docs/concepts/security/multi-tenancy/) | namespace não é isolamento suficiente por si só |
| OTel | [signals](https://opentelemetry.io/docs/concepts/signals/) e [métricas](https://opentelemetry.io/docs/concepts/signals/metrics/) | sinais e controle de cardinalidade |
| OpenGitOps | [princípios](https://opengitops.dev/) | estado declarado/versionado, pull e reconciliação |
| SLSA | [build track](https://slsa.dev/spec/v1.2/build-track-basics) | provenance e requisitos de cadeia de build |
| CycloneDX | [visão da especificação](https://cyclonedx.org/specification/overview/) | inventário/SBOM e proveniência de componentes |
| OWASP ASVS | [site oficial](https://asvs.owasp.org/) | referência versionada de requisitos de segurança |

## Atualização controlada

Revalidar versões de framework, SDK, modelos de IA, specs e serviços antes de implementar/atualizar dependências. Registrar a versão efetivamente utilizada, data e decisão. “Latest” não é pin de release. Documento comercial de fornecedor não substitui licença ou fonte aplicável de reparo.

O corpus técnico automotivo e as licenças dos modelos 3D não foram adquiridos nem validados por essa pesquisa de engenharia de software. Esses são pré-requisitos de produto, separados das fontes acima.
