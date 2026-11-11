// OB-25 — adaptador PostgreSQL. Testes ANTES da implementação (P2).
//
// O QUE ESTE ARQUIVO PROVA: a tradução de dialeto e a forma do adaptador, com
// um cliente falso. São defeitos mecânicos, e mecânico é o que dá para provar
// sem banco.
//
// O QUE ELE **NÃO** PROVA, e não pode ser apresentado como provado:
//   - que o RLS está ativo (PG-01, PG-02, PG-03) — exige PostgreSQL de verdade;
//   - semântica real de transação, concorrência, timeout e erro de driver;
//   - que os 289 testes passam contra PostgreSQL (PG-04).
// Esses seguem `not_run`. Ver `40_RELATORIO_PRE_FATIA_POSTGRESQL_E_RLS.md`, §8.
//
// A razão de existir da tradução está medida em `40`, §2.3 e §2.4: três
// construções do repositório e duas do retorno não sobrevivem à troca de motor,
// e uma delas — `meta.changes` virando `rowCount` — não quebraria nada
// visivelmente. Erro que não falha, mente.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {criarAdaptadorPg, traduzirSql} from '../lib/core/pg-adapter.mjs';

/** Cliente `pg` falso: grava o que recebeu e devolve o que mandarem. */
function clienteFalso(respostas = []) {
  const c = {
    consultas: [],
    liberado: 0,
    async query(texto, valores) {
      c.consultas.push({texto: typeof texto === 'string' ? texto : texto.text, valores});
      return respostas.shift() ?? {rows: [], rowCount: 0};
    },
    release() { c.liberado++; },
  };
  return c;
}

const poolDe = cliente => ({connect: async () => cliente});

// ---------------------------------------------------------------- tradução

test('PG-T01 marcadores ? viram $n na ordem, sem tocar em ? dentro de texto', () => {
  assert.equal(
    traduzirSql('SELECT id FROM conta WHERE id = ? AND nome = ?'),
    'SELECT id FROM conta WHERE id = $1 AND nome = $2',
  );
  // Interrogação dentro de literal não é marcador. Trocá-la corromperia o dado.
  assert.equal(
    traduzirSql("SELECT * FROM t WHERE msg = 'e aí?' AND id = ?"),
    "SELECT * FROM t WHERE msg = 'e aí?' AND id = $1",
  );
});

test('PG-T02 INSERT OR IGNORE vira ON CONFLICT DO NOTHING', () => {
  // 40 §2.3: duas ocorrências no repositório, não só no seed.
  const saida = traduzirSql('INSERT OR IGNORE INTO contador_os(conta_id, tipo) VALUES(?, ?)');
  assert.match(saida, /^INSERT INTO contador_os/);
  assert.match(saida, /ON CONFLICT DO NOTHING$/);
  assert.ok(!/OR IGNORE/i.test(saida));
  assert.match(saida, /VALUES\(\$1, \$2\)/);
});

test('PG-T03 parâmetro em IS NULL recebe cast explícito', () => {
  // 40 §2.3, o ponto mais traiçoeiro: sem o cast o PostgreSQL responde
  // "could not determine data type of parameter" — e só quando AQUELE filtro
  // é exercitado, não na carga do módulo.
  const saida = traduzirSql(
    'SELECT id FROM ordem_servico WHERE conta_id = ? AND (? IS NULL OR status = ?)',
  );
  assert.match(saida, /\$2::text IS NULL/);
  // O cast vale só para o lado do IS NULL; a comparação segue sem cast.
  assert.match(saida, /status = \$3/);
  assert.ok(!/\$1::text/.test(saida), 'colocou cast onde não precisa');
});

test('PG-T04 PRAGMA não atravessa: PostgreSQL impõe FK sempre', () => {
  assert.equal(traduzirSql('PRAGMA foreign_keys = ON;').trim(), '');
});

test('PG-T05 a tradução é idempotente e não mexe em SQL já válido', () => {
  const ja = 'SELECT id FROM conta WHERE id = $1';
  assert.equal(traduzirSql(ja), ja);
  const uma = traduzirSql('SELECT ? FROM t WHERE a = ?');
  assert.equal(traduzirSql(uma), uma, 'traduzir duas vezes mudou o resultado');
});

// ------------------------------------------------------- forma do adaptador

test('PG-T06 os seis métodos existem e devolvem a forma que o repositório espera', async () => {
  const cliente = clienteFalso([
    {rows: [{id: 'x'}], rowCount: 1},
    {rows: [{id: 'a'}, {id: 'b'}], rowCount: 2},
    {rows: [], rowCount: 3},
  ]);
  const a = criarAdaptadorPg({pool: poolDe(cliente)});
  await a.comRequisicao(async ({db}) => {
    assert.deepEqual(await db.prepare('SELECT 1 WHERE id = ?').bind('x').first(), {id: 'x'});
    assert.deepEqual(await db.prepare('SELECT 1').bind().all(), {results: [{id: 'a'}, {id: 'b'}]});
    // 40 §2.4: rowCount -> meta.changes. Sem isto a revogação de sessão
    // relataria zero para sempre, sem erro nenhum.
    const r = await db.prepare('UPDATE sessao SET revogada_em = ?').bind('agora').run();
    assert.equal(r.meta.changes, 3);
    assert.equal(r.success, true);
  });
});

