// Fatia F-01 — pátio lendo o servidor (ADR-019). Testes ANTES (P2).
//
// O que estes testes cobram:
//
// 1. FATO FÍSICO. "Está no pátio" é a VISITA sem encerramento (FR-020), e não
//    o status da OS mais recente. PT-03 é o caso que o código antigo errava:
//    a OS mais nova entregue e a outra aberta.
//
// 2. SEM INVENTAR. O servidor não tem orçamento nem execução; nenhuma OS vai
//    para "Aguardando aprovação" ou "Em serviço" (PT-05).
//
// 3. PRIVACIDADE (Q1 = A do doc 43). No painel separado, só o primeiro nome;
//    nem a busca enxerga o sobrenome (PT-06).
//
// 4. ISOLAMENTO. `visitClosedAt` vem de uma junção com a visita; PT-02 prova
//    que o encerramento da visita de B não aparece nem muda nada em A.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {criarBanco, semearContas} from './apoio/banco.mjs';
import {criarRepositorio} from '../lib/core/repositorio.mjs';
import {criarRoteadorCore} from '../lib/core/rotas.mjs';
import {criarAdaptadorCore} from '../public/core-adapter.mjs';
import {veiculosNoPatio, nomeNoCartao, fonteDoPainel, SITUACOES_SEM_DADOS} from '../public/patio-servidor.mjs';

const AGORA = '2026-12-08T12:00:00.000Z';
const BASE = 'https://garage.example';

async function montar() {
  const banco = await criarBanco();
  const contas = await semearContas(banco, AGORA);
  const repo = criarRepositorio(banco.db);
  const como = usuarioId => criarRoteadorCore({repo, resolverIdentidade: async () => ({usuarioId}), agora: () => AGORA});
  return {banco, contas, repo, rA: como('user-A'), rB: como('user-B')};
}

let n = 0;
const abrir = (repo, c) => repo.abrirVisitaComOS({
  contaId: c.contaId, atorId: c.usuarioId, clienteId: c.clienteId, veiculoId: c.veiculoId,
  placa: 'ABC1D23', tipo: 'OFI', reclamacao: 'Ruído', chaves: 1,
  entradaDeclarada: AGORA, instanteServidor: AGORA, requestId: `req-patio-${++n}`,
});

async function cancelarEEncerrar(repo, c, {ordemId, visitaId}) {
  await repo.cancelar({contaId: c.contaId, atorId: c.usuarioId, ordemId, motivo: 'teste', revisaoEsperada: 1,
    instanteServidor: AGORA, requestId: `req-patio-${++n}`});
  await repo.encerrarVisitaSePronta({contaId: c.contaId, atorId: c.usuarioId, visitaId,
    instanteServidor: AGORA, requestId: `req-patio-${++n}`});
}

const obter = (r, caminho, tenant) => r(new Request(BASE + caminho, {headers: {'X-Tenant-Id': tenant}}));

test('PT-01 WorkOrderView traz visitClosedAt: nulo com a visita aberta, o instante depois de encerrada', async () => {
  const {banco, contas, repo, rA} = await montar();
  try {
    const v = await abrir(repo, contas.A);
    const aberta = await (await obter(rA, `/v1/work-orders/${v.ordemId}`, contas.A.contaId)).json();
    assert.ok('visitClosedAt' in aberta, 'getWorkOrder sem visitClosedAt');
    assert.equal(aberta.visitClosedAt, null);

    await cancelarEEncerrar(repo, contas.A, v);
    const um = await (await obter(rA, `/v1/work-orders/${v.ordemId}`, contas.A.contaId)).json();
    const lista = await (await obter(rA, '/v1/work-orders-list', contas.A.contaId)).json();
    assert.equal(um.visitClosedAt, AGORA);
    assert.equal(lista.items[0].visitClosedAt, AGORA);
  } finally {
    await banco.fechar();
  }
});

