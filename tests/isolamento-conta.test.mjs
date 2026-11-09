// Fatia F-01 — isolamento entre contas e invariantes do schema.
// Testes escritos ANTES da implementação (P2 do AGENTS.md).
//
// ESTES TESTES SÃO A CAMADA DE SEGURANÇA, NÃO A VERIFICAÇÃO DELA.
// `adr/ADR-013` trocou PostgreSQL por D1 por causa do orçamento zero, e D1 não
// tem RLS nem equivalente. Em PostgreSQL, um erro de consulta seria barrado
// pelo banco; aqui não há segunda camada. Por isso F01-T01 e F01-T02 são
// bloqueantes de P2 (OB-22), e nenhum deles pode ser afrouxado para "passar".
//
// Alcance: SQLite real via node:sqlite. Prova constraint, CHECK e índice
// parcial. NÃO prova a semântica de batch() do D1 sob concorrência real —
// isso exige miniflare e segue not_run.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync, readdirSync, statSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {join} from 'node:path';
import {criarBancoDeTeste, semearDuasContas} from './apoio/d1-sqlite.mjs';
import {criarRepositorio, ErroAutorizacao} from '../lib/core/repositorio.mjs';

const AGORA = '2026-11-09T12:00:00.000Z';

function montar() {
  const {db, sqlite, fechar} = criarBancoDeTeste();
  const contas = semearDuasContas(sqlite, AGORA);
  const repo = criarRepositorio(db);
  return {repo, sqlite, contas, fechar};
}

const entrada = (c, over = {}) => ({
  contaId: c.contaId,
  atorId: c.usuarioId,
  clienteId: c.clienteId,
  veiculoId: c.veiculoId,
  placa: 'ABC1D23',
  tipo: 'OFI',
  reclamacao: 'Ruído na suspensão dianteira',
  chaves: 1,
  entradaDeclarada: '2026-11-09T09:00:00.000Z',
  instanteServidor: AGORA,
  requestId: 'req-1',
  ...over,
});

test('F01-T01 ator da conta A não lê OS da conta B, nem descobre que ela existe', async () => {
  const {repo, contas, fechar} = montar();
  try {
    const daB = await repo.abrirVisitaComOS(entrada(contas.B));

    // mesmo id, tenant do atacante
    const vista = await repo.obterOS({
      contaId: contas.A.contaId, atorId: contas.A.usuarioId, ordemId: daB.ordemId,
    });
    assert.equal(vista, null, 'vazou OS de outra conta');

    // a resposta não pode distinguir "existe noutra conta" de "não existe"
    const inexistente = await repo.obterOS({
      contaId: contas.A.contaId, atorId: contas.A.usuarioId, ordemId: 'os-que-nunca-existiu',
    });
    assert.deepEqual(vista, inexistente, 'resposta revela existência de recurso alheio');

    // e a listagem também não traz
    const lista = await repo.listarOS({contaId: contas.A.contaId, atorId: contas.A.usuarioId});
    assert.equal(lista.length, 0);
  } finally {
    fechar();
  }
});

test('F01-T02 membership é resolvido no servidor: contaId do cliente não é prova', async () => {
  const {repo, contas, fechar} = montar();
  try {
    // ator de A declarando ser da conta B — é o cabeçalho forjado de D-10
    await assert.rejects(
      () => repo.listarOS({contaId: contas.B.contaId, atorId: contas.A.usuarioId}),
      ErroAutorizacao,
    );
    await assert.rejects(
      () => repo.abrirVisitaComOS(entrada({...contas.B, usuarioId: contas.A.usuarioId})),
      ErroAutorizacao,
    );
  } finally {
    fechar();
  }
});

test('F01-T02b membership revogado deixa de valer na requisição seguinte', async () => {
  const {repo, sqlite, contas, fechar} = montar();
  try {
    assert.equal((await repo.listarOS({contaId: contas.A.contaId, atorId: contas.A.usuarioId})).length, 0);
    sqlite.prepare('UPDATE membership SET revogado_em = ? WHERE conta_id = ?').run(AGORA, contas.A.contaId);
    await assert.rejects(
      () => repo.listarOS({contaId: contas.A.contaId, atorId: contas.A.usuarioId}),
      ErroAutorizacao,
      'revogação não teve efeito imediato',
    );
  } finally {
    fechar();
  }
});

