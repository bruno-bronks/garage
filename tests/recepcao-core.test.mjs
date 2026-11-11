// Fatia F-01 — cadastro de cliente e veículo pelo Core. Testes ANTES (P2).
//
// POR QUE ESTE ARQUIVO EXISTE: `abrirVisitaComOS` exige `clienteId` e
// `veiculoId` que já pertençam à conta. Na tela de recepção, o atendente digita
// o cliente e o veículo no mesmo formulário da entrada — não existe cadastro
// prévio. Sem estas rotas, a tela não tem como falar com o Core, e a fatia
// ficaria "pronta" sem nunca ter sido ligada em nada.
//
// O que estes testes cobram, além do caminho feliz: que id de outra conta não
// atravesse, e que os campos que a tela já grava hoje (recebido por,
// combustível, observações, representação 3D) cheguem inteiros ao banco — se
// se perderem, a migração apaga informação que a oficina usa.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {criarBanco, semearContas} from './apoio/banco.mjs';
import {criarRepositorio} from '../lib/core/repositorio.mjs';
import {criarRoteadorCore} from '../lib/core/rotas.mjs';

const AGORA = '2026-11-10T12:00:00.000Z';
const BASE = 'https://garage.example';

async function montar({identidade = 'user-A'} = {}) {
  const banco = await criarBanco();
  const {db} = banco;
  const contas = await semearContas(banco, AGORA);
  const repo = criarRepositorio(db);
  const roteador = criarRoteadorCore({
    repo,
    resolverIdentidade: async () => (identidade ? {usuarioId: identidade} : null),
    agora: () => AGORA,
  });
  return {roteador, repo, banco, contas};
}

let contador = 0;
const chave = () => `recep-${String(++contador).padStart(4, '0')}-chave-idem`;

const pedir = (roteador, caminho, {metodo = 'GET', tenant, corpo, comChave = true} = {}) => {
  const h = new Headers();
  if (tenant) h.set('X-Tenant-Id', tenant);
  if (comChave && metodo === 'POST') h.set('Idempotency-Key', chave());
  if (corpo !== undefined) h.set('Content-Type', 'application/json');
  return roteador(new Request(BASE + caminho, {
    method: metodo, headers: h,
    body: corpo === undefined ? undefined : JSON.stringify(corpo),
  }));
};

const CLIENTE = {name: 'Marina Prado', phone: '21998877665', email: 'Marina@Exemplo.Test'};
const VEICULO = {
  plate: 'XYZ9K88', brand: 'Fiat', model: 'Argo Trekking', color: 'Grafite',
  year: 2022, km: 41230, modelRefId: 'hatch-compacto',
};

test('C-01 cria cliente e veículo, e o e-mail é normalizado', async () => {
  const {roteador, contas, banco} = await montar();
  try {
    const rc = await pedir(roteador, '/v1/clients', {
      metodo: 'POST', tenant: contas.A.contaId, corpo: CLIENTE,
    });
    assert.equal(rc.status, 201, await rc.clone().text());
    const cliente = await rc.json();
    assert.ok(cliente.id);
    assert.equal(cliente.name, 'Marina Prado');

    const rv = await pedir(roteador, '/v1/vehicles', {
      metodo: 'POST', tenant: contas.A.contaId, corpo: {...VEICULO, clientId: cliente.id},
    });
    assert.equal(rv.status, 201, await rv.clone().text());
    const veiculo = await rv.json();
    assert.equal(veiculo.clientId, cliente.id);
    assert.equal(veiculo.modelRefId, 'hatch-compacto');

    const linha = await banco.uma('SELECT * FROM cliente WHERE id = ?', cliente.id);
    // Minúsculas no banco: e-mail é chave de correlação, e "Marina@" e
    // "marina@" são a mesma caixa postal.
    assert.equal(linha.email, 'marina@exemplo.test');
    assert.equal(linha.conta_id, contas.A.contaId);
  } finally {
    await banco.fechar();
  }
});

