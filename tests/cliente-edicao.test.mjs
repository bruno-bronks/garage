// Fatia F-01 — `updateClient` (PATCH /v1/clients/{id}). Testes ANTES (P2).
//
// Três coisas que estes testes existem para cobrar, além do caminho feliz:
//
// 1. ISOLAMENTO. Sem RLS no caminho sqlite, o filtro por conta do repositório
//    é a segurança, não a verificação dela (AGENTS.md). U-03 tenta editar
//    cliente alheio pelos dois caminhos possíveis — tenant próprio e tenant
//    alheio — e confere no banco que a linha da outra conta não mudou.
//
// 2. PRECONDIÇÃO. `If-Match` ausente é 428, divergente é 412, e em nenhum dos
//    dois casos a gravação acontece. Sem isso, duas abas se sobrescrevem em
//    silêncio (D-14).
//
// 3. HISTÓRICO. Editar o cadastro NÃO reescreve o retrato da visita
//    (contrato 07, ADR-016). RET-01 grava, edita e confere que a entrada
//    continua dizendo quem trouxe o carro.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {DatabaseSync} from 'node:sqlite';
import {criarBanco, semearContas} from './apoio/banco.mjs';
import {criarRepositorio} from '../lib/core/repositorio.mjs';
import {criarRoteadorCore} from '../lib/core/rotas.mjs';

const AGORA = '2026-11-27T12:00:00.000Z';
const BASE = 'https://garage.example';

async function montar({identidade = 'user-A'} = {}) {
  const banco = await criarBanco();
  const contas = await semearContas(banco, AGORA);
  const repo = criarRepositorio(banco.db);
  const roteador = criarRoteadorCore({
    repo,
    resolverIdentidade: async () => (identidade ? {usuarioId: identidade} : null),
    agora: () => AGORA,
  });
  return {roteador, repo, banco, contas};
}

let contador = 0;
const novaChave = () => `edit-${String(++contador).padStart(4, '0')}-chave-idem`;

function editar(roteador, clienteId, {tenant, corpo, ifMatch = '"1"', chave = novaChave()} = {}) {
  const h = new Headers({'Content-Type': 'application/json'});
  if (tenant) h.set('X-Tenant-Id', tenant);
  if (chave) h.set('Idempotency-Key', chave);
  if (ifMatch) h.set('If-Match', ifMatch);
  return roteador(new Request(`${BASE}/v1/clients/${encodeURIComponent(clienteId)}`, {
    method: 'PATCH', headers: h, body: JSON.stringify(corpo),
  }));
}

const NOVO = {name: 'Cliente Renomeado', phone: '21912345678', email: 'Novo@Exemplo.Test'};

const linhaCliente = (banco, id) =>
  banco.uma('SELECT nome, telefone, email, revisao FROM cliente WHERE id = ?', id);

test('U-01 edição feliz: 200, revisão sobe, e-mail normalizado, ETag nova', async () => {
  const {roteador, contas, banco} = await montar();
  try {
    const r = await editar(roteador, contas.A.clienteId, {tenant: contas.A.contaId, corpo: NOVO});
    assert.equal(r.status, 200, await r.clone().text());
    const v = await r.json();
    assert.equal(v.id, contas.A.clienteId);
    assert.equal(v.name, 'Cliente Renomeado');
    assert.equal(v.phone, '21912345678');
    assert.equal(v.email, 'novo@exemplo.test');
    assert.equal(v.etag, '"2"');
    assert.equal(r.headers.get('ETag'), '"2"');

    const l = await linhaCliente(banco, contas.A.clienteId);
    assert.equal(l.nome, 'Cliente Renomeado');
    assert.equal(Number(l.revisao), 2);
  } finally {
    await banco.fechar();
  }
});

test('U-02 sem If-Match é 428; revisão velha é 412; malformado é 400 — e nada é gravado', async () => {
  const {roteador, contas, banco} = await montar();
  try {
    const sem = await editar(roteador, contas.A.clienteId,
      {tenant: contas.A.contaId, corpo: NOVO, ifMatch: null});
    assert.equal(sem.status, 428);
    assert.equal((await sem.json()).code, 'PRECONDITION_REQUIRED');

    const velha = await editar(roteador, contas.A.clienteId,
      {tenant: contas.A.contaId, corpo: NOVO, ifMatch: '"7"'});
    assert.equal(velha.status, 412);
    assert.equal((await velha.json()).code, 'PRECONDITION_FAILED');

    const torta = await editar(roteador, contas.A.clienteId,
      {tenant: contas.A.contaId, corpo: NOVO, ifMatch: 'qualquer'});
    assert.equal(torta.status, 400);

    const l = await linhaCliente(banco, contas.A.clienteId);
    assert.equal(l.nome, 'Cliente Sintético', 'gravou apesar da precondição recusada');
    assert.equal(Number(l.revisao), 1);
  } finally {
    await banco.fechar();
  }
});

