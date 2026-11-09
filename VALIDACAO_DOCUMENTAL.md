# Validação documental — 09/11/2026

Baseline: versão 30, commit `2b01de05447e235c7e5505eee697c47f62adc825`.

## Evidências obtidas

| Verificação | Resultado e alcance |
|---|---|
| Leitura do projeto | Inventário de 191 arquivos textuais próprios, com hashes; revisão aprofundada dos módulos críticos. Não representa revisão manual linha por linha de todas as dependências. |
| Assets | Metadados e hashes de 14 GLBs inventariados. Não foi certificada a fidelidade mecânica/OEM nem a licença de cada asset. |
| Testes existentes | `node --test tests/*.test.mjs`: 149 aprovados, zero falhas, na baseline recuperada. Não são testes implementados para a arquitetura futura. |
| Integridade do código | `git status --porcelain` vazio após o trabalho; nenhuma implementação alterada ou publicação realizada. |
| Markdown | Links relativos locais verificados e cercas de código balanceadas em todo o pacote. |
| OpenAPI | Bloco principal do arquivo 07 carregado como YAML; referências internas resolvidas; schemas verificados; contrato OpenAPI 3.1.2 validado com openapi-spec-validator. |
| AsyncAPI | Bloco principal do arquivo 07 carregado como YAML; referências internas resolvidas; payloads verificados; documento validado contra o schema oficial AsyncAPI 3.0.0, sem erros. |
| Credenciais | Nenhuma credencial incorporada intencionalmente; verificação de padrões de chave e inventário somente de nomes de variáveis. Isso não constitui auditoria completa de vazamento. |

## Limites e pendências

- Os contratos completos do núcleo no arquivo 07 passaram na validação normativa. O catálogo complementar 35 define capacidades que ainda exigem detalhamento e validação de schemas antes da respectiva implementação.
- A Notação Z apresenta uma especificação abstrata e obrigações de prova. Não foi executado typechecker/provador; não há alegação de prova formal concluída.
- Os diagramas Mermaid estão em texto para renderização no ambiente de destino. Não houve certificação visual de cada renderizador.
- Não foram executados build, SAST, DAST, teste de carga, QA de GPU/3D, teste físico de scanner, teste de restauração em produção ou homologação de fornecedor nesta etapa documental.
- ADRs e arquitetura futura são propostas; todos os gates exigem revisão com evidências. Este relatório não aprova os gates.
- O pacote contém documentação. Código-fonte, dependências, fotos, GLBs e segredos devem ser disponibilizados separadamente no ambiente de desenvolvimento.

## Schema usado na validação de eventos

URL: https://raw.githubusercontent.com/asyncapi/spec-json-schemas/master/schemas/3.0.0.json

SHA-256 do conteúdo consultado: `1786a007ac00344a8f529e5a6fc5db786b0be6757e0b94a8b95a8a6a52b7fe9a`.

## Repetição no Antigravity

1. Conferir o commit aberto e compará-lo com a baseline auditada.
2. Ler AGENTS.md e ANTIGRAVITY_START.md; registrar divergências antes de mudar código.
3. Reexecutar os testes da baseline e validar contratos com ferramentas versionadas no futuro pipeline.
4. Refinar requisitos, Z, contratos e ADRs da primeira fatia; registrar decisões e aprovações sem tratar este pacote como implementação pronta.
