// Fatia F-01 — rotas HTTP do núcleo. Testes escritos ANTES (P2).
//
// Liga o repositório ao contrato 07 já corrigido (D-02, D-03, D-04, cancelled).
// Usa Request/Response nativos: roda sem dependência e sem servidor.
//
// O teste central aqui é F01-T03: cabeçalho de identidade enviado pelo cliente
// NÃO vale. É a correção de D-10 na borda — hoje `app/chatgpt-auth.ts` e
// `lib/olp-vault.mjs` confiam em `oai-authenticated-user-id` sem validar nada.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {criarBancoDeTeste, semearDuasContas} from './apoio/d1-sqlite.mjs';
import {criarRepositorio} from '../lib/core/repositorio.mjs';
import {criarRoteadorCore} from '../lib/core/rotas.mjs';

const AGORA = '2026-11-09T12:00:00.000Z';
const BASE = 'https://garage.example';

function montar({identidade = 'user-A'} = {}) {
  const {db, sqlite, fechar} = criarBancoDeTeste();
  const contas = semearDuasContas(sqlite, AGORA);
  const repo = criarRepositorio(db);
  const roteador = criarRoteadorCore({
    repo,
    // Em produção isto vem da sessão do Auth.js (ADR-011). Aqui é injetado:
    // o ponto é que a identidade NUNCA sai de cabeçalho da requisição.
    resolverIdentidade: async () => (identidade ? {usuarioId: identidade} : null),
    agora: () => AGORA,
  });
  return {roteador, sqlite, contas, fechar};
}

const pedir = (roteador, caminho, {metodo = 'GET', tenant, chave, ifMatch, corpo, cabecalhos = {}} = {}) => {
  const h = new Headers(cabecalhos);
  if (tenant) h.set('X-Tenant-Id', tenant);
  if (chave) h.set('Idempotency-Key', chave);
  if (ifMatch) h.set('If-Match', ifMatch);
  if (corpo !== undefined) h.set('Content-Type', 'application/json');
  return roteador(new Request(BASE + caminho, {
    method: metodo, headers: h,
    body: corpo === undefined ? undefined : JSON.stringify(corpo),
  }));
};

const criacao = (c, over = {}) => ({
  clientId: c.clienteId, vehicleId: c.veiculoId, plate: 'ABC1D23', type: 'OFI',
  complaint: 'Ruído na suspensão dianteira', keysReceived: 1,
  reportedReceivedAt: '2026-11-09T09:00:00.000Z', ...over,
});

test('R-01 sem identidade é 401, e o corpo não revela nada do recurso', async () => {
  const {roteador, contas, fechar} = montar({identidade: null});
  try {
    const r = await pedir(roteador, '/v1/work-orders', {
      metodo: 'POST', tenant: contas.A.contaId, chave: 'k-'.padEnd(20, '1'),
      corpo: criacao(contas.A),
    });
    assert.equal(r.status, 401);
    const j = await r.json();
    assert.ok(j.code || j.error);
  } finally {
    fechar();
  }
});

test('F01-T03 cabeçalho de identidade do cliente é IGNORADO e removido', async () => {
  // Sem sessão, mas forjando exatamente os cabeçalhos que a hospedagem injeta
  // hoje. Se isto passar a 201, D-10 foi reintroduzido na borda nova.
  const {roteador, contas, fechar} = montar({identidade: null});
  try {
    const r = await pedir(roteador, '/v1/work-orders', {
      metodo: 'POST', tenant: contas.A.contaId, chave: 'k-'.padEnd(20, '2'),
      corpo: criacao(contas.A),
      cabecalhos: {
        'oai-authenticated-user-id': 'user-A',
        'oai-authenticated-user-email': 'a@exemplo.test',
      },
    });
    assert.equal(r.status, 401, 'cabeçalho forjado foi aceito como identidade');
  } finally {
    fechar();
  }
});

