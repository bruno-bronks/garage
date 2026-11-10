// Fatia F-01 — login OIDC (ADR-011). Testes ANTES (P2).
//
// O provedor é injetado como `trocarCodigo`, no mesmo padrão que o projeto já
// usa em lib/olp-api.mjs (`fetcher = fetch`). Assim o fluxo inteiro é
// exercitável sem rede e sem credencial — o que fica `not_run` é só o aperto
// de mão real com o Google.
//
// O que estes testes protegem é o caminho pelo qual um atacante entraria:
// `state` forjado, código trocado por token de outro cliente, `id_token` de
// outro emissor, e-mail não verificado. Nenhum deles pode criar sessão.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {criarBancoDeTeste} from './apoio/d1-sqlite.mjs';
import {criarRepositorio} from '../lib/core/repositorio.mjs';
import {criarRotasDeAutenticacao, NOME_COOKIE_ESTADO} from '../lib/core/oidc.mjs';
import {NOME_COOKIE_SESSAO} from '../lib/core/sessao.mjs';

const AGORA = '2026-11-09T12:00:00.000Z';
const CONFIG = {
  issuer: 'https://accounts.google.com',
  clientId: 'cliente-de-teste.apps.googleusercontent.com',
  clientSecret: 'segredo-de-teste-nao-real',
  redirectUri: 'http://localhost:5173/v1/auth/callback/google',
};

const idTokenDe = (reivindicacoes = {}) => {
  const corpo = {
    iss: CONFIG.issuer,
    aud: CONFIG.clientId,
    sub: 'google-sub-123',
    email: 'mecanico@exemplo.test',
    email_verified: true,
    exp: Math.floor(new Date(AGORA).getTime() / 1000) + 3600,
    ...reivindicacoes,
  };
  const b64 = o => Buffer.from(JSON.stringify(o)).toString('base64url');
  // Assinatura não é verificada: o token vem direto do endpoint de token, por
  // TLS, autenticado com client_secret (OIDC Core 3.1.3.7). O que se verifica
  // são as reivindicações — e é isso que estes testes cobram.
  return `${b64({alg: 'RS256'})}.${b64(corpo)}.assinatura-nao-verificada`;
};

function montar({trocarCodigo} = {}) {
  const {db, sqlite, fechar} = criarBancoDeTeste();
  const repo = criarRepositorio(db);
  const rotas = criarRotasDeAutenticacao({
    repo,
    config: CONFIG,
    agora: () => AGORA,
    trocarCodigo: trocarCodigo ?? (async () => ({id_token: idTokenDe()})),
  });
  return {rotas, repo, sqlite, fechar};
}

const cookiesDe = resposta =>
  (typeof resposta.headers.getSetCookie === 'function'
    ? resposta.headers.getSetCookie()
    : [resposta.headers.get('Set-Cookie')].filter(Boolean));

const valorDoCookie = (resposta, nome) => {
  for (const c of cookiesDe(resposta)) {
    const m = new RegExp(`^${nome}=([^;]*)`).exec(c);
    if (m) return m[1];
  }
  return null;
};

const pedirCallback = (estadoNaUrl, estadoNoCookie, codigo = 'codigo-valido') =>
  new Request(
    `https://garage.example/v1/auth/callback/google?code=${codigo}&state=${estadoNaUrl}`,
    {headers: estadoNoCookie ? {Cookie: `${NOME_COOKIE_ESTADO}=${estadoNoCookie}`} : {}},
  );

async function loginCompleto(rotas) {
  const inicio = await rotas(new Request('https://garage.example/v1/auth/login/google'));
  const estado = valorDoCookie(inicio, NOME_COOKIE_ESTADO);
  return {inicio, estado, resposta: await rotas(pedirCallback(estado, estado))};
}