test('PT-02 ISOLAMENTO: encerrar a visita de B não aparece na lista de A nem muda a visita de A', async () => {
  const {banco, contas, repo, rA, rB} = await montar();
  try {
    const a = await abrir(repo, contas.A);
    const b = await abrir(repo, contas.B);
    await cancelarEEncerrar(repo, contas.B, b);

    const {items} = await (await obter(rA, '/v1/work-orders-list', contas.A.contaId)).json();
    assert.equal(items.length, 1);
    assert.equal(items[0].id, a.ordemId);
    assert.equal(items[0].visitClosedAt, null, 'a visita de A herdou o encerramento da de B');
    assert.ok(!JSON.stringify(items).includes(b.visitaId), 'vazou a visita de B');

    // A visita de B pelo tenant de A: 404, e não "encerrada".
    const r = await obter(rA, `/v1/work-orders/${b.ordemId}`, contas.A.contaId);
    assert.equal(r.status, 404);
    // E B vê a dela encerrada.
    const deB = await (await obter(rB, `/v1/work-orders/${b.ordemId}`, contas.B.contaId)).json();
    assert.equal(deB.visitClosedAt, AGORA);
  } finally {
    await banco.fechar();
  }
});

// ---- regra do pátio: função pura sobre a vista do adaptador ----

const VEI = {id: 'vei-1', clientId: 'cli-1', plate: 'XYZ9K88', model: 'Argo', year: 2022, km: 41000,
  client: 'Marina Prado Souza', origem: 'core'};
const os = over => ({
  id: 'os-x', number: 'OFI202600001', visitId: 'vis-1', vehicleId: 'vei-1', status: 'open',
  repairConfirmedAt: null, visitClosedAt: null, serverReceivedAt: '2026-12-08T10:00:00.000Z',
  km: 41500, clientSnapshot: {name: 'Marina Prado Souza', phone: '21998877665'}, origem: 'core', ...over,
});
const vista = ordens => ({vehicles: [VEI], workOrders: ordens});

test('PT-03 a OS mais recente entregue e a outra aberta: o carro CONTINUA no pátio', () => {
  const r = veiculosNoPatio(vista([
    os({id: 'os-1', serverReceivedAt: '2026-12-08T10:00:00.000Z'}),
    os({id: 'os-2', status: 'delivered', serverReceivedAt: '2026-12-08T10:05:00.000Z'}),
  ]));
  assert.equal(r.length, 1, 'o carro sumiu do pátio estando lá');
  assert.equal(r[0].status, 'Em inspeção');
  assert.equal(r[0].workOrderId, 'os-1', 'o cartão aponta para a OS fechada, e não para a aberta');
  assert.equal(r[0].enteredAt, '2026-12-08T10:00:00.000Z');
});

test('PT-04 visita encerrada sai; visita com tudo fechado e sem encerramento FICA, marcada', () => {
  assert.deepEqual(veiculosNoPatio(vista([
    os({status: 'delivered', visitClosedAt: '2026-12-08T11:00:00.000Z'}),
  ])), []);

  for (const status of ['delivered', 'cancelled']) {
    const r = veiculosNoPatio(vista([os({status})]));
    assert.equal(r.length, 1, `${status} sem encerramento saiu do pátio`);
    assert.equal(r[0].visitaAEncerrar, true);
    assert.equal(r[0].status, 'Visita a encerrar');
  }
});

test('PT-05 situação só com fatos: Em inspeção ou Pronto para entrega, nunca orçamento ou execução', () => {
  const pronto = veiculosNoPatio(vista([os({repairConfirmedAt: '2026-12-08T11:00:00.000Z'})]));
  assert.equal(pronto[0].status, 'Pronto para entrega');
  assert.equal(pronto[0].visitaAEncerrar, false);

  // Duas abertas, uma confirmada: o carro ainda não pode sair.
  const meio = veiculosNoPatio(vista([
    os({id: 'os-1', repairConfirmedAt: '2026-12-08T11:00:00.000Z'}), os({id: 'os-2'}),
  ]));
  assert.equal(meio[0].status, 'Em inspeção');

  const todos = [pronto, meio, veiculosNoPatio(vista([os({})]))].flat();
  for (const v of todos) assert.ok(!SITUACOES_SEM_DADOS.includes(v.status), `inventou "${v.status}"`);
  assert.deepEqual(SITUACOES_SEM_DADOS, ['Aguardando aprovação', 'Em serviço']);

  assert.equal(meio[0].origem, 'core');
  assert.equal(meio[0].km, 41500, 'a km do cartão deve ser a da visita');
});

