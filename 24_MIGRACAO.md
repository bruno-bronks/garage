# 24 — Migração do navegador para autoridade compartilhada

## Pré-requisitos

Gates 1–8 da fatia; identidade/tenant definidos; destino com backup; staging; importador seco; dono dos dados presente; política de consentimento/licenças; armazenamento de objetos e metadados. Não ler dados de produção ou executar importação real por iniciativa de agente.

## O que existe e precisa ser exportado

`localStorage` contém JSON operacional; IndexedDB contém fotos, GLBs importados e documentação. Exportar só JSON não transporta blobs. Inventariar ambos, com IDs, hashes, tamanhos e relações. Não exportar cofre D1 de credenciais junto com dados da oficina; credenciais têm processo de provisionamento/rotação próprio.

## Etapas

1. Capturar backup versionado do JSON e inventário de anexos, sem alterar a origem.
2. Produzir manifest com baseline/schemaVersion, tenant de destino validado, IDs de origem, hashes e contagem. Sanitizar exemplos, não dados de origem sem consentimento.
3. Dry-run no staging: validar estruturas, duplicidades, vínculos, valores, horários e blobs ausentes; emitir relatório sem gravar no destino real.
4. Resolver conflitos de cliente/veículo/placa com o operador. O cadastro atual por visita não pode ser fundido automaticamente só pela placa.
5. Enviar objetos para quarentena e validar hash/MIME; publicar referências depois da verificação.
6. Importar lotes idempotentes com mapping de IDs, constraints de tenant e verificação de somas/estados. Guardar instantes/atores legados como `legacy_declared`, não fingir autenticação retroativa.
7. Conferir snapshot/autorizações/ledger/OS e quantidade de anexos; casos inconsistentes viram pendência, não são “corrigidos” como concluídos.
8. Definir um único escritor: migrar comandos ao servidor sob flag; desabilitar escrita local correspondente. Não sincronizar duas autoridades em last-write-wins.
9. Reconciliar novamente e somente então desligar o fluxo legado da fatia. Preservar rollback e origem pelo prazo definido.

## Rollback e coexistência

Antes de novas escritas centrais, é possível voltar à origem intacta. Depois de operar no servidor, voltar ao JSON antigo perde dados: requer export/reconciliação do delta e decisão operacional. Nunca restaurar backup sobre recebimentos/entregas novas sem plano de preservação.

## Saída verificável

Relatório com tenant, lote, origem, IDs mapeados, contagens, hashes, total orçado/liquidado, pendências e responsável. Critérios: replay do lote não duplica; falha no upload não cria referência falsa; registros sem evidência não ganham confirmação; anexos não desaparecem silenciosamente. Tests TST-011 e TST-018 são bloqueantes.