test('O-01 o início redireciona ao provedor com os parâmetros exigidos', async () => {
  const {rotas, fechar} = montar();
  try {
    const r = await rotas(new Request('https://garage.example/v1/auth/login/google'));
    assert.equal(r.status, 302);
    const destino = new URL(r.headers.get('Location'));
    assert.equal(destino.origin, 'https://accounts.google.com');
    assert.equal(destino.searchParams.get('client_id'), CONFIG.clientId);
    assert.equal(destino.searchParams.get('redirect_uri'), CONFIG.redirectUri);
    assert.equal(destino.searchParams.get('response_type'), 'code');
    assert.equal(destino.searchParams.get('scope'), 'openid email profile');
    assert.ok(destino.searchParams.get('state'), 'sem state');
    // O state também vai num cookie HttpOnly, para o callback poder comparar.
    const cookie = cookiesDe(r).find(c => c.startsWith(NOME_COOKIE_ESTADO));
    assert.match(cookie, /HttpOnly/);
    assert.match(cookie, /SameSite=Lax/);
  } finally {
    fechar();
  }
});

test('O-02 login bem-sucedido cria usuário, sessão e cookie de sessão', async () => {
  const {rotas, sqlite, fechar} = montar();
  try {
    const {resposta} = await loginCompleto(rotas);
    assert.equal(resposta.status, 302);
    const token = valorDoCookie(resposta, NOME_COOKIE_SESSAO);
    assert.ok(token, 'não emitiu cookie de sessão');

    const u = sqlite.prepare('SELECT * FROM usuario WHERE email = ?').get('mecanico@exemplo.test');
    assert.ok(u, 'usuário não foi criado');
    assert.equal(sqlite.prepare('SELECT COUNT(*) c FROM sessao').get().c, 1);
    // O cookie de state é descartado depois de usado: não serve duas vezes.
    assert.ok(cookiesDe(resposta).some(c => c.startsWith(`${NOME_COOKIE_ESTADO}=;`)));
  } finally {
    fechar();
  }
});

test('O-03 login repetido reusa o usuário, não duplica', async () => {
  const {rotas, sqlite, fechar} = montar();
  try {
    await loginCompleto(rotas);
    await loginCompleto(rotas);
    assert.equal(sqlite.prepare('SELECT COUNT(*) c FROM usuario').get().c, 1);
    assert.equal(sqlite.prepare('SELECT COUNT(*) c FROM sessao').get().c, 2);
  } finally {
    fechar();
  }
});

test('O-04 state divergente, ausente no cookie ou ausente na URL: nenhuma sessão', async () => {
  const {rotas, sqlite, fechar} = montar();
  try {
    const casos = [
      ['divergente', pedirCallback('estado-a', 'estado-b')],
      ['sem cookie', pedirCallback('estado-a', null)],
      ['sem url', new Request('https://garage.example/v1/auth/callback/google?code=x', {
        headers: {Cookie: `${NOME_COOKIE_ESTADO}=estado-b`},
      })],
    ];
    for (const [rotulo, req] of casos) {
      const r = await rotas(req);
      assert.equal(r.status, 400, `caso ${rotulo}`);
      assert.equal(valorDoCookie(r, NOME_COOKIE_SESSAO), null, `caso ${rotulo} emitiu sessão`);
    }
    assert.equal(sqlite.prepare('SELECT COUNT(*) c FROM sessao').get().c, 0);
  } finally {
    fechar();
  }
});

test('O-05 id_token de outro emissor ou para outro cliente é recusado', async () => {
  for (const [rotulo, reivindicacoes] of [
    ['emissor', {iss: 'https://atacante.example'}],
    ['audiência', {aud: 'outro-cliente.apps.googleusercontent.com'}],
  ]) {
    const {rotas, sqlite, fechar} = montar({
      trocarCodigo: async () => ({id_token: idTokenDe(reivindicacoes)}),
    });
    try {
      const {resposta} = await loginCompleto(rotas);
      assert.equal(resposta.status, 401, `caso ${rotulo}`);
      assert.equal(sqlite.prepare('SELECT COUNT(*) c FROM sessao').get().c, 0, `caso ${rotulo}`);
    } finally {
      fechar();
    }
  }
});

test('O-06 id_token expirado é recusado', async () => {
  const {rotas, sqlite, fechar} = montar({
    trocarCodigo: async () => ({
      id_token: idTokenDe({exp: Math.floor(new Date(AGORA).getTime() / 1000) - 10}),
    }),
  });
  try {
    const {resposta} = await loginCompleto(rotas);
    assert.equal(resposta.status, 401);
    assert.equal(sqlite.prepare('SELECT COUNT(*) c FROM sessao').get().c, 0);
  } finally {
    fechar();
  }
});

