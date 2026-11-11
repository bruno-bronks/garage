// OB-34 — entrada de produção em Node. Testes ANTES (P2).
//
// `adr/ADR-015`. Junta o que já existe: a ponte `node:http` (OB-33), o
// adaptador PostgreSQL (OB-25) e o roteador do núcleo, que não muda.
//
// O PONTO DIFÍCIL NÃO É O POOL. É **QUANDO** `app.conta_id` é definido.
//
// O RLS filtra por `app.conta_id`. Se ele fosse definido a partir do
// `X-Tenant-Id` que o cliente mandou, o banco passaria a liberar exatamente a
// conta que o atacante escolhesse — a proteção ficaria invertida, e OB-28
// falharia sem ninguém notar, porque os testes de aplicação continuariam
// verdes (o filtro da aplicação ainda estaria lá).
//
// A única fonte legítima é o membership JÁ CONFIRMADO no banco. Quem sabe que
// ele foi confirmado é `resolverMembership`, dentro do repositório — por isso
// o gancho mora lá, e não na rota.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {criarBanco, semearContas} from './apoio/banco.mjs';
import {criarRepositorio} from '../lib/core/repositorio.mjs';
import {criarAplicacao} from '../lib/servidor/aplicacao.mjs';

const AGORA = '2026-11-11T12:00:00.000Z';

test('AP-01 (OB-34) a conta do RLS só é definida DEPOIS do membership confirmar', async () => {
  const banco = await criarBanco();
  try {
    const contas = await semearContas(banco, AGORA);
    const ordem = [];
    const repo = criarRepositorio(banco.db, {
      aoConfirmarConta: contaId => { ordem.push(`conta:${contaId}`); },
    });

    ordem.push('antes');
    await repo.listarOS({contaId: contas.A.contaId, atorId: contas.A.usuarioId});

    assert.deepEqual(ordem, ['antes', 'conta:conta-A'],
      'o escopo foi definido fora do momento em que o membership confirma');
  } finally {
    await banco.fechar();
  }
});

test('AP-02 (OB-34) membership negado NUNCA define a conta do RLS', async () => {
  // Este é o teste que importa. user-B pede dado da conta-A: a alegação é
  // dele, a autorização não. Se o escopo fosse definido antes da checagem, o
  // RLS estaria aberto para a conta-A no momento exato do ataque.
  const banco = await criarBanco();
  try {
    const contas = await semearContas(banco, AGORA);
    const definidas = [];
    const repo = criarRepositorio(banco.db, {
      aoConfirmarConta: contaId => { definidas.push(contaId); },
    });

    await assert.rejects(
      () => repo.listarOS({contaId: contas.A.contaId, atorId: contas.B.usuarioId}),
      /autoriza/i,
    );
    assert.deepEqual(definidas, [],
      'definiu o escopo do RLS para uma conta que o ator NÃO tem membership');
  } finally {
    await banco.fechar();
  }
});

test('AP-03 a aplicação responde /v1 pelo núcleo e 404 no resto', async () => {
  // O resto é estático servido pelo nginx (OB-35). A aplicação Node não
  // serve arquivo: responder 404 aqui é o comportamento certo, não falha.
  const banco = await criarBanco();
  try {
    await semearContas(banco, AGORA);
    const app = criarAplicacao({
      comRequisicao: async fn => fn({
        db: banco.db, definirAtor: async () => {}, definirConta: async () => {},
      }),
      ambiente: {},
      resolverIdentidade: async () => ({usuarioId: 'user-A'}),
      agora: () => AGORA,
    });

    const tenants = await app(new Request('https://g.test/v1/me/tenants'));
    assert.equal(tenants.status, 200);
    assert.deepEqual((await tenants.json()).items.map(i => i.tenantId), ['conta-A']);

    const nada = await app(new Request('https://g.test/qualquer-coisa'));
    assert.equal(nada.status, 404);
  } finally {
    await banco.fechar();
  }
});

