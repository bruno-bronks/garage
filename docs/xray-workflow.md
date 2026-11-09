# Carro transparente integrado à avaliação mecânica

O menu Sistemas conectados 3D recebe o mesmo veículo da inspeção, do diagnóstico e da execução. Os atalhos mantêm a placa e o parâmetro `vehicle` da URL. O botão de um caso abre sua avaliação específica, sem criar uma nova.

O painel lista casos, evidências com origem, confirmação atribuída ao mecânico e horários do serviço vinculado. Casos sem região fundamentada não produzem destaque. Hipóteses só contribuem com sistemas compatíveis e referências a evidências existentes. Uma arquitetura conflitante não é escolhida automaticamente.

Os marcadores escuros atingem apenas os componentes do esquema genérico. Não alteram malhas externas para simular falhas internas, não são localização OEM e não substituem o mapeamento de um motor segmentado. Veículos sem GLB continuam selecionáveis com um aviso, sem carregar outra carroceria.

Estados: investigação, confirmação, programação, execução, execução concluída aguardando validação e reparo validado. Somente um caso validado com confirmação, aceitação positiva e seu próprio serviço concluído deixa de contribuir para o destaque. Outro caso ativo no mesmo sistema preserva a marcação.

## Exemplo sem gravar

Em Sistemas conectados 3D, abra Explorar exemplo sem gravar e escolha combustão ou elétrico. Avance pelas seis etapas. O destaque permanece após o término e desaparece após a validação simulada. Reiniciar restaura a primeira etapa; sair retorna aos dados do veículo. Trocar de veículo ou arquitetura encerra o exemplo. Não há chamada de IA/API, registro de diagnóstico ou alteração do status do carro.

## Verificação

- `node --test tests/*.test.mjs`: 141 testes aprovados, incluindo transições, isolamento de veículo/arquitetura, evidências inválidas e dois casos no mesmo sistema.
- Build de produção aprovado.
- Verificação manual no navegador: exemplo completo, marcadores antes/depois da validação, Corolla preservado entre sistemas/diagnóstico/execução, caso fictício salvo no preview, evidência exibida com sua origem e abertura direta da avaliação.
- O navegador de QA não disponibiliza WebGL: a inspeção visual ocorreu no fallback 2D. A execução gráfica 3D em GPU não foi verificada nesta sessão.

Realidade aumentada pela câmera, realidade virtual com óculos e novas conexões OEM não foram implementadas nesta etapa.
