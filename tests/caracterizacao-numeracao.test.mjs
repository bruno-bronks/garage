// Caracterização da baseline — passo 6 da seção 4 de 36_ANALISE_G0_E_PLANO_FATIA_F01.md.
// Evidência de 37_MAPA_DO_CODIGO_E_CARACTERIZACAO.md, seção 6 (C-01 a C-08).
//
// NATUREZA: testes de caracterização. Documentam o comportamento REAL da baseline,
// não o desejado. Vários descrevem comportamento que a fatia F-01 pretende substituir
// (D-12: número de OS sem unicidade verificada; C-05: ausência de tenant).
// Uma falha aqui significa "a baseline mudou", NÃO "um defeito foi corrigido".
// Antes de alterar qualquer asserção, confira a divergência correspondente em 37.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {saveReception, normalizeReception} from '../public/reception-state.js';
import {demoData} from '../public/demo-data.js';

let n = 0;
const uuid = () => 'FIX-' + String(++n).padStart(4, '0');
const freshDb = () => {
  const db = structuredClone(demoData);
  db.clients = [];
  db.workOrders = [];
  db.vehicles = [];
  db.nextWorkOrderNumber = 0;
  return db;
};
const intake = (over = {}) => ({
  name: 'Cliente Sintético', phone: '11987654321', email: '',
  plate: over.plate || 'ABC1D23', brand: 'VW', model: 'Polo', color: 'Prata',
  year: 2020, km: 50000,
  enteredLocal: over.enteredLocal || '2026-11-09T10:00',
  complaint: 'Ruído na suspensão dianteira', receivedBy: 'Recepção',
  keys: 1, fuel: '1/2', ...over,
});

test('C-01 formato do número: OS-<ano do enteredAt>-<sequência 5 dígitos>', () => {
  const r = saveReception(freshDb(), intake(), {now: '2026-11-09T13:00:00.000Z', uuid});
  assert.equal(r.order.number, 'OS-2026-00001');
  assert.equal(r.order.sequence, 1);
});

test('C-02 a sequência é GLOBAL, não reinicia por ano — o prefixo de ano é decorativo', () => {
  let db = freshDb();
  db = saveReception(db, intake({plate: 'ABC1D23', enteredLocal: '2025-06-01T10:00'}), {now: '2026-11-09T13:00:00.000Z', uuid}).db;
  const r2 = saveReception(db, intake({plate: 'XYZ4K56', enteredLocal: '2026-01-02T10:00'}), {now: '2026-11-09T13:00:00.000Z', uuid});
  assert.equal(r2.order.number, 'OS-2026-00002'); // não OS-2026-00001
  assert.equal(r2.order.sequence, 2);
});

test('C-03a o contador NÃO anda para trás se o campo nextWorkOrderNumber sobrevive', () => {
  let db = freshDb();
  db = saveReception(db, intake({plate: 'ABC1D23'}), {now: '2026-11-09T13:00:00.000Z', uuid}).db;
  db = saveReception(db, intake({plate: 'XYZ4K56'}), {now: '2026-11-09T13:00:00.000Z', uuid}).db;
  assert.equal(db.nextWorkOrderNumber, 2);

  // remoção da última OS por qualquer caminho que mexa no array
  assert.equal(db.workOrders.pop().number, 'OS-2026-00002');
  normalizeReception(db);
  assert.equal(db.nextWorkOrderNumber, 2); // preservado: o max inclui o próprio contador
  const r = saveReception(db, intake({plate: 'QRS7T89'}), {now: '2026-11-09T13:00:00.000Z', uuid});
  assert.equal(r.order.number, 'OS-2026-00003'); // lacuna em 00002, sem reemissão
});

test('C-03b o número É REEMITIDO se o contador for perdido — o único guarda é um campo do JSON', () => {
  let db = freshDb();
  db = saveReception(db, intake({plate: 'ABC1D23'}), {now: '2026-11-09T13:00:00.000Z', uuid}).db;
  db = saveReception(db, intake({plate: 'XYZ4K56'}), {now: '2026-11-09T13:00:00.000Z', uuid}).db;
  assert.equal(db.workOrders.pop().number, 'OS-2026-00002');

  // payload sem o contador: importação/restauração/merge que traga só os registros
  delete db.nextWorkOrderNumber;
  normalizeReception(db);
  assert.equal(db.nextWorkOrderNumber, 1); // reconstruído só a partir de max(sequence)

  const r = saveReception(db, intake({plate: 'QRS7T89'}), {now: '2026-11-09T13:00:00.000Z', uuid});
  assert.equal(r.order.number, 'OS-2026-00002'); // número de uma OS já emitida, reusado
});

