# ADR-017 — Veículo reaproveitado, km na visita e recepção lendo o servidor

Status: **ACEITO** em 30/11/2026, por decisão do responsável: Q1 = A, Q2 e Q3 como recomendado em `41_RELATORIO_PRE_FATIA_VEICULO_E_CARGA_DO_SERVIDOR.md`. Complementa o `ADR-016` e **não altera** o `ADR-008` nem o `ADR-010`: continua valendo "nunca os dois gravando".

## Contexto

Ver os fatos 1 a 7 do documento `41`. Em resumo: o veículo era criado de novo a cada entrada; a km só existia no cadastro do veículo; a listagem de OS não cumpria o `WorkOrderView`; nenhuma listagem paginava; a tela não lia o servidor ao abrir; e nove telas legadas escreviam em registros do servidor que nunca seriam gravados.

## Decisão

1. **A km é da visita.** Fica em `visita.km_entrada` e chega por `CreateWorkOrder.odometerKm`, que é opcional por compatibilidade. `veiculo.km` passa a significar a km no cadastro do veículo e **não é atualizada** por visitas posteriores.
2. **O veículo só é reaproveitado por escolha explícita.** Há um seletor de veículos do cliente e, se a placa digitada já existir na conta, a tela **oferece** o veículo, mas não troca sozinha. Placa igual nunca vira o mesmo veículo automaticamente (FR-002, SPEC-001).
3. **O veículo reaproveitado é só leitura no formulário**, exceto a km. Não há `updateVehicle`.
4. **`listWorkOrders` e `getWorkOrder` devolvem o `WorkOrderView` completo**, mais `odometerKm` e `clientSnapshot`, o retrato da entrada do `ADR-016`.
5. **As três listagens paginam** por cursor ordenado por `(criado_em, id)`, até 200 itens. O cursor é só posição: **não carrega escopo**, e o filtro por conta é sempre aplicado de novo. Um cursor malformado dá 400.
6. **Registros do servidor vivem numa projeção do adaptador, vista só pela recepção** (Q1 = A). Não entram em `db.clients`, `db.vehicles` nem `db.workOrders`. As outras telas não os veem e, portanto, não conseguem alterá-los sem uma rota. **Consequência aceita:** os carros do servidor não aparecem no pátio, no fechamento nem nos serviços até a fatia de cada tela.
7. **Se a carga falhar, a gravação é recusada.** Sem a lista, o atendente não consegue escolher cliente ou veículo existente, e gravar duplicaria cadastros.
8. **Q2:** o veículo de um cliente pode entrar numa visita aberta em nome de outro cliente da mesma conta. A visita registra quem trouxe.
9. **Q3:** km menor que a última conhecida é gravada, com aviso na tela e sem bloqueio. A regra do hodômetro é da SPEC-002.

## Consequências

- A migration preenche `km_entrada` com `veiculo.km`. Isso só é verdade porque nunca houve reaproveitamento, e a migration **falha** se algum veículo tiver mais de uma visita.
- Na recepção em modo servidor aparecem só os registros do servidor. Os de demonstração do navegador ficam nas outras telas.
- A paginação muda a ordem de `listClients` (era por nome) e de `listVehicles` (era por placa). A tela ordena por conta própria.

## P3 — 30/11/2026

Deploy de `37f1933` na VPS, com a migration `0004` e o ensaio da tela (lista recarregada do servidor, visita encerrada pelas rotas, veículo reaproveitado com km nova). **Resultado relatado pelo responsável: "tudo ok". As saídas não foram anexadas**, então a contagem de veículos sem aumento e as duas `km_entrada` não estão registradas aqui como evidência.

Não ensaiado: o rollback desta versão e a carga falhando em produção.
