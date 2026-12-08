// Fatia F-01 — adaptador entre a tela de recepção e o Core.
//
// A REGRA QUE ESTE ARQUIVO EXISTE PARA IMPOR, de A-01 de `36` e `adr/ADR-008`:
// **nunca os dois gravando**. Enquanto o Core e o `localStorage` forem ambos
// autoridade, existem dois registros do mesmo atendimento que divergem em
// silêncio, e nenhum dos dois serve para dizer o que aconteceu com o carro de
// alguém.
//
// Daí três decisões que parecem rígidas e são de propósito:
//
//   1. A autoridade é decidida UMA vez, em `detectar()`, e vale para a sessão
//      inteira. Decidir por gravação deixaria uma entrada ir para o servidor e
//      a seguinte para o navegador.
//
//   2. Com o Core ativo, falha é FALHA. Não há queda para o `localStorage`
//      quando o servidor cai — essa é a tentação que cria os dois registros.
//
//   3. Com o Core inativo, este módulo não toca em nada. O caminho antigo
//      segue exatamente como estava.
//
// LIMITE CONHECIDO, declarado em vez de escondido: o Core não tem transação
// entre requisições. Cliente, veículo e OS são três gravações, e uma falha na
// terceira deixa as duas primeiras gravadas. O adaptador não finge o contrário:
// `gravadoAntesDaFalha` no erro diz exatamente o que ficou. Fechar isso exige
// uma rota de recepção transacional no servidor — fatia futura.

const ROTA_TENANTS = '/v1/me/tenants';
const ROTA_LOGIN = '/v1/auth/login/google';

