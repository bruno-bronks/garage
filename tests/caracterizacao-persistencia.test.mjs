// Caracterização da baseline — passo 6 da seção 4 de 36_ANALISE_G0_E_PLANO_FATIA_F01.md.
// Evidência de 37_MAPA_DO_CODIGO_E_CARACTERIZACAO.md, seção 6 (C-09 a C-15).
//
// NATUREZA: testes de caracterização. Documentam o comportamento REAL da baseline.
// Cobrem o formato do localStorage `bronks-garage-v1`, as chaves do IndexedDB
// `bronks-garage-assets` e o que a exportação JSON inclui e omite (AUD-02, D-13).
// Uma falha aqui significa "a baseline mudou", NÃO "um defeito foi corrigido".
//
// Parte das asserções é ESTÁTICA (lê o fonte) porque o alvo depende de DOM, canvas
// ou IndexedDB, indisponíveis em `node --test`. Elas estão marcadas caso a caso e
// provam a forma do código, não o comportamento em execução. Ver 37, seção 6,
// "Não caracterizado".
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {saveReception} from '../public/reception-state.js';
import {demoData} from '../public/demo-data.js';

const root = new URL('../', import.meta.url);
const src = f => readFileSync(fileURLToPath(new URL(f, root)), 'utf8');

/**
 * Acha a linha do fonte que contem um trecho, e falha alto se nao achar.
 * Ancorar teste estatico em NUMERO de linha torna a suite fragil a
 * qualquer insercao no topo do arquivo: o teste quebra sem que o
 * comportamento caracterizado tenha mudado, que e ruido, nao achado.
 */
const linhaQueContem = (arquivo, trecho) => {
  const achada = src(arquivo).split(/\r?\n/).find(l => l.includes(trecho));
  assert.ok(achada, `nao achei em ${arquivo} a linha com: ${trecho}`);
  return achada;
};

let n = 0;
const uuid = () => 'FIX-' + String(++n).padStart(4, '0');
const intake = (over = {}) => ({
  name: 'Cliente Sintético', phone: '11987654321', email: '',
  plate: 'ABC1D23', brand: 'VW', model: 'Polo', color: 'Prata',
  year: 2020, km: 50000, enteredLocal: '2026-11-09T10:00',
  complaint: 'Ruído na suspensão dianteira', receivedBy: 'Recepção',
  keys: 1, fuel: '1/2', ...over,
});

test('C-09 formato do localStorage bronks-garage-v1: version=1 e sete chaves no topo do seed', () => {
  assert.deepEqual(Object.keys(demoData).sort(),
    ['damages', 'history', 'quote', 'services', 'settings', 'vehicles', 'version']);
  assert.equal(demoData.version, 1);
  assert.equal(demoData.quote, null); // orçamento é campo único no topo, não coleção por OS
  // clients, workOrders e nextWorkOrderNumber NÃO existem no seed: são criados por
  // normalizeReception na primeira carga. O schema gravado é, portanto, variável.
  for (const k of ['clients', 'workOrders', 'nextWorkOrderNumber']) {
    assert.ok(!(k in demoData), k + ' inesperadamente presente no seed');
  }
});

test('C-10 [estático] a guarda de carga exige só version=1 e 4 arrays: sem validação de conteúdo', () => {
  // Localizado por CONTEUDO, nao por numero de linha: a versao anterior usava
  // o indice 25 e quebrou quando um import entrou no topo de app.js em
  // 10/11/2026. As asserticoes abaixo sao as mesmas; so a ancora mudou.
  const guard = linhaQueContem('public/app.js', "localStorage.getItem('bronks-garage-v1')");
  assert.match(guard, /db\?\.version!==1/);
  for (const f of ['damages', 'services', 'vehicles', 'history']) {
    assert.match(guard, new RegExp('Array\\.isArray\\(db\\.' + f + '\\)'));
  }
  // workOrders e clients não entram na guarda: um JSON sem eles carrega sem erro.
  assert.ok(!/Array\.isArray\(db\.workOrders\)/.test(guard));
  assert.ok(!/Array\.isArray\(db\.clients\)/.test(guard));
});

