// PG-01, PG-02, PG-03 — prova de que o RLS está ATIVO. (OB-27, OB-28)
//
// Estes são os testes que justificam a `adr/ADR-014` inteira. Sem eles, o RLS
// é promessa: estaria escrito no esquema e ninguém saberia se protege.
//
// POR QUE ELES PRECISAM DE POSTGRESQL DE VERDADE: não há como simular RLS. O
// duplo `node:sqlite` que a suíte usa em todo o resto não tem o conceito, e
// fingir que tem seria construir um teste que passa enquanto a proteção está
// desligada — que é exatamente o modo de falha de OB-27.
//
// SEM POSTGRESQL ACESSÍVEL, ESTES TESTES SÃO **PULADOS, NÃO APROVADOS**.
// O `node --test` reporta `skipped` separado de `pass`, então a contagem da
// suíte não infla. `AGENTS.md`: `not_run` nunca vira `passed` por inferência.
//
// Como rodar localmente:
//   docker run -d --name garage-pg-teste -e POSTGRES_PASSWORD=... \
//     -e POSTGRES_DB=garage -p 127.0.0.1:5434:5432 postgres:17-alpine
//   docker exec ... psql -U postgres -d garage -f drizzle/pg/0001_core_f01.sql
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';

const CONTEINER = process.env.GARAGE_PG_CONTAINER ?? 'garage-pg-teste';
const BANCO = process.env.GARAGE_PG_DB ?? 'garage';

