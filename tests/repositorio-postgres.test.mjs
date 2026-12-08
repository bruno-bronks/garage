// PG-04 (parcial) — o REPOSITÓRIO DE PRODUÇÃO rodando contra PostgreSQL real.
//
// Até aqui, os 300 testes da suíte exercitavam o repositório contra o duplo
// `node:sqlite`. Estes exercitam o MESMO `lib/core/repositorio.mjs`, sem
// alterar uma linha dele, através do adaptador de produção, contra PostgreSQL
// de verdade, com RLS ligado e com o papel restrito `garage_app`.
//
// É a diferença entre "o código deve funcionar no PostgreSQL" e "funcionou".
//
// LIMITE DECLARADO: isto é PG-04 **parcial**. Não é a suíte inteira rodando
// contra PostgreSQL. Os outros arquivos chamam `criarBancoDeTeste()` de forma
// SÍNCRONA e leem o handle `sqlite` direto; convertê-los exige tornar o preparo
// assíncrono em cada um. O que está coberto aqui são os caminhos cujo
// comportamento MUDA com o motor: numeração, isolamento, ciclo de vida,
// idempotência e tradução de constraint.
//
// Sem PostgreSQL acessível, estes testes são PULADOS, não aprovados.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {criarBancoPg, semearDuasContasPg, pgDisponivel} from './apoio/pg-teste.mjs';
import {criarRepositorio} from '../lib/core/repositorio.mjs';
import {criarAplicacao} from '../lib/servidor/aplicacao.mjs';

const AGORA = '2026-11-11T12:00:00.000Z';
const temPg = await pgDisponivel();
const pulo = temPg ? false : 'PostgreSQL de teste indisponível — PG-04 segue not_run, NÃO aprovado.';

const entrada = (c, over = {}) => ({
  contaId: c.contaId, atorId: c.usuarioId, clienteId: c.clienteId, veiculoId: c.veiculoId,
  placa: 'ABC1D23', tipo: 'OFI', reclamacao: 'Ruído na suspensão', chaves: 1,
  entradaDeclarada: '2026-11-11T09:00:00.000Z', instanteServidor: AGORA,
  requestId: 'req-' + Math.random().toString(36).slice(2), ...over,
});

/** Abre banco, semeia e entrega um executor com o escopo já resolvido. */
async function montar() {
  const banco = await criarBancoPg();
  const contas = await semearDuasContasPg(banco, AGORA);
  const como = (c, fn) => banco.comEscopo(
    {usuarioId: c.usuarioId, contaId: c.contaId},
    db => fn(criarRepositorio(db)),
  );
  return {banco, contas, como};
}

test('PG-04a o repositório de produção cria OS em PostgreSQL, sem alteração',
  {skip: pulo}, async () => {
    const {banco, contas, como} = await montar();
    try {
      const r = await como(contas.A, repo => repo.abrirVisitaComOS(entrada(contas.A)));
      assert.match(r.numero, /^OFI\d{4}\d{5}$/);
      assert.equal(r.sequencia, 1);

      const linha = await como(contas.A, repo =>
        repo.obterOS({contaId: contas.A.contaId, atorId: contas.A.usuarioId, ordemId: r.ordemId}));
      assert.equal(linha.status, 'open');
      assert.equal(linha.revisao, 1);
      assert.equal(linha.reclamacao, 'Ruído na suspensão');
    } finally {
      await banco.fechar();
    }
  });

test('PG-04b F01-T01 em PostgreSQL: OS de outra conta é indistinguível de inexistente',
  {skip: pulo}, async () => {
    // O mesmo adversarial da suíte SQLite, agora com RLS por baixo. Aqui ele
    // passa a ter DUAS camadas: o filtro da aplicação e a política do banco.
    const {banco, contas, como} = await montar();
    try {
      const r = await como(contas.A, repo => repo.abrirVisitaComOS(entrada(contas.A)));

      const visto = await como(contas.B, repo =>
        repo.obterOS({contaId: contas.B.contaId, atorId: contas.B.usuarioId, ordemId: r.ordemId}));
      assert.equal(visto, null, 'conta B enxergou OS da conta A');

      // E o membership de B não autoriza operar na conta A.
      await assert.rejects(
        () => como(contas.B, repo =>
          repo.obterOS({contaId: contas.A.contaId, atorId: contas.B.usuarioId, ordemId: r.ordemId})),
        /autoriza/i,
      );
    } finally {
      await banco.fechar();
    }
  });