test('O-07 e-mail não verificado não entra', async () => {
  // Sem isso, quem controlasse um provedor que emite e-mail não verificado
  // poderia reivindicar o endereço de outra pessoa.
  const {rotas, sqlite, fechar} = montar({
    trocarCodigo: async () => ({id_token: idTokenDe({email_verified: false})}),
  });
  try {
    const {resposta} = await loginCompleto(rotas);
    assert.equal(resposta.status, 401);
    assert.equal(sqlite.prepare('SELECT COUNT(*) c FROM usuario').get().c, 0);
  } finally {
    fechar();
  }
});

test('O-08 falha na troca do código não vira sessão nem vaza o erro do provedor', async () => {
  const {rotas, sqlite, fechar} = montar({
    trocarCodigo: async () => {
      throw new Error('invalid_client: segredo errado do cliente XYZ');
    },
  });
  try {
    const {resposta} = await loginCompleto(rotas);
    assert.equal(resposta.status, 502);
    const corpo = await resposta.text();
    assert.ok(!corpo.includes('XYZ'), 'vazou detalhe do provedor para o cliente');
    assert.equal(sqlite.prepare('SELECT COUNT(*) c FROM sessao').get().c, 0);
  } finally {
    fechar();
  }
});

test('O-09 logout revoga a sessão e limpa o cookie', async () => {
  const {rotas, repo, fechar} = montar();
  try {
    const {resposta} = await loginCompleto(rotas);
    const token = valorDoCookie(resposta, NOME_COOKIE_SESSAO);
    assert.deepEqual(await repo.validarSessao({token, instante: AGORA}), {usuarioId: (await repo.validarSessao({token, instante: AGORA})).usuarioId});

    const saida = await rotas(new Request('https://garage.example/v1/auth/logout', {
      method: 'POST', headers: {Cookie: `${NOME_COOKIE_SESSAO}=${token}`},
    }));
    assert.equal(saida.status, 302);
    assert.equal(await repo.validarSessao({token, instante: AGORA}), null, 'sessão sobreviveu ao logout');
    assert.ok(cookiesDe(saida).some(c => c.startsWith(`${NOME_COOKIE_SESSAO}=;`)));
  } finally {
    fechar();
  }
});

test('O-11 falha ao gravar a sessão vira erro limpo, não exceção vazada', async () => {
  // Aconteceu de verdade em 10/11/2026: a migration 0003 não tinha sido
  // aplicada ao D1 local, `criarSessao` quebrou com "no such table: sessao" e
  // a excecao escapou da rota. O usuário era criado e o login morria em 500.
  const {db, sqlite, fechar} = criarBancoDeTeste();
  try {
    sqlite.exec('DROP TABLE sessao');
    const rotas = criarRotasDeAutenticacao({
      repo: criarRepositorio(db),
      config: CONFIG,
      agora: () => AGORA,
      trocarCodigo: async () => ({id_token: idTokenDe()}),
    });
    const inicio = await rotas(new Request('https://garage.example/v1/auth/login/google'));
    const estado = valorDoCookie(inicio, NOME_COOKIE_ESTADO);
    const r = await rotas(pedirCallback(estado, estado));

    assert.equal(r.status, 503);
    const corpo = await r.text();
    assert.ok(!/sessao|no such table|SQLITE/i.test(corpo),
      'vazou detalhe do banco para o cliente: ' + corpo);
    assert.equal(valorDoCookie(r, NOME_COOKIE_SESSAO), null, 'emitiu cookie sem sessão gravada');
  } finally {
    fechar();
  }
});

test('O-10 rota de autenticação desconhecida não é tratada', async () => {
  const {rotas, fechar} = montar();
  try {
    assert.equal(await rotas(new Request('https://garage.example/v1/work-orders')), null,
      'o módulo de auth respondeu por uma rota que não é dele');
  } finally {
    fechar();
  }
});
