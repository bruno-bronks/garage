#!/usr/bin/env node
// OB-34 — entrada única de produção na VPS (`adr/ADR-015`).
//
//   node servidor.mjs
//
// NÃO termina TLS e NÃO serve arquivo estático: as duas coisas são do nginx
// (OB-35). Este processo escuta em loopback e responde só `/v1/*` e `/api/*`.
//
// Variáveis lidas (nomes apenas — `AGENTS.md` proíbe transportar valores):
//
//   OBRIGATÓRIAS
//     GARAGE_PG_URL          conexão PostgreSQL; use o papel `garage_app`,
//                            NUNCA o dono da tabela nem superusuário (OB-27)
//   OPCIONAIS
//     PORTA                  padrão 8787, só em 127.0.0.1
//     CORE_F01_ENABLED       '1' liga o núcleo; desligado responde 404
//     CORE_SESSAO_ATIVA      '1' liga a leitura de sessão
//     ATRAS_DE_PROXY         '1' confia em X-Forwarded-*; ligue SÓ com nginx
//     OIDC_ISSUER, OIDC_CLIENT_ID, OIDC_CLIENT_SECRET, OIDC_REDIRECT_URI
//     VISION_MODEL, MECHANICAL_MODEL, OPENAI_API_KEY,
//     OLP_API_KEY, TECRMI_* ...  repassadas aos handlers de /api
//
// O processo RECUSA SUBIR se faltar `GARAGE_PG_URL`. Subir sem banco e
// responder erro a cada requisição seria disponibilidade falsa: o supervisor
// veria um processo vivo e ninguém saberia que nada funciona.

import {criarAdaptadorPg} from './lib/core/pg-adapter.mjs';
import {criarAplicacao} from './lib/servidor/aplicacao.mjs';
import {criarServidorNode} from './lib/servidor/node.mjs';
import {criarResolvedorDeIdentidade} from './lib/core/identidade.mjs';
import {criarLeitorDeSessao} from './lib/core/sessao.mjs';
import {criarRotasDeAutenticacao, trocarCodigoNoProvedor} from './lib/core/oidc.mjs';

const env = process.env;
const PORTA = Number(env.PORTA ?? 8787);

if (!env.GARAGE_PG_URL) {
  console.error('GARAGE_PG_URL ausente. O servidor nao sobe sem banco: processo');
  console.error('vivo respondendo erro a tudo e pior que processo que nao subiu.');
  process.exit(1);
}

const {default: pg} = await import('pg');
const pool = new pg.Pool({
  connectionString: env.GARAGE_PG_URL,
  max: Number(env.PG_POOL_MAX ?? 10),
  // Conexão presa é conexão que some do pool sem avisar.
  idleTimeoutMillis: 30_000,
  connectionTimeoutMillis: 5_000,
});
pool.on('error', erro => console.error('erro em conexao ociosa do pool:', erro.message));

const adaptador = criarAdaptadorPg({pool});

// Os handlers de /api sao importados sob demanda: um deles faltando nao deve
// impedir o nucleo de subir. O nucleo e o que atende a oficina; as
// integracoes sao acessorias.
const manipuladoresApi = {};
for (const [modulo, nome, caminhos] of [
  ['./lib/damage-vision.mjs', 'visionRequest', ['/api/vision/status', '/api/vision/analyze']],
  ['./lib/mechanical-agents.mjs', 'mechanicalRequest', ['/api/mechanical/extract', '/api/mechanical/analyze']],
  ['./lib/oem-api.mjs', 'oemRequest', ['/api/oem/status', '/api/oem/query']],
  ['./lib/olp-api.mjs', 'olpRequest', ['/api/technical/status', '/api/technical/query']],
]) {
  try {
    const m = await import(modulo);
    for (const c of caminhos) manipuladoresApi[c] = m[nome];
  } catch (erro) {
    console.error(`integracao ${modulo} indisponivel:`, erro.message);
  }
}

const nucleoLigado = env.CORE_F01_ENABLED === '1';

