// Fatia F-01 — resolução de identidade na borda. Testes ANTES (P2).
//
// Este arquivo existe por causa de D-10. O risco concreto ao ligar o núcleo no
// worker é reintroduzir, "só para testar localmente", exatamente o padrão que
// a fatia veio corrigir: confiar num cabeçalho da requisição.
//
// A regra provada aqui: identidade de desenvolvimento só existe com DEV ligado
// E variável explícita. Em qualquer outra combinação, ninguém entra.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {criarResolvedorDeIdentidade} from '../lib/core/identidade.mjs';

const REQ = new Request('https://garage.example/v1/work-orders-list', {
  headers: {
    // Os cabeçalhos que a hospedagem injeta hoje e que AUD-10/D-10 descrevem.
    'oai-authenticated-user-id': 'user-forjado',
    'oai-authenticated-user-email': 'forjado@exemplo.test',
  },
});

test('I-01 em produção, cabeçalho de identidade nunca autentica', async () => {
  const resolver = criarResolvedorDeIdentidade({dev: false, env: {}});
  assert.equal(await resolver(REQ), null);
});

test('I-02 nem com CORE_DEV_ACTOR definido, se DEV estiver desligado', async () => {
  // O cinto e o suspensório: a variável sozinha não abre nada fora de DEV.
  const resolver = criarResolvedorDeIdentidade({dev: false, env: {CORE_DEV_ACTOR: 'user-A'}});
  assert.equal(await resolver(REQ), null);
});

test('I-03 em DEV sem a variável, também não autentica', async () => {
  const resolver = criarResolvedorDeIdentidade({dev: true, env: {}});
  assert.equal(await resolver(REQ), null);
});

test('I-04 em DEV com a variável, o ator vem da VARIÁVEL, nunca do cabeçalho', async () => {
  const resolver = criarResolvedorDeIdentidade({dev: true, env: {CORE_DEV_ACTOR: 'user-A'}});
  const id = await resolver(REQ);
  assert.deepEqual(id, {usuarioId: 'user-A', origem: 'dev-env'});
  assert.notEqual(id.usuarioId, 'user-forjado', 'o cabeçalho forjado virou identidade');
});

test('I-05 a sessão real tem prioridade e o cabeçalho segue irrelevante', async () => {
  const resolver = criarResolvedorDeIdentidade({
    dev: true,
    env: {CORE_DEV_ACTOR: 'user-A'},
    lerSessao: async () => ({usuarioId: 'user-da-sessao'}),
  });
  const id = await resolver(REQ);
  assert.equal(id.usuarioId, 'user-da-sessao');
  assert.equal(id.origem, 'sessao');
});

test('I-06 sessão que falha não cai para o modo DEV nem para o cabeçalho', async () => {
  // Degradar para um caminho mais fraco quando a sessão quebra é como se
  // introduz um desvio de autenticação sem ninguém perceber.
  const resolver = criarResolvedorDeIdentidade({
    dev: true,
    env: {CORE_DEV_ACTOR: 'user-A'},
    lerSessao: async () => {
      throw new Error('cofre de sessão indisponível');
    },
  });
  await assert.rejects(() => resolver(REQ), /sess[aã]o/i);
});

test('I-07 sessão sem usuarioId é tratada como ausência de identidade', async () => {
  const resolver = criarResolvedorDeIdentidade({
    dev: false, env: {}, lerSessao: async () => ({}),
  });
  assert.equal(await resolver(REQ), null);
});

test('I-08 CORE_DEV_ACTOR vazio ou só espaços não vale', async () => {
  for (const valor of ['', '   ', null, undefined]) {
    const resolver = criarResolvedorDeIdentidade({dev: true, env: {CORE_DEV_ACTOR: valor}});
    assert.equal(await resolver(REQ), null, `aceitou ${JSON.stringify(valor)}`);
  }
});
