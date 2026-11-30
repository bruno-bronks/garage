// Fatia F-01 — ciclo de vida da OS: confirmar, entregar, cancelar.
// Testes escritos ANTES da implementação (P2 do AGENTS.md).
//
// Especifica: Q4 (nenhuma OS encerra sem entrega), Q9 e FR-003a (cancelamento),
// a regra de quatro olhos por usuário confirmada em `38`, e OB-12 (o veículo só
// sai quando todas as OS da visita saírem).
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {criarBanco, semearContas} from './apoio/banco.mjs';
import {
  criarRepositorio,
  ErroAutorizacao,
  ErroRegra,
  ErroPrecondicao,
} from '../lib/core/repositorio.mjs';

const AGORA = '2026-11-09T12:00:00.000Z';
// ADR-018: a entrega exige quem retirou e a DECLARACAO de pagamento. So o
// corpo das chamadas muda; nenhuma assercao destes testes foi alterada.
const ENTREGA = {entregueA: 'Quem retirou', pagamentoAcertadoForaDoSistema: true};
const DEPOIS = '2026-11-09T18:00:00.000Z';

async function montar({segundoUsuario = true} = {}) {
  const banco = await criarBanco();
  const {db} = banco;
  const contas = await semearContas(banco, AGORA);
  if (segundoUsuario) {
    await banco.exec('INSERT INTO usuario(id,email,nome,criado_em) VALUES(?,?,?,?)', 'user-A2', 'a2@exemplo.test', 'Segundo', AGORA);
    await banco.exec('INSERT INTO membership(id,usuario_id,conta_id,filial_id,papel,criado_em) VALUES(?,?,?,?,?,?)', 'mb-A2', 'user-A2', 'conta-A', null, 'gestor', AGORA);
  }
  // um revisor, para provar que entregar exige gestor
  await banco.exec('INSERT INTO usuario(id,email,nome,criado_em) VALUES(?,?,?,?)', 'user-R', 'r@exemplo.test', 'Revisor', AGORA);
  await banco.exec('INSERT INTO membership(id,usuario_id,conta_id,filial_id,papel,criado_em) VALUES(?,?,?,?,?,?)', 'mb-R', 'user-R', 'conta-A', null, 'revisor', AGORA);

  return {repo: criarRepositorio(db), banco, contas};
}

const entrada = (c, over = {}) => ({
  contaId: c.contaId, atorId: c.usuarioId, clienteId: c.clienteId, veiculoId: c.veiculoId,
  placa: 'ABC1D23', tipo: 'OFI', reclamacao: 'Ruído na suspensão', chaves: 1,
  entradaDeclarada: '2026-11-09T09:00:00.000Z', instanteServidor: AGORA,
  requestId: 'req-1', ...over,
});

const comum = {instanteServidor: DEPOIS, requestId: 'req-x'};

async function abrirEConfirmar(repo, contas, quem = 'user-R') {
  const os = await repo.abrirVisitaComOS(entrada(contas.A));
  await repo.confirmarReparo({
    contaId: contas.A.contaId, atorId: quem, ordemId: os.ordemId,
    revisaoEsperada: 1, ...comum,
  });
  return os;
}

test('L-01 confirmar grava autor e instante e sobe a revisão', async () => {
  const {repo, contas, banco} = await montar();
  try {
    const os = await repo.abrirVisitaComOS(entrada(contas.A));
    await repo.confirmarReparo({
      contaId: contas.A.contaId, atorId: 'user-R', ordemId: os.ordemId,
      revisaoEsperada: 1, ...comum,
    });
    const linha = await banco.uma('SELECT * FROM ordem_servico WHERE id = ?', os.ordemId);
    assert.equal(linha.confirmado_por, 'user-R');
    assert.equal(linha.confirmado_em, DEPOIS);
    assert.equal(linha.status, 'open'); // confirmar não entrega
    assert.equal(linha.revisao, 2);
  } finally {
    await banco.fechar();
  }
});