const oidcConfigurado = Boolean(
  env.OIDC_CLIENT_ID && env.OIDC_CLIENT_SECRET && env.OIDC_REDIRECT_URI,
);

const aplicacao = criarAplicacao({
  comRequisicao: fn => adaptador.comRequisicao(fn),
  ambiente: env,
  manipuladoresApi,
  resolverIdentidade: (requisicao, ctx) => criarResolvedorDeIdentidade({
    // Sem `import.meta.env` fora do Vite: em producao DEV e sempre falso, e
    // tem de ser. O modo DEV existia para desenvolvimento local no Worker.
    dev: false,
    env,
    lerSessao: env.CORE_SESSAO_ATIVA === '1'
      ? criarLeitorDeSessao({
        repo: {validarSessao: args => criarRepositorioLeve(ctx.db).validarSessao(args)},
      })
      : undefined,
  })(requisicao),
  rotasDeAutenticacao: oidcConfigurado
    ? (requisicao, repo) => criarRotasDeAutenticacao({
      repo,
      config: {
        issuer: env.OIDC_ISSUER || 'https://accounts.google.com',
        clientId: env.OIDC_CLIENT_ID,
        clientSecret: env.OIDC_CLIENT_SECRET,
        // OB-36: precisa ser o dominio real. O cookie `__Host-` exige Secure,
        // e IP nu nao serve.
        redirectUri: env.OIDC_REDIRECT_URI,
      },
      trocarCodigo: trocarCodigoNoProvedor,
    })(requisicao)
    : null,
});

/** Repositório mínimo para validar sessão antes de haver ator no escopo. */
function criarRepositorioLeve(db) {
  return {
    async validarSessao({token, instante}) {
      const {criarRepositorio} = await import('./lib/core/repositorio.mjs');
      return criarRepositorio(db).validarSessao({token, instante});
    },
  };
}

const servidor = criarServidorNode({
  manipulador: async requisicao => {
    if (!nucleoLigado && new URL(requisicao.url).pathname.startsWith('/v1/')) {
      return Response.json(
        {code: 'CORE_DISABLED', error: 'Nucleo F-01 desligado neste ambiente.'},
        {status: 404, headers: {'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff'}},
      );
    }
    return aplicacao(requisicao);
  },
  // Ligado SO quando ha nginx na frente. Sem proxy, isto deixaria o cliente
  // escolher o esquema que o servidor acredita estar usando — e e assim que
  // um cookie Secure vira cookie em claro (SN-09).
  confiarEmProxy: env.ATRAS_DE_PROXY === '1',
});

servidor.listen(PORTA, '127.0.0.1', () => {
  console.log(`garage ouvindo em 127.0.0.1:${PORTA}`);
  console.log(`  nucleo F-01: ${nucleoLigado ? 'LIGADO' : 'desligado'}`);
  console.log(`  sessao: ${env.CORE_SESSAO_ATIVA === '1' ? 'ligada' : 'desligada'}`);
  console.log(`  OIDC: ${oidcConfigurado ? 'configurado' : 'NAO configurado'}`);
  console.log(`  atras de proxy: ${env.ATRAS_DE_PROXY === '1' ? 'sim' : 'nao'}`);
});

// Encerramento limpo: para de aceitar, deixa o que esta em voo terminar e
// DEVOLVE as conexoes. Sem o `pool.end()`, o PostgreSQL fica com conexoes
// penduradas ate o timeout dele — e num `systemctl restart` isso acumula.
let encerrando = false;
for (const sinal of ['SIGTERM', 'SIGINT']) {
  process.on(sinal, () => {
    if (encerrando) return;
    encerrando = true;
    console.log(`${sinal} recebido; encerrando.`);
    servidor.close(async () => {
      await pool.end().catch(() => {});
      process.exit(0);
    });
    // Rede de seguranca: requisicao presa nao segura o processo para sempre.
    setTimeout(() => process.exit(0), 10_000).unref();
  });
}
