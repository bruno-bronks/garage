// OB-34 — o processo de produção: sobe, atende e encerra limpo.
//
// Estes testes sobem `servidor.mjs` como PROCESSO DE VERDADE, falam com ele
// por HTTP e o matam com sinal. Nada é simulado: é a mesma linha de comando
// que a VPS vai usar.
//
// POR QUE ENCERRAMENTO MERECE TESTE: é a parte que ninguém exercita e que
// aparece depois como conexão pendurada no PostgreSQL a cada
// `systemctl restart`, até estourar o limite de conexões. Um processo que não
// devolve o que pegou falha devagar, e falha longe de quem o escreveu.
//
// Sem PostgreSQL acessível, PULAM — não são aprovados.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {pgDisponivel, URL_PG} from './apoio/pg-teste.mjs';

const temPg = await pgDisponivel();
const pulo = temPg ? false : `PostgreSQL indisponível (${URL_PG}). OB-34 segue not_run — NÃO aprovado.`;

// O WINDOWS NAO TEM SINAIS POSIX. `child.kill('SIGTERM')` ali vira
// TerminateProcess: o processo morre, mas o handler NUNCA roda. Testar
// encerramento gracioso no Windows mediria o `kill` do sistema, nao o codigo
// — e passaria pelo motivo errado, que e pior que falhar.
//
// A VPS e Linux e o runner do CI e ubuntu-latest, entao o teste roda onde o
// comportamento importa. Aqui ele PULA, declarado.
const semSinais = process.platform === 'win32';
const puloSinal = pulo || (semSinais
  ? 'Windows nao tem sinais POSIX: kill(SIGTERM) vira TerminateProcess e o '
    + 'handler nao roda. Encerramento gracioso segue not_run NESTA maquina; '
    + 'o job do CI (ubuntu-latest) o verifica.'
  : false);

const RAIZ = fileURLToPath(new URL('../', import.meta.url));
const ENTRADA = fileURLToPath(new URL('../servidor.mjs', import.meta.url));

/** Sobe o servidor e espera a linha de pronto no stdout. */
function subir(ambiente = {}, porta) {
  return new Promise((resolve, reject) => {
    const filho = spawn(process.execPath, [ENTRADA], {
      cwd: RAIZ,
      env: {
        ...process.env,
        GARAGE_PG_URL: URL_PG,
        PORTA: String(porta),
        CORE_F01_ENABLED: '1',
        ...ambiente,
      },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let saida = '';
    let erro = '';
    const prazo = setTimeout(() => reject(new Error(`nao subiu a tempo: ${saida}${erro}`)), 20_000);
    filho.stdout.on('data', p => {
      saida += p;
      // Espera a ULTIMA linha do banner, nao a primeira: resolver em
      // "ouvindo em" devolve antes de o resto do log sair, e o teste passa a
      // medir uma corrida do proprio teste.
      if (saida.includes('atras de proxy:')) {
        clearTimeout(prazo);
        resolve({filho, saida: () => saida, erro: () => erro});
      }
    });
    filho.stderr.on('data', p => { erro += p; });
    filho.on('exit', codigo => {
      clearTimeout(prazo);
      reject(new Error(`saiu antes de subir (codigo ${codigo}): ${erro || saida}`));
    });
  });
}

/** Espera o processo morrer; devolve o código ou `null` no estouro do prazo. */
function esperarFim(filho, ms = 15_000) {
  return new Promise(resolve => {
    const prazo = setTimeout(() => resolve(null), ms);
    filho.on('exit', codigo => {
      clearTimeout(prazo);
      resolve(codigo ?? 0);
    });
  });
}

const porta = () => 8800 + Math.floor(Math.random() * 150);

test('SE-01 (OB-34) o processo sobe, atende e diz o que está ligado',
  {skip: pulo}, async () => {
    const p = porta();
    const s = await subir({}, p);
    try {
      // O log de subida é operacional: quem olha o `journalctl` precisa ver,
      // numa linha, se o núcleo está ligado. Flag silenciosa é flag que vira
      // incidente de madrugada.
      assert.match(s.saida(), /nucleo F-01: LIGADO/);
      assert.match(s.saida(), /atras de proxy: nao/);

      const r = await fetch(`http://127.0.0.1:${p}/v1/me/tenants`);
      assert.equal(r.status, 401, 'sem sessão deveria ser 401');

      const nada = await fetch(`http://127.0.0.1:${p}/nao-existe`);
      assert.equal(nada.status, 404, 'estático é do nginx; aqui é 404');
    } finally {
      s.filho.kill('SIGKILL');
      await esperarFim(s.filho, 5000);
    }
  });

test('SE-02 (OB-34) SIGTERM encerra o processo, devolvendo as conexões',
  {skip: puloSinal}, async () => {
    const p = porta();
    const s = await subir({}, p);

    // Uma requisição real antes, para o pool ter de fato pego conexão.
    await fetch(`http://127.0.0.1:${p}/v1/me/tenants`).catch(() => {});

    s.filho.kill('SIGTERM');
    const codigo = await esperarFim(s.filho, 15_000);

    assert.notEqual(codigo, null, 'o processo NAO encerrou em 15s apos SIGTERM');
    assert.equal(codigo, 0, `encerrou com codigo ${codigo}`);
    assert.match(s.saida(), /SIGTERM recebido/, 'nao registrou o sinal no log');
  });

test('SE-03 (OB-34) sem GARAGE_PG_URL o processo RECUSA subir',
  {skip: pulo}, async () => {
    // Subir sem banco e responder erro a cada requisição seria
    // disponibilidade falsa: o supervisor veria processo vivo e ninguém
    // saberia que nada funciona. Falhar alto é o comportamento certo.
    const filho = spawn(process.execPath, [ENTRADA], {
      cwd: RAIZ,
      env: {...process.env, GARAGE_PG_URL: '', PORTA: String(porta())},
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let erro = '';
    filho.stderr.on('data', p => { erro += p; });

    const codigo = await esperarFim(filho, 15_000);
    assert.equal(codigo, 1, `esperava saida 1, veio ${codigo}`);
    assert.match(erro, /GARAGE_PG_URL/, 'nao disse QUAL variavel faltou');
  });

test('SE-04 o núcleo desligado responde 404 com código próprio, não erro',
  {skip: pulo}, async () => {
    // Flag desligada é estado esperado, não defeito: enquanto a fatia não for
    // liberada, `/v1/*` não existe para o mundo.
    const p = porta();
    const s = await subir({CORE_F01_ENABLED: '0'}, p);
    try {
      assert.match(s.saida(), /nucleo F-01: desligado/);
      const r = await fetch(`http://127.0.0.1:${p}/v1/me/tenants`);
      assert.equal(r.status, 404);
      assert.equal((await r.json()).code, 'CORE_DISABLED');
    } finally {
      s.filho.kill('SIGKILL');
      await esperarFim(s.filho, 5000);
    }
  });
