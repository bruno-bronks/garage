// ADR-017 — regras da tela de recepção em modo servidor. Funções puras: a
// manipulação do DOM não é testável sem navegador, a DECISÃO é.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {
  veiculosDoCliente, sugestaoPorPlaca, ultimaKm, avisoDeKm, textosDoModo,
} from '../public/recepcao-servidor.mjs';

const VISTA = {
  vehicles: [
    {id: 'v1', clientId: 'c1', plate: 'XYZ9K88', km: 40000, origem: 'core'},
    {id: 'v2', clientId: 'c1', plate: 'AAA1B22', km: 10, origem: 'core'},
    {id: 'v3', clientId: 'c2', plate: 'BBB2C33', km: 5, origem: 'core'},
  ],
  workOrders: [
    {id: 'o1', vehicleId: 'v1', km: 43000},
    {id: 'o2', vehicleId: 'v1', km: 42000},
  ],
};

test('RS-01 o seletor mostra só os veículos do cliente escolhido', () => {
  assert.deepEqual(veiculosDoCliente(VISTA, 'c1').map(v => v.id), ['v1', 'v2']);
  assert.deepEqual(veiculosDoCliente(VISTA, ''), []);
});

test('RS-02 placa digitada que já existe é OFERECIDA, nunca aplicada sozinha', () => {
  assert.equal(sugestaoPorPlaca(VISTA, 'xyz-9k88', '')?.id, 'v1', 'normaliza a placa');
  // Veículo de outro cliente também é oferecido (Q2): a visita registra quem trouxe.
  assert.equal(sugestaoPorPlaca(VISTA, 'BBB2C33', '')?.id, 'v3');
  assert.equal(sugestaoPorPlaca(VISTA, 'XYZ9K88', 'v1'), null, 'já escolhido: nada a sugerir');
  assert.equal(sugestaoPorPlaca(VISTA, 'ZZZ0Z00', ''), null);
});

test('RS-03 km menor que a última conhecida avisa, sem bloquear (Q3)', () => {
  assert.equal(ultimaKm(VISTA, 'v1'), 43000, 'a última é a maior entre visitas e cadastro');
  assert.match(avisoDeKm(VISTA, 'v1', 41000), /43\.000/);
  assert.equal(avisoDeKm(VISTA, 'v1', 43000), null);
  assert.equal(avisoDeKm(VISTA, 'v1', ''), null);
  assert.equal(avisoDeKm(VISTA, '', 1), null);
});

test('RS-04 os textos fixos dizem onde o dado é gravado', () => {
  assert.match(textosDoModo(true).rodape, /servidor/i);
  assert.ok(!/navegador/i.test(textosDoModo(true).rodape + textosDoModo(true).aviso));
  assert.match(textosDoModo(false).rodape, /navegador/i);
});

test('RS-05 as ações oferecidas dependem do estado da OS e do papel; o servidor decide de novo', async () => {
  const {acoesDaOS} = await import('../public/recepcao-servidor.mjs');
  const aberta = {origem: 'core', status: 'open', repairConfirmedAt: null};
  const confirmada = {...aberta, repairConfirmedAt: '2026-11-30T10:00:00.000Z'};
  assert.deepEqual(acoesDaOS(aberta, 'gestor'), ['confirmar', 'cancelar']);
  assert.deepEqual(acoesDaOS(aberta, 'revisor'), ['confirmar']);
  assert.deepEqual(acoesDaOS(confirmada, 'gestor'), ['entregar', 'cancelar']);
  assert.deepEqual(acoesDaOS(confirmada, 'revisor'), []);
  for (const status of ['delivered', 'cancelled']) {
    assert.deepEqual(acoesDaOS({...confirmada, status}, 'gestor'), [], status);
  }
  assert.deepEqual(acoesDaOS({...aberta, origem: undefined}, 'gestor'), [], 'OS local não usa comandos do servidor');
  assert.deepEqual(acoesDaOS(aberta, null), [], 'sem papel conhecido, nada é oferecido');
});
