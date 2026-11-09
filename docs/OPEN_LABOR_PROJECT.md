# Open Labor Project — referências técnicas

## Estado e acesso
Na página **Dados técnicos · API**, abra **Configurar minha chave**, cole a chave no campo de senha e clique em **Salvar minha chave**. A conta precisa estar autenticada com ChatGPT. Não envie a chave nesta conversa. Depois de salvar, faça uma consulta para verificar o acesso e a cobertura; salvar não chama o fornecedor nem consome cota.

A chave pessoal é criptografada com AES-256-GCM no servidor e armazenada no D1, vinculada ao identificador autenticado da conta. O campo é limpo ao salvar e ao desmontar a página; não há cópia em localStorage, histórico ou código. API de configuração retorna apenas estado e data, nunca o valor. Cada gravação usa nonce aleatório, com identidade e provedor como dados autenticados. SQL usa parâmetros. GET/PUT/DELETE da configuração exigem identidade; escritas também exigem origem exata e cabeçalho de intenção. A interface oferece remoção da chave pessoal, sem revogá-la no fornecedor.

A chave mestra de criptografia `OLP_VAULT_KEY` é um segredo do ambiente do servidor configurado via Sites, separado do D1 e do código. Não a remova ou substitua sem planejar a recodificação ou o recadastro das chaves pessoais. Não há migração automática de chave mestra. Falha de decifragem impede a consulta em vez de trocar silenciosamente para outra chave.

O segredo de ambiente legado `OLP_API_KEY` continua suportado para administração do ambiente. Uma chave pessoal existente tem precedência. Se não houver chave pessoal, a chave do ambiente pode ser usada se configurada; remover uma chave pessoal não remove a chave global. Neste momento a chave OLP real do usuário ainda não foi cadastrada por nós.

Para obter uma chave: acesse https://openlaborproject.com/developers e solicite Request Free Key / Hobbyist. O próprio titular recebe e cadastra a chave. Não é necessário republicar depois de salvar pelo formulário: a próxima consulta da mesma conta lê a chave protegida do servidor.

A indicação de chave salva não comprova conta válida. O acesso é verificado ao consultar. Nenhum plano pago será contratado automaticamente. Sem chave, há um exemplo local explicitamente fictício que não é resposta da API, scanner ou diagnóstico de um carro.

## Gratuidade e qualidade
Segundo a documentação consultada em 08/11/2026, Hobbyist oferece 10 consultas/dia e 100/mês, exige atribuição e tem restrições na quantidade de itens com valores por resposta. Filtros avançados podem depender de plano pago; se o fornecedor recusar um filtro, o aplicativo mostra o erro sem remover o filtro ou contratar plano. Não é prometido acesso gratuito irrestrito.

A página de proveniência informa geração independente por IA, verificação por outro modelo e revisão humana variável. A fonte não é um repositório de manuais OEM licenciados. `high` ou `oem_verified` são classificações devolvidas pelo fornecedor; o aplicativo não as certifica. Dados não devem substituir documentação aplicável para uma execução de reparo.

Tempos, torques e fluidos são consultados com `min_confidence=high`. Registros conhecidos de baixa confiança ou sem classificação são retidos adicionalmente no servidor. Se não houver dados, não há fallback para estimativas. Metadados e valores são exibidos sem conversão silenciosa de unidades. Catálogo pode resolver um nome para outra família; os dados e avisos retornados devem ser conferidos pelo profissional. Nenhum registro é aplicado automaticamente a serviço, causa ou malha 3D.

Somente US e EU são oferecidos como mercados documentados nesta integração. A seleção não é automática. A existência de um Corolla no catálogo não comprova que a versão brasileira ou europeia corresponde ao motor recebido. Não se presume cobertura brasileira, BYD ou de qualquer modelo presente nos GLBs.

## Contrato implementado
GET `https://openlaborproject.com/api/v1/` com cabeçalho `x-api-key` no servidor:

- vehicles: make, model, region
- labor-times: make, model, year, engine, region, min_confidence=high; job opcional
- torque-specs: mesmos parâmetros de tempos
- fluid-specs: make, model, year, engine, region, min_confidence=high
- dtc-codes: code, region; ou make, model, year, engine, region
- battery-specs: make, model, year, engine, region, conservando confiança original