test('PG-04c INV-02: número duplicado é barrado pela constraint, não pelo contador',
  {skip: pulo}, async () => {
    // OB-24. O contador é sabotado de propósito; a unicidade tem de segurar.
    const {banco, contas, como} = await montar();
    try {
      await como(contas.A, repo => repo.abrirVisitaComOS(entrada(contas.A)));
      await banco.admin("UPDATE contador_os SET valor = 0 WHERE conta_id = 'conta-A'");
      await banco.admin("UPDATE visita SET encerrada_em = 'x' WHERE conta_id = 'conta-A'");

      await assert.rejects(
        () => como(contas.A, repo => repo.abrirVisitaComOS(entrada(contas.A, {placa: 'ABC1D23'}))),
        erro => {
          // A tradução de domínio precisa ter casado: 409 com código, não
          // mensagem crua do banco (40, §6).
          assert.equal(erro.status, 409, `status ${erro.status}: ${erro.message}`);
          return true;
        },
      );
      const n = await banco.admin("SELECT count(*)::int AS c FROM ordem_servico WHERE conta_id='conta-A'");
      assert.equal(n.rows[0].c, 1, 'gravou OS com número duplicado');
    } finally {
      await banco.fechar();
    }
  });

test('PG-04d FR-003: índice parcial barra a segunda visita ativa da mesma placa',
  {skip: pulo}, async () => {
    const {banco, contas, como} = await montar();
    try {
      await como(contas.A, repo => repo.abrirVisitaComOS(entrada(contas.A)));
      await assert.rejects(
        () => como(contas.A, repo => repo.abrirVisitaComOS(entrada(contas.A))),
        erro => {
          assert.equal(erro.status, 409);
          assert.equal(erro.codigo, 'PLATE_HAS_ACTIVE_VISIT',
            `código errado (${erro.codigo}): a tradução de constraint não portou para PostgreSQL`);
          return true;
        },
      );
    } finally {
      await banco.fechar();
    }
  });

test('PG-04e ciclo de vida e quatro olhos valem igual em PostgreSQL',
  {skip: pulo}, async () => {
    const {banco, contas, como} = await montar();
    try {
      const r = await como(contas.A, repo => repo.abrirVisitaComOS(entrada(contas.A)));
      const comum = {
        contaId: contas.A.contaId, atorId: contas.A.usuarioId, ordemId: r.ordemId,
        instanteServidor: AGORA, requestId: 'req-cmd',
      };

      // Precondição obsoleta é recusada.
      await assert.rejects(
        () => como(contas.A, repo => repo.confirmarReparo({...comum, revisaoEsperada: 99})),
        /obsoleta/i,
      );

      const c = await como(contas.A, repo => repo.confirmarReparo({...comum, revisaoEsperada: 1}));
      assert.equal(c.revisao, 2);

      // Conta A tem um único usuário ativo: entrega é permitida, mas marcada.
      const e = await como(contas.A, repo => repo.entregar({...comum, revisaoEsperada: 2, entregueA: 'Quem retirou', pagamentoAcertadoForaDoSistema: true}));
      assert.equal(e.semSegregacao, true, 'não registrou a ausência de segregação');

      const linha = await banco.admin(
        'SELECT status, entrega_sem_segregacao FROM ordem_servico WHERE id = $1', [r.ordemId]);
      assert.equal(linha.rows[0].status, 'delivered');
      assert.equal(linha.rows[0].entrega_sem_segregacao, 1);
    } finally {
      await banco.fechar();
    }
  });

test('PG-04f idempotência e filtros opcionais funcionam no dialeto traduzido',
  {skip: pulo}, async () => {
    // Os dois pontos de porte medidos em 40, §2.3, exercitados de verdade:
    // `INSERT OR IGNORE` -> ON CONFLICT, e `(? IS NULL OR col = ?)` -> ::text.
    const {banco, contas, como} = await montar();
    try {
      await como(contas.A, repo => repo.abrirVisitaComOS(entrada(contas.A)));

      await como(contas.A, async repo => {
        await repo.registrarIdempotencia({
          contaId: contas.A.contaId, chave: 'k-0001-0001-0001', rota: 'POST /x',
          hash: 'h', status: 201, corpo: '{}', instante: AGORA,
        });
        // Repetir não pode falhar: é o ON CONFLICT DO NOTHING.
        await repo.registrarIdempotencia({
          contaId: contas.A.contaId, chave: 'k-0001-0001-0001', rota: 'POST /x',
          hash: 'h', status: 201, corpo: '{}', instante: AGORA,
        });
        const lido = await repo.lerIdempotencia({
          contaId: contas.A.contaId, chave: 'k-0001-0001-0001', rota: 'POST /x'});
        assert.equal(lido.status, 201);
      });

      // Filtro nulo e não nulo: é aqui que o cast ::text é obrigatório.
      const todas = await como(contas.A, repo =>
        repo.listarOS({contaId: contas.A.contaId, atorId: contas.A.usuarioId}));
      assert.equal(todas.length, 1);

      const abertas = await como(contas.A, repo =>
        repo.listarOS({contaId: contas.A.contaId, atorId: contas.A.usuarioId, status: 'open'}));
      assert.equal(abertas.length, 1);

      const entregues = await como(contas.A, repo =>
        repo.listarOS({contaId: contas.A.contaId, atorId: contas.A.usuarioId, status: 'delivered'}));
      assert.equal(entregues.length, 0);
    } finally {
      await banco.fechar();
    }
  });

