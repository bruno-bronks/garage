// Fatia F-01 — ciclo da OS pelo contrato, e entrega sem ledger declarada
// (ADR-018). Testes ANTES (P2).
//
// O que estes testes cobram, além do caminho feliz:
//
// 1. DINHEIRO. A entrega sem a declaração de pagamento é recusada, e com ela
//    a OS fica marcada como "sem saldo verificado". A declaração não é
//    verificação; o teste prova que a FALTA de verificação fica gravada.
//
// 2. CONTRATO. A rota de comandos divergia do contrato 07 por inteiro. E-04 e
//    E-06 cobram o formato novo e a recusa do antigo.
//
// 3. ISOLAMENTO. E-08 tenta os três comandos e o encerramento sobre a OS e a
//    visita de outra conta, pelos dois caminhos de tenant.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {DatabaseSync} from 'node:sqlite';
import {criarBanco, semearContas} from './apoio/banco.mjs';
import {criarRepositorio} from '../lib/core/repositorio.mjs';
import {criarRoteadorCore} from '../lib/core/rotas.mjs';

const AGORA = '2026-11-30T15:00:00.000Z';
const BASE = 'https://garage.example';

async function montar() {
  const banco = await criarBanco();
  const contas = await semearContas(banco, AGORA);
  const repo = criarRepositorio(banco.db);
  const como = usuarioId => criarRoteadorCore({
    repo, resolverIdentidade: async () => ({usuarioId}), agora: () => AGORA,
  });
  const os = {};
  for (const c of [contas.A, contas.B]) {
    os[c.contaId] = await repo.abrirVisitaComOS({
      contaId: c.contaId, atorId: c.usuarioId, clienteId: c.clienteId, veiculoId: c.veiculoId,
      placa: 'ABC1D23', tipo: 'OFI', reclamacao: 'Ruído', chaves: 1,
      entradaDeclarada: AGORA, instanteServidor: AGORA, requestId: `req-${c.contaId}`,
    });
  }
  return {banco, contas, repo, rA: como('user-A'), rB: como('user-B'), como, os};
}

let n = 0;
const chave = () => `ciclo-${String(++n).padStart(5, '0')}-chave-idem`;

function comandar(roteador, ordemId, {tenant, etag, corpo, chave: k = chave()}) {
  const h = new Headers({'Content-Type': 'application/json', 'Idempotency-Key': k});
  if (tenant) h.set('X-Tenant-Id', tenant);
  if (etag) h.set('If-Match', etag);
  return roteador(new Request(`${BASE}/v1/work-orders/${ordemId}/commands`, {
    method: 'POST', headers: h, body: JSON.stringify(corpo),
  }));
}

const PAGAMENTO = {
  releasedTo: 'Quem retirou', paymentSettledOutsideSystem: true,
  checklist: {qualityReviewed: true, itemsReturned: true, instructionsGiven: true},
};
const cmd = (type, payload) => ({commandId: crypto.randomUUID(), type, ...(payload ? {payload} : {})});

async function confirmar(roteador, ordemId, tenant) {
  const r = await comandar(roteador, ordemId, {tenant, etag: '"1"', corpo: cmd('ConfirmRepair')});
  assert.equal(r.status, 200, await r.clone().text());
  return r.json();
}

const linhaOS = (banco, id) => banco.uma(
  'SELECT status, revisao, entregue_a, entrega_sem_saldo_verificado FROM ordem_servico WHERE id = ?', id);