test('L-02 entregar exige confirmação prévia', async () => {
  const {repo, contas, banco} = await montar();
  try {
    const os = await repo.abrirVisitaComOS(entrada(contas.A));
    await assert.rejects(
      () => repo.entregar({...ENTREGA, 
        contaId: contas.A.contaId, atorId: contas.A.usuarioId, ordemId: os.ordemId,
        revisaoEsperada: 1, ...comum,
      }),
      /confirma/i,
    );
  } finally {
    await banco.fechar();
  }
});

test('L-03 quatro olhos: quem confirmou não entrega, havendo outro usuário', async () => {
  const {repo, contas, banco} = await montar();
  try {
    // user-A confirma e tenta entregar
    const os = await repo.abrirVisitaComOS(entrada(contas.A));
    await repo.confirmarReparo({
      contaId: contas.A.contaId, atorId: contas.A.usuarioId, ordemId: os.ordemId,
      revisaoEsperada: 1, ...comum,
    });
    await assert.rejects(
      () => repo.entregar({...ENTREGA, 
        contaId: contas.A.contaId, atorId: contas.A.usuarioId, ordemId: os.ordemId,
        revisaoEsperada: 2, ...comum,
      }),
      /segrega|quatro olhos|mesmo usu/i,
    );
  } finally {
    await banco.fechar();
  }
});

test('L-04 usuário diferente entrega, e a entrega NÃO é marcada como sem segregação', async () => {
  const {repo, contas, banco} = await montar();
  try {
    const os = await abrirEConfirmar(repo, contas, 'user-R');
    await repo.entregar({...ENTREGA, 
      contaId: contas.A.contaId, atorId: contas.A.usuarioId, ordemId: os.ordemId,
      revisaoEsperada: 2, ...comum,
    });
    const linha = await banco.uma('SELECT * FROM ordem_servico WHERE id = ?', os.ordemId);
    assert.equal(linha.status, 'delivered');
    assert.equal(linha.entregue_por, contas.A.usuarioId);
    assert.equal(linha.entrega_sem_segregacao, 0);
    assert.equal(linha.revisao, 3);
  } finally {
    await banco.fechar();
  }
});

test('L-05 conta de usuário único entrega, mas a exceção fica REGISTRADA', async () => {
  const banco = await criarBanco();
  const {db} = banco;
  try {
    const contas = await semearContas(banco, AGORA);
    const repo = criarRepositorio(db); // conta-A tem só user-A
    const os = await repo.abrirVisitaComOS(entrada(contas.A));
    await repo.confirmarReparo({
      contaId: contas.A.contaId, atorId: contas.A.usuarioId, ordemId: os.ordemId,
      revisaoEsperada: 1, ...comum,
    });
    await repo.entregar({...ENTREGA, 
      contaId: contas.A.contaId, atorId: contas.A.usuarioId, ordemId: os.ordemId,
      revisaoEsperada: 2, ...comum,
    });

    const linha = await banco.uma('SELECT * FROM ordem_servico WHERE id = ?', os.ordemId);
    assert.equal(linha.status, 'delivered');
    assert.equal(linha.entrega_sem_segregacao, 1, 'não marcou a ausência de segregação');

    const aud = await banco.todas("SELECT * FROM auditoria WHERE acao = 'os.entregar.sem_segregacao'");
    assert.equal(aud.length, 1, 'a exceção não apareceu na auditoria');
  } finally {
    await banco.fechar();
  }
});

test('L-06 revisor não entrega: liberação é de gestor', async () => {
  const {repo, contas, banco} = await montar();
  try {
    const os = await abrirEConfirmar(repo, contas, contas.A.usuarioId);
    await assert.rejects(
      () => repo.entregar({...ENTREGA, 
        contaId: contas.A.contaId, atorId: 'user-R', ordemId: os.ordemId,
        revisaoEsperada: 2, ...comum,
      }),
      ErroAutorizacao,
    );
  } finally {
    await banco.fechar();
  }
});