test('PG-04g sessão: revogação relata a contagem certa (rowCount -> meta.changes)',
  {skip: pulo}, async () => {
    // 40, §2.4: o defeito que não quebraria nada visivelmente.
    const {banco, contas, como} = await montar();
    try {
      await como(contas.A, async repo => {
        const {token} = await repo.criarSessao({
          usuarioId: contas.A.usuarioId, instante: AGORA, duracaoSegundos: 3600});
        assert.deepEqual(await repo.validarSessao({token, instante: AGORA}),
          {usuarioId: contas.A.usuarioId});

        const r = await repo.revogarSessao({token, instante: AGORA});
        assert.equal(r.revogadas, 1, 'revogou mas relatou zero: rowCount não foi mapeado');
        assert.equal(await repo.validarSessao({token, instante: AGORA}), null);
      });
    } finally {
      await banco.fechar();
    }
  });

test('PG-04h updateClient sob garage_app: o RLS barra o UPDATE alheio mesmo sem o repositório',
  {skip: pulo}, async () => {
    // Duas camadas, testadas separadas. Primeiro o repositório (404 de
    // domínio). Depois SQL cru, com o escopo da conta A, mirando a linha da
    // conta B: é o que aconteceria se um defeito futuro pulasse a checagem do
    // repositório. Se o RLS estiver desligado ou sem FORCE, a linha muda.
    const {banco, contas, como} = await montar();
    try {
      await assert.rejects(
        () => como(contas.A, repo => repo.atualizarCliente({
          contaId: contas.A.contaId, atorId: contas.A.usuarioId, clienteId: contas.B.clienteId,
          nome: 'Invasor', telefone: '21912345678', email: null, revisaoEsperada: 1,
          instante: AGORA, requestId: 'req-pg-h1',
        })),
        e => e.status === 404,
      );

      const cru = await banco.comEscopo(
        {usuarioId: contas.A.usuarioId, contaId: contas.A.contaId}, db => db
        .prepare("UPDATE cliente SET nome = 'Invasor', revisao = revisao + 1 WHERE id = ?")
        .bind(contas.B.clienteId).run());
      assert.equal(cru.meta.changes, 0, 'RLS deixou a conta A alterar cliente da conta B');

      const b = (await banco.admin('SELECT nome, revisao FROM cliente WHERE id = $1',
        [contas.B.clienteId])).rows[0];
      assert.equal(b.nome, 'Cliente Sintético');
      assert.equal(Number(b.revisao), 1);

      // E o caminho legítimo funciona sob o mesmo papel restrito.
      const ok = await como(contas.A, repo => repo.atualizarCliente({
        contaId: contas.A.contaId, atorId: contas.A.usuarioId, clienteId: contas.A.clienteId,
        nome: 'Cliente Renomeado', telefone: '21912345678', email: null, revisaoEsperada: 1,
        instante: AGORA, requestId: 'req-pg-h2',
      }));
      assert.equal(ok.revisao, 2);
    } finally {
      await banco.fechar();
    }
  });

test('PG-04i login de A com sessão válida de B no navegador: conclui e reusa o usuário A',
  {skip: pulo}, async () => {
    // Reprodução do defeito de 30/11/2026 com o banco de verdade: papel
    // `garage_app`, FORCE RLS, e a aplicação montando o escopo como em
    // produção. O fake de autenticação faz o mesmo que `concluir()` do OIDC:
    // procura o usuário pelo e-mail e abre sessão.
    //
    // Antes da correção: a aplicação definia user-B como ator, a política de
    // `usuario` escondia a linha de A, e o INSERT do "usuário novo" violava a
    // unicidade do e-mail.
    const {banco} = await montar();
    try {
      const app = criarAplicacao({
        comRequisicao: fn => banco.comEscopo({}, (db, ctx) => fn(ctx)),
        ambiente: {},
        resolverIdentidade: async () => ({usuarioId: 'user-B'}),
        rotasDeAutenticacao: async (requisicao, repo) => {
          if (new URL(requisicao.url).pathname !== '/v1/auth/callback/google') return null;
          const usuarioId = await repo.registrarUsuarioDoProvedor({
            email: 'a@exemplo.test', nome: 'A', instante: AGORA,
          });
          await repo.criarSessao({usuarioId, instante: AGORA, duracaoSegundos: 60});
          return new Response(JSON.stringify({usuarioId}), {status: 200});
        },
        agora: () => AGORA,
      });

      const r = await app(new Request('https://g.test/v1/auth/callback/google?state=s&code=c'));
      assert.equal(r.status, 200, await r.clone().text());
      assert.equal((await r.json()).usuarioId, 'user-A', 'não reconheceu o usuário A já existente');

      const n = (await banco.admin(
        "SELECT count(*)::int AS n FROM usuario WHERE email = 'a@exemplo.test'")).rows[0].n;
      assert.equal(n, 1, 'criou um segundo usuário para o mesmo e-mail');
    } finally {
      await banco.fechar();
    }
  });