test('U-02b duas edições com a mesma revisão: a segunda é 412, não sobrescrita cega', async () => {
  const {roteador, contas, banco} = await montar();
  try {
    const a = await editar(roteador, contas.A.clienteId,
      {tenant: contas.A.contaId, corpo: NOVO});
    assert.equal(a.status, 200);
    const b = await editar(roteador, contas.A.clienteId,
      {tenant: contas.A.contaId, corpo: {...NOVO, name: 'Outra Aba'}});
    assert.equal(b.status, 412);
    assert.equal((await linhaCliente(banco, contas.A.clienteId)).nome, 'Cliente Renomeado');
  } finally {
    await banco.fechar();
  }
});

test('U-03 ISOLAMENTO: cliente de outra conta não é editável por nenhum caminho', async () => {
  const {roteador, contas, banco} = await montar();
  try {
    // Caminho 1: tenant próprio, id alheio. Mesma resposta de inexistente.
    const r1 = await editar(roteador, contas.B.clienteId, {tenant: contas.A.contaId, corpo: NOVO});
    assert.equal(r1.status, 404, await r1.clone().text());
    const inexistente = await editar(roteador, 'cli-que-nao-existe',
      {tenant: contas.A.contaId, corpo: NOVO});
    assert.equal(inexistente.status, 404);
    assert.deepEqual(await r1.json(), await inexistente.json(),
      'a resposta distingue "de outra conta" de "inexistente"');

    // Caminho 2: tenant alheio. X-Tenant-Id é seleção, não autorização.
    const r2 = await editar(roteador, contas.B.clienteId, {tenant: contas.B.contaId, corpo: NOVO});
    assert.equal(r2.status, 403);

    const l = await linhaCliente(banco, contas.B.clienteId);
    assert.equal(l.nome, 'Cliente Sintético', 'a linha da conta B foi alterada');
    assert.equal(Number(l.revisao), 1);
    const aud = await banco.todas('SELECT acao FROM auditoria WHERE conta_id = ?', contas.B.contaId);
    assert.equal(aud.length, 0, 'tentativa recusada não pode deixar auditoria na conta alheia');
  } finally {
    await banco.fechar();
  }
});

test('U-03b ISOLAMENTO no repositório: contaId alegado não basta', async () => {
  // A rota não é a única porta: quem chamar o repositório direto com o
  // contaId da outra conta também tem de ser barrado, pelo membership.
  const {repo, contas, banco} = await montar();
  try {
    await assert.rejects(() => repo.atualizarCliente({
      contaId: contas.B.contaId, atorId: contas.A.usuarioId, clienteId: contas.B.clienteId,
      nome: 'x y', telefone: '21912345678', email: null, revisaoEsperada: 1,
      instante: AGORA, requestId: 'req-x',
    }), /autorizad/i);
    assert.equal((await linhaCliente(banco, contas.B.clienteId)).nome, 'Cliente Sintético');
  } finally {
    await banco.fechar();
  }
});

test('U-04 idempotência: mesma chave repete a resposta; corpo ou precondição diferente é 409', async () => {
  const {roteador, contas, banco} = await montar();
  try {
    const chave = novaChave();
    const a = await editar(roteador, contas.A.clienteId, {tenant: contas.A.contaId, corpo: NOVO, chave});
    const b = await editar(roteador, contas.A.clienteId, {tenant: contas.A.contaId, corpo: NOVO, chave});
    assert.equal(a.status, 200);
    assert.equal(b.status, 200);
    assert.deepEqual(await b.json(), await a.json());
    assert.equal(Number((await linhaCliente(banco, contas.A.clienteId)).revisao), 2,
      'o replay gravou uma segunda vez');

    const c = await editar(roteador, contas.A.clienteId,
      {tenant: contas.A.contaId, corpo: {...NOVO, name: 'Outro Nome'}, chave});
    assert.equal(c.status, 409);

    // Mesma chave e mesmo corpo, mas outra precondição: é OUTRA requisição.
    const d = await editar(roteador, contas.A.clienteId,
      {tenant: contas.A.contaId, corpo: NOVO, chave, ifMatch: '"2"'});
    assert.equal(d.status, 409);
    assert.equal(Number((await linhaCliente(banco, contas.A.clienteId)).revisao), 2);
  } finally {
    await banco.fechar();
  }
});

