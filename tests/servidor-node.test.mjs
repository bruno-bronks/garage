// OB-33 — adaptador node:http ↔ Request/Response. Testes ANTES (P2).
//
// `adr/ADR-015`: a aplicação sai do Worker e passa a rodar em Node na VPS. O
// núcleo não muda — ele já fala `Request`/`Response`, que são globais no Node
// 20+. O que falta é a tradução nas duas pontas.
//
// O CASO QUE DERRUBA ADAPTADOR INGÊNUO, e por isso é o primeiro teste aqui:
// **múltiplos `Set-Cookie`**. O callback de login emite DOIS — o cookie de
// sessão e a remoção do cookie de estado do OIDC. `Object.fromEntries(headers)`
// e `headers.get('Set-Cookie')` colapsam os dois em um, e o resultado é um
// login que parece funcionar e deixa o cookie de estado para trás, reutilizável.
// Só `getSetCookie()` preserva os dois.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import {criarServidorNode} from '../lib/servidor/node.mjs';

/** Sobe o servidor numa porta efêmera e devolve como falar com ele. */
async function subir(manipulador, opcoes = {}) {
  const servidor = criarServidorNode({manipulador, ...opcoes});
  await new Promise(r => servidor.listen(0, '127.0.0.1', r));
  const {port} = servidor.address();
  return {
    porta: port,
    base: `http://127.0.0.1:${port}`,
    async fechar() {
      await new Promise(r => servidor.close(r));
    },
  };
}

/** Requisição crua, para enxergar os cabeçalhos exatamente como saem. */
function pedirCru(porta, {caminho = '/', metodo = 'GET', cabecalhos = {}, corpo = null} = {}) {
  return new Promise((resolve, reject) => {
    const req = http.request(
      {host: '127.0.0.1', port: porta, path: caminho, method: metodo, headers: cabecalhos},
      res => {
        const pedacos = [];
        res.on('data', p => pedacos.push(p));
        res.on('end', () => resolve({
          status: res.statusCode,
          cabecalhos: res.headers,
          cru: res.rawHeaders,
          corpo: Buffer.concat(pedacos).toString('utf8'),
        }));
      },
    );
    req.on('error', reject);
    if (corpo) req.write(corpo);
    req.end();
  });
}

test('SN-01 (OB-33) múltiplos Set-Cookie sobrevivem à tradução', async () => {
  // É o caso do callback do OIDC: cookie de sessão + remoção do cookie de
  // estado. Perder um deixa o estado reutilizável, e o login "funciona".
  const s = await subir(async () => {
    const h = new Headers({'Content-Type': 'application/json'});
    h.append('Set-Cookie', '__Host-garage_sessao=abc; HttpOnly; Secure; Path=/');
    h.append('Set-Cookie', '__Host-garage_oidc_estado=; HttpOnly; Secure; Path=/; Max-Age=0');
    return new Response('{"ok":true}', {status: 302, headers: h});
  });
  try {
    const r = await pedirCru(s.porta);
    const cookies = r.cabecalhos['set-cookie'];
    assert.ok(Array.isArray(cookies), 'Set-Cookie não veio como lista: colapsou');
    assert.equal(cookies.length, 2, `esperava 2 Set-Cookie, veio ${cookies.length}`);
    assert.ok(cookies.some(c => c.startsWith('__Host-garage_sessao=abc')));
    assert.ok(cookies.some(c => c.startsWith('__Host-garage_oidc_estado=;')));
    assert.equal(r.status, 302);
  } finally {
    await s.fechar();
  }
});

test('SN-02 método, caminho, query e cabeçalhos chegam inteiros ao manipulador', async () => {
  let visto = null;
  const s = await subir(async requisicao => {
    const url = new URL(requisicao.url);
    visto = {
      metodo: requisicao.method,
      caminho: url.pathname,
      query: url.searchParams.get('status'),
      tenant: requisicao.headers.get('X-Tenant-Id'),
      cookie: requisicao.headers.get('Cookie'),
    };
    return new Response('ok');
  });
  try {
    await pedirCru(s.porta, {
      caminho: '/v1/work-orders-list?status=open',
      cabecalhos: {'X-Tenant-Id': 'conta-A', Cookie: 'a=1; b=2'},
    });
    assert.deepEqual(visto, {
      metodo: 'GET', caminho: '/v1/work-orders-list',
      query: 'open', tenant: 'conta-A', cookie: 'a=1; b=2',
    });
  } finally {
    await s.fechar();
  }
});

