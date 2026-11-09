// Fatia F-01 — repositório do núcleo transacional.
//
// PONTO ÚNICO DE SQL (OB-21 de `adr/ADR-013`). Nenhuma rota, componente ou
// handler escreve SQL: tudo passa por aqui. A razão não é estilo — é que D1 não
// tem RLS, e com o SQL espalhado não existe lugar onde garantir que todo acesso
// é filtrado por conta. Hoje `lib/olp-vault.mjs` tem `prepare` solto; aquilo é
// o padrão que este módulo existe para não repetir.
//
// REGRA INEGOCIÁVEL: toda função pública recebe `contaId` e `atorId`, resolve o
// membership no banco e só então toca em dado de negócio. `contaId` vindo do
// cliente é *alegação*, nunca prova — é exatamente o erro de D-10.

import {anoDaSequencia, formatarNumero, proximaSequencia, TIPOS} from './numero.mjs';

/** Falha de autorização. Separada para a rota poder responder sem vazar detalhe. */
export class ErroAutorizacao extends Error {
  constructor(mensagem = 'não autorizado') {
    super(mensagem);
    this.name = 'ErroAutorizacao';
  }
}

/** Falha de regra de negócio ou de constraint. */
export class ErroRegra extends Error {
  constructor(mensagem) {
    super(mensagem);
    this.name = 'ErroRegra';
  }
}

const exigirTexto = (valor, campo) => {
  if (typeof valor !== 'string' || valor.trim() === '') {
    throw new ErroRegra(`${campo} ausente`);
  }
  return valor;
};