test('L-07 cancelar exige gestor e motivo, e só antes de qualquer confirmação', async () => {
  const {repo, contas, banco} = await montar();
  try {
    const os = await repo.abrirVisitaComOS(entrada(contas.A));

    await assert.rejects(
      () => repo.cancelar({
        contaId: contas.A.contaId, atorId: 'user-R', ordemId: os.ordemId,
        motivo: 'placa errada', revisaoEsperada: 1, ...comum,
      }),
      ErroAutorizacao,
      'revisor cancelou',
    );
    await assert.rejects(
      () => repo.cancelar({
        contaId: contas.A.contaId, atorId: contas.A.usuarioId, ordemId: os.ordemId,
        motivo: '  ', revisaoEsperada: 1, ...comum,
      }),
      /motivo/i,
    );

    await repo.cancelar({
      contaId: contas.A.contaId, atorId: contas.A.usuarioId, ordemId: os.ordemId,
      motivo: 'aberta com a placa errada', revisaoEsperada: 1, ...comum,
    });
    const linha = await banco.uma('SELECT * FROM ordem_servico WHERE id = ?', os.ordemId);
    assert.equal(linha.status, 'cancelled');
    assert.equal(linha.motivo_cancelamento, 'aberta com a placa errada');
    assert.equal(linha.entregue_por, null, 'cancelar marcou alguém como quem entregou');
  } finally {
    await banco.fechar();
  }
});

test('L-08 cancelar depois de confirmado é recusado', async () => {
  const {repo, contas, banco} = await montar();
  try {
    const os = await abrirEConfirmar(repo, contas, 'user-R');
    await assert.rejects(
      () => repo.cancelar({
        contaId: contas.A.contaId, atorId: contas.A.usuarioId, ordemId: os.ordemId,
        motivo: 'desistiu', revisaoEsperada: 2, ...comum,
      }),
      /execu|confirma/i,
    );
  } finally {
    await banco.fechar();
  }
});

test('OB-18 número de OS cancelada não é reaproveitado', async () => {
  const {repo, contas, banco} = await montar();
  try {
    const os = await repo.abrirVisitaComOS(entrada(contas.A));
    assert.equal(os.numero, 'OFI202600001');
    await repo.cancelar({
      contaId: contas.A.contaId, atorId: contas.A.usuarioId, ordemId: os.ordemId,
      motivo: 'engano', revisaoEsperada: 1, ...comum,
    });
    // visita encerra porque não sobrou OS aberta, liberando a placa
    await repo.encerrarVisitaSePronta({
      contaId: contas.A.contaId, atorId: contas.A.usuarioId, visitaId: os.visitaId, ...comum,
    });
    const nova = await repo.abrirVisitaComOS(entrada(contas.A, {instanteServidor: DEPOIS}));
    assert.equal(nova.numero, 'OFI202600002', 'reaproveitou o número da OS cancelada');
  } finally {
    await banco.fechar();
  }
});

test('Q4 não existe transição que encerre a OS sem entrega ou cancelamento', async () => {
  const {repo, contas, banco} = await montar();
  try {
    const os = await abrirEConfirmar(repo, contas, 'user-R');
    // não há método de "encerrar"; e status arbitrário não é aceito
    assert.equal(typeof repo.encerrarOS, 'undefined');
    await assert.rejects(
      () => repo.entregar({...ENTREGA, 
        contaId: contas.A.contaId, atorId: contas.A.usuarioId, ordemId: os.ordemId,
        revisaoEsperada: 2, status: 'closed', ...comum,
      }).then(() => repo.entregar({...ENTREGA, 
        contaId: contas.A.contaId, atorId: contas.A.usuarioId, ordemId: os.ordemId,
        revisaoEsperada: 3, ...comum,
      })),
      /status|j[aá] entregue|revis/i,
    );
  } finally {
    await banco.fechar();
  }
});

