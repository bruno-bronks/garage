# 07 — OpenAPI e AsyncAPI

PROPOSTO, revisão de contrato 0.1.0. Os blocos YAML são contratos de desenho do núcleo, não endpoints novos existentes. G07 exige validação normativa, exemplos, lint, compatibilidade de SDK/parser e revisão dos consumidores. Nesta entrega, sintaxe, referências internas e schemas foram preparados para verificação local; o relatório final informa exatamente o que foi executado.

## Política de comandos

- OIDC/JWT resolvido no servidor; o ator não é aceito como autoridade em um campo do body. X-Tenant-Id é seleção validada por membership.
- Toda mutação usa Idempotency-Key, ligada a tenant, rota e hash canônico do payload. Mesmo payload retorna o resultado original; diferente retorna 409. Conferir replay antes de rejeitar o If-Match antigo do comando já concluído.
- Mutação de OS existente exige If-Match do agregado; ausente 428, divergente 412. Comando e ledger/outbox/auditoria compartilham transação. Falha antes do commit não aparenta sucesso.
- Dados não encontrados fora do escopo não devem revelar existência de outro tenant. 403 se refere à permissão de operação/contexto; 404 pode mascarar recurso fora do escopo.
- APIs de consulta pagas têm semântica explícita de resultado desconhecido/cota; retry automático não é política universal.
- `ValidateCase outcome=failed/inconclusive` registra o ensaio e mantém o caso aberto; somente passed com precondições completas aceita o reparo.
- Readiness é informativo. DeliverOrder revalida tudo na mesma transação; o frontend não apresenta a consulta anterior como autorização irrevogável.

## Catálogo complementar a formalizar no mesmo padrão

GET/POST clients e vehicles; revisão/consulta de variante técnica; GET catalogue e quote revisions; GET jobs/cases/evidence; GET analyses/{id} e POST analyses/{id}/cancel/reviews; POST assets/{id}/complete e GET asset metadata/download grant; GET licensed-documents e mappings; POST mapping revisions/reviews; GET audit e read models. Paginação por cursor, filtro autorizado, limites e schemas precisam estar completos antes da implementação de cada recurso. CRUD genérico não pode contornar comandos críticos.

O contrato abaixo cobre criação/leitura de OS, todos os comandos críticos listados, readiness, solicitação de análise e autorização de upload. Não é um arquivo exaustivo de todas as APIs da plataforma. No alvo, extrair os blocos para arquivos canônicos apenas após revisão; não manter duas fontes divergentes.

## OpenAPI 3.1.2 — núcleo