/** Idempotency-Key: por rota, nunca repetida entre rotas da mesma entrada. */
function chaveDeIdempotencia(rotulo) {
  const aleatorio = (globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random()}`)
    .replace(/[^a-z0-9]/gi, '');
  return `${rotulo}-${aleatorio}`.slice(0, 120).padEnd(16, '0');
}

/** Converte `datetime-local` do formulário em instante ISO declarado. */
function instanteDeclarado(valor) {
  if (typeof valor !== 'string' || valor.trim() === '') return new Date().toISOString();
  const d = new Date(valor);
  return Number.isNaN(d.getTime()) ? new Date().toISOString() : d.toISOString();
}

const inteiro = valor => {
  const n = Number(valor);
  return Number.isFinite(n) ? Math.trunc(n) : null;
};

const texto = valor => {
  const v = String(valor ?? '').trim();
  return v === '' ? null : v;
};

class ErroDoCore extends Error {
  constructor(mensagem, {codigo = null, status = null, gravadoAntesDaFalha = null} = {}) {
    super(mensagem);
    this.name = 'ErroDoCore';
    this.codigo = codigo;
    this.status = status;
    this.gravadoAntesDaFalha = gravadoAntesDaFalha;
  }
}

/**
 * @param {object} opcoes
 * @param {typeof fetch} [opcoes.fetch]
 * @param {() => void} [opcoes.persistirLocal] só para o teste provar que NÃO é chamada.
 */
export function criarAdaptadorCore({
  fetch: buscar = globalThis.fetch?.bind(globalThis),
  persistirLocal = null,
} = {}) {
  let ativo = false;
  let tenantId = null;
  let papel = null;

  // ADR-017, Q1 = A: o que veio do servidor mora AQUI, e não em
  // db.vehicles/db.workOrders. Nove telas legadas escrevem nessas coleções; o
  // que escrevessem num registro do servidor não iria a lugar nenhum.
  const projecao = {clients: [], vehicles: [], workOrders: []};
  let estadoDaCarga = 'nao-tentada';

  const upsert = (lista, item) => {
    const i = lista.findIndex(x => x.id === item.id);
    if (i >= 0) lista[i] = {...lista[i], ...item};
    else lista.push(item);
  };

  /** Percorre todas as páginas de uma listagem. Teto alto, mas finito. */
  async function todas(caminho) {
    const itens = [];
    let cursor = null;
    for (let pagina = 0; pagina < 100; pagina++) {
      const url = cursor ? `${caminho}?cursor=${encodeURIComponent(cursor)}` : caminho;
      const dados = await pedir(url, {metodo: 'GET'});
      itens.push(...(dados?.items ?? []));
      if (!dados?.nextCursor) return itens;
      cursor = dados.nextCursor;
    }
    throw new ErroDoCore(`A listagem ${caminho} não terminou em 100 páginas.`, {codigo: 'LOAD_FAILED'});
  }

  async function pedir(caminho, {metodo = 'GET', corpo, rotulo, gravado = null, ifMatch = null} = {}) {
    const cabecalhos = {};
    if (tenantId) cabecalhos['X-Tenant-Id'] = tenantId;
    if (metodo === 'POST' || metodo === 'PATCH') {
      cabecalhos['Content-Type'] = 'application/json';
      cabecalhos['Idempotency-Key'] = chaveDeIdempotencia(rotulo ?? 'core');
    }
    if (ifMatch) cabecalhos['If-Match'] = ifMatch;

    let resposta;
    try {
      resposta = await buscar(caminho, {
        method: metodo,
        headers: cabecalhos,
        credentials: 'same-origin',
        body: corpo === undefined ? undefined : JSON.stringify(corpo),
      });
    } catch (erro) {
      // Sem queda para o navegador: ver a regra 2 no cabeçalho deste arquivo.
      throw new ErroDoCore(
        'Não foi possível falar com o servidor. A entrada NÃO foi registrada. '
        + 'Verifique a conexão e tente de novo.',
        {codigo: 'NETWORK', gravadoAntesDaFalha: gravado},
      );
    }

    let dados = null;
    try {
      dados = await resposta.json();
    } catch {
      dados = null;
    }
    if (!resposta.ok) {
      throw new ErroDoCore(
        dados?.error ?? `O servidor recusou a operação (${resposta.status}).`,
        {codigo: dados?.code ?? null, status: resposta.status, gravadoAntesDaFalha: gravado},
      );
    }
    return dados;
  }

  /**
   * Decide o que fazer com o cliente da entrada.
   *
   * Até 27/11/2026, com o Core ativo, isto era sempre POST: escolher um
   * cliente já cadastrado na lista era ignorado e cada entrada nova criava um
   * cadastro duplicado. Agora:
   *
   *   - cliente do Core escolhido, sem alteração  → reaproveita o id, nada sai;
   *   - cliente do Core escolhido, com alteração  → PATCH com If-Match;
   *   - cliente do Core sem revisão conhecida     → recusa (nem duplica, nem
   *     sobrescreve às cegas);
   *   - cliente do navegador, ou nenhum           → POST, como antes. Cliente
   *     local não existe no servidor; trazê-lo é SPEC-010.
   */
  async function resolverCliente({input, source}) {
    const corpo = {name: texto(input.name), phone: texto(input.phone), email: texto(input.email)};
    const escolhido = input.clientId && Array.isArray(source?.clients)
      ? source.clients.find(c => c?.id === input.clientId && c?.origem === 'core')
      : null;

    if (!escolhido) {
      return pedir('/v1/clients', {metodo: 'POST', rotulo: 'cliente', corpo});
    }

    const mesmoEmail = (texto(escolhido.email)?.toLowerCase() ?? null)
      === (corpo.email?.toLowerCase() ?? null);
    const mudou = texto(escolhido.name) !== corpo.name
      || texto(escolhido.phone) !== corpo.phone
      || !mesmoEmail;
    if (!mudou) {
      return {
        id: escolhido.id, name: escolhido.name, phone: escolhido.phone,
        email: escolhido.email ?? null, etag: escolhido.etag ?? null,
      };
    }
    if (!escolhido.etag) {
      throw new ErroDoCore(
        'A revisão deste cadastro não é conhecida nesta tela, então a alteração não foi enviada. '
        + 'Nada foi gravado. Recarregue a página e tente de novo.',
        {codigo: 'CLIENT_REVISION_UNKNOWN'},
      );
    }
    return pedir(`/v1/clients/${encodeURIComponent(escolhido.id)}`, {
      metodo: 'PATCH', rotulo: 'cliente-edicao', ifMatch: escolhido.etag, corpo,
    });
  }

  /** O que acabou de ser gravado passa a existir na projeção (ADR-017). */
  function registrarNaProjecao({client, vehicle, order}) {
    upsert(projecao.clients, {...client, origem: 'core'});
    upsert(projecao.vehicles, {...vehicle, origem: 'core', client: client.name});
    upsert(projecao.workOrders, {
      ...order, origem: 'core',
      // Retrato de quem trouxe, como o servidor grava na visita (ADR-016).
      clientSnapshot: {name: client.name, phone: client.phone},
    });
  }

  /** Vista para a tela redesenhar, com a linha de histórico da entrada. */
  function vistaComHistorico(source, {vehicle, order}) {
    const historico = Array.isArray(source.history) ? source.history : [];
    return {
      ...source,
      clients: structuredClone(projecao.clients),
      vehicles: structuredClone(projecao.vehicles),
      workOrders: structuredClone(projecao.workOrders),
      history: [{
        text: `Recepção concluída no servidor: ${order.number} · ${vehicle.plate}`,
        date: new Date().toLocaleString('pt-BR', {timeZone: 'America/Sao_Paulo'}),
      }, ...historico],
    };
  }

  return {
    get ativo() { return ativo; },
    get tenantId() { return tenantId; },

    /**
     * Decide, uma única vez, quem é a autoridade desta sessão.
     *
     * Autenticar não basta: identidade diz quem é a pessoa, e só o membership
     * diz em que oficina ela pode gravar. Sem tenant, o Core não assume.
     */
    async detectar() {
      let dados;
      try {
        const resposta = await buscar(ROTA_TENANTS, {credentials: 'same-origin'});
        if (resposta.status === 401 || resposta.status === 403) {
          ativo = false;
          return {ativo: false, causa: 'sem-sessao', motivo: 'sem sessão autenticada no servidor (login não feito)'};
        }
        if (!resposta.ok) {
          ativo = false;
          return {ativo: false, causa: 'indisponivel', motivo: `Core indisponível (${resposta.status})`};
        }
        dados = await resposta.json();
      } catch {
        ativo = false;
        return {ativo: false, causa: 'inalcancavel', motivo: 'servidor inalcançável'};
      }

      const primeira = (dados?.items ?? [])[0];
      if (!primeira?.tenantId) {
        ativo = false;
        return {ativo: false, causa: 'sem-oficina', motivo: 'nenhuma oficina autorizada para este usuário'};
      }
      tenantId = primeira.tenantId;
      papel = primeira.role ?? null;
      ativo = true;
      return {ativo: true, causa: null, tenantId, papel: primeira.role ?? null};
    },

    get estadoDaCarga() { return estadoDaCarga; },

    /** Papel na oficina, de /v1/me/tenants. Para ESCONDER botões, não para autorizar. */
    get papel() { return papel; },

    /**
     * Executa um comando sobre uma OS do servidor (ADR-018) e relê a OS.
     *
     * As recusas ANTES de chamar existem para a tela não mandar o que o
     * servidor recusaria de qualquer forma. Não substituem a validação dele.
     *
     * `entregar` exige `pagamentoAcertado === true`: é a DECLARAÇÃO do gestor
     * de que o pagamento foi acertado fora do sistema. Não é verificação; o
     * sistema ainda não tem ledger (SPEC-008).
     */
    async executarComando({ordemId, acao, motivo = null, entregueA = null, pagamentoAcertado = false, checklist = null}) {
      if (!ativo) throw new ErroDoCore('O Core não está ativo nesta sessão.');
      const os = projecao.workOrders.find(o => o.id === ordemId);
      if (!os) throw new ErroDoCore('OS não encontrada na lista carregada do servidor.', {codigo: 'NOT_FOUND'});

      let corpo;
      if (acao === 'confirmar') {
        corpo = {type: 'ConfirmRepair'};
      } else if (acao === 'cancelar') {
        if (!texto(motivo)) throw new ErroDoCore('Informe o motivo do cancelamento.', {codigo: 'BAD_REQUEST'});
        corpo = {type: 'CancelOrder', payload: {reason: texto(motivo)}};
      } else if (acao === 'entregar') {
        if (pagamentoAcertado !== true) {
          throw new ErroDoCore(
            'Para liberar a entrega, confirme que o pagamento foi acertado fora do sistema. '
            + 'O sistema ainda não verifica saldo.',
            {codigo: 'PAYMENT_DECLARATION_REQUIRED'},
          );
        }
        if (!texto(entregueA)) throw new ErroDoCore('Informe quem retirou o veículo.', {codigo: 'BAD_REQUEST'});
        // O checklist é o que UMA PESSOA conferiu. Preenchê-lo aqui com `true`
        // fixo seria o sistema afirmar o que ninguém marcou.
        const c = checklist ?? {};
        if (c.qualityReviewed !== true || c.itemsReturned !== true || c.instructionsGiven !== true) {
          throw new ErroDoCore('Marque os três itens do checklist de entrega.', {codigo: 'CHECKLIST_INCOMPLETE'});
        }
        corpo = {
          type: 'DeliverOrder',
          payload: {
            releasedTo: texto(entregueA), paymentSettledOutsideSystem: true,
            checklist: {qualityReviewed: true, itemsReturned: true, instructionsGiven: true},
          },
        };
      } else {
        throw new ErroDoCore(`Ação desconhecida: ${acao}`, {codigo: 'BAD_REQUEST'});
      }
      corpo.commandId = globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random()}`;

      try {
        await pedir(`/v1/work-orders/${encodeURIComponent(ordemId)}/commands`, {
          metodo: 'POST', rotulo: `cmd-${acao}`, ifMatch: os.etag, corpo,
        });
      } catch (erro) {
        if (erro?.status === 412) {
          // Outra aba ou pessoa mexeu na OS. Recarrega e AVISA; tentar de novo
          // com a etag nova seria aplicar um comando sobre um estado que quem
          // clicou não viu.
          await this.carregar().catch(() => {});
          throw new ErroDoCore(
            'Esta OS foi alterada em outro lugar. A lista foi recarregada: confira e repita, se ainda fizer sentido.',
            {codigo: 'STALE', status: 412},
          );
        }
        throw erro;
      }

      const atual = osParaTela(await pedir(`/v1/work-orders/${encodeURIComponent(ordemId)}`, {metodo: 'GET'}));
      upsert(projecao.workOrders, atual);
      const veiculo = projecao.vehicles.find(v => v.id === atual.vehicleId);
      if (veiculo) veiculo.status = SITUACAO_DA_OS[atual.status] ?? veiculo.status;

      // FR-020: a saída física é da VISITA. Depois de entregar ou cancelar,
      // tenta encerrar e diz o resultado; não encerrar não é erro.
      let visita = null;
      if (atual.status !== 'open') {
        const r = await pedir(`/v1/visits/${encodeURIComponent(atual.visitId)}/close`, {metodo: 'POST', rotulo: 'visita'});
        visita = {encerrada: Boolean(r?.closed), abertas: Number(r?.openOrders ?? 0)};
        if (visita.encerrada) {
          // ADR-019: o instante do encerramento é do SERVIDOR; relê em vez de
          // inventar um relógio local. Sem isto o pátio mostraria o carro
          // que acabou de sair.
          const relida = osParaTela(await pedir(`/v1/work-orders/${encodeURIComponent(ordemId)}`, {metodo: 'GET'}));
          upsert(projecao.workOrders, relida);
          for (const o of projecao.workOrders) {
            if (o.visitId === relida.visitId) o.visitClosedAt = relida.visitClosedAt;
          }
        }
      }
      return {os: atual, visita};
    },

    /**
     * Carrega do servidor o que a recepção mostra: clientes, veículos e OS.
     *
     * Falhar aqui é ERRO, não lista vazia (D6 do doc 41). Uma lista vazia por
     * falha levaria o atendente a cadastrar de novo quem já existe; e, depois
     * disso, `gravarEntrada` recusa até a carga dar certo.
     */
    async carregar() {
      if (!ativo) throw new ErroDoCore('O Core não está ativo nesta sessão.');
      try {
        const clientes = await todas('/v1/clients');
        const veiculos = await todas('/v1/vehicles');
        const ordens = await todas('/v1/work-orders-list');
        const nomePorCliente = new Map(clientes.map(c => [c.id, c.name]));
        // A situação do veículo na tela sai da OS mais recente dele.
        const ultimaOS = new Map();
        for (const o of ordens) {
          const atual = ultimaOS.get(o.vehicleId);
          if (!atual || String(o.serverReceivedAt) > String(atual.serverReceivedAt)) ultimaOS.set(o.vehicleId, o);
        }
        projecao.clients = clientes.map(c => ({
          id: c.id, name: c.name, phone: c.phone, email: c.email ?? null, etag: c.etag ?? null, origem: 'core',
        }));
        projecao.vehicles = veiculos.map(v => ({
          id: v.id, clientId: v.clientId, plate: v.plate, brand: v.brand, model: v.model,
          color: v.color, year: v.year, km: v.km, modelRefId: v.modelRefId ?? null,
          client: nomePorCliente.get(v.clientId) ?? null,
          status: SITUACAO_DA_OS[ultimaOS.get(v.id)?.status] ?? null,
          origem: 'core',
        }));
        projecao.workOrders = ordens.map(osParaTela);
        estadoDaCarga = 'ok';
        return {clientes: clientes.length, veiculos: veiculos.length, ordens: ordens.length};
      } catch (erro) {
        estadoDaCarga = 'falhou';
        throw new ErroDoCore(
          'Não foi possível carregar os cadastros do servidor. Para não duplicar clientes e '
          + 'veículos, novas entradas estão bloqueadas até recarregar a página com sucesso.',
          {codigo: 'LOAD_FAILED', status: erro?.status ?? null},
        );
      }
    },

    /**
     * O estado que a RECEPÇÃO enxerga: o da aplicação, com as três coleções
     * trocadas pela projeção do servidor. Cópia: nada aqui muta `db`.
     */
    vistaDaRecepcao(db) {
      return {
        ...db,
        clients: structuredClone(projecao.clients),
        vehicles: structuredClone(projecao.vehicles),
        workOrders: structuredClone(projecao.workOrders),
      };
    },

    /** Atalho para teste: define a autoridade sem passar pela detecção. */
    forcarAtivo({tenantId: t}) {
      tenantId = t;
      ativo = true;
    },

    /**
     * Grava uma entrada de recepção no Core.
     *
     * Três requisições em ordem, porque uma depende da anterior: o veículo
     * precisa do cliente, e a OS precisa dos dois.
     */
    async gravarEntrada({input, source = null, options = {}}) {
      if (!ativo) {
        throw new ErroDoCore('O Core não está ativo nesta sessão; a gravação não foi tentada.');
      }
      if (estadoDaCarga === 'falhou') {
        throw new ErroDoCore(
          'Os cadastros do servidor não carregaram. A entrada NÃO foi gravada, para não '
          + 'duplicar cliente ou veículo. Recarregue a página.',
          {codigo: 'LOAD_FAILED'},
        );
      }
      if (options.editingId) {
        // O Core não tem rota de edição nesta fatia. Aceitar gravaria a
        // alteração só no navegador, e os dois registros passariam a divergir
        // — exatamente o que ADR-008 proíbe. Recusar é a opção honesta.
        throw new ErroDoCore(
          'A edição de uma entrada já registrada ainda não existe no servidor. '
          + 'Nada foi alterado. Registre uma nova entrada ou aguarde a rota de edição.',
          {codigo: 'EDIT_NOT_SUPPORTED'},
        );
      }

      const cliente = await resolverCliente({input, source});

      // Veículo reaproveitado SÓ por escolha explícita (ADR-017, FR-002): placa
      // igual sem escolha cria outro, porque placa não é identificador.
      const escolhido = input.vehicleId && Array.isArray(source?.vehicles)
        ? source.vehicles.find(v => v?.id === input.vehicleId && v?.origem === 'core')
        : null;
      const veiculo = escolhido ? {id: escolhido.id, plate: escolhido.plate} : await pedir('/v1/vehicles', {
        metodo: 'POST', rotulo: 'veiculo',
        gravado: {clientId: cliente.id},
        corpo: {
          clientId: cliente.id,
          plate: String(input.plate ?? '').toUpperCase().replace(/[^A-Z0-9]/g, ''),
          brand: texto(input.brand),
          model: texto(input.model),
          color: texto(input.color),
          // Números, não strings: o contrato declara integer.
          year: inteiro(input.year),
          km: inteiro(input.km),
          modelRefId: texto(input.modelRefId),
        },
      });

      const os = await pedir('/v1/work-orders', {
        metodo: 'POST', rotulo: 'os',
        gravado: {clientId: cliente.id, vehicleId: veiculo.id},
        corpo: {
          clientId: cliente.id,
          vehicleId: veiculo.id,
          plate: veiculo.plate,
          type: 'OFI',
          complaint: texto(input.complaint),
          keysReceived: inteiro(input.keys) ?? 0,
          belongings: texto(input.belongings),
          receivedBy: texto(input.receivedBy),
          fuel: texto(input.fuel),
          notes: texto(input.notes),
          // A km é da VISITA (ADR-017): vai na OS, e não reescreve o veículo.
          odometerKm: inteiro(input.km),
          // AUD-04: só o DECLARADO sai daqui. O instante autenticado é
          // carimbado pelo servidor, e é dele que sai o ano do número da OS —
          // mandar `serverReceivedAt` do navegador seria deixar o cliente
          // escolher o ano da numeração.
          reportedReceivedAt: instanteDeclarado(input.enteredLocal),
        },
      });

      // `persistirLocal` existe para o teste A-04 provar que ela NÃO é chamada.
      // Se algum dia alguém a invocar aqui, o teste quebra — que é o ponto.
      void persistirLocal;

      const resultado = {
        origem: 'core',
        client: {
          id: cliente.id, name: cliente.name ?? texto(input.name),
          phone: cliente.phone ?? texto(input.phone), email: cliente.email ?? null,
          etag: cliente.etag ?? null,
        },
        vehicle: escolhido
          ? {...escolhido, status: 'Em inspeção', workOrderId: os.id}
          : {
            id: veiculo.id, clientId: cliente.id, plate: veiculo.plate,
            brand: input.brand, model: input.model, color: input.color,
            year: inteiro(input.year), km: inteiro(input.km),
            modelRefId: texto(input.modelRefId), status: 'Em inspeção',
            workOrderId: os.id,
          },
        order: {
          id: os.id, number: os.number, type: os.type, visitId: os.visitId,
          status: os.status, revision: os.revision, etag: os.etag,
          clientId: cliente.id, vehicleId: veiculo.id,
          enteredAt: instanteDeclarado(input.enteredLocal),
          complaint: texto(input.complaint), receivedBy: texto(input.receivedBy),
          keys: inteiro(input.keys) ?? 0, fuel: texto(input.fuel),
          belongings: texto(input.belongings), notes: texto(input.notes),
          km: inteiro(input.km),
        },
      };

      // Estado para a TELA redesenhar. Não é o registro — é a projeção do que
      // o servidor gravou. Cópia, nunca mutação do objeto recebido: mutar o
      // estado vivo deixaria a tela mostrando algo que a gravação pode não ter
      // concluído.
      registrarNaProjecao(resultado);
      resultado.db = source ? vistaComHistorico(source, resultado) : null;
      return resultado;
    },
  };
}

