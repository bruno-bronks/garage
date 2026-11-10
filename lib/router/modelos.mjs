// Catálogo de modelos Claude para o roteador.
//
// FONTE E VALIDADE: valores da skill `claude-api` (tabela em cache de
// 2026-10-06), conferidos em 10/11/2026. Preço e disponibilidade mudam; por
// isso `CACHE_EM` existe e `verificarValidade()` avisa quando a tabela passa de
// 90 dias. Preço desatualizado não é detalhe cosmético num roteador cujo
// propósito é gastar menos: ele leva a escolher o modelo errado com confiança.
//
// LIMITE DECLARADO: esta tabela NÃO é consultada na API. A verificação ao vivo
// seria `GET /v1/models`, que exige credencial e rede — `not_run` aqui, por
// orçamento zero (`adr/ADR-013`). O que está escrito foi copiado de fonte
// documental, não medido.

/** Data em que a tabela de preços foi copiada da fonte. */
export const CACHE_EM = '2026-10-06';

/** Dias após os quais a tabela deve ser reconferida antes de confiar no custo. */
export const VALIDADE_DIAS = 90;

/**
 * Níveis, do mais barato ao mais caro.
 *
 * `efeito` descreve para que o nível serve, em uma linha — é o texto que o
 * roteador devolve como justificativa, e precisa fazer sentido para quem lê
 * sem conhecer a tabela.
 */
export const NIVEIS = Object.freeze(['simples', 'media', 'complexa', 'maxima']);

/**
 * Catálogo. `entradaUSD` e `saidaUSD` são por milhão de tokens.
 *
 * `esforcoPadrao` é o que a API usa quando `output_config.effort` é omitido, e
 * NÃO é igual entre modelos: Opus 5.5 e Haiku 5.5 vêm em `medium`, Sonnet 5.5
 * em `high`. Quem assume um padrão único acaba pagando por esforço que não
 * pediu, ou recebendo menos do que esperava.
 */
export const MODELOS = Object.freeze({
  'claude-haiku-5-5': Object.freeze({
    id: 'claude-haiku-5-5',
    nome: 'Claude Haiku 5.5',
    nivel: 'simples',
    entradaUSD: 0.10,
    saidaUSD: 0.50,
    esforcoPadrao: 'medium',
    contexto: 1_000_000,
    // Sem fallback de recusa no servidor: se recusar, recusou.
    fallbackDeRecusa: false,
  }),
  'claude-sonnet-5-5': Object.freeze({
    id: 'claude-sonnet-5-5',
    nome: 'Claude Sonnet 5.5',
    nivel: 'media',
    entradaUSD: 2.00,
    saidaUSD: 10.00,
    esforcoPadrao: 'high',
    contexto: 1_000_000,
    fallbackDeRecusa: true,
  }),
  'claude-opus-5-5': Object.freeze({
    id: 'claude-opus-5-5',
    nome: 'Claude Opus 5.5',
    nivel: 'complexa',
    entradaUSD: 4.00,
    saidaUSD: 20.00,
    esforcoPadrao: 'medium',
    contexto: 1_000_000,
    fallbackDeRecusa: true,
  }),
  'claude-fable-5-1': Object.freeze({
    id: 'claude-fable-5-1',
    nome: 'Claude Fable 5.1',
    nivel: 'maxima',
    entradaUSD: 10.00,
    saidaUSD: 50.00,
    esforcoPadrao: 'high',
    contexto: 1_000_000,
    fallbackDeRecusa: true,
    // NUNCA escolhido automaticamente. Ver `roteador.mjs`: o nível `maxima` só
    // é alcançado com pedido explícito. Custa 2,5x o Opus na entrada e na
    // saída, e um roteador que escala sozinho até aqui transforma "economizar"
    // em "gastar mais sem ninguém ter decidido".
    somenteExplicito: true,
  }),
});

/** Modelo padrão de cada nível. */
export const MODELO_POR_NIVEL = Object.freeze({
  simples: 'claude-haiku-5-5',
  media: 'claude-sonnet-5-5',
  complexa: 'claude-opus-5-5',
  maxima: 'claude-fable-5-1',
});

/**
 * Diz se a tabela ainda está dentro do prazo de confiança.
 * @param {string} hoje instante ISO
 */
export function verificarValidade(hoje = new Date().toISOString()) {
  const dias = Math.floor(
    (new Date(hoje).getTime() - new Date(CACHE_EM).getTime()) / 86_400_000,
  );
  return {
    dias,
    vencida: dias > VALIDADE_DIAS,
    aviso: dias > VALIDADE_DIAS
      ? `Tabela de preços copiada há ${dias} dias (limite ${VALIDADE_DIAS}). `
        + 'Reconfira em platform.claude.com antes de usar o custo estimado para decidir.'
      : null,
  };
}

/**
 * Custo estimado de uma chamada, em dólares.
 *
 * É ESTIMATIVA, e o nome diz isso de propósito. Não considera cache de prompt
 * (que muda o preço de entrada em até 10x para menos), nem tokens de
 * raciocínio, que são cobrados como saída mesmo quando não são exibidos.
 * Serve para comparar alternativas, não para prever fatura.
 */
export function custoEstimadoUSD({modelo, tokensEntrada = 0, tokensSaida = 0}) {
  const m = MODELOS[modelo];
  if (!m) throw new Error(`modelo desconhecido: ${modelo}`);
  return (tokensEntrada / 1_000_000) * m.entradaUSD
    + (tokensSaida / 1_000_000) * m.saidaUSD;
}
