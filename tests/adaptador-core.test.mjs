// Fatia F-01 — adaptador que liga a tela de recepção ao Core. Testes ANTES (P2).
//
// ESTE É O ARQUIVO MAIS PERIGOSO DA FATIA. A-01 de `36` e `adr/ADR-008` dizem
// a mesma coisa de formas diferentes: **nunca os dois gravando**. Enquanto o
// Core e o `localStorage` forem ambos autoridade, existem dois registros do
// mesmo atendimento que divergem em silêncio, e nenhum dos dois é confiável
// para dizer o que aconteceu com o carro de alguém.
//
// Por isso o teste A-04 abaixo não verifica um retorno: verifica que a função
// de persistir local NÃO FOI CHAMADA. É a única forma de provar uma ausência.
//
// A decisão de qual dos dois manda é tomada UMA vez, na detecção, e vale para
// a sessão inteira. Decidir por gravação permitiria uma entrada ir para o Core
// e a seguinte para o navegador — exatamente a divergência silenciosa que isto
// existe para impedir.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {criarAdaptadorCore} from '../public/core-adapter.mjs';

const ENTRADA = {
  name: 'Marina Prado', phone: '21998877665', email: 'marina@exemplo.test',
  plate: 'XYZ9K88', brand: 'Fiat', model: 'Argo', color: 'Grafite',
  year: '2022', km: '41230', modelRefId: 'hatch-compacto',
  enteredLocal: '2026-11-10T09:00', complaint: 'Barulho ao frear a frio',
  receivedBy: 'Rogério', keys: '2', fuel: '1/2',
  belongings: 'Estepe', notes: 'Risco no para-lama',
};

/** fetch falso que grava o que recebeu, para o teste poder conferir. */
function fetchFalso(rotas) {
  const chamadas = [];
  const f = async (url, init = {}) => {
    const caminho = new URL(url, 'https://local.test').pathname;
    const metodo = (init.method ?? 'GET').toUpperCase();
    chamadas.push({
      caminho, metodo,
      corpo: init.body ? JSON.parse(init.body) : null,
      cabecalhos: Object.fromEntries(new Headers(init.headers ?? {})),
    });
    const resposta = rotas[`${metodo} ${caminho}`];
    if (!resposta) return new Response('{}', {status: 404});
    const r = typeof resposta === 'function' ? resposta(chamadas.length) : resposta;
    return new Response(JSON.stringify(r.corpo ?? {}), {status: r.status ?? 200});
  };
  f.chamadas = chamadas;
  return f;
}

const ROTAS_FELIZES = {
  'GET /v1/me/tenants': {status: 200, corpo: {items: [{tenantId: 'conta-dev', role: 'gestor'}]}},
  'POST /v1/clients': {status: 201, corpo: {id: 'cli-core-1', name: 'Marina Prado'}},
  'POST /v1/vehicles': {status: 201, corpo: {id: 'vei-core-1', plate: 'XYZ9K88'}},
  'POST /v1/work-orders': {
    status: 201,
    corpo: {
      id: 'os-core-1', number: 'OFI202600007', type: 'OFI', visitId: 'vis-core-1',
      status: 'open', revision: 1, etag: '"1"',
    },
  },
};

test('A-01 sem Core disponível o adaptador não assume autoridade', async () => {
  const f = fetchFalso({'GET /v1/me/tenants': {status: 401, corpo: {code: 'SIGN_IN_REQUIRED'}}});
  const a = criarAdaptadorCore({fetch: f});
  const estado = await a.detectar();
  assert.equal(estado.ativo, false);
  assert.match(estado.motivo, /autentic|sess|login/i);
  // E, não estando ativo, recusa-se a gravar: nada de meio-caminho.
  await assert.rejects(() => a.gravarEntrada({input: ENTRADA}), /não está ativo/i);
});

test('A-02 sem tenant o Core não é autoridade, mesmo autenticado', async () => {
  // Autenticar diz quem a pessoa é; não diz em que oficina ela pode gravar.
  const f = fetchFalso({'GET /v1/me/tenants': {status: 200, corpo: {items: []}}});
  const estado = await criarAdaptadorCore({fetch: f}).detectar();
  assert.equal(estado.ativo, false);
  assert.match(estado.motivo, /oficina|tenant|conta/i);
});

test('A-03 com Core ativo a entrada vai para o servidor, na ordem certa', async () => {
  const f = fetchFalso(ROTAS_FELIZES);
  const a = criarAdaptadorCore({fetch: f});
  await a.detectar();
  const r = await a.gravarEntrada({input: ENTRADA});

  const caminhos = f.chamadas.map(c => `${c.metodo} ${c.caminho}`);
  assert.deepEqual(caminhos, [
    'GET /v1/me/tenants',
    'POST /v1/clients',
    'POST /v1/vehicles',
    'POST /v1/work-orders',
  ], 'ordem errada: veículo precisa do cliente, e a OS precisa dos dois');

  assert.equal(r.order.id, 'os-core-1');
  assert.equal(r.order.number, 'OFI202600007');
  assert.equal(r.vehicle.id, 'vei-core-1');
  assert.equal(r.client.id, 'cli-core-1');
  // A origem do registro fica marcada: quem ler o objeto depois precisa saber
  // que ele veio do servidor e não do navegador.
  assert.equal(r.origem, 'core');
});

test('A-04 com Core ativo o localStorage NÃO é gravado', async () => {
  // A-01 de 36 e ADR-008: nunca os dois gravando. Prova de ausência — por isso
  // o teste espiona a função de persistir em vez de olhar um retorno.
  const f = fetchFalso(ROTAS_FELIZES);
  let persistiuLocal = 0;
  const a = criarAdaptadorCore({
    fetch: f,
    persistirLocal: () => { persistiuLocal++; },
  });
  await a.detectar();
  await a.gravarEntrada({input: ENTRADA});
  assert.equal(persistiuLocal, 0, 'gravou no navegador com o Core ativo: dois registros divergindo');
});