/** A OS do servidor (`WorkOrderView`) no formato que a tela legada lê. */
function osParaTela(o) {
  return {
    id: o.id, number: o.number, type: o.type, visitId: o.visitId, status: o.status,
    revision: o.revision, etag: o.etag, clientId: o.clientId, vehicleId: o.vehicleId,
    enteredAt: o.reportedReceivedAt, serverReceivedAt: o.serverReceivedAt ?? null,
    visitClosedAt: o.visitClosedAt ?? null, complaint: o.complaint, receivedBy: o.receivedBy ?? null,
    keys: o.keysReceived, fuel: o.fuel ?? null, belongings: o.belongings ?? null,
    notes: o.notes ?? null, km: o.odometerKm ?? null, clientSnapshot: o.clientSnapshot ?? null,
    cancellationReason: o.cancellationReason ?? null,
    repairConfirmedAt: o.repairConfirmedAt ?? null, deliveredAt: o.deliveredAt ?? null,
    deliveredWithoutSegregation: o.deliveredWithoutSegregation === true,
    deliveredWithoutBalanceCheck: o.deliveredWithoutBalanceCheck === true,
    origem: 'core',
  };
}

/** Situação do veículo na tela, a partir do status da OS mais recente. */
const SITUACAO_DA_OS = {open: 'Em inspeção', delivered: 'Entregue', cancelled: 'Cancelada'};

