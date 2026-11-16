// PG-01, PG-02, PG-03 — prova de que o RLS está ATIVO. (OB-27, OB-28)
//
// Estes são os testes que justificam a `adr/ADR-014` inteira. Sem eles, o RLS
// é promessa: estaria escrito no esquema e ninguém saberia se protege.
//
// POR QUE PRECISAM DE POSTGRESQL DE VERDADE: não há como simular RLS. O duplo
// `node:sqlite` que a suíte usa no resto não tem o conceito, e fingir que tem
// seria construir um teste que passa enquanto a proteção está desligada — que
// é exatamente o modo de falha de OB-27.
//
// Falavam com o banco por `docker exec psql` até 11/11/2026. Isso os fazia
// PULAR no CI, onde o PostgreSQL é um serviço e não um contêiner com nome
// conhecido — ou seja, a prova de isolamento rodava só na máquina de quem
// desenvolve. Agora usam o driver `pg`, o mesmo da produção, e rodam nos dois
// lugares.
//
// SEM POSTGRESQL ACESSÍVEL ELES SÃO **PULADOS, NÃO APROVADOS**. `node --test`
// reporta `skipped` separado de `pass`, e o CI lista os pulados em voz alta.
// `AGENTS.md`: `not_run` nunca vira `passed` por inferência.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {URL_PG, pgDisponivel} from './apoio/pg-teste.mjs';

const temPg = await pgDisponivel();
const pulo = temPg ? false
  : `PostgreSQL de teste indisponível (${URL_PG}). PG-01/02/03 seguem not_run — NÃO aprovados.`;

/** Pool só destes testes; aberto apenas quando há banco. */
let pool = null;
async function conectar() {
  if (!pool) {
    const {default: pg} = await import('pg');
    pool = new pg.Pool({connectionString: URL_PG, max: 4});
  }
  return pool.connect();
}

/**
 * Roda um roteiro numa conexão dedicada e devolve o resultado da última
 * consulta. Conexão dedicada é obrigatório: `SET ROLE` e `SET app.*` são
 * estado de sessão, e com o pool escolhendo conexão a cada consulta metade
 * rodaria fora do escopo.
 */
async function roteiro(comandos) {
  const c = await conectar();
  try {
    let ultimo = null;
    for (const [texto, valores] of comandos) ultimo = await c.query(texto, valores);
    return ultimo;
  } finally {
    await c.query('RESET ROLE').catch(() => {});
    c.release();
  }
}

const comoApp = (conta, consulta, valores) => roteiro([
  ['SET ROLE garage_app', []],
  [`SELECT set_config('app.conta_id', $1, false)`, [conta ?? '']],
  [consulta, valores ?? []],
]);

/** Estado limpo e conhecido antes de cada teste. */
async function semear() {
  const c = await conectar();
  try {
    await c.query(`SELECT set_config('app.conta_id', '', false)`);
    await c.query('TRUNCATE ordem_servico, visita, veiculo, cliente, membership, usuario, conta CASCADE');
    await c.query(`INSERT INTO conta(id,nome,criado_em) VALUES ('conta-A','A','t'),('conta-B','B','t')`);
    await c.query(`INSERT INTO usuario(id,email,nome,criado_em)
      VALUES ('user-A','a@x.test','A','t'),('user-B','b@x.test','B','t')`);
    await c.query(`INSERT INTO membership(id,usuario_id,conta_id,papel,criado_em)
      VALUES ('m-A','user-A','conta-A','gestor','t'),('m-B','user-B','conta-B','gestor','t')`);
    await c.query(`INSERT INTO cliente(id,conta_id,nome,telefone,criado_em,atualizado_em)
      VALUES ('cli-A','conta-A','Cliente A','1','t','t'),('cli-B','conta-B','Cliente B','2','t','t')`);
  } finally {
    c.release();
  }
}