test('A-05 todo campo do formulário chega ao Core, nenhum se perde', async () => {
  // Regressão que a migração não pode causar. Se um campo sumir aqui, a
  // oficina perde informação que já tinha, e só descobre quando precisar dela.
  const f = fetchFalso(ROTAS_FELIZES);
  const a = criarAdaptadorCore({fetch: f});
  await a.detectar();
  await a.gravarEntrada({input: ENTRADA});

  const cliente = f.chamadas.find(c => c.caminho === '/v1/clients').corpo;
  assert.equal(cliente.name, 'Marina Prado');
  assert.equal(cliente.phone, '21998877665');
  assert.equal(cliente.email, 'marina@exemplo.test');

  const veiculo = f.chamadas.find(c => c.caminho === '/v1/vehicles').corpo;
  assert.equal(veiculo.clientId, 'cli-core-1');
  assert.equal(veiculo.plate, 'XYZ9K88');
  assert.equal(veiculo.brand, 'Fiat');
  assert.equal(veiculo.color, 'Grafite');
  // Número, não string: o contrato declara integer, e '2022' falharia nele.
  assert.equal(veiculo.year, 2022);
  assert.equal(veiculo.km, 41230);
  assert.equal(veiculo.modelRefId, 'hatch-compacto');

  const os = f.chamadas.find(c => c.caminho === '/v1/work-orders').corpo;
  assert.equal(os.clientId, 'cli-core-1');
  assert.equal(os.vehicleId, 'vei-core-1');
  assert.equal(os.plate, 'XYZ9K88');
  assert.equal(os.type, 'OFI');
  assert.equal(os.complaint, 'Barulho ao frear a frio');
  assert.equal(os.keysReceived, 2);
  assert.equal(os.belongings, 'Estepe');
  assert.equal(os.receivedBy, 'Rogério');
  assert.equal(os.fuel, '1/2');
  assert.equal(os.notes, 'Risco no para-lama');
  // AUD-04: o instante declarado pelo operador vai como declarado. Quem
  // carimba o instante autenticado é o servidor, e é dele que sai o ano do
  // número — por isso o cliente não manda `serverReceivedAt`.
  assert.match(os.reportedReceivedAt, /^2026-11-10T\d{2}:00:00/);
  assert.equal(os.serverReceivedAt, undefined);
});

test('A-06 toda gravação leva tenant e chave de idempotência', async () => {
  const f = fetchFalso(ROTAS_FELIZES);
  const a = criarAdaptadorCore({fetch: f});
  await a.detectar();
  await a.gravarEntrada({input: ENTRADA});

  for (const c of f.chamadas.filter(c => c.metodo === 'POST')) {
    const h = Object.fromEntries(
      Object.entries(c.cabecalhos).map(([k, v]) => [k.toLowerCase(), v]),
    );
    assert.equal(h['x-tenant-id'], 'conta-dev', `${c.caminho} sem tenant`);
    assert.ok(h['idempotency-key'] && h['idempotency-key'].length >= 16,
      `${c.caminho} sem Idempotency-Key utilizável`);
  }

  // Chaves distintas por rota: repetir a mesma em POSTs diferentes faria a
  // segunda bater no registro da primeira e voltar a resposta errada.
  const chaves = f.chamadas.filter(c => c.metodo === 'POST')
    .map(c => Object.entries(c.cabecalhos).find(([k]) => k.toLowerCase() === 'idempotency-key')[1]);
  assert.equal(new Set(chaves).size, chaves.length, 'chave de idempotência repetida entre rotas');
});

test('A-07 falha no meio não é mascarada nem completada pela metade', async () => {
  // Cliente e veículo gravam, a OS falha. O adaptador NÃO pode devolver um
  // resultado parecido com sucesso: a recepcionista precisa saber que a OS não
  // existe. Cliente e veículo ficam gravados — é o que o Core suporta hoje,
  // sem transação entre requisições — e isso é dito, não escondido.
  const f = fetchFalso({
    ...ROTAS_FELIZES,
    'POST /v1/work-orders': {
      status: 409,
      corpo: {code: 'PLATE_HAS_ACTIVE_VISIT', error: 'Esta placa já tem uma visita ativa nesta conta.'},
    },
  });
  const a = criarAdaptadorCore({fetch: f});
  await a.detectar();

  await assert.rejects(
    () => a.gravarEntrada({input: ENTRADA}),
    erro => {
      assert.match(erro.message, /visita ativa/i, 'perdeu a mensagem de domínio do servidor');
      assert.equal(erro.codigo, 'PLATE_HAS_ACTIVE_VISIT');
      assert.deepEqual(erro.gravadoAntesDaFalha, {clientId: 'cli-core-1', vehicleId: 'vei-core-1'});
      return true;
    },
  );
});

test('A-08 erro de rede não vira queda silenciosa para o navegador', async () => {
  // A tentação é "se o servidor caiu, grava local". Isso é exatamente a
  // divergência que ADR-008 proíbe: os dois registros passam a existir e
  // ninguém sabe qual vale. Com o Core ativo, falha é falha.
  const f = async () => { throw new TypeError('Failed to fetch'); };
  let persistiuLocal = 0;
  const a = criarAdaptadorCore({
    fetch: Object.assign(f, {chamadas: []}),
    persistirLocal: () => { persistiuLocal++; },
  });
  a.forcarAtivo({tenantId: 'conta-dev'});

  await assert.rejects(() => a.gravarEntrada({input: ENTRADA}), /servidor|rede|conex/i);
  assert.equal(persistiuLocal, 0, 'caiu para o navegador quando o servidor falhou');
});

