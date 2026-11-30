// Fatia F-01 — rotas HTTP do núcleo transacional.
//
// Liga o repositório ao contrato 07 (já com D-02, D-03, D-04 e `cancelled`).
//
// DUAS REGRAS QUE ESTE ARQUIVO EXISTE PARA IMPOR:
//
// 1. A identidade NUNCA sai de cabeçalho da requisição. Ela vem de
//    `resolverIdentidade`, que em produção lê a sessão validada no servidor
//    (ADR-011). Todo cabeçalho `oai-*` recebido é DESCARTADO antes de qualquer
//    coisa (OB-06). É a correção de D-10 na borda: hoje `app/chatgpt-auth.ts` e
//    `lib/olp-vault.mjs` tratam `oai-authenticated-user-id` como prova.
//
// 2. `X-Tenant-Id` é seleção, não autorização. Quem decide é o membership
//    resolvido no banco pelo repositório, a cada requisição.

import {ErroAutorizacao, ErroPrecondicao, ErroRegra} from './repositorio.mjs';

const CABECALHOS_IDENTIDADE_PROIBIDOS = [
  'oai-authenticated-user-id',
  'oai-authenticated-user-email',
  'oai-authenticated-user-full-name',
  'oai-authenticated-user-full-name-encoding',
];

const COMANDOS = new Set(['ConfirmRepair', 'DeliverOrder', 'CancelOrder']);