test('PG-01 (OB-28) sem o filtro da aplicação, o banco ainda barra a conta alheia',
  {skip: pulo}, async () => {
    // ESTE É O TESTE. A consulta NÃO tem `WHERE conta_id` — é exatamente o
    // cenário de um erro de programação no repositório. Se o RLS estiver
    // fazendo efeito, a linha da outra conta não aparece mesmo assim.
    await semear();
    const visto = await comoApp('conta-A', `SELECT string_agg(id, ',' ORDER BY id) AS ids FROM cliente`);
    assert.equal(visto.rows[0].ids, 'cli-A', 'o RLS não barrou: a aplicação viu dado de outra conta');

    const alheio = await comoApp('conta-A', `SELECT count(*)::int AS n FROM cliente WHERE id = 'cli-B'`);
    assert.equal(alheio.rows[0].n, 0, 'id alheio conhecido atravessou o RLS');
  });

test('PG-02 (OB-27) superusuário IGNORA o RLS — por isso a aplicação não pode ser um',
  {skip: pulo}, async () => {
    // A armadilha de OB-27, demonstrada em vez de descrita: com a MESMA
    // política e o MESMO escopo, o superusuário vê as duas contas. Se a
    // aplicação conectar assim, o RLS existe no esquema e não protege nada —
    // e todo o resto da suíte continuaria verde.
    await semear();
    const comoSuper = await roteiro([
      [`SELECT set_config('app.conta_id', 'conta-A', false)`, []],
      ['SELECT count(*)::int AS n FROM cliente', []],
    ]);
    const app = await comoApp('conta-A', 'SELECT count(*)::int AS n FROM cliente');

    assert.equal(comoSuper.rows[0].n, 2, 'o superusuário deixou de ignorar o RLS; a premissa mudou');
    assert.equal(app.rows[0].n, 1);
    assert.notEqual(comoSuper.rows[0].n, app.rows[0].n,
      'superusuário e aplicação veem o mesmo: o teste perdeu o poder de detectar o erro');
  });

test('PG-02b (OB-27) FORCE ROW LEVEL SECURITY está ligado em toda tabela de negócio',
  {skip: pulo}, async () => {
    // Sem FORCE, o RLS não se aplica ao DONO da tabela. Como as tabelas nascem
    // de um papel administrativo, omitir o FORCE deixa a proteção desligada
    // sem nenhum sinal.
    const semForce = await roteiro([[`
      SELECT coalesce(string_agg(relname, ',' ORDER BY relname), '') AS t
        FROM pg_class WHERE relkind = 'r' AND relrowsecurity AND NOT relforcerowsecurity`, []]]);
    assert.equal(semForce.rows[0].t, '', `tabelas com RLS ligado mas SEM FORCE: ${semForce.rows[0].t}`);

    const semRls = await roteiro([[`
      SELECT coalesce(string_agg(c.relname, ',' ORDER BY c.relname), '') AS t
        FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
       WHERE n.nspname = current_schema() AND c.relkind = 'r' AND NOT c.relrowsecurity`, []]]);
    assert.equal(semRls.rows[0].t, '', `tabelas de negócio SEM RLS: ${semRls.rows[0].t}`);
  });

test('PG-03 escopo não definido devolve ZERO linhas, nunca todas',
  {skip: pulo}, async () => {
    // O modo de falha precisa ser fechado. Se esquecer de definir o escopo
    // devolvesse tudo, um defeito no adaptador viraria vazamento geral.
    await semear();
    const vazio = await comoApp('', 'SELECT count(*)::int AS n FROM cliente');
    assert.equal(vazio.rows[0].n, 0, 'sem escopo a aplicação viu dados: o modo de falha está aberto');
  });

test('PG-03b WITH CHECK impede PLANTAR linha em conta alheia',
  {skip: pulo}, async () => {
    // Só `USING` filtraria a leitura e deixaria o INSERT passar. Escrever na
    // conta de outra oficina é tão grave quanto ler.
    await semear();
    await assert.rejects(
      () => comoApp('conta-A', `INSERT INTO cliente(id,conta_id,nome,telefone,criado_em,atualizado_em)
              VALUES ('invasor','conta-B','Plantado','9','t','t')`),
      erro => {
        assert.match(String(erro.message), /row-level security/i);
        return true;
      },
    );
  });

