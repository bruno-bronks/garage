// Arnês de teste contra PostgreSQL REAL, pelo adaptador de produção.
//
// Diferente de `d1-sqlite.mjs`, que é um duplo, aqui nada é simulado: é o
// `pg`, o schema de `drizzle/pg/0001_core_f01.sql`, as políticas de RLS e o
// papel `garage_app` sem privilégio de dono.
//
// ISOLAMENTO ENTRE TESTES: cada teste ganha um SCHEMA próprio. Não é capricho
// — rodar testes adversariais de isolamento entre contas num banco onde outro
// teste deixou linhas produziria verde ou vermelho por acidente, e esse é o
// tipo de teste que não pode ter resultado por acidente.
//
// `garage_app` NÃO é dono do schema nem superusuário. É o mesmo papel que a
// aplicação usará, e é isso que faz o RLS valer aqui (OB-27).
import {readFileSync, readdirSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {criarAdaptadorPg} from '../../lib/core/pg-adapter.mjs';

// Importacao tardia: sem `node_modules`, este modulo ainda carrega e
// `pgDisponivel()` responde `false`, para os testes PULAREM em vez de
// explodirem. Um erro de modulo nao e o mesmo que "PostgreSQL ausente", e
// confundir os dois esconderia a diferenca entre nao rodou e nao existe.
let pg = null;
async function driver() {
  if (pg) return pg;
  ({default: pg} = await import('pg'));
  return pg;
}

// TODAS as migrations numeradas, em ordem. Aplicar so a 0001 faria o teste
// rodar contra um schema diferente do de producao — e foi assim que a
// circularidade da politica de `conta` passou batida ate 16/11/2026.
const DIR_PG = fileURLToPath(new URL('../../drizzle/pg/', import.meta.url));
const MIGRACOES = readdirSync(DIR_PG)
  .filter(n => /^\d{4}_.*\.sql$/.test(n))
  .sort()
  .map(n => DIR_PG + n);

/** URL do PostgreSQL de teste. Local e efêmero; nunca aponte para produção. */
export const URL_PG = process.env.GARAGE_PG_URL
  ?? 'postgres://postgres:teste-local-descartavel@127.0.0.1:5434/garage';

let disponivel = null;

/** Diz se há PostgreSQL acessível, sem derrubar a suíte quando não há. */
export async function pgDisponivel() {
  if (disponivel !== null) return disponivel;
  let pool;
  try {
    pool = new (await driver()).Pool({connectionString: URL_PG, connectionTimeoutMillis: 3000, max: 1});
    await pool.query('SELECT 1');
    disponivel = true;
  } catch {
    disponivel = false;
  } finally {
    await pool?.end().catch(() => {});
  }
  return disponivel;
}

let contador = 0;

/**
 * Cria um schema isolado com o núcleo aplicado e devolve o acesso por escopo.
 *
 * `comEscopo` imita uma requisição: define o ator (da sessão validada), depois
 * a conta (do membership confirmado), e só então entrega o `db`. É a mesma
 * ordem que `lib/core/pg-adapter.mjs` impõe em produção, e é o que faz o teste
 * medir o caminho real em vez de um atalho.
 */
export async function criarBancoPg() {
  const schema = `t_${process.pid}_${++contador}_${Math.random().toString(36).slice(2, 8)}`;
  const PG = await driver();
  const admin = new PG.Pool({connectionString: URL_PG, max: 2});

  await admin.query(`CREATE SCHEMA ${schema}`);
  // O schema entra no search_path ANTES da migração, para as tabelas nascerem
  // dentro dele e não em `public`.
  await admin.query(`SET search_path TO ${schema}`);
  const cliente = await admin.connect();
  try {
    await cliente.query(`SET search_path TO ${schema}`);
    for (const arquivo of MIGRACOES) await cliente.query(readFileSync(arquivo, 'utf8'));
    await cliente.query(`GRANT USAGE ON SCHEMA ${schema} TO garage_app`);
  } finally {
    cliente.release();
  }

  const clientesAdmin = [];
  const pool = new PG.Pool({connectionString: URL_PG, max: 4});
  const adaptador = criarAdaptadorPg({pool});

  return {
    schema,

    /** Executa como a aplicação executaria: papel restrito e escopo resolvido. */
    async comEscopo({usuarioId = null, contaId = null}, fn) {
      return adaptador.comRequisicao(async ctx => {
        // A ordem importa e é a mesma da produção: papel restrito primeiro,
        // senão as consultas de preparo rodariam com privilégio de dono.
        await ctx.db.prepare(`SET search_path TO ${schema}`).run();
        await ctx.db.prepare('SET ROLE garage_app').run();
        if (usuarioId) await ctx.definirAtor(usuarioId);
        if (contaId) await ctx.definirConta(contaId);
        return fn(ctx.db, ctx);
      });
    },

    /**
     * `db` com a forma do binding, sobre conexão ADMINISTRATIVA.
     *
     * Usado pela suíte geral (`GARAGE_MOTOR=pg`) para medir o filtro da
     * APLICAÇÃO sobre PostgreSQL, exatamente como ela media sobre o duplo
     * SQLite. O superusuário ignora o RLS, e isso é deliberado: a prova do RLS
     * é de `rls-postgres.test.mjs`, não desta. Ver o cabeçalho de `banco.mjs`.
     */
    async dbAdministrativo() {
      const cliente = await admin.connect();
      await cliente.query(`SET search_path TO ${schema}`);
      clientesAdmin.push(cliente);
      const umaConexao = {connect: async () => ({
        query: (t, v) => cliente.query(t, v),
        release() {},
      })};
      const adap = criarAdaptadorPg({pool: umaConexao});
      // A suíte geral não abre escopo por requisição: devolve um `db` direto,
      // amarrado a esta conexão, com a mesma superfície que o repositório usa.
      let interno = null;
      await adap.comRequisicao(async ctx => { interno = ctx.db; });
      return interno;
    },

    /**
     * Preparo e verificação fora do escopo da aplicação (papel administrativo).
     *
     * `search_path` vai numa consulta SEPARADA, sobre uma conexão dedicada: o
     * `pg` recusa múltiplos comandos num statement parametrizado, e juntar os
     * dois dá "cannot insert multiple commands into a prepared statement".
     */
    async admin(texto, valores = []) {
      const c = await admin.connect();
      try {
        await c.query(`SET search_path TO ${schema}`);
        return await c.query(texto, valores);
      } finally {
        c.release();
      }
    },

    async fechar() {
      for (const c of clientesAdmin) { try { c.release(); } catch { /* já solto */ } }
      await pool.end().catch(() => {});
      await admin.query(`DROP SCHEMA ${schema} CASCADE`).catch(() => {});
      await admin.end().catch(() => {});
    },
  };
}

/** Semeia duas contas, como `semearDuasContas` faz no duplo SQLite. */
export async function semearDuasContasPg(banco, agora = '2026-11-11T12:00:00.000Z') {
  // Sem parâmetros de propósito: um lote de vários comandos só roda pelo
  // protocolo simples. `agora` é constante de teste, não entrada de usuário.
  await banco.admin(`
    INSERT INTO conta(id,nome,criado_em) VALUES ('conta-A','Oficina A','${agora}'),('conta-B','Oficina B','${agora}');
    INSERT INTO usuario(id,email,nome,criado_em)
      VALUES ('user-A','a@exemplo.test','user-A','${agora}'),('user-B','b@exemplo.test','user-B','${agora}');
    INSERT INTO membership(id,usuario_id,conta_id,filial_id,papel,criado_em)
      VALUES ('mb-conta-A','user-A','conta-A',NULL,'gestor','${agora}'),
             ('mb-conta-B','user-B','conta-B',NULL,'gestor','${agora}');
    INSERT INTO cliente(id,conta_id,nome,telefone,criado_em,atualizado_em)
      VALUES ('cli-conta-A','conta-A','Cliente Sintético','11987654321','${agora}','${agora}'),
             ('cli-conta-B','conta-B','Cliente Sintético','11987654321','${agora}','${agora}');
    INSERT INTO veiculo(id,conta_id,cliente_id,placa,marca,modelo,cor,ano,km,criado_em)
      VALUES ('vei-conta-A','conta-A','cli-conta-A','ABC1D23','VW','Polo','Prata',2020,50000,'${agora}'),
             ('vei-conta-B','conta-B','cli-conta-B','ABC1D23','VW','Polo','Prata',2020,50000,'${agora}');
  `);

  return {
    A: {contaId: 'conta-A', usuarioId: 'user-A', clienteId: 'cli-conta-A', veiculoId: 'vei-conta-A'},
    B: {contaId: 'conta-B', usuarioId: 'user-B', clienteId: 'cli-conta-B', veiculoId: 'vei-conta-B'},
  };
}
