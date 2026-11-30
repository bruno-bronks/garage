// OB-34 — a aplicação de produção, montada por requisição.
//
// `adr/ADR-015`. Junta o que já existe sem alterar nada: a ponte `node:http`
// (OB-33), o adaptador PostgreSQL (OB-25) e `criarRoteadorCore`, intocado.
//
// ---------------------------------------------------------------------------
// POR QUE O REPOSITÓRIO É CONSTRUÍDO POR REQUISIÇÃO
//
// `app.usuario_id` e `app.conta_id` são estado de SESSÃO do PostgreSQL. Com o
// pool escolhendo conexão a cada consulta, metade das consultas de uma
// requisição rodaria fora do escopo, e o RLS devolveria zero linhas de forma
// intermitente — o pior modo de falha possível, porque parece bug de dado e
// não de configuração.
//
// Então: uma conexão por requisição, um repositório amarrado a ela, e a
// conexão devolvida no fim aconteça o que acontecer.
//
// A ORDEM DAS DUAS VARIÁVEIS É A SEGURANÇA, não detalhe de implementação:
//
//   app.usuario_id — definido assim que a sessão é validada NO SERVIDOR.
//   app.conta_id   — definido pelo gancho do repositório, e só depois de o
//                    membership provar o vínculo. A alegação `X-Tenant-Id`
//                    nunca vira escopo de banco; ela só escolhe QUAL
//                    membership consultar.
// ---------------------------------------------------------------------------

import {criarRepositorio} from '../core/repositorio.mjs';
import {criarRoteadorCore} from '../core/rotas.mjs';

const semCache = {
  'Content-Type': 'application/json',
  'Cache-Control': 'no-store',
  'X-Content-Type-Options': 'nosniff',
};

const falhar = (status, code, error) =>
  new Response(JSON.stringify({code, error}), {status, headers: semCache});

/**
 * Monta o manipulador de requisições.
 *
 * @param {object} opcoes
 * @param {(fn: (ctx: object) => Promise<Response>) => Promise<Response>} opcoes.comRequisicao
 *   escopo de conexão; em produção é `criarAdaptadorPg(...).comRequisicao`.
 * @param {object} opcoes.ambiente  `process.env` na VPS; era `env` no Worker.
 * @param {(req: Request, ctx?: object) => Promise<{usuarioId: string}|null>} opcoes.resolverIdentidade
 * @param {object} [opcoes.manipuladoresApi] rotas `/api/*`, por caminho.
 * @param {object} [opcoes.rotasDeAutenticacao] manipulador do OIDC, se configurado.
 * @param {() => string} [opcoes.agora]
 */
/** Rotas que estabelecem ou encerram a identidade, em vez de agir por ela. */
const ROTAS_DE_TROCA_DE_IDENTIDADE = /^\/v1\/auth\/(?:(?:login|callback)\/[^/]+|logout)$/;
const trocaDeIdentidade = caminho => ROTAS_DE_TROCA_DE_IDENTIDADE.test(caminho);

export function criarAplicacao({
  comRequisicao,
  ambiente = {},
  resolverIdentidade,
  manipuladoresApi = {},
  rotasDeAutenticacao = null,
  agora = () => new Date().toISOString(),
}) {
  if (typeof comRequisicao !== 'function') {
    throw new Error('aplicação exige comRequisicao');
  }
  if (typeof resolverIdentidade !== 'function') {
    throw new Error('aplicação exige resolverIdentidade');
  }

  return async function aplicacao(requisicao) {
    const caminho = new URL(requisicao.url).pathname;

    // --- /api/integrations/olp: o cofre legado NÃO roda fora do Cloudflare.
    // Ele depende de `env.DB` e é a origem de D-10 (cabeçalho de hospedagem
    // tratado como prova de identidade). `adr/ADR-011` o descarta. Código
    // próprio em vez de 404: quem chamar descobre que a rota foi desativada,
    // em vez de achar que errou o caminho.
    if (caminho === '/api/integrations/olp') {
      return falhar(503, 'VAULT_DISABLED',
        'O cofre de integração não opera nesta hospedagem. Recadastre a chave (ADR-011).');
    }

    // --- /api/*: integrações. Recebem o ambiente no lugar do `env` do Worker.
    const api = manipuladoresApi[caminho];
    if (api) return api(requisicao, ambiente);

    if (!caminho.startsWith('/v1/')) {
      // Estático é do nginx (OB-35). A aplicação Node não serve arquivo, e
      // responder 404 aqui é o comportamento certo — não uma falha.
      return falhar(404, 'NOT_FOUND', 'Recurso não encontrado.');
    }

    // --- /v1/*: núcleo transacional, dentro de UM escopo de conexão.
    return comRequisicao(async ctx => {
      // Login, callback e logout TROCAM de identidade: não podem rodar sob a
      // da sessão anterior. Até 30/11/2026 rodavam, e entrar como A com a
      // sessão de B ainda válida falhava — B virava ator do RLS, a política
      // de `usuario` escondia a linha de A, e o login tentava criar A de novo.
      // Sem ator aqui, vale o caso "antes do login" que as políticas de
      // `usuario` e `sessao` já preveem; nenhuma política é afrouxada.
      // `/v1/auth/sessao` NÃO entra: ela responde "quem é" e precisa da
      // identidade (AP-09).
      const identidade = trocaDeIdentidade(caminho)
        ? null
        : await resolverIdentidade(requisicao, ctx);

      // O ator vai para o banco assim que a sessão é validada: é ele que as
      // políticas de `membership`, `usuario` e `sessao` usam. Sem ator, o
      // escopo fica vazio e o RLS devolve zero — modo de falha fechado.
      if (identidade?.usuarioId) await ctx.definirAtor(identidade.usuarioId);

      const repo = criarRepositorio(ctx.db, {
        // A conta só entra no escopo pelo gancho, depois do membership.
        aoConfirmarConta: ctx.definirConta,
      });

      if (rotasDeAutenticacao) {
        const resposta = await rotasDeAutenticacao(requisicao, repo);
        if (resposta) return resposta;
      }

      const roteador = criarRoteadorCore({
        repo,
        resolverIdentidade: async () => identidade,
        agora,
      });
      return roteador(requisicao);
    });
  };
}