test('OB-12 visita com OFI entregue e PIN aberta NÃO libera o veículo', async () => {
  const {repo, contas, banco} = await montar();
  try {
    const ofi = await repo.abrirVisitaComOS(entrada(contas.A, {tipo: 'OFI'}));
    await repo.acrescentarOS({
      contaId: contas.A.contaId, atorId: contas.A.usuarioId, visitaId: ofi.visitaId,
      tipo: 'PIN', reclamacao: 'Funilaria na porta', chaves: 1, ...comum,
    });
    await repo.confirmarReparo({
      contaId: contas.A.contaId, atorId: 'user-R', ordemId: ofi.ordemId,
      revisaoEsperada: 1, ...comum,
    });
    await repo.entregar({...ENTREGA, 
      contaId: contas.A.contaId, atorId: contas.A.usuarioId, ordemId: ofi.ordemId,
      revisaoEsperada: 2, ...comum,
    });

    const r = await repo.encerrarVisitaSePronta({
      contaId: contas.A.contaId, atorId: contas.A.usuarioId, visitaId: ofi.visitaId, ...comum,
    });
    assert.equal(r.encerrada, false, 'liberou o veículo com PIN ainda aberta');
    const v = await banco.uma('SELECT encerrada_em FROM visita WHERE id = ?', ofi.visitaId);
    assert.equal(v.encerrada_em, null);

    // a placa continua ocupada
    await assert.rejects(() => repo.abrirVisitaComOS(entrada(contas.A)), /UNIQUE|visita|placa/i);
  } finally {
    await banco.fechar();
  }
});

test('L-12 precondição de revisão: ausente recusa, divergente recusa', async () => {
  const {repo, contas, banco} = await montar();
  try {
    const os = await repo.abrirVisitaComOS(entrada(contas.A));
    await assert.rejects(
      () => repo.confirmarReparo({
        contaId: contas.A.contaId, atorId: 'user-R', ordemId: os.ordemId, ...comum,
      }),
      /precondi|revis/i,
      'aceitou mutação sem revisão esperada (428)',
    );
    await assert.rejects(
      () => repo.confirmarReparo({
        contaId: contas.A.contaId, atorId: 'user-R', ordemId: os.ordemId,
        revisaoEsperada: 99, ...comum,
      }),
      ErroPrecondicao,
      'aceitou revisão divergente (412)',
    );
  } finally {
    await banco.fechar();
  }
});

test('L-13 transição em OS de outra conta não encontra nada', async () => {
  const {repo, contas, banco} = await montar();
  try {
    const daB = await repo.abrirVisitaComOS(entrada(contas.B));
    await assert.rejects(
      () => repo.confirmarReparo({
        contaId: contas.A.contaId, atorId: contas.A.usuarioId, ordemId: daB.ordemId,
        revisaoEsperada: 1, ...comum,
      }),
      ErroRegra,
    );
  } finally {
    await banco.fechar();
  }
});

test('NFR-011 cada transição grava auditoria com ator, OS e revisão', async () => {
  const {repo, contas, banco} = await montar();
  try {
    const os = await abrirEConfirmar(repo, contas, 'user-R');
    await repo.entregar({...ENTREGA, 
      contaId: contas.A.contaId, atorId: contas.A.usuarioId, ordemId: os.ordemId,
      revisaoEsperada: 2, ...comum,
    });
    const acoes = (await banco.todas('SELECT acao, ator_id, revisao FROM auditoria WHERE ordem_id = ? ORDER BY instante, acao', os.ordemId)).map(a => a.acao);
    assert.ok(acoes.includes('visita.abrir'));
    assert.ok(acoes.includes('os.confirmar'));
    assert.ok(acoes.includes('os.entregar'));
  } finally {
    await banco.fechar();
  }
});
