// Arnês único: os MESMOS testes contra os dois motores.
//
//   node --test tests/*.test.mjs                  → duplo node:sqlite (padrão)
//   GARAGE_MOTOR=pg node --test tests/*.test.mjs  → PostgreSQL de verdade
//
// É isto que fecha PG-04: *"os testes atuais passam contra o adaptador
// PostgreSQL, sem alteração de asserção"*. Se as asserções fossem reescritas
// para o novo motor, a equivalência não teria sido demonstrada — teria sido
// definida.
//
// ---------------------------------------------------------------------------
// LEIA ISTO ANTES DE CONCLUIR QUALQUER COISA SOBRE RLS
//
// No modo `pg`, a suíte geral conecta com papel ADMINISTRATIVO, e o PostgreSQL
// **ignora o RLS para superusuário**. Isso é deliberado: estes testes medem o
// que sempre mediram — o filtro por `conta_id` feito pela APLICAÇÃO — agora
// sobre PostgreSQL. É equivalência de adaptador, não prova de RLS.
//
// Rodar a suíte inteira no modo `pg` e ver verde **NÃO** prova que o RLS
// protege nada. Quem prova isso são:
//   tests/rls-postgres.test.mjs        (PG-01, PG-02, PG-03 — OB-27, OB-28)
//   tests/repositorio-postgres.test.mjs (o repositório sob `garage_app`)
//
// Confundir as duas coisas seria exatamente o erro que OB-27 existe para
// impedir: concluir que a proteção está ligada porque os testes passaram.
// ---------------------------------------------------------------------------

import {criarBancoDeTeste, semearDuasContas} from './d1-sqlite.mjs';
import {traduzirSql} from '../../lib/core/pg-adapter.mjs';

export const MOTOR = process.env.GARAGE_MOTOR === 'pg' ? 'pg' : 'sqlite';

/** Em modo `pg`, carrega o arnês PostgreSQL só quando necessário. */
async function moduloPg() {
  return import('./pg-teste.mjs');
}

/**
 * Cria um banco de teste no motor selecionado.
 *
 * Devolve sempre a mesma interface, para o teste não saber em qual está:
 *   `db`      — binding consumido pelo repositório
 *   `uma`     — uma linha ou `null`
 *   `todas`   — todas as linhas
 *   `exec`    — comando sem retorno
 *   `fechar`  — libera
 */
export async function criarBanco() {
  if (MOTOR === 'sqlite') {
    const {db, sqlite, fechar} = criarBancoDeTeste();
    return {
      motor: 'sqlite',
      db,
      sqlite,
      async uma(sql, ...p) { return sqlite.prepare(sql).get(...p) ?? null; },
      async todas(sql, ...p) { return sqlite.prepare(sql).all(...p); },
      async exec(sql, ...p) {
        if (p.length === 0 && /;\s*\S/.test(sql)) return sqlite.exec(sql);
        return sqlite.prepare(sql).run(...p);
      },
      async fechar() { fechar(); },
    };
  }

  const {criarBancoPg} = await moduloPg();
  const banco = await criarBancoPg();
  // Conexão administrativa: ver o aviso no cabeçalho deste arquivo.
  const q = async (sql, p) => banco.admin(traduzirSql(sql), p);

  return {
    motor: 'pg',
    // O arnês PostgreSQL por baixo, para `semearContas` alcançar `admin`.
    _pg: banco,
    // O repositório recebe um `db` que não exige escopo, porque o papel
    // administrativo não é filtrado pelo RLS. O filtro medido aqui é o da
    // aplicação, igual ao modo sqlite.
    db: await banco.dbAdministrativo(),
    sqlite: null,
    async uma(sql, ...p) { return (await q(sql, p)).rows?.[0] ?? null; },
    async todas(sql, ...p) { return (await q(sql, p)).rows ?? []; },
    async exec(sql, ...p) {
      if (p.length === 0 && /;\s*\S/.test(sql)) return banco.admin(traduzirSql(sql));
      const r = await q(sql, p);
      return {changes: r.rowCount ?? 0};
    },
    async fechar() { await banco.fechar(); },
  };
}

/** Semeia duas contas no motor corrente. */
export async function semearContas(banco, agora = '2026-11-09T12:00:00.000Z') {
  if (banco.motor === 'sqlite') return semearDuasContas(banco.sqlite, agora);
  const {semearDuasContasPg} = await moduloPg();
  return semearDuasContasPg(banco._pg, agora);
}

/** Diz se o motor selecionado está acessível; usado para pular com motivo. */
export async function motorDisponivel() {
  if (MOTOR === 'sqlite') return true;
  const {pgDisponivel} = await moduloPg();
  return pgDisponivel();
}
