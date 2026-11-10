// Fatia F-01 — leitura da sessão a partir do cookie.
//
// Este é o `lerSessao` que `lib/core/identidade.mjs` deixou encaixado. Com ele
// ligado, o núcleo passa a ter identidade real e o modo DEV deixa de ser o
// único caminho.
//
// O que ele NÃO faz, de propósito: emitir a sessão. Criar sessão é
// consequência de um login bem-sucedido, e o login (OIDC, pelo Auth.js de
// ADR-011) é a peça que falta. `repo.criarSessao` é o ponto onde esse fluxo
// encaixa — ele já existe e já é testado.

/** Nome do cookie. `__Host-` exige Secure, Path=/ e proíbe Domain. */
export const NOME_COOKIE_SESSAO = '__Host-garage_sessao';

/** Atributos do cookie de sessão. Centralizados para não divergirem. */
export const ATRIBUTOS_COOKIE_SESSAO = Object.freeze({
  httpOnly: true,
  secure: true,
  sameSite: 'Lax',
  path: '/',
});

/**
 * Monta o `Set-Cookie` da sessão. Usado por quem emitir o login.
 * @param {string} token valor em claro, que só existe aqui e no navegador.
 * @param {number} maxAgeSegundos
 */
export function cabecalhoDeCookie(token, maxAgeSegundos) {
  return `${NOME_COOKIE_SESSAO}=${token}; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=${maxAgeSegundos}`;
}

/** Cookie de remoção, para o logout. */
export function cabecalhoDeCookieRemovido() {
  return `${NOME_COOKIE_SESSAO}=; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=0`;
}

function lerCookie(requisicao, nome) {
  const bruto = requisicao.headers.get('Cookie');
  if (!bruto) return null;
  for (const parte of bruto.split(';')) {
    const sep = parte.indexOf('=');
    if (sep === -1) continue;
    if (parte.slice(0, sep).trim() === nome) {
      const valor = parte.slice(sep + 1).trim();
      return valor === '' ? null : valor;
    }
  }
  return null;
}

/**
 * Cria o leitor de sessão para injetar em `criarResolvedorDeIdentidade`.
 *
 * Consulta o banco a CADA requisição, sem cache. É isso que torna a revogação
 * imediata (OB-07) — e é por isso que cache aqui não é otimização inocente:
 * cada segundo de cache é um segundo em que uma sessão revogada ainda abre a
 * porta.
 *
 * @param {{repo: object, agora?: () => string}} opcoes
 */
export function criarLeitorDeSessao({repo, agora = () => new Date().toISOString()}) {
  if (!repo?.validarSessao) throw new Error('leitor de sessão exige repo com validarSessao');
  return async function lerSessao(requisicao) {
    const token = lerCookie(requisicao, NOME_COOKIE_SESSAO);
    if (!token) return null;
    return repo.validarSessao({token, instante: agora()});
  };
}