test('A-09 a autoridade é decidida uma vez e não muda no meio da sessão', async () => {
  // Decidir por gravação deixaria uma entrada ir para o Core e a seguinte para
  // o navegador. Dois registros do mesmo pátio, divergindo em silêncio.
  let respostaDoTenants = {status: 200, corpo: {items: [{tenantId: 'conta-dev', role: 'gestor'}]}};
  const f = fetchFalso({
    get 'GET /v1/me/tenants'() { return respostaDoTenants; },
    ...ROTAS_FELIZES,
  });
  const a = criarAdaptadorCore({fetch: f});
  assert.equal((await a.detectar()).ativo, true);

  // O servidor passa a recusar. A autoridade continua sendo dele: a gravação
  // falha, e NÃO passa a ser do navegador.
  respostaDoTenants = {status: 401, corpo: {}};
  assert.equal(a.ativo, true, 'mudou de autoridade no meio da sessão');
});

test('A-10 sem Core o caminho antigo segue intacto', async () => {
  // A fatia não pode quebrar quem não ligou o Core. Com `ativo` falso, o
  // adaptador não toca em nada: quem grava é o caminho de sempre.
  const f = fetchFalso({'GET /v1/me/tenants': {status: 404, corpo: {}}});
  const a = criarAdaptadorCore({fetch: f});
  const estado = await a.detectar();
  assert.equal(estado.ativo, false);
  assert.equal(a.ativo, false);
  assert.equal(f.chamadas.length, 1, 'tentou falar com o Core mesmo desligado');
});

test('A-11 o resultado traz o estado para a tela, sem mutar o atual', async () => {
  // A tela precisa de um `db` para redesenhar. O adaptador monta esse estado
  // em MEMÓRIA — ele não é o registro, é a projeção do que o servidor gravou.
  const f = fetchFalso(ROTAS_FELIZES);
  const a = criarAdaptadorCore({fetch: f});
  await a.detectar();

  const atual = {clients: [], vehicles: [], workOrders: [], history: []};
  const copia = structuredClone(atual);
  const r = await a.gravarEntrada({source: atual, input: ENTRADA});

  assert.deepEqual(atual, copia, 'mutou o estado recebido em vez de devolver um novo');
  assert.equal(r.db.workOrders.length, 1);
  assert.equal(r.db.workOrders[0].number, 'OFI202600007');
  assert.equal(r.db.vehicles[0].id, 'vei-core-1');
  assert.equal(r.db.clients[0].id, 'cli-core-1');
  assert.match(r.db.history[0].text, /OFI202600007/);
});

test('A-12 editar entrada existente é recusado com o Core ativo, não feito pela metade', async () => {
  // O Core não tem rota de edição de OS nesta fatia. `updateClient` existe
  // desde 27/11/2026 (ADR-016), mas edita o CADASTRO do cliente, não a
  // entrada: reclamação, chaves e combustível da OS seguem sem rota de
  // edição. Ver A-17 a A-21. Aceitar a edição da entrada gravaria a
  // alteração só no navegador — os dois registros divergindo, que é
  // exatamente o que ADR-008 proíbe. Recusar e dizer por quê é o honesto.
  const f = fetchFalso(ROTAS_FELIZES);
  const a = criarAdaptadorCore({fetch: f});
  await a.detectar();

  const antes = f.chamadas.length;
  await assert.rejects(
    () => a.gravarEntrada({input: ENTRADA, options: {editingId: 'OS-1'}}),
    /edi[çc][ãa]o/i,
  );
  assert.equal(f.chamadas.length, antes, 'tentou gravar mesmo recusando a edição');
});

test('A-13 registro vindo do Core nunca é serializado para o localStorage', async () => {
  // O buraco que quase passou: `persist()` em public/app.js é chamado por
  // OUTRAS telas (log de histórico, serviços, avarias). Com a OS do Core já
  // no `db` em memória, qualquer uma dessas chamadas gravaria a OS no
  // navegador — o segundo registro entrando pela porta dos fundos, sem
  // ninguém ter decidido isso.
  //
  // A regra fica numa função só, aplicada ANTES de serializar: o que tem
  // origem no servidor não desce para o navegador.
  const {semRegistrosDoCore} = await import('../public/core-adapter.mjs');

  const db = {
    clients: [{id: 'local-1'}, {id: 'cli-core-1', origem: 'core'}],
    vehicles: [{id: 'V-001'}, {id: 'vei-core-1', origem: 'core'}],
    workOrders: [{id: 'OS-local'}, {id: 'os-core-1', origem: 'core'}],
    damages: [{id: 'D-1'}],
    settings: {lighting: 'studio'},
  };
  const copia = structuredClone(db);
  const limpo = semRegistrosDoCore(db);

  assert.deepEqual(db, copia, 'mutou o estado em memória; a tela perderia o que mostra');
  assert.deepEqual(limpo.clients.map(c => c.id), ['local-1']);
  assert.deepEqual(limpo.vehicles.map(v => v.id), ['V-001']);
  assert.deepEqual(limpo.workOrders.map(o => o.id), ['OS-local']);
  // O que não é do Core continua intacto: avarias e ajustes são locais.
  assert.deepEqual(limpo.damages, db.damages);
  assert.deepEqual(limpo.settings, db.settings);

  const texto = JSON.stringify(limpo);
  for (const id of ['cli-core-1', 'vei-core-1', 'os-core-1']) {
    assert.ok(!texto.includes(id), `id do Core (${id}) foi para o navegador`);
  }
});