test('PT-06 PRIVACIDADE: no painel separado só o primeiro nome, e nem a busca acha o sobrenome', () => {
  assert.equal(nomeNoCartao('Marina Prado Souza', 'painel'), 'Marina');
  assert.equal(nomeNoCartao('  Marina  ', 'painel'), 'Marina');
  assert.equal(nomeNoCartao('Marina Prado Souza', 'interno'), 'Marina Prado Souza');
  assert.equal(nomeNoCartao(null, 'painel'), '');

  const painel = veiculosNoPatio(vista([os({})]), {modo: 'painel'});
  assert.equal(painel[0].client, 'Marina');
  const texto = JSON.stringify(painel);
  for (const dado of ['Prado', 'Souza', '21998877665']) assert.ok(!texto.includes(dado), `o painel carrega "${dado}"`);

  const interno = veiculosNoPatio(vista([os({})]), {modo: 'interno'});
  assert.equal(interno[0].client, 'Marina Prado Souza');
  assert.ok(!JSON.stringify(interno).includes('21998877665'), 'telefone não é dado do pátio');
});

// ---- painel separado: de onde vêm os dados ----

function servidorFalso({tenants = 200, ordens = [], falharLista = false} = {}) {
  const f = async url => {
    const caminho = new URL(url, 'https://local.test').pathname;
    f.chamadas.push(caminho);
    const json = (corpo, status = 200) => new Response(JSON.stringify(corpo), {status});
    if (caminho === '/v1/me/tenants') {
      return tenants === 200 ? json({items: [{tenantId: 'conta-dev', role: 'gestor'}]}) : json({code: 'X'}, tenants);
    }
    if (caminho === '/v1/clients') return json({items: [], nextCursor: null});
    if (caminho === '/v1/vehicles') return json({items: [{...VEI, origem: undefined}], nextCursor: null});
    if (caminho === '/v1/work-orders-list') {
      return falharLista ? json({code: 'INTERNAL'}, 500) : json({items: ordens, nextCursor: null});
    }
    return json({}, 404);
  };
  f.chamadas = [];
  return f;
}

test('PT-07 painel sem sessão não chama rota de negócio e fica no navegador', async () => {
  const f = servidorFalso({tenants: 401});
  const fonte = await fonteDoPainel(criarAdaptadorCore({fetch: f}));
  assert.equal(fonte.servidor, false);
  assert.deepEqual(f.chamadas, ['/v1/me/tenants'], 'chamou rota de negócio sem sessão');
});

test('PT-08 painel com sessão lê o servidor; carga que falha NÃO cai para os dados do navegador', async () => {
  const ordem = {id: 'os-1', number: 'OFI1', visitId: 'vis-1', vehicleId: 'vei-1', status: 'open', revision: 1,
    etag: '"1"', visitClosedAt: null, serverReceivedAt: '2026-12-08T10:00:00.000Z',
    clientSnapshot: {name: 'Marina Prado', phone: '21998877665'}};
  const ok = await fonteDoPainel(criarAdaptadorCore({fetch: servidorFalso({ordens: [ordem]})}));
  assert.equal(ok.servidor, true);
  assert.equal(ok.erro, null);
  const carros = ok.veiculos();
  assert.equal(carros.length, 1);
  assert.equal(carros[0].client, 'Marina', 'o painel separado mostrou o nome completo');

  const falhou = await fonteDoPainel(criarAdaptadorCore({fetch: servidorFalso({falharLista: true})}));
  assert.equal(falhou.servidor, true, 'falha na carga virou modo local');
  assert.ok(falhou.erro, 'falha na carga sem mensagem');
  assert.deepEqual(falhou.veiculos(), []);
});
