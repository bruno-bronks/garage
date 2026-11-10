// Roteador de modelos Claude: tarefa entra, modelo e esforço saem.
//
// PRINCÍPIO: a decisão é DETERMINÍSTICA e LEGÍVEL. Não há chamada de API para
// classificar — usar um modelo para decidir qual modelo usar pagaria uma
// chamada para economizar em outra, o que não fecha com orçamento zero
// (`adr/ADR-013`), e tornaria a decisão irreproduzível.
//
// As regras estão em `SINAIS`, como tabela, de propósito: um roteador cujas
// regras não dá para ler é um roteador em que não dá para discordar.
//
// TRÊS REGRAS QUE MANDAM NAS OUTRAS:
//
//   1. NA DÚVIDA, SOBE. Sinal fraco ou ausente nunca vira "é simples".
//      O erro de rotear para baixo é silencioso — vem como resposta pior, não
//      como exceção. O de rotear para cima aparece na fatura, onde é visível.
//
//   2. RISCO IRREVERSÍVEL IGNORA TAMANHO. Trocar uma string é trivial; trocar
//      a string que decide autorização entre contas não é. O que importa é o
//      custo de errar, não o número de linhas.
//
//   3. O NÍVEL `maxima` NUNCA É ALCANÇADO SOZINHO. Fable 5.1 custa 2,5x o
//      Opus; escalar até lá por conta própria inverte o propósito do roteador.
//
// O QUE ELE NÃO FAZ, e não deve ser apresentado como se fizesse: não mede
// qualidade. Ele não sabe se o nível barato dá conta da tarefa — aplica regras
// escritas por uma pessoa. Saber exige medir com uma eval sobre tráfego real,
// e isso segue `not_run`.

import {
  MODELO_POR_NIVEL, MODELOS, NIVEIS, custoEstimadoUSD, verificarValidade,
} from './modelos.mjs';

const s = (padrao, motivo) => ({padrao, motivo});

/**
 * Tabela de sinais. Cada entrada traz o padrão e o MOTIVO em texto — é o
 * motivo que vira justificativa na saída, para a decisão poder ser contestada
 * sem ler código.
 */
export const SINAIS = Object.freeze({
  // Risco: escala para `complexa` sozinho, independentemente de tudo o mais.
  risco: Object.freeze([
    s(/autoriza|permiss|autentic|sess[ãa]o|token|credencia|segredo|senha/i,
      'mexe em autenticação ou autorização: errar abre porta que ninguém vê abrir'),
    s(/tenant|isolamento|entre contas|multi-?tenant|conta alheia/i,
      'mexe no isolamento entre contas: sem RLS (ADR-013), esta é a única barreira que existe'),
    s(/pagar|pagamento|valor|preço|cobran|financeir|fatura|dinheiro/i,
      'toca em dinheiro: erro vira prejuízo de alguém, não bug de tela'),
    s(/migration|migra[çc][ãa]o|apaga|deletar|drop |truncate|irrevers/i,
      'operação irreversível sobre dados: não há desfazer depois do commit'),
    s(/privacidade|dado pessoal|lgpd|telefone|cpf|e-?mail do cliente/i,
      'envolve dado pessoal: exposição não se recolhe depois'),
    s(/produ[çc][ãa]o|deploy|rollback/i,
      'alcança produção: o custo do erro é externo ao projeto'),
  ]),

  // Complexidade intrínseca: raciocínio longo, muitas restrições interagindo.
  complexa: Object.freeze([
    s(/arquitetura|arquitetural|design de sistema|adr\b|trade-?off/i,
      'decisão de arquitetura: consequências duram além da tarefa'),
    s(/concorr[êe]ncia|corrida|race|deadlock|idempot[êe]ncia|transa[çc][ãa]o/i,
      'concorrência: o caso que quebra é o que não aparece em teste feliz'),
    s(/investigar|depurar|debug|causa raiz|por que .* falha|intermitente/i,
      'depuração de causa desconhecida: o espaço de busca é o sistema inteiro'),
    s(/plano de|projetar|especifica[çc][ãa]o|modelar/i,
      'trabalho de projeto, não de execução'),
    s(/performance|otimiza[çc][ãa]o|gargalo|lat[êe]ncia/i,
      'otimização: exige medir antes de concluir'),
  ]),

  // Trabalho de código comum: conhecido, verificável, com padrão a seguir.
  media: Object.freeze([
    s(/implementar|escrever|criar (a |o )?(rota|fun[çc][ãa]o|m[óo]dulo|componente|teste)/i,
      'implementação com padrão já estabelecido no repositório'),
    s(/refator|reorganiz|extrair|renomear .* em v[áa]rios/i,
      'refatoração: mecânica, mas precisa preservar comportamento'),
    s(/teste|cobertura|caso de borda/i,
      'escrita de teste: exige entender o comportamento, não só o código'),
    s(/corrigir|consertar|bug|falha no/i,
      'correção de defeito conhecido'),
  ]),

  // Mecânico: transformação sem julgamento.
  simples: Object.freeze([
    s(/formatar|identar|lint|organizar import/i, 'transformação mecânica de texto'),
    s(/renomear|substituir|trocar (uma |a |o )?(string|vari[áa]vel|nome)/i,
      'substituição local e verificável de relance'),
    s(/traduzir|resumir|listar|extrair o|classificar/i,
      'extração ou classificação de texto'),
    s(/comentar|documentar esta|docstring/i, 'escrita de comentário sobre código existente'),
  ]),
});

