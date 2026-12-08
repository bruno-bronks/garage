# 07 — OpenAPI e AsyncAPI

> **Revisado em 09/11/2026.** Correções de D-02, D-03 e D-04 de `36_ANALISE_G0_E_PLANO_FATIA_F01.md`, mais o estado `cancelled` de Q9 (`38`). O hash deste arquivo em `MANIFESTO_DOCUMENTAL.md` refere-se à distribuição original; as revisões posteriores estão no histórico git.
>
> - **D-02** — `412` e `428` ficaram **apenas** nas três operações que declaram `If-Match` (`executeWorkOrderCommand`, `updateClient`, `commitImport`), e `409` apenas onde há `If-Match` ou `Idempotency-Key`. Antes, o conjunto havia sido aplicado em bloco às seis operações, dando a ler que `createWorkOrder` tinha controle de concorrência que ele não tem — a proteção da criação é a `Idempotency-Key`. Verificado por script: 15 operações, nenhuma incoerente.
> - **D-03** — acrescentados os cinco recursos que a fatia F-01 exigia e que só existiam como linha de catálogo em `35`: `GET /v1/me/tenants`, clientes, veículos, listagem de OS e importação com dry-run e commit. O contrato passou de 6 para 15 operações. A listagem de OS usa o caminho `/v1/work-orders-list` porque `/v1/work-orders` é só criação.
> - **D-04** — `WorkOrderView` passou a sustentar a tela de recepção: `number`, `type`, `visitId`, `branchId`, `clientId`, `complaint`, `keysReceived`, `belongings` e, separados conforme AUD-04, `reportedReceivedAt` (declarado pelo operador) e `serverReceivedAt` (autenticado pelo servidor, origem do ano do número).
> - **`cancelled`** — acrescentado ao enum de `status`, com `cancellationReason` obrigatório nesse estado. Cancelar não é entregar (FR-003a).
>
> **Revisado em 10/11/2026.** Duas rotas acrescentadas e uma correção que veio do uso real:
>
> - `POST /v1/visits/{visitId}/work-orders` e `POST /v1/visits/{visitId}/close`. As funções `acrescentarOS` e `encerrarVisitaSePronta` existiam no repositório e eram testadas lá, mas **não tinham caminho HTTP** — descoberto tentando criar a segunda OS pelo navegador. Função sem rota é função que o sistema não tem. O contrato passou de 15 para 17 operações.
> - `CreateWorkOrder` não declarava `plate` nem `type`, e tem `additionalProperties: false`: o contrato recusava exatamente o corpo que a implementação exige. Ambos acrescentados como obrigatórios.
> - `/v1/clients` e `/v1/vehicles` saíram do catálogo e viraram implementação (`createClient`, `listClients`, `createVehicle`, `listVehicles`). `updateClient` continuava **declarado e não implementado** (implementado em 27/11/2026, ver acima). Sem essas rotas a tela de recepção não teria como falar com o Core: `abrirVisitaComOS` exige cliente e veículo que já existam, e o formulário atual digita os três de uma vez.
> - **08/12/2026 — ADR-019.** `WorkOrderView.visitClosedAt`: o pátio passa a ser a visita sem encerramento, e não o status da OS mais recente. Sem rota nova de visitas: a lista de OS já é carregada inteira.
> - **30/11/2026 — ADR-018.** A rota de comandos divergia do contrato inteiro (campo `command` em vez de `type`/`commandId`/`payload`, checklist do `DeliverOrder` ignorado, `CommandResult` sem `workOrderId`/`eventIds`). Implementação alinhada ao contrato. `ConfirmRepair` e `CancelOrder` — os comandos reais da F-01 — entram aqui. `DeliverOrder` exige `paymentSettledOutsideSystem: true`, uma declaração e não uma verificação, enquanto não houver ledger. `WorkOrderView` ganha `repairConfirmedAt`, `deliveredAt`, `deliveredWithoutSegregation`, `deliveredWithoutBalanceCheck`.
> - **30/11/2026 — ADR-017.** `CreateWorkOrder.odometerKm` (opcional) e `WorkOrderView.odometerKm`/`clientSnapshot`. `listWorkOrders` e `getWorkOrder` passam a devolver o `WorkOrderView` **completo** — antes `listWorkOrders` omitia seis campos obrigatórios (`clientId`, `vehicleId`, `complaint`, `keysReceived`, `reportedReceivedAt`, `serverReceivedAt`) e `getWorkOrder` omitia `clientId`/`vehicleId`, sem que nada acusasse. As três listagens passam a honrar `nextCursor` (200 por página); o cursor carrega a conta e é recusado em outra.
> - **27/11/2026 — `updateClient` implementado** (ADR-016). `cliente` ganhou `revisao`; `ClientView` volta a **exigir** `etag`, agora com revisão gravada por trás. O `clientSnapshot` prometido na descrição da operação passou a existir de fato: `visita.cliente_nome` e `visita.cliente_telefone`, gravados na entrada e nunca reescritos pela edição. Antes disso a promessa era falsa — não havia retrato, só `cliente_id`. A precondição entra no hash da idempotência: mesma chave com outro `If-Match` é 409. `VehicleView` segue sem `etag`.
> - `ClientView` e `VehicleView` **deixaram de exigir `etag`**: nenhum dos dois tem coluna de revisão, e emitir um ETag que não guarda nada seria pior que não emitir. O campo continua descrito, para quando `updateClient` existir com `If-Match` de verdade.
> - `CreateWorkOrder` e `WorkOrderView` ganharam `receivedBy`, `fuel` e `notes`; `VehicleInput`/`VehicleView`, `modelRefId`. São campos que a tela atual **já grava** — sem eles no núcleo, ligar a tela apagaria dado em uso (migration `0004_recepcao.sql`). `receivedBy` é texto livre e **não** é prova de identidade: o ator autenticado da ação fica em `auditoria.ator_id`.
> - `closeVisitIfReady` **não** exige `Idempotency-Key`: encerrar uma visita já encerrada devolve a mesma resposta e não grava nada. A chave continua obrigatória nas rotas que criam recurso.
>
> Alterações decorrentes de `adr/ADR-012`: o número segue `^(OFI|PIN)[0-9]{4}[0-9]{5}$` e toda OS pertence a uma visita. **VALIDADO NORMATIVAMENTE em 11/11/2026**, encerrando um `not_run` aberto desde o início do projeto: o bloco OpenAPI passa em `openapi-spec-validator` 0.9.0 e o bloco AsyncAPI passa no schema oficial 3.0.0 (cópia em `contracts/asyncapi-3.0.0.schema.json`). Ambas rodam em `scripts/verify-contract.py` e no job `contrato` do CI; faltando a dependência, o script anuncia `NOT_RUN` em vez de passar em silêncio.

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
        '412': &id006
          description: If-Match divergente; revisão do agregado obsoleta
          content:
            application/json:
              schema:
                $ref: '#/components/schemas/Error'
        '428': &id007
          description: If-Match ausente em mutação de OS existente
          content:
            application/json:
              schema:
                $ref: '#/components/schemas/Error'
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
        '429': *id008
        '503': *id009
  /v1/me/tenants:
    get:
      operationId: listMyTenants
      description: Contas e filiais onde a identidade autenticada tem membership.
        Resolvido no servidor; X-Tenant-Id nao se aplica e nao e aceito aqui.
      responses:
        '200':
          description: Membership da identidade autenticada
          content:
            application/json:
              schema:
                $ref: '#/components/schemas/MembershipList'
        '400': *id001
        '401': *id002
        '429': *id008
        '503': *id009
  /v1/clients:
    get:
      operationId: listClients
      parameters:
      - $ref: '#/components/parameters/Tenant'
      - $ref: '#/components/parameters/Query'
      - $ref: '#/components/parameters/Cursor'
      responses:
        '200':
          description: Clientes da conta autorizada
          content:
            application/json:
              schema:
                $ref: '#/components/schemas/ClientPage'
        '400': *id001
        '401': *id002
        '403': *id003
        '429': *id008
        '503': *id009
    post:
      operationId: createClient
      parameters:
      - $ref: '#/components/parameters/Tenant'
      - $ref: '#/components/parameters/Idempotency'
      requestBody:
        required: true
        content:
          application/json:
            schema:
              $ref: '#/components/schemas/ClientInput'
      responses:
        '201':
          description: Cliente criado na conta autorizada
          content:
            application/json:
              schema:
                $ref: '#/components/schemas/ClientView'
        '400': *id001
        '401': *id002
        '403': *id003
        '409': *id005
        '429': *id008
        '503': *id009
  /v1/clients/{clientId}:
    patch:
      operationId: updateClient
      description: Altera o cadastro do cliente. Nao reescreve o clientSnapshot de
        OS ja gravadas; o rotulo historico e preservado.
      parameters:
      - $ref: '#/components/parameters/Tenant'
      - $ref: '#/components/parameters/ClientId'
      - $ref: '#/components/parameters/Idempotency'
      - $ref: '#/components/parameters/IfMatch'
      requestBody:
        required: true
        content:
          application/json:
            schema:
              $ref: '#/components/schemas/ClientInput'
      responses:
        '200':
          description: Cadastro atualizado
          content:
            application/json:
              schema:
                $ref: '#/components/schemas/ClientView'
        '400': *id001
        '401': *id002
        '403': *id003
        '404': *id004
        '409': *id005
        '412': *id006
        '428': *id007
        '429': *id008
        '503': *id009
  /v1/vehicles:
    get:
      operationId: listVehicles
      parameters:
      - $ref: '#/components/parameters/Tenant'
      - $ref: '#/components/parameters/Query'
      - $ref: '#/components/parameters/Cursor'
      responses:
        '200':
          description: Veiculos da conta autorizada
          content:
            application/json:
              schema:
                $ref: '#/components/schemas/VehiclePage'
        '400': *id001
        '401': *id002
        '403': *id003
        '429': *id008
        '503': *id009
    post:
      operationId: createVehicle
      description: Placa nao e chave de autenticacao nem identificador universal
        (FR-002). Duas visitas da mesma placa nao fundem cadastro automaticamente.
      parameters:
      - $ref: '#/components/parameters/Tenant'
      - $ref: '#/components/parameters/Idempotency'
      requestBody:
        required: true
        content:
          application/json:
            schema:
              $ref: '#/components/schemas/VehicleInput'
      responses:
        '201':
          description: Veiculo criado na conta autorizada
          content:
            application/json:
              schema:
                $ref: '#/components/schemas/VehicleView'
        '400': *id001
        '401': *id002
        '403': *id003
        '409': *id005
        '429': *id008
        '503': *id009
  /v1/work-orders-list:
    get:
      operationId: listWorkOrders
      description: Tela de patio. Projecao; nao autoriza entrega por cache (FR-021).
        Caminho distinto de /v1/work-orders porque aquele e somente criacao.
      parameters:
      - $ref: '#/components/parameters/Tenant'
      - $ref: '#/components/parameters/Cursor'
      - name: status
        in: query
        required: false
        schema:
          type: string
          enum:
          - open
          - delivered
          - cancelled
      - name: type
        in: query
        required: false
        schema:
          type: string
          enum:
          - OFI
          - PIN
      responses:
        '200':
          description: Pagina de OS da conta autorizada
          content:
            application/json:
              schema:
                $ref: '#/components/schemas/WorkOrderPage'
        '400': *id001
        '401': *id002
        '403': *id003
        '429': *id008
        '503': *id009
  /v1/visits/{visitId}/work-orders:
    post:
      operationId: addWorkOrderToVisit
      description: Segunda OS da mesma visita, do outro tipo (ADR-012). O veiculo
        entrou uma vez; o escopo do outro tipo nao abre visita nova.
      parameters:
      - $ref: '#/components/parameters/Tenant'
      - $ref: '#/components/parameters/VisitId'
      - $ref: '#/components/parameters/Idempotency'
      requestBody:
        required: true
        content:
          application/json:
            schema:
              $ref: '#/components/schemas/AddWorkOrderToVisit'
      responses:
        '201':
          description: Segunda OS criada na visita
          content:
            application/json:
              schema:
                $ref: '#/components/schemas/WorkOrderView'
        '400': *id001
        '401': *id002
        '403': *id003
        '404': *id004
        '409': *id005
        '429': *id008
        '503': *id009
  /v1/visits/{visitId}/close:
    post:
      operationId: closeVisitIfReady
      description: Encerra a visita se nenhuma OS dela continuar aberta (OB-12).
        Idempotente por construcao, por isso nao exige Idempotency-Key. Enquanto
        houver OS aberta responde 200 com closed=false, nao erro.
      parameters:
      - $ref: '#/components/parameters/Tenant'
      - $ref: '#/components/parameters/VisitId'
      responses:
        '200':
          description: Situacao da visita apos a tentativa de encerramento
          content:
            application/json:
              schema:
                $ref: '#/components/schemas/VisitCloseResult'
        '400': *id001
        '401': *id002
        '403': *id003
        '404': *id004
        '429': *id008
        '503': *id009
  /v1/imports/dry-runs:
    post:
      operationId: createImportDryRun
      description: Simulacao. Nao grava registro de negocio. Relata conflito de numero
        legado, blob ausente e colisao de placa sem fundir cadastro (FR-022).
      parameters:
      - $ref: '#/components/parameters/Tenant'
      - $ref: '#/components/parameters/Idempotency'
      requestBody:
        required: true
        content:
          application/json:
            schema:
              $ref: '#/components/schemas/ImportBatch'
      responses:
        '201':
          description: Relatorio de simulacao; idempotente por Idempotency-Key
          content:
            application/json:
              schema:
                $ref: '#/components/schemas/ImportReport'
        '400': *id001
        '401': *id002
        '403': *id003
        '409': *id005
        '429': *id008
        '503': *id009
  /v1/imports/{importId}/commit:
    post:
      operationId: commitImport
      description: Aplica um dry-run previamente revisado. Exige If-Match do relatorio
        para garantir que o operador aprovou exatamente aquele resultado.
      parameters:
      - $ref: '#/components/parameters/Tenant'
      - $ref: '#/components/parameters/ImportId'
      - $ref: '#/components/parameters/Idempotency'
      - $ref: '#/components/parameters/IfMatch'
      responses:
        '200':
          description: Importacao aplicada ou replay do resultado original
          content:
            application/json:
              schema:
                $ref: '#/components/schemas/ImportReport'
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
    VisitId:
      name: visitId
      in: path
      required: true
      schema: *id010
    ClientId:
      name: clientId
      in: path
      required: true
      schema: *id010
    ImportId:
      name: importId
      in: path
      required: true
      schema: *id010
    Query:
      name: q
      in: query
      required: false
      description: Busca textual no escopo da conta. Nunca amplia escopo.
      schema:
        type: string
        maxLength: 120
    Cursor:
      name: cursor
      in: query
      required: false
      description: Cursor opaco de paginacao; valido apenas dentro da conta que o emitiu.
        Usado em outra conta, ou adulterado, e 400 (ADR-017).
      schema:
        type: string
        maxLength: 512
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
        plate:
          description: Placa do veiculo que entra. Uma placa so tem uma visita ativa por conta (FR-003).
          type: string
          minLength: 1
          maxLength: 16
        type:
          description: Tipo da primeira OS da visita. Fixado na criacao.
          type: string
          enum:
          - OFI
          - PIN
        complaint: *id011
        keysReceived:
          type: integer
          minimum: 0
          maximum: 10
        belongings: *id011
        receivedBy:
          description: Quem recebeu o veiculo, como declarado na recepcao. Texto
            livre, NAO prova de identidade — o ator autenticado fica na auditoria.
          type:
          - string
          - 'null'
          maxLength: 100
        fuel:
          type:
          - string
          - 'null'
          maxLength: 20
        notes:
          type:
          - string
          - 'null'
          maxLength: 2000
        odometerKm:
          description: Km declarada na entrada. Fica na VISITA, nao no veiculo — a
            km de uma entrada nao e reescrita pelas seguintes (ADR-017). Opcional
            por compatibilidade.
          type:
          - integer
          - 'null'
          minimum: 0
          maximum: 2000000
      required:
      - clientId
      - vehicleId
      - plate
      - type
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
        number:
          description: Número da OS; prefixo por tipo, ano e sequência de 5 dígitos. Único por conta e imutável.
          type: string
          pattern: '^(OFI|PIN)[0-9]{4}[0-9]{5}$'
        type:
          description: Tipo de serviço. Fixado na criação; não muda. Escopo do outro tipo abre uma segunda OS na mesma visita.
          type: string
          enum:
          - OFI
          - PIN
        visitId:
          description: Visita a que esta OS pertence. O veículo só sai do pátio quando todas as OS da visita estiverem entregues.
          allOf:
          - *id010
        branchId:
          description: Filial. Escopo interno da conta; não é fronteira de isolamento e não aparece no número.
          type:
          - string
          - 'null'
          format: uuid
        clientId: *id010
        vehicleId: *id010
        status:
          type: string
          enum:
          - open
          - delivered
          - cancelled
        cancellationReason:
          description: Obrigatório quando status é cancelled; nulo nos demais. Cancelar não é entregar.
          type:
          - string
          - 'null'
          maxLength: 2000
        complaint: *id011
        keysReceived:
          type: integer
          minimum: 0
          maximum: 10
        belongings: *id011
        receivedBy:
          type:
          - string
          - 'null'
          maxLength: 100
        fuel:
          type:
          - string
          - 'null'
          maxLength: 20
        notes:
          type:
          - string
          - 'null'
          maxLength: 2000
        reportedReceivedAt:
          description: Instante declarado pelo operador na recepção. Não é prova; pode divergir do ano do número.
          type: string
          format: date-time
        serverReceivedAt:
          description: Instante autenticado do servidor no momento da gravação. É dele que sai o ano do número.
          type: string
          format: date-time
        odometerKm:
          description: Km da entrada, da visita. Nula em visita sem km declarada.
          type:
          - integer
          - 'null'
        visitClosedAt:
          description: Instante do encerramento da VISITA desta OS; nulo enquanto
            o veiculo esta no patio (FR-020, ADR-019).
          type:
          - string
          - 'null'
          format: date-time
        repairConfirmedAt:
          description: Instante do ConfirmRepair; nulo enquanto nao confirmado.
          type:
          - string
          - 'null'
          format: date-time
        deliveredAt:
          type:
          - string
          - 'null'
          format: date-time
        deliveredWithoutSegregation:
          description: Entrega pelo mesmo usuario que confirmou, numa conta de um
            usuario so (doc 38). Excecao visivel, nao silenciosa.
          type: boolean
        deliveredWithoutBalanceCheck:
          description: Entrega com pagamento DECLARADO, nao verificado (ADR-018).
          type: boolean
        clientSnapshot:
          description: Quem trouxe o veiculo, como era o cadastro NA ENTRADA
            (ADR-016). Nao muda quando o cliente e editado.
          type:
          - object
          - 'null'
          additionalProperties: false
          properties:
            name:
              type:
              - string
              - 'null'
            phone:
              type:
              - string
              - 'null'
        etag: *id011
      required:
      - id
      - revision
      - number
      - type
      - visitId
      - clientId
      - vehicleId
      - status
      - complaint
      - keysReceived
      - reportedReceivedAt
      - serverReceivedAt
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
        etag:
          description: ETag da revisao resultante, para o proximo If-Match.
          type: string
          pattern: ^"[0-9]+"$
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
            paymentSettledOutsideSystem:
              description: DECLARACAO, nao verificacao (ADR-018). Sem ledger (SPEC-008),
                o gestor afirma que o pagamento foi acertado fora do sistema; fica
                gravado na OS e na auditoria. Substituida pela verificacao real de
                saldo exigida pela FR-020 quando o ledger existir.
              type: boolean
              const: true
          required:
          - releasedTo
          - checklist
          - paymentSettledOutsideSystem
      required:
      - commandId
      - type
      - payload
    ConfirmRepair:
      description: Confirma o reparo. Nao entrega; a entrega e um segundo ato (FR-018, doc 38).
      type: object
      additionalProperties: false
      properties:
        commandId: *id010
        type:
          type: string
          const: ConfirmRepair
        payload:
          type: object
          additionalProperties: false
          properties:
            notes: *id011
      required:
      - commandId
      - type
    CancelOrder:
      description: Anula a OS aberta por engano ou abandonada (FR-003a, Q9). Cancelar nao e entregar.
      type: object
      additionalProperties: false
      properties:
        commandId: *id010
        type:
          type: string
          const: CancelOrder
        payload:
          type: object
          additionalProperties: false
          properties:
            reason:
              type: string
              minLength: 1
              maxLength: 2000
          required:
          - reason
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
      - $ref: '#/components/schemas/ConfirmRepair'
      - $ref: '#/components/schemas/CancelOrder'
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
          ConfirmRepair: '#/components/schemas/ConfirmRepair'
          CancelOrder: '#/components/schemas/CancelOrder'
    MembershipList:
      type: object
      additionalProperties: false
      properties:
        items:
          type: array
          maxItems: 200
          items:
            type: object
            additionalProperties: false
            properties:
              tenantId: *id010
              tenantName: *id011
              branchId:
                type:
                - string
                - 'null'
                format: uuid
              branchName:
                type:
                - string
                - 'null'
                maxLength: 200
              role:
                description: Papel por membership, nao por pessoa. Resolvido no servidor.
                type: string
                enum:
                - gestor
                - revisor
            required:
            - tenantId
            - tenantName
            - role
      required:
      - items
    ClientInput:
      type: object
      additionalProperties: false
      properties:
        name:
          type: string
          minLength: 2
          maxLength: 120
        phone:
          description: Somente digitos, DDD incluido, sem codigo de pais.
          type: string
          pattern: '^[0-9]{10,11}$'
        email:
          type:
          - string
          - 'null'
          format: email
          maxLength: 160
      required:
      - name
      - phone
    ClientView:
      type: object
      additionalProperties: false
      properties:
        id: *id010
        name:
          type: string
          maxLength: 120
        phone:
          type: string
          pattern: '^[0-9]{10,11}$'
        email:
          type:
          - string
          - 'null'
          format: email
        etag:
          description: Revisao do cadastro (cliente.revisao). Enviar em If-Match no
            updateClient. Desde 27/11/2026, ADR-016.
          type: string
          pattern: ^"[0-9]+"$
      required:
      - id
      - name
      - phone
      - etag
    ClientPage:
      type: object
      additionalProperties: false
      properties:
        items:
          type: array
          maxItems: 200
          items:
            $ref: '#/components/schemas/ClientView'
        nextCursor:
          type:
          - string
          - 'null'
          maxLength: 512
      required:
      - items
    VehicleInput:
      type: object
      additionalProperties: false
      properties:
        clientId: *id010
        plate:
          description: Placa normalizada, sem separador. Nao e chave de autenticacao.
          type: string
          pattern: '^[A-Z]{3}[0-9][A-Z0-9][0-9]{2}$'
        brand:
          type: string
          minLength: 1
          maxLength: 60
        model:
          type: string
          minLength: 1
          maxLength: 100
        color:
          type: string
          minLength: 1
          maxLength: 40
        year:
          type: integer
          minimum: 1950
          maximum: 2100
        km:
          type: integer
          minimum: 0
          maximum: 2000000
        modelRefId:
          description: Representacao 3D aproximada, opcional. Nao e identificacao
            de motor, ano exato nem variante OEM.
          type:
          - string
          - 'null'
          maxLength: 120
      required:
      - clientId
      - plate
      - brand
      - model
      - color
      - year
      - km
    VehicleView:
      type: object
      additionalProperties: false
      properties:
        id: *id010
        clientId: *id010
        plate:
          type: string
          pattern: '^[A-Z]{3}[0-9][A-Z0-9][0-9]{2}$'
        brand:
          type: string
          maxLength: 60
        model:
          type: string
          maxLength: 100
        color:
          type: string
          maxLength: 40
        year:
          type: integer
        km:
          type: integer
        modelRefId:
          type:
          - string
          - 'null'
          maxLength: 120
        etag:
          description: So existe quando o recurso passar a ter revisao. Veiculo e
            cliente ainda nao tem controle de concorrencia; por isso nao e exigido.
          type: string
      required:
      - id
      - clientId
      - plate
      - brand
      - model
      - color
      - year
      - km
    VehiclePage:
      type: object
      additionalProperties: false
      properties:
        items:
          type: array
          maxItems: 200
          items:
            $ref: '#/components/schemas/VehicleView'
        nextCursor:
          type:
          - string
          - 'null'
          maxLength: 512
      required:
      - items
    WorkOrderPage:
      type: object
      additionalProperties: false
      properties:
        items:
          type: array
          maxItems: 200
          items:
            $ref: '#/components/schemas/WorkOrderView'
        nextCursor:
          type:
          - string
          - 'null'
          maxLength: 512
      required:
      - items
    ImportBatch:
      type: object
      additionalProperties: false
      properties:
        sourceLabel:
          description: Origem declarada do lote. Rotulo, nao prova de procedencia.
          type: string
          maxLength: 200
        synthetic:
          description: Marca lote de fixture. A primeira prova nao migra dado real.
          type: boolean
        payload:
          description: Export JSON do cliente legado, no formato bronks-garage-v1.
          type: object
        assetManifest:
          description: Ids esperados no IndexedDB. A baseline nao produz este manifesto;
            ele precisa ser construido na exportacao, nao lido dela (D-13).
          type: array
          maxItems: 10000
          items:
            type: object
            additionalProperties: false
            properties:
              assetId: *id010
              kind:
                type: string
                enum:
                - photo
                - model
                - engine-model
                - engineering-document
              sha256:
                type: string
                pattern: '^[0-9a-f]{64}$'
            required:
            - assetId
            - kind
            - sha256
      required:
      - sourceLabel
      - synthetic
      - payload
    ImportReport:
      type: object
      additionalProperties: false
      properties:
        importId: *id010
        dryRun:
          type: boolean
        counts:
          type: object
          additionalProperties: false
          properties:
            clients:
              type: integer
              minimum: 0
            vehicles:
              type: integer
              minimum: 0
            workOrders:
              type: integer
              minimum: 0
          required:
          - clients
          - vehicles
          - workOrders
        conflicts:
          description: Conflito nunca e resolvido automaticamente. Nenhuma renumeracao
            silenciosa e nenhum merge por placa.
          type: array
          maxItems: 10000
          items:
            type: object
            additionalProperties: false
            properties:
              kind:
                type: string
                enum:
                - legacy-number-collision
                - missing-asset-blob
                - duplicate-plate
                - unparseable-record
              sourceRef:
                type: string
                maxLength: 200
              detail:
                type: string
                maxLength: 2000
            required:
            - kind
            - sourceRef
            - detail
        etag: *id011
      required:
      - importId
      - dryRun
      - counts
      - conflicts
      - etag
    AddWorkOrderToVisit:
      type: object
      additionalProperties: false
      properties:
        type:
          description: Tipo da OS acrescentada. Precisa diferir do tipo ja presente na visita.
          type: string
          enum:
          - OFI
          - PIN
        complaint: *id011
        keysReceived:
          type: integer
          minimum: 0
          maximum: 10
        belongings: *id011
      required:
      - type
      - complaint
      - keysReceived
    VisitCloseResult:
      type: object
      additionalProperties: false
      properties:
        visitId: *id010
        closed:
          description: Verdadeiro quando a visita esta encerrada, inclusive se ja estava.
          type: boolean
        openOrders:
          description: Quantas OS ainda abertas seguram o veiculo no patio.
          type: integer
          minimum: 0
      required:
      - visitId
      - closed
      - openOrders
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
