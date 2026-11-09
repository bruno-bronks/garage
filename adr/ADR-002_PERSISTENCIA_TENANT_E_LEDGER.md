# ADR-002 — Autoridade transacional no servidor e objetos imutáveis para anexos

Status: **PROPOSTO E PARCIALMENTE SUBSTITUÍDO.** Data: 09/11/2026.

> **Revisão de 09/11/2026 (OB-19).** O título original era "PostgreSQL como autoridade". A escolha do motor foi **substituída por `adr/ADR-013`**, que decide Cloudflare D1 por causa da resposta a Q5 ("orçamento zero"). O que esta ADR decide e que **continua valendo** é o princípio: a autoridade transacional sai do cliente e vai para o servidor, com tenant, constraints, versão e ledger append-only. O motor é que mudou.
>
> O que **deixou de valer**: PostgreSQL como motor, e RLS como defesa adicional. D1 não tem RLS nem equivalente; os controles compensatórios estão na seção "Como as garantias são mantidas sem PostgreSQL" de `adr/ADR-013`. Data: 09/11/2026. Revisores: arquitetura, owner de domínio, segurança/plataforma conforme impacto. Não há aprovação presumida.

## Contexto
Estado local e IndexedDB não suportam confiança/conciliação multiusuário.

## Alternativas
Alternativas: continuar localStorage, banco documental para tudo, relacional com snapshots JSONB e objetos.

## Decisão proposta
Tenant, constraints, versão e ledger append-only; snapshots não substituem campos transacionais. **Princípio mantido por `adr/ADR-013`; o motor é D1, não PostgreSQL.**

Restrição herdada do motor, registrada por ADR-013: **D1 não tem transação interativa**, apenas `batch()` atômico. Comandos multi-passo precisam caber num batch ou ser redesenhados como máquina de estado idempotente, o que a `Idempotency-Key` do contrato `07` já exige.

## Consequências e condição de revisão
Necessita migração, backup e operação. Reavaliar particionamento/instâncias por tenant com escala/risco reais.

## Evidências necessárias
Contrato e ownership; cenários negativos/concorrentes; custo/latência medidos quando aplicável; migração/retorno; fonte/licença; revisão de segurança. Registrar a decisão final e o motivo de rejeitar alternativas, não apenas trocar PROPOSTO por APROVADO automaticamente.