test('SN-03 corpo de POST chega completo, inclusive acentuado', async () => {
  // Byte a byte: truncar o corpo faria a OS nascer com a reclamação cortada.
  let recebido = null;
  const s = await subir(async requisicao => {
    recebido = await requisicao.json();
    return new Response(null, {status: 201});
  });
  try {
    const corpo = JSON.stringify({complaint: 'Ruído na suspensão — vibração à frente', keysReceived: 2});
    const r = await pedirCru(s.porta, {
      metodo: 'POST', caminho: '/v1/work-orders',
      cabecalhos: {'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(corpo)},
      corpo,
    });
    assert.equal(r.status, 201);
    assert.equal(recebido.complaint, 'Ruído na suspensão — vibração à frente');
    assert.equal(recebido.keysReceived, 2);
  } finally {
    await s.fechar();
  }
});

test('SN-04 cabeçalhos oai-* são descartados ANTES do manipulador (OB-06)', async () => {
  // Cinto e suspensório sobre a limpeza que `rotas.mjs` já faz: o nginx
  // também descarta (OB-35), e aqui é a terceira camada. D-10 nasceu de um
  // cabeçalho de hospedagem tratado como prova; nenhuma borda nova deste
  // sistema deve deixá-lo entrar.
  let visto = 'não-executou';
  const s = await subir(async requisicao => {
    visto = requisicao.headers.get('oai-authenticated-user-id');
    return new Response('ok');
  });
  try {
    await pedirCru(s.porta, {cabecalhos: {'oai-authenticated-user-id': 'invasor'}});
    assert.equal(visto, null, 'cabeçalho de identidade forjado atravessou a borda');
  } finally {
    await s.fechar();
  }
});

test('SN-05 erro no manipulador vira 500 limpo, sem vazar pilha', async () => {
  // Pilha na resposta entrega caminho de arquivo e estrutura interna. O
  // diagnóstico vai para o log do servidor, como em `mapearErro`.
  const s = await subir(async () => {
    throw new Error('segredo: /home/garage/lib/core/repositorio.mjs linha 42');
  }, {registrar: () => {}});
  try {
    const r = await pedirCru(s.porta);
    assert.equal(r.status, 500);
    assert.ok(!/repositorio\.mjs|linha 42|segredo/.test(r.corpo), `vazou: ${r.corpo}`);
    assert.match(r.corpo, /INTERNAL|erro/i);
  } finally {
    await s.fechar();
  }
});

test('SN-06 resposta sem corpo não inventa um', async () => {
  const s = await subir(async () => new Response(null, {status: 204}));
  try {
    const r = await pedirCru(s.porta);
    assert.equal(r.status, 204);
    assert.equal(r.corpo, '');
  } finally {
    await s.fechar();
  }
});

test('SN-07 corpo grande atravessa sem truncar', async () => {
  const grande = 'á'.repeat(100_000);
  const s = await subir(async requisicao => new Response(await requisicao.text()));
  try {
    const r = await pedirCru(s.porta, {
      metodo: 'POST',
      cabecalhos: {'Content-Type': 'text/plain; charset=utf-8', 'Content-Length': Buffer.byteLength(grande)},
      corpo: grande,
    });
    assert.equal(r.corpo.length, grande.length, 'corpo truncado na tradução');
  } finally {
    await s.fechar();
  }
});

test('SN-08 a URL reconstruída respeita o host e o esquema do proxy', async () => {
  // Atrás do nginx, a conexão chega em HTTP e o mundo vê HTTPS. Se a URL for
  // montada como http://127.0.0.1, o `redirect_uri` do OIDC e qualquer
  // Location saem apontando para o loopback — e o login quebra em produção.
  let urlVista = null;
  const s = await subir(async requisicao => {
    urlVista = requisicao.url;
    return new Response('ok');
  }, {confiarEmProxy: true});
  try {
    await pedirCru(s.porta, {
      caminho: '/v1/me/tenants',
      cabecalhos: {
        Host: 'www.garage.bronks.ia.br',
        'X-Forwarded-Proto': 'https',
      },
    });
    assert.equal(urlVista, 'https://www.garage.bronks.ia.br/v1/me/tenants');
  } finally {
    await s.fechar();
  }
});

test('SN-09 sem confiar no proxy, cabeçalho de esquema do cliente é ignorado', async () => {
  // `X-Forwarded-Proto` vindo direto do cliente é alegação. Confiar nele sem
  // haver proxy deixaria qualquer um mudar o esquema que o servidor acredita
  // estar usando — e é assim que um cookie `Secure` vira cookie em claro.
  let urlVista = null;
  const s = await subir(async requisicao => {
    urlVista = requisicao.url;
    return new Response('ok');
  });
  try {
    await pedirCru(s.porta, {
      cabecalhos: {Host: 'atacante.example', 'X-Forwarded-Proto': 'https'},
    });
    assert.match(urlVista, /^http:\/\//, 'aceitou o esquema alegado pelo cliente');
  } finally {
    await s.fechar();
  }
});

test('SN-10 runtime sem getSetCookie falha ALTO, nunca descarta cookie calado', async () => {
  // A primeira versão deste adaptador caía para `[]` quando o método não
  // existia — e aí TODOS os Set-Cookie sumiam. O login responderia 302 sem
  // cookie, e o sintoma seria "entrei e continuo deslogado", sem erro nenhum.
  //
  // Um 500 ruidoso é melhor que uma sessão que não existe: o primeiro aparece
  // no log, o segundo vira chamado de suporte sem pista.
  const s = await subir(async () => {
    const h = new Headers();
    h.append('Set-Cookie', '__Host-garage_sessao=abc; HttpOnly; Secure; Path=/');
    const resposta = new Response(null, {status: 302, headers: h});
    // O patch tem de ser NA RESPOSTA, não no `Headers` passado: o construtor
    // de `Response` copia os cabeçalhos para um objeto novo, e mexer no
    // original não alcança o que o adaptador vai ler. (A primeira versão
    // deste teste errava exatamente aqui e passava sem provar nada.)
    Object.defineProperty(resposta.headers, 'getSetCookie',
      {value: undefined, configurable: true});
    return resposta;
  }, {registrar: () => {}});
  try {
    const r = await pedirCru(s.porta);
    assert.equal(r.status, 500, 'deixou passar uma resposta cujos cookies seriam perdidos');
    assert.equal(r.cabecalhos['set-cookie'], undefined);
  } finally {
    await s.fechar();
  }
});