test('F01-T02 X-Tenant-Id de conta sem membership é 403, não 404 nem 201', async () => {
  const {roteador, contas, fechar} = montar({identidade: 'user-A'});
  try {
    const r = await pedir(roteador, '/v1/work-orders-list', {tenant: contas.B.contaId});
    assert.equal(r.status, 403);
  } finally {
    fechar();
  }
});

test('R-02 X-Tenant-Id ausente é 400', async () => {
  const {roteador, fechar} = montar();
  try {
    assert.equal((await pedir(roteador, '/v1/work-orders-list')).status, 400);
  } finally {
    fechar();
  }
});

test('R-03 criação devolve 201 com número, e Idempotency-Key é obrigatória', async () => {
  const {roteador, contas, fechar} = montar();
  try {
    const semChave = await pedir(roteador, '/v1/work-orders', {
      metodo: 'POST', tenant: contas.A.contaId, corpo: criacao(contas.A),
    });
    assert.equal(semChave.status, 400);

    const r = await pedir(roteador, '/v1/work-orders', {
      metodo: 'POST', tenant: contas.A.contaId, chave: 'chave-criacao-0001',
      corpo: criacao(contas.A),
    });
    assert.equal(r.status, 201);
    const j = await r.json();
    assert.equal(j.number, 'OFI202600001');
    assert.equal(j.type, 'OFI');
    assert.equal(j.status, 'open');
    assert.ok(j.visitId && j.id && j.etag);
    // AUD-04: os dois instantes vêm separados na leitura
    assert.equal(j.reportedReceivedAt, '2026-11-09T09:00:00.000Z');
    assert.equal(j.serverReceivedAt, AGORA);
  } finally {
    fechar();
  }
});

test('F01-T06 replay com a mesma chave e mesmo corpo cria UMA OS e repete a resposta', async () => {
  const {roteador, sqlite, contas, fechar} = montar();
  try {
    const opts = {
      metodo: 'POST', tenant: contas.A.contaId, chave: 'chave-replay-000001',
      corpo: criacao(contas.A),
    };
    const a = await pedir(roteador, '/v1/work-orders', opts);
    const b = await pedir(roteador, '/v1/work-orders', opts);

    assert.equal(a.status, 201);
    assert.equal(b.status, 201);
    assert.deepEqual(await a.json(), await b.json(), 'o replay devolveu resultado diferente');
    const n = sqlite.prepare('SELECT COUNT(*) c FROM ordem_servico').get().c;
    assert.equal(n, 1, 'o replay criou uma segunda OS');
  } finally {
    fechar();
  }
});

test('F01-T07 mesma chave com corpo diferente é 409 e NÃO grava nada', async () => {
  const {roteador, sqlite, contas, fechar} = montar();
  try {
    const chave = 'chave-conflito-0001';
    await pedir(roteador, '/v1/work-orders', {
      metodo: 'POST', tenant: contas.A.contaId, chave, corpo: criacao(contas.A),
    });
    const r = await pedir(roteador, '/v1/work-orders', {
      metodo: 'POST', tenant: contas.A.contaId, chave,
      corpo: criacao(contas.A, {complaint: 'Outra reclamação totalmente diferente'}),
    });
    assert.equal(r.status, 409);
    assert.equal(sqlite.prepare('SELECT COUNT(*) c FROM ordem_servico').get().c, 1);
  } finally {
    fechar();
  }
});

test('R-04 a chave de idempotência é por conta: a mesma string não vaza entre contas', async () => {
  const {db, sqlite, fechar: f2} = criarBancoDeTeste();
  try {
    const contas = semearDuasContas(sqlite, AGORA);
    const repo = criarRepositorio(db);
    let quem = 'user-A';
    const rot = criarRoteadorCore({
      repo, resolverIdentidade: async () => ({usuarioId: quem}), agora: () => AGORA,
    });
    const chave = 'chave-compartilhada-01';
    const a = await pedir(rot, '/v1/work-orders', {
      metodo: 'POST', tenant: contas.A.contaId, chave, corpo: criacao(contas.A),
    });
    quem = 'user-B';
    const b = await pedir(rot, '/v1/work-orders', {
      metodo: 'POST', tenant: contas.B.contaId, chave, corpo: criacao(contas.B),
    });
    assert.equal(a.status, 201);
    assert.equal(b.status, 201, 'a chave de outra conta bloqueou a criação');
    assert.equal(sqlite.prepare('SELECT COUNT(*) c FROM ordem_servico').get().c, 2);
  } finally {
    f2();
  }
});

