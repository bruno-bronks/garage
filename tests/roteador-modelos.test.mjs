// Roteador de modelos — testes ANTES da implementação (P2 de AGENTS.md).
//
// O QUE ESTE ROTEADOR É: uma função determinística que lê a descrição de uma
// tarefa e devolve qual modelo Claude usar, com que esforço, e por quê. Sem
// chamada de API: classificar com um modelo para decidir qual modelo usar
// pagaria uma chamada para economizar em outra, o que num projeto de orçamento
// zero (`adr/ADR-013`) não fecha.
//
// O QUE ELE NÃO É: não é medida de qualidade. Ele não sabe se o modelo barato
// vai acertar a tarefa — ele aplica regras escritas por uma pessoa. A única
// forma honesta de saber se um nível mais barato aguenta uma rota é medir com
// uma eval, e isso segue `not_run`.
//
// As regras que estes testes protegem, em ordem de importância:
//   1. Na dúvida, sobe. Classificação incerta nunca cai para o barato.
//   2. Risco irreversível (dinheiro, segurança, isolamento entre contas,
//      migração de dados) ignora todos os outros sinais e vai para `complexa`.
//   3. O nível `maxima` jamais é alcançado sozinho.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {rotearTarefa, SINAIS} from '../lib/router/roteador.mjs';
import {MODELOS, custoEstimadoUSD, verificarValidade} from '../lib/router/modelos.mjs';

test('RT-01 tarefa mecânica e pequena vai para o nível simples', async () => {
  for (const descricao of [
    'formatar este JSON',
    'renomear a variável x para contador neste arquivo',
    'traduzir esta frase para inglês',
    'classificar estes comentários como positivo ou negativo',
  ]) {
    const r = rotearTarefa({descricao});
    assert.equal(r.nivel, 'simples', `"${descricao}" caiu em ${r.nivel}`);
    assert.equal(r.modelo, 'claude-haiku-5-5');
    assert.ok(r.justificativa.length > 0, 'decisão sem justificativa');
  }
});

test('RT-02 trabalho de código comum vai para o nível médio', async () => {
  for (const descricao of [
    'implementar a rota de listagem de clientes',
    'escrever testes para o módulo de numeração',
    'refatorar esta função para reduzir repetição',
  ]) {
    const r = rotearTarefa({descricao});
    assert.equal(r.nivel, 'media', `"${descricao}" caiu em ${r.nivel}`);
    assert.equal(r.modelo, 'claude-sonnet-5-5');
  }
});

test('RT-03 arquitetura, concorrência e depuração difícil vão para o complexo', async () => {
  for (const descricao of [
    'decidir a arquitetura de multi-tenant sem RLS',
    'investigar a condição de corrida na reserva de sequência',
    'projetar o plano de migração de dados do localStorage para o D1',
  ]) {
    const r = rotearTarefa({descricao});
    assert.equal(r.nivel, 'complexa', `"${descricao}" caiu em ${r.nivel}`);
    assert.equal(r.modelo, 'claude-opus-5-5');
  }
});

test('RT-04 risco irreversível sobrepõe qualquer sinal de simplicidade', async () => {
  // Esta é a regra mais importante do arquivo. "Trocar uma string" é trivial
  // em qualquer medida de tamanho — mas se a string é a que decide autorização
  // entre contas, errar custa isolamento de dados de clientes reais.
  const trivial = rotearTarefa({descricao: 'trocar uma string no arquivo'});
  assert.equal(trivial.nivel, 'simples');

  const mesmoTamanhoComRisco = rotearTarefa({
    descricao: 'trocar uma string na checagem de autorização entre contas',
  });
  assert.equal(mesmoTamanhoComRisco.nivel, 'complexa');
  assert.ok(
    mesmoTamanhoComRisco.justificativa.some(j => /risco|irrevers|segurança/i.test(j)),
    'subiu de nível sem dizer que foi por risco',
  );
});

