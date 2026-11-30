// Fatia F-01 — km na visita, listagens completas e paginadas (ADR-017).
// Testes ANTES (P2).
//
// Três coisas cobradas aqui, além do caminho feliz:
//
// 1. HISTÓRICO. A km da primeira visita não muda quando o mesmo veículo volta
//    (K-01). É o defeito que o ADR-016 corrigiu para o telefone, agora na km.
//
// 2. CONTRATO. `listWorkOrders` omitia seis campos obrigatórios do
//    WorkOrderView, e nada acusava. K-03 cobra a lista inteira dos campos.
//
// 3. ISOLAMENTO NA PAGINAÇÃO. O cursor é a parte nova que atravessa
//    requisições. K-06 tenta usá-lo em outra conta e adulterá-lo: os dois
//    casos são 400, e nenhum devolve linha alheia.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {DatabaseSync} from 'node:sqlite';
import {criarBanco, semearContas} from './apoio/banco.mjs';
import {criarRepositorio} from '../lib/core/repositorio.mjs';
import {criarRoteadorCore} from '../lib/core/rotas.mjs';

const AGORA = '2026-11-30T12:00:00.000Z';
const BASE = 'https://garage.example';

async function montar({tamanhoPagina} = {}) {
  const banco = await criarBanco();
  const contas = await semearContas(banco, AGORA);
  const repo = criarRepositorio(banco.db);
  const roteadorDe = usuarioId => criarRoteadorCore({
    repo, resolverIdentidade: async () => ({usuarioId}), agora: () => AGORA, tamanhoPagina,
  });
  return {banco, contas, repo, rA: roteadorDe('user-A'), rB: roteadorDe('user-B')};
}

let n = 0;
const chave = () => `carga-${String(++n).padStart(5, '0')}-chave-idem`;

function pedir(roteador, caminho, {tenant, metodo = 'GET', corpo} = {}) {
  const h = new Headers();
  if (tenant) h.set('X-Tenant-Id', tenant);
  if (metodo !== 'GET') {
    h.set('Idempotency-Key', chave());
    h.set('Content-Type', 'application/json');
  }
  return roteador(new Request(BASE + caminho, {
    method: metodo, headers: h, body: corpo === undefined ? undefined : JSON.stringify(corpo),
  }));
}

const abrir = (repo, c, over = {}) => repo.abrirVisitaComOS({
  contaId: c.contaId, atorId: c.usuarioId, clienteId: c.clienteId, veiculoId: c.veiculoId,
  placa: 'ABC1D23', tipo: 'OFI', reclamacao: 'Ruído', chaves: 1,
  entradaDeclarada: AGORA, instanteServidor: AGORA, requestId: `req-${++n}`, ...over,
});

/** Fecha a visita (cancela a OS e encerra) para o mesmo veículo poder voltar. */
async function encerrar(repo, c, {ordemId, visitaId}) {
  await repo.cancelar({
    contaId: c.contaId, atorId: c.usuarioId, ordemId, motivo: 'teste', revisaoEsperada: 1,
    instanteServidor: AGORA, requestId: `req-${++n}`,
  });
  await repo.encerrarVisitaSePronta({
    contaId: c.contaId, atorId: c.usuarioId, visitaId, instanteServidor: AGORA, requestId: `req-${++n}`,
  });
}

const kmDaVisita = (banco, id) => banco.uma('SELECT km_entrada FROM visita WHERE id = ?', id);

test('K-01 o mesmo veículo volta: a km nova vai para a visita nova, e a antiga não muda', async () => {
  const {banco, contas, repo} = await montar();
  try {
    const v1 = await abrir(repo, contas.A, {kmEntrada: 50000});
    await encerrar(repo, contas.A, v1);
    const v2 = await abrir(repo, contas.A, {kmEntrada: 52340});

    assert.equal(Number((await kmDaVisita(banco, v1.visitaId)).km_entrada), 50000,
      'a km da primeira entrada foi reescrita');
    assert.equal(Number((await kmDaVisita(banco, v2.visitaId)).km_entrada), 52340);
    const ve = await banco.uma('SELECT km FROM veiculo WHERE id = ?', contas.A.veiculoId);
    assert.equal(Number(ve.km), 50000, 'veiculo.km não é a km da última visita: não deve mudar');
  } finally {
    await banco.fechar();
  }
});

