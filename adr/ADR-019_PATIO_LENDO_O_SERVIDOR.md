# ADR-019 — Pátio lendo o servidor

Status: **ACEITO** em 08/12/2026, por decisão do responsável: Q1 = A do `43_RELATORIO_PRE_FATIA_PATIO_LENDO_O_SERVIDOR.md`. Relaciona-se a FR-003, **FR-020** (a saída física é da visita), NFR-001, `adr/ADR-016` (retrato na visita), `adr/ADR-017` e `adr/ADR-018`.

## Contexto

Em modo servidor, o pátio (`#patio` e o painel separado `patio.html`) mostrava os carros de demonstração do navegador. O painel separado lia o `localStorage` direto, e o rótulo dizia "dados deste navegador" fixo. E a regra de "está no pátio" era o status da OS mais recente, que tira da tela o carro com uma OS entregue e outra aberta.

## Decisão

1. **No pátio = visita sem encerramento.** `WorkOrderView.visitClosedAt` (anulável) sai de `visita.encerrada_em` pela junção já existente (com `conta_id` nos dois lados). **Sem `listVisits`**: a lista de OS já é carregada inteira. Gatilho para criar a rota: a carga das OS passar de 2 s na VPS.
2. **Situação só com fatos.** Visita com alguma OS aberta e sem confirmação: **Em inspeção**. Todas as abertas confirmadas: **Pronto para entrega**. Nenhuma aberta e visita não encerrada: **Visita a encerrar**, com aviso no cartão. "Aguardando aprovação" e "Em serviço" mostram "Sem dados no servidor" até as SPEC-006/007.
3. **Entrada = `serverReceivedAt` da primeira OS da visita.** A km do cartão é a da visita.
4. **Privacidade (Q1 = A).** O pátio dentro do sistema mostra o nome completo de quem trouxe o carro (retrato da visita). O painel separado mostra **só o primeiro nome**, e a busca dele também não enxerga o sobrenome. O telefone nunca entra no pátio.
5. **Sem ações legadas em carro do servidor:** nem cronômetro de serviço, nem inspeção 3D, nem "Ver acompanhamento". O cartão leva à ficha de recepção da OS aberta.
6. **O painel separado usa o adaptador.** Sem sessão, segue no navegador, como antes, com o selo de origem e o convite para entrar. Com sessão, lê o servidor e recarrega a cada 60 s. **Se a carga falhar, mostra o erro e lista vazia**, e nunca os carros de demonstração no lugar dos reais. Em modo servidor, o painel não semeia demonstração no `localStorage`.
7. Depois de encerrar a visita pela tela (ADR-018), o adaptador **relê a OS** para pegar o `visitClosedAt` do servidor, em vez de usar um relógio local.

## Consequências

- Nenhuma migration. O campo é aditivo no contrato.
- O pátio embutido usa a projeção carregada no início da sessão, como a recepção: um carro registrado em outro computador só aparece ao recarregar a página. O painel separado recarrega sozinho.
- **Limite conhecido:** se a entrega gravar e o encerramento da visita falhar (rede), o carro fica em "Visita a encerrar" sem botão na tela para encerrar. O caminho hoje é o trecho de console do `29_RUNBOOKS.md`.
