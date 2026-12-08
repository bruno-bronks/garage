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
  constructor(mensagem, {status = 400} = {}) {
    super(mensagem);
    this.name = 'ErroRegra';
    /** Status HTTP que a rota deve usar; 409 para conflito, 404 para ausente. */
    this.status = status;
  }
}

/**
 * Traduz violação de constraint do SQLite para erro de domínio com 409.
 *
 * A mensagem que vai ao cliente é de DOMÍNIO, nunca a do banco. A original
 * carrega nomes de tabela e coluna — `visita.conta_id, visita.placa` — e
 * entregar isso ao navegador desenha o schema para quem estiver olhando.
 * Ela é preservada em `causaInterna`, para o log do servidor: perder o
 * diagnóstico também não serve.
 *
 * Achado em uso real, não em teste: a primeira versão mandava a mensagem crua
 * para o cliente.
 */
const CONFLITOS = [
  [/visita\.conta_id.*visita\.placa|ux_visita_ativa_placa/i, 'PLATE_HAS_ACTIVE_VISIT',
    'Esta placa já tem uma visita ativa nesta conta. Abra a visita existente.'],
  [/ordem_servico\.conta_id.*ordem_servico\.numero|ux_os_numero/i, 'ORDER_NUMBER_TAKEN',
    'Número de OS já emitido nesta conta.'],
  [/ordem_servico\.visita_id.*ordem_servico\.tipo|ux_os_visita_tipo/i, 'ORDER_TYPE_ALREADY_IN_VISIT',
    'Esta visita já tem uma OS deste tipo.'],
  [/usuario\.email|ux_usuario_email/i, 'EMAIL_TAKEN',
    'E-mail já cadastrado.'],
];

function traduzirErroSql(erro) {
  const bruta = String(erro?.message ?? '');
  if (!/UNIQUE constraint|CHECK constraint|FOREIGN KEY constraint/i.test(bruta)) return erro;

  for (const [padrao, codigo, mensagem] of CONFLITOS) {
    if (padrao.test(bruta)) {
      const e = new ErroRegra(mensagem, {status: 409});
      e.codigo = codigo;
      e.causaInterna = bruta;
      return e;
    }
  }
  const e = new ErroRegra('Operação conflita com o estado atual.', {status: 409});
  e.codigo = 'CONFLICT';
  e.causaInterna = bruta;
  return e;
}

/**
 * Precondição de concorrência. Mapeia para o contrato 07, que após a correção
 * de D-02 só declara estas respostas onde há `If-Match`:
 *   - `ausente: true`  → 428, If-Match não veio;
 *   - `ausente: false` → 412, revisão divergente.
 */
export class ErroPrecondicao extends Error {
  constructor(mensagem, {ausente = false} = {}) {
    super(mensagem);
    this.name = 'ErroPrecondicao';
    this.ausente = ausente;
    this.statusHttp = ausente ? 428 : 412;
  }
}

/**
 * SHA-256 do token. O banco nunca vê o valor em claro: assim, vazar a tabela
 * `sessao` não entrega sessão utilizável — diferente de `integration_secrets`,
 * onde o segredo mora no banco.
 */
async function hashToken(token) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token));
  return [...new Uint8Array(digest)].map(b => b.toString(16).padStart(2, '0')).join('');
}

const exigirTexto = (valor, campo) => {
  if (typeof valor !== 'string' || valor.trim() === '') {
    throw new ErroRegra(`${campo} ausente`);
  }
  return valor;
};

/**
 * @param {object} db binding de banco (D1 ou adaptador PostgreSQL)
 * @param {object} [opcoes]
 * @param {(contaId: string) => Promise<void>|void} [opcoes.aoConfirmarConta]
 *   Chamado **depois** de o membership provar que o ator pertence à conta, e
 *   nunca antes. É por ele que o escopo do RLS (`app.conta_id`) é definido em
 *   produção — ver `lib/servidor/aplicacao.mjs` e `adr/ADR-014`.
 *
 *   O gancho mora AQUI, e não na rota, por um motivo só: quem sabe que o
 *   membership foi confirmado é esta função. Definir o escopo na rota, a
 *   partir do `X-Tenant-Id` que o cliente mandou, faria o RLS liberar
 *   exatamente a conta que o atacante escolhesse — a proteção invertida, com
 *   os testes de aplicação continuando verdes.
 */
/**
 * Teto de quem chama o repositório sem paginar (testes, rotinas internas). A
 * rota sempre pagina, com 200 no máximo (contrato 07). Número finito de
 * propósito: o PostgreSQL não aceita `LIMIT -1`, e "sem limite" nenhum é
 * limite algum.
 */
const LIMITE_SEM_PAGINA = 100000;