/**
 * O que a recepção em modo servidor devolve à aplicação: SÓ o histórico.
 *
 * ADR-017, Q1 = A. Clientes, veículos e OS do servidor ficam na projeção do
 * adaptador; deixá-los entrar em `db` os exporia às telas legadas, cujas
 * alterações neles se perderiam ao recarregar.
 */
export function aplicarHistoricoDaRecepcao(db, proximo) {
  return {...db, history: Array.isArray(proximo?.history) ? proximo.history : db.history};
}

/** Coleções cujos registros podem ter vindo do servidor. */
const COLECOES_DO_NUCLEO = ['clients', 'vehicles', 'workOrders'];

/**
 * Remove do estado tudo o que foi gravado no Core, para que a serialização
 * local nunca contenha um registro de que o servidor é autoridade.
 *
 * POR QUE EXISTE: `persist()` em public/app.js é chamado por telas que nada
 * têm a ver com a recepção — histórico, serviços, avarias. Com a OS do Core já
 * no estado em memória, qualquer uma delas gravaria essa OS no navegador. O
 * segundo registro não apareceria por decisão de ninguém; apareceria de lado.
 *
 * Devolve uma CÓPIA: o estado em memória é o que a tela mostra, e esvaziá-lo
 * apagaria da tela o atendimento que acabou de ser registrado.
 */
