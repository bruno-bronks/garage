# 41 — Relatório pré-fatia: veículo reaproveitado e recepção carregando do servidor

Exigido pelo `AGENTS.md` antes de qualquer código. **30/11/2026: respostas Q1 = A, Q2 e Q3 como recomendado; decisões no `adr/ADR-017`.** O que está marcado como **desconhecido** não foi verificado.

| Campo | Valor |
|---|---|
| `task_id` | F-01 / carga-e-veiculo |
| `baseline_commit` | `741290a` |
| `requirements` | FR-002, FR-003, NFR-002, NFR-011, A-01 de `36` / `adr/ADR-008` |
| `spec_revision` | SPEC-001; contrato `07` como está em `741290a` |
| `next_gate` | P1: respostas às perguntas da §6 e ADR-017 |

## 1. Arquivos examinados

`07_OPENAPI_ASYNCAPI.md` (`CreateWorkOrder`, `WorkOrderView`, `WorkOrderPage`, `VehicleInput`, `VehicleView`, `listWorkOrders`, `listVehicles`), `01_REQUISITOS.md` (FR-002, FR-003), `specs/SPEC-001`, `specs/SPEC-002`, `lib/core/repositorio.mjs` (`listarOS`, `listarVeiculos`, `listarClientes`, `abrirVisitaComOS`), `lib/core/rotas.mjs`, `public/core-adapter.mjs`, `public/app.js`, `public/reception-page.js`, `public/reception-state.js`. Também uma contagem de quais telas de `public/` leem e escrevem `db.vehicles` e `db.workOrders`.

## 2. Fatos comprovados no código

1. **O veículo é sempre criado de novo.** Com o servidor ativo, `gravarEntrada` faz `POST /v1/vehicles` em toda entrada. A segunda visita do mesmo carro cria um segundo veículo. Isso contraria a FR-002: *"veículo físico tem identidade persistente"*.
2. **A quilometragem só existe no veículo.** `veiculo.km` é gravada na criação. Nem `visita` nem `ordem_servico` têm km, e o `CreateWorkOrder` não aceita km. Reaproveitar o veículo hoje significa **perder a km da nova entrada ou reescrever a da anterior**. É o mesmo defeito que o ADR-016 corrigiu para o telefone do cliente.
3. **A listagem de OS não cumpre o contrato.** `WorkOrderPage.items` é `WorkOrderView`, que exige `clientId`, `vehicleId`, `complaint`, `keysReceived`, `reportedReceivedAt` e `serverReceivedAt`. `listarOS` devolve só `id`, `visita_id`, `tipo`, `numero`, `status`, `revisao` e `criado_em`. Sem cliente e veículo, a recepção não tem como montar a linha da tabela.
4. **Nenhuma listagem pagina.** O contrato limita a 200 itens por página e define `nextCursor`. As três listagens devolvem tudo e respondem `nextCursor: null`. Hoje não quebra porque a base é minúscula; com mais de 200 registros, o contrato seria violado.
5. **A tela não lê o servidor ao abrir.** `detectar()` só consulta `/v1/me/tenants`. Clientes, veículos e OS do servidor só aparecem na sessão em que foram criados. Ao recarregar, a lista mostra "0".
6. **Textos fixos dizem o contrário do que acontece.** "Dados salvos neste navegador · Sem sincronização entre computadores" no topo da recepção e "Os dados permanecem neste navegador" no formulário aparecem mesmo com o selo em DADOS NO SERVIDOR.
7. **Registros do servidor já entram no estado das outras telas.** `projetar()` põe a OS e o veículo do servidor em `db.vehicles` e `db.workOrders`. Pela contagem de §1, **nove módulos escrevem nessas coleções**, entre eles `order-workflow.js`, `service-time.js`, `vehicle-models.js` e `fleet-data.js`. Como `semRegistrosDoCore` (A-13) não deixa esses registros irem para o `localStorage`, **o que essas telas mudam num registro do servidor some ao recarregar, sem aviso**. Hoje isso vale para os registros da sessão. Carregar tudo do servidor estende o problema à base inteira.

## 3. Requisitos e invariantes afetados

- **FR-002:** veículo com identidade persistente. Reaproveitar só por escolha explícita: *"placa não é identificador universal"*, e a SPEC-001 diz *"não mesclar clientes/veículos por aproximação"*.
- **FR-003:** a visita registra as condições da entrada, e a km é uma delas.
- **A-01 de `36` / ADR-008:** nunca os dois gravando. O fato 7 é uma forma sutil de violar isso: a tela legada "grava" num registro do servidor, e a gravação não vai a lugar nenhum.
- **Invariante novo:** a km de uma entrada não é reescrita por entradas posteriores.

## 4. Decisões propostas (viram o ADR-017 depois das respostas da §6)

| # | Decisão | Motivo |
|---|---|---|
| D1 | `visita.km_entrada`; `CreateWorkOrder.odometerKm` **opcional** (compatível com quem já chama); `WorkOrderView.odometerKm` | Fato 2. `veiculo.km` passa a significar "km no cadastro" e não é atualizada |
| D2 | Reaproveitar o veículo **só por escolha**: um seletor "Usar veículo já cadastrado", filtrado pelo cliente escolhido. Se a placa digitada já existir na conta, a tela **oferece** o veículo, mas não troca sozinha | FR-002 e SPEC-001: nunca mesclar por placa |
| D3 | O veículo reaproveitado fica **só leitura** no formulário, exceto a km, que vai para a visita | Não existe `updateVehicle`, e editar sem rota seria gravar só no navegador |
| D4 | `listarOS` devolve o `WorkOrderView` completo, com junção na visita | Fato 3 |
| D5 | Paginação por cursor nas três listagens, ordenada por `(criado_em, id)`, até 200 por página. A tela busca até esgotar | Fato 4. O cursor não carrega escopo: o filtro por conta é sempre aplicado de novo |
| D6 | Ao abrir com o servidor ativo, a tela carrega clientes, veículos e OS. **Se a carga falhar, mostra erro e não grava**, em vez de uma lista vazia | A lição de 30/11: falha silenciosa vira dado no lugar errado |
| D7 | Textos fixos condicionados ao modo | Fato 6 |
| D8 | **Depende da Q1** | Fato 7 |