test('A-14 o que o adaptador devolve já vem marcado como do Core', async () => {
  // Sem a marca, A-13 não tem o que filtrar.
  const f = fetchFalso(ROTAS_FELIZES);
  const a = criarAdaptadorCore({fetch: f});
  await a.detectar();
  const r = await a.gravarEntrada({
    source: {clients: [], vehicles: [], workOrders: [], history: []},
    input: ENTRADA,
  });
  for (const colecao of ['clients', 'vehicles', 'workOrders']) {
    assert.equal(r.db[colecao][0].origem, 'core', `${colecao} sem marca de origem`);
  }
});

test('A-15 o recibo diz ONDE o registro está, e não o contrário', async () => {
  // Encontrado em producao em 16/11/2026: a OS foi gravada no PostgreSQL e o
  // recibo continuou dizendo "Cadastro local". Texto do template legado, de
  // quando tudo vivia no navegador.
  //
  // Nao e cosmetico. O rodape existe para informar onde o dado esta; dizendo
  // "local" sobre um registro que esta no servidor, ele desinforma — e e
  // exatamente a confusao que A-01/ADR-008 tenta evitar ao proibir os dois
  // gravando.
  const {receiptHTML} = await import('../public/reception-page.js');
  const base = {
    id: 'OS-1', number: 'OFI202600001', enteredAt: '2026-11-16T11:33:00.000Z',
    receivedBy: 'bruno', keys: 1, fuel: 'Não informado', complaint: 'teste',
    vehicleId: 'V-1', clientId: 'C-1',
  };
  const db = {
    vehicles: [{id: 'V-1', plate: 'AVC3E33', brand: 'fiat', model: 'argo', year: 2024, km: 10000, color: 'branco'}],
    clients: [{id: 'C-1', name: 'teste', phone: '11987654433'}],
  };

  const doCore = receiptHTML(db, {...base, origem: 'core'});
  assert.match(doCore, /Registro no servidor/);
  assert.match(doCore, /emitido pelo servidor/);
  assert.ok(!/Cadastro local/.test(doCore), 'recibo do Core ainda diz "Cadastro local"');

  const local = receiptHTML(db, {...base});
  assert.match(local, /Cadastro local neste navegador/);
  assert.ok(!/Registro no servidor/.test(local), 'recibo local alega estar no servidor');
});

test('A-16 o selo de origem diz onde o atendimento é gravado', async () => {
  // O selo era HTML estático dizendo "DADOS LOCAIS", e continuou dizendo isso
  // em produção depois de o Core assumir — com a OS no PostgreSQL e zero
  // registros no navegador. Indicador que afirma o contrário do que acontece
  // é pior que indicador nenhum: o primeiro é consultado, o segundo não.
  const {rotuloDeOrigem} = await import('../public/core-adapter.mjs');

  const servidor = rotuloDeOrigem(true);
  assert.match(servidor.texto, /SERVIDOR/);
  assert.ok(!/LOCAIS/.test(servidor.texto), 'com o Core ativo o selo ainda diz LOCAIS');

  const local = rotuloDeOrigem(false);
  assert.match(local.texto, /LOCAIS/);
  assert.ok(!/SERVIDOR/.test(local.texto), 'sem o Core o selo alega servidor');

  // O título explica a consequência, não repete o rótulo.
  assert.match(local.titulo, /navegador/i);
  assert.match(servidor.titulo, /isolamento|oficina/i);
});

// --- updateClient no adaptador -------------------------------------------
//
// O DEFEITO que motivou isto, achado no relatório pré-fatia de 27/11/2026:
// com o Core ativo, escolher um cliente já cadastrado na lista era ignorado e
// `gravarEntrada` fazia POST /v1/clients mesmo assim. Cada entrada nova de um
// cliente conhecido criava outro cadastro igual.

const CLIENTE_DO_CORE = {
  id: 'cli-core-9', name: 'Marina Prado', phone: '21998877665',
  email: 'marina@exemplo.test', etag: '"3"', origem: 'core',
};
const estadoCom = cliente => ({clients: [cliente], vehicles: [], workOrders: [], history: []});

test('A-17 cliente do Core escolhido e sem alteração: nem POST nem PATCH de cliente', async () => {
  const f = fetchFalso(ROTAS_FELIZES);
  const a = criarAdaptadorCore({fetch: f});
  await a.detectar();
  const r = await a.gravarEntrada({
    source: estadoCom(CLIENTE_DO_CORE), input: {...ENTRADA, clientId: 'cli-core-9'},
  });

  const caminhos = f.chamadas.map(c => `${c.metodo} ${c.caminho}`);
  assert.deepEqual(caminhos, ['GET /v1/me/tenants', 'POST /v1/vehicles', 'POST /v1/work-orders'],
    'duplicou o cadastro do cliente escolhido');
  const veiculo = f.chamadas.find(c => c.caminho === '/v1/vehicles');
  assert.equal(veiculo.corpo.clientId, 'cli-core-9');
  assert.equal(r.client.id, 'cli-core-9');
  assert.equal(r.db.clients.length, 1, 'a projeção duplicou o cliente na tela');
});