test('C-02 veículo não pode apontar para cliente de outra conta', async () => {
  // Sem esta guarda, conhecer o uuid alheio bastaria para pendurar um veículo
  // na conta errada — e a partir daí a visita e a OS seguiriam o mesmo caminho.
  const {roteador, contas, banco} = await montar();
  try {
    const r = await pedir(roteador, '/v1/vehicles', {
      metodo: 'POST', tenant: contas.A.contaId,
      corpo: {...VEICULO, clientId: contas.B.clienteId},
    });
    assert.equal(r.status, 404, await r.clone().text());
  } finally {
    await banco.fechar();
  }
});

test('C-03 listagem só devolve o cadastro da conta do ator', async () => {
  const {roteador, contas, banco} = await montar();
  try {
    await pedir(roteador, '/v1/clients', {metodo: 'POST', tenant: contas.A.contaId, corpo: CLIENTE});
    const r = await pedir(roteador, '/v1/clients', {tenant: contas.A.contaId});
    const {items} = await r.json();
    // O seed já põe um cliente sintético em cada conta.
    assert.equal(items.length, 2);
    assert.ok(!items.some(c => c.id === contas.B.clienteId), 'vazou cliente da outra conta');

    const alheia = await pedir(roteador, '/v1/clients', {tenant: contas.B.contaId});
    assert.equal(alheia.status, 403);
  } finally {
    await banco.fechar();
  }
});

test('C-04 campos da recepção chegam inteiros ao banco', async () => {
  // Regressão que a migração não pode causar: a tela atual grava quem recebeu,
  // combustível e observações. Se o Core não carregar isso, ligar a tela nele
  // apaga dado que a oficina já tem.
  const {roteador, contas, banco} = await montar();
  try {
    const r = await pedir(roteador, '/v1/work-orders', {
      metodo: 'POST', tenant: contas.A.contaId,
      corpo: {
        clientId: contas.A.clienteId, vehicleId: contas.A.veiculoId, plate: 'ABC1D23',
        type: 'OFI', complaint: 'Barulho ao frear a frio', keysReceived: 2,
        belongings: 'Estepe e macaco', reportedReceivedAt: '2026-11-10T09:00:00.000Z',
        receivedBy: 'Rogério da recepção', fuel: '1/2',
        notes: 'Risco no para-lama direito, já existente na entrada',
      },
    });
    assert.equal(r.status, 201, await r.clone().text());
    const os = await r.json();
    assert.equal(os.receivedBy, 'Rogério da recepção');
    assert.equal(os.fuel, '1/2');

    const linha = await banco.uma('SELECT * FROM ordem_servico WHERE id = ?', os.id);
    assert.equal(linha.recebido_por, 'Rogério da recepção');
    assert.equal(linha.combustivel, '1/2');
    assert.match(linha.observacoes, /para-lama direito/);
  } finally {
    await banco.fechar();
  }
});

test('C-05 cadastro exige tenant, identidade e campos mínimos', async () => {
  const {roteador, contas, banco} = await montar();
  try {
    const semTenant = await pedir(roteador, '/v1/clients', {metodo: 'POST', corpo: CLIENTE});
    assert.equal(semTenant.status, 400);

    const semNome = await pedir(roteador, '/v1/clients', {
      metodo: 'POST', tenant: contas.A.contaId, corpo: {phone: '21998877665'},
    });
    assert.equal(semNome.status, 400);

    const semChave = await pedir(roteador, '/v1/clients', {
      metodo: 'POST', tenant: contas.A.contaId, corpo: CLIENTE, comChave: false,
    });
    assert.equal(semChave.status, 400);
  } finally {
    await banco.fechar();
  }
});

test('C-06 sem identidade nenhum cadastro é criado', async () => {
  const {roteador, contas, banco} = await montar({identidade: null});
  try {
    const r = await pedir(roteador, '/v1/clients', {
      metodo: 'POST', tenant: contas.A.contaId, corpo: CLIENTE,
    });
    assert.equal(r.status, 401);
    assert.equal((await banco.uma('SELECT COUNT(*) c FROM cliente')).c, 2, 'gravou sem identidade');
  } finally {
    await banco.fechar();
  }
});