export function criarRepositorio(db) {
  if (!db || typeof db.prepare !== 'function') {
    throw new Error('repositório exige um binding de banco com prepare()');
  }

  /**
   * Resolve papel e escopo NO SERVIDOR. Nenhuma outra função deste módulo toca
   * em dado de negócio sem passar por aqui primeiro.
   *
   * Revogar é preencher `revogado_em`, e o efeito é imediato porque esta
   * consulta roda a cada requisição — não há cache (ADR-011, OB-07).
   */
  async function resolverMembership({contaId, atorId}) {
    exigirTexto(contaId, 'contaId');
    exigirTexto(atorId, 'atorId');
    const linha = await db
      .prepare(
        `SELECT id, papel, filial_id FROM membership
          WHERE usuario_id = ? AND conta_id = ? AND revogado_em IS NULL`,
      )
      .bind(atorId, contaId)
      .first();
    if (!linha) {
      // Mensagem deliberadamente igual para "não é membro" e "conta não existe":
      // distinguir as duas revelaria que a conta existe.
      throw new ErroAutorizacao('não autorizado nesta conta');
    }
    return {membershipId: linha.id, papel: linha.papel, filialId: linha.filial_id ?? null};
  }

  /** Confere que um recurso pertence à conta. Sem isso, id alheio passaria. */
  async function exigirDaConta(tabela, id, contaId, rotulo) {
    const linha = await db
      .prepare(`SELECT id FROM ${tabela} WHERE id = ? AND conta_id = ?`)
      .bind(id, contaId)
      .first();
    if (!linha) throw new ErroRegra(`${rotulo} não encontrado nesta conta`);
    return linha;
  }

  async function registrarAuditoria({contaId, atorId, acao, ordemId, revisao, requestId, origem, instante}) {
    // NFR-011: ator, tenant, OS, revisão, request id, instante e origem.
    // Proibido aqui: segredo, foto, nome, telefone, placa e qualquer dado
    // pessoal. `detalhe` fica nulo nesta fatia justamente para não tentar.
    await db
      .prepare(
        `INSERT INTO auditoria(id, conta_id, ator_id, acao, ordem_id, revisao, request_id, origem, instante, detalhe)
         VALUES(?, ?, ?, ?, ?, ?, ?, ?, ?, NULL)`,
      )
      .bind(crypto.randomUUID(), contaId, atorId, acao, ordemId ?? null, revisao ?? null, requestId, origem, instante)
      .run();
  }

  /**
   * Aloca a próxima sequência e devolve o número formatado.
   *
   * O contador é OTIMIZAÇÃO. A garantia de unicidade é
   * `UNIQUE (conta_id, numero)`: se o contador for sabotado, restaurado ou
   * importado errado, o INSERT falha e nada é gravado (OB-24). Por isso a
   * alocação e o INSERT ficam no mesmo `batch()`, que o D1 aplica como
   * tudo-ou-nada.
   */
  async function reservarSequencia({contaId, tipo, ano}) {
    await db
      .prepare('INSERT OR IGNORE INTO contador_os(conta_id, tipo, ano, valor) VALUES(?, ?, ?, 0)')
      .bind(contaId, tipo, ano)
      .run();
    const atual = await db
      .prepare('SELECT valor FROM contador_os WHERE conta_id = ? AND tipo = ? AND ano = ?')
      .bind(contaId, tipo, ano)
      .first();
    const sequencia = proximaSequencia({atual: Number(atual?.valor ?? 0)});
    return {sequencia, numero: formatarNumero({tipo, ano, sequencia})};
  }

  function validarCamposOS({tipo, reclamacao, chaves}) {
    if (!TIPOS.includes(tipo)) throw new ErroRegra(`tipo inválido: ${JSON.stringify(tipo)}`);
    exigirTexto(reclamacao, 'reclamação');
    if (!Number.isInteger(chaves) || chaves < 0 || chaves > 10) {
      throw new ErroRegra('chaves deve ser inteiro de 0 a 10');
    }
  }

  async function gravarOS({contaId, visitaId, tipo, reclamacao, chaves, pertences, instanteServidor}) {
    const ano = anoDaSequencia(instanteServidor);
    const {sequencia, numero} = await reservarSequencia({contaId, tipo, ano});
    const ordemId = crypto.randomUUID();

    await db.batch([
      db
        .prepare(
          'UPDATE contador_os SET valor = ? WHERE conta_id = ? AND tipo = ? AND ano = ?',
        )
        .bind(sequencia, contaId, tipo, ano),
      db
        .prepare(
          `INSERT INTO ordem_servico(
             id, conta_id, visita_id, tipo, numero, sequencia, ano, status,
             reclamacao, chaves, pertences, revisao, criado_em)
           VALUES(?, ?, ?, ?, ?, ?, ?, 'open', ?, ?, ?, 1, ?)`,
        )
        .bind(ordemId, contaId, visitaId, tipo, numero, sequencia, ano,
          reclamacao, chaves, pertences ?? null, instanteServidor),
    ]);

    return {ordemId, numero, sequencia, ano};
  }

  return {
    resolverMembership,

    /** Abre a visita (estadia física) e a primeira OS dela. */
    async abrirVisitaComOS(args) {
      const {
        contaId, atorId, clienteId, veiculoId, placa, tipo, reclamacao, chaves,
        pertences, entradaDeclarada, instanteServidor, requestId, filialId = null,
      } = args;

      await resolverMembership({contaId, atorId});
      validarCamposOS({tipo, reclamacao, chaves});
      exigirTexto(placa, 'placa');
      exigirTexto(entradaDeclarada, 'entradaDeclarada');
      exigirTexto(instanteServidor, 'instanteServidor');
      exigirTexto(requestId, 'requestId');

      // id de outra conta não passa: sem isso, bastaria conhecer o uuid alheio.
      await exigirDaConta('cliente', clienteId, contaId, 'cliente');
      await exigirDaConta('veiculo', veiculoId, contaId, 'veículo');
      if (filialId) await exigirDaConta('filial', filialId, contaId, 'filial');

      const visitaId = crypto.randomUUID();
      // FR-003: o índice parcial ux_visita_ativa_placa recusa a segunda visita
      // ativa da mesma placa. Deixa-se o banco decidir, em vez de consultar
      // antes: consultar-e-depois-inserir é justamente a corrida que o índice
      // existe para fechar.
      await db
        .prepare(
          `INSERT INTO visita(
             id, conta_id, filial_id, cliente_id, veiculo_id, placa,
             entrada_declarada, entrada_servidor, encerrada_em)
           VALUES(?, ?, ?, ?, ?, ?, ?, ?, NULL)`,
        )
        .bind(visitaId, contaId, filialId, clienteId, veiculoId, placa,
          entradaDeclarada, instanteServidor)
        .run();

      const os = await gravarOS({
        contaId, visitaId, tipo, reclamacao, chaves, pertences, instanteServidor,
      });

      await registrarAuditoria({
        contaId, atorId, acao: 'visita.abrir', ordemId: os.ordemId, revisao: 1,
        requestId, origem: 'core.f01', instante: instanteServidor,
      });

      return {visitaId, ...os};
    },

    /** Acrescenta a segunda OS da visita, do outro tipo (ADR-012). */
    async acrescentarOS({
      contaId, atorId, visitaId, tipo, reclamacao, chaves, pertences,
      instanteServidor, requestId,
    }) {
      await resolverMembership({contaId, atorId});
      validarCamposOS({tipo, reclamacao, chaves});
      exigirTexto(requestId, 'requestId');

      const visita = await db
        .prepare('SELECT id, encerrada_em FROM visita WHERE id = ? AND conta_id = ?')
        .bind(visitaId, contaId)
        .first();
      if (!visita) throw new ErroRegra('visita não encontrada nesta conta');
      if (visita.encerrada_em) throw new ErroRegra('visita encerrada');

      // ux_os_visita_tipo recusa o segundo do mesmo tipo.
      const os = await gravarOS({
        contaId, visitaId, tipo, reclamacao, chaves, pertences, instanteServidor,
      });

      await registrarAuditoria({
        contaId, atorId, acao: 'os.acrescentar', ordemId: os.ordemId, revisao: 1,
        requestId, origem: 'core.f01', instante: instanteServidor,
      });

      return os;
    },

    /**
     * Lê uma OS. Devolve `null` tanto para inexistente quanto para pertencente
     * a outra conta: distinguir as duas revelaria a existência do recurso
     * alheio (F01-T01).
     */
    async obterOS({contaId, atorId, ordemId}) {
      await resolverMembership({contaId, atorId});
      const linha = await db
        .prepare(
          `SELECT id, visita_id, tipo, numero, status, reclamacao, chaves,
                  pertences, revisao, criado_em
             FROM ordem_servico WHERE id = ? AND conta_id = ?`,
        )
        .bind(ordemId, contaId)
        .first();
      return linha ?? null;
    },

    async listarOS({contaId, atorId, status = null, tipo = null}) {
      await resolverMembership({contaId, atorId});
      const saida = await db
        .prepare(
          `SELECT id, visita_id, tipo, numero, status, revisao, criado_em
             FROM ordem_servico
            WHERE conta_id = ?
              AND (? IS NULL OR status = ?)
              AND (? IS NULL OR tipo = ?)
            ORDER BY criado_em, numero`,
        )
        .bind(contaId, status, status, tipo, tipo)
        .all();
      return saida.results ?? [];
    },
  };
}