```yaml
openapi: 3.1.2
info:
  title: Bronks Garage Core — contrato de desenho
  version: 0.1.0
  description: PROPOSTO. Não representa endpoints já implementados. Núcleo de comandos
    críticos; ampliar o catálogo antes de G07.
servers:
- url: https://api.staging.example.invalid
security:
- bearerAuth: []
paths:
  /v1/work-orders:
    post:
      operationId: createWorkOrder
      parameters:
      - $ref: '#/components/parameters/Tenant'
      - $ref: '#/components/parameters/Idempotency'
      requestBody:
        required: true
        content:
          application/json:
            schema:
              $ref: '#/components/schemas/CreateWorkOrder'
      responses:
        '201':
          description: OS criada; instante de recebimento do servidor e número único
            registrados
          content:
            application/json:
              schema:
                $ref: '#/components/schemas/WorkOrderView'
        '400': &id001
          description: Contrato inválido
          content:
            application/json:
              schema:
                $ref: '#/components/schemas/Error'
        '401': &id002
          description: Não autenticado
          content:
            application/json:
              schema:
                $ref: '#/components/schemas/Error'
        '403': &id003
          description: Papel ou tenant não autorizado
          content:
            application/json:
              schema:
                $ref: '#/components/schemas/Error'
        '404': &id004
          description: Recurso não encontrado no escopo autorizado
          content:
            application/json:
              schema:
                $ref: '#/components/schemas/Error'
        '409': &id005
          description: Estado, saldo, escopo ou idempotência conflitante
          content:
            application/json:
              schema:
                $ref: '#/components/schemas/Error'
        '412': &id006
          description: Revisão obsoleta
          content:
            application/json:
              schema:
                $ref: '#/components/schemas/Error'
        '428': &id007
          description: Precondição obrigatória ausente
          content:
            application/json:
              schema:
                $ref: '#/components/schemas/Error'
        '429': &id008
          description: Limite atingido
          content:
            application/json:
              schema:
                $ref: '#/components/schemas/Error'
        '503': &id009
          description: Indisponibilidade explícita
          content:
            application/json:
              schema:
                $ref: '#/components/schemas/Error'
  /v1/work-orders/{orderId}:
    get:
      operationId: getWorkOrder
      parameters:
      - $ref: '#/components/parameters/Tenant'
      - $ref: '#/components/parameters/OrderId'
      responses:
        '200':
          description: Projeção autorizada com revisão
          content:
            application/json:
              schema:
                $ref: '#/components/schemas/WorkOrderView'
        '400': *id001
        '401': *id002
        '403': *id003
        '404': *id004
        '409': *id005
        '412': *id006
        '428': *id007
        '429': *id008
        '503': *id009
  /v1/work-orders/{orderId}/commands:
    post:
      operationId: executeWorkOrderCommand
      parameters:
      - $ref: '#/components/parameters/Tenant'
      - $ref: '#/components/parameters/OrderId'
      - $ref: '#/components/parameters/Idempotency'
      - $ref: '#/components/parameters/IfMatch'
      requestBody:
        required: true
        content:
          application/json:
            schema:
              $ref: '#/components/schemas/WorkOrderCommand'
      responses:
        '200':
          description: Comando aplicado ou replay do resultado original
          content:
            application/json:
              schema:
                $ref: '#/components/schemas/CommandResult'
        '400': *id001
        '401': *id002
        '403': *id003
        '404': *id004
        '409': *id005
        '412': *id006
        '428': *id007
        '429': *id008
        '503': *id009
  /v1/work-orders/{orderId}/delivery-readiness:
    get:
      operationId: getDeliveryReadiness
      parameters:
      - $ref: '#/components/parameters/Tenant'
      - $ref: '#/components/parameters/OrderId'
      responses:
        '200':
          description: Conferência informativa; DeliverOrder revalida na transação
          content:
            application/json:
              schema:
                $ref: '#/components/schemas/Readiness'
        '400': *id001
        '401': *id002
        '403': *id003
        '404': *id004
        '409': *id005
        '412': *id006
        '428': *id007
        '429': *id008
        '503': *id009
  /v1/analyses:
    post:
      operationId: requestAnalysis
      parameters:
      - $ref: '#/components/parameters/Tenant'
      - $ref: '#/components/parameters/Idempotency'
      requestBody:
        required: true
        content:
          application/json:
            schema:
              $ref: '#/components/schemas/AnalysisRequest'
      responses:
        '202':
          description: Análise enfileirada, sem diagnóstico confirmado
          content:
            application/json:
              schema:
                $ref: '#/components/schemas/AnalysisView'
        '400': *id001
        '401': *id002
        '403': *id003
        '404': *id004
        '409': *id005
        '412': *id006
        '428': *id007
        '429': *id008
        '503': *id009
  /v1/assets/upload-grants:
    post:
      operationId: createUploadGrant
      parameters:
      - $ref: '#/components/parameters/Tenant'
      - $ref: '#/components/parameters/Idempotency'
      requestBody:
        required: true
        content:
          application/json:
            schema:
              $ref: '#/components/schemas/UploadRequest'
      responses:
        '201':
          description: URL curta e restrita a objeto; hash/MIME ainda serão verificados
          content:
            application/json:
              schema:
                $ref: '#/components/schemas/UploadGrant'
        '400': *id001
        '401': *id002
        '403': *id003
        '404': *id004
        '409': *id005
        '412': *id006
        '428': *id007
        '429': *id008
        '503': *id009
components:
  securitySchemes:
    bearerAuth:
      type: http
      scheme: bearer
      bearerFormat: JWT
  parameters:
    Tenant:
      name: X-Tenant-Id
      in: header
      required: true
      description: Seleção de oficina, validada contra a identidade autenticada; não
        é prova de autorização.
      schema: &id010
        type: string
        format: uuid
    Idempotency:
      name: Idempotency-Key
      in: header
      required: true
      schema:
        type: string
        minLength: 16
        maxLength: 128
    IfMatch:
      name: If-Match
      in: header
      required: true
      schema:
        type: string
        pattern: ^"[0-9]+"$
    OrderId:
      name: orderId
      in: path
      required: true
      schema: *id010
  schemas:
    Error:
      type: object
      additionalProperties: false
      properties:
        code: &id011
          type: string
          minLength: 1
          maxLength: 500
        message: *id011
        requestId: *id010
        details:
          type: array
          items:
            type: object
            additionalProperties: false
            properties:
              field: *id011
              reason: *id011
            required:
            - field
            - reason
      required:
      - code
      - message
      - requestId
    Evidence:
      type: object
      additionalProperties: false
      properties:
        id: *id010
        kind:
          type: string
          enum:
          - dtc
          - measurement
          - observation
          - test_result
          - specification
        sourceAssetId: *id010
        locator: *id011
        literal:
          type: string
          minLength: 1
          maxLength: 3000
        unit:
          type:
          - string
          - 'null'
        conditions: *id011
        observedAt:
          type:
          - string
          - 'null'
          format: date-time
      required:
      - id
      - kind
      - locator
      - literal
      - conditions
    ScopeItem:
      type: object
      additionalProperties: false
      properties:
        scopeItemId: *id010
        catalogRevisionId: *id010
        quantity:
          type: integer
          minimum: 1
          maximum: 999
        unitPriceCents: &id012
          type: integer
          minimum: 0
          maximum: 9007199254740991
        description: *id011
      required:
      - scopeItemId
      - catalogRevisionId
      - quantity
      - unitPriceCents
      - description
    CreateWorkOrder:
      type: object
      additionalProperties: false
      properties:
        clientId: *id010
        vehicleId: *id010
        variantId:
          type:
          - string
          - 'null'
          format: uuid
        reportedReceivedAt:
          type: string
          format: date-time
        complaint: *id011
        keysReceived:
          type: integer
          minimum: 0
          maximum: 10
        belongings: *id011
      required:
      - clientId
      - vehicleId
      - reportedReceivedAt
      - complaint
      - keysReceived
    WorkOrderView:
      type: object
      additionalProperties: false
      properties:
        id: *id010
        revision:
          type: integer
          minimum: 1
        vehicleId: *id010
        status:
          type: string
          enum:
          - open
          - delivered
        etag: *id011
      required:
      - id
      - revision
      - vehicleId
      - status
      - etag
    CommandResult:
      type: object
      additionalProperties: false
      properties:
        commandId: *id010
        outcome:
          type: string
          enum:
          - applied
          - replayed
        workOrderId: *id010
        revision:
          type: integer
          minimum: 1
        eventIds:
          type: array
          items: *id010
      required:
      - commandId
      - outcome
      - workOrderId
      - revision
      - eventIds
    AnalysisRequest:
      type: object
      additionalProperties: false
      properties:
        workOrderId: *id010
        workOrderRevision:
          type: integer
          minimum: 1
        kind:
          type: string
          enum:
          - vehicle_identity
          - external_damage
          - mechanical_hypotheses
        assetIds:
          type: array
          minItems: 1
          maxItems: 8
          items: *id010
        evidenceIds:
          type: array
          items: *id010
      required:
      - workOrderId
      - workOrderRevision
      - kind
      - assetIds
    AnalysisView:
      type: object
      additionalProperties: false
      properties:
        id: *id010
        status:
          type: string
          enum:
          - queued
          - running
          - awaiting_review
          - completed
          - abstained
          - failed
          - cancelled
        sourceRevision:
          type: integer
          minimum: 1
        resultAssetId:
          type:
          - string
          - 'null'
          format: uuid
        reviewRequired:
          type: boolean
          const: true
      required:
      - id
      - status
      - sourceRevision
      - resultAssetId
      - reviewRequired
    UploadRequest:
      type: object
      additionalProperties: false
      properties:
        workOrderId: *id010
        fileName: *id011
        contentType:
          type: string
          enum:
          - image/jpeg
          - image/png
          - image/webp
          - application/pdf
          - model/gltf-binary
        sizeBytes:
          type: integer
          minimum: 1
          maximum: 83886080
        sha256:
          type: string
          pattern: ^[a-f0-9]{64}$
      required:
      - workOrderId
      - fileName
      - contentType
      - sizeBytes
      - sha256
    UploadGrant:
      type: object
      additionalProperties: false
      properties:
        assetId: *id010
        uploadUrl:
          type: string
          format: uri
        expiresAt:
          type: string
          format: date-time
        requiredHeaders:
          type: object
          additionalProperties:
            type: string
      required:
      - assetId
      - uploadUrl
      - expiresAt
      - requiredHeaders
    Readiness:
      type: object
      additionalProperties: false
      properties:
        ready:
          type: boolean
        revision:
          type: integer
          minimum: 1
        blockingCodes:
          type: array
          items: *id011
      required:
      - ready
      - revision
      - blockingCodes
    ReviseQuote:
      type: object
      additionalProperties: false
      properties:
        commandId: *id010
        type:
          type: string
          const: ReviseQuote
        payload:
          type: object
          additionalProperties: false
          properties:
            items:
              type: array
              minItems: 1
              items:
                $ref: '#/components/schemas/ScopeItem'
            discountCents: *id012
            reason: *id011
          required:
          - items
          - discountCents
          - reason
      required:
      - commandId
      - type
      - payload
    AuthorizeQuote:
      type: object
      additionalProperties: false
      properties:
        commandId: *id010
        type:
          type: string
          const: AuthorizeQuote
        payload:
          type: object
          additionalProperties: false
          properties:
            quoteRevisionId: *id010
            decision:
              type: string
              enum:
              - approved
              - rejected
              - revoked
            declaredBy: *id011
            channel:
              type: string
              enum:
              - in_person
              - phone
              - whatsapp
              - email
              - remote_verified
            evidenceAssetId: *id010
            reference: *id011
          required:
          - quoteRevisionId
          - decision
          - declaredBy
          - channel
          - reference
      required:
      - commandId
      - type
      - payload
    CreateJob:
      type: object
      additionalProperties: false
      properties:
        commandId: *id010
        type:
          type: string
          const: CreateJob
        payload:
          type: object
          additionalProperties: false
          properties:
            scopeItemId: *id010
            executionUnit:
              type: integer
              minimum: 1
            professionalId: *id010
            plannedStartAt:
              type:
              - string
              - 'null'
              format: date-time
            durationMinutes:
              type: integer
              minimum: 1
              maximum: 525600
          required:
          - scopeItemId
          - executionUnit
          - professionalId
          - durationMinutes
      required:
      - commandId
      - type
      - payload
    StartJob:
      type: object
      additionalProperties: false
      properties:
        commandId: *id010
        type:
          type: string
          const: StartJob
        payload:
          type: object
          additionalProperties: false
          properties:
            jobId: *id010
            reportedDeviceAt:
              type:
              - string
              - 'null'
              format: date-time
          required:
          - jobId
      required:
      - commandId
      - type
      - payload
    FinishJob:
      type: object
      additionalProperties: false
      properties:
        commandId: *id010
        type:
          type: string
          const: FinishJob
        payload:
          type: object
          additionalProperties: false
          properties:
            jobId: *id010
            reportedDeviceAt:
              type:
              - string
              - 'null'
              format: date-time
            notes: *id011
          required:
          - jobId
      required:
      - commandId
      - type
      - payload
    AppendEvidence:
      type: object
      additionalProperties: false
      properties:
        commandId: *id010
        type:
          type: string
          const: AppendEvidence
        payload:
          type: object
          additionalProperties: false
          properties:
            evidence:
              $ref: '#/components/schemas/Evidence'
          required:
          - evidence
      required:
      - commandId
      - type
      - payload
    ConfirmCase:
      type: object
      additionalProperties: false
      properties:
        commandId: *id010
        type:
          type: string
          const: ConfirmCase
        payload:
          type: object
          additionalProperties: false
          properties:
            caseId: *id010
            variantRevisionId: *id010
            componentId: *id010
            cause: *id011
            mechanism: *id011
            test: &id013
              type: object
              additionalProperties: false
              properties:
                testEvidenceId: *id010
                conditions: *id011
                result: *id011
                criterion: *id011
                referenceDocumentRevisionId: *id010
              required:
              - testEvidenceId
              - conditions
              - result
              - criterion
              - referenceDocumentRevisionId
          required:
          - caseId
          - variantRevisionId
          - componentId
          - cause
          - mechanism
          - test
      required:
      - commandId
      - type
      - payload
    ValidateCase:
      type: object
      additionalProperties: false
      properties:
        commandId: *id010
        type:
          type: string
          const: ValidateCase
        payload:
          type: object
          additionalProperties: false
          properties:
            caseId: *id010
            test: *id013
            outcome:
              type: string
              enum:
              - passed
              - failed
              - inconclusive
          required:
          - caseId
          - test
          - outcome
      required:
      - commandId
      - type
      - payload
    RecordReceipt:
      type: object
      additionalProperties: false
      properties:
        commandId: *id010
        type:
          type: string
          const: RecordReceipt
        payload:
          type: object
          additionalProperties: false
          properties:
            amountCents:
              type: integer
              minimum: 1
              maximum: 9007199254740991
            method:
              type: string
              enum:
              - cash
              - pix_manual
              - card_manual
              - transfer_manual
              - other
            reference: *id011
            receiptEvidenceAssetId: *id010
          required:
          - amountCents
          - method
          - reference
      required:
      - commandId
      - type
      - payload
    ReverseReceipt:
      type: object
      additionalProperties: false
      properties:
        commandId: *id010
        type:
          type: string
          const: ReverseReceipt
        payload:
          type: object
          additionalProperties: false
          properties:
            receiptId: *id010
            reason: *id011
            reconciliationReference: *id011
          required:
          - receiptId
          - reason
          - reconciliationReference
      required:
      - commandId
      - type
      - payload
    DeliverOrder:
      type: object
      additionalProperties: false
      properties:
        commandId: *id010
        type:
          type: string
          const: DeliverOrder
        payload:
          type: object
          additionalProperties: false
          properties:
            releasedTo: *id011
            checklist:
              type: object
              additionalProperties: false
              properties:
                qualityReviewed:
                  type: boolean
                  const: true
                itemsReturned:
                  type: boolean
                  const: true
                instructionsGiven:
                  type: boolean
                  const: true
              required:
              - qualityReviewed
              - itemsReturned
              - instructionsGiven
            notes: *id011
          required:
          - releasedTo
          - checklist
      required:
      - commandId
      - type
      - payload
    WorkOrderCommand:
      oneOf:
      - $ref: '#/components/schemas/ReviseQuote'
      - $ref: '#/components/schemas/AuthorizeQuote'
      - $ref: '#/components/schemas/CreateJob'
      - $ref: '#/components/schemas/StartJob'
      - $ref: '#/components/schemas/FinishJob'
      - $ref: '#/components/schemas/AppendEvidence'
      - $ref: '#/components/schemas/ConfirmCase'
      - $ref: '#/components/schemas/ValidateCase'
      - $ref: '#/components/schemas/RecordReceipt'
      - $ref: '#/components/schemas/ReverseReceipt'
      - $ref: '#/components/schemas/DeliverOrder'
      discriminator:
        propertyName: type
        mapping:
          ReviseQuote: '#/components/schemas/ReviseQuote'
          AuthorizeQuote: '#/components/schemas/AuthorizeQuote'
          CreateJob: '#/components/schemas/CreateJob'
          StartJob: '#/components/schemas/StartJob'
          FinishJob: '#/components/schemas/FinishJob'
          AppendEvidence: '#/components/schemas/AppendEvidence'
          ConfirmCase: '#/components/schemas/ConfirmCase'
          ValidateCase: '#/components/schemas/ValidateCase'
          RecordReceipt: '#/components/schemas/RecordReceipt'
          ReverseReceipt: '#/components/schemas/ReverseReceipt'
          DeliverOrder: '#/components/schemas/DeliverOrder'
```