test('A-18 cliente do Core escolhido e alterado: PATCH com If-Match da revisão conhecida', async () => {
  const f = fetchFalso({
    ...ROTAS_FELIZES,
    'PATCH /v1/clients/cli-core-9': {status: 200, corpo: {
      id: 'cli-core-9', name: 'Marina Prado', phone: '21900001111',
      email: 'marina@exemplo.test', etag: '"4"',
    }},
  });
  const a = criarAdaptadorCore({fetch: f});
  await a.detectar();
  const r = await a.gravarEntrada({
    source: estadoCom(CLIENTE_DO_CORE),
    input: {...ENTRADA, clientId: 'cli-core-9', phone: '21900001111'},
  });

  const patch = f.chamadas.find(c => c.metodo === 'PATCH');
  assert.ok(patch, 'a alteração do cadastro não foi enviada');
  assert.equal(patch.cabecalhos['if-match'], '"3"');
  assert.ok(patch.cabecalhos['idempotency-key']?.length >= 16);
  assert.equal(patch.cabecalhos['x-tenant-id'], 'conta-dev');
  assert.equal(patch.corpo.phone, '21900001111');
  assert.ok(!f.chamadas.some(c => c.metodo === 'POST' && c.caminho === '/v1/clients'));

  // A tela passa a conhecer a revisão nova, senão a próxima edição seria 412.
  assert.equal(r.db.clients.length, 1);
  assert.equal(r.db.clients[0].etag, '"4"');
  assert.equal(r.db.clients[0].phone, '21900001111');
});

test('A-19 PATCH recusado (412) para tudo: nem veículo nem OS são gravados', async () => {
  const f = fetchFalso({
    ...ROTAS_FELIZES,
    'PATCH /v1/clients/cli-core-9': {status: 412, corpo: {
      code: 'PRECONDITION_FAILED', error: 'revisão obsoleta',
    }},
  });
  const a = criarAdaptadorCore({fetch: f});
  await a.detectar();
  await assert.rejects(() => a.gravarEntrada({
    source: estadoCom(CLIENTE_DO_CORE),
    input: {...ENTRADA, clientId: 'cli-core-9', name: 'Outro Nome'},
  }), e => e.status === 412);
  assert.ok(!f.chamadas.some(c => c.caminho === '/v1/vehicles' || c.caminho === '/v1/work-orders'),
    'seguiu gravando depois de a edição do cliente ser recusada');
});

test('A-20 cliente LOCAL escolhido com Core ativo: cria no servidor, não edita id que ele não tem', async () => {
  // Cliente do navegador não existe no servidor; PATCH nele seria 404 na
  // melhor das hipóteses. A migração do acervo local é SPEC-010, não isto.
  const f = fetchFalso(ROTAS_FELIZES);
  const a = criarAdaptadorCore({fetch: f});
  await a.detectar();
  await a.gravarEntrada({
    source: estadoCom({id: 'CLI-local-1', name: 'Marina Prado', phone: '21998877665'}),
    input: {...ENTRADA, clientId: 'CLI-local-1'},
  });
  assert.ok(f.chamadas.some(c => c.metodo === 'POST' && c.caminho === '/v1/clients'));
  assert.ok(!f.chamadas.some(c => c.metodo === 'PATCH'));
});

test('A-21 cliente do Core sem revisão conhecida: recusa, em vez de duplicar ou sobrescrever', async () => {
  const f = fetchFalso(ROTAS_FELIZES);
  const a = criarAdaptadorCore({fetch: f});
  await a.detectar();
  const antes = f.chamadas.length;
  await assert.rejects(() => a.gravarEntrada({
    source: estadoCom({...CLIENTE_DO_CORE, etag: undefined}),
    input: {...ENTRADA, clientId: 'cli-core-9', name: 'Outro Nome'},
  }), /revis/i);
  assert.equal(f.chamadas.length, antes, 'gravou algo sem saber a revisão do cadastro');
});

// --- O modo local não pode ser silencioso quando o servidor está ali --------
//
// 30/11/2026: com a sessão expirada, e depois com a conta Google errada, a tela
// caiu para "DADOS LOCAIS" sem dizer por quê. Duas entradas de ensaio foram
// gravadas no navegador, e só a auditoria vazia no servidor mostrou isso.
// "Não entrou", "entrou com conta sem oficina" e "servidor fora" eram o mesmo
// selo — e só os dois primeiros se resolvem com um clique.

const ROTA_LOGIN = '/v1/auth/login/google';

test('A-22 detectar() devolve a CAUSA, não só o texto do motivo', async () => {
  const casos = [
    [{'GET /v1/me/tenants': {status: 401, corpo: {}}}, 'sem-sessao'],
    [{'GET /v1/me/tenants': {status: 200, corpo: {items: []}}}, 'sem-oficina'],
    [{'GET /v1/me/tenants': {status: 404, corpo: {code: 'CORE_DISABLED'}}}, 'indisponivel'],
  ];
  for (const [rotas, causa] of casos) {
    const estado = await criarAdaptadorCore({fetch: fetchFalso(rotas)}).detectar();
    assert.equal(estado.ativo, false);
    assert.equal(estado.causa, causa);
  }
  const rede = await criarAdaptadorCore({fetch: async () => { throw new Error('offline'); }}).detectar();
  assert.equal(rede.causa, 'inalcancavel');
  const ok = await criarAdaptadorCore({fetch: fetchFalso(ROTAS_FELIZES)}).detectar();
  assert.equal(ok.ativo, true);
  assert.equal(ok.causa, null);
});

test('A-23 sem sessão: o selo avisa que grava no navegador e oferece ENTRAR', async () => {
  const {rotuloDeOrigem} = await import('../public/core-adapter.mjs');
  const r = rotuloDeOrigem({ativo: false, causa: 'sem-sessao'});
  assert.match(r.texto, /LOCAIS/);
  assert.match(r.texto, /ENTRAR/);
  assert.equal(r.alerta, true);
  assert.equal(r.acao?.href, ROTA_LOGIN);
  assert.match(r.titulo, /navegador/i);
});

