// Fatia F-01 — numeração da OS. Testes escritos ANTES da implementação (P2).
//
// Especifica D2.1 a D2.6 de 38_DECISOES_Q1_A_Q4_E_CONSEQUENCIAS.md e o padrão
// do contrato 07 (`^(OFI|PIN)[0-9]{4}[0-9]{5}$`).
//
// Diferente de tests/caracterizacao-*.test.mjs, que retratam a baseline, estes
// testes descrevem o comportamento DESEJADO. Falha aqui é defeito, não mudança.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {
  TIPOS,
  FUSO_OFICINA,
  anoDaSequencia,
  formatarNumero,
  validarNumero,
  proximaSequencia,
  LIMITE_SEQUENCIA,
} from '../lib/core/numero.mjs';

test('N-01 formato: prefixo de tipo, ano com 4 dígitos e sequência com 5', () => {
  assert.equal(formatarNumero({tipo: 'OFI', ano: 2026, sequencia: 1}), 'OFI202600001');
  assert.equal(formatarNumero({tipo: 'PIN', ano: 2026, sequencia: 1}), 'PIN202600001');
  assert.equal(formatarNumero({tipo: 'OFI', ano: 2026, sequencia: 99999}), 'OFI202699999');
});

test('N-02 só existem dois tipos; qualquer outro é recusado', () => {
  assert.deepEqual([...TIPOS].sort(), ['OFI', 'PIN']);
  for (const tipo of ['os', 'ofi', 'MEC', '', null, undefined, 'OFIX']) {
    assert.throws(() => formatarNumero({tipo, ano: 2026, sequencia: 1}), /tipo/i,
      `aceitou tipo inválido: ${JSON.stringify(tipo)}`);
  }
});

test('N-03 D2.5 — o teto de 99.999 recusa, não reinicia nem estende o número', () => {
  assert.equal(LIMITE_SEQUENCIA, 99999);
  assert.throws(() => formatarNumero({tipo: 'OFI', ano: 2026, sequencia: 100000}), /esgotad|limite/i);
  assert.throws(() => proximaSequencia({atual: 99999}), /esgotad|limite/i);
  // o último válido ainda passa
  assert.equal(proximaSequencia({atual: 99998}), 99999);
});

test('N-04 sequência precisa ser inteiro positivo', () => {
  for (const seq of [0, -1, 1.5, '1', NaN, null, undefined]) {
    assert.throws(() => formatarNumero({tipo: 'OFI', ano: 2026, sequencia: seq}), /sequ/i,
      `aceitou sequência inválida: ${JSON.stringify(seq)}`);
  }
});

test('N-05 D2.3 — o ano vem do instante do SERVIDOR, no fuso da oficina', () => {
  assert.equal(FUSO_OFICINA, 'America/Sao_Paulo');
  // 01:00Z de 1º de janeiro ainda é 31 de dezembro do ano anterior em São Paulo.
  // Usar UTC aqui faria a OS pular de ano e consumir número de sequência nova.
  assert.equal(anoDaSequencia('2027-01-01T01:00:00.000Z'), 2026);
  assert.equal(anoDaSequencia('2027-01-01T03:00:00.000Z'), 2027);
  assert.equal(anoDaSequencia('2026-06-15T12:00:00.000Z'), 2026);
});

test('N-06 D2.3 — a data declarada pelo operador NÃO é aceita como origem do ano', () => {
  // A função só recebe o instante do servidor. Passar algo inválido falha alto,
  // em vez de silenciosamente usar o relógio do cliente.
  for (const ruim of ['', 'ontem', null, undefined, '2026-13-45T00:00:00Z']) {
    assert.throws(() => anoDaSequencia(ruim), /instante/i,
      `aceitou instante inválido: ${JSON.stringify(ruim)}`);
  }
});

test('N-07 validarNumero aceita o formato novo e recusa qualquer variação', () => {
  assert.equal(validarNumero('OFI202600001'), true);
  assert.equal(validarNumero('PIN202699999'), true);
  for (const ruim of [
    'OFI20260001',      // 4 dígitos de sequência
    'OFI2026000001',    // 6 dígitos
    'OFI-2026-00001',   // com separador
    'ofi202600001',     // minúscula
    'MEC202600001',     // tipo inexistente
    'OFI202600001 ',    // espaço
    '',
    null,
    undefined,
  ]) {
    assert.equal(validarNumero(ruim), false, `aceitou: ${JSON.stringify(ruim)}`);
  }
});

test('N-08 D2.6 — o espaço de numeração legado é disjunto: nunca colide', () => {
  // A baseline emite OS-2026-00001 (C-01 de 37). O prefixo OS- não é OFI nem
  // PIN, então importar legado não precisa renumerar nem checar colisão.
  assert.equal(validarNumero('OS-2026-00001'), false);
  for (const tipo of TIPOS) {
    assert.notEqual(formatarNumero({tipo, ano: 2026, sequencia: 1}), 'OS-2026-00001');
  }
});

test('N-09 D2.1 — OFI e PIN têm sequências independentes no mesmo ano', () => {
  // Mesmo número de sequência, dois números distintos. Nenhum dos dois é
  // "o primeiro atendimento do ano": cada tipo conta por si.
  const a = formatarNumero({tipo: 'OFI', ano: 2026, sequencia: 1});
  const b = formatarNumero({tipo: 'PIN', ano: 2026, sequencia: 1});
  assert.notEqual(a, b);
  assert.equal(validarNumero(a) && validarNumero(b), true);
});

test('N-10 D2.4 — proximaSequencia só avança; não reaproveita número', () => {
  assert.equal(proximaSequencia({atual: 0}), 1);
  assert.equal(proximaSequencia({atual: 41}), 42);
  // lacuna é permitida: o contador não volta mesmo que registros sumam
  assert.equal(proximaSequencia({atual: 7}), 8);
  for (const ruim of [-1, 1.5, '3', null, undefined, NaN]) {
    assert.throws(() => proximaSequencia({atual: ruim}), /atual|sequ/i,
      `aceitou contador inválido: ${JSON.stringify(ruim)}`);
  }
});

test('N-11 ano precisa ter 4 dígitos plausíveis', () => {
  for (const ano of [999, 10000, 0, -2026, 2026.5, '2026', null, undefined]) {
    assert.throws(() => formatarNumero({tipo: 'OFI', ano, sequencia: 1}), /ano/i,
      `aceitou ano inválido: ${JSON.stringify(ano)}`);
  }
});
