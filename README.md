# Bronk’s Garage — pacote de engenharia para o Antigravity

Data: 09/11/2026. Baseline inspecionada: versão publicada 30, commit `2b01de05447e235c7e5505eee697c47f62adc825`.
Natureza: documentação de transição e especificação; nenhuma implementação nova, migração, contratação ou publicação foi feita neste trabalho.

## Comece aqui

1. Abra uma cópia completa do projeto no Antigravity. Este pacote contém documentação, não substitui o código, as dependências ou os modelos GLB.
2. Coloque `AGENTS.md` na raiz do projeto. Guarde os demais arquivos em uma pasta de documentação, preservando a estrutura e ajustando os links caso os mova.
3. Leia [AGENTS.md](AGENTS.md), [estado atual](00_ESTADO_ATUAL_E_AUDITORIA.md) e [plano mestre](MASTER_SPEC.md).
4. Siga a cadeia abaixo na ordem. Cada estágio tem saída e critério de passagem em [governança SDD](02_SPEC_DRIVEN_DEVELOPMENT.md). Documento escrito não significa gate aprovado.
5. Primeiro comando ao agente: use o prompt de [início no Antigravity](ANTIGRAVITY_START.md). Ele exige leitura e análise antes de permitir código.

## Fluxo obrigatório

| Ordem | Estágio | Arquivo |
|---|---|---|
| 1 | REQUISITOS | [01](01_REQUISITOS.md) |
| 2 | Spec-Driven Development | [02](02_SPEC_DRIVEN_DEVELOPMENT.md) |
| 3 | Notação Z | [03](03_NOTACAO_Z.md) |
| 4 | Arquitetura | [04](04_ARQUITETURA.md) |
| 5 | C4 Model | [05](05_C4_MODEL.md) |
| 6 | Design Patterns | [06](06_DESIGN_PATTERNS.md) |
| 7 | OpenAPI + AsyncAPI | [07](07_OPENAPI_ASYNCAPI.md) |
| 8 | Microserviços | [08](08_MICROSSERVICOS.md) |
| 9 | TDD | [09](09_TDD.md) |
| 10 | SAST + SBOM | [10](10_SAST_SBOM.md) |
| 11 | Quality Gates | [11](11_QUALITY_GATES.md) |
| 12 | CI/CD | [12](12_CI_CD.md) |
| 13 | DAST | [13](13_DAST.md) |
| 14 | GitOps | [14](14_GITOPS.md) |
| 15 | Cloud / Kubernetes | [15](15_CLOUD_KUBERNETES.md) |
| 16 | OpenTelemetry | [16](16_OPENTELEMETRY.md) |
| 17 | Observabilidade | [17](17_OBSERVABILIDADE.md) |
| 18 | Feedback | [18](18_FEEDBACK.md) |
| 19 | Melhoria contínua | [19](19_MELHORIA_CONTINUA.md) |

Segurança e requisitos operacionais são desenhados desde o começo. A ordem acima determina as dependências e a aprovação dos artefatos; não exige esperar o DAST para pensar em segurança.

## Complementos obrigatórios

- [Catálogo de contratos por capacidade](35_CATALOGO_DE_CONTRATOS.md).
- [Dados, identidade e sincronização](20_DADOS_E_SINCRONIZACAO.md).
- [Agentes, skills operacionais, RAG, GraphRAG e MCP](21_IA_AGENTES_RAG_MCP.md).
- [3D, AR, VR e motion](22_3D_AR_VR_MOTION.md).
- [Segurança e privacidade](23_SEGURANCA_PRIVACIDADE.md).
- [Migração e importação](24_MIGRACAO.md).
- [Backlog e dependências](25_BACKLOG.md), [rastreabilidade](26_RASTREABILIDADE.md), [ADRs](27_DECISOES.md).
- [Riscos](28_RISCOS.md), [runbooks](29_RUNBOOKS.md), [fontes](30_FONTES.md), [decisões abertas](31_DECISOES_ABERTAS.md).
- [Variáveis e dependências](33_VARIAVEIS_E_DEPENDENCIAS.md) e [assets/licenças](34_ASSETS_E_LICENCAS.md).
- [Inventário dos arquivos analisados](32_INVENTARIO_FONTE.md), `specs/`, `adr/` e `playbooks/`.

Veja o [relatório de validação](VALIDACAO_DOCUMENTAL.md) e o [manifesto com hashes](MANIFESTO_DOCUMENTAL.md).

## Estados dos artefatos

`OBSERVADO` = constatado no código/testes. `PROPOSTO` = arquitetura a avaliar. `PENDENTE` = falta evidência/decisão. Todos os gates da arquitetura futura estão pendentes de revisão; os 149 testes aprovados pertencem à baseline existente, não certificam o sistema futuro.

Não há promessa de diagnóstico infalível, diagramas OEM universais, reconstrução exata por uma foto, operação de scanner em tempo real ou conformidade certificada. Esses resultados dependem de dados, licenças, validação e testes específicos.
