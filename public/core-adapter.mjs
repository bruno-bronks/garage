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
      ativo = true;
      return {ativo: true, causa: null, tenantId, papel: primeira.role ?? null};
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

      const veiculo = await pedir('/v1/vehicles', {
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
        vehicle: {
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
        },
      };

      // Estado para a TELA redesenhar. Não é o registro — é a projeção do que
      // o servidor gravou. Cópia, nunca mutação do objeto recebido: mutar o
      // estado vivo deixaria a tela mostrando algo que a gravação pode não ter
      // concluído.
      resultado.db = source ? projetar(source, resultado) : null;
      return resultado;
    },
  };
}

/** Monta o próximo estado da tela a partir do que o Core devolveu. */
function projetar(source, {client, vehicle, order}) {
  const db = structuredClone(source);
  db.clients = Array.isArray(db.clients) ? db.clients : [];
  db.vehicles = Array.isArray(db.vehicles) ? db.vehicles : [];
  db.workOrders = Array.isArray(db.workOrders) ? db.workOrders : [];
  db.history = Array.isArray(db.history) ? db.history : [];

  // `origem: 'core'` NÃO é enfeite: é o que `semRegistrosDoCore` usa para
  // impedir que estes registros desçam para o localStorage (A-13).
  // Cliente reaproveitado ou editado SUBSTITUI o que a tela tinha; empurrar
  // de novo mostraria o mesmo cadastro duas vezes na lista.
  const existente = db.clients.findIndex(c => c?.id === client.id);
  if (existente >= 0) {
    db.clients[existente] = {...db.clients[existente], ...client, origem: 'core'};
  } else {
    db.clients.push({...client, origem: 'core', createdAt: new Date().toISOString()});
  }
  db.vehicles.push({...vehicle, origem: 'core', client: client.name});
  db.workOrders.push({
    ...order,
    origem: 'core',
    clientSnapshot: {name: client.name, phone: client.phone, email: client.email},
  });
  db.history.unshift({
    text: `Recepção concluída no servidor: ${order.number} · ${vehicle.plate}`,
    date: new Date().toLocaleString('pt-BR', {timeZone: 'America/Sao_Paulo'}),
  });
  return db;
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