test('F01-T01 GET de OS de outra conta é 404, igual a inexistente', async () => {
  const {roteador, contas, fechar} = montar({identidade: 'user-B'});
  try {
    const criada = await (await pedir(roteador, '/v1/work-orders', {
      metodo: 'POST', tenant: contas.B.contaId, chave: 'chave-da-conta-b01',
      corpo: criacao(contas.B),
    })).json();

    // agora como user-A, pedindo a OS da conta B
    const {db, sqlite, fechar: f2} = criarBancoDeTeste();
    try {
      semearDuasContas(sqlite, AGORA);
      const rot = criarRoteadorCore({
        repo: criarRepositorio(db),
        resolverIdentidade: async () => ({usuarioId: 'user-A'}), agora: () => AGORA,
      });
      const alheia = await pedir(rot, `/v1/work-orders/${criada.id}`, {tenant: 'conta-A'});
      const nunca = await pedir(rot, '/v1/work-orders/00000000-0000-4000-8000-000000000000', {tenant: 'conta-A'});
      assert.equal(alheia.status, 404);
      assert.equal(nunca.status, 404);
      assert.deepEqual(await alheia.json(), await nunca.json(), 'as respostas diferem e revelam existência');
    } finally {
      f2();
    }
  } finally {
    fechar();
  }
});

test('D-02 comando sem If-Match é 428; com If-Match divergente é 412', async () => {
  const {roteador, contas, fechar} = montar();
  try {
    const os = await (await pedir(roteador, '/v1/work-orders', {
      metodo: 'POST', tenant: contas.A.contaId, chave: 'chave-comando-0001',
      corpo: criacao(contas.A),
    })).json();

    const sem = await pedir(roteador, `/v1/work-orders/${os.id}/commands`, {
      metodo: 'POST', tenant: contas.A.contaId, chave: 'chave-cmd-sem-ifm1',
      corpo: {command: 'ConfirmRepair'},
    });
    assert.equal(sem.status, 428);

    const divergente = await pedir(roteador, `/v1/work-orders/${os.id}/commands`, {
      metodo: 'POST', tenant: contas.A.contaId, chave: 'chave-cmd-divergen1',
      ifMatch: '"99"', corpo: {command: 'ConfirmRepair'},
    });
    assert.equal(divergente.status, 412);

    const ok = await pedir(roteador, `/v1/work-orders/${os.id}/commands`, {
      metodo: 'POST', tenant: contas.A.contaId, chave: 'chave-cmd-ok000001',
      ifMatch: os.etag, corpo: {command: 'ConfirmRepair'},
    });
    assert.equal(ok.status, 200);
    const j = await ok.json();
    assert.equal(j.outcome, 'applied');
  } finally {
    fechar();
  }
});

test('R-05 comando desconhecido é 400 e não altera nada', async () => {
  const {roteador, sqlite, contas, fechar} = montar();
  try {
    const os = await (await pedir(roteador, '/v1/work-orders', {
      metodo: 'POST', tenant: contas.A.contaId, chave: 'chave-cmd-ruim0001',
      corpo: criacao(contas.A),
    })).json();
    const r = await pedir(roteador, `/v1/work-orders/${os.id}/commands`, {
      metodo: 'POST', tenant: contas.A.contaId, chave: 'chave-cmd-ruim0002',
      ifMatch: os.etag, corpo: {command: 'DropDatabase'},
    });
    assert.equal(r.status, 400);
    assert.equal(sqlite.prepare('SELECT revisao FROM ordem_servico WHERE id = ?').get(os.id).revisao, 1);
  } finally {
    fechar();
  }
});

