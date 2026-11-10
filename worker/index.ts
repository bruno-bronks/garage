import { olpVaultRequest } from "../lib/olp-vault.mjs";
import { criarRepositorio } from "../lib/core/repositorio.mjs";
import { criarRoteadorCore } from "../lib/core/rotas.mjs";
import { criarResolvedorDeIdentidade } from "../lib/core/identidade.mjs";
import { criarLeitorDeSessao } from "../lib/core/sessao.mjs";
import { criarRotasDeAutenticacao, trocarCodigoNoProvedor } from "../lib/core/oidc.mjs";
import { olpRequest } from "../lib/olp-api.mjs";
import { oemRequest } from "../lib/oem-api.mjs";
import { mechanicalRequest } from "../lib/mechanical-agents.mjs";
import { visionRequest } from "../lib/damage-vision.mjs";
import handler from "vinext/server/fetch-handler";
import { runWithConnectorBinding } from "../lib/connector-context";
import type { ConnectorBinding } from "../lib/connector-contract.mjs";

const worker = {
  async fetch(request: Request, env: Cloudflare.Env, ctx: ExecutionContext<{ CONNECTORS?: ConnectorBinding }>) {
    // Nucleo transacional da fatia F-01, atras de feature flag (24, etapa 8).
    // Desligado por omissao: enquanto nao houver identidade real (ADR-011), o
    // roteador responde 401 a tudo, o que e o comportamento correto e nao um
    // defeito. A escrita local do frontend legado so e desabilitada quando
    // esta flag ligar — nunca os dois escrevendo (A-01 de 36, ADR-008).
    if (new URL(request.url).pathname.startsWith("/v1/")) {
      if (!env.DB || env.CORE_F01_ENABLED !== "1") {
        return Response.json(
          { code: "CORE_DISABLED", error: "Nucleo F-01 desligado neste ambiente." },
          { status: 404, headers: { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" } },
        );
      }
      const repo = criarRepositorio(env.DB);

      // Rotas de autenticacao: ISENTAS da checagem de identidade, pelo motivo
      // obvio de que existem para cria-la. E o perimetro mais sensivel do
      // sistema; tests/oidc.test.mjs cobre state forjado, id_token de outro
      // emissor ou audiencia, token expirado e e-mail nao verificado.
      if (env.OIDC_CLIENT_ID && env.OIDC_CLIENT_SECRET && env.OIDC_REDIRECT_URI) {
        const auth = criarRotasDeAutenticacao({
          repo,
          config: {
            issuer: env.OIDC_ISSUER || "https://accounts.google.com",
            clientId: env.OIDC_CLIENT_ID,
            clientSecret: env.OIDC_CLIENT_SECRET,
            redirectUri: env.OIDC_REDIRECT_URI,
          },
          trocarCodigo: trocarCodigoNoProvedor,
        });
        const resposta = await auth(request);
        if (resposta) return resposta;
      }

      const roteador = criarRoteadorCore({
        repo,
        // Identidade NUNCA sai de cabecalho. Ver lib/core/identidade.mjs.
        //
        // `lerSessao` so e injetado quando ha tabela de sessao, isto e, quando
        // a migration 0003 foi aplicada. Uma vez presente, ele tem prioridade
        // absoluta e o modo DEV deixa de ser alcancavel — inclusive em DEV.
        // Isso e deliberado: com identidade real disponivel, nao deve existir
        // um segundo caminho mais fraco rodando em paralelo.
        resolverIdentidade: criarResolvedorDeIdentidade({
          dev: Boolean(import.meta.env.DEV),
          env: env as unknown as Record<string, unknown>,
          lerSessao: env.CORE_SESSAO_ATIVA === "1"
            ? criarLeitorDeSessao({ repo })
            : undefined,
        }),
      });
      return roteador(request);
    }

    if (["/api/vision/status", "/api/vision/analyze"].includes(new URL(request.url).pathname)) return visionRequest(request, env);
    if (["/api/mechanical/extract", "/api/mechanical/analyze"].includes(new URL(request.url).pathname)) return mechanicalRequest(request, env);
    if (["/api/oem/status", "/api/oem/query"].includes(new URL(request.url).pathname)) return oemRequest(request, env);
    if (["/api/technical/status", "/api/technical/query"].includes(new URL(request.url).pathname)) return olpRequest(request, env);
    if (new URL(request.url).pathname === "/api/integrations/olp") return olpVaultRequest(request, env);
    let binding = ctx.props?.CONNECTORS;
    // Local preview emulates the same request-scoped capability. This branch and
    // the auxiliary service binding are absent from production builds.
    if (import.meta.env.DEV && !binding && env.CONNECTORS) {
      const preview = env.CONNECTORS;
      const expiresAt = Date.now() + 60_000;
      binding = {
        async getContext() {
          if (Date.now() >= expiresAt) return { status: "request_context_expired" };
          return preview.getContext?.() ?? { status: "binding_unavailable" };
        },
        async invoke(connectorId, actionName, args) {
          if (Date.now() >= expiresAt) {
            return { status: "request_context_expired", message: "This request has expired. Please try again." };
          }
          return preview.invoke(connectorId, actionName, args);
        },
      };
    }
    return runWithConnectorBinding(binding, () => handler.fetch(request, env, ctx));
  },
};

export default worker;