test('PG-T07 first devolve null quando não há linha, como o D1', async () => {
  const cliente = clienteFalso([{rows: [], rowCount: 0}]);
  const a = criarAdaptadorPg({pool: poolDe(cliente)});
  await a.comRequisicao(async ({db}) => {
    assert.equal(await db.prepare('SELECT 1 WHERE id = ?').bind('nao-existe').first(), null);
  });
});

test('PG-T08 batch roda em transação e desfaz tudo na falha', async () => {
  // O D1 aplica batch como tudo-ou-nada. Aqui isso é BEGIN/COMMIT explícito.
  const cliente = clienteFalso([
    {rows: [], rowCount: 0},            // BEGIN
    {rows: [], rowCount: 1},            // 1ª
    Object.assign(new Error('duplicate key value violates unique constraint "ux_os_numero"'),
      {constraint: 'ux_os_numero'}),    // 2ª falha
  ]);
  // O cliente falso devolve o erro; faço ele lançar.
  const original = cliente.query;
  cliente.query = async (t, v) => {
    const r = await original(t, v);
    if (r instanceof Error) throw r;
    return r;
  };

  const a = criarAdaptadorPg({pool: poolDe(cliente)});
  await assert.rejects(() => a.comRequisicao(async ({db}) => {
    await db.batch([
      db.prepare('UPDATE contador_os SET valor = ?').bind(1),
      db.prepare('INSERT INTO ordem_servico(numero) VALUES(?)').bind('OFI202600001'),
    ]);
  }));

  const textos = cliente.consultas.map(c => String(c.texto).trim().toUpperCase());
  assert.ok(textos.includes('BEGIN'), 'batch não abriu transação');
  assert.ok(textos.includes('ROLLBACK'), 'falha no meio do batch não desfez');
  assert.ok(!textos.includes('COMMIT'), 'confirmou uma transação que falhou');
});

// ------------------------------------------------- escopo de tenant para RLS

test('PG-T09 o tenant do RLS vem do membership CONFIRMADO, nunca da alegação', async () => {
  // ESTE É O TESTE MAIS IMPORTANTE DO ARQUIVO.
  //
  // Se `app.conta_id` fosse definido a partir do X-Tenant-Id que o cliente
  // mandou, o RLS passaria a liberar exatamente a conta que o atacante
  // escolhesse — e OB-28 (remover o filtro da aplicação e ainda assim não
  // vazar) falharia, porque o banco estaria obedecendo ao atacante.
  //
  // Por isso são DUAS variáveis, definidas em momentos diferentes:
  //   app.usuario_id — da sessão validada no servidor, antes de qualquer coisa;
  //   app.conta_id   — só DEPOIS de o membership provar que o ator pertence.
  const cliente = clienteFalso();
  const a = criarAdaptadorPg({pool: poolDe(cliente)});

  await a.comRequisicao(async ({definirAtor, definirConta}) => {
    await definirAtor('user-A');
    await definirConta('conta-A');
  });

  const sets = cliente.consultas.filter(c => /set_config/i.test(String(c.texto)));
  assert.equal(sets.length >= 2, true, 'não definiu as duas variáveis');
  assert.deepEqual(sets[0].valores.slice(0, 2), ['app.usuario_id', 'user-A']);
  assert.deepEqual(sets[1].valores.slice(0, 2), ['app.conta_id', 'conta-A']);
  // Ordem importa: a conta não pode ser definida antes do ator.
  assert.ok(
    cliente.consultas.findIndex(c => c.valores?.[0] === 'app.usuario_id')
    < cliente.consultas.findIndex(c => c.valores?.[0] === 'app.conta_id'),
    'definiu a conta antes do ator',
  );
});

test('PG-T10 a conexão é sempre devolvida e as variáveis limpas, mesmo com erro', async () => {
  // Conexão de pool que volta com `app.conta_id` de outra requisição é
  // vazamento entre contas pela porta dos fundos.
  const cliente = clienteFalso();
  const a = criarAdaptadorPg({pool: poolDe(cliente)});

  await assert.rejects(() => a.comRequisicao(async ({definirConta}) => {
    await definirConta('conta-A');
    throw new Error('falha no meio do trabalho');
  }), /falha no meio/);

  assert.equal(cliente.liberado, 1, 'não devolveu a conexão ao pool');
  const limpeza = cliente.consultas.at(-1);
  assert.match(String(limpeza.texto), /set_config/i);
  assert.ok(
    JSON.stringify(limpeza.valores ?? []).includes('app.conta_id'),
    'devolveu a conexão sem limpar o tenant',
  );
});

test('PG-T11 violação de constraint preserva o nome para a tradução de domínio', async () => {
  // 40 §6: a tradução de 409 casa contra mensagens do SQLite. No PostgreSQL o
  // nome vem em `error.constraint`. Se o adaptador engolir esse campo, todo
  // 409 de domínio vira CONFLICT genérico — e R-10 continuaria passando,
  // porque ele verifica o que NÃO aparece, não o código certo.
  const cliente = clienteFalso();
  cliente.query = async () => {
    throw Object.assign(new Error('duplicate key value violates unique constraint "ux_visita_ativa_placa"'),
      {code: '23505', constraint: 'ux_visita_ativa_placa'});
  };
  const a = criarAdaptadorPg({pool: poolDe(cliente)});

  await assert.rejects(
    () => a.comRequisicao(({db}) => db.prepare('INSERT INTO visita(id) VALUES(?)').bind('x').run()),
    erro => {
      assert.match(erro.message, /ux_visita_ativa_placa/,
        'perdeu o nome da constraint: a tradução de domínio não teria como casar');
      assert.equal(erro.code, '23505');
      return true;
    },
  );
});