test('F01-T08 cliente ou veículo de outra conta é recusado na criação', async () => {
  const {repo, contas, fechar} = montar();
  try {
    await assert.rejects(
      () => repo.abrirVisitaComOS(entrada(contas.A, {clienteId: contas.B.clienteId})),
      /cliente/i,
    );
    await assert.rejects(
      () => repo.abrirVisitaComOS(entrada(contas.A, {veiculoId: contas.B.veiculoId})),
      /ve[ií]culo/i,
    );
  } finally {
    fechar();
  }
});

test('F01-T04 duas OS na mesma conta recebem números distintos', async () => {
  const {repo, sqlite, contas, fechar} = montar();
  try {
    const a = await repo.abrirVisitaComOS(entrada(contas.A));
    // segunda visita precisa de outra placa: a primeira ainda está ativa
    sqlite.prepare(
      'INSERT INTO veiculo(id,conta_id,cliente_id,placa,marca,modelo,cor,ano,km,criado_em) VALUES(?,?,?,?,?,?,?,?,?,?)',
    ).run('vei-A2', contas.A.contaId, contas.A.clienteId, 'XYZ4K56', 'VW', 'Gol', 'Preto', 2019, 10, AGORA);
    const b = await repo.abrirVisitaComOS(entrada(contas.A, {veiculoId: 'vei-A2', placa: 'XYZ4K56'}));

    assert.equal(a.numero, 'OFI202600001');
    assert.equal(b.numero, 'OFI202600002');
    assert.notEqual(a.ordemId, b.ordemId);
  } finally {
    fechar();
  }
});

test('F01-T05 o mesmo número existe em duas contas: unicidade é POR CONTA', async () => {
  const {repo, contas, fechar} = montar();
  try {
    const a = await repo.abrirVisitaComOS(entrada(contas.A));
    const b = await repo.abrirVisitaComOS(entrada(contas.B));
    assert.equal(a.numero, 'OFI202600001');
    assert.equal(b.numero, 'OFI202600001'); // mesma string, contas diferentes
    assert.notEqual(a.ordemId, b.ordemId);
  } finally {
    fechar();
  }
});

test('OB-24 a constraint UNIQUE segura a colisão quando o contador mente', async () => {
  const {repo, sqlite, contas, fechar} = montar();
  try {
    await repo.abrirVisitaComOS(entrada(contas.A));
    // contador sabotado: volta para 0, como num restore ou import mal-feito
    sqlite.prepare('UPDATE contador_os SET valor = 0 WHERE conta_id = ?').run(contas.A.contaId);
    sqlite.prepare(
      'INSERT INTO veiculo(id,conta_id,cliente_id,placa,marca,modelo,cor,ano,km,criado_em) VALUES(?,?,?,?,?,?,?,?,?,?)',
    ).run('vei-A3', contas.A.contaId, contas.A.clienteId, 'QRS7T89', 'VW', 'Up', 'Azul', 2018, 10, AGORA);

    await assert.rejects(
      () => repo.abrirVisitaComOS(entrada(contas.A, {veiculoId: 'vei-A3', placa: 'QRS7T89'})),
      /UNIQUE|n[uú]mero/i,
      'o contador sabotado emitiu número repetido sem o banco barrar',
    );
    const n = sqlite.prepare('SELECT COUNT(*) c FROM ordem_servico WHERE conta_id = ?').get(contas.A.contaId).c;
    assert.equal(n, 1, 'gravou OS com número duplicado');
  } finally {
    fechar();
  }
});

test('ADR-012 uma visita aceita OFI e PIN, mas não dois do mesmo tipo', async () => {
  const {repo, contas, fechar} = montar();
  try {
    const os1 = await repo.abrirVisitaComOS(entrada(contas.A, {tipo: 'OFI'}));
    const os2 = await repo.acrescentarOS({
      contaId: contas.A.contaId, atorId: contas.A.usuarioId, visitaId: os1.visitaId,
      tipo: 'PIN', reclamacao: 'Funilaria na porta dianteira', chaves: 1,
      instanteServidor: AGORA, requestId: 'req-2',
    });
    assert.equal(os2.numero, 'PIN202600001'); // sequência própria do tipo

    await assert.rejects(
      () => repo.acrescentarOS({
        contaId: contas.A.contaId, atorId: contas.A.usuarioId, visitaId: os1.visitaId,
        tipo: 'OFI', reclamacao: 'Outra coisa mecânica', chaves: 1,
        instanteServidor: AGORA, requestId: 'req-3',
      }),
      /UNIQUE|tipo/i,
      'aceitou duas OS do mesmo tipo na mesma visita',
    );
  } finally {
    fechar();
  }
});

