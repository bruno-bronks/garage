# 43 — Relatório pré-fatia: pátio lendo o servidor

Exigido pelo `AGENTS.md` antes de qualquer código. **08/12/2026: Q1 = A; decisões no `adr/ADR-019`.** Mudança em relação a D2: a visita sem OS aberta e não encerrada aparece como "Visita a encerrar", e não some.

| Campo | Valor |
|---|---|
| `task_id` | F-01 / patio-do-servidor |
| `baseline_commit` | `9844a64` |
| `requirements` | FR-003, FR-020 (a saída física é da visita), NFR-001, NFR-011, `23_SEGURANCA_PRIVACIDADE` (minimização) |
| `next_gate` | P1: **Q1 bloqueante (privacidade)** |

## 1. Por que esta fatia

Com o ADR-018, a visita do servidor abre e encerra pela tela. Mas o **Pátio** (`#patio` e o painel separado `patio.html`) continua lendo só o navegador. Em modo servidor, ele mostra os carros de demonstração e não mostra os carros que estão de fato na oficina. É a próxima tela onde o sistema afirma algo falso sobre o mundo físico.

## 2. Arquivos examinados

`public/fleet-page.js`, `public/fleet-data.js`, `public/patio.js`, `public/patio.html`, `public/app.js` (rota `patio`), `public/core-adapter.mjs` (`carregar`, `SITUACAO_DA_OS`), `lib/core/rotas.mjs`, `drizzle/pg/0001_core_f01.sql` (visita), `07_OPENAPI_ASYNCAPI.md`, `01_REQUISITOS.md`.

## 3. Fatos comprovados

1. **O painel separado lê o `localStorage` diretamente** (`patio.js:10`) e o rótulo diz "dados deste navegador" fixo (`fleet-page.js:13`). Ele nem passa pelo adaptador.
2. **O pátio decide "está no pátio" pelo status do veículo** (`fleet-data.js`: tudo que não for `Entregue`). No servidor, esse status vem da **OS mais recente** (`core-adapter.mjs:358`). Isso erra num caso que a FR-020 descreve: uma visita com duas OS, a mais recente entregue e a outra aberta. O carro sumiria do pátio estando lá.
3. **O servidor já sabe quem está no pátio**: `visita.encerrada_em IS NULL`, com índice único por veículo. Mas **nada no contrato expõe a visita**: `WorkOrderView` tem `visitId`, não tem se a visita está encerrada. Não existe `listVisits`.
4. **O pátio tem quatro situações** (Em inspeção, Aguardando aprovação, Em serviço, Pronto para entrega). O servidor só conhece aberta, reparo confirmado, entregue e cancelada. **Não há orçamento nem execução no servidor** (SPEC-006 e SPEC-007), então "Aguardando aprovação" e "Em serviço" não têm fato que as sustente.
5. **As ações de serviço do pátio** (`executeJobAction`: iniciar, pausar, concluir) gravam no `localStorage`, e `openInspection`/`openDetails` procuram o veículo em `db.vehicles`. Com um veículo do servidor, as primeiras gravariam num lugar que some ao recarregar, e as segundas não achariam o veículo.
6. **O cartão mostra o nome completo do cliente e a placa**, e o painel separado tem botão de tela cheia: é feito para ficar num monitor da oficina, possivelmente à vista de quem está no balcão.

## 4. Pergunta bloqueante

**Q1 — privacidade.** No pátio em modo servidor, o que o cartão mostra do cliente?

- **A — nome completo no pátio embutido, só o primeiro nome no painel separado (recomendo).** O pátio dentro do sistema é visto por quem já tem acesso à recepção. O painel separado é o que pode ficar num monitor à vista. A placa continua nos dois, porque é o que identifica o carro no pátio.
- **B — nome completo nos dois**, como hoje. O painel fica à vista e expõe nome e placa de todo cliente presente.
- **C — nenhum nome no painel separado**, só placa, modelo e situação.

## 5. Decisões propostas (ADR-019, depois da Q1)

| # | Decisão |
|---|---|
| D1 | `WorkOrderView.visitClosedAt` (anulável). "No pátio" passa a ser **ter visita sem encerramento**, e não o status da OS mais recente. Rejeito criar `listVisits` agora: a lista de OS já é carregada inteira, e uma rota nova é mais contrato, rota e teste de isolamento sem ganho medido. O gatilho para criá-la é a carga das OS passar de 2 s na VPS. |
| D2 | Situação no servidor, só com fatos: **Em inspeção** (aberta, reparo não confirmado) e **Pronto para entrega** (aberta, reparo confirmado). "Aguardando aprovação" e "Em serviço" aparecem com contagem zero e a nota "sem dados no servidor", até as SPEC-006/007. |
| D3 | `enteredAt` vem do `serverReceivedAt` da primeira OS da visita (instante do servidor, FR-017). |
| D4 | Em veículo do servidor, as ações de serviço e a inspeção 3D **não aparecem**, como na recepção (ADR-017). "Detalhes" abre a OS na recepção. |
| D5 | O painel separado passa a usar o adaptador: detecta a sessão, carrega e mostra o mesmo selo de origem da tela principal. Sem sessão, mostra o que mostra hoje, com o rótulo "dados deste navegador". |
| D6 | Recarga periódica no painel separado (já existe `timer` em `fleet-page.js`), por GET, sem escrita. Intervalo proposto: 60 s. |

## 6. Testes (escritos antes da implementação)

- **Isolamento:** `visitClosedAt` de uma OS de B nunca aparece na lista de A (o teste de listagem existente passa a conferir o campo). No PostgreSQL, sob `garage_app`, o SELECT de visitas sem `app.conta_id` devolve zero linhas.
- **Regra do pátio (função pura):** visita com OS entregue mais recente e outra aberta fica no pátio; visita encerrada sai; visita com todas as OS entregues e sem encerramento **fica**, com o aviso de visita a encerrar; OS cancelada sozinha numa visita não encerrada fica, pelo mesmo motivo.
- **Situação:** aberta sem confirmação → Em inspeção; confirmada → Pronto para entrega; nenhuma vai para Aguardando aprovação ou Em serviço.
- **Privacidade:** a função do cartão, no modo painel, não devolve o sobrenome (conforme Q1).
- **Adaptador:** o painel separado sem sessão não chama nenhuma rota de negócio.

## 7. Riscos, custo, rollback

- **Risco:** o painel separado num monitor passa a mostrar dados reais. Mitigação: Q1. O uso com cliente real continua bloqueado pelo OB-26 (backup).
- **Custo:** zero. Uma recarga a cada 60 s por painel aberto é desprezível na VPS atual.
- **Migration:** nenhuma. `visitClosedAt` sai de `visita.encerrada_em`, que já existe.
- **Rollback:** `git checkout 9844a64` e reiniciar. O campo novo é só leitura e aditivo no contrato.
- **Desconhecido:** se o monitor da oficina existe e onde fica. A Q1 cobre o pior caso.
