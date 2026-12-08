// ADR-019 — o pátio em modo servidor, separado do DOM para ser testável
// (tests/patio-servidor.test.mjs).
//
// Três regras, cada uma com o erro que evita:
//
// 1. "No pátio" é a VISITA sem encerramento (FR-020: a saída física é da
//    visita). Decidir pelo status da OS mais recente tirava da tela o carro
//    com uma OS entregue e outra ainda aberta.
// 2. Situação só com o que o servidor sabe. Sem orçamento (SPEC-006) e sem
//    execução (SPEC-007) no servidor, "Aguardando aprovação" e "Em serviço"
//    seriam invenção.
// 3. No painel separado, que pode ficar num monitor à vista do balcão, só o
//    primeiro nome (Q1 = A do doc 43). O telefone nunca entra no pátio.
import {rotuloDeOrigem} from './core-adapter.mjs';

/** Situações do pátio que o servidor ainda não tem como sustentar. */
export const SITUACOES_SEM_DADOS = ['Aguardando aprovação', 'Em serviço'];

/** Nome que o cartão mostra. `painel`: só o primeiro nome. */
export function nomeNoCartao(nome, modo) {
  const limpo = String(nome ?? '').trim().replace(/\s+/g, ' ');
  if (modo === 'painel') return limpo.split(' ')[0] ?? '';
  return limpo;
}

const instante = o => String(o?.serverReceivedAt ?? '');

/**
 * Veículos no pátio, no formato que `fleet-page.js` lê, a partir da vista do
 * adaptador (`vistaDaRecepcao`). Um cartão por visita aberta.
 */
export function veiculosNoPatio(vista, {modo = 'interno'} = {}) {
  const porVisita = new Map();
  for (const o of vista?.workOrders ?? []) {
    if (o?.origem !== 'core' || !o.visitId) continue;
    if (!porVisita.has(o.visitId)) porVisita.set(o.visitId, []);
    porVisita.get(o.visitId).push(o);
  }

  const saida = [];
  for (const ordens of porVisita.values()) {
    if (ordens.some(o => o.visitClosedAt)) continue;
    ordens.sort((a, b) => instante(a).localeCompare(instante(b)));
    const abertas = ordens.filter(o => o.status === 'open');
    const primeira = ordens[0];
    const veiculo = (vista?.vehicles ?? []).find(v => v?.id === primeira.vehicleId) ?? {};

    let status;
    if (!abertas.length) status = 'Visita a encerrar';
    else if (abertas.every(o => o.repairConfirmedAt)) status = 'Pronto para entrega';
    else status = 'Em inspeção';

    const referencia = abertas[0] ?? primeira;
    const km = ordens.map(o => o.km).find(k => k !== null && k !== undefined && Number.isFinite(Number(k)));
    saida.push({
      id: veiculo.id ?? primeira.vehicleId,
      model: veiculo.model ?? 'Veículo',
      plate: veiculo.plate ?? '',
      year: veiculo.year ?? '',
      km: km ?? veiculo.km ?? null,
      // Quem trouxe NESTA visita (retrato, ADR-016); sem retrato, o cadastro.
      client: nomeNoCartao(primeira.clientSnapshot?.name ?? veiculo.client, modo),
      status,
      visitaAEncerrar: !abertas.length,
      enteredAt: primeira.serverReceivedAt ?? null,
      workOrderId: referencia.id,
      workOrderNumber: referencia.number ?? null,
      origem: 'core',
    });
  }
  return saida.sort((a, b) => String(a.enteredAt).localeCompare(String(b.enteredAt)));
}

/**
 * De onde o painel separado (`patio.html`) tira os dados.
 *
 * Sem sessão: `servidor: false`, e o painel segue no navegador, como antes.
 * Com sessão: lê o servidor; se a carga falhar, mostra o ERRO e lista vazia.
 * Cair para os dados do navegador mostraria carros de demonstração como se
 * fossem os da oficina.
 */
export async function fonteDoPainel(adaptador) {
  const estado = await adaptador.detectar();
  const rotulo = rotuloDeOrigem(estado);
  if (!estado.ativo) return {servidor: false, estado, rotulo, erro: null, veiculos: () => [], recarregar: async () => null};

  let erro = null;
  const recarregar = async () => {
    try {
      await adaptador.carregar();
      erro = null;
    } catch (e) {
      erro = e?.message ?? 'Falha ao carregar o pátio do servidor.';
    }
    return erro;
  };
  await recarregar();
  return {
    servidor: true, estado, rotulo,
    get erro() { return erro; },
    veiculos: () => (erro ? [] : veiculosNoPatio(adaptador.vistaDaRecepcao({}), {modo: 'painel'})),
    recarregar,
  };
}
