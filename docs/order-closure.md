# Autorização, recebimentos e entrega

Menu: Fechamento e entrega. Atalhos na Recepção, na listagem de Veículos e em Orçamentos preservam o veículo selecionado. O registro é vinculado ao ID da OS, não à placa isoladamente. Cadastros demonstrativos sem OS precisam de uma entrada na Recepção.

## Regras

- Autorizações e recusas são declarações registradas pelo atendente com cliente/representante, canal, referência, responsável e instante. Não são aceite remoto ou assinatura certificada.
- Cada manifestação guarda os itens, quantidades, preços e desconto. Mudanças no conteúdo ou status do orçamento exigem conferência da autorização vigente; a aprovação simulada isolada não a substitui.
- Iniciar um serviço de uma OS exige autorização vigente e correspondência do serviço por ID de catálogo ou nome do procedimento. Cadastros de demonstração sem OS mantêm seu fluxo demonstrativo.
- Recebimentos manuais usam centavos inteiros, permitem parcelas e rejeitam excesso. Correções geram estorno do lançamento preservando o original. Nenhuma transação bancária é realizada.
- A entrega exige OS, orçamento autorizado vigente, saldo zero, serviços orçados programados/concluídos com horários, ausência de serviços fora do orçamento, avarias concluídas e todos os casos mecânicos validados com seus próprios serviços concluídos. Conferências finais e responsáveis são obrigatórios.
- Entregar encerra a OS, marca o veículo como Entregue e preserva um snapshot do atendimento. O Pátio deixa de contabilizá-lo. Novos serviços, diagnósticos e alterações financeiras do atendimento entregue são bloqueados nos fluxos operacionais.
- O comprovante de entrega pode ser impresso/salvo como PDF pelo navegador. Não é documento fiscal ou comprovante bancário.

## Verificação

149 testes automatizados aprovados. Cobertura nova inclui autorização desatualizada, recusa, valores inválidos, excesso, parcelas, estorno, tarefas não executadas/não orçadas, diagnóstico sem validação, avaria pendente, snapshot e preservação de Entregue.

No navegador de desenvolvimento foi criada uma OS fictícia e percorrido: recepção, orçamento de polimento, autorização, programação/início/término, recebimento fictício, conferências e entrega. Comprovante e bloqueio de nova programação após entrega verificados. Nenhuma chamada de IA ou transação financeira real foi utilizada.

Os dados seguem no armazenamento local do navegador, sem sincronização entre dispositivos. Emissão fiscal, cobrança bancária, assinatura remota e vínculo formal entre retornos permanecem fora desta etapa.
