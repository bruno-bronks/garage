# 15 — Cloud e Kubernetes

PROPOSTO. Provedor, região, orçamento e operação 24x7 pendentes. Não há autorização neste documento para criar recursos cobrados ou expor serviços.

## Plataforma mínima

Kubernetes gerenciado; ingress TLS; identidade OIDC; registry com digests; PostgreSQL gerenciado com PITR; objetos com versionamento/criptografia; broker com persistência; controlador GitOps; cofre; OTel Collector. Avaliar custo mínimo de ambientes e suporte antes de escolher o provedor.

## Workloads

Web/BFF/Core stateless, readiness/liveness distintas, graceful shutdown, requests/limits e PodDisruptionBudget. IA e mídia executam jobs com limites de concorrência, tamanho e tempo; GPU somente após benchmark. Upload/GLB/PDF não são processados no event loop do core. Autoscaling considera fila, CPU/memória e limites do fornecedor; não cria tempestade de chamadas pagas.

## Isolamento

Namespaces por ambiente/trust boundary; service accounts mínimas; Pod Security restrito; non-root, seccomp e filesystem read-only onde viável; default-deny de rede com exceções de DNS e destinos necessários; egress por allowlist. O CNI precisa aplicar NetworkPolicy. Multi-tenancy também requer políticas de linha/objeto e autorização na aplicação.

## Dados e recuperação

Backups com retenção definida, chaves recuperáveis e teste periódico de restore; RPO/RTO propostos em NFR-006 precisam de medição. Anexos e banco têm reconciliação de versões e referências; backup só de PostgreSQL não recupera fotos. Não armazenar arquivos permanentes no filesystem efêmero do pod.

## Custos e capacidade

Medir requisições, concorrência, duração da IA, tamanho de objetos, egress, retenção de logs e memória de renderização. Reservar orçamento por tenant e fila. Não assumir que o plano gratuito de uma API sustenta uma oficina em produção. Registrar limitações contratuais/licenças e estratégia de degradação.

## Gate operacional

Smoke por papel/tenant, carga identificada, perda de pod, indisponibilidade de provedor, restore completo e rollback compatível. A existência de um cluster não prova alta disponibilidade ou segurança.