test('PG-03c membership é filtrado pelo USUÁRIO, não pela conta',
  {skip: pulo}, async () => {
    // `membership` é a tabela que RESOLVE o escopo, então não pode depender
    // dele — seria circular. É o que permite descobrir a que contas a pessoa
    // pertence sem já estar dentro de uma.
    await semear();
    const visto = await roteiro([
      ['SET ROLE garage_app', []],
      [`SELECT set_config('app.usuario_id', 'user-A', false)`, []],
      [`SELECT coalesce(string_agg(conta_id, ',' ORDER BY conta_id), '') AS c FROM membership`, []],
    ]);
    assert.equal(visto.rows[0].c, 'conta-A', 'o membership vazou vínculo de outra pessoa');
  });

test('fecha o pool do RLS', {skip: pulo}, async () => {
  await pool?.end();
  pool = null;
});

test('PG-04 (regressao de producao) /v1/me/tenants funciona ANTES de existir escopo de conta',
  {skip: pulo}, async () => {
    // DEFEITO REAL, encontrado em producao em 16/11/2026: a rota devolvia
    // `{"items":[]}` com o membership gravado. `listarMembership` faz
    // `JOIN conta`, e a politica da conta exigia `id = app_conta_atual()` —
    // mas essa rota roda ANTES de haver escopo, porque e ela que o descobre.
    //
    // A mesma circularidade que 0001 ja tratava para `membership`, e que eu
    // nao estendi para as tabelas lidas JUNTO.
    await semear();
    const r = await roteiro([
      ['SET ROLE garage_app', []],
      [`SELECT set_config('app.usuario_id', 'user-A', false)`, []],
      // SEM definir app.conta_id: e exatamente o estado da rota.
      [`SELECT coalesce(string_agg(c.nome, ',' ORDER BY c.nome), '') AS nomes
          FROM membership m JOIN conta c ON c.id = m.conta_id`, []],
    ]);
    assert.equal(r.rows[0].nomes, 'A',
      'o JOIN com conta devolveu vazio: a politica da conta voltou a ser circular');
  });

test('PG-04b a conta de terceiro continua invisivel mesmo com a politica ampliada',
  {skip: pulo}, async () => {
    // A correcao permite ler a conta em que o ATOR tem membership. Este teste
    // e o que garante que ela nao permitiu mais do que isso: user-A nao pode
    // ver a conta-B, nem pelo JOIN nem direto.
    await semear();
    const direto = await roteiro([
      ['SET ROLE garage_app', []],
      [`SELECT set_config('app.usuario_id', 'user-A', false)`, []],
      [`SELECT count(*)::int AS n FROM conta WHERE id = 'conta-B'`, []],
    ]);
    assert.equal(direto.rows[0].n, 0, 'user-A enxergou a conta-B');

    const todas = await roteiro([
      ['SET ROLE garage_app', []],
      [`SELECT set_config('app.usuario_id', 'user-A', false)`, []],
      ['SELECT count(*)::int AS n FROM conta', []],
    ]);
    assert.equal(todas.rows[0].n, 1, 'user-A viu mais de uma conta');
  });

test('PG-04c membership revogado deixa de dar visibilidade da conta',
  {skip: pulo}, async () => {
    // A politica exige `revogado_em IS NULL`. Sem isso, desligar alguem da
    // oficina deixaria a conta visivel para sempre.
    await semear();
    await roteiro([[`UPDATE membership SET revogado_em = 'x' WHERE usuario_id = 'user-A'`, []]]);
    const r = await roteiro([
      ['SET ROLE garage_app', []],
      [`SELECT set_config('app.usuario_id', 'user-A', false)`, []],
      ['SELECT count(*)::int AS n FROM conta', []],
    ]);
    assert.equal(r.rows[0].n, 0, 'membership revogado ainda da visibilidade da conta');
  });
