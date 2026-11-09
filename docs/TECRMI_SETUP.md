# Diagramas técnicos por API — TecRMI

Conector REST implementado, ainda não ativado com conta licenciada. A cobertura depende de país, veículo, motor e contrato. Brasil e as marcas do catálogo 3D não têm cobertura presumida.

## Configuração segura
Habilite o serviço REST com a TecAlliance e configure como variáveis secretas do servidor:

- TECRMI_COMPANY
- TECRMI_ACCOUNT
- TECRMI_PASSWORD
- TECRMI_CONSUMER_ID (consumidor autorizado, até 50 caracteres)
- TECRMI_ORIGIN (opcional, se o fornecedor exigir origem específica)

Não envie credenciais no chat nem as grave no frontend. Publique o runtime após configurar as variáveis pelo painel de ambiente. Status configurado só confirma campos presentes; uma consulta real valida o acesso.

## Uso
Em Sistemas conectados, abra Diagramas técnicos por API. Carregue países e idiomas autorizados, selecione marca, família e versão técnica. Confira motor e mercado nos detalhes; registre o responsável e confirme a aplicabilidade. Consulte cobertura e lista de documentos. Abra o documento e vincule sua referência ao cadastro do carro.

Cada referência guarda TypeId, país, idioma, módulo, documento e data. Dados do cadastro permanecem no armazenamento local atual do aplicativo. Não há armazenamento de manuais para uso offline. A seleção usa IDs oficiais; não deduz versão técnica pelo nome do GLB.

## Contrato e limites
POST Auth/Login com sessão X-AuthToken e cabeçalho Authorization TecRMI nas consultas. Common Languages/Countries; VehicleTree MakeList/RangeList/TypeList/TypeDetails; módulos Wiring, Manuals e Components com consulta de cobertura, lista, ManualHtml e Image. Conteúdo de combustível depende da cobertura dos manuais retornados; não existe endpoint de combustível inventado.

Origem fixa https://rmi-services.tecalliance.net, sem redirecionamento, sessão nova por operação, timeout e limite de bytes. Imagens só são consultadas nessa origem e nos endpoints permitidos. HTML isolado em iframe sem permissões de script ou mesma origem e CSP restritiva. Máximo de 20 imagens. Recursos externos e recursos interativos podem ser bloqueados; a interface indica conteúdo incompleto. Testar documentos reais com a conta licenciada antes de uso operacional.

Consultas sob demanda, sem polling ou telemetria OBD/CAN. Documentos 2D não geram CAD, pinagem nem roteamento 3D automaticamente. O carro transparente continua ilustrativo até obter geometria interna e mapear ligações com validação profissional. Receber documento não valida o mapeamento.

Erros de licença não geram conteúdo fictício. Falha de cobertura é distinta de ausência de conteúdo. Não usar credenciais de demonstração de terceiros.

## Validação
104 testes passaram, incluindo 13 do conector com respostas controladas. Nenhuma conta licenciada foi consultada. QA visual pendente por indisponibilidade do navegador (limite de uso).

## Documentação oficial
- https://rmi-services.tecalliance.net/docs/ServiceOverview.html
- https://rmi-services.tecalliance.net/docs/ServiceRest.html
- https://rmi-services.tecalliance.net/swagger/docs/4_2_26308_1547