test('C-11 o db do localStorage NÃO referencia nenhum asset: o vínculo mora no registro do IndexedDB', () => {
  const seed = {...structuredClone(demoData), clients: [], workOrders: [], vehicles: [], nextWorkOrderNumber: 0};
  const r = saveReception(seed, intake(), {now: '2026-11-09T13:00:00.000Z', uuid});
  assert.ok(!/photoIds|assetIds|attachments|"photos"/.test(JSON.stringify(r.db)),
    'o db passou a referenciar assets');
  for (const obj of [r.order, r.vehicle]) {
    assert.ok(!Object.keys(obj).some(k => /photo|asset|anexo|blob/i.test(k)), Object.keys(obj).join(','));
  }
  // [estático] O sentido do vínculo é o inverso: o asset guarda vehicleId/workOrderId.
  assert.match(src('public/reception-photos.js'),
    /photo\.vehicleId=result\.vehicle\.id;photo\.workOrderId=result\.order\.id/);
});

test('C-12 [estático] IndexedDB: base bronks-garage-assets v1, store "assets", keyPath "id"', () => {
  const s = src('public/photo-store.js');
  assert.match(s, /const DB='bronks-garage-assets'/);
  assert.match(s, /indexedDB\.open\(DB,1\)/);
  assert.match(s, /createObjectStore\('assets',\{keyPath:'id'\}\)/);
  // Nenhum índice secundário: não há consulta por vehicleId no store; varre-se getAll().
  assert.ok(!/createIndex/.test(s), 'passou a existir índice secundário');
});

test('C-13 [estático] a exportação JSON serializa SÓ o db do localStorage (AUD-02, D-13)', () => {
  const app = src('public/app.js');
  assert.match(app, /\$\('#export-data'\)\.onclick=\(\)=>\{const blob=new Blob\(\[JSON\.stringify\(db,null,2\)\]/);
  // o handler de exportação não toca em asset(): nenhuma foto, modelo ou documento sai
  const handler = app.slice(app.indexOf("$('#export-data')"), app.indexOf("$('#restore')"));
  assert.ok(!/asset\(/.test(handler), 'a exportação passou a incluir assets');
  assert.match(handler, /download='bronks-garage-dados-demo\.json'/);
});

test('C-14 [estático] quatro kinds no IndexedDB, cada um ancorado no seu ponto de put', () => {
  // Cada entrada: o registro é montado com este kind e vai ao store por asset('put', …).
  const sites = [
    ['photo', 'public/capture.js', /kind:'photo',vehicleId:vehicle\.id/, /await asset\('put',photo\)/],
    ['photo', 'public/reception-photos.js', /kind:'photo',name:file\.name/, /await asset\('put',photo\)/],
    ['model', 'public/capture.js', /asset\('put',\{id:modelKey\(vehicle\.id\),kind:'model'/, /asset\('put',\{id:modelKey/],
    ['engine-model', 'public/mechanical-page.js', /kind:'engine-model',vehicleId:selectedVehicle/, /asset\('put',record\)/],
    ['engineering-document', 'public/powertrain-page.js', /kind:'engineering-document',blob:file/, /asset\('put',\{\.\.\.document/],
  ];
  for (const [kind, file, build, put] of sites) {
    const s = src(file);
    assert.match(s, build, `${kind}: registro não encontrado em ${file}`);
    assert.match(s, put, `${kind}: put não encontrado em ${file}`);
  }
  // 'observation' aparece em mechanical-page.js como kind de EVIDÊNCIA, não de asset:
  // vai para o db do localStorage, não para o IndexedDB. Não se perde na exportação.
  assert.match(src('public/mechanical-page.js'), /evidence\.push\(\{id,kind:'observation'/);
});

test('C-15 [estático] o evento storage substitui o db inteiro entre abas, sem reconciliação', () => {
  // Localizado por CONTEUDO, nao por numero de linha - ver a nota em C-10.
  const listener = linhaQueContem('public/app.js', "addEventListener('storage'");
  assert.match(listener, /addEventListener\('storage'/);
  assert.match(listener, /db=normalizeReception\(/); // substituição total
  // aceita o payload checando apenas 3 arrays; não compara revisão, versão nem instante
  assert.ok(!/revision|updatedAt|version/.test(listener), 'passou a reconciliar');
});