test('A-24 conta sem oficina: o selo diz isso e oferece TROCAR de conta', async () => {
  const {rotuloDeOrigem} = await import('../public/core-adapter.mjs');
  const r = rotuloDeOrigem({ativo: false, causa: 'sem-oficina'});
  assert.match(r.texto, /SEM OFICINA/);
  assert.match(r.texto, /TROCAR/);
  assert.equal(r.alerta, true);
  // O login força a escolha de conta (prompt=select_account), então a mesma
  // rota serve para trocar.
  assert.equal(r.acao?.href, ROTA_LOGIN);
  assert.match(r.titulo, /navegador/i);
});

test('A-25 servidor fora ou Core desligado: selo local, sem prometer que entrar resolve', async () => {
  const {rotuloDeOrigem} = await import('../public/core-adapter.mjs');
  for (const causa of ['indisponivel', 'inalcancavel']) {
    const r = rotuloDeOrigem({ativo: false, causa});
    assert.match(r.texto, /LOCAIS/);
    assert.equal(r.acao, null, `${causa}: botão de login que não resolve nada`);
  }
  // Compatibilidade: o booleano antigo (A-16) continua valendo.
  assert.equal(rotuloDeOrigem(true).acao, null);
  assert.equal(rotuloDeOrigem(true).alerta, false);
  assert.equal(rotuloDeOrigem({ativo: true, causa: null}).texto, rotuloDeOrigem(true).texto);
});

// --- ADR-017: a recepção lê o servidor, numa projeção só dela ----------------
//
// Q1 = A: o que vem do servidor NÃO entra em db.vehicles/db.workOrders. Nove
// telas legadas escrevem nessas coleções, e o que escrevessem num registro do
// servidor sumiria ao recarregar, sem ir a lugar nenhum.

function servidorCom({clientes = [], veiculos = [], ordens = [], paginar = false} = {}) {
  // Com `paginar`, cada listagem entrega um item por página, para provar que o
  // adaptador segue o nextCursor até o fim.
  const pagina = (itens, url) => {
    if (!paginar) return {status: 200, corpo: {items: itens, nextCursor: null}};
    const i = Number(new URL(url, 'https://x.test').searchParams.get('cursor') ?? 0);
    return {status: 200, corpo: {items: itens.slice(i, i + 1), nextCursor: i + 1 < itens.length ? String(i + 1) : null}};
  };
  const chamadas = [];
  const f = async (url, init = {}) => {
    const caminho = new URL(url, 'https://local.test').pathname;
    const metodo = (init.method ?? 'GET').toUpperCase();
    chamadas.push({caminho, metodo, url: String(url), corpo: init.body ? JSON.parse(init.body) : null});
    let r;
    if (caminho === '/v1/me/tenants') r = ROTAS_FELIZES['GET /v1/me/tenants'];
    else if (metodo === 'GET' && caminho === '/v1/clients') r = pagina(clientes, url);
    else if (metodo === 'GET' && caminho === '/v1/vehicles') r = pagina(veiculos, url);
    else if (metodo === 'GET' && caminho === '/v1/work-orders-list') r = pagina(ordens, url);
    else r = ROTAS_FELIZES[`${metodo} ${caminho}`] ?? {status: 404, corpo: {}};
    return new Response(JSON.stringify(r.corpo ?? {}), {status: r.status ?? 200});
  };
  f.chamadas = chamadas;
  return f;
}

const CLI_S = {id: 'cli-s1', name: 'Marina Prado', phone: '21998877665', email: null, etag: '"2"'};
const VEI_S = {
  id: 'vei-s1', clientId: 'cli-s1', plate: 'XYZ9K88', brand: 'Fiat', model: 'Argo',
  color: 'Grafite', year: 2022, km: 41230, modelRefId: null,
};
const OS_S = {
  id: 'os-s1', revision: 1, number: 'OFI202600009', type: 'OFI', visitId: 'vis-s1',
  clientId: 'cli-s1', vehicleId: 'vei-s1', status: 'open', complaint: 'Freio',
  keysReceived: 2, reportedReceivedAt: '2026-11-30T10:00:00.000Z',
  serverReceivedAt: '2026-11-30T10:00:01.000Z', etag: '"1"', odometerKm: 43000,
  clientSnapshot: {name: 'Marina Prado', phone: '21998877665'},
};

test('A-26 carregar() segue o cursor até o fim e monta a projeção no formato da tela', async () => {
  const f = servidorCom({clientes: [CLI_S, {...CLI_S, id: 'cli-s2'}], veiculos: [VEI_S], ordens: [OS_S], paginar: true});
  const a = criarAdaptadorCore({fetch: f});
  await a.detectar();
  const r = await a.carregar();
  assert.deepEqual(r, {clientes: 2, veiculos: 1, ordens: 1});
  assert.ok(f.chamadas.some(c => c.url.includes('/v1/clients?cursor=1')), 'não seguiu o nextCursor');
  assert.equal(a.estadoDaCarga, 'ok');

  const local = {clients: [{id: 'CLI-local'}], vehicles: [{id: 'V-local'}], workOrders: [], history: [{text: 'h'}]};
  const copia = structuredClone(local);
  const v = a.vistaDaRecepcao(local);
  assert.deepEqual(local, copia, 'a vista mutou o estado da aplicação');
  assert.deepEqual(v.clients.map(c => c.id), ['cli-s1', 'cli-s2'], 'cliente local apareceu na recepção do servidor');
  assert.deepEqual(v.history, local.history);

  const os = v.workOrders[0];
  assert.equal(os.origem, 'core');
  assert.equal(os.number, 'OFI202600009');
  assert.equal(os.enteredAt, '2026-11-30T10:00:00.000Z');
  assert.equal(os.keys, 2);
  assert.equal(os.km, 43000);
  assert.deepEqual(os.clientSnapshot, {name: 'Marina Prado', phone: '21998877665'});
  const vei = v.vehicles[0];
  assert.equal(vei.client, 'Marina Prado');
  assert.equal(vei.status, 'Em inspeção');
  assert.equal(vei.origem, 'core');
});