test('R-06 GET /v1/me/tenants não aceita X-Tenant-Id e lista só o membership real', async () => {
  const {roteador, fechar} = montar({identidade: 'user-A'});
  try {
    const r = await pedir(roteador, '/v1/me/tenants');
    assert.equal(r.status, 200);
    const j = await r.json();
    assert.equal(j.items.length, 1);
    assert.equal(j.items[0].tenantId, 'conta-A');
    assert.equal(j.items[0].role, 'gestor');
  } finally {
    fechar();
  }
});

test('R-07 listagem traz só a conta do ator e aceita filtro de status', async () => {
  const {roteador, contas, fechar} = montar();
  try {
    await pedir(roteador, '/v1/work-orders', {
      metodo: 'POST', tenant: contas.A.contaId, chave: 'chave-lista-000001',
      corpo: criacao(contas.A),
    });
    const r = await pedir(roteador, '/v1/work-orders-list?status=open', {tenant: contas.A.contaId});
    assert.equal(r.status, 200);
    const j = await r.json();
    assert.equal(j.items.length, 1);
    const vazio = await pedir(roteador, '/v1/work-orders-list?status=delivered', {tenant: contas.A.contaId});
    assert.equal((await vazio.json()).items.length, 0);
  } finally {
    fechar();
  }
});

test('R-10 conflito de constraint NÃO vaza nome de tabela nem coluna ao cliente', async () => {
  // Achado em uso real em 10/11/2026: a resposta trazia
  // "D1_ERROR: UNIQUE constraint failed: visita.conta_id, visita.placa:
  // SQLITE_CONSTRAINT" direto para o navegador, desenhando o schema para quem
  // estivesse olhando. O diagnóstico é do servidor; o cliente recebe domínio.
  const {roteador, contas, fechar} = montar();
  try {
    await pedir(roteador, '/v1/work-orders', {
      metodo: 'POST', tenant: contas.A.contaId, chave: 'chave-vazamento-001',
      corpo: criacao(contas.A),
    });
    // segunda visita ativa para a mesma placa: barrada por ux_visita_ativa_placa
    const r = await pedir(roteador, '/v1/work-orders', {
      metodo: 'POST', tenant: contas.A.contaId, chave: 'chave-vazamento-002',
      corpo: criacao(contas.A),
    });
    assert.equal(r.status, 409);

    const corpo = await r.text();
    for (const proibido of [
      'visita.', 'ordem_servico.', 'conta_id', 'SQLITE', 'D1_ERROR',
      'UNIQUE constraint', 'ux_',
    ]) {
      assert.ok(!corpo.includes(proibido), `vazou "${proibido}" ao cliente: ${corpo}`);
    }
    const j = JSON.parse(corpo);
    assert.equal(j.code, 'PLATE_HAS_ACTIVE_VISIT');
    assert.match(j.error, /placa/i, 'a mensagem não diz ao operador o que houve');
  } finally {
    fechar();
  }
});

test('R-08 rota desconhecida é 404 e método errado é 405', async () => {
  const {roteador, contas, fechar} = montar();
  try {
    assert.equal((await pedir(roteador, '/v1/nao-existe', {tenant: contas.A.contaId})).status, 404);
    assert.equal((await pedir(roteador, '/v1/work-orders', {tenant: contas.A.contaId})).status, 405);
  } finally {
    fechar();
  }
});

test('R-09 toda resposta tem no-store e nosniff', async () => {
  const {roteador, fechar} = montar();
  try {
    const r = await pedir(roteador, '/v1/me/tenants');
    assert.equal(r.headers.get('Cache-Control'), 'no-store');
    assert.equal(r.headers.get('X-Content-Type-Options'), 'nosniff');
  } finally {
    fechar();
  }
});
