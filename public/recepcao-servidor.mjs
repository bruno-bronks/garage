// ADR-017 — regras da recepção em modo servidor, separadas do DOM para poderem
// ser testadas (tests/recepcao-servidor.test.mjs).
//
// Nenhuma destas funções DECIDE sozinha que dois veículos são o mesmo. Elas
// listam, sugerem e avisam; quem escolhe é o atendente (FR-002, SPEC-001:
// "não mesclar clientes/veículos por aproximação").

const normalizarPlaca = p => String(p ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');

/** Veículos do servidor cadastrados para o cliente escolhido. */
export function veiculosDoCliente(vista, clienteId) {
  if (!clienteId) return [];
  return (vista?.vehicles ?? []).filter(v => v?.origem === 'core' && v.clientId === clienteId);
}

/**
 * Veículo do servidor com a placa digitada, para OFERECER. Inclui o de outro
 * cliente (Q2 do doc 41): quem traz o carro nem sempre é o dono. Nada a sugerir
 * se o atendente já escolheu esse mesmo veículo.
 */
export function sugestaoPorPlaca(vista, placa, veiculoEscolhidoId) {
  const alvo = normalizarPlaca(placa);
  if (alvo.length < 7) return null;
  const achado = (vista?.vehicles ?? []).find(v => v?.origem === 'core' && normalizarPlaca(v.plate) === alvo);
  if (!achado || achado.id === veiculoEscolhidoId) return null;
  return achado;
}

/** Maior km conhecida do veículo: a das visitas e a do cadastro. */
export function ultimaKm(vista, veiculoId) {
  const kms = (vista?.workOrders ?? [])
    .filter(o => o?.vehicleId === veiculoId && Number.isFinite(Number(o.km)) && o.km !== null)
    .map(o => Number(o.km));
  const cadastro = (vista?.vehicles ?? []).find(v => v?.id === veiculoId)?.km;
  if (Number.isFinite(Number(cadastro)) && cadastro !== null) kms.push(Number(cadastro));
  return kms.length ? Math.max(...kms) : null;
}

/**
 * Aviso para km menor que a última conhecida. NÃO bloqueia (Q3): hodômetro
 * trocado, painel com defeito e erro de digitação existem, e a regra é da
 * SPEC-002. O aviso existe para o erro de digitação ser visto antes de gravar.
 */
export function avisoDeKm(vista, veiculoId, km) {
  if (!veiculoId || km === '' || km === null || km === undefined) return null;
  const n = Number(km);
  const ultima = ultimaKm(vista, veiculoId);
  if (!Number.isFinite(n) || ultima === null || n >= ultima) return null;
  return `A km informada é menor que a última registrada para este veículo `
    + `(${ultima.toLocaleString('pt-BR')} km). Confira antes de gravar; a entrada não será bloqueada.`;
}

/** Textos fixos da recepção, que antes diziam "navegador" mesmo no servidor. */
export function textosDoModo(servidor) {
  return servidor
    ? {
      rodape: 'Dados gravados no servidor · Visíveis em qualquer computador da oficina',
      aviso: 'Os dados são gravados no servidor.',
    }
    : {
      rodape: 'Dados salvos neste navegador · Sem sincronização entre computadores',
      aviso: 'Os dados permanecem neste navegador.',
    };
}

/**
 * Ações que a tela OFERECE para uma OS do servidor (ADR-018). Espelha as regras
 * do repositório para não mostrar botão que o servidor recusaria, mas NÃO é
 * autorização: o servidor confere papel, estado e revisão de novo.
 *
 *   confirmar: OS aberta, reparo ainda não confirmado; gestor ou revisor.
 *   entregar:  OS aberta e confirmada; só gestor.
 *   cancelar:  OS aberta; só gestor.
 */
export function acoesDaOS(os, papel) {
  if (os?.origem !== 'core' || os.status !== 'open') return [];
  if (papel !== 'gestor' && papel !== 'revisor') return [];
  const acoes = [];
  if (!os.repairConfirmedAt) acoes.push('confirmar');
  if (papel === 'gestor') {
    if (os.repairConfirmedAt) acoes.push('entregar');
    acoes.push('cancelar');
  }
  return acoes;
}