export function semRegistrosDoCore(db) {
  const copia = {...db};
  for (const colecao of COLECOES_DO_NUCLEO) {
    if (Array.isArray(copia[colecao])) {
      copia[colecao] = copia[colecao].filter(registro => registro?.origem !== 'core');
    }
  }
  return copia;
}

/**
 * Rotulo do selo de origem, para a tela dizer ONDE o atendimento e gravado.
 *
 * Ate 16/11/2026 o selo era HTML estatico dizendo "DADOS LOCAIS", e continuou
 * dizendo isso depois de o Core assumir — com a OS no PostgreSQL e zero
 * registros no navegador. Indicador que afirma o contrario do que acontece e
 * pior que indicador nenhum: o primeiro e consultado, o segundo nao.
 *
 * Funcao pura de proposito: a manipulacao do DOM nao e testavel sem navegador,
 * a DECISAO e.
 */
export function rotuloDeOrigem(estado) {
  // Aceita o booleano antigo (A-16) ou o estado de `detectar()`.
  const {ativo, causa} = typeof estado === 'object' && estado !== null
    ? estado : {ativo: Boolean(estado), causa: null};

  if (ativo) {
    return {
      texto: 'DADOS NO SERVIDOR', titulo: 'Gravado no servidor, com isolamento por oficina.',
      acao: null, alerta: false,
    };
  }
  // 30/11/2026: estes dois casos eram o mesmo "DADOS LOCAIS" mudo, e duas
  // entradas de ensaio foram parar no navegador sem ninguém notar. São os
  // únicos que um clique resolve, então são os únicos com ação. O login força
  // a escolha de conta (prompt=select_account), por isso serve para trocar.
  if (causa === 'sem-sessao') {
    return {
      texto: 'DADOS LOCAIS · ENTRAR',
      titulo: 'Você não entrou no servidor: o que gravar agora fica só neste navegador. Clique para entrar.',
      acao: {href: ROTA_LOGIN, texto: 'Entrar'}, alerta: true,
    };
  }
  if (causa === 'sem-oficina') {
    return {
      texto: 'CONTA SEM OFICINA · TROCAR',
      titulo: 'Esta conta Google não tem oficina vinculada: o que gravar agora fica só neste navegador. '
        + 'Clique para entrar com outra conta.',
      acao: {href: ROTA_LOGIN, texto: 'Trocar de conta'}, alerta: true,
    };
  }
  // Servidor fora ou Core desligado: entrar não resolve, e oferecer o botão
  // seria prometer o que não acontece.
  return {
    texto: 'DADOS LOCAIS',
    titulo: 'Gravado neste navegador. Sem sincronizacao entre computadores.',
    acao: null, alerta: false,
  };
}