test('E-01 entrega sem declaração de pagamento, sem checklist ou sem quem retirou: 400, nada gravado', async () => {
  const {banco, contas, rA, os} = await montar();
  try {
    const id = os['conta-A'].ordemId;
    await confirmar(rA, id, contas.A.contaId);
    const faltando = [
      {...PAGAMENTO, paymentSettledOutsideSystem: undefined},
      {...PAGAMENTO, paymentSettledOutsideSystem: false},
      {...PAGAMENTO, checklist: {...PAGAMENTO.checklist, itemsReturned: false}},
      {...PAGAMENTO, releasedTo: '  '},
    ];
    for (const payload of faltando) {
      const r = await comandar(rA, id, {tenant: contas.A.contaId, etag: '"2"', corpo: cmd('DeliverOrder', payload)});
      assert.equal(r.status, 400, `aceitou entrega com ${JSON.stringify(payload)}`);
    }
    const l = await linhaOS(banco, id);
    assert.equal(l.status, 'open');
    assert.equal(Number(l.revisao), 2);
  } finally {
    await banco.fechar();
  }
});

test('E-02 entrega declarada: grava quem retirou e a marca de saldo não verificado; auditoria sem dado pessoal', async () => {
  const {banco, contas, rA, os} = await montar();
  try {
    const id = os['conta-A'].ordemId;
    await confirmar(rA, id, contas.A.contaId);
    const r = await comandar(rA, id, {tenant: contas.A.contaId, etag: '"2"', corpo: cmd('DeliverOrder', PAGAMENTO)});
    assert.equal(r.status, 200, await r.clone().text());

    const l = await linhaOS(banco, id);
    assert.equal(l.status, 'delivered');
    assert.equal(l.entregue_a, 'Quem retirou');
    assert.equal(Number(l.entrega_sem_saldo_verificado), 1, 'a falta de verificação de saldo não ficou gravada');

    const aud = await banco.todas("SELECT * FROM auditoria WHERE acao = 'os.entregar' AND conta_id = ?", contas.A.contaId);
    assert.equal(aud.length, 1);
    assert.ok(!JSON.stringify(aud).includes('Quem retirou'), 'auditoria guardou o nome de quem retirou');
  } finally {
    await banco.fechar();
  }
});

test('E-03 WorkOrderView mostra confirmação, entrega e as duas exceções', async () => {
  const {banco, contas, rA, os} = await montar();
  try {
    const id = os['conta-A'].ordemId;
    const ver = async () => (await rA(new Request(`${BASE}/v1/work-orders/${id}`,
      {headers: {'X-Tenant-Id': contas.A.contaId}}))).json();

    const antes = await ver();
    assert.equal(antes.repairConfirmedAt, null);
    assert.equal(antes.deliveredAt, null);
    assert.equal(antes.deliveredWithoutBalanceCheck, false);

    await confirmar(rA, id, contas.A.contaId);
    assert.equal((await ver()).repairConfirmedAt, AGORA);

    await comandar(rA, id, {tenant: contas.A.contaId, etag: '"2"', corpo: cmd('DeliverOrder', PAGAMENTO)});
    const depois = await ver();
    assert.equal(depois.deliveredAt, AGORA);
    assert.equal(depois.deliveredWithoutBalanceCheck, true);
    // A conta A tem um único usuário: a exceção do doc 38 aparece.
    assert.equal(depois.deliveredWithoutSegregation, true);
  } finally {
    await banco.fechar();
  }
});

test('E-04 CommandResult segue o contrato, e o replay diz "replayed"', async () => {
  const {banco, contas, rA, os} = await montar();
  try {
    const id = os['conta-A'].ordemId;
    const k = chave();
    const corpo = cmd('ConfirmRepair');
    const a = await (await comandar(rA, id, {tenant: contas.A.contaId, etag: '"1"', corpo, chave: k})).json();
    assert.deepEqual(Object.keys(a).sort(), ['commandId', 'etag', 'eventIds', 'outcome', 'revision', 'workOrderId']);
    assert.equal(a.commandId, corpo.commandId);
    assert.equal(a.workOrderId, id);
    assert.equal(a.outcome, 'applied');
    assert.equal(a.revision, 2);
    assert.equal(a.etag, '"2"');
    assert.deepEqual(a.eventIds, []);

    const b = await (await comandar(rA, id, {tenant: contas.A.contaId, etag: '"1"', corpo, chave: k})).json();
    assert.equal(b.outcome, 'replayed');
    assert.equal(b.revision, 2);
    assert.equal(Number((await linhaOS(banco, id)).revisao), 2, 'o replay aplicou de novo');
  } finally {
    await banco.fechar();
  }
});

