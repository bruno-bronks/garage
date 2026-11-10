declare namespace Cloudflare {
  interface Env {
    DB?: D1Database;
    BUCKET?: R2Bucket;
    /**
     * Feature flag do núcleo transacional da fatia F-01 (24, etapa 8).
     * "1" liga; qualquer outro valor, ou ausência, mantém /v1/* desligado.
     */
    CORE_F01_ENABLED?: string;
    /**
     * Ator de desenvolvimento LOCAL. Só tem efeito em build DEV, e só quando
     * não há sessão real. Ver lib/core/identidade.mjs: nenhum cabeçalho da
     * requisição vira identidade, nem com esta variável definida.
     */
    CORE_DEV_ACTOR?: string;
    /**
     * Liga a sessao real (ADR-011) como fonte de identidade. Exige a migration
     * 0003_sessao.sql aplicada. Quando "1", o modo CORE_DEV_ACTOR deixa de ser
     * alcancavel, inclusive em build DEV: havendo identidade real, nao deve
     * existir um caminho mais fraco em paralelo.
     */
    CORE_SESSAO_ATIVA?: string;
    /** Emissor OIDC. Padrao: https://accounts.google.com (ADR-011). */
    OIDC_ISSUER?: string;
    /** Credenciais do cliente OIDC. Nunca versionadas: ficam em .dev.vars. */
    OIDC_CLIENT_ID?: string;
    OIDC_CLIENT_SECRET?: string;
    /** Precisa bater exatamente com o cadastrado no provedor. */
    OIDC_REDIRECT_URI?: string;
  }
}
