# ADR-016 — Edição de cliente com revisão; a visita guarda o retrato de quem trouxe o carro

Status: **ACEITO** em 27/11/2026, por decisão do responsável (opção A do relatório pré-fatia). Implementa `updateClient` do contrato `07`. **Não altera** `ADR-012` (visita/OS), `ADR-014` (PostgreSQL e RLS) nem `ADR-010` (autoridade na transição).

## Contexto

O contrato `07` declarava `PATCH /v1/clients/{clientId}` com `If-Match` e prometia: *"Não reescreve o clientSnapshot de OS já gravadas; o rótulo histórico é preservado."* O relatório pré-fatia de 27/11/2026, lendo o commit `706463b`, mediu três fatos:

| Fato | Evidência |
|---|---|
| `cliente` não tinha revisão | `drizzle/0001_core_f01.sql` e `drizzle/pg/0001_core_f01.sql`: nenhuma coluna `revisao`. O `If-Match` não teria com o que comparar |
| **O retrato prometido não existia** | `visita` e `ordem_servico` só guardavam `cliente_id`. Editar o cadastro mudaria o que toda OS antiga mostra |
| A tela duplicava cliente | `public/core-adapter.mjs`, `gravarEntrada`: com o Core ativo, sempre `POST /v1/clients`, ignorando o cliente escolhido na lista |

## Decisão

1. **`cliente.revisao`**, começando em 1. Toda edição exige `If-Match` com essa revisão: ausente é 428, divergente é 412. O `UPDATE` repete `revisao = ?` no `WHERE`, para que duas edições concorrentes não passem as duas pela leitura.
2. **`visita.cliente_nome` e `visita.cliente_telefone`** são o retrato do cliente **no momento da entrada**. São lidos do banco pelo servidor em `abrirVisitaComOS`, nunca aceitos do corpo, e **nunca reescritos** por `atualizarCliente`.
3. **O backfill** dá às visitas existentes o cadastro atual. Isso só é verdade porque, até esta migration, não havia edição. A migration PG falha em voz alta se alguma visita ficar sem retrato. Com `FORCE ROW LEVEL SECURITY`, aplicá-la sem ser superusuário faria o `UPDATE` ver zero linhas.
4. **A precondição entra no hash da idempotência.** Mesma chave e mesmo corpo com outro `If-Match` é outra requisição, e dá 409.
5. **Papéis:** `gestor` e `revisor` editam, igual à criação. Restringir é uma mudança reversível que fica para quando houver motivo.
6. **A tela** reaproveita o cliente do Core escolhido. Só manda `PATCH` se nome, telefone ou e-mail mudaram, e recusa a gravação se não conhece a revisão. Cliente do navegador continua virando `POST`, porque não existe no servidor (a migração do acervo local é `SPEC-010`).

### Alternativa descartada

**B — retirar a promessa do contrato** e deixar o histórico mostrar o cadastro atual. Seria mais simples, mas a OS perderia a informação de quem trouxe o carro e por qual telefone foi avisada. Esse registro é o que se consulta numa disputa de entrega.

## Consequências

- O retrato tem só nome e telefone. **E-mail não entra**: não é o canal da recepção, e guardar dado pessoal sem uso é o contrário do que a NFR-011 pede da auditoria.
- A auditoria grava `cliente.atualizar` com ator e revisão nova, **sem dado pessoal**. Não guarda o valor anterior: essa trilha exigiria guardar dado pessoal no histórico e é decisão de privacidade, não desta ADR.
- `VehicleView` continua sem `etag`. Edição de veículo é outra fatia.
- **Limite conhecido:** depois de recarregar a página, os clientes do Core não aparecem na lista da recepção, porque a tela não os busca. Escolher cliente do Core só funciona na sessão em que ele foi criado ou listado. Ligar `listClients` à tela é uma fatia separada.

## Evidência

- `tests/cliente-edicao.test.mjs`: U-01 a U-08, RET-01, RET-02, MIG-05. Antes da implementação: 16 de 34 falhando, junto com os testes do adaptador. Depois: verde.
- `tests/adaptador-core.test.mjs`: A-17 a A-21.
- `tests/repositorio-postgres.test.mjs`: **PG-04h**. Sob `garage_app` com o escopo da conta A, um `UPDATE` cru na linha da conta B altera zero linhas. Roda no job `postgres` do CI; localmente fica `not_run` sem Docker.

## P3 — ensaio em produção, 30/11/2026

Executado pelo responsável na VPS (`garage.bronks.ia.br`), com o selo em **DADOS NO SERVIDOR**, nos commits `2d9583c`, `79d8ffa` e `bef955d`. A migration `drizzle/pg/0003` foi aplicada antes e conferida: 0 visitas sem retrato e 0 tabelas sem FORCE.

| Verificação | Resultado no banco |
|---|---|
| Cliente escolhido na lista não duplica | `Teste P3` aparece **uma vez** |
| A edição grava com revisão | `revisao = 2`, telefone novo `21991119980` |
| O retrato da visita antiga não é reescrito | `TST1A11` mantém `21991119990`; `AVC3E66`, aberta depois da edição, tem `21991119980` |
| A auditoria grava sem dado pessoal | `cliente.criar` (1), `veiculo.criar`, `visita.abrir`, **`cliente.atualizar` (2)**, `veiculo.criar`, `visita.abrir` |

**O que NÃO ficou provado neste ensaio:**
- **Login trocando de conta em produção** (`79d8ffa`). As três sessões mais recentes são todas da mesma conta, então não há registro de login de uma conta com a sessão de outra ainda ativa depois do deploy. A prova existe só no PG-04i, no CI.
- **Selo de alerta** (`bef955d`). Não foi observado laranja em produção; está coberto pelos testes A-22 a A-25.

### Rollback ensaiado — 30/11/2026

`git checkout 706463b` e reinício na VPS: o serviço ficou `active`, `/v1/auth/sessao` respondeu `401` sem sessão e a tela detectou o servidor (selo **DADOS NO SERVIDOR**). O código antigo roda sobre o schema novo sem erro, porque as colunas são aditivas.

**Risco achado no ensaio:** o código antigo não grava `visita.cliente_nome`/`cliente_telefone`. Uma visita aberta durante o rollback fica **sem retrato**, e a trava da migration não roda de novo. Por isso, ao voltar para a versão atual, o procedimento do runbook reaplica o preenchimento e confere que sobram zero visitas sem retrato. Nesse caso o retrato vem do cadastro do momento da volta, e não da entrada. É aceitável só porque essa janela é curta e conhecida.

Não ensaiado: gravar uma visita durante o rollback. O risco acima foi deduzido do código, não observado.