/** Roda SQL no contêiner e devolve as linhas em bruto. `null` se indisponível. */
function sql(texto, {esperaErro = false} = {}) {
  try {
    const saida = execFileSync(
      'docker',
      ['exec', '-i', CONTEINER, 'psql', '-U', 'postgres', '-d', BANCO, '-tAq', '-v', 'ON_ERROR_STOP=1'],
      {input: texto, encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'], timeout: 20000},
    );
    if (esperaErro) return {erro: null, saida: saida.trim()};
    return saida.trim();
  } catch (erro) {
    if (esperaErro) return {erro: String(erro.stderr ?? erro.message), saida: null};
    return null;
  }
}

const disponivel = (() => {
  const r = sql('SELECT 1');
  return r === '1';
})();

const motivoPulo = `PostgreSQL de teste indisponível (contêiner "${CONTEINER}"). `
  + 'PG-01/02/03 seguem not_run — NÃO são aprovados por omissão.';

/** Estado limpo e conhecido para cada teste. */
function semear() {
  sql(`
    SET app.conta_id = '';
    TRUNCATE ordem_servico, visita, veiculo, cliente, membership, usuario, conta CASCADE;
    INSERT INTO conta(id,nome,criado_em) VALUES ('conta-A','A','t'),('conta-B','B','t');
    INSERT INTO usuario(id,email,nome,criado_em) VALUES ('user-A','a@x.test','A','t'),('user-B','b@x.test','B','t');
    INSERT INTO membership(id,usuario_id,conta_id,papel,criado_em)
      VALUES ('m-A','user-A','conta-A','gestor','t'),('m-B','user-B','conta-B','gestor','t');
    INSERT INTO cliente(id,conta_id,nome,telefone,criado_em,atualizado_em)
      VALUES ('cli-A','conta-A','Cliente A','1','t','t'),('cli-B','conta-B','Cliente B','2','t','t');
  `);
}

test('PG-01 (OB-28) sem o filtro da aplicação, o banco ainda barra a conta alheia',
  {skip: disponivel ? false : motivoPulo}, () => {
    // ESTE É O TESTE. A consulta NÃO tem `WHERE conta_id` — é exatamente o
    // cenário de um erro de programação no repositório. Se o RLS estiver
    // fazendo efeito, a linha da outra conta não aparece mesmo assim.
    semear();
    const visto = sql(`
      SET ROLE garage_app;
      SET app.conta_id = 'conta-A';
      SELECT string_agg(id, ',' ORDER BY id) FROM cliente;
    `);
    assert.equal(visto, 'cli-A', 'o RLS não barrou: a aplicação viu dado de outra conta');

    // E pedir explicitamente o id alheio também não devolve nada.
    const alheio = sql(`
      SET ROLE garage_app;
      SET app.conta_id = 'conta-A';
      SELECT count(*) FROM cliente WHERE id = 'cli-B';
    `);
    assert.equal(alheio, '0', 'id alheio conhecido atravessou o RLS');
  });

test('PG-02 (OB-27) superusuário IGNORA o RLS — por isso a aplicação não pode ser um',
  {skip: disponivel ? false : motivoPulo}, () => {
    // Esta é a armadilha de OB-27, demonstrada em vez de descrita: com a MESMA
    // política e o MESMO escopo, o superusuário vê as duas contas. Se a
    // aplicação conectar assim, o RLS existe no esquema e não protege nada —
    // e todo o resto da suíte continuaria verde.
    semear();
    const comoSuper = sql(`SET app.conta_id = 'conta-A'; SELECT count(*) FROM cliente;`);
    const comoApp = sql(`SET ROLE garage_app; SET app.conta_id = 'conta-A'; SELECT count(*) FROM cliente;`);

    assert.equal(comoSuper, '2', 'o superusuário deixou de ignorar o RLS; a premissa mudou');
    assert.equal(comoApp, '1');
    assert.notEqual(comoSuper, comoApp,
      'superusuário e aplicação veem o mesmo: o teste perdeu o poder de detectar o erro');
  });

test('PG-02b (OB-27) FORCE ROW LEVEL SECURITY está ligado em toda tabela de negócio',
  {skip: disponivel ? false : motivoPulo}, () => {
    // Sem FORCE, o dono da tabela escapa da política. Como as tabelas são
    // criadas por papel administrativo, omitir o FORCE deixa a proteção
    // desligada sem nenhum sinal.
    const semForce = sql(`
      SELECT string_agg(relname, ',' ORDER BY relname) FROM pg_class
       WHERE relkind = 'r' AND relrowsecurity AND NOT relforcerowsecurity;
    `);
    assert.equal(semForce, '', `tabelas com RLS ligado mas SEM FORCE: ${semForce}`);

    const semRls = sql(`
      SELECT string_agg(c.relname, ',' ORDER BY c.relname)
        FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
       WHERE n.nspname = 'public' AND c.relkind = 'r' AND NOT c.relrowsecurity;
    `);
    assert.equal(semRls, '', `tabelas de negócio SEM RLS: ${semRls}`);
  });

test('PG-03 escopo não definido devolve ZERO linhas, nunca todas',
  {skip: disponivel ? false : motivoPulo}, () => {
    // O modo de falha precisa ser fechado. Se esquecer de definir o escopo
    // devolvesse tudo, um defeito no adaptador viraria vazamento geral.
    semear();
    const vazio = sql(`SET ROLE garage_app; SET app.conta_id = ''; SELECT count(*) FROM cliente;`);
    assert.equal(vazio, '0', 'sem escopo a aplicação viu dados: o modo de falha está aberto');
  });

test('PG-03b WITH CHECK impede PLANTAR linha em conta alheia',
  {skip: disponivel ? false : motivoPulo}, () => {
    // Só `USING` filtraria a leitura e deixaria o INSERT passar. Escrever na
    // conta de outra oficina é tão grave quanto ler.
    semear();
    const r = sql(`
      SET ROLE garage_app;
      SET app.conta_id = 'conta-A';
      INSERT INTO cliente(id,conta_id,nome,telefone,criado_em,atualizado_em)
        VALUES ('invasor','conta-B','Plantado','9','t','t');
    `, {esperaErro: true});
    assert.ok(r.erro, 'o INSERT em conta alheia foi aceito');
    assert.match(r.erro, /row-level security/i);
  });

test('PG-03c membership é filtrado pelo USUÁRIO, não pela conta',
  {skip: disponivel ? false : motivoPulo}, () => {
    // `membership` é a tabela que RESOLVE o escopo, então não pode depender
    // dele — seria circular. É o que permite descobrir a que contas a pessoa
    // pertence sem já estar dentro de uma.
    semear();
    const visto = sql(`
      SET ROLE garage_app;
      SET app.usuario_id = 'user-A';
      SELECT string_agg(conta_id, ',' ORDER BY conta_id) FROM membership;
    `);
    assert.equal(visto, 'conta-A', 'o membership vazou vínculo de outra pessoa');
  });