test('FR-003 uma placa não tem duas visitas ativas na mesma conta', async () => {
  const {repo, sqlite, contas, fechar} = montar();
  try {
    const v1 = await repo.abrirVisitaComOS(entrada(contas.A));
    await assert.rejects(
      () => repo.abrirVisitaComOS(entrada(contas.A)),
      /UNIQUE|visita|placa/i,
    );
    // a mesma placa em OUTRA conta é livre: a fronteira é a conta
    await repo.abrirVisitaComOS(entrada(contas.B));
    // e depois de encerrada, a placa pode voltar
    sqlite.prepare('UPDATE visita SET encerrada_em = ? WHERE id = ?').run(AGORA, v1.visitaId);
    const v2 = await repo.abrirVisitaComOS(entrada(contas.A));
    assert.notEqual(v2.visitaId, v1.visitaId);
  } finally {
    fechar();
  }
});

test('AUD-04 instante declarado e instante do servidor ficam em colunas distintas', async () => {
  const {repo, sqlite, contas, fechar} = montar();
  try {
    const r = await repo.abrirVisitaComOS(entrada(contas.A, {
      entradaDeclarada: '2025-01-02T10:00:00.000Z', // operador digita ano passado
      instanteServidor: AGORA,
    }));
    const v = sqlite.prepare('SELECT * FROM visita WHERE id = ?').get(r.visitaId);
    assert.equal(v.entrada_declarada, '2025-01-02T10:00:00.000Z');
    assert.equal(v.entrada_servidor, AGORA);
    // D2.3: o ano do número vem do servidor, não do que foi digitado
    assert.equal(r.numero, 'OFI202600001', 'o ano do número seguiu a data declarada');
  } finally {
    fechar();
  }
});

test('OB-21 nenhum SQL fora do repositório: ponto único de acesso', () => {
  // Sem RLS, se o SQL se espalhar não existe lugar onde garantir que todo
  // acesso é filtrado por conta. Este teste é o que mantém a regra viva.
  const raiz = fileURLToPath(new URL('../', import.meta.url));
  const permitidos = new Set([
    'lib/core/repositorio.mjs',
    // LEGADO, com remoção prevista: lib/olp-vault.mjs tem `prepare` solto e é
    // a origem de D-10. ADR-011 descarta integration_secrets depois que todos
    // recadastrarem a chave. Quando isso acontecer, esta linha sai — e o teste
    // passa a barrar qualquer reincidência.
    'lib/olp-vault.mjs',
  ]);

  const infratores = [];
  const varrer = dir => {
    for (const nome of readdirSync(join(raiz, dir))) {
      const rel = `${dir}/${nome}`;
      if (statSync(join(raiz, rel)).isDirectory()) {
        varrer(rel);
        continue;
      }
      if (!/\.(mjs|mts|ts|js)$/.test(nome)) continue;
      const texto = readFileSync(join(raiz, rel), 'utf8');
      if (/\.prepare\s*\(/.test(texto) && !permitidos.has(rel)) infratores.push(rel);
    }
  };
  for (const dir of ['lib', 'worker', 'app']) varrer(dir);

  assert.deepEqual(infratores, [],
    `SQL fora do repositório: ${infratores.join(', ')}. Mover para lib/core/repositorio.mjs (OB-21).`);
});

test('NFR-011 toda criação grava auditoria, sem dado pessoal nem placa', async () => {
  const {repo, sqlite, contas, fechar} = montar();
  try {
    const r = await repo.abrirVisitaComOS(entrada(contas.A));
    const linhas = sqlite.prepare('SELECT * FROM auditoria WHERE conta_id = ?').all(contas.A.contaId);
    assert.equal(linhas.length, 1);
    const a = linhas[0];
    assert.equal(a.ator_id, contas.A.usuarioId);
    assert.equal(a.ordem_id, r.ordemId);
    assert.equal(a.request_id, 'req-1');
    assert.ok(a.instante && a.origem && a.acao);

    const texto = JSON.stringify(a);
    for (const proibido of ['ABC1D23', 'Cliente Sintético', '11987654321']) {
      assert.ok(!texto.includes(proibido), `auditoria vazou dado proibido: ${proibido}`);
    }
  } finally {
    fechar();
  }
});