test('K-02 odometerKm é opcional; fora da faixa ou não inteiro é 400', async () => {
  const {banco, contas, rA} = await montar();
  try {
    const base = {
      clientId: contas.A.clienteId, vehicleId: contas.A.veiculoId, plate: 'ABC1D23', type: 'OFI',
      complaint: 'Ruído', keysReceived: 1, reportedReceivedAt: AGORA,
    };
    for (const ruim of [-1, 2000001, 1.5, '1000']) {
      const r = await pedir(rA, '/v1/work-orders', {
        tenant: contas.A.contaId, metodo: 'POST', corpo: {...base, odometerKm: ruim},
      });
      assert.equal(r.status, 400, `odometerKm=${JSON.stringify(ruim)} foi aceito`);
    }
    const sem = await pedir(rA, '/v1/work-orders', {tenant: contas.A.contaId, metodo: 'POST', corpo: base});
    assert.equal(sem.status, 201, await sem.clone().text());
    assert.equal((await sem.json()).odometerKm, null);
  } finally {
    await banco.fechar();
  }
});

const CAMPOS_OBRIGATORIOS = [
  'id', 'revision', 'number', 'type', 'visitId', 'clientId', 'vehicleId', 'status',
  'complaint', 'keysReceived', 'reportedReceivedAt', 'serverReceivedAt', 'etag',
];

test('K-03 listWorkOrders e getWorkOrder devolvem o WorkOrderView completo', async () => {
  const {banco, contas, repo, rA} = await montar();
  try {
    const {ordemId} = await abrir(repo, contas.A, {kmEntrada: 61000});
    const lista = await (await pedir(rA, '/v1/work-orders-list', {tenant: contas.A.contaId})).json();
    const um = await (await pedir(rA, `/v1/work-orders/${ordemId}`, {tenant: contas.A.contaId})).json();

    for (const [nome, v] of [['lista', lista.items[0]], ['get', um]]) {
      for (const campo of CAMPOS_OBRIGATORIOS) {
        assert.ok(v[campo] !== undefined && v[campo] !== null, `${nome}: falta ${campo}`);
      }
      assert.equal(v.clientId, contas.A.clienteId);
      assert.equal(v.vehicleId, contas.A.veiculoId);
      assert.equal(v.odometerKm, 61000);
      assert.deepEqual(v.clientSnapshot, {name: 'Cliente Sintético', phone: '11987654321'});
    }
  } finally {
    await banco.fechar();
  }
});

test('K-04 ISOLAMENTO: a listagem completa de A não traz nada de B', async () => {
  const {banco, contas, repo, rA} = await montar();
  try {
    await abrir(repo, contas.A);
    const vB = await abrir(repo, contas.B);
    const {items} = await (await pedir(rA, '/v1/work-orders-list', {tenant: contas.A.contaId})).json();
    assert.equal(items.length, 1);
    const texto = JSON.stringify(items);
    for (const alheio of [vB.ordemId, vB.visitaId, contas.B.clienteId, contas.B.veiculoId]) {
      assert.ok(!texto.includes(alheio), `vazou ${alheio} da conta B`);
    }
  } finally {
    await banco.fechar();
  }
});

/** Percorre todas as páginas; devolve os ids na ordem recebida. */
async function percorrer(roteador, caminho, tenant) {
  const ids = [];
  let cursor = null;
  for (let pagina = 0; pagina < 50; pagina++) {
    const url = cursor ? `${caminho}?cursor=${encodeURIComponent(cursor)}` : caminho;
    const r = await pedir(roteador, url, {tenant});
    assert.equal(r.status, 200, await r.clone().text());
    const corpo = await r.json();
    ids.push(...corpo.items.map(i => i.id));
    if (!corpo.nextCursor) return {ids, paginas: pagina + 1};
    cursor = corpo.nextCursor;
  }
  throw new Error('paginação não terminou em 50 páginas');
}

test('K-05 as três listagens paginam: tudo, sem repetir nem pular', async () => {
  const {banco, contas, repo, rA} = await montar({tamanhoPagina: 2});
  try {
    const a = contas.A;
    for (let i = 0; i < 4; i++) {
      const {id: clienteId} = await repo.criarCliente({
        contaId: a.contaId, atorId: a.usuarioId, nome: `Cliente ${i}`, telefone: '21900000000',
        email: null, instante: AGORA, requestId: `req-${++n}`,
      });
      const {id: veiculoId} = await repo.criarVeiculo({
        contaId: a.contaId, atorId: a.usuarioId, clienteId, placa: `PAG${i}A0${i}`,
        marca: 'VW', modelo: 'Gol', cor: 'Prata', ano: 2015, km: 1000, instante: AGORA, requestId: `req-${++n}`,
      });
      await abrir(repo, {...a, clienteId, veiculoId}, {placa: `PAG${i}A0${i}`});
    }
    // Seed: 1 cliente e 1 veículo por conta. Agora A tem 5, 5 e 4 OS.
    for (const [caminho, esperado] of [['/v1/clients', 5], ['/v1/vehicles', 5], ['/v1/work-orders-list', 4]]) {
      const {ids, paginas} = await percorrer(rA, caminho, a.contaId);
      assert.equal(ids.length, esperado, `${caminho}: ${ids.length} itens`);
      assert.equal(new Set(ids).size, esperado, `${caminho}: repetiu item entre páginas`);
      assert.equal(paginas, Math.ceil(esperado / 2), `${caminho}: número de páginas`);
    }
  } finally {
    await banco.fechar();
  }
});