test('RT-05 cada eixo de risco sozinho basta para escalar', async () => {
  for (const [rotulo, descricao] of [
    ['dinheiro', 'ajustar o cálculo do valor a pagar na entrega'],
    ['segurança', 'mexer na validação do token de sessão'],
    ['isolamento', 'alterar o filtro por tenant da listagem'],
    ['migração', 'escrever a migration que apaga a coluna antiga'],
    ['privacidade', 'incluir o telefone do cliente no log'],
  ]) {
    const r = rotearTarefa({descricao});
    assert.equal(r.nivel, 'complexa', `eixo ${rotulo} não escalou: ${r.nivel}`);
  }
});

test('RT-06 na dúvida sobe: descrição vazia ou vaga não cai no barato', async () => {
  for (const descricao of ['', '   ', 'faz aí', 'resolve isso', 'arruma']) {
    const r = rotearTarefa({descricao});
    assert.notEqual(r.nivel, 'simples', `"${descricao}" caiu no barato sem evidência`);
    assert.ok(
      r.justificativa.some(j => /dúvida|vag|insuficiente/i.test(j)),
      `"${descricao}" subiu sem explicar que foi por falta de sinal`,
    );
  }
});

test('RT-07 o nível máximo nunca é alcançado sozinho', async () => {
  // Fable 5.1 custa 2,5x o Opus. Um roteador que escala sozinho até lá
  // inverte o próprio propósito. Só chega com pedido explícito.
  const descricoes = [
    'decidir a arquitetura de multi-tenant sem RLS com dinheiro e segurança envolvidos',
    'migração irreversível de dados de produção com risco financeiro e de privacidade',
  ];
  for (const descricao of descricoes) {
    const r = rotearTarefa({descricao, arquivos: 400, linhas: 90000});
    assert.notEqual(r.nivel, 'maxima', 'escalou sozinho até o nível máximo');
    assert.equal(r.modelo, 'claude-opus-5-5');
  }

  const pedido = rotearTarefa({descricao: descricoes[0], nivelMinimo: 'maxima'});
  assert.equal(pedido.nivel, 'maxima');
  assert.equal(pedido.modelo, 'claude-fable-5-1');
  assert.ok(pedido.justificativa.some(j => /explícit/i.test(j)));
});

test('RT-08 tamanho escala o nível, mas não o rebaixa', async () => {
  const pequena = rotearTarefa({descricao: 'formatar este JSON', arquivos: 1, linhas: 20});
  assert.equal(pequena.nivel, 'simples');

  const mesma = rotearTarefa({descricao: 'formatar este JSON', arquivos: 60, linhas: 15000});
  assert.notEqual(mesma.nivel, 'simples', 'ignorou a escala do trabalho');
  assert.ok(mesma.justificativa.some(j => /arquivo|linha|escala/i.test(j)));

  // E o contrário não vale: trabalho de arquitetura em um arquivo só continua
  // sendo arquitetura. Tamanho sobe, nunca desce.
  const arquitetura = rotearTarefa({
    descricao: 'decidir a arquitetura de multi-tenant sem RLS', arquivos: 1, linhas: 5,
  });
  assert.equal(arquitetura.nivel, 'complexa');
});

test('RT-09 piso e teto explícitos são respeitados e registrados', async () => {
  const comPiso = rotearTarefa({descricao: 'formatar este JSON', nivelMinimo: 'complexa'});
  assert.equal(comPiso.nivel, 'complexa');

  const comTeto = rotearTarefa({
    descricao: 'decidir a arquitetura de multi-tenant sem RLS', nivelMaximo: 'media',
  });
  assert.equal(comTeto.nivel, 'media');
  // Rebaixar por teto é decisão de quem pediu, mas precisa ficar visível: foi
  // escolha humana de gastar menos, não avaliação de que a tarefa é simples.
  assert.ok(
    comTeto.justificativa.some(j => /teto/i.test(j)),
    'rebaixou por teto sem registrar',
  );
  assert.equal(comTeto.rebaixadoPorTeto, true);
});

test('RT-10 o esforço acompanha o nível e nunca é inventado', async () => {
  const esperado = {simples: 'low', media: 'medium', complexa: 'high', maxima: 'high'};
  for (const [nivel, esforco] of Object.entries(esperado)) {
    const r = rotearTarefa({descricao: 'qualquer coisa', nivelMinimo: nivel, nivelMaximo: nivel});
    assert.equal(r.esforco, esforco, `nível ${nivel} pediu esforço ${r.esforco}`);
    assert.ok(['low', 'medium', 'high', 'xhigh', 'max'].includes(r.esforco));
  }
});

