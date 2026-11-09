# Especificação mestre — plataforma de oficina com evidências e gêmeo visual

Status: PROPOSTO, revisão 1.0. Baseline: versão 30; revisão futura depende dos gates, não da autoridade deste documento.

## Resultado de negócio

Um atendimento auditável acompanha cliente, veículo físico, versão técnica, OS de visita, imagens, avarias, hipóteses, testes, orçamento autorizado, serviços, recebimentos e entrega. A visualização 3D explica a localização e o estado; não inventa informação técnica que os dados não contêm.

## Visão alvo

Frontend React/TypeScript com Three.js; BFF; serviço Workshop Core; serviço de IA durável; serviço de mídia/3D; gateway de integrações. PostgreSQL é autoridade transacional do core; armazenamento de objetos é autoridade de anexos. Fila de eventos suporta trabalho assíncrono, nunca substitui a transação de entrega. Kubernetes é destino operacional proposto após testes e avaliação de custo. Serviços são implantáveis independentes, não somente diretórios de um monólito.

Cliente e veículo persistem entre visitas; cada OS tem escopo e revisão próprios. Autorizações identificam exatamente a revisão e os itens. Horários reais são eventos autenticados. Ledger não apaga recebimentos; correções são novos eventos. Entrega depende de verificações consistentes de uma mesma revisão. Eventos externos e LLMs não escrevem esses estados por conta própria.

## Prioridades

1. Preservar o fluxo e os testes existentes, catalogar licenças e corrigir fronteiras de confiança.
2. Implantar identidade da oficina, papéis, tenant, banco compartilhado e anexos duráveis com importação verificável.
3. Migrar autorização, execução, validação, recebimentos e entrega para transações do servidor.
4. Tornar IA rastreável com datasets de avaliação, abstenção e recuperação de documentos aplicáveis.
5. Validar geometria segmentada e associação semântica por motorização; só depois adicionar AR registrada e VR de exploração.
6. Operar microserviços com contratos versionados, segurança, GitOps e observabilidade.

## Compromissos que não podem ser diluídos

Dados de um tenant não são recuperados por outro; DTC é pista; revisão por LLM não comprova defeito; leitura ilegível não é preenchida por plausibilidade; ano estimado exige confirmação; tempo planejado não vira tempo executado; trabalho terminado não equivale a reparo validado; validação de um caso não remove outro ativo; uma foto não contém toda a geometria interna; documentação comercial não equivale a manual do fabricante; referência textual não autoriza automaticamente comandos financeiros ou diagnóstico definitivo.

## Limite da baseline

Hoje os domínios operacionais estão em JavaScript do navegador. O backend Worker atende IA e referências; a tabela D1 identificada guarda credenciais de integração, não as OS. Há 149 testes aprovados nesta leitura. Os componentes internos são esquemas genéricos, o scanner é importado/simulado e AR/VR não estão implementadas.

## Critério de sucesso da evolução

As mesmas regras passam a ser impostas pelo servidor sob concorrência, queda de rede, reentrega de eventos e múltiplos dispositivos. O operador consegue explicar a origem de cada evidência, decisão e valor. O time consegue provar o que testou, reproduzir uma versão, observar falhas, reverter aplicação com compatibilidade de dados e corrigir problemas sem apagar história.

## Pacote mínimo por fatia

Requisitos aprovados → spec com exemplos/contraexemplos → invariantes e Z aplicáveis → ADR/C4 → contratos → serviço proprietário → testes RED → implementação GREEN → SAST/SBOM → gates → artefato CI → DAST em staging → promoção GitOps → validação operacional → OTel/SLO → feedback e revisão. Nenhum estágio ganha status de aprovado por estar descrito no Markdown.
