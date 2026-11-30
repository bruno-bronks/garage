// Duplo de teste do D1 sobre `node:sqlite`.
//
// POR QUE ISTO EXISTE: D1 é SQLite, então constraints, CHECK e índices parciais
// se comportam igual, e dá para provar o schema de verdade sem instalar nada.
// `node:sqlite` é da biblioteca padrão — a suíte continua rodando sem
// node_modules.
//
// O QUE ISTO **NÃO** PROVA, e não deve ser apresentado como provado:
//   - a semântica real de `batch()` do D1 sob concorrência e falha parcial;
//   - comportamento do driver, limites, timeouts e erros de rede do D1;
//   - qualquer coisa sobre a plataforma Cloudflare.
// O teste de integração contra o D1 real exige miniflare/wrangler e segue
// `not_run`. Ver 37, seção 6, "Não caracterizado".
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';

const MIGRACOES = [
  '../../drizzle/0001_core_f01.sql',
  '../../drizzle/0002_idempotencia.sql',
  '../../drizzle/0003_sessao.sql',
  '../../drizzle/0004_recepcao.sql',
  '../../drizzle/0005_cliente_revisao_e_retrato.sql',
  '../../drizzle/0006_km_na_visita.sql',
  '../../drizzle/0007_entrega_declarada.sql',
].map(rel => fileURLToPath(new URL(rel, import.meta.url)));

/** Resultado no formato que o repositório espera, imitando o D1. */
function envolver(stmt, sql, args) {
  const leitura = /^\s*(SELECT|WITH)/i.test(sql) || /RETURNING/i.test(sql);
  if (leitura) {
    return {
      first: () => stmt.get(...args) ?? null,
      all: () => ({results: stmt.all(...args)}),
      run: () => stmt.run(...args),
    };
  }
  return {
    first: () => stmt.get(...args) ?? null,
    all: () => ({results: stmt.all(...args)}),
    run: () => {
      const r = stmt.run(...args);
      return {success: true, meta: {changes: Number(r.changes ?? 0)}};
    },
  };
}

/**
 * Cria um banco em memória com a migration aplicada.
 * @returns {{db: object, sqlite: DatabaseSync, fechar: () => void}}
 */
export function criarBancoDeTeste() {
  const sqlite = new DatabaseSync(':memory:');
  sqlite.exec('PRAGMA foreign_keys = ON;');
  for (const arquivo of MIGRACOES) sqlite.exec(readFileSync(arquivo, 'utf8'));

  const db = {
    prepare(sql) {
      const stmt = sqlite.prepare(sql);
      return {
        bind: (...args) => envolver(stmt, sql, args),
        first: () => stmt.get() ?? null,
        all: () => ({results: stmt.all()}),
        run: () => stmt.run(),
      };
    },
    /**
     * Imita `batch()` do D1: tudo ou nada. O D1 real aplica o lote numa
     * transação implícita; aqui usa-se BEGIN/COMMIT explícito. É aproximação
     * suficiente para provar atomicidade lógica, não o driver.
     */
    async batch(declaracoes) {
      sqlite.exec('BEGIN');
      try {
        const saidas = declaracoes.map(d => d.run());
        sqlite.exec('COMMIT');
        return saidas;
      } catch (erro) {
        sqlite.exec('ROLLBACK');
        throw erro;
      }
    },
  };

  return {db, sqlite, fechar: () => sqlite.close()};
}

/** Semeia duas contas distintas, com usuário e membership em cada. */
export function semearDuasContas(sqlite, agora = '2026-11-09T12:00:00.000Z') {
  const ins = (sql, ...a) => sqlite.prepare(sql).run(...a);
  for (const [conta, usuario, email] of [
    ['conta-A', 'user-A', 'a@exemplo.test'],
    ['conta-B', 'user-B', 'b@exemplo.test'],
  ]) {
    ins('INSERT INTO conta(id,nome,criado_em) VALUES(?,?,?)', conta, `Oficina ${conta}`, agora);
    ins('INSERT INTO usuario(id,email,nome,criado_em) VALUES(?,?,?,?)', usuario, email, usuario, agora);
    ins(
      'INSERT INTO membership(id,usuario_id,conta_id,filial_id,papel,criado_em) VALUES(?,?,?,?,?,?)',
      `mb-${conta}`, usuario, conta, null, 'gestor', agora,
    );
    ins('INSERT INTO cliente(id,conta_id,nome,telefone,criado_em,atualizado_em) VALUES(?,?,?,?,?,?)',
      `cli-${conta}`, conta, 'Cliente Sintético', '11987654321', agora, agora);
    ins(
      'INSERT INTO veiculo(id,conta_id,cliente_id,placa,marca,modelo,cor,ano,km,criado_em) VALUES(?,?,?,?,?,?,?,?,?,?)',
      `vei-${conta}`, conta, `cli-${conta}`, 'ABC1D23', 'VW', 'Polo', 'Prata', 2020, 50000, agora,
    );
  }
  return {
    A: {contaId: 'conta-A', usuarioId: 'user-A', clienteId: 'cli-conta-A', veiculoId: 'vei-conta-A'},
    B: {contaId: 'conta-B', usuarioId: 'user-B', clienteId: 'cli-conta-B', veiculoId: 'vei-conta-B'},
  };
}
