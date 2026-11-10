#!/usr/bin/env node
// CLI do roteador de modelos.
//
//   node scripts/rotear.mjs "investigar a corrida na reserva de sequência"
//   node scripts/rotear.mjs --arquivos 40 --linhas 12000 "refatorar o pátio"
//   node scripts/rotear.mjs --teto media --piso simples "decidir o cache"
//   node scripts/rotear.mjs --json "formatar este JSON"
//
// Sem rede, sem credencial, sem chamada de API: a decisão é determinística.

import {rotearTarefa} from '../lib/router/roteador.mjs';
import {CACHE_EM} from '../lib/router/modelos.mjs';

const argv = process.argv.slice(2);
const opcoes = {descricao: '', arquivos: 0, linhas: 0};
let json = false;

for (let i = 0; i < argv.length; i++) {
  const a = argv[i];
  if (a === '--json') json = true;
  else if (a === '--arquivos') opcoes.arquivos = Number(argv[++i]);
  else if (a === '--linhas') opcoes.linhas = Number(argv[++i]);
  else if (a === '--piso') opcoes.nivelMinimo = argv[++i];
  else if (a === '--teto') opcoes.nivelMaximo = argv[++i];
  else if (a === '--entrada') opcoes.tokensEntrada = Number(argv[++i]);
  else if (a === '--saida') opcoes.tokensSaida = Number(argv[++i]);
  else if (a.startsWith('--')) {
    console.error(`opção desconhecida: ${a}`);
    process.exit(2);
  } else opcoes.descricao = `${opcoes.descricao} ${a}`.trim();
}

if (!opcoes.descricao && !opcoes.nivelMinimo) {
  console.error('uso: node scripts/rotear.mjs [--arquivos N] [--linhas N] [--piso N] [--teto N] "descrição da tarefa"');
  process.exit(2);
}

let r;
try {
  r = rotearTarefa(opcoes);
} catch (erro) {
  console.error(erro.message);
  process.exit(2);
}

if (json) {
  console.log(JSON.stringify(r, null, 2));
  process.exit(0);
}

const dinheiro = v => (v > 0 ? `US$ ${v.toFixed(4)}` : '—');

console.log('');
console.log(`  modelo   ${r.modelo}  (${r.modeloNome})`);
console.log(`  nível    ${r.nivel}`);
console.log(`  esforço  ${r.esforco}`);
console.log(`  custo    ${dinheiro(r.custoEstimadoUSD)}`);
console.log('');
console.log('  por quê:');
for (const j of r.justificativa) console.log(`    · ${j}`);
if (r.rebaixadoPorTeto) console.log('    · REBAIXADO POR TETO: escolha de custo, não de dificuldade.');
if (r.avisos.length) {
  console.log('');
  console.log('  avisos:');
  for (const a of r.avisos) console.log(`    ! ${a}`);
}
console.log('');
console.log(`  tabela de preços copiada em ${CACHE_EM}; estimativa, não fatura.`);
console.log('');
