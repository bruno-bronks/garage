# 05 — C4 Model

Os diagramas abaixo descrevem o alvo proposto; não são a topologia atual. São expressos em Mermaid para leitura no Markdown. A notação visual é uma aproximação de C4: legenda e níveis são explícitos; gerar versões Structurizr/C4 oficiais após aprovação, sem mudar o significado.

## C1 — Contexto

```mermaid
flowchart TD
  P["Equipe da oficina"] --> G["Bronk’s Garage"]
  C["Cliente ou representante"] --> G
  G --> I["Provedor de identidade"]
  G --> T["Referências técnicas licenciadas"]
  G --> A["Provedor de IA autorizado"]
  G --> F["Integrações financeiras futuras"]
```

Equipe inicia transições conforme papéis. Cliente remoto e financeiro externo são capacidades futuras, dependentes de contrato/autorização. Scanner real é um adaptador futuro; atualmente só há importação/simulação.

## C2 — Containers

```mermaid
flowchart TD
  W["Web 3D e BFF"] --> O["Workshop Core"]
  W --> M["Media e Spatial"]
  O --> D[("PostgreSQL do Core")]
  O --> Q["Outbox e broker"]
  Q --> AI["AI Orchestrator"]
  AI --> K["Integration Gateway e conhecimento"]
  AI --> Q
  M --> S[("Objetos e metadados de mídia")]
  Q --> R["Projeções de acompanhamento"]
  R --> W
```

O caminho de escrita não atravessa a projeção. AI retorna resultados candidatos por evento/contrato; a confirmação exige comando humano. As relações de infra/OTel são mostradas no deployment para evitar misturar planos.

## C3 — Workshop Core

```mermaid
flowchart TD
  H["HTTP Command Adapter"] --> X["Identity e Tenant Policy"]
  X --> C["Command Handler"]
  C --> V["Regras de escopo e invariantes"]
  C --> U["Unit of Work"]
  U --> R["Repos de OS, jobs e ledger"]
  U --> O["Audit e Outbox"]
  R --> P[("PostgreSQL")]
  O --> P
```

O handler não usa o JSON do navegador como estado autoritativo. Repositórios recebem tenant validado e a versão esperada. Ledger e comprovante não são sobregravados por updates genéricos.

## Dinâmica — iniciar serviço

```mermaid
sequenceDiagram
  participant UI as Web
  participant API as Core
  participant DB as PostgreSQL
  participant BUS as Broker
  UI->>API: StartJob, If-Match e Idempotency-Key
  API->>DB: Verificar ator, tenant, revisão e escopo
  DB-->>API: Estado bloqueado para transição
  API->>DB: Atualizar job, auditar e inserir outbox
  API-->>UI: Nova revisão e evento de início
  API->>BUS: Publicar evento após commit
```

Replay com o mesmo payload retorna o resultado original; payload diferente na mesma chave retorna conflito. Erro de publicação não desfaz o início confirmado nem duplica o trabalho.

## Deployment

```mermaid
flowchart TD
  E["Ingress TLS e OIDC"] --> B["Pods Web e BFF"]
  B --> C["Pods Core"]
  C --> PG[("PostgreSQL gerenciado")]
  C --> N["Broker"]
  N --> A["Workers IA e mídia"]
  A --> S[("Object Storage")]
  C --> OT["OTel Collector"]
  A --> OT
  OT --> OBS["Métricas, logs e traces"]
  AR["Controlador GitOps"] --> B
  AR --> C
  AR --> A
```

Ingress, namespace e RBAC não substituem isolamento de linha e objeto por tenant. C4 nível código será adicionado onde um componente complexo justificar, depois da implementação revisada; não inventar classes para aparentar detalhamento.
