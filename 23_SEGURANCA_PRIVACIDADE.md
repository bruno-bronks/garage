# 23 — Segurança, privacidade e confiança

Plano técnico para revisão de segurança/privacidade; não declara conformidade legal ou certificação.

## Fronteiras de confiança

Browser/dispositivo → BFF → Core/serviços → banco/objetos → provedores externos. Cada salto tem identidade e autorização próprias. O hosting atual injeta cabeçalhos de usuário para o cofre; em nova infraestrutura, ingress remove valores recebidos do cliente e só injeta contexto após autenticar. Preferir token validado com issuer/audience/expiry e membership atual. Origin/CORS não são autenticação.

## Ameaças e controles

| Ameaça | Controle e teste |
|---|---|
| BOLA/IDOR e tenant leak | IDs opacos + política por recurso, RLS/escopo, signed URL por tenant, testes TST-001 |
| Nome igual autoriza job errado | IDs/revisões de escopo e unidade de execução; TST-005 |
| Replay/corrida de recebimento/entrega | chave idempotente, revisão, constraints/locks e reconciliação |
| Payload adulterado/localStorage editado | regras determinísticas no servidor; não confiar em snapshot do cliente |
| Arquivo/GLB malicioso | MIME/magic/hash/tamanho, quarentena, scan, sandbox de processamento, negar recursos externos |
| SSRF e vazamento de chave | allowlist de destinos, redirect policy, egress controlado, sem token passthrough |
| Prompt injection | conteúdo como dados, tool scope mínimo, schema validation, evidência citada e revisão humana |
| Exposição em logs/RAG | classificação, minimização, redaction, isolamento por tenant/licença e retenção |
| Dependência comprometida | lockfile, SCA, SBOM, assinatura/provenance e revisão de atualização |

## Segredos

Inventariar nomes: OPENAI_API_KEY, VISION_MODEL, MECHANICAL_MODEL, OLP_API_KEY, OLP_VAULT_KEY e variáveis TecRMI do projeto. Não copiar valores. Cofre alvo usa envelope encryption/KMS ou solução avaliada, rotação e separação de acesso. Backup exige plano para chaves; perder chave não é corrigido expondo plaintext. Novas credenciais seguem o fluxo seguro do ambiente, nunca o chat ou os docs.

## Dados pessoais e uso de imagens

Definir finalidade, acesso, base/política aplicável, retenção, exportação, correção e remoção com responsáveis de privacidade. Rostos, placas, documentos, contatos e relatórios podem ser dados sensíveis no contexto operacional e não devem ir por padrão para prompts/logs/datasets. Usar recorte/redação quando viável e informar o envio a fornecedor. Não prometer anonimização apenas removendo um nome do arquivo.

## Autoridade e ação externa

Mecânico autenticado registra confirmação/aceitação; caixa registra recebimento conferido; responsável registra entrega. LLM não possui esses papéis. Pagamento real, mensagem ao cliente e assinatura remota exigem integração e autorização explícitas; mocks ficam segregados e rotulados. Procedimentos de alta tensão são restritos a profissional habilitado e documentação aplicável, sem improvisação técnica.

## Validação

ASVS versionado como referência, threat model por fluxo, testes de permissão e DAST. Revalidar após troca de hosting/identidade/provedor. Documentação de um controle não prova sua implantação.