test('K-06 ISOLAMENTO: cursor de outra conta, ou adulterado, é 400 e não devolve linha', async () => {
  const {banco, contas, rA, rB} = await montar({tamanhoPagina: 1});
  try {
    await banco.exec(`INSERT INTO cliente(id,conta_id,nome,telefone,criado_em,atualizado_em)
      VALUES('cli-B-2','conta-B','Outro','11900000000','${AGORA}','${AGORA}')`);
    const paginaB = await (await pedir(rB, '/v1/clients', {tenant: contas.B.contaId})).json();
    assert.ok(paginaB.nextCursor, 'B deveria ter uma segunda página');

    const cruzado = await pedir(rA,
      `/v1/clients?cursor=${encodeURIComponent(paginaB.nextCursor)}`, {tenant: contas.A.contaId});
    assert.equal(cruzado.status, 400, 'cursor emitido para B foi aceito em A');
    assert.ok(!(await cruzado.text()).includes('cli-'), 'resposta de erro trouxe id de cliente');

    for (const lixo of ['nao-e-cursor', 'eyJ4IjoxfQ', '%%%']) {
      const r = await pedir(rA, `/v1/clients?cursor=${encodeURIComponent(lixo)}`, {tenant: contas.A.contaId});
      assert.equal(r.status, 400, `cursor ${lixo} aceito`);
    }
  } finally {
    await banco.fechar();
  }
});

test('K-07 veículo reaproveitado de outra conta continua 404 (regressão de F01-T08)', async () => {
  const {banco, contas, rA} = await montar();
  try {
    const r = await pedir(rA, '/v1/work-orders', {
      tenant: contas.A.contaId, metodo: 'POST',
      corpo: {
        clientId: contas.A.clienteId, vehicleId: contas.B.veiculoId, plate: 'ABC1D23', type: 'OFI',
        complaint: 'Ruído', keysReceived: 1, reportedReceivedAt: AGORA, odometerKm: 1,
      },
    });
    assert.equal(r.status, 404);
  } finally {
    await banco.fechar();
  }
});

test('MIG-06 backfill de km_entrada, e a trava contra veículo com duas visitas', () => {
  const arq = nome => fileURLToPath(new URL(`../drizzle/${nome}`, import.meta.url));
  const ate0005 = ['0001_core_f01.sql', '0002_idempotencia.sql', '0003_sessao.sql',
    '0004_recepcao.sql', '0005_cliente_revisao_e_retrato.sql'];
  const preparar = visitas => {
    const s = new DatabaseSync(':memory:');
    for (const m of ate0005) s.exec(readFileSync(arq(m), 'utf8'));
    s.exec(`
      INSERT INTO conta(id,nome,criado_em) VALUES('c1','Oficina','${AGORA}');
      INSERT INTO cliente(id,conta_id,nome,telefone,criado_em,atualizado_em)
        VALUES('cl1','c1','Quem','21900000000','${AGORA}','${AGORA}');
      INSERT INTO veiculo(id,conta_id,cliente_id,placa,marca,modelo,cor,ano,km,criado_em)
        VALUES('v1','c1','cl1','AVC3E33','VW','Gol','Branco',2015,48211,'${AGORA}');`);
    for (let i = 1; i <= visitas; i++) {
      s.exec(`INSERT INTO visita(id,conta_id,cliente_id,veiculo_id,placa,entrada_declarada,entrada_servidor,encerrada_em)
        VALUES('vi${i}','c1','cl1','v1','AVC3E33','${AGORA}','${AGORA}',${i < visitas ? `'${AGORA}'` : 'NULL'})`);
    }
    return s;
  };

  const ok = preparar(1);
  try {
    ok.exec(readFileSync(arq('0006_km_na_visita.sql'), 'utf8'));
    assert.equal(ok.prepare("SELECT km_entrada FROM visita WHERE id='vi1'").get().km_entrada, 48211);
  } finally {
    ok.close();
  }

  const reaproveitado = preparar(2);
  try {
    assert.throws(() => reaproveitado.exec(readFileSync(arq('0006_km_na_visita.sql'), 'utf8')),
      /CHECK/i, 'a trava deixou o backfill inventar a km da segunda visita');
  } finally {
    reaproveitado.close();
  }
});