test('A-27 carga que falha deixa erro visível e RECUSA gravar, sem chamar o servidor', async () => {
  const f = fetchFalso({
    'GET /v1/me/tenants': ROTAS_FELIZES['GET /v1/me/tenants'],
    'GET /v1/clients': {status: 503, corpo: {code: 'UNAVAILABLE'}},
  });
  const a = criarAdaptadorCore({fetch: f});
  await a.detectar();
  await assert.rejects(() => a.carregar(), e => e.codigo === 'LOAD_FAILED');
  assert.equal(a.estadoDaCarga, 'falhou');

  const antes = f.chamadas.length;
  await assert.rejects(() => a.gravarEntrada({input: ENTRADA}), e => e.codigo === 'LOAD_FAILED');
  assert.equal(f.chamadas.length, antes, 'gravou sem a lista do servidor: duplicaria cadastros');
});

test('A-28 veículo do servidor escolhido: nada de POST /v1/vehicles, e a km vai para a OS', async () => {
  const f = servidorCom({clientes: [CLI_S], veiculos: [VEI_S]});
  const a = criarAdaptadorCore({fetch: f});
  await a.detectar();
  await a.carregar();
  const vista = a.vistaDaRecepcao({history: []});
  await a.gravarEntrada({
    source: vista,
    input: {...ENTRADA, clientId: 'cli-s1', phone: '21998877665', email: '', vehicleId: 'vei-s1', km: '45100'},
  });
  assert.ok(!f.chamadas.some(c => c.metodo === 'POST' && c.caminho === '/v1/vehicles'),
    'criou outro veículo para o carro escolhido');
  const os = f.chamadas.find(c => c.metodo === 'POST' && c.caminho === '/v1/work-orders');
  assert.equal(os.corpo.vehicleId, 'vei-s1');
  assert.equal(os.corpo.odometerKm, 45100);
});

test('A-29 placa igual digitada SEM escolher o veículo: cria outro, não mescla sozinho', async () => {
  // FR-002 e SPEC-001: placa não é identificador universal, e nada se funde
  // por aproximação. Quem decide é o atendente, pelo seletor.
  const f = servidorCom({clientes: [CLI_S], veiculos: [VEI_S]});
  const a = criarAdaptadorCore({fetch: f});
  await a.detectar();
  await a.carregar();
  await a.gravarEntrada({source: a.vistaDaRecepcao({history: []}), input: {...ENTRADA, plate: 'XYZ9K88'}});
  assert.ok(f.chamadas.some(c => c.metodo === 'POST' && c.caminho === '/v1/vehicles'));
});

test('A-30 a entrada gravada entra na projeção; o estado da aplicação só ganha histórico', async () => {
  const {aplicarHistoricoDaRecepcao} = await import('../public/core-adapter.mjs');
  const f = servidorCom({});
  const a = criarAdaptadorCore({fetch: f});
  await a.detectar();
  await a.carregar();
  const appDb = {clients: [{id: 'CLI-local'}], vehicles: [{id: 'V-local'}], workOrders: [], history: []};
  const r = await a.gravarEntrada({source: a.vistaDaRecepcao(appDb), input: ENTRADA});

  const depois = a.vistaDaRecepcao(appDb);
  assert.equal(depois.workOrders.length, 1, 'a OS gravada não ficou na projeção');
  assert.equal(depois.workOrders[0].id, 'os-core-1');

  const proximo = aplicarHistoricoDaRecepcao(appDb, r.db);
  assert.deepEqual(proximo.vehicles, [{id: 'V-local'}], 'registro do servidor entrou em db.vehicles');
  assert.deepEqual(proximo.workOrders, [], 'registro do servidor entrou em db.workOrders');
  assert.deepEqual(proximo.clients, [{id: 'CLI-local'}]);
  assert.match(proximo.history[0].text, /OFI202600007/);
});

// --- ADR-018: comandos da OS do servidor pela tela ----------------------------

function servidorDeComandos({os = OS_S, respostaComando = null, depois = null} = {}) {
  const estado = {os: {...os, repairConfirmedAt: null}};
  const f = async (url, init = {}) => {
    const caminho = new URL(url, 'https://local.test').pathname;
    const metodo = (init.method ?? 'GET').toUpperCase();
    f.chamadas.push({caminho, metodo, corpo: init.body ? JSON.parse(init.body) : null,
      cabecalhos: Object.fromEntries(new Headers(init.headers ?? {}))});
    const json = (corpo, status = 200) => new Response(JSON.stringify(corpo), {status});
    if (caminho === '/v1/me/tenants') return json({items: [{tenantId: 'conta-dev', role: 'gestor'}]});
    if (caminho === '/v1/clients') return json({items: [CLI_S], nextCursor: null});
    if (caminho === '/v1/vehicles') return json({items: [VEI_S], nextCursor: null});
    if (caminho === '/v1/work-orders-list') return json({items: [estado.os], nextCursor: null});
    if (metodo === 'POST' && caminho.endsWith('/commands')) {
      if (respostaComando) return json(respostaComando.corpo, respostaComando.status);
      const rev = estado.os.revision + 1;
      estado.os = {...estado.os, ...(depois ?? {}), revision: rev, etag: `"${rev}"`};
      return json({commandId: 'c', outcome: 'applied', workOrderId: os.id, revision: rev, eventIds: [], etag: `"${rev}"`});
    }
    if (metodo === 'GET' && caminho === `/v1/work-orders/${os.id}`) return json(estado.os);
    if (metodo === 'POST' && caminho.endsWith('/close')) {
      estado.os = {...estado.os, visitClosedAt: '2026-12-08T12:00:00.000Z'};
      return json({visitId: os.visitId, closed: true, openOrders: 0});
    }
    return json({}, 404);
  };
  f.chamadas = [];
  return f;
}