test('U-05 validação: sem chave é 400, corpo inválido é 400, nome vazio é 400', async () => {
  const {roteador, contas, banco} = await montar();
  try {
    const semChave = await editar(roteador, contas.A.clienteId,
      {tenant: contas.A.contaId, corpo: NOVO, chave: null});
    assert.equal(semChave.status, 400);

    const vazio = await editar(roteador, contas.A.clienteId,
      {tenant: contas.A.contaId, corpo: {...NOVO, name: '   '}});
    assert.equal(vazio.status, 400);

    const h = new Headers({
      'X-Tenant-Id': contas.A.contaId, 'Idempotency-Key': novaChave(), 'If-Match': '"1"',
    });
    const quebrado = await roteador(new Request(`${BASE}/v1/clients/${contas.A.clienteId}`,
      {method: 'PATCH', headers: h, body: '{nao e json'}));
    assert.equal(quebrado.status, 400);

    assert.equal(Number((await linhaCliente(banco, contas.A.clienteId)).revisao), 1);
  } finally {
    await banco.fechar();
  }
});

test('U-06 auditoria da edição: ator, revisão nova, nenhum dado pessoal', async () => {
  const {roteador, contas, banco} = await montar();
  try {
    await editar(roteador, contas.A.clienteId, {tenant: contas.A.contaId, corpo: NOVO});
    const linhas = await banco.todas(
      "SELECT * FROM auditoria WHERE conta_id = ? AND acao = 'cliente.atualizar'", contas.A.contaId);
    assert.equal(linhas.length, 1);
    assert.equal(linhas[0].ator_id, contas.A.usuarioId);
    assert.equal(Number(linhas[0].revisao), 2);
    const texto = JSON.stringify(linhas[0]);
    for (const proibido of ['Cliente Renomeado', '21912345678', 'novo@exemplo.test', 'Cliente Sintético']) {
      assert.ok(!texto.includes(proibido), `auditoria vazou dado pessoal: ${proibido}`);
    }
  } finally {
    await banco.fechar();
  }
});

test('U-07 ClientView volta a ter etag: na criação ("1") e na listagem', async () => {
  const {roteador, contas, banco} = await montar();
  try {
    const h = new Headers({
      'X-Tenant-Id': contas.A.contaId, 'Idempotency-Key': novaChave(),
      'Content-Type': 'application/json',
    });
    const criado = await roteador(new Request(`${BASE}/v1/clients`, {
      method: 'POST', headers: h,
      body: JSON.stringify({name: 'Marina Prado', phone: '21998877665'}),
    }));
    assert.equal(criado.status, 201);
    assert.equal((await criado.json()).etag, '"1"');

    await editar(roteador, contas.A.clienteId, {tenant: contas.A.contaId, corpo: NOVO});
    const lista = await roteador(new Request(`${BASE}/v1/clients`,
      {headers: {'X-Tenant-Id': contas.A.contaId}}));
    const {items} = await lista.json();
    const editado = items.find(c => c.id === contas.A.clienteId);
    assert.equal(editado.etag, '"2"');
  } finally {
    await banco.fechar();
  }
});

test('U-08 método errado em /v1/clients/{id} é 405, sem identidade é 401', async () => {
  const {roteador, contas, banco} = await montar();
  try {
    const r = await roteador(new Request(`${BASE}/v1/clients/${contas.A.clienteId}`,
      {method: 'DELETE', headers: {'X-Tenant-Id': contas.A.contaId}}));
    assert.equal(r.status, 405);
  } finally {
    await banco.fechar();
  }
  const anon = await montar({identidade: null});
  try {
    const r = await editar(anon.roteador, anon.contas.A.clienteId,
      {tenant: anon.contas.A.contaId, corpo: NOVO});
    assert.equal(r.status, 401);
    assert.equal(Number((await linhaCliente(anon.banco, anon.contas.A.clienteId)).revisao), 1);
  } finally {
    await anon.banco.fechar();
  }
});

