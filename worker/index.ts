import { olpVaultRequest } from "../lib/olp-vault.mjs";
import { olpRequest } from "../lib/olp-api.mjs";
import { oemRequest } from "../lib/oem-api.mjs";
import { mechanicalRequest } from "../lib/mechanical-agents.mjs";
import { visionRequest } from "../lib/damage-vision.mjs";
import handler from "vinext/server/fetch-handler";
import { runWithConnectorBinding } from "../lib/connector-context";
import type { ConnectorBinding } from "../lib/connector-contract.mjs";

const worker = {
  fetch(request: Request, env: Cloudflare.Env, ctx: ExecutionContext<{ CONNECTORS?: ConnectorBinding }>) {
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
