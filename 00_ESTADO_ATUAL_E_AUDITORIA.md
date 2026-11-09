# Estado atual e auditoria da baseline

OBSERVADO em 09/11/2026: Site versão 30, commit `2b01de05447e235c7e5505eee697c47f62adc825`. Código recuperado do repositório canônico. Não foram exportados dados dos usuários nem segredos do ambiente de produção.

## Método e evidência

Inventário estático de 191 arquivos textuais de primeira parte, aproximadamente 986 kB, excluindo bibliotecas vendorizadas, GLBs, imagens, bytecode e lockfile. Inspeção aprofundada dos módulos de negócio, Worker, integrações, criptografia, persistência, visualização, configuração e testes. O inventário lista hashes e pontos de entrada; não é auditoria linha a linha de dependências nem varredura de vulnerabilidades. O lockfile foi identificado, mas seu conteúdo não foi reavaliado como SCA nesta etapa.

`node --test tests/*.test.mjs`: 149 testes, 149 aprovados, zero falhas, na cópia recuperada. Build e QA visual da versão 30 constam do histórico do projeto; não foram reexecutados nesta rodada documental. Não houve teste com scanner físico, ensaio automotivo, prova formal Z, teste de invasão ou verificação gráfica por GPU nesta rodada.

## Mapa concreto

| Área | Arquivos principais | Situação |
|---|---|---|
| Navegação e estado | `public/app.js`, `navigation.js` | SPA de módulos JS, persistência `bronks-garage-v1` |
| Recepção | `reception-state.js`, `reception-page.js`, `reception-photos.js` | OS numerada, cliente/veículo e fotos revisadas |
| Identificação visual | `lib/vision-agents.mjs`, `vision-verification.mjs`, `public/vision-policy.js` | identificação, leitura, detecção e revisão; não há métrica calibrada de precisão comprovada |
| Diagnóstico | `public/mechanical-domain.js`, `lib/mechanical-agents.mjs` | evidências, hipóteses e confirmação/validação declaradas pelo profissional |
| Tempo e serviços | `service-time.js`, `service-execution.js` | início/término por clique, relógio do navegador e tempo contínuo |
| Fechamento | `order-workflow.js`, `order-workflow-page.js` | snapshots, autorizações, recebimentos manuais, estornos e entrega |
| 3D | `scene.js`, `powertrain-scene.js`, `engine-mapping.js`, `vehicle-xray.js`, `xray-workflow.js` | carrocerias GLB, esquema interno ilustrativo e vínculo explícito de malha de motor quando disponível |
| Referências | `lib/olp-api.mjs`, `lib/oem-api.mjs` | conectores HTTP; disponibilidade/cobertura depende da configuração/licença |
| Chaves | `lib/olp-vault.mjs`, `db/schema.ts`, `drizzle/0000_wide_dorian_gray.sql` | AES-GCM e tabela `integration_secrets`, isolada por usuário autenticado |
| Hosting | `worker/index.ts`, `vite.config.ts`, `scripts/run-framework.mjs` | Vinext/React, Cloudflare Worker e adapter da hospedagem |
| Anexos | `public/photo-store.js` | IndexedDB `bronks-garage-assets`; fotos e GLBs não viram automaticamente arquivos do servidor |

## Rotas existentes

- GET `/api/vision/status`; POST `/api/vision/analyze`.
- POST `/api/mechanical/extract` e `/api/mechanical/analyze`.
- GET `/api/oem/status`; POST `/api/oem/query`.
- GET `/api/technical/status`; POST `/api/technical/query`.
- GET/PUT/DELETE `/api/integrations/olp`.

Não foram encontrados endpoints de CRUD compartilhado para OS, autorização, execução, recebimentos ou entrega. `db/schema.ts` não é um banco operacional da oficina. O schema de exemplo em `examples/d1/` não comprova implementação de domínio.

## Achados prioritários

| ID | Constatação/risco | Prioridade e ação |
|---|---|---|
| AUD-01 | Registros operacionais e histórico editáveis no cliente | P0 antes de multiusuário: autoridade transacional e autorização no servidor |
| AUD-02 | Exportação JSON de `app.js` não inclui blobs do IndexedDB | P0 na migração: inventário de anexos, hashes e exportação/importação conjunta |
| AUD-03 | `authorizedJob` e conferência de itens aceitam correspondência por nome | P1: IDs de escopo/revisão imutáveis; testes de colisão e quantidade |
| AUD-04 | Instantes reais dependem do relógio e identidade digitada pelo operador | P1: ator autenticado, servidor marca recebimento, preservar instante declarado separado |
| AUD-05 | Parte das mutações usa estado compartilhado e `log/persist`; não há transação multiusuário | P0: concorrência, idempotência e rollback de persistência no servidor |
| AUD-06 | Modelo da baseline cria cadastro de veículo para cada entrada | P1: separar Vehicle físico de WorkOrder/Visit; migração sem fundir placas por inferência |
| AUD-07 | Escopos de tenant/papéis de negócio não existem como autoridade operacional | P0: identidade, membership, RBAC e isolamento por tenant em cada comando |
| AUD-08 | Esquema interno não é reprodução OEM de cada modelo | P0 para alegar exatidão: geometria, fonte, versão e validação profissional |
| AUD-09 | Filtros numéricos/segunda análise de IA são salvaguardas, não prova de diagnóstico | P1: conjunto de avaliação, abstenção, evidência e revisão humana |
| AUD-10 | Identidade do cofre depende de cabeçalhos da hospedagem confiável | P0 no porte: o novo ingress deve remover cabeçalhos forjáveis e validar tokens; não copiar essa confiança cegamente |
| AUD-11 | GLBs e previews volumosos entram no pacote de publicação | P1: objetos imutáveis/CDN; o histórico registrou timeout no envio e sucesso com build remoto |
| AUD-12 | Não há banco central de auditoria, cobrança bancária, emissão fiscal ou aceite remoto certificado | Pendente: especificar integrações e fronteiras; não simular recursos em produção |

P0/P1 são prioridades de evolução, não alegação de exploração bem-sucedida ou falha em produção. O acesso privado atual não substitui controles de domínio no servidor.

## Preservar

Regras de evidência, limites de arquivos, proteção contra redirecionamento de credenciais, valores em centavos, snapshots e bloqueios de entrega têm valor e devem virar testes de caracterização. Não copiar sem revisão as exceções dos cadastros demo, o fallback por nome, o relógio confiado ao cliente ou a dependência de contexto do provedor de hosting.