test('E-05 mesma chave e mesmo corpo com outro If-Match: 409', async () => {
  const {banco, contas, rA, os} = await montar();
  try {
    const id = os['conta-A'].ordemId;
    const k = chave();
    const corpo = cmd('ConfirmRepair');
    await comandar(rA, id, {tenant: contas.A.contaId, etag: '"1"', corpo, chave: k});
    const r = await comandar(rA, id, {tenant: contas.A.contaId, etag: '"2"', corpo, chave: k});
    assert.equal(r.status, 409);
  } finally {
    await banco.fechar();
  }
});

test('E-06 o formato antigo {command} e comando sem commandId são 400', async () => {
  const {banco, contas, rA, os} = await montar();
  try {
    const id = os['conta-A'].ordemId;
    for (const corpo of [{command: 'ConfirmRepair'}, {type: 'ConfirmRepair'}, {commandId: 'x', type: 'Nada'}]) {
      const r = await comandar(rA, id, {tenant: contas.A.contaId, etag: '"1"', corpo});
      assert.equal(r.status, 400, JSON.stringify(corpo));
    }
    assert.equal(Number((await linhaOS(banco, id)).revisao), 1);
  } finally {
    await banco.fechar();
  }
});

test('E-07 cancelar exige motivo; com motivo, a OS fica cancelada e diz por quê', async () => {
  const {banco, contas, rA, os} = await montar();
  try {
    const id = os['conta-A'].ordemId;
    const sem = await comandar(rA, id, {tenant: contas.A.contaId, etag: '"1"', corpo: cmd('CancelOrder', {reason: ' '})});
    assert.equal(sem.status, 400);
    const ok = await comandar(rA, id, {tenant: contas.A.contaId, etag: '"1"', corpo: cmd('CancelOrder', {reason: 'Placa errada'})});
    assert.equal(ok.status, 200, await ok.clone().text());
    const v = await (await rA(new Request(`${BASE}/v1/work-orders/${id}`,
      {headers: {'X-Tenant-Id': contas.A.contaId}}))).json();
    assert.equal(v.status, 'cancelled');
    assert.equal(v.cancellationReason, 'Placa errada');
  } finally {
    await banco.fechar();
  }
});

test('E-08 ISOLAMENTO: comandos e encerramento sobre a conta B são recusados pelos dois caminhos', async () => {
  const {banco, contas, rA, os} = await montar();
  try {
    const alvo = os['conta-B'];
    for (const corpo of [cmd('ConfirmRepair'), cmd('CancelOrder', {reason: 'x'}), cmd('DeliverOrder', PAGAMENTO)]) {
      const proprio = await comandar(rA, alvo.ordemId, {tenant: contas.A.contaId, etag: '"1"', corpo});
      assert.equal(proprio.status, 404, `${corpo.type} com tenant A: ${proprio.status}`);
      const alheio = await comandar(rA, alvo.ordemId, {tenant: contas.B.contaId, etag: '"1"', corpo});
      assert.equal(alheio.status, 403, `${corpo.type} com tenant B: ${alheio.status}`);
    }
    const fechar = await rA(new Request(`${BASE}/v1/visits/${alvo.visitaId}/close`, {
      method: 'POST', headers: {'X-Tenant-Id': contas.A.contaId},
    }));
    assert.equal(fechar.status, 404);

    const l = await linhaOS(banco, alvo.ordemId);
    assert.equal(l.status, 'open');
    assert.equal(Number(l.revisao), 1);
    const v = await banco.uma('SELECT encerrada_em FROM visita WHERE id = ?', alvo.visitaId);
    assert.equal(v.encerrada_em, null);
  } finally {
    await banco.fechar();
  }
});

