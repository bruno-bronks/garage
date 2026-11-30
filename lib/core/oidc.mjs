// Fatia F-01 — login OIDC (ADR-011).
//
// Este é o fluxo que faltava: redirecionar ao provedor, trocar o código por
// token, verificar as reivindicações e só então chamar `repo.criarSessao`.
//
// SOBRE NÃO VERIFICAR A ASSINATURA DO id_token: o token é recebido DIRETAMENTE
// do endpoint de token do provedor, por TLS, numa requisição autenticada com
// `client_secret`. Nesse caminho, OIDC Core 3.1.3.7 dispensa a validação de
// assinatura — o canal já prova a origem. O que NÃO se dispensa, e está
// verificado aqui, são as reivindicações: emissor, audiência, expiração e
// e-mail verificado. Se algum dia o `id_token` passar a chegar por outro
// caminho (fluxo implícito, ou vindo do navegador), isto deixa de valer e a
// verificação de assinatura com JWKS passa a ser obrigatória.
//
// LIMITE: o aperto de mão real com o provedor não é exercitado pelos testes.
// `trocarCodigo` é injetado, como `fetcher` em lib/olp-api.mjs. O fluxo
// inteiro é testado; a chamada de rede ao Google segue `not_run`.

import {
  NOME_COOKIE_SESSAO,
  cabecalhoDeCookie,
  cabecalhoDeCookieRemovido,
} from './sessao.mjs';

/** Cookie que guarda o `state`, para o callback poder compará-lo. */
export const NOME_COOKIE_ESTADO = '__Host-garage_oidc_estado';

const ESCOPOS = 'openid email profile';
const VALIDADE_SESSAO_SEGUNDOS = 60 * 60 * 12;

const cookieDeEstado = valor =>
  `${NOME_COOKIE_ESTADO}=${valor}; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=600`;
const cookieDeEstadoRemovido = () =>
  `${NOME_COOKIE_ESTADO}=; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=0`;

function lerCookie(requisicao, nome) {
  const bruto = requisicao.headers.get('Cookie');
  if (!bruto) return null;
  for (const parte of bruto.split(';')) {
    const sep = parte.indexOf('=');
    if (sep === -1) continue;
    if (parte.slice(0, sep).trim() === nome) {
      const v = parte.slice(sep + 1).trim();
      return v === '' ? null : v;
    }
  }
  return null;
}

const aleatorio = () => {
  const b = crypto.getRandomValues(new Uint8Array(32));
  return btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};

/** Comparação em tempo constante, para o `state` não vazar por temporização. */
function iguaisEmTempoConstante(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
  let diferenca = 0;
  for (let i = 0; i < a.length; i++) diferenca |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diferenca === 0;
}

/** Lê as reivindicações sem verificar assinatura — ver o cabeçalho do arquivo. */
function lerReivindicacoes(idToken) {
  if (typeof idToken !== 'string') return null;
  const partes = idToken.split('.');
  if (partes.length !== 3) return null;
  try {
    const json = new TextDecoder().decode(
      Uint8Array.from(atob(partes[1].replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0)),
    );
    return JSON.parse(json);
  } catch {
    return null;
  }
}

const falhar = (status, code, error) =>
  Response.json({code, error}, {
    status,
    headers: {'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff'},
  });

const redirecionar = (destino, cookies) => {
  const h = new Headers({Location: destino, 'Cache-Control': 'no-store'});
  for (const c of cookies) h.append('Set-Cookie', c);
  return new Response(null, {status: 302, headers: h});
};

/**
 * Cria o manipulador das rotas de autenticação.
 *
 * Devolve `null` para qualquer caminho que não seja dele, para que o worker
 * siga adiante. **Estas rotas são isentas da checagem de identidade**, pelo
 * motivo óbvio: elas existem para criar a identidade. Essa isenção é o
 * perímetro mais sensível do sistema, e é por isso que O-04 a O-08 testam
 * exatamente o que entra por aqui.
 */