Não usa `/engines` premium, VIN, consulta em lote, fallback de região, polling, retentativa automática ou descoberta automática ao trocar veículo. O endpoint técnico próprio só encaminha esses campos: placa, cliente, fotos, chassi e dados locais não são enviados.

Respostas limitadas em bytes, timeout, sem redirecionamento ou endereço arbitrário. Erros têm mensagens locais, sem conteúdo bruto de credencial. Segredo é redigido se ecoado no JSON. Cota é lida dos cabeçalhos documentados; não há promessa de contador global próprio. Saldo diário zero bloqueia mais consultas na sessão; o limite do fornecedor continua sendo a autoridade. Dados não são armazenados para cache/offline no plano gratuito: apenas apresentados na sessão.

## Limites do produto
API de referências não é scanner ao vivo, fonte de diagramas completos ou CAD. As conexões 3D permanecem ilustrativas; causas exigem evidências e testes. O conector TecRMI continua disponível e independente para quando houver uma licença apropriada.

## Verificação
126 testes passaram no total, incluindo 10 testes de criptografia, autenticação, SQL real com a migração, isolamento por conta, substituição, remoção e uso da chave pessoal na consulta. Os 12 testes do conector continuam passando. Interface testada com fixtures locais: uma consulta por clique, tratamento de erro e cota zero, modo sem chave e layouts de 375/768 px (áreas úteis de 360/753 px com barras verticais). Formulário de cadastro testado com chave fictícia e respostas controladas; campo limpo após envio, atualização do status e remoção. O preview sem identidade bloqueou cadastro e ofereceu login. Migração local D1 aplicada com sucesso. Fixtures de QA removidas do pacote. Nenhuma chamada autenticada ao fornecedor foi executada por falta de chave.

## Fontes oficiais
- https://openlaborproject.com/developers
- https://openlaborproject.com/docs/api/
- https://openlaborproject.com/data-provenance/

## Correção do bloqueio do botão de consulta
O status de configuração é informativo. Uma resposta antiga não sobrescreve uma atualização iniciada depois de salvar a chave. O botão permite enviar uma consulta para a conferência autoritativa no servidor, mesmo quando o status local está ausente, negativo ou falhou. Autenticação, leitura da chave, origem e parâmetros continuam validados no servidor; sem chave não há chamada ao fornecedor. Consulta em andamento e saldo diário zero continuam bloqueando envio, com motivo visível junto ao botão. Atualizar status da chave não consome cota do fornecedor nem zera saldo esgotado.

131 testes automatizados passaram. Regressão visual: US + P0301 + confirmação, com status negativo simulado e chave salva, enviou uma única consulta controlada. Teste contra o servidor local sem chave devolveu erro de ativação e reabilitou o botão; nenhum acesso ao fornecedor ou chave real foi usado. Os registros de produção mostraram salvamento de chave e consultas de status com HTTP 200, sem requisição de consulta chegando ao servidor no momento do relato.

## Compatibilidade do transporte HTTP no ambiente de edge
Falha real identificada no runtime: `redirect: error` não é implementado em Cloudflare Workers e lança TypeError ao construir a requisição, antes do envio. Os conectores OLP e TecRMI agora usam `redirect: manual` e interrompem respostas 3xx sem encaminhar credenciais ao destino. O OLP devolve códigos distintos para redirecionamento, timeout, conexão e formato inválido; a interface mostra uma referência de suporte sem dados de chave ou erro bruto.

135 testes passaram, incluindo regressão do contrato de edge (manual/follow), preservação de segredo em redirecionamento, timeout e JSON nulo. A construção da requisição incompatível foi reproduzida no preview workerd com uma chamada pública sem credencial. Após mudar para manual, o preview teve limitação de saída de rede (erro interno do ambiente), portanto não comprova resposta autenticada do fornecedor. Nenhuma chave real do usuário foi lida ou usada nos testes; o teste autenticado precisa ser repetido pelo titular depois de publicar. Rotas temporárias de diagnóstico foram removidas.

Referência: https://developers.cloudflare.com/workers/runtime-apis/request/