test('PG-04j listagem completa sob garage_app: a junção OS + visita + cliente + veículo não atravessa conta',
  {skip: pulo}, async () => {
    // A junção nova (ADR-017) é o lugar onde um JOIN sem `conta_id` poderia
    // trazer o cliente de B pendurado numa OS de A. Duas camadas: o
    // repositório, e SQL cru sem filtro de conta nenhum — só o RLS.
    const {banco, contas, como} = await montar();
    try {
      await como(contas.A, repo => repo.abrirVisitaComOS(entrada(contas.A)));
      await como(contas.B, repo => repo.abrirVisitaComOS(entrada(contas.B)));

      const lista = await como(contas.A, repo =>
        repo.listarOS({contaId: contas.A.contaId, atorId: contas.A.usuarioId}));
      assert.equal(lista.length, 1);
      assert.equal(lista[0].cliente_id, contas.A.clienteId);

      const cru = await banco.comEscopo(
        {usuarioId: contas.A.usuarioId, contaId: contas.A.contaId}, db => db.prepare(
          `SELECT o.id, c.id AS cliente, ve.id AS veiculo
             FROM ordem_servico o
             JOIN visita vi ON vi.id = o.visita_id
             JOIN cliente c ON c.id = vi.cliente_id
             JOIN veiculo ve ON ve.id = vi.veiculo_id`).all());
      const linhas = cru.results ?? [];
      assert.equal(linhas.length, 1, 'o RLS deixou a junção trazer linha de outra conta');
      assert.ok(!JSON.stringify(linhas).includes('conta-B') && !JSON.stringify(linhas).includes(contas.B.clienteId));
    } finally {
      await banco.fechar();
    }
  });

test('PG-04k entrega sob garage_app: o RLS barra marcar como entregue a OS de outra conta',
  {skip: pulo}, async () => {
    // ADR-018 põe a entrega na tela. A camada que não pode falhar é a do
    // banco: um UPDATE cru de status, no escopo de A, mirando a OS de B.
    const {banco, contas, como} = await montar();
    try {
      await como(contas.A, repo => repo.abrirVisitaComOS(entrada(contas.A)));
      const b = await como(contas.B, repo => repo.abrirVisitaComOS(entrada(contas.B)));

      await assert.rejects(
        () => como(contas.A, repo => repo.cancelar({
          contaId: contas.A.contaId, atorId: contas.A.usuarioId, ordemId: b.ordemId, motivo: 'x',
          revisaoEsperada: 1, instanteServidor: AGORA, requestId: 'req-pg-k1',
        })),
        e => e.status === 404,
      );

      const cru = await banco.comEscopo(
        {usuarioId: contas.A.usuarioId, contaId: contas.A.contaId}, db => db
          .prepare("UPDATE ordem_servico SET status = 'cancelled', motivo_cancelamento = 'invasor' WHERE id = ?")
          .bind(b.ordemId).run());
      assert.equal(cru.meta.changes, 0, 'RLS deixou A cancelar a OS de B');
      const linha = (await banco.admin('SELECT status FROM ordem_servico WHERE id = $1', [b.ordemId])).rows[0];
      assert.equal(linha.status, 'open');
    } finally {
      await banco.fechar();
    }
  });

test('PG-04l visitas sob garage_app: sem conta definida, zero linhas; com A, só as de A (o pátio lê a visita)',
  {skip: pulo}, async () => {
    const {banco, contas, como} = await montar();
    try {
      await como(contas.A, repo => repo.abrirVisitaComOS(entrada(contas.A)));
      await como(contas.B, repo => repo.abrirVisitaComOS(entrada(contas.B)));

      const sem = await banco.comEscopo({usuarioId: contas.A.usuarioId}, db =>
        db.prepare('SELECT id, encerrada_em FROM visita').all());
      assert.equal((sem.results ?? []).length, 0, 'sem app.conta_id o RLS deixou ver visitas');

      const deA = await banco.comEscopo({usuarioId: contas.A.usuarioId, contaId: contas.A.contaId}, db =>
        db.prepare('SELECT conta_id FROM visita').all());
      const linhas = deA.results ?? [];
      assert.equal(linhas.length, 1);
      assert.equal(linhas[0].conta_id, contas.A.contaId);
    } finally {
      await banco.fechar();
    }
  });