const ESFORCO_POR_NIVEL = Object.freeze({
  simples: 'low',
  media: 'medium',
  complexa: 'high',
  // `maxima` fica em `high`, não em `max`: o nível já é o modelo mais caro que
  // existe, e somar o esforço mais caro em cima multiplica o gasto sem
  // ninguém ter pedido. Quem quiser `max` passa `esforco` explicitamente.
  maxima: 'high',
});

const indice = nivel => NIVEIS.indexOf(nivel);

function exigirNivel(nivel, campo) {
  if (nivel === undefined || nivel === null) return null;
  if (!NIVEIS.includes(nivel)) {
    throw new Error(`${campo} inválido: ${JSON.stringify(nivel)}. Use ${NIVEIS.join(', ')}.`);
  }
  return nivel;
}

/** Casa a descrição contra um grupo de sinais e devolve os motivos que bateram. */
const motivosDe = (grupo, texto) =>
  grupo.filter(sinal => sinal.padrao.test(texto)).map(sinal => sinal.motivo);

/**
 * Decide modelo e esforço para uma tarefa.
 *
 * @param {object} opcoes
 * @param {string} opcoes.descricao  O que a tarefa pede, em texto livre.
 * @param {number} [opcoes.arquivos] Quantos arquivos a mudança alcança.
 * @param {number} [opcoes.linhas]   Quantas linhas, aproximadamente.
 * @param {string} [opcoes.nivelMinimo] Piso explícito de quem pediu.
 * @param {string} [opcoes.nivelMaximo] Teto explícito de quem pediu.
 * @param {string} [opcoes.esforco]  Sobrescreve o esforço derivado do nível.
 * @param {number} [opcoes.tokensEntrada] Para a estimativa de custo.
 * @param {number} [opcoes.tokensSaida]
 * @param {string} [opcoes.hoje]     Instante ISO, para a validade da tabela.
 */
