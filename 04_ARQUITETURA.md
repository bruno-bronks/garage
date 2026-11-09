# 04 — Arquitetura alvo

PROPOSTA a revisar em ADR-001 a ADR-008. Objetivo: confiabilidade e rastreabilidade com complexidade operacional justificável.

## Separação de responsabilidades

| Unidade implantável | Responsabilidade | Armazenamento de autoridade |
|---|---|---|
| Web + BFF | sessão, UI, composição de leituras e adaptação de contratos; sem regra final de liberação | sessão/cache efêmero; sem ledger |
| Workshop Core | OS, escopo autorizado, jobs, evidências aceitas, estado dos casos, ledger manual e entrega | PostgreSQL transacional de sua propriedade |
| AI Orchestrator | planejamento durável de análises, recuperação de conhecimento, hipóteses e revisão; não decide entrega | checkpoints próprios e resultados versionados |
| Media/Spatial Service | upload, validação de arquivos, derivados, GLB/LOD, metadados e mapeamentos de geometria | objetos imutáveis e metadados próprios |
| Integration Gateway | adaptadores de referências, limites, credenciais, e opcional MCP de leitura | configuração/cofre; cache com licença e validade |

PostgreSQL pode ser uma instância gerenciada inicial, mas schemas/usuários separam proprietários. Nenhum serviço consulta tabelas de outro para contornar APIs. Broker NATS JetStream proposto; Redis é opcional para cache/rate limiting, nunca fonte de valores pagos. Não há service mesh obrigatório na primeira entrega.

## Por que o core reúne transições críticas

A entrega precisa conferir escopo, jobs, casos, avarias e saldo com uma visão consistente. Mantê-los no mesmo dono transacional evita uma falsa transação distribuída. Isso não elimina microserviços: IA, mídia e integrações são implantáveis independentes e comunicam por contratos. Se separar financeiro/execução em novos serviços, uma ADR precisa redefinir reservas/atestados de revisão e compensações antes de quebrar a atomicidade.

## Stack proposta e decisão de versões

- Web React + TypeScript e Three.js, reaproveitando assets e comportamentos existentes; framework e versão estável suportada definidos por ADR, não por maior número disponível.
- BFF/Core TypeScript com Fastify e validação por JSON Schema. Considerar NestJS somente se módulos/DI e experiência do time justificarem; não usar ambos para o mesmo papel.
- IA/mídia computacional em Python/FastAPI; LangGraph no fluxo de IA quando checkpoint/interrupção/retomada forem necessários.
- PostgreSQL, armazenamento S3 compatível, broker e OIDC; plataforma Kubernetes gerenciada como alvo, após dimensionamento.
- OpenAPI 3.1.2 e AsyncAPI 3.0.0 são baselines de contrato propostas por compatibilidade; existem versões mais novas e a escolha deve ser reavaliada com o toolchain.

Não migrar o frontend inteiro para outro framework antes de estabilizar autoridade de dados e contratos. Não inserir bibliotecas de IA no core transacional. Infraestrutura de dados gerenciada pode ser externa ao cluster para reduzir responsabilidade operacional.

## Fluxos

Comando humano → BFF → autenticação/membership → Core → transação de domínio + auditoria + outbox → resposta com revisão → publicador → broker → projeções/notificações autorizadas. A leitura do pátio pode ser eventual; a autorização de entrega lê o core.

Imagem → upload assinado → quarentena/validação → evento de mídia pronta → tarefa de IA → resultados candidatos com evidências → revisão humana → comando ao Core. A IA não persiste uma causa confirmada por possuir uma hipótese.

## Resiliência

Timeouts por integração; retry apenas onde idempotência é garantida; backoff e jitter; circuit breaker por provedor; limites de concorrência e orçamento; cancelamento de análise; DLQ com reprocessamento autorizado. Não repetir automaticamente uma consulta paga só porque o frontend não recebeu a resposta. Guardar a correlação para reconciliar.

## Evolução

Use Strangler Fig: adaptador de persistência substitui gradualmente as mutações locais. Cada fatia tem feature flag e reconciliação; não manter dois escritores independentes. O modo offline é uma fila de intenções e cache, não um banco paralelo que libera entrega sem servidor.