## Eventos e operação

O Core publica após commit via outbox. Entrega ao menos uma vez; ID estável; deduplicação por consumidor; ordenação por agregado, não global. Broker não é autoridade de saldo. `aggregateVersion` permite detectar evento antigo/lacuna. Nenhuma imagem, relatório, nome, telefone ou URL assinada vai no envelope.

Workshop Core é o emissor do AsyncAPI abaixo; consumidores têm contratos de recebimento próprios compatíveis. AI usa canais separados para solicitação/conclusão, sempre com source revision e result asset ID, sem promover resultado a confirmação. Transporte com TLS e identidade de workload; o hostname .invalid é intencional e não deve ser usado em produção.

## AsyncAPI 3.0.0 — eventos do Core

```yaml
asyncapi: 3.0.0
info:
  title: Workshop Core — eventos de domínio
  version: 0.1.0
  description: PROPOSTO; eventos não são comandos nem autorização de reparo.
defaultContentType: application/json
servers:
  staging:
    host: broker.staging.example.invalid:4222
    protocol: nats
channels:
  workshopEvents:
    address: garage.workshop.events.v1
    messages:
      WorkOrderCreated:
        $ref: '#/components/messages/WorkOrderCreated'
      ScopeAuthorized:
        $ref: '#/components/messages/ScopeAuthorized'
      JobStarted:
        $ref: '#/components/messages/JobStarted'
      JobFinished:
        $ref: '#/components/messages/JobFinished'
      CaseValidated:
        $ref: '#/components/messages/CaseValidated'
      ReceiptRecorded:
        $ref: '#/components/messages/ReceiptRecorded'
      DeliveryRecorded:
        $ref: '#/components/messages/DeliveryRecorded'
operations:
  publishWorkshopEvents:
    action: send
    channel:
      $ref: '#/channels/workshopEvents'
    messages:
    - $ref: '#/channels/workshopEvents/messages/WorkOrderCreated'
    - $ref: '#/channels/workshopEvents/messages/ScopeAuthorized'
    - $ref: '#/channels/workshopEvents/messages/JobStarted'
    - $ref: '#/channels/workshopEvents/messages/JobFinished'
    - $ref: '#/channels/workshopEvents/messages/CaseValidated'
    - $ref: '#/channels/workshopEvents/messages/ReceiptRecorded'
    - $ref: '#/channels/workshopEvents/messages/DeliveryRecorded'
components:
  messages:
    WorkOrderCreated:
      name: workorder.created.v1
      contentType: application/json
      correlationId:
        location: $message.payload#/commandId
      headers:
        type: object
        additionalProperties: false
        properties:
          traceparent:
            type: string
          tracestate:
            type: string
        required: []
      payload:
        type: object
        additionalProperties: false
        properties:
          eventId: &id001
            type: string
            format: uuid
          eventType:
            type: string
            const: workorder.created.v1
          schemaVersion:
            type: integer
            const: 1
          tenantId: *id001
          workOrderId: *id001
          aggregateVersion:
            type: integer
            minimum: 1
          occurredAt:
            type: string
            format: date-time
          commandId: *id001
          data:
            type: object
            additionalProperties: false
            properties:
              vehicleId: *id001
            required:
            - vehicleId
        required:
        - eventId
        - eventType
        - schemaVersion
        - tenantId
        - workOrderId
        - aggregateVersion
        - occurredAt
        - commandId
        - data
    ScopeAuthorized:
      name: scope.authorized.v1
      contentType: application/json
      correlationId:
        location: $message.payload#/commandId
      headers:
        type: object
        additionalProperties: false
        properties:
          traceparent:
            type: string
          tracestate:
            type: string
        required: []
      payload:
        type: object
        additionalProperties: false
        properties:
          eventId: *id001
          eventType:
            type: string
            const: scope.authorized.v1
          schemaVersion:
            type: integer
            const: 1
          tenantId: *id001
          workOrderId: *id001
          aggregateVersion:
            type: integer
            minimum: 1
          occurredAt:
            type: string
            format: date-time
          commandId: *id001
          data:
            type: object
            additionalProperties: false
            properties:
              quoteRevisionId: *id001
            required:
            - quoteRevisionId
        required:
        - eventId
        - eventType
        - schemaVersion
        - tenantId
        - workOrderId
        - aggregateVersion
        - occurredAt
        - commandId
        - data
    JobStarted:
      name: job.started.v1
      contentType: application/json
      correlationId:
        location: $message.payload#/commandId
      headers:
        type: object
        additionalProperties: false
        properties:
          traceparent:
            type: string
          tracestate:
            type: string
        required: []
      payload:
        type: object
        additionalProperties: false
        properties:
          eventId: *id001
          eventType:
            type: string
            const: job.started.v1
          schemaVersion:
            type: integer
            const: 1
          tenantId: *id001
          workOrderId: *id001
          aggregateVersion:
            type: integer
            minimum: 1
          occurredAt:
            type: string
            format: date-time
          commandId: *id001
          data:
            type: object
            additionalProperties: false
            properties:
              jobId: *id001
              scopeItemId: *id001
            required:
            - jobId
            - scopeItemId
        required:
        - eventId
        - eventType
        - schemaVersion
        - tenantId
        - workOrderId
        - aggregateVersion
        - occurredAt
        - commandId
        - data
    JobFinished:
      name: job.finished.v1
      contentType: application/json
      correlationId:
        location: $message.payload#/commandId
      headers:
        type: object
        additionalProperties: false
        properties:
          traceparent:
            type: string
          tracestate:
            type: string
        required: []
      payload:
        type: object
        additionalProperties: false
        properties:
          eventId: *id001
          eventType:
            type: string
            const: job.finished.v1
          schemaVersion:
            type: integer
            const: 1
          tenantId: *id001
          workOrderId: *id001
          aggregateVersion:
            type: integer
            minimum: 1
          occurredAt:
            type: string
            format: date-time
          commandId: *id001
          data:
            type: object
            additionalProperties: false
            properties:
              jobId: *id001
            required:
            - jobId
        required:
        - eventId
        - eventType
        - schemaVersion
        - tenantId
        - workOrderId
        - aggregateVersion
        - occurredAt
        - commandId
        - data
    CaseValidated:
      name: case.validated.v1
      contentType: application/json
      correlationId:
        location: $message.payload#/commandId
      headers:
        type: object
        additionalProperties: false
        properties:
          traceparent:
            type: string
          tracestate:
            type: string
        required: []
      payload:
        type: object
        additionalProperties: false
        properties:
          eventId: *id001
          eventType:
            type: string
            const: case.validated.v1
          schemaVersion:
            type: integer
            const: 1
          tenantId: *id001
          workOrderId: *id001
          aggregateVersion:
            type: integer
            minimum: 1
          occurredAt:
            type: string
            format: date-time
          commandId: *id001
          data:
            type: object
            additionalProperties: false
            properties:
              caseId: *id001
              testEvidenceId: *id001
            required:
            - caseId
            - testEvidenceId
        required:
        - eventId
        - eventType
        - schemaVersion
        - tenantId
        - workOrderId
        - aggregateVersion
        - occurredAt
        - commandId
        - data
    ReceiptRecorded:
      name: receipt.recorded.v1
      contentType: application/json
      correlationId:
        location: $message.payload#/commandId
      headers:
        type: object
        additionalProperties: false
        properties:
          traceparent:
            type: string
          tracestate:
            type: string
        required: []
      payload:
        type: object
        additionalProperties: false
        properties:
          eventId: *id001
          eventType:
            type: string
            const: receipt.recorded.v1
          schemaVersion:
            type: integer
            const: 1
          tenantId: *id001
          workOrderId: *id001
          aggregateVersion:
            type: integer
            minimum: 1
          occurredAt:
            type: string
            format: date-time
          commandId: *id001
          data:
            type: object
            additionalProperties: false
            properties:
              receiptId: *id001
            required:
            - receiptId
        required:
        - eventId
        - eventType
        - schemaVersion
        - tenantId
        - workOrderId
        - aggregateVersion
        - occurredAt
        - commandId
        - data
    DeliveryRecorded:
      name: delivery.recorded.v1
      contentType: application/json
      correlationId:
        location: $message.payload#/commandId
      headers:
        type: object
        additionalProperties: false
        properties:
          traceparent:
            type: string
          tracestate:
            type: string
        required: []
      payload:
        type: object
        additionalProperties: false
        properties:
          eventId: *id001
          eventType:
            type: string
            const: delivery.recorded.v1
          schemaVersion:
            type: integer
            const: 1
          tenantId: *id001
          workOrderId: *id001
          aggregateVersion:
            type: integer
            minimum: 1
          occurredAt:
            type: string
            format: date-time
          commandId: *id001
          data:
            type: object
            additionalProperties: false
            properties:
              deliverySnapshotId: *id001
            required:
            - deliverySnapshotId
        required:
        - eventId
        - eventType
        - schemaVersion
        - tenantId
        - workOrderId
        - aggregateVersion
        - occurredAt
        - commandId
        - data
```

## Compatibilidade e evolução

Adicionar campo opcional pode ser compatível para consumidores tolerantes, mas validar comportamento de additionalProperties e geradores. Remover/renomear campo ou mudar semântica exige nova versão. Erros estáveis usam code/requestId; stack traces e segredos nunca saem ao cliente. Não usar a versão do serviço como versão de schema.

## Ponte com a baseline

Rotas /api/vision, /api/mechanical e /api/technical atuais continuam atrás de adapter temporário, com autenticação/tenant antes de traduzir para jobs/artefatos do alvo. Não enviar estado integral do navegador para substituir tabelas. Comparar respostas antigas/novas em fixtures antes de desativar o legado.
