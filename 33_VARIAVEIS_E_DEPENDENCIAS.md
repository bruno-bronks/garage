# 33 — Variáveis e dependências observadas

Somente nomes, nunca valores. A lista é um inventário por leitura estática e exemplo de ambiente; validar acessos indiretos por configuração. Não expor .env real.

- `CONNECTORS`
- `DB`
- `DEV`
- `MECHANICAL_MODEL`
- `OLP_API_KEY`
- `OLP_VAULT_KEY`
- `OPENAI_API_KEY`
- `TECRMI_ACCOUNT`
- `TECRMI_COMPANY`
- `TECRMI_CONSUMER_ID`
- `TECRMI_ORIGIN`
- `TECRMI_PASSWORD`
- `VISION_MODEL`

## Dependências declaradas na baseline

Ranges abaixo são observados em package.json, não recomendação de latest ou pin do alvo. O package-lock.json deve ser preservado e avaliado por SCA; não se afirma ausência de vulnerabilidades. Vinext beta e adapters específicos do hosting precisam de análise de suporte/portabilidade na arquitetura alvo.

| Pacote | Range declarado | Grupo |
|---|---|---|
| `@base-ui/react` | `^1.7.0` | dependencies |
| `@hookform/resolvers` | `^5.7.1` | dependencies |
| `@shadcn/react` | `^0.3.0` | dependencies |
| `class-variance-authority` | `0.7.1` | dependencies |
| `clsx` | `2.1.1` | dependencies |
| `cmdk` | `^1.1.1` | dependencies |
| `date-fns` | `^4.4.0` | dependencies |
| `drizzle-orm` | `0.45.2` | dependencies |
| `embla-carousel-react` | `^8.6.0` | dependencies |
| `input-otp` | `^1.4.2` | dependencies |
| `lucide-react` | `^1.31.0` | dependencies |
| `next` | `16.3.4` | dependencies |
| `next-themes` | `^0.4.6` | dependencies |
| `radix-ui` | `^1.6.7` | dependencies |
| `react` | `19.2.6` | dependencies |
| `react-day-picker` | `^10.0.1` | dependencies |
| `react-dom` | `19.2.6` | dependencies |
| `react-hook-form` | `^7.85.0` | dependencies |
| `react-resizable-panels` | `^4.12.2` | dependencies |
| `recharts` | `^3.8.0` | dependencies |
| `sonner` | `^2.0.8` | dependencies |
| `tailwind-merge` | `3.6.0` | dependencies |
| `vaul` | `^1.1.2` | dependencies |
| `zod` | `^3.25.76` | dependencies |
| `@cloudflare/vite-plugin` | `1.37.1` | devDependencies |
| `@cloudflare/workers-types` | `4.20260515.1` | devDependencies |
| `@tailwindcss/postcss` | `4.2.1` | devDependencies |
| `@types/node` | `22.19.19` | devDependencies |
| `@types/react` | `19.2.14` | devDependencies |
| `@types/react-dom` | `19.2.3` | devDependencies |
| `@vitejs/plugin-react` | `6.0.2` | devDependencies |
| `@vitejs/plugin-rsc` | `0.5.26` | devDependencies |
| `drizzle-kit` | `0.31.10` | devDependencies |
| `eslint` | `9.39.4` | devDependencies |
| `eslint-config-next` | `16.3.4` | devDependencies |
| `json-rpc-2.0` | `1.7.1` | devDependencies |
| `raw-body` | `3.0.2` | devDependencies |
| `react-server-dom-webpack` | `19.2.6` | devDependencies |
| `tailwindcss` | `4.2.1` | devDependencies |
| `tw-animate-css` | `^1.4.0` | devDependencies |
| `typescript` | `5.9.3` | devDependencies |
| `vinext` | `1.0.0-beta.5` | devDependencies |
| `vite` | `8.0.13` | devDependencies |
| `wrangler` | `4.92.0` | devDependencies |

Não adicionar LangGraph, pgvector, broker ou SDK MCP antes do ADR e da fatia correspondente. Segredos novos exigem cofre e mecanismo de provisionamento do ambiente.
