// OB-33 — ponte entre `node:http` e o par `Request`/`Response`.
//
// `adr/ADR-015`: a aplicação sai do Worker e passa a rodar em Node na VPS. O
// núcleo NÃO muda: ele já fala `Request`/`Response`, que são globais no Node
// 20+. Este arquivo é só a tradução nas duas pontas, e é de propósito que ele
// não sabe nada de rota, banco ou autenticação.
//
// TRÊS ARMADILHAS QUE ESTE ARQUIVO EXISTE PARA NÃO CAIR:
//
// 1. MÚLTIPLOS `Set-Cookie`. O callback do OIDC emite dois — o cookie de
//    sessão e a remoção do cookie de estado. `Object.fromEntries(headers)` e
//    `headers.get('Set-Cookie')` colapsam os dois num só, e o resultado é um
//    login que parece funcionar deixando o estado para trás, reutilizável.
//    Só `getSetCookie()` preserva.
//
// 2. ESQUEMA E HOST ATRÁS DO PROXY. A conexão chega em HTTP; o mundo vê HTTPS.
//    Montar a URL como `http://127.0.0.1` faz o `redirect_uri` do OIDC e
//    qualquer `Location` apontarem para o loopback. Mas confiar em
//    `X-Forwarded-*` sem haver proxy deixa o cliente escolher o esquema — e é
//    assim que um cookie `Secure` vira cookie em claro. Por isso é opt-in.
//
// 3. CABEÇALHOS `oai-*`. D-10 nasceu de um cabeçalho de hospedagem tratado
//    como prova de identidade. Nenhuma borda nova deste sistema deve deixá-lo
//    entrar — aqui é a terceira camada, depois do nginx (OB-35) e de
//    `rotas.mjs` (OB-06). Redundância deliberada.

import http from 'node:http';

/** Nunca atravessam a borda. Ver a armadilha 3 acima. */
const CABECALHOS_PROIBIDOS = [
  'oai-authenticated-user-id',
  'oai-authenticated-user-email',
  'oai-authenticated-user-full-name',
  'oai-authenticated-user-full-name-encoding',
];

const SEM_CORPO = new Set([204, 205, 304]);

/** Monta a URL absoluta que o manipulador vai enxergar. */
function montarUrl(req, confiarEmProxy) {
  const encaminhado = confiarEmProxy ? req.headers['x-forwarded-proto'] : null;
  const esquema = String(encaminhado ?? '').split(',')[0].trim()
    || (req.socket?.encrypted ? 'https' : 'http');
  const host = (confiarEmProxy && req.headers['x-forwarded-host'])
    || req.headers.host
    || '127.0.0.1';
  return new URL(req.url || '/', `${esquema}://${host}`);
}

/** Lê o corpo inteiro. `null` quando o método não tem corpo. */
function lerCorpo(req) {
  if (req.method === 'GET' || req.method === 'HEAD') return Promise.resolve(null);
  return new Promise((resolve, reject) => {
    const pedacos = [];
    req.on('data', p => pedacos.push(p));
    req.on('end', () => resolve(pedacos.length ? Buffer.concat(pedacos) : null));
    req.on('error', reject);
  });
}

/** `IncomingMessage` -> `Request`. */
async function paraRequest(req, confiarEmProxy) {
  const cabecalhos = new Headers();
  for (const [nome, valor] of Object.entries(req.headers)) {
    if (valor === undefined) continue;
    if (nome.startsWith(':')) continue; // pseudo-cabeçalhos de HTTP/2
    for (const v of Array.isArray(valor) ? valor : [valor]) cabecalhos.append(nome, v);
  }
  for (const proibido of CABECALHOS_PROIBIDOS) cabecalhos.delete(proibido);

  return new Request(montarUrl(req, confiarEmProxy).href, {
    method: req.method,
    headers: cabecalhos,
    body: await lerCorpo(req),
  });
}

/** `Response` -> `ServerResponse`. */
async function escrever(resposta, res) {
  const saida = {};
  for (const [nome, valor] of resposta.headers) {
    if (nome.toLowerCase() === 'set-cookie') continue; // tratado abaixo
    saida[nome] = valor;
  }
  // Armadilha 1: só `getSetCookie()` devolve os dois cookies do login.
  //
  // A versão anterior caía para `[]` quando o runtime não tinha o método — o
  // que DESCARTAVA TODOS os Set-Cookie em silêncio. O login responderia 302
  // sem cookie nenhum, e o sintoma seria "entrei e continuo deslogado", sem
  // erro em lugar algum. Descoberto em 11/11/2026 ao conferir se o Node 18.19
  // da VPS servia (serve — mas o caminho de queda era inaceitável mesmo assim).
  //
  // Agora falha ALTO. Runtime sem `getSetCookie` não pode servir este sistema,
  // e dizer isso na subida é melhor que descobrir pelo suporte.
  if (typeof resposta.headers.getSetCookie !== 'function') {
    throw new Error(
      'Runtime sem Headers.getSetCookie(): os Set-Cookie do login seriam '
      + 'descartados em silencio. Exige Node 18.14+ (recomendado: 22 LTS).',
    );
  }
  const cookies = resposta.headers.getSetCookie();
  if (cookies.length) saida['Set-Cookie'] = cookies;

  res.writeHead(resposta.status, saida);

  if (SEM_CORPO.has(resposta.status) || !resposta.body) {
    res.end();
    return;
  }
  const corpo = Buffer.from(await resposta.arrayBuffer());
  res.end(corpo);
}

/**
 * Cria o servidor HTTP.
 *
 * @param {object} opcoes
 * @param {(requisicao: Request) => Promise<Response>} opcoes.manipulador
 * @param {boolean} [opcoes.confiarEmProxy] só ligue quando HOUVER um proxy
 *   que sobrescreva `X-Forwarded-*`. Ligado sem proxy, o cliente passa a
 *   escolher o esquema que o servidor acredita estar usando.
 * @param {(erro: Error) => void} [opcoes.registrar]
 */
export function criarServidorNode({
  manipulador,
  confiarEmProxy = false,
  registrar = erro => console.error('falha ao tratar requisição:', erro),
}) {
  if (typeof manipulador !== 'function') {
    throw new Error('servidor exige um manipulador(Request) => Response');
  }

  return http.createServer(async (req, res) => {
    try {
      const resposta = await manipulador(await paraRequest(req, confiarEmProxy));
      if (!(resposta instanceof Response)) {
        throw new Error('o manipulador não devolveu uma Response');
      }
      await escrever(resposta, res);
    } catch (erro) {
      // A pilha entrega caminho de arquivo e estrutura interna. Fica no log do
      // servidor; o cliente recebe código e nada mais — mesma regra de
      // `mapearErro` em rotas.mjs.
      registrar(erro);
      if (res.headersSent) {
        res.destroy();
        return;
      }
      res.writeHead(500, {
        'Content-Type': 'application/json',
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff',
      });
      res.end(JSON.stringify({code: 'INTERNAL', error: 'Erro interno.'}));
    }
  });
}