test('C-03c sequência não numérica zera o contador e reemite OS-...-00001', () => {
  let db = freshDb();
  const first = saveReception(db, intake({plate: 'ABC1D23'}), {now: '2026-11-09T13:00:00.000Z', uuid});
  db = first.db;
  // sequence corrompida/ausente, como num lote legado importado sem o campo
  delete db.nextWorkOrderNumber;
  db.workOrders.find(o => o.id === first.order.id).sequence = 'OS-2026-00001';
  normalizeReception(db);
  assert.equal(db.nextWorkOrderNumber, 0);
  const r = saveReception(db, intake({plate: 'XYZ4K56'}), {now: '2026-11-09T13:00:00.000Z', uuid});
  assert.equal(r.order.number, 'OS-2026-00001'); // colide com a OS preservada
  assert.equal(r.db.workOrders.filter(o => o.number === 'OS-2026-00001').length, 2);
});

test('C-04 não existe verificação de unicidade do número: duas origens geram OS-2026-00001 colidente', () => {
  const a = saveReception(freshDb(), intake({plate: 'ABC1D23'}), {now: '2026-11-09T13:00:00.000Z', uuid});
  const b = saveReception(freshDb(), intake({plate: 'XYZ4K56'}), {now: '2026-11-09T13:00:00.000Z', uuid});
  assert.equal(a.order.number, b.order.number);
  assert.notEqual(a.order.id, b.order.id);
  // merge dos dois conjuntos: dois registros distintos com o mesmo número, nenhum erro
  const merged = freshDb();
  merged.workOrders = [a.order, b.order];
  merged.vehicles = [a.vehicle, b.vehicle];
  normalizeReception(merged);
  assert.equal(merged.workOrders.filter(o => o.number === 'OS-2026-00001').length, 2);
});

test('C-05 nenhum campo de tenant é gravado em OS, veículo ou cliente', () => {
  const r = saveReception(freshDb(), intake(), {now: '2026-11-09T13:00:00.000Z', uuid});
  for (const obj of [r.order, r.vehicle, r.client]) {
    assert.ok(!Object.keys(obj).some(k => /tenant|org|workshop|oficina/i.test(k)),
      'chaves: ' + Object.keys(obj).join(','));
  }
});

test('C-06 instante declarado e instante de gravação coexistem, mas AMBOS vêm do relógio do cliente', () => {
  const r = saveReception(freshDb(), intake({enteredLocal: '2026-11-09T08:30'}), {now: '2026-11-09T13:00:00.000Z', uuid});
  assert.equal(r.order.enteredAt, '2026-11-09T11:30:00.000Z'); // declarado, -03:00
  assert.equal(r.order.createdAt, '2026-11-09T13:00:00.000Z'); // "now" injetado, não autenticado
  assert.notEqual(r.order.enteredAt, r.order.createdAt);
});

test('C-07 um veículo NOVO por entrada: duas visitas da mesma placa criam dois cadastros (AUD-06)', () => {
  let db = freshDb();
  const first = saveReception(db, intake({plate: 'ABC1D23'}), {now: '2026-11-09T13:00:00.000Z', uuid});
  db = first.db;
  db.vehicles.find(v => v.id === first.vehicle.id).status = 'Entregue';
  const second = saveReception(db, intake({plate: 'ABC1D23'}), {now: '2026-11-10T13:00:00.000Z', uuid});
  assert.notEqual(second.vehicle.id, first.vehicle.id);
  assert.equal(second.db.vehicles.filter(v => v.plate === 'ABC1D23').length, 2);
});

test('C-08 o nome do cliente é reescrito em TODOS os veículos dele; o snapshot da OS é preservado', () => {
  let db = freshDb();
  const first = saveReception(db, intake({plate: 'ABC1D23', name: 'Nome Antigo'}), {now: '2026-11-09T13:00:00.000Z', uuid});
  db = first.db;
  const clientId = first.client.id;
  const second = saveReception(db, intake({plate: 'XYZ4K56', clientId, name: 'Nome Novo'}), {now: '2026-11-10T13:00:00.000Z', uuid});
  db = second.db;
  assert.equal(db.vehicles.find(v => v.id === first.vehicle.id).client, 'Nome Novo'); // reescrito
  assert.equal(db.workOrders.find(o => o.id === first.order.id).clientSnapshot.name, 'Nome Antigo'); // preservado
});
