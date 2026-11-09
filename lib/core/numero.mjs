// Fatia F-01 — numeração da ordem de serviço.
//
// Implementa D2.1 a D2.6 de 38_DECISOES_Q1_A_Q4_E_CONSEQUENCIAS.md.
// Formato: `OFI202600001`, conforme `^(OFI|PIN)[0-9]{4}[0-9]{5}$` no contrato 07.
//
// LIMITE DESTE MÓDULO: ele formata e valida; não aloca. A alocação é do
// repositório, porque a garantia real de unicidade é a constraint
// `UNIQUE (conta_id, numero)` — aqui não há como saber o que já foi emitido.
// Sem RLS (ADR-013), nada neste arquivo isola contas: ele nem conhece conta.

/** Os dois tipos de serviço. Prefixo do número; imutável depois de emitido. */
export const TIPOS = Object.freeze(['OFI', 'PIN']);

/**
 * Fuso da oficina. O ano do número é o ano LOCAL, não o UTC: às 01:00Z de 1º de
 * janeiro ainda é 31 de dezembro aqui, e usar UTC faria a OS pular para a
 * sequência do ano seguinte.
 */
export const FUSO_OFICINA = 'America/Sao_Paulo';

/** Teto por (conta, tipo, ano). Esgotar recusa; não reinicia nem estende (D2.5). */
export const LIMITE_SEQUENCIA = 99999;

const PADRAO = /^(?:OFI|PIN)\d{4}\d{5}$/;

const formatadorAno = new Intl.DateTimeFormat('en-CA', {
  timeZone: FUSO_OFICINA,
  year: 'numeric',
});

const inteiroPositivo = v => Number.isInteger(v) && v > 0;

/**
 * Ano da sequência, derivado do instante do SERVIDOR (D2.3).
 *
 * A data declarada pelo operador na recepção NÃO entra aqui. Ela é gravada à
 * parte (`reportedReceivedAt` no contrato 07) e pode divergir deste ano. Se
 * viesse daqui, bastaria digitar uma data do ano passado para consumir número
 * de uma sequência já encerrada — o defeito D-12 que a baseline tem hoje.
 *
 * @param {string} instanteServidor ISO 8601 vindo do relógio do servidor.
 * @returns {number} ano local da oficina.
 */
export function anoDaSequencia(instanteServidor) {
  if (typeof instanteServidor !== 'string' || instanteServidor.trim() === '') {
    throw new Error('instante do servidor ausente ou não textual');
  }
  const d = new Date(instanteServidor);
  if (!Number.isFinite(d.getTime())) {
    throw new Error(`instante do servidor inválido: ${instanteServidor}`);
  }
  return Number(formatadorAno.format(d));
}

/**
 * Monta o número. Não consulta nada e não garante unicidade — ver o limite no
 * topo do arquivo.
 *
 * @param {{tipo: string, ano: number, sequencia: number}} args
 * @returns {string} por exemplo `OFI202600001`.
 */
export function formatarNumero({tipo, ano, sequencia} = {}) {
  if (!TIPOS.includes(tipo)) {
    throw new Error(`tipo inválido: ${JSON.stringify(tipo)}; esperado OFI ou PIN`);
  }
  if (!Number.isInteger(ano) || ano < 1000 || ano > 9999) {
    throw new Error(`ano inválido: ${JSON.stringify(ano)}; esperado inteiro de 4 dígitos`);
  }
  if (!inteiroPositivo(sequencia)) {
    throw new Error(`sequência inválida: ${JSON.stringify(sequencia)}; esperado inteiro positivo`);
  }
  if (sequencia > LIMITE_SEQUENCIA) {
    throw new Error(
      `sequência esgotada para o ano ${ano}: limite de ${LIMITE_SEQUENCIA} por conta e tipo. ` +
      'Recusar a criação e alertar; não reiniciar nem estender o número (D2.5).',
    );
  }
  return `${tipo}${ano}${String(sequencia).padStart(5, '0')}`;
}

/**
 * Valida o formato. Recusa o legado `OS-2026-00001` de propósito: os espaços de
 * numeração são disjuntos por construção, então importar legado não renumera
 * nem precisa checar colisão (D2.6).
 */
export function validarNumero(numero) {
  return typeof numero === 'string' && PADRAO.test(numero);
}

/**
 * Próxima sequência a partir do contador atual.
 *
 * Só avança. Remover registros não faz o contador voltar: lacuna é permitida e
 * registrada (D2.4), porque reaproveitar número é exatamente como se cria
 * colisão — ver C-03b e C-03c em tests/caracterizacao-numeracao.test.mjs, que
 * retratam esse defeito na baseline atual.
 *
 * @param {{atual: number}} args contador corrente; 0 quando nunca emitiu.
 */
export function proximaSequencia({atual} = {}) {
  if (!Number.isInteger(atual) || atual < 0) {
    throw new Error(`contador atual inválido: ${JSON.stringify(atual)}; esperado inteiro ≥ 0`);
  }
  if (atual >= LIMITE_SEQUENCIA) {
    throw new Error(
      `sequência esgotada: limite de ${LIMITE_SEQUENCIA} por conta, tipo e ano (D2.5)`,
    );
  }
  return atual + 1;
}
