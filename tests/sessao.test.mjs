// Fatia F-01 — sessão com estado e revogação. Testes ANTES (P2).
//
// `adr/ADR-011` escolheu sessão COM ESTADO em vez de JWT apátrida por um
// motivo único e explícito: Q1 pergunta como a revogação funciona, e JWT não
// revoga sem lista de bloqueio. Estes testes são a prova dessa escolha.
//
// Também provam uma propriedade que não estava na ADR e deveria: o banco
// guarda apenas o HASH do token. Um vazamento da tabela não entrega sessão
// utilizável a ninguém.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {criarBancoDeTeste, semearDuasContas} from './apoio/d1-sqlite.mjs';
import {criarRepositorio} from '../lib/core/repositorio.mjs';
import {criarLeitorDeSessao, NOME_COOKIE_SESSAO} from '../lib/core/sessao.mjs';

const AGORA = '2026-11-09T12:00:00.000Z';
// 12:30, dentro da hora de validade usada nos testes. NÃO usar 13:00: com
// `duracaoSegundos: 3600` a partir de AGORA, a sessão expira exatamente ali, e
// recusar na fronteira é o comportamento correto — o teste é que mediria o
// limite sem querer.
const DEPOIS = '2026-11-09T12:30:00.000Z';
const MUITO_DEPOIS = '2026-12-09T12:00:00.000Z';

function montar() {
  const {db, sqlite, fechar} = criarBancoDeTeste();
  const contas = semearDuasContas(sqlite, AGORA);
  const repo = criarRepositorio(db);
  return {repo, sqlite, contas, fechar};
}

const pedirCom = token => new Request('https://garage.example/v1/me/tenants', {
  headers: token ? {Cookie: `${NOME_COOKIE_SESSAO}=${token}`} : {},
});

test('S-01 sessão válida autentica e devolve o usuário', async () => {
  const {repo, fechar} = montar();
  try {
    const {token} = await repo.criarSessao({usuarioId: 'user-A', instante: AGORA, duracaoSegundos: 3600});
    assert.ok(typeof token === 'string' && token.length >= 32, 'token curto demais');
    const ler = criarLeitorDeSessao({repo, agora: () => DEPOIS});
    assert.deepEqual(await ler(pedirCom(token)), {usuarioId: 'user-A'});
  } finally {
    fechar();
  }
});

test('S-02 o banco guarda só o HASH: vazar a tabela não entrega sessão', async () => {
  const {repo, sqlite, fechar} = montar();
  try {
    const {token} = await repo.criarSessao({usuarioId: 'user-A', instante: AGORA, duracaoSegundos: 3600});
    const linhas = sqlite.prepare('SELECT * FROM sessao').all();
    assert.equal(linhas.length, 1);
    const texto = JSON.stringify(linhas[0]);
    assert.ok(!texto.includes(token), 'o token em claro foi gravado no banco');
    assert.match(linhas[0].token_hash, /^[0-9a-f]{64}$/);
  } finally {
    fechar();
  }
});

test('OB-07 revogação tem efeito IMEDIATO, sem janela de cache', async () => {
  const {repo, fechar} = montar();
  try {
    const {token} = await repo.criarSessao({usuarioId: 'user-A', instante: AGORA, duracaoSegundos: 3600});
    const ler = criarLeitorDeSessao({repo, agora: () => DEPOIS});
    assert.deepEqual(await ler(pedirCom(token)), {usuarioId: 'user-A'});

    await repo.revogarSessao({token, instante: DEPOIS});
    assert.equal(await ler(pedirCom(token)), null, 'sessão revogada continuou valendo');
  } finally {
    fechar();
  }
});

test('S-03 sessão expirada não autentica, mesmo sem revogação explícita', async () => {
  const {repo, fechar} = montar();
  try {
    const {token} = await repo.criarSessao({usuarioId: 'user-A', instante: AGORA, duracaoSegundos: 60});
    assert.deepEqual(
      await criarLeitorDeSessao({repo, agora: () => AGORA})(pedirCom(token)),
      {usuarioId: 'user-A'},
    );
    assert.equal(
      await criarLeitorDeSessao({repo, agora: () => MUITO_DEPOIS})(pedirCom(token)),
      null,
    );
  } finally {
    fechar();
  }
});