test('E-09 revisor confirma, mas não entrega nem cancela (403)', async () => {
  const {banco, contas, como, os} = await montar();
  try {
    await banco.exec(`INSERT INTO usuario(id,email,nome,criado_em) VALUES('user-R','r@exemplo.test','R','${AGORA}')`);
    await banco.exec(`INSERT INTO membership(id,usuario_id,conta_id,filial_id,papel,criado_em)
      VALUES('mb-R','user-R','conta-A',NULL,'revisor','${AGORA}')`);
    const rR = como('user-R');
    const id = os['conta-A'].ordemId;
    await confirmar(rR, id, contas.A.contaId);
    const entrega = await comandar(rR, id, {tenant: contas.A.contaId, etag: '"2"', corpo: cmd('DeliverOrder', PAGAMENTO)});
    assert.equal(entrega.status, 403);
    const cancel = await comandar(rR, id, {tenant: contas.A.contaId, etag: '"2"', corpo: cmd('CancelOrder', {reason: 'x'})});
    assert.equal(cancel.status, 403);
    assert.equal((await linhaOS(banco, id)).status, 'open');
  } finally {
    await banco.fechar();
  }
});

test('MIG-07 entregas anteriores à migration ficam marcadas como sem saldo verificado', () => {
  const arq = nome => fileURLToPath(new URL(`../drizzle/${nome}`, import.meta.url));
  const s = new DatabaseSync(':memory:');
  try {
    for (const m of ['0001_core_f01.sql', '0002_idempotencia.sql', '0003_sessao.sql', '0004_recepcao.sql',
      '0005_cliente_revisao_e_retrato.sql', '0006_km_na_visita.sql']) {
      s.exec(readFileSync(arq(m), 'utf8'));
    }
    s.exec(`
      INSERT INTO conta(id,nome,criado_em) VALUES('c1','Oficina','${AGORA}');
      INSERT INTO usuario(id,email,nome,criado_em) VALUES('u1','u1@exemplo.test','U','${AGORA}');
      INSERT INTO cliente(id,conta_id,nome,telefone,criado_em,atualizado_em) VALUES('cl1','c1','Q','2190','${AGORA}','${AGORA}');
      INSERT INTO veiculo(id,conta_id,cliente_id,placa,marca,modelo,cor,ano,km,criado_em)
        VALUES('v1','c1','cl1','AAA1A11','VW','Gol','B',2015,1,'${AGORA}');
      INSERT INTO visita(id,conta_id,cliente_id,veiculo_id,placa,entrada_declarada,entrada_servidor)
        VALUES('vi1','c1','cl1','v1','AAA1A11','${AGORA}','${AGORA}');`);
    const cols = s.prepare('PRAGMA table_info(ordem_servico)').all().map(c => c.name);
    const ins = (id, status) => {
      const valores = {
        id, conta_id: 'c1', visita_id: 'vi1', tipo: id === 'o1' ? 'OFI' : 'PIN', numero: `N${id}`,
        status, reclamacao: 'r', chaves: 1, revisao: 1, criado_em: AGORA,
        sequencia: id === 'o1' ? 1 : 2, ano: 2026,
        entregue_por: status === 'delivered' ? 'u1' : null,
        confirmado_por: status === 'delivered' ? 'u1' : null,
        entregue_em: status === 'delivered' ? AGORA : null,
      };
      const usar = Object.keys(valores).filter(k => cols.includes(k));
      s.prepare(`INSERT INTO ordem_servico(${usar.join(',')}) VALUES(${usar.map(() => '?').join(',')})`)
        .run(...usar.map(k => valores[k]));
    };
    ins('o1', 'delivered');
    ins('o2', 'open');
    s.exec(readFileSync(arq('0007_entrega_declarada.sql'), 'utf8'));
    const v = id => s.prepare('SELECT entrega_sem_saldo_verificado AS x FROM ordem_servico WHERE id = ?').get(id).x;
    assert.equal(v('o1'), 1, 'entrega antiga ficou como se tivesse verificado saldo');
    assert.equal(v('o2'), 0);
  } finally {
    s.close();
  }
});