export function criarRepositorio(db, {aoConfirmarConta = null} = {}) {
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
      //
      // E o gancho NÃO é chamado neste caminho: alegação recusada jamais vira
      // escopo de banco.
      throw new ErroAutorizacao('não autorizado nesta conta');
    }
    // Só aqui, com o vínculo provado no banco, o escopo pode ser aberto.
    if (aoConfirmarConta) await aoConfirmarConta(contaId);
    return {membershipId: linha.id, papel: linha.papel, filialId: linha.filial_id ?? null};
  }

  /** Confere que um recurso pertence à conta. Sem isso, id alheio passaria. */
  async function exigirDaConta(tabela, id, contaId, rotulo) {
    const linha = await db
      .prepare(`SELECT id FROM ${tabela} WHERE id = ? AND conta_id = ?`)
      .bind(id, contaId)
      .first();
    if (!linha) throw new ErroRegra(`${rotulo} não encontrado nesta conta`, {status: 404});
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

  /** Precondição presente e bem formada. Ausente é 428 (contrato 07, D-02). */
  function exigirRevisao(revisaoEsperada) {
    if (revisaoEsperada === undefined || revisaoEsperada === null) {
      throw new ErroPrecondicao('precondição obrigatória ausente: revisão esperada', {ausente: true});
    }
    if (!Number.isInteger(revisaoEsperada) || revisaoEsperada < 1) {
      throw new ErroPrecondicao('precondição inválida: revisão esperada deve ser inteiro ≥ 1', {ausente: true});
    }
  }

  /**
   * Carrega a OS para mutação, já aplicando escopo de conta e precondição.
   *
   * A precondição é obrigatória em toda mutação de OS existente, como o
   * contrato 07 exige: ausente é 428, divergente é 412. Omitir seria aceitar
   * sobrescrita cega, que é o defeito D-14 da baseline — lá, uma aba substitui
   * o estado inteiro da outra sem reconciliar nada.
   */
  async function carregarOSMutavel({contaId, ordemId, revisaoEsperada}) {
    exigirRevisao(revisaoEsperada);
    const os = await db
      .prepare(
        `SELECT id, status, revisao, confirmado_por, entregue_por
           FROM ordem_servico WHERE id = ? AND conta_id = ?`,
      )
      .bind(ordemId, contaId)
      .first();
    // Mesma resposta para inexistente e para OS de outra conta (F01-T01).
    if (!os) throw new ErroRegra('OS não encontrada nesta conta', {status: 404});
    if (os.revisao !== revisaoEsperada) {
      throw new ErroPrecondicao(
        `revisão obsoleta: esperada ${revisaoEsperada}, atual ${os.revisao}`,
      );
    }
    return os;
  }

  function validarCamposOS({tipo, reclamacao, chaves}) {
    if (!TIPOS.includes(tipo)) throw new ErroRegra(`tipo inválido: ${JSON.stringify(tipo)}`);
    exigirTexto(reclamacao, 'reclamação');
    if (!Number.isInteger(chaves) || chaves < 0 || chaves > 10) {
      throw new ErroRegra('chaves deve ser inteiro de 0 a 10');
    }
  }

  async function gravarOS({
    contaId, visitaId, tipo, reclamacao, chaves, pertences, instanteServidor,
    recebidoPor = null, combustivel = null, observacoes = null,
  }) {
    const ano = anoDaSequencia(instanteServidor);
    const {sequencia, numero} = await reservarSequencia({contaId, tipo, ano});
    const ordemId = crypto.randomUUID();

    try {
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
             reclamacao, chaves, pertences, recebido_por, combustivel,
             observacoes, revisao, criado_em)
           VALUES(?, ?, ?, ?, ?, ?, ?, 'open', ?, ?, ?, ?, ?, ?, 1, ?)`,
        )
        .bind(ordemId, contaId, visitaId, tipo, numero, sequencia, ano,
          reclamacao, chaves, pertences ?? null, recebidoPor, combustivel,
          observacoes, instanteServidor),
      ]);
    } catch (erro) {
      // OB-24: se o contador mentir, é a constraint UNIQUE que barra aqui.
      throw traduzirErroSql(erro);
    }

    return {ordemId, numero, sequencia, ano};
  }

  return {
    resolverMembership,

    /**
     * Membership do ator. É a única leitura que NÃO recebe contaId: é ela que
     * descobre quais contas existem para esta pessoa (GET /v1/me/tenants).
     */
    async listarMembership({atorId}) {
      exigirTexto(atorId, 'atorId');
      const saida = await db
        .prepare(
          `SELECT m.conta_id, c.nome AS conta_nome, m.filial_id, f.nome AS filial_nome, m.papel
             FROM membership m
             JOIN conta c ON c.id = m.conta_id
             LEFT JOIN filial f ON f.id = m.filial_id
            WHERE m.usuario_id = ? AND m.revogado_em IS NULL
            ORDER BY c.nome`,
        )
        .bind(atorId)
        .all();
      return (saida.results ?? []).map(l => ({
        tenantId: l.conta_id,
        tenantName: l.conta_nome,
        branchId: l.filial_id ?? null,
        branchName: l.filial_nome ?? null,
        role: l.papel,
      }));
    },

    /**
     * Cadastra cliente. Existe porque a recepção digita cliente e veículo no
     * mesmo formulário da entrada: não há cadastro prévio a que recorrer.
     *
     * O e-mail é guardado em minúsculas — é chave de correlação, e "Marina@" e
     * "marina@" são a mesma caixa postal. NÃO há unicidade de e-mail aqui, ao
     * contrário de `usuario`: cliente é cadastro de negócio, e duas pessoas da
     * mesma família podem compartilhar contato. Fundir cadastro é decisão
     * humana (AUD-06).
     */
    async criarCliente({contaId, atorId, nome, telefone, email, instante, requestId}) {
      await resolverMembership({contaId, atorId});
      exigirTexto(nome, 'nome');
      exigirTexto(telefone, 'telefone');
      exigirTexto(instante, 'instante');
      exigirTexto(requestId, 'requestId');

      const id = crypto.randomUUID();
      try {
        await db
          .prepare(
            `INSERT INTO cliente(id, conta_id, nome, telefone, email, criado_em, atualizado_em)
             VALUES(?, ?, ?, ?, ?, ?, ?)`,
          )
          .bind(id, contaId, nome.trim(), telefone.trim(),
            typeof email === 'string' && email.trim() !== '' ? email.trim().toLowerCase() : null,
            instante, instante)
          .run();
      } catch (erro) {
        throw traduzirErroSql(erro);
      }

      await registrarAuditoria({
        contaId, atorId, acao: 'cliente.criar', ordemId: null, revisao: 1,
        requestId, origem: 'core.f01', instante,
      });
      return {id, revisao: 1};
    },

    /**
     * Altera o cadastro do cliente (`updateClient`, contrato 07).
     *
     * Ordem das guardas, e por quê:
     *   1. membership — sem vínculo provado, nada mais é lido (e no PostgreSQL
     *      o escopo de banco nem chega a ser aberto);
     *   2. precondição presente — 428 antes de tocar no banco;
     *   3. cliente DESTA conta — 404 igual para inexistente e alheio (F01-T01);
     *   4. revisão — 412 se divergente.
     *
     * O UPDATE repete `revisao = ?` no WHERE. A leitura do passo 4 sozinha
     * deixaria uma janela: duas requisições leem revisão 1, as duas passam, e
     * a segunda sobrescreve a primeira. Com a condição no próprio UPDATE, a
     * segunda altera zero linhas e vira 412.
     *
     * NÃO toca em `visita.cliente_nome`/`cliente_telefone`: o retrato da
     * entrada é histórico (ADR-016).
     */
    async atualizarCliente({
      contaId, atorId, clienteId, nome, telefone, email, revisaoEsperada, instante, requestId,
    }) {
      await resolverMembership({contaId, atorId});
      exigirRevisao(revisaoEsperada);
      exigirTexto(clienteId, 'clienteId');
      exigirTexto(nome, 'nome');
      exigirTexto(telefone, 'telefone');
      exigirTexto(instante, 'instante');
      exigirTexto(requestId, 'requestId');

      const atual = await db
        .prepare('SELECT id, revisao FROM cliente WHERE id = ? AND conta_id = ?')
        .bind(clienteId, contaId)
        .first();
      if (!atual) throw new ErroRegra('cliente não encontrado nesta conta', {status: 404});
      if (Number(atual.revisao) !== revisaoEsperada) {
        throw new ErroPrecondicao(
          `revisão obsoleta: esperada ${revisaoEsperada}, atual ${atual.revisao}`,
        );
      }

      const emailNormalizado = typeof email === 'string' && email.trim() !== ''
        ? email.trim().toLowerCase() : null;
      const novaRevisao = revisaoEsperada + 1;
      let r;
      try {
        r = await db
          .prepare(
            `UPDATE cliente
                SET nome = ?, telefone = ?, email = ?, atualizado_em = ?, revisao = ?
              WHERE id = ? AND conta_id = ? AND revisao = ?`,
          )
          .bind(nome.trim(), telefone.trim(), emailNormalizado, instante, novaRevisao,
            clienteId, contaId, revisaoEsperada)
          .run();
      } catch (erro) {
        throw traduzirErroSql(erro);
      }
      if (Number(r?.meta?.changes ?? 0) !== 1) {
        throw new ErroPrecondicao('revisão obsoleta: o cadastro mudou durante a gravação');
      }

      await registrarAuditoria({
        contaId, atorId, acao: 'cliente.atualizar', ordemId: null, revisao: novaRevisao,
        requestId, origem: 'core.f01', instante,
      });
      return {
        id: clienteId, revisao: novaRevisao,
        nome: nome.trim(), telefone: telefone.trim(), email: emailNormalizado,
      };
    },

    /**
     * Cadastra veículo sob um cliente DA MESMA CONTA.
     *
     * `exigirDaConta` não é formalidade: sem ela, conhecer o uuid de um cliente
     * alheio bastaria para pendurar um veículo na conta errada, e a visita e a
     * OS seguiriam atrás.
     */
    async criarVeiculo({
      contaId, atorId, clienteId, placa, marca, modelo, cor, ano, km,
      modeloRef, instante, requestId,
    }) {
      await resolverMembership({contaId, atorId});
      await exigirDaConta('cliente', clienteId, contaId, 'cliente');
      for (const [valor, campo] of [[placa, 'placa'], [marca, 'marca'], [modelo, 'modelo'], [cor, 'cor']]) {
        exigirTexto(valor, campo);
      }
      if (!Number.isInteger(ano)) throw new ErroRegra('ano deve ser inteiro');
      if (!Number.isInteger(km) || km < 0) throw new ErroRegra('km deve ser inteiro não negativo');
      exigirTexto(instante, 'instante');
      exigirTexto(requestId, 'requestId');

      const id = crypto.randomUUID();
      try {
        await db
          .prepare(
            `INSERT INTO veiculo(
               id, conta_id, cliente_id, placa, marca, modelo, cor, ano, km, modelo_ref, criado_em)
             VALUES(?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          )
          .bind(id, contaId, clienteId, placa.trim().toUpperCase(), marca.trim(), modelo.trim(),
            cor.trim(), ano, km, modeloRef ?? null, instante)
          .run();
      } catch (erro) {
        throw traduzirErroSql(erro);
      }

      await registrarAuditoria({
        contaId, atorId, acao: 'veiculo.criar', ordemId: null, revisao: null,
        requestId, origem: 'core.f01', instante,
      });
      return {id};
    },

    async listarClientes({contaId, atorId, apos = null, limite = LIMITE_SEM_PAGINA}) {
      await resolverMembership({contaId, atorId});
      const saida = await db
        .prepare(
          `SELECT id, nome, telefone, email, revisao, criado_em FROM cliente
            WHERE conta_id = ?
              AND (? IS NULL OR criado_em > ? OR (criado_em = ? AND id > ?))
            ORDER BY criado_em, id
            LIMIT ?`,
        )
        .bind(contaId, apos?.criadoEm ?? null, apos?.criadoEm ?? null, apos?.criadoEm ?? null,
          apos?.id ?? null, limite)
        .all();
      return saida.results ?? [];
    },

    async listarVeiculos({contaId, atorId, clienteId = null, apos = null, limite = LIMITE_SEM_PAGINA}) {
      await resolverMembership({contaId, atorId});
      const saida = await db
        .prepare(
          `SELECT id, cliente_id, placa, marca, modelo, cor, ano, km, modelo_ref, criado_em
             FROM veiculo
            WHERE conta_id = ? AND (? IS NULL OR cliente_id = ?)
              AND (? IS NULL OR criado_em > ? OR (criado_em = ? AND id > ?))
            ORDER BY criado_em, id
            LIMIT ?`,
        )
        .bind(contaId, clienteId, clienteId,
          apos?.criadoEm ?? null, apos?.criadoEm ?? null, apos?.criadoEm ?? null, apos?.id ?? null,
          limite)
        .all();
      return saida.results ?? [];
    },

    /** Abre a visita (estadia física) e a primeira OS dela. */
    async abrirVisitaComOS(args) {
      const {
        contaId, atorId, clienteId, veiculoId, placa, tipo, reclamacao, chaves,
        pertences, entradaDeclarada, instanteServidor, requestId, filialId = null,
        recebidoPor = null, combustivel = null, observacoes = null, kmEntrada = null,
      } = args;

      await resolverMembership({contaId, atorId});
      validarCamposOS({tipo, reclamacao, chaves});
      exigirTexto(placa, 'placa');
      exigirTexto(entradaDeclarada, 'entradaDeclarada');
      exigirTexto(instanteServidor, 'instanteServidor');
      exigirTexto(requestId, 'requestId');
      // A km é da VISITA (ADR-017): opcional, mas se vier, inteiro na faixa.
      if (kmEntrada !== null && kmEntrada !== undefined
        && (!Number.isInteger(kmEntrada) || kmEntrada < 0 || kmEntrada > 2000000)) {
        throw new ErroRegra('km de entrada deve ser inteiro de 0 a 2.000.000');
      }

      // id de outra conta não passa: sem isso, bastaria conhecer o uuid alheio.
      await exigirDaConta('cliente', clienteId, contaId, 'cliente');
      await exigirDaConta('veiculo', veiculoId, contaId, 'veículo');
      if (filialId) await exigirDaConta('filial', filialId, contaId, 'filial');

      // Retrato do cliente NO MOMENTO da entrada (ADR-016). Lido aqui, no
      // servidor, e nunca aceito do corpo da requisição: o histórico não pode
      // ser o que o navegador disse que o cliente era.
      const retrato = await db
        .prepare('SELECT nome, telefone FROM cliente WHERE id = ? AND conta_id = ?')
        .bind(clienteId, contaId)
        .first();

      const visitaId = crypto.randomUUID();
      // FR-003: o índice parcial ux_visita_ativa_placa recusa a segunda visita
      // ativa da mesma placa. Deixa-se o banco decidir, em vez de consultar
      // antes: consultar-e-depois-inserir é justamente a corrida que o índice
      // existe para fechar.
      try {
        // FR-003: ux_visita_ativa_placa barra a segunda visita ativa da placa.
        //
        // try/await, e não `.catch()` encadeado: o binding do D1 devolve
        // promessa, mas um duplo de teste pode devolver valor síncrono. Com
        // `.catch?.()` a tradução do erro só rodava num dos dois, e o teste
        // passava a medir coisa diferente da produção.
        await db
          .prepare(
            `INSERT INTO visita(
               id, conta_id, filial_id, cliente_id, veiculo_id, placa,
               entrada_declarada, entrada_servidor, encerrada_em,
               cliente_nome, cliente_telefone, km_entrada)
             VALUES(?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, ?, ?)`,
          )
          .bind(visitaId, contaId, filialId, clienteId, veiculoId, placa,
            entradaDeclarada, instanteServidor, retrato.nome, retrato.telefone, kmEntrada ?? null)
          .run();
      } catch (erro) {
        throw traduzirErroSql(erro);
      }

      const os = await gravarOS({
        contaId, visitaId, tipo, reclamacao, chaves, pertences, instanteServidor,
        recebidoPor, combustivel, observacoes,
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
      recebidoPor = null, combustivel = null, observacoes = null,
    }) {
      await resolverMembership({contaId, atorId});
      validarCamposOS({tipo, reclamacao, chaves});
      exigirTexto(requestId, 'requestId');

      const visita = await db
        .prepare('SELECT id, encerrada_em FROM visita WHERE id = ? AND conta_id = ?')
        .bind(visitaId, contaId)
        .first();
      if (!visita) throw new ErroRegra('visita não encontrada nesta conta', {status: 404});
      if (visita.encerrada_em) throw new ErroRegra('visita encerrada', {status: 409});

      // ux_os_visita_tipo recusa o segundo do mesmo tipo.
      const os = await gravarOS({
        contaId, visitaId, tipo, reclamacao, chaves, pertences, instanteServidor,
        recebidoPor, combustivel, observacoes,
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
          `SELECT o.id, o.visita_id, o.tipo, o.numero, o.status, o.reclamacao,
                  o.chaves, o.pertences, o.recebido_por, o.combustivel,
                  o.observacoes, o.motivo_cancelamento, o.revisao,
                  o.criado_em, v.entrada_declarada, v.entrada_servidor,
                  v.cliente_id, v.veiculo_id, v.km_entrada, v.cliente_nome, v.cliente_telefone,
                  v.encerrada_em AS visita_encerrada_em,
                  o.confirmado_em, o.entregue_em, o.entrega_sem_segregacao, o.entrega_sem_saldo_verificado
             FROM ordem_servico o
             JOIN visita v ON v.id = o.visita_id AND v.conta_id = o.conta_id
            WHERE o.id = ? AND o.conta_id = ?`,
        )
        .bind(ordemId, contaId)
        .first();
      return linha ?? null;
    },

    /**
     * Confirma o reparo. Não entrega: FR-018 separa concluir trabalho de
     * validar causa, e a entrega é um segundo ato, de outra pessoa.
     * Papel: `revisor` ou `gestor`.
     */
    async confirmarReparo({contaId, atorId, ordemId, revisaoEsperada, instanteServidor, requestId}) {
      await resolverMembership({contaId, atorId});
      const os = await carregarOSMutavel({contaId, ordemId, revisaoEsperada});
      if (os.status !== 'open') throw new ErroRegra(`OS com status ${os.status} não aceita confirmação`, {status: 409});
      if (os.confirmado_por) throw new ErroRegra('reparo já confirmado', {status: 409});

      const revisao = os.revisao + 1;
      await db
        .prepare(
          `UPDATE ordem_servico SET confirmado_por = ?, confirmado_em = ?, revisao = ?
            WHERE id = ? AND conta_id = ? AND revisao = ?`,
        )
        .bind(atorId, instanteServidor, revisao, ordemId, contaId, os.revisao)
        .run();

      await registrarAuditoria({
        contaId, atorId, acao: 'os.confirmar', ordemId, revisao,
        requestId, origem: 'core.f01', instante: instanteServidor,
      });
      return {ordemId, revisao};
    },

    /**
     * Entrega. Única saída normal da OS (Q4).
     *
     * Quatro olhos POR USUÁRIO, não por papel: quem confirmou não entrega.
     * Conta com um único usuário ativo não fica travada — entrega, mas a
     * ausência de segregação é gravada na linha e na auditoria, para a exceção
     * ser visível em vez de invisível.
     */
    async entregar({
      contaId, atorId, ordemId, revisaoEsperada, instanteServidor, requestId,
      entregueA, pagamentoAcertadoForaDoSistema,
    }) {
      const {papel} = await resolverMembership({contaId, atorId});
      if (papel !== 'gestor') throw new ErroAutorizacao('liberação de entrega exige papel gestor');
      // ADR-018: sem ledger (SPEC-008), a FR-020 não verifica saldo. O gestor
      // DECLARA o acerto, e a OS fica marcada. A rota já recusa sem isto; a
      // repetição aqui é para quem chamar o repositório por outro caminho.
      if (pagamentoAcertadoForaDoSistema !== true) {
        throw new ErroRegra('entrega exige a declaração de pagamento acertado fora do sistema');
      }
      exigirTexto(entregueA, 'quem retirou o veículo');

      const os = await carregarOSMutavel({contaId, ordemId, revisaoEsperada});
      if (os.status !== 'open') throw new ErroRegra(`OS com status ${os.status} não pode ser entregue`, {status: 409});
      if (!os.confirmado_por) throw new ErroRegra('entrega exige reparo confirmado antes', {status: 409});

      let semSegregacao = 0;
      if (os.confirmado_por === atorId) {
        const outros = await db
          .prepare(
            `SELECT COUNT(*) AS n FROM membership
              WHERE conta_id = ? AND revogado_em IS NULL AND usuario_id <> ?`,
          )
          .bind(contaId, atorId)
          .first();
        if (Number(outros?.n ?? 0) > 0) {
          throw new ErroRegra(
            'quatro olhos: a entrega exige usuário diferente de quem confirmou o reparo',
            {status: 409},
          );
        }
        semSegregacao = 1;
      }

      const revisao = os.revisao + 1;
      await db
        .prepare(
          `UPDATE ordem_servico
              SET status = 'delivered', entregue_por = ?, entregue_em = ?,
                  entrega_sem_segregacao = ?, revisao = ?,
                  entregue_a = ?, entrega_sem_saldo_verificado = 1
            WHERE id = ? AND conta_id = ? AND revisao = ?`,
        )
        .bind(atorId, instanteServidor, semSegregacao, revisao, entregueA.trim(),
          ordemId, contaId, os.revisao)
        .run();

      await registrarAuditoria({
        contaId, atorId, acao: 'os.entregar', ordemId, revisao,
        requestId, origem: 'core.f01', instante: instanteServidor,
      });
      if (semSegregacao) {
        await registrarAuditoria({
          contaId, atorId, acao: 'os.entregar.sem_segregacao', ordemId, revisao,
          requestId, origem: 'core.f01', instante: instanteServidor,
        });
      }
      return {ordemId, revisao, semSegregacao: Boolean(semSegregacao)};
    },

    /**
     * Cancela (FR-003a, Q9). Cancelar NÃO é entregar: a OS some do pátio sem
     * nunca ter contado como atendimento concluído.
     *
     * LIMITE CONHECIDO: a regra é "somente antes de qualquer execução de
     * serviço", mas nesta fatia não existe tabela de execução. A guarda usada
     * é a confirmação do reparo, que é o evento mais próximo que existe hoje.
     * Quando a execução for modelada, esta guarda precisa ficar mais estrita —
     * não mais frouxa.
     */
    async cancelar({contaId, atorId, ordemId, motivo, revisaoEsperada, instanteServidor, requestId}) {
      const {papel} = await resolverMembership({contaId, atorId});
      if (papel !== 'gestor') throw new ErroAutorizacao('cancelamento exige papel gestor');
      if (typeof motivo !== 'string' || motivo.trim() === '') {
        throw new ErroRegra('cancelamento exige motivo');
      }

      const os = await carregarOSMutavel({contaId, ordemId, revisaoEsperada});
      if (os.status !== 'open') throw new ErroRegra(`OS com status ${os.status} não pode ser cancelada`, {status: 409});
      if (os.confirmado_por) {
        throw new ErroRegra('cancelamento só é permitido antes da execução; reparo já confirmado', {status: 409});
      }

      const revisao = os.revisao + 1;
      await db
        .prepare(
          `UPDATE ordem_servico
              SET status = 'cancelled', motivo_cancelamento = ?, revisao = ?
            WHERE id = ? AND conta_id = ? AND revisao = ?`,
        )
        .bind(motivo.trim(), revisao, ordemId, contaId, os.revisao)
        .run();

      await registrarAuditoria({
        contaId, atorId, acao: 'os.cancelar', ordemId, revisao,
        requestId, origem: 'core.f01', instante: instanteServidor,
      });
      return {ordemId, revisao};
    },

    /**
     * Encerra a visita se nenhuma OS dela continuar aberta (OB-12).
     *
     * O carro sai uma vez só, e a saída é da VISITA, não da OS. Uma OS `PIN`
     * ainda aberta segura o veículo mesmo com a `OFI` já entregue. OS cancelada
     * não segura: ela nunca foi atendimento.
     */
    async encerrarVisitaSePronta({contaId, atorId, visitaId, instanteServidor, requestId}) {
      await resolverMembership({contaId, atorId});
      const visita = await db
        .prepare('SELECT id, encerrada_em FROM visita WHERE id = ? AND conta_id = ?')
        .bind(visitaId, contaId)
        .first();
      if (!visita) throw new ErroRegra('visita não encontrada nesta conta', {status: 404});
      if (visita.encerrada_em) return {encerrada: true, jaEstava: true};

      const abertas = await db
        .prepare(
          `SELECT COUNT(*) AS n FROM ordem_servico
            WHERE visita_id = ? AND conta_id = ? AND status = 'open'`,
        )
        .bind(visitaId, contaId)
        .first();
      if (Number(abertas?.n ?? 0) > 0) return {encerrada: false, abertas: Number(abertas.n)};

      await db
        .prepare('UPDATE visita SET encerrada_em = ? WHERE id = ? AND conta_id = ?')
        .bind(instanteServidor, visitaId, contaId)
        .run();
      await registrarAuditoria({
        contaId, atorId, acao: 'visita.encerrar', ordemId: null, revisao: null,
        requestId, origem: 'core.f01', instante: instanteServidor,
      });
      return {encerrada: true};
    },

    /**
     * Idempotência (NFR-002). Fica aqui, e não na rota, por OB-21: SQL só
     * existe neste módulo. A chave é sempre lida dentro do escopo da conta —
     * a mesma string em contas diferentes são requisições diferentes.
     */
    async lerIdempotencia({contaId, chave, rota}) {
      const linha = await db
        .prepare(
          `SELECT hash_payload, status_http, corpo FROM idempotencia
            WHERE conta_id = ? AND chave = ? AND rota = ?`,
        )
        .bind(contaId, chave, rota)
        .first();
      if (!linha) return null;
      return {hash: linha.hash_payload, status: linha.status_http, corpo: linha.corpo};
    },

    async registrarIdempotencia({contaId, chave, rota, hash, status, corpo, instante}) {
      await db
        .prepare(
          `INSERT OR IGNORE INTO idempotencia(
             conta_id, chave, rota, hash_payload, status_http, corpo, criado_em)
           VALUES(?, ?, ?, ?, ?, ?, ?)`,
        )
        .bind(contaId, chave, rota, hash, status, corpo, instante)
        .run();
    },

    /**
     * Emite uma sessão (ADR-011). O token em claro é devolvido UMA vez e nunca
     * mais: o banco guarda só o SHA-256 dele. Quem chama põe o valor no cookie
     * com `cabecalhoDeCookie` de lib/core/sessao.mjs.
     *
     * Esta função é o encaixe do login OIDC: terminado o fluxo do Auth.js,
     * chama-se isto com o usuário resolvido.
     */
    /**
     * Encontra ou cria o usuário a partir do que o provedor OIDC afirmou.
     *
     * O e-mail é a chave de correlação, e só chega aqui depois de o fluxo ter
     * verificado `email_verified` — ver lib/core/oidc.mjs. Sem essa checagem,
     * um provedor que emitisse e-mail não verificado permitiria reivindicar o
     * endereço de outra pessoa e herdar o membership dela.
     *
     * Criar usuário NÃO dá acesso a nada: membership é concedido à parte.
     */
    async registrarUsuarioDoProvedor({email, nome, instante}) {
      exigirTexto(email, 'email');
      exigirTexto(instante, 'instante');
      const normalizado = email.toLowerCase();
      const existente = await db
        .prepare('SELECT id FROM usuario WHERE email = ?')
        .bind(normalizado)
        .first();
      if (existente) return existente.id;

      const id = crypto.randomUUID();
      await db
        .prepare('INSERT INTO usuario(id, email, nome, criado_em) VALUES(?, ?, ?, ?)')
        .bind(id, normalizado, nome ?? null, instante)
        .run();
      return id;
    },

    async criarSessao({usuarioId, instante, duracaoSegundos = 60 * 60 * 12}) {
      exigirTexto(usuarioId, 'usuarioId');
      exigirTexto(instante, 'instante');
      // 32 bytes de aleatoriedade criptográfica, em base64url.
      const bytes = crypto.getRandomValues(new Uint8Array(32));
      const token = btoa(String.fromCharCode(...bytes))
        .replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
      const expira = new Date(new Date(instante).getTime() + duracaoSegundos * 1000).toISOString();
      await db
        .prepare('INSERT INTO sessao(token_hash, usuario_id, criada_em, expira_em) VALUES(?, ?, ?, ?)')
        .bind(await hashToken(token), usuarioId, instante, expira)
        .run();
      return {token, expiraEm: expira};
    },

    /**
     * Valida a sessão. Consultada a cada requisição, sem cache: é o que torna
     * a revogação imediata (OB-07).
     *
     * Devolve a mesma coisa — `null` — para token inexistente, revogado e
     * expirado. Distinguir os três diria ao atacante se o token já existiu.
     */
    async validarSessao({token, instante}) {
      if (typeof token !== 'string' || token === '') return null;
      const linha = await db
        .prepare('SELECT usuario_id, expira_em, revogada_em FROM sessao WHERE token_hash = ?')
        .bind(await hashToken(token))
        .first();
      if (!linha) return null;
      if (linha.revogada_em) return null;
      if (new Date(linha.expira_em).getTime() <= new Date(instante).getTime()) return null;
      return {usuarioId: linha.usuario_id};
    },

    async revogarSessao({token, instante}) {
      if (typeof token !== 'string' || token === '') return {revogadas: 0};
      const r = await db
        .prepare('UPDATE sessao SET revogada_em = ? WHERE token_hash = ? AND revogada_em IS NULL')
        .bind(instante, await hashToken(token))
        .run();
      return {revogadas: Number(r?.meta?.changes ?? 0)};
    },

    /** Revoga tudo de um usuário. Usado em logout global e em suspeita de abuso. */
    async revogarSessoesDoUsuario({usuarioId, instante}) {
      exigirTexto(usuarioId, 'usuarioId');
      const r = await db
        .prepare('UPDATE sessao SET revogada_em = ? WHERE usuario_id = ? AND revogada_em IS NULL')
        .bind(instante, usuarioId)
        .run();
      return {revogadas: Number(r?.meta?.changes ?? 0)};
    },

    /**
     * Lista OS com a visita junto (ADR-017): o `WorkOrderView` exige cliente,
     * veículo e instantes da entrada, e a tela precisa deles para a linha.
     *
     * A junção repete `conta_id` dos DOIS lados. Com RLS isso é redundante;
     * sem RLS (caminho sqlite), é a única coisa que impede uma visita de outra
     * conta de aparecer pendurada numa OS desta — PG-04j cobra as duas camadas.
     *
     * Paginação por chave `(criado_em, id)`: `apos` é a última linha da página
     * anterior. Quem codifica e confere o cursor é a rota.
     */
    async listarOS({contaId, atorId, status = null, tipo = null, apos = null, limite = LIMITE_SEM_PAGINA}) {
      await resolverMembership({contaId, atorId});
      const saida = await db
        .prepare(
          `SELECT o.id, o.visita_id, o.tipo, o.numero, o.status, o.revisao, o.criado_em,
                  o.reclamacao, o.chaves, o.pertences, o.recebido_por, o.combustivel,
                  o.observacoes, o.motivo_cancelamento,
                  o.confirmado_em, o.entregue_em, o.entrega_sem_segregacao, o.entrega_sem_saldo_verificado,
                  v.cliente_id, v.veiculo_id, v.entrada_declarada, v.entrada_servidor,
                  v.km_entrada, v.cliente_nome, v.cliente_telefone,
                  v.encerrada_em AS visita_encerrada_em
             FROM ordem_servico o
             JOIN visita v ON v.id = o.visita_id AND v.conta_id = o.conta_id
            WHERE o.conta_id = ?
              AND (? IS NULL OR o.status = ?)
              AND (? IS NULL OR o.tipo = ?)
              AND (? IS NULL OR o.criado_em > ? OR (o.criado_em = ? AND o.id > ?))
            ORDER BY o.criado_em, o.id
            LIMIT ?`,
        )
        .bind(contaId, status, status, tipo, tipo,
          apos?.criadoEm ?? null, apos?.criadoEm ?? null, apos?.criadoEm ?? null, apos?.id ?? null,
          limite)
        .all();
      return saida.results ?? [];
    },
  };
}
