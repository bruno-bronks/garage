import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  globalIgnores([
    "dist/**",
    ".vinext/**",
    ".wrangler/**",
    ".sites-runtime/**",
    "outputs/**",
    "work/**",
    // three.js vendorizado: codigo de terceiro, nao mantido aqui. Varria-lo
    // produzia 197 erros que nao sao do projeto e afogavam os que sao.
    "public/vendor/**",
  ]),
  {
    // public/ e tests/ nao sao codigo de aplicacao Next: sao scripts de
    // navegador e testes do runner do Node. A regra abaixo existe para impedir
    // atribuicao ao `module` do CommonJS no bundle do Next; aqui `module` e
    // palavra do dominio (modulo do veiculo: wiring, manuals, components) em
    // declaracao local, e a regra e falso positivo.
    files: ["public/**/*.js", "tests/**/*.mjs"],
    rules: {
      "@next/next/no-assign-module-variable": "off",
    },
  },
  {
    files: ["components/ui/**/*.{ts,tsx}", "hooks/use-mobile.ts"],
    rules: {
      // These files are vendored verbatim from shadcn@4.17.0. Keep the
      // registry source intact while applying the stricter rules to Site code.
      "@typescript-eslint/no-unused-vars": "off",
      "react-hooks/purity": "off",
      "react-hooks/set-state-in-effect": "off",
    },
  },
]);

export default eslintConfig;