test('S-04 token desconhecido, cookie ausente e cookie vazio não autenticam', async () => {
  const {repo, fechar} = montar();
  try {
    const ler = criarLeitorDeSessao({repo, agora: () => DEPOIS});
    assert.equal(await ler(pedirCom('token-que-nunca-existiu-0000000000')), null);
    assert.equal(await ler(pedirCom('')), null);
    assert.equal(await ler(new Request('https://garage.example/v1/me/tenants')), null);
  } finally {
    fechar();
  }
});

test('S-05 revogar todas as sessões de um usuário não atinge outro', async () => {
  const {repo, fechar} = montar();
  try {
    const a1 = await repo.criarSessao({usuarioId: 'user-A', instante: AGORA, duracaoSegundos: 3600});
    const a2 = await repo.criarSessao({usuarioId: 'user-A', instante: AGORA, duracaoSegundos: 3600});
    const b1 = await repo.criarSessao({usuarioId: 'user-B', instante: AGORA, duracaoSegundos: 3600});
    const ler = criarLeitorDeSessao({repo, agora: () => DEPOIS});

    await repo.revogarSessoesDoUsuario({usuarioId: 'user-A', instante: DEPOIS});
    assert.equal(await ler(pedirCom(a1.token)), null);
    assert.equal(await ler(pedirCom(a2.token)), null);
    assert.deepEqual(await ler(pedirCom(b1.token)), {usuarioId: 'user-B'});
  } finally {
    fechar();
  }
});

test('S-06 identidade NÃO é autorização: sessão de quem não tem membership entra e é barrado depois', async () => {
  // Distinção que o sistema precisa manter: autenticar diz quem é a pessoa;
  // quem decide o que ela pode é o membership, resolvido a cada requisição.
  const {repo, sqlite, fechar} = montar();
  try {
    sqlite.prepare('INSERT INTO usuario(id,email,nome,criado_em) VALUES(?,?,?,?)')
      .run('user-sem-conta', 'sem@exemplo.test', 'Sem Conta', AGORA);
    const {token} = await repo.criarSessao({
      usuarioId: 'user-sem-conta', instante: AGORA, duracaoSegundos: 3600,
    });
    const ler = criarLeitorDeSessao({repo, agora: () => DEPOIS});
    assert.deepEqual(await ler(pedirCom(token)), {usuarioId: 'user-sem-conta'},
      'a sessão deveria autenticar: ela prova identidade, não permissão');
    assert.deepEqual(await repo.listarMembership({atorId: 'user-sem-conta'}), []);
  } finally {
    fechar();
  }
});

test('S-07 cookie com vários valores: só o da sessão é lido', async () => {
  const {repo, fechar} = montar();
  try {
    const {token} = await repo.criarSessao({usuarioId: 'user-A', instante: AGORA, duracaoSegundos: 3600});
    const req = new Request('https://garage.example/v1/me/tenants', {
      headers: {Cookie: `tema=escuro; ${NOME_COOKIE_SESSAO}=${token}; idioma=pt-BR`},
    });
    assert.deepEqual(await criarLeitorDeSessao({repo, agora: () => DEPOIS})(req), {usuarioId: 'user-A'});
  } finally {
    fechar();
  }
});

test('S-08 dois tokens emitidos nunca colidem', async () => {
  const {repo, fechar} = montar();
  try {
    const vistos = new Set();
    for (let i = 0; i < 50; i++) {
      const {token} = await repo.criarSessao({usuarioId: 'user-A', instante: AGORA, duracaoSegundos: 3600});
      assert.ok(!vistos.has(token), 'token repetido');
      vistos.add(token);
    }
  } finally {
    fechar();
  }
});