export function rotearTarefa({
  descricao = '',
  arquivos = 0,
  linhas = 0,
  nivelMinimo,
  nivelMaximo,
  esforco,
  tokensEntrada = 0,
  tokensSaida = 0,
  hoje = new Date().toISOString(),
} = {}) {
  const piso = exigirNivel(nivelMinimo, 'nivelMinimo');
  const teto = exigirNivel(nivelMaximo, 'nivelMaximo');

  const texto = String(descricao ?? '').trim();
  const justificativa = [];
  const avisos = [];

  // --- 1. Sinais de risco. Escalam sozinhos e não são negociáveis por tamanho.
  const riscos = motivosDe(SINAIS.risco, texto);
  const temRisco = riscos.length > 0;

  // --- 2. Classificação por conteúdo.
  const sinaisComplexa = motivosDe(SINAIS.complexa, texto);
  const sinaisMedia = motivosDe(SINAIS.media, texto);
  const sinaisSimples = motivosDe(SINAIS.simples, texto);

  let nivel;
  if (sinaisComplexa.length > 0) {
    nivel = 'complexa';
    justificativa.push(...sinaisComplexa);
  } else if (sinaisMedia.length > 0) {
    nivel = 'media';
    justificativa.push(...sinaisMedia);
  } else if (sinaisSimples.length > 0) {
    nivel = 'simples';
    justificativa.push(...sinaisSimples);
  } else {
    // REGRA 1. Nenhum sinal reconhecido não quer dizer "é fácil" — quer dizer
    // que não sabemos. Cair no barato aqui seria transformar ausência de
    // informação em afirmação sobre a tarefa.
    nivel = 'media';
    justificativa.push(
      'nenhum sinal reconhecido na descrição: na dúvida sobe, porque sinal '
      + 'insuficiente não é evidência de tarefa simples',
    );
  }

  // --- 3. Escala do trabalho. SOBE, nunca desce (um trabalho de arquitetura
  // em um arquivo só continua sendo arquitetura).
  if (arquivos >= 10 || linhas >= 2000) {
    const subiu = indice(nivel) < indice('complexa') && (arquivos >= 40 || linhas >= 10000);
    const alvo = subiu ? 'complexa' : 'media';
    if (indice(alvo) > indice(nivel)) {
      justificativa.push(
        `escala do trabalho (${arquivos} arquivo(s), ~${linhas} linha(s)): `
        + 'muito a sustentar em contexto ao mesmo tempo',
      );
      nivel = alvo;
    }
  }

  // --- 4. REGRA 2. Risco irreversível sobrepõe tudo acima.
  if (temRisco && indice(nivel) < indice('complexa')) {
    justificativa.push(
      `risco irreversível eleva o nível independentemente do tamanho — ${riscos[0]}`,
    );
    nivel = 'complexa';
  } else if (temRisco) {
    justificativa.push(...riscos);
  }

  // --- 5. Piso explícito.
  if (piso && indice(piso) > indice(nivel)) {
    justificativa.push(
      piso === 'maxima'
        ? 'nível máximo pedido de forma explícita: o roteador nunca chega aqui sozinho'
        : `piso explícito de quem pediu: ${piso}`,
    );
    nivel = piso;
  }

  // --- 6. REGRA 3. Sem pedido explícito, `maxima` é inalcançável.
  if (nivel === 'maxima' && piso !== 'maxima') {
    nivel = 'complexa';
    avisos.push('nível máximo não é alcançado automaticamente; use nivelMinimo: "maxima".');
  }

  // --- 7. Teto explícito. Rebaixa, mas fica registrado: é decisão humana de
  // gastar menos, não avaliação de que a tarefa ficou mais simples.
  let rebaixadoPorTeto = false;
  if (teto && indice(teto) < indice(nivel)) {
    justificativa.push(
      `teto explícito de quem pediu (${teto}) rebaixou a decisão de ${nivel}: `
      + 'escolha de custo, não reavaliação da dificuldade',
    );
    nivel = teto;
    rebaixadoPorTeto = true;
  }

  const modelo = MODELO_POR_NIVEL[nivel];
  const validade = verificarValidade(hoje);
  if (validade.aviso) avisos.push(validade.aviso);
  if (temRisco && rebaixadoPorTeto) {
    avisos.push(
      'teto aplicado a uma tarefa marcada como risco irreversível: '
      + 'confirme que isso é mesmo o que se quer.',
    );
  }

  return {
    nivel,
    modelo,
    modeloNome: MODELOS[modelo].nome,
    esforco: esforco ?? ESFORCO_POR_NIVEL[nivel],
    justificativa,
    avisos,
    rebaixadoPorTeto,
    risco: riscos,
    custoEstimadoUSD: custoEstimadoUSD({modelo, tokensEntrada, tokensSaida}),
    custoNota:
      'Estimativa para comparar alternativas, não previsão de fatura: ignora '
      + 'cache de prompt (que reduz a entrada em até 10x) e não separa tokens '
      + 'de raciocínio, cobrados como saída mesmo quando não exibidos.',
  };
}