async function prontoComComandos(opcoes) {
  const f = servidorDeComandos(opcoes);
  const a = criarAdaptadorCore({fetch: f});
  await a.detectar();
  await a.carregar();
  return {a, f};
}

test('A-31 comando sai no formato do contrato, com a etag da projeção, e a projeção é relida', async () => {
  const {a, f} = await prontoComComandos({depois: {repairConfirmedAt: '2026-11-30T12:00:00.000Z'}});
  assert.equal(a.papel, 'gestor');
  await a.executarComando({ordemId: 'os-s1', acao: 'confirmar'});

  const c = f.chamadas.find(x => x.metodo === 'POST' && x.caminho.endsWith('/commands'));
  assert.equal(c.corpo.type, 'ConfirmRepair');
  assert.ok(c.corpo.commandId, 'sem commandId');
  assert.equal(c.corpo.command, undefined, 'ainda manda o formato antigo');
  assert.equal(c.cabecalhos['if-match'], '"1"');
  assert.ok(c.cabecalhos['idempotency-key']?.length >= 16);
  const os = a.vistaDaRecepcao({history: []}).workOrders[0];
  assert.equal(os.repairConfirmedAt, '2026-11-30T12:00:00.000Z', 'a projeção não refletiu o servidor');
  assert.equal(os.etag, '"2"');
});

test('A-32 entregar exige a declaração ANTES de chamar; com ela, manda checklist e tenta encerrar a visita', async () => {
  const {a, f} = await prontoComComandos({depois: {status: 'delivered'}});
  const antes = f.chamadas.length;
  await assert.rejects(() => a.executarComando({ordemId: 'os-s1', acao: 'entregar', entregueA: 'Rogério'}),
    e => e.codigo === 'PAYMENT_DECLARATION_REQUIRED');
  await assert.rejects(() => a.executarComando({ordemId: 'os-s1', acao: 'entregar', pagamentoAcertado: true}),
    /retirou/i);
  assert.equal(f.chamadas.length, antes, 'chamou o servidor sem a declaração');

  await assert.rejects(() => a.executarComando({ordemId: 'os-s1', acao: 'entregar', entregueA: 'Rogério',
    pagamentoAcertado: true, checklist: {qualityReviewed: true, itemsReturned: false, instructionsGiven: true}}),
  e => e.codigo === 'CHECKLIST_INCOMPLETE', 'o adaptador preencheu o checklist que ninguém marcou');
  assert.equal(f.chamadas.length, antes, 'chamou o servidor com checklist incompleto');

  const r = await a.executarComando({ordemId: 'os-s1', acao: 'entregar', entregueA: 'Rogério', pagamentoAcertado: true,
    checklist: {qualityReviewed: true, itemsReturned: true, instructionsGiven: true}});
  const c = f.chamadas.find(x => x.metodo === 'POST' && x.caminho.endsWith('/commands'));
  assert.equal(c.corpo.type, 'DeliverOrder');
  assert.deepEqual(c.corpo.payload, {
    releasedTo: 'Rogério', paymentSettledOutsideSystem: true,
    checklist: {qualityReviewed: true, itemsReturned: true, instructionsGiven: true},
  });
  assert.ok(f.chamadas.some(x => x.caminho === `/v1/visits/${OS_S.visitId}/close`), 'não tentou encerrar a visita');
  assert.deepEqual(r.visita, {encerrada: true, abertas: 0});
});

test('A-33 cancelar sem motivo não chama o servidor', async () => {
  const {a, f} = await prontoComComandos();
  const antes = f.chamadas.length;
  await assert.rejects(() => a.executarComando({ordemId: 'os-s1', acao: 'cancelar', motivo: '  '}), /motivo/i);
  assert.equal(f.chamadas.length, antes);
});

test('A-34 412 (outra aba mexeu): recarrega a projeção e avisa, sem tentar de novo', async () => {
  const {a, f} = await prontoComComandos({respostaComando: {status: 412, corpo: {code: 'PRECONDITION_FAILED', error: 'obsoleta'}}});
  const listasAntes = f.chamadas.filter(x => x.caminho === '/v1/work-orders-list').length;
  await assert.rejects(() => a.executarComando({ordemId: 'os-s1', acao: 'confirmar'}), e => e.codigo === 'STALE');
  assert.equal(f.chamadas.filter(x => x.caminho.endsWith('/commands')).length, 1, 'tentou de novo às cegas');
  assert.ok(f.chamadas.filter(x => x.caminho === '/v1/work-orders-list').length > listasAntes, 'não recarregou');
});

test('A-35 a projeção carrega visitClosedAt e serverReceivedAt, e a visita encerrada pela tela aparece encerrada', async () => {
  const {a} = await prontoComComandos({depois: {status: 'delivered'}});
  let o = a.vistaDaRecepcao({history: []}).workOrders[0];
  assert.equal(o.visitClosedAt, null);
  assert.equal(o.serverReceivedAt, OS_S.serverReceivedAt);

  await a.executarComando({ordemId: 'os-s1', acao: 'entregar', entregueA: 'Rogério', pagamentoAcertado: true,
    checklist: {qualityReviewed: true, itemsReturned: true, instructionsGiven: true}});
  o = a.vistaDaRecepcao({history: []}).workOrders[0];
  assert.equal(o.visitClosedAt, '2026-12-08T12:00:00.000Z', 'o pátio continuaria mostrando o carro que saiu');
});