export function criarRotasDeAutenticacao({repo, config, trocarCodigo, agora = () => new Date().toISOString()}) {
  if (!repo?.criarSessao) throw new Error('rotas de autenticação exigem repo com criarSessao');
  if (!config?.clientId || !config?.redirectUri || !config?.issuer) {
    throw new Error('configuração OIDC incompleta');
  }

  async function iniciar() {
    const estado = aleatorio();
    const destino = new URL(`${config.issuer.replace(/\/$/, '')}/o/oauth2/v2/auth`);
    destino.searchParams.set('client_id', config.clientId);
    destino.searchParams.set('redirect_uri', config.redirectUri);
    destino.searchParams.set('response_type', 'code');
    destino.searchParams.set('scope', ESCOPOS);
    destino.searchParams.set('state', estado);
    // `prompt=select_account` evita entrar silenciosamente com a conta errada
    // em máquina compartilhada — situação comum numa recepção de oficina.
    destino.searchParams.set('prompt', 'select_account');
    return redirecionar(destino.href, [cookieDeEstado(estado)]);
  }

  async function concluir(requisicao) {
    const url = new URL(requisicao.url);
    const estadoDaUrl = url.searchParams.get('state');
    const estadoDoCookie = lerCookie(requisicao, NOME_COOKIE_ESTADO);
    const codigo = url.searchParams.get('code');

    // O state é a defesa contra CSRF de login: sem ele, um atacante induziria
    // a vítima a entrar na conta DELE, e o trabalho da vítima iria para lá.
    if (!estadoDaUrl || !estadoDoCookie || !iguaisEmTempoConstante(estadoDaUrl, estadoDoCookie)) {
      return falhar(400, 'INVALID_STATE', 'Requisição de login inválida. Tente entrar novamente.');
    }
    if (!codigo) {
      return falhar(400, 'MISSING_CODE', 'Requisição de login inválida. Tente entrar novamente.');
    }

    let resposta;
    try {
      resposta = await trocarCodigo({codigo, config});
    } catch {
      // A mensagem do provedor pode conter identificadores e detalhe de
      // configuração. Fica no log do servidor, não na resposta.
      return falhar(502, 'PROVIDER_UNAVAILABLE', 'Não foi possível concluir o login com o provedor.');
    }

    const r = lerReivindicacoes(resposta?.id_token);
    const agoraSegundos = Math.floor(new Date(agora()).getTime() / 1000);
    const emissorOk = r && String(r.iss).replace(/\/$/, '') === config.issuer.replace(/\/$/, '');
    const audiencia = Array.isArray(r?.aud) ? r.aud : [r?.aud];
    const audienciaOk = audiencia.includes(config.clientId);
    const naoExpirou = Number.isFinite(r?.exp) && r.exp > agoraSegundos;
    const emailOk = typeof r?.email === 'string' && r.email !== '' && r.email_verified === true;

    if (!emissorOk || !audienciaOk || !naoExpirou || !emailOk) {
      return falhar(401, 'INVALID_IDENTITY', 'Login não aceito.');
    }

    const instante = agora();
    let token;
    try {
      const usuarioId = await repo.registrarUsuarioDoProvedor({
        email: String(r.email).toLowerCase(),
        nome: typeof r.name === 'string' ? r.name : null,
        instante,
      });
      ({token} = await repo.criarSessao({
        usuarioId, instante, duracaoSegundos: VALIDADE_SESSAO_SEGUNDOS,
      }));
    } catch (erro) {
      // Até 30/11/2026 este catch não deixava rastro: o defeito do ator
      // herdado (AP-08) apareceu só como 503 na tela, e o log do servidor não
      // dizia nada. Vai para o log o CÓDIGO do erro (SQLSTATE no PostgreSQL),
      // nunca a mensagem — ela traria o e-mail no texto da violação de
      // unicidade.
      console.error('login: falha ao gravar usuário/sessão', {
        codigo: erro?.code ?? erro?.name ?? 'desconhecido',
      });
      // Falha de persistência aqui NÃO pode virar exceção solta: a identidade
      // já foi aceita pelo provedor, e o usuário veria um 500 sem explicação.
      // Também não pode emitir cookie: sessão que não foi gravada não existe,
      // e um cookie órfão daria a impressão de estar logado.
      // Mensagem genérica de propósito — o nome da tabela que faltou é
      // diagnóstico de servidor, não informação para quem está na porta.
      return falhar(503, 'SESSION_UNAVAILABLE',
        'Não foi possível concluir o login agora. Tente novamente em instantes.');
    }

    return redirecionar('/', [
      cabecalhoDeCookie(token, VALIDADE_SESSAO_SEGUNDOS),
      // O state é de uso único: descartado assim que serve.
      cookieDeEstadoRemovido(),
    ]);
  }

  async function sair(requisicao) {
    const token = lerCookie(requisicao, NOME_COOKIE_SESSAO);
    if (token) await repo.revogarSessao({token, instante: agora()});
    return redirecionar('/', [cabecalhoDeCookieRemovido()]);
  }

  return async function rotasDeAutenticacao(requisicao) {
    const caminho = new URL(requisicao.url).pathname;
    if (caminho === '/v1/auth/login/google' && requisicao.method === 'GET') return iniciar();
    if (caminho === '/v1/auth/callback/google' && requisicao.method === 'GET') return concluir(requisicao);
    if (caminho === '/v1/auth/logout' && requisicao.method === 'POST') return sair(requisicao);
    return null;
  };
}

/** Troca real do código por token. Não exercitada em teste: `not_run`. */
export async function trocarCodigoNoProvedor({codigo, config}, fetcher = fetch) {
  const corpo = new URLSearchParams({
    code: codigo,
    client_id: config.clientId,
    client_secret: config.clientSecret,
    redirect_uri: config.redirectUri,
    grant_type: 'authorization_code',
  });
  const r = await fetcher('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: {'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json'},
    body: corpo.toString(),
    signal: AbortSignal.timeout(15000),
  });
  if (!r.ok) throw new Error(`troca de código recusada: ${r.status}`);
  return r.json();
}