test('RET-01 editar o cliente NÃO reescreve o retrato da visita já aberta', async () => {
  const {roteador, repo, contas, banco} = await montar();
  try {
    const antes = await repo.abrirVisitaComOS({
      contaId: contas.A.contaId, atorId: contas.A.usuarioId,
      clienteId: contas.A.clienteId, veiculoId: contas.A.veiculoId, placa: 'ABC1D23',
      tipo: 'OFI', reclamacao: 'Ruído', chaves: 1,
      entradaDeclarada: AGORA, instanteServidor: AGORA, requestId: 'req-ret-1',
    });
    const r = await editar(roteador, contas.A.clienteId, {tenant: contas.A.contaId, corpo: NOVO});
    assert.equal(r.status, 200);

    const v = await banco.uma('SELECT cliente_nome, cliente_telefone FROM visita WHERE id = ?',
      antes.visitaId);
    assert.equal(v.cliente_nome, 'Cliente Sintético', 'o histórico foi reescrito pela edição');
    assert.equal(v.cliente_telefone, '11987654321');
  } finally {
    await banco.fechar();
  }
});

test('RET-02 visita aberta depois da edição leva o cadastro novo', async () => {
  const {roteador, repo, contas, banco} = await montar();
  try {
    await editar(roteador, contas.A.clienteId, {tenant: contas.A.contaId, corpo: NOVO});
    const depois = await repo.abrirVisitaComOS({
      contaId: contas.A.contaId, atorId: contas.A.usuarioId,
      clienteId: contas.A.clienteId, veiculoId: contas.A.veiculoId, placa: 'ABC1D23',
      tipo: 'OFI', reclamacao: 'Ruído', chaves: 1,
      entradaDeclarada: AGORA, instanteServidor: AGORA, requestId: 'req-ret-2',
    });
    const v = await banco.uma('SELECT cliente_nome, cliente_telefone FROM visita WHERE id = ?',
      depois.visitaId);
    assert.equal(v.cliente_nome, 'Cliente Renomeado');
    assert.equal(v.cliente_telefone, '21912345678');
  } finally {
    await banco.fechar();
  }
});

test('MIG-05 o backfill dá retrato às visitas que já existiam antes da migration', () => {
  // Reproduz a produção de hoje: schema até 0004, uma visita gravada, e só
  // então a 0005. Sem o backfill, a visita existente ficaria sem retrato e a
  // promessa do contrato valeria só para o futuro.
  const arq = n => fileURLToPath(new URL(`../drizzle/${n}`, import.meta.url));
  const s = new DatabaseSync(':memory:');
  try {
    for (const n of ['0001_core_f01.sql', '0002_idempotencia.sql', '0003_sessao.sql', '0004_recepcao.sql']) {
      s.exec(readFileSync(arq(n), 'utf8'));
    }
    s.exec(`
      INSERT INTO conta(id,nome,criado_em) VALUES('c1','Oficina','${AGORA}');
      INSERT INTO cliente(id,conta_id,nome,telefone,criado_em,atualizado_em)
        VALUES('cl1','c1','Quem Trouxe','21900000000','${AGORA}','${AGORA}');
      INSERT INTO veiculo(id,conta_id,cliente_id,placa,marca,modelo,cor,ano,km,criado_em)
        VALUES('v1','c1','cl1','AVC3E33','VW','Gol','Branco',2015,1,'${AGORA}');
      INSERT INTO visita(id,conta_id,filial_id,cliente_id,veiculo_id,placa,entrada_declarada,entrada_servidor)
        VALUES('vi1','c1',NULL,'cl1','v1','AVC3E33','${AGORA}','${AGORA}');
    `);
    s.exec(readFileSync(arq('0005_cliente_revisao_e_retrato.sql'), 'utf8'));

    const v = s.prepare('SELECT cliente_nome, cliente_telefone FROM visita WHERE id = ?').get('vi1');
    assert.equal(v.cliente_nome, 'Quem Trouxe');
    assert.equal(v.cliente_telefone, '21900000000');
    assert.equal(s.prepare('SELECT revisao FROM cliente WHERE id = ?').get('cl1').revisao, 1);
  } finally {
    s.close();
  }
});
