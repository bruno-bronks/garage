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
  }
}