test('AP-04 sem identidade é 401, e a conexão é devolvida assim mesmo', async () => {
  const banco = await criarBanco();
  try {
    await semearContas(banco, AGORA);
    let devolvidas = 0;
    const app = criarAplicacao({
      comRequisicao: async fn => {
        try {
          return await fn({db: banco.db, definirAtor: async () => {}, definirConta: async () => {}});
        } finally {
          devolvidas++;
        }
      },
      ambiente: {},
      resolverIdentidade: async () => null,
      agora: () => AGORA,
    });

    const r = await app(new Request('https://g.test/v1/me/tenants'));
    assert.equal(r.status, 401);
    assert.equal(devolvidas, 1, 'não devolveu a conexão numa requisição sem identidade');
  } finally {
    await banco.fechar();
  }
});

test('AP-05 o ator do RLS é definido a partir da sessão, antes de qualquer leitura', async () => {
  const banco = await criarBanco();
  try {
    await semearContas(banco, AGORA);
    const eventos = [];
    const app = criarAplicacao({
      comRequisicao: async fn => fn({
        db: banco.db,
        definirAtor: async id => { eventos.push(`ator:${id}`); },
        definirConta: async id => { eventos.push(`conta:${id}`); },
      }),
      ambiente: {},
      resolverIdentidade: async () => ({usuarioId: 'user-A'}),
      agora: () => AGORA,
    });

    await app(new Request('https://g.test/v1/work-orders-list', {
      headers: {'X-Tenant-Id': 'conta-A'},
    }));

    assert.equal(eventos[0], 'ator:user-A', 'o ator não foi definido primeiro');
    assert.ok(eventos.includes('conta:conta-A'), 'a conta não foi definida após o membership');
    assert.ok(eventos.indexOf('ator:user-A') < eventos.indexOf('conta:conta-A'),
      'definiu a conta antes do ator');
  } finally {
    await banco.fechar();
  }
});

test('AP-06 o cofre legado fica DESLIGADO sem D1, com código próprio', async () => {
  // `lib/olp-vault.mjs` é a origem de D-10 e depende de `env.DB`, que não
  // existe fora do Cloudflare. Na VPS ele não roda. Responder com código
  // próprio é melhor que 404 genérico: quem chamar descobre que a rota
  // existe e foi desativada, em vez de achar que errou o caminho.
  const banco = await criarBanco();
  try {
    const app = criarAplicacao({
      comRequisicao: async fn => fn({
        db: banco.db, definirAtor: async () => {}, definirConta: async () => {},
      }),
      ambiente: {},
      resolverIdentidade: async () => ({usuarioId: 'user-A'}),
      agora: () => AGORA,
    });
    const r = await app(new Request('https://g.test/api/integrations/olp'));
    assert.equal(r.status, 503);
    assert.equal((await r.json()).code, 'VAULT_DISABLED');
  } finally {
    await banco.fechar();
  }
});

test('AP-07 os handlers de /api recebem o ambiente, não um objeto vazio', async () => {
  const banco = await criarBanco();
  try {
    let recebido = null;
    const app = criarAplicacao({
      comRequisicao: async fn => fn({
        db: banco.db, definirAtor: async () => {}, definirConta: async () => {},
      }),
      ambiente: {VISION_MODEL: 'modelo-x', OLP_API_KEY: 'nao-real'},
      resolverIdentidade: async () => ({usuarioId: 'user-A'}),
      agora: () => AGORA,
      manipuladoresApi: {
        '/api/vision/status': async (_req, env) => {
          recebido = env;
          return Response.json({ok: true});
        },
      },
    });
    const r = await app(new Request('https://g.test/api/vision/status'));
    assert.equal(r.status, 200);
    assert.equal(recebido.VISION_MODEL, 'modelo-x');
  } finally {
    await banco.fechar();
  }
});