test('RT-11 a decisão é determinística e reproduzível', async () => {
  const entrada = {descricao: 'implementar a rota de listagem de clientes', arquivos: 3};
  const a = rotearTarefa(entrada);
  const b = rotearTarefa(entrada);
  assert.deepEqual(a, b, 'duas chamadas iguais deram respostas diferentes');
});

test('RT-12 a estimativa de custo é comparável entre níveis e sobe com o nível', async () => {
  const tokens = {tokensEntrada: 50_000, tokensSaida: 4_000};
  const barato = custoEstimadoUSD({modelo: 'claude-haiku-5-5', ...tokens});
  const medio = custoEstimadoUSD({modelo: 'claude-sonnet-5-5', ...tokens});
  const caro = custoEstimadoUSD({modelo: 'claude-opus-5-5', ...tokens});
  assert.ok(barato < medio && medio < caro, 'ordem de custo incoerente com a tabela');

  const r = rotearTarefa({descricao: 'formatar este JSON', ...tokens});
  assert.ok(r.custoEstimadoUSD > 0);
  assert.equal(r.custoEstimadoUSD, barato);
  // A estimativa precisa se declarar estimativa, e dizer o que ignora.
  assert.match(r.custoNota, /estimativa|cache/i);
});

test('RT-13 modelo desconhecido falha alto, não em silêncio', async () => {
  assert.throws(() => custoEstimadoUSD({modelo: 'claude-inexistente', tokensEntrada: 1}));
  assert.throws(() => rotearTarefa({descricao: 'x', nivelMinimo: 'altissimo'}));
});

test('RT-14 a tabela de preços avisa quando envelhece', async () => {
  const recente = verificarValidade('2026-11-10T00:00:00.000Z');
  assert.equal(recente.vencida, false);
  assert.equal(recente.aviso, null);

  const velha = verificarValidade('2027-06-01T00:00:00.000Z');
  assert.equal(velha.vencida, true);
  assert.match(velha.aviso, /reconfira/i);

  // O roteador propaga o aviso: custo estimado com tabela velha é chute.
  const r = rotearTarefa({descricao: 'formatar este JSON', hoje: '2027-06-01T00:00:00.000Z'});
  assert.ok(r.avisos.some(a => /reconfira/i.test(a)));
});

test('RT-15 todo modelo do catálogo tem preço, esforço padrão e contexto', async () => {
  // Guarda contra um modelo acrescentado pela metade — o roteador decidiria
  // com campo vazio e ninguém perceberia até a fatura.
  for (const [id, m] of Object.entries(MODELOS)) {
    assert.equal(m.id, id);
    assert.ok(m.entradaUSD > 0 && m.saidaUSD > 0, `${id} sem preço`);
    assert.ok(['low', 'medium', 'high', 'xhigh', 'max'].includes(m.esforcoPadrao), `${id} sem esforço padrão`);
    assert.ok(m.contexto >= 200_000, `${id} sem contexto`);
    assert.ok(typeof m.fallbackDeRecusa === 'boolean');
  }
});

test('RT-16 os sinais são declarados, não escondidos no código', async () => {
  // Um roteador cujas regras não dá para ler é um roteador em que não dá para
  // discordar. SINAIS é a tabela que uma pessoa revisa sem abrir a função.
  assert.ok(Array.isArray(SINAIS.risco) && SINAIS.risco.length >= 5);
  assert.ok(Array.isArray(SINAIS.complexa) && SINAIS.complexa.length >= 3);
  assert.ok(Array.isArray(SINAIS.simples) && SINAIS.simples.length >= 3);
  for (const grupo of Object.values(SINAIS)) {
    for (const s of grupo) {
      assert.ok(s.padrao instanceof RegExp, 'sinal sem padrão');
      assert.ok(typeof s.motivo === 'string' && s.motivo.length > 0, 'sinal sem motivo legível');
    }
  }
});