function responder(corpo, status = 200) {
  return new Response(JSON.stringify(corpo), {
    status,
    headers: {
      'Content-Type': 'application/json',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}

/** Erro no formato do schema `Error` do contrato, sem vazar detalhe interno. */
const falhar = (status, code, error) => responder({code, error}, status);

const etagDe = revisao => `"${revisao}"`;
const revisaoDeEtag = valor => {
  if (typeof valor !== 'string') return null;
  const m = /^(?:W\/)?"(\d+)"$/.exec(valor.trim());
  return m ? Number(m[1]) : null;
};

async function hashCorpo(texto) {
  const dados = new TextEncoder().encode(texto);
  const digest = await crypto.subtle.digest('SHA-256', dados);
  return [...new Uint8Array(digest)].map(b => b.toString(16).padStart(2, '0')).join('');
}

/** Mapeia erro de domínio para o status que o contrato declara. */
function mapearErro(erro) {
  if (erro instanceof ErroPrecondicao) {
    return falhar(erro.statusHttp, erro.ausente ? 'PRECONDITION_REQUIRED' : 'PRECONDITION_FAILED', erro.message);
  }
  if (erro instanceof ErroAutorizacao) {
    return falhar(403, 'FORBIDDEN', 'Papel ou tenant não autorizado.');
  }
  if (erro instanceof ErroRegra) {
    const status = erro.status ?? 400;
    const code = erro.codigo
      ?? (status === 404 ? 'NOT_FOUND' : status === 409 ? 'CONFLICT' : 'BAD_REQUEST');
    // `erro.causaInterna`, quando existe, tem nomes de tabela e coluna. Fica
    // no servidor; o cliente recebe só a mensagem de domínio.
    if (erro.causaInterna) console.error('conflito de constraint:', erro.causaInterna);
    return falhar(status, code, erro.message);
  }
  // Violação de constraint que não foi traduzida no repositório.
  if (/UNIQUE constraint|CHECK constraint|FOREIGN KEY/i.test(String(erro?.message))) {
    return falhar(409, 'CONFLICT', 'Estado conflitante.');
  }
  throw erro;
}

/**
 * Cursor de paginação (ADR-017). Opaco para o cliente, mas NÃO secreto: é só
 * posição. Leva a conta e a rota que o emitiram porque o contrato 07 diz que
 * ele é "válido apenas dentro da conta que o emitiu" — usado em outra, ou em
 * outra listagem, é recusado em vez de reposicionar a leitura em silêncio.
 *
 * Não protege nada sozinho e não precisa: a consulta filtra por conta de
 * novo, sempre. A recusa existe para o erro ser visível, não para isolar.
 */
function codificarCursor({contaId, rota, linha}) {
  const json = JSON.stringify({t: contaId, r: rota, c: linha.criado_em, i: linha.id});
  return btoa(json).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function decodificarCursor(valor, {contaId, rota}) {
  if (valor === null || valor === undefined) return {apos: null};
  try {
    const b64 = valor.replace(/-/g, '+').replace(/_/g, '/');
    const dados = JSON.parse(atob(b64 + '='.repeat((4 - (b64.length % 4)) % 4)));
    const ok = dados && typeof dados === 'object'
      && dados.t === contaId && dados.r === rota
      && typeof dados.c === 'string' && typeof dados.i === 'string';
    return ok ? {apos: {criadoEm: dados.c, id: dados.i}} : {invalido: true};
  } catch {
    return {invalido: true};
  }
}

export function criarRoteadorCore({
  repo, resolverIdentidade, agora = () => new Date().toISOString(), tamanhoPagina = 200,
}) {
  if (!repo || typeof resolverIdentidade !== 'function') {
    throw new Error('roteador exige repo e resolverIdentidade');
  }

  /**
   * Idempotência (NFR-002). Mesma chave e mesmo corpo repetem a resposta
   * original; corpo diferente é 409.
   *
   * A chave é por conta e por rota — ver o comentário em
   * drizzle/0002_idempotencia.sql. Sem isso, uma conta bloquearia a outra só
   * por escolher a mesma string.
   */
  async function comIdempotencia({contaId, chave, rota, corpoTexto}, executar) {
    const hash = await hashCorpo(corpoTexto);
    // Nenhum SQL aqui: a persistência é do repositório (OB-21). Esta rota só
    // decide o que a resposta significa.
    const existente = await repo.lerIdempotencia({contaId, chave, rota});

    if (existente) {
      if (existente.hash !== hash) {
        return falhar(409, 'IDEMPOTENCY_MISMATCH',
          'Mesma Idempotency-Key com corpo diferente. Nenhuma gravação foi feita.');
      }
      return responder(JSON.parse(existente.corpo), existente.status);
    }

    const resposta = await executar();
    // Só resultado bem-sucedido é memorizado: repetir um erro transitório
    // impediria o cliente de tentar de novo com a mesma chave.
    if (resposta.status >= 200 && resposta.status < 300) {
      await repo.registrarIdempotencia({
        contaId, chave, rota, hash,
        status: resposta.status,
        corpo: await resposta.clone().text(),
        instante: agora(),
      });
    }
    return resposta;
  }

  /** `ClientView`. Aceita a linha do banco ou o retorno de `atualizarCliente`. */
  function vistaDoCliente(l) {
    return {
      id: l.id, name: l.nome, phone: l.telefone, email: l.email ?? null,
      etag: etagDe(l.revisao),
    };
  }

  /**
   * Busca uma página: pede um item a mais para saber se há próxima, sem uma
   * contagem à parte.
   */
  async function paginar({contaId, rota, cursor, buscar}) {
    const {apos, invalido} = decodificarCursor(cursor, {contaId, rota});
    if (invalido) return {erro: falhar(400, 'CURSOR_INVALID', 'Cursor de paginação inválido para esta listagem.')};
    const linhas = await buscar({apos, limite: tamanhoPagina + 1});
    const temMais = linhas.length > tamanhoPagina;
    const pagina = temMais ? linhas.slice(0, tamanhoPagina) : linhas;
    return {
      pagina,
      nextCursor: temMais ? codificarCursor({contaId, rota, linha: pagina[pagina.length - 1]}) : null,
    };
  }

  function vistaDaOS(linha, extra = {}) {
    const temRetrato = linha.cliente_nome != null || linha.cliente_telefone != null;
    return {
      id: linha.id,
      revision: linha.revisao,
      number: linha.numero,
      type: linha.tipo,
      visitId: linha.visita_id,
      clientId: linha.cliente_id,
      vehicleId: linha.veiculo_id,
      odometerKm: linha.km_entrada ?? null,
      clientSnapshot: temRetrato
        ? {name: linha.cliente_nome ?? null, phone: linha.cliente_telefone ?? null} : null,
      status: linha.status,
      complaint: linha.reclamacao,
      keysReceived: linha.chaves,
      belongings: linha.pertences ?? null,
      receivedBy: linha.recebido_por ?? null,
      fuel: linha.combustivel ?? null,
      notes: linha.observacoes ?? null,
      cancellationReason: linha.motivo_cancelamento ?? null,
      etag: etagDe(linha.revisao),
      ...extra,
    };
  }

  return async function roteador(requisicao) {
    try {
      // OB-06: o que o cliente mandou como identidade não entra. Descartado
      // antes de qualquer leitura, para não haver caminho que o alcance.
      const limpos = new Headers(requisicao.headers);
      for (const h of CABECALHOS_IDENTIDADE_PROIBIDOS) limpos.delete(h);

      const url = new URL(requisicao.url);
      const caminho = url.pathname;
      const metodo = requisicao.method.toUpperCase();

      const identidade = await resolverIdentidade(requisicao);
      if (!identidade?.usuarioId) {
        return falhar(401, 'SIGN_IN_REQUIRED', 'Autentique-se para continuar.');
      }
      const atorId = identidade.usuarioId;
      const instante = agora();
      const requestId = limpos.get('X-Request-Id') ?? crypto.randomUUID();

      // --- GET /v1/auth/sessao: verificação de sessão, e nada mais.
      //
      // Existe para o `auth_request` do nginx proteger o acervo 3D: as
      // licenças dos GLBs estão PENDENTES (34_ASSETS_E_LICENCAS.md), e servi-
      // los em domínio público seria redistribuição antes da auditoria.
      //
      // 204 sem corpo de propósito: é consultada a cada arquivo, e o que
      // importa é o status. NÃO exige tenant — ela responde "quem é", não
      // "onde pode gravar", e exigir escopo aqui a tornaria inútil para
      // proteger estático.
      if (caminho === '/v1/auth/sessao') {
        if (metodo !== 'GET' && metodo !== 'HEAD') {
          return falhar(405, 'METHOD_NOT_ALLOWED', 'Método não permitido.');
        }
        return new Response(null, {
          status: 204,
          headers: {'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff'},
        });
      }

      // --- /v1/me/tenants: não aceita X-Tenant-Id, porque é ele que descobre
      // quais tenants existem para este ator.
      if (caminho === '/v1/me/tenants') {
        if (metodo !== 'GET') return falhar(405, 'METHOD_NOT_ALLOWED', 'Método não permitido.');
        return responder({items: await repo.listarMembership({atorId})});
      }

      const contaId = limpos.get('X-Tenant-Id');
      if (!contaId) return falhar(400, 'TENANT_REQUIRED', 'X-Tenant-Id é obrigatório.');

      // --- POST /v1/work-orders
      if (caminho === '/v1/work-orders') {
        if (metodo !== 'POST') return falhar(405, 'METHOD_NOT_ALLOWED', 'Método não permitido.');
        const chave = limpos.get('Idempotency-Key');
        if (!chave || chave.length < 16) {
          return falhar(400, 'IDEMPOTENCY_KEY_REQUIRED', 'Idempotency-Key é obrigatória (16 a 128 caracteres).');
        }
        const texto = await requisicao.text();
        let corpo;
        try {
          corpo = JSON.parse(texto);
        } catch {
          return falhar(400, 'BAD_REQUEST', 'Corpo inválido.');
        }

        return await comIdempotencia({contaId, chave, rota: 'POST /v1/work-orders', corpoTexto: texto}, async () => {
          const criada = await repo.abrirVisitaComOS({
            contaId, atorId,
            clienteId: corpo.clientId, veiculoId: corpo.vehicleId, placa: corpo.plate,
            tipo: corpo.type, reclamacao: corpo.complaint, chaves: corpo.keysReceived,
            pertences: corpo.belongings, entradaDeclarada: corpo.reportedReceivedAt,
            recebidoPor: corpo.receivedBy, combustivel: corpo.fuel,
            observacoes: corpo.notes, kmEntrada: corpo.odometerKm ?? null,
            instanteServidor: instante, requestId,
          });
          const linha = await repo.obterOS({contaId, atorId, ordemId: criada.ordemId});
          return responder(vistaDaOS(linha, {
            reportedReceivedAt: corpo.reportedReceivedAt,
            serverReceivedAt: instante,
          }), 201);
        });
      }

      // --- GET /v1/work-orders-list
      if (caminho === '/v1/work-orders-list') {
        if (metodo !== 'GET') return falhar(405, 'METHOD_NOT_ALLOWED', 'Método não permitido.');
        // ADR-017: o WorkOrderView COMPLETO. Antes faltavam seis campos
        // obrigatórios do contrato, e a tela não tinha como montar a linha.
        const r = await paginar({
          contaId, rota: 'work-orders-list', cursor: url.searchParams.get('cursor'),
          buscar: ({apos, limite}) => repo.listarOS({
            contaId, atorId, apos, limite,
            status: url.searchParams.get('status'),
            tipo: url.searchParams.get('type'),
          }),
        });
        if (r.erro) return r.erro;
        return responder({
          items: r.pagina.map(l => vistaDaOS(l, {
            reportedReceivedAt: l.entrada_declarada, serverReceivedAt: l.entrada_servidor,
          })),
          nextCursor: r.nextCursor,
        });
      }

      // --- PATCH /v1/clients/{id}: `updateClient` (contrato 07).
      //
      // Ordem das recusas, igual à do comando de OS: chave, depois
      // precondição, depois corpo. A precondição entra no hash da
      // idempotência — mesma chave com outro If-Match é OUTRA requisição, e
      // repetir a resposta antiga mentiria sobre qual revisão foi gravada.
      const mCliente = /^\/v1\/clients\/([^/]+)$/.exec(caminho);
      if (mCliente) {
        if (metodo !== 'PATCH') return falhar(405, 'METHOD_NOT_ALLOWED', 'Método não permitido.');
        const clienteId = decodeURIComponent(mCliente[1]);
        const chave = limpos.get('Idempotency-Key');
        if (!chave || chave.length < 16) {
          return falhar(400, 'IDEMPOTENCY_KEY_REQUIRED', 'Idempotency-Key é obrigatória (16 a 128 caracteres).');
        }
        const ifMatch = limpos.get('If-Match');
        if (!ifMatch) {
          return falhar(428, 'PRECONDITION_REQUIRED', 'If-Match é obrigatório para alterar o cadastro.');
        }
        const revisaoEsperada = revisaoDeEtag(ifMatch);
        if (revisaoEsperada === null) return falhar(400, 'BAD_REQUEST', 'If-Match malformado.');

        const texto = await requisicao.text();
        let corpo;
        try {
          corpo = JSON.parse(texto);
        } catch {
          return falhar(400, 'BAD_REQUEST', 'Corpo inválido.');
        }

        return await comIdempotencia(
          {contaId, chave, rota: `PATCH /v1/clients/${clienteId}`, corpoTexto: `${ifMatch.trim()}\n${texto}`},
          async () => {
            const r = await repo.atualizarCliente({
              contaId, atorId, clienteId,
              nome: corpo?.name, telefone: corpo?.phone, email: corpo?.email,
              revisaoEsperada, instante, requestId,
            });
            const resposta = responder(vistaDoCliente(r), 200);
            resposta.headers.set('ETag', etagDe(r.revisao));
            return resposta;
          },
        );
      }

      // --- /v1/clients e /v1/vehicles: o cadastro que a recepção digita junto
      // com a entrada. Sem estas rotas a tela não tem como falar com o Core,
      // porque `abrirVisitaComOS` exige cliente e veículo que já existam.
      if (caminho === '/v1/clients' || caminho === '/v1/vehicles') {
        const veiculos = caminho === '/v1/vehicles';

        if (metodo === 'GET') {
          const r = await paginar({
            contaId, rota: veiculos ? 'vehicles' : 'clients', cursor: url.searchParams.get('cursor'),
            buscar: ({apos, limite}) => (veiculos
              ? repo.listarVeiculos({
                contaId, atorId, apos, limite, clienteId: url.searchParams.get('clientId'),
              })
              : repo.listarClientes({contaId, atorId, apos, limite})),
          });
          if (r.erro) return r.erro;
          const itens = r.pagina;
          return responder({
            nextCursor: r.nextCursor,
            items: itens.map(l => (veiculos
              ? {
                id: l.id, clientId: l.cliente_id, plate: l.placa, brand: l.marca,
                model: l.modelo, color: l.cor, year: l.ano, km: l.km,
                modelRefId: l.modelo_ref ?? null,
              }
              : vistaDoCliente(l))),
          });
        }
        if (metodo !== 'POST') return falhar(405, 'METHOD_NOT_ALLOWED', 'Método não permitido.');

        const chave = limpos.get('Idempotency-Key');
        if (!chave || chave.length < 16) {
          return falhar(400, 'IDEMPOTENCY_KEY_REQUIRED', 'Idempotency-Key é obrigatória (16 a 128 caracteres).');
        }
        const texto = await requisicao.text();
        let corpo;
        try {
          corpo = JSON.parse(texto);
        } catch {
          return falhar(400, 'BAD_REQUEST', 'Corpo inválido.');
        }

        return await comIdempotencia(
          {contaId, chave, rota: `POST ${caminho}`, corpoTexto: texto},
          async () => {
            if (veiculos) {
              const {id} = await repo.criarVeiculo({
                contaId, atorId, clienteId: corpo.clientId, placa: corpo.plate,
                marca: corpo.brand, modelo: corpo.model, cor: corpo.color,
                ano: corpo.year, km: corpo.km, modeloRef: corpo.modelRefId,
                instante, requestId,
              });
              return responder({
                id, clientId: corpo.clientId, plate: String(corpo.plate ?? '').toUpperCase(),
                brand: corpo.brand, model: corpo.model, color: corpo.color,
                year: corpo.year, km: corpo.km, modelRefId: corpo.modelRefId ?? null,
              }, 201);
            }
            const {id, revisao} = await repo.criarCliente({
              contaId, atorId, nome: corpo.name, telefone: corpo.phone,
              email: corpo.email, instante, requestId,
            });
            return responder({
              id, name: corpo.name, phone: corpo.phone,
              email: typeof corpo.email === 'string' && corpo.email.trim() !== ''
                ? corpo.email.trim().toLowerCase() : null,
              etag: etagDe(revisao),
            }, 201);
          },
        );
      }

      // --- POST /v1/visits/{id}/work-orders: a segunda OS da visita (ADR-012).
      const mAcrescentar = /^\/v1\/visits\/([^/]+)\/work-orders$/.exec(caminho);
      if (mAcrescentar) {
        if (metodo !== 'POST') return falhar(405, 'METHOD_NOT_ALLOWED', 'Método não permitido.');
        const visitaId = decodeURIComponent(mAcrescentar[1]);
        const chave = limpos.get('Idempotency-Key');
        if (!chave || chave.length < 16) {
          return falhar(400, 'IDEMPOTENCY_KEY_REQUIRED', 'Idempotency-Key é obrigatória (16 a 128 caracteres).');
        }
        const texto = await requisicao.text();
        let corpo;
        try {
          corpo = JSON.parse(texto);
        } catch {
          return falhar(400, 'BAD_REQUEST', 'Corpo inválido.');
        }

        return await comIdempotencia(
          {contaId, chave, rota: `POST /v1/visits/${visitaId}/work-orders`, corpoTexto: texto},
          async () => {
            const criada = await repo.acrescentarOS({
              contaId, atorId, visitaId,
              tipo: corpo.type, reclamacao: corpo.complaint, chaves: corpo.keysReceived,
              pertences: corpo.belongings,
              recebidoPor: corpo.receivedBy, combustivel: corpo.fuel,
              observacoes: corpo.notes,
              instanteServidor: instante, requestId,
            });
            const linha = await repo.obterOS({contaId, atorId, ordemId: criada.ordemId});
            return responder(vistaDaOS(linha, {
              reportedReceivedAt: linha.entrada_declarada ?? null,
              serverReceivedAt: linha.entrada_servidor ?? null,
            }), 201);
          },
        );
      }

      // --- POST /v1/visits/{id}/close: encerra a visita se nada mais a segura.
      //
      // Sem Idempotency-Key de propósito: a operação é idempotente por
      // construção — encerrar uma visita já encerrada devolve a mesma resposta
      // e não grava nada. Exigir a chave aqui seria cerimônia sem garantia
      // adicional. As rotas que CRIAM recurso continuam exigindo.
      const mFechar = /^\/v1\/visits\/([^/]+)\/close$/.exec(caminho);
      if (mFechar) {
        if (metodo !== 'POST') return falhar(405, 'METHOD_NOT_ALLOWED', 'Método não permitido.');
        const visitaId = decodeURIComponent(mFechar[1]);
        const r = await repo.encerrarVisitaSePronta({
          contaId, atorId, visitaId, instanteServidor: instante, requestId,
        });
        return responder({
          visitId: visitaId,
          closed: Boolean(r.encerrada),
          openOrders: Number(r.abertas ?? 0),
        });
      }

      const mOS = /^\/v1\/work-orders\/([^/]+)$/.exec(caminho);
      if (mOS) {
        if (metodo !== 'GET') return falhar(405, 'METHOD_NOT_ALLOWED', 'Método não permitido.');
        const linha = await repo.obterOS({contaId, atorId, ordemId: decodeURIComponent(mOS[1])});
        // Mesma resposta para inexistente e para OS de outra conta (F01-T01).
        if (!linha) return falhar(404, 'NOT_FOUND', 'Recurso não encontrado no escopo autorizado.');
        return responder(vistaDaOS(linha, {
          reportedReceivedAt: linha.entrada_declarada ?? null,
          serverReceivedAt: linha.entrada_servidor ?? null,
        }));
      }

      const mCmd = /^\/v1\/work-orders\/([^/]+)\/commands$/.exec(caminho);
      if (mCmd) {
        if (metodo !== 'POST') return falhar(405, 'METHOD_NOT_ALLOWED', 'Método não permitido.');
        const ordemId = decodeURIComponent(mCmd[1]);
        const chave = limpos.get('Idempotency-Key');
        if (!chave || chave.length < 16) {
          return falhar(400, 'IDEMPOTENCY_KEY_REQUIRED', 'Idempotency-Key é obrigatória (16 a 128 caracteres).');
        }
        // D-02: esta é a operação que de fato tem precondição, e por isso é a
        // única do núcleo onde 412 e 428 fazem sentido.
        const ifMatch = limpos.get('If-Match');
        if (!ifMatch) {
          return falhar(428, 'PRECONDITION_REQUIRED', 'If-Match é obrigatório em mutação de OS existente.');
        }
        const revisaoEsperada = revisaoDeEtag(ifMatch);
        if (revisaoEsperada === null) {
          return falhar(400, 'BAD_REQUEST', 'If-Match malformado.');
        }

        const texto = await requisicao.text();
        let corpo;
        try {
          corpo = JSON.parse(texto);
        } catch {
          return falhar(400, 'BAD_REQUEST', 'Corpo inválido.');
        }
        if (!COMANDOS.has(corpo?.command)) {
          return falhar(400, 'UNKNOWN_COMMAND', `Comando não reconhecido: ${JSON.stringify(corpo?.command ?? null)}`);
        }

        return await comIdempotencia(
          {contaId, chave, rota: `POST /v1/work-orders/${ordemId}/commands`, corpoTexto: texto},
          async () => {
            const comum = {contaId, atorId, ordemId, revisaoEsperada, instanteServidor: instante, requestId};
            let r;
            if (corpo.command === 'ConfirmRepair') r = await repo.confirmarReparo(comum);
            else if (corpo.command === 'DeliverOrder') r = await repo.entregar(comum);
            else r = await repo.cancelar({...comum, motivo: corpo.reason});
            return responder({
              commandId: requestId,
              outcome: 'applied',
              revision: r.revisao,
              etag: etagDe(r.revisao),
            });
          },
        );
      }

      return falhar(404, 'NOT_FOUND', 'Recurso não encontrado no escopo autorizado.');
    } catch (erro) {
      return mapearErro(erro);
    }
  };
}