## 5. Contratos que mudam

- `CreateWorkOrder`: entra `odometerKm`, inteiro de 0 a 2.000.000, opcional.
- `WorkOrderView`: entra `odometerKm`, nulo para OS anteriores à migration se o preenchimento não for aplicável (ver §9).
- `listWorkOrders`, `listClients` e `listVehicles`: passam a honrar `nextCursor`. Não há mudança de schema; o comportamento passa a cumprir o que já estava declarado.
- Validação normativa (`scripts/verify-contract.py`) obrigatória antes do P1.

## 6. Perguntas

**Q1 — bloqueante (risco de perder dado em silêncio, fato 7).** Onde ficam os registros carregados do servidor?

- **A (recomendo): numa projeção separada, lida só pela recepção.** O pátio, o fechamento e as demais telas continuam vendo só os registros locais. Os carros do servidor **não aparecem no pátio** até a fatia de cada tela. Os registros criados na sessão também saem de `db.vehicles` e `db.workOrders`. **Nenhuma tela consegue mexer num registro do servidor sem rota.**
- **B: em `db`, como hoje.** Tudo aparece em todas as telas, mas qualquer ação do pátio, do fechamento, dos serviços ou das fotos sobre um carro do servidor se perde ao recarregar.

**Q2 — não bloqueante.** O veículo de um cliente pode entrar numa visita aberta em nome de outro cliente da mesma conta? Por exemplo, quando outra pessoa da família traz o carro. Hoje o servidor aceita, porque só confere que os dois são da conta. Recomendo **manter assim**: a visita registra quem trouxe, com retrato (ADR-016). A tela filtra o seletor pelo cliente escolhido, mas não proíbe.

**Q3 — não bloqueante.** km menor que a da visita anterior: recomendo **gravar e mostrar um aviso na tela, sem bloquear**. A regra do hodômetro é da SPEC-002, e bloquear aqui seria decidir por ela.

## 7. Cenários de teste (escritos antes da implementação)

**Isolamento entre contas (P2 não fecha sem estes):**
- `listarOS` completo de A não traz cliente, veículo ou visita de B, nos dois bancos.
- Um cursor obtido em A e usado com `X-Tenant-Id` de B não devolve linhas de B (403 por membership). Com o tenant de A, um cursor forjado não atravessa a conta.
- Reaproveitar um `vehicleId` de B numa OS de A dá 404 (regressão do F01-T08).
- **PostgreSQL, sob `garage_app`:** a junção OS + visita + cliente + veículo com o escopo de A devolve zero linhas de B, mesmo com SQL cru.

**Funcionais:**
- A km da segunda visita é gravada na visita, e a da primeira não muda.
- `odometerKm` ausente continua aceito.
- A paginação devolve tudo, sem repetir nem pular, com 450 OS e duas páginas cheias.
- O adaptador, com veículo escolhido, não faz `POST /v1/vehicles`. Com placa igual digitada sem escolher, faz `POST`, porque não mescla sozinho.
- A carga falhando deixa a tela em estado de erro e **recusa gravar**. Com a carga certa, a lista sobrevive ao recarregar.
- Com a opção A da Q1: nenhum registro do servidor aparece em `db.vehicles` nem em `db.workOrders`.
- Migration: preenche `km_entrada` das visitas existentes e falha se algum veículo tiver mais de uma visita.

## 8. Riscos

| Risco | Tratamento |
|---|---|
| Preenchimento de `km_entrada` errado | Só é válido porque nunca houve reaproveitamento: cada veículo tem no máximo uma visita. A migration confere isso e falha se não for verdade |
| A carga de toda a base deixa a abertura lenta | A base hoje é minúscula. Paginação de 200 por vez; medir quando houver volume (**desconhecido**) |
| Opção A esconde do pátio os carros do servidor | É uma escolha visível e declarada, e não perde dado. A fatia do pátio resolve |
| A paginação muda a ordem que a tela recebia | O teste de 450 OS cobre |

## 9. Custo, migration e rollback

- **Custo operacional:** zero. Sem serviço novo, sem biblioteca nova.
- **Migration** (SQLite `0006`, PG `0004`): `visita.km_entrada` anulável. O preenchimento vem de `veiculo.km` pela visita, protegido pela trava de "no máximo uma visita por veículo".
- **Rollback:** a coluna é aditiva e o código antigo a ignora. Uma visita aberta durante o rollback fica sem `km_entrada`. Ao voltar, reaplicar o preenchimento é seguro, porque o código antigo sempre cria veículo novo e a km dele é a da entrada. Fica no runbook, como no ADR-016.
- **P3:** pull, migration como superusuário, conferência, reinício. Ensaio na tela: duas visitas do mesmo carro com km diferente, recarregar e ver a lista. Depois, rollback ensaiado nas duas direções.

## 10. Desconhecidos

- O tempo de carga com volume real.
- Se alguma tela legada além das nove contadas escreve nos registros por outro caminho. A contagem foi por padrão de texto, não por análise completa.
- A regra do hodômetro (SPEC-002), deixada de fora de propósito.
