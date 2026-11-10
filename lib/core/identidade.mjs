// Fatia F-01 — resolução de identidade na borda do núcleo.
//
// POR QUE ESTE ARQUIVO É CURTO DE PROPÓSITO: ele é o ponto onde D-10 poderia
// voltar. Hoje `app/chatgpt-auth.ts` e `lib/olp-vault.mjs` tratam o cabeçalho
// `oai-authenticated-user-id` como prova de identidade, sem validar assinatura,
// emissor, audiência ou expiração. A fatia F-01 existe, em boa parte, para
// acabar com isso — e a tentação, ao ligar o núcleo localmente, é aceitar um
// cabeçalho "só para testar".
//
// Aqui NENHUM cabeçalho da requisição vira identidade. Nunca. Nem em DEV.
//
// Enquanto o Auth.js de `adr/ADR-011` não entra, `lerSessao` é o encaixe onde
// ele vai ser plugado: uma função que valida a sessão no servidor e devolve
// `{usuarioId}`. Sem ela, o núcleo simplesmente não autentica ninguém.

/**
 * @param {object} opcoes
 * @param {boolean} opcoes.dev            `import.meta.env.DEV` do worker.
 * @param {Record<string,unknown>} opcoes.env  Variáveis do ambiente.
 * @param {(req: Request) => Promise<{usuarioId?: string} | null>} [opcoes.lerSessao]
 *        Validação real da sessão (ADR-011). Ausente enquanto o Auth.js não entra.
 * @returns {(req: Request) => Promise<{usuarioId: string, origem: string} | null>}
 */
export function criarResolvedorDeIdentidade({dev = false, env = {}, lerSessao} = {}) {
  return async function resolverIdentidade(requisicao) {
    // 1. Sessão validada no servidor. É o único caminho de produção.
    if (typeof lerSessao === 'function') {
      // Falha de sessão NÃO degrada para um caminho mais fraco: propaga.
      // Cair para o modo DEV quando a sessão quebra seria um desvio de
      // autenticação que só apareceria durante uma indisponibilidade.
      const sessao = await lerSessao(requisicao);
      if (sessao?.usuarioId) return {usuarioId: sessao.usuarioId, origem: 'sessao'};
      return null;
    }

    // 2. Identidade de desenvolvimento. Exige DEV **e** variável explícita.
    //    Duas condições de propósito: uma variável esquecida num ambiente
    //    publicado não basta para abrir o sistema, e um build de DEV sem a
    //    variável também não.
    //
    //    O ator vem da VARIÁVEL, definida por quem roda a máquina — nunca da
    //    requisição, que qualquer cliente controla.
    if (dev) {
      const ator = typeof env.CORE_DEV_ACTOR === 'string' ? env.CORE_DEV_ACTOR.trim() : '';
      if (ator !== '') return {usuarioId: ator, origem: 'dev-env'};
    }

    // 3. Sem sessão e sem modo DEV configurado: ninguém entra. Em particular,
    //    nenhum cabeçalho `oai-*` é consultado em caminho algum deste arquivo.
    return null;
  };
}
