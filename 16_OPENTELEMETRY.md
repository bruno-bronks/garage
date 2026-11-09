# 16 — OpenTelemetry

Instrumentação proposta, ainda não existente no fluxo operacional atual.

## Propagação

W3C trace context em HTTP; transportar traceparent/tracestate em mensagens via headers suportados; span links para consumo/reprocessamento assíncrono. Request ID e command ID permanecem distintos de trace ID. Validar contexto vindo do cliente; não aceitar baggage como autorização.

## Spans de negócio

`workorder.create`, `quote.authorize`, `job.start`, `job.finish`, `case.confirm`, `case.validate`, `ledger.record`, `delivery.commit`, `outbox.publish`, `analysis.run`, `retrieval.query`, `asset.process`. Não gravar texto integral de relatório, fotos, chave, placa, telefone ou nome no span.

## Atributos e cardinalidade

service.name/version, deployment.environment.name, operation, outcome, error.type, spec_revision e provider são campos controlados. IDs de OS/tenant podem existir em logs/traces de acesso restrito conforme política; nunca como label irrestrita de métricas. Correlacionar auditoria por command/request IDs sem expor payload sensível.

## Métricas

Contadores de comandos por resultado; duração de API; fila/outbox lag; conflitos de revisão; replays; tenant-policy-denied; bloqueios de entrega por categoria; uso de IA/tokens/timeout; arquivos rejeitados; mapping incompatível. Histograms com buckets apropriados; dashboards distinguem erro do core de erro do provedor.

## Collector e exportação

Receber OTLP, limitar memória/lote, filtrar dados sensíveis e exportar para backend escolhido. Criptografia/autenticação entre serviços e collector. Sampling de traces considera erros e operações críticas com retenção controlada; auditoria de negócio não depende da amostragem de traces.

## Testes

Uma jornada gera correlação ponta a ponta, incluindo outbox e análise; nenhum segredo aparece nos exports; cardinalidade permanece no orçamento; perda do backend de telemetria não bloqueia a entrega transacional nem causa crescimento ilimitado de memória.
