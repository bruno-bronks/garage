# 01 — Requisitos

Status: PROPOSTO para revisão do responsável pelo produto, oficina, segurança e arquitetura.

## Personas e autoridade

Recepção registra entrada e contato; inspetor revisa avarias; mecânico registra testes/causas; gestor programa e revisa orçamento; caixa registra recebimentos; responsável de qualidade/entrega aceita conferências; administrador gerencia membros; cliente pode vir a autorizar por canal remoto específico. A mesma pessoa pode ter mais de um papel, mas o servidor verifica a permissão de cada comando. IA nunca recebe papel humano de confirmação, caixa ou liberação.

## Requisitos funcionais verificáveis

| ID | Capacidade | Critério normativo | Spec | Invariante principal |
|---|---|---|---|---|
| FR-001 | Identidade e oficina | Usuário autenticado seleciona uma oficina onde possui membership; servidor resolve ator, papéis e escopo. | SPEC-010 | INV-01 |
| FR-002 | Cliente e veículo | Cliente e veículo físico têm identidade persistente; placa não é chave de autenticação nem identificador universal. | SPEC-001 | INV-01 |
| FR-003 | Recepção e OS | Cada visita gera OS única por tenant, com condições, contato e horário; uma placa não abre duas visitas ativas sem tratamento explícito. | SPEC-001 | INV-02 |
| FR-004 | Retorno | Nova visita pode referenciar OS anterior do mesmo tenant/veículo, sem reabrir ou sobrescrever comprovante passado. | SPEC-009 | INV-08 |
| FR-005 | Anexos | Fotos, relatórios e GLBs têm proprietário, hash, tamanho, MIME validado, revisão e origem. | SPEC-010 | INV-01 |
| FR-006 | Identificação visual | Sugerir marca/modelo/cor com origem; motor e ano exato não são inferidos como confirmados. Campos manuais preservados. | SPEC-002 | INV-05 |
| FR-007 | Hodômetro | Ler total em km somente com dígitos e unidade sustentados pela imagem; TRIP, conflito ou ilegibilidade exigem abstenção/revisão. | SPEC-002 | INV-05 |
| FR-008 | Avarias | Revisar superfície, tipo, lado e gravidade; rejeitar chão/reflexo; registrar decisão humana e imagem de origem. | SPEC-003 | INV-05 |
| FR-009 | Marcação 3D | Associar avaria a peça/malha com versão e coordenadas; sinalizar aproximação quando não validada. | SPEC-003 | INV-07 |
| FR-010 | Evidências mecânicas | Importar scanner ou relato com literal, unidade, condições, fonte e localização; separar observação de teste executado. | SPEC-004 | INV-05 |
| FR-011 | Hipóteses | Toda hipótese referencia evidências existentes, alternativas e próximo teste; nenhum DTC confirma sozinho uma peça. | SPEC-004 | INV-05 |
| FR-012 | Confirmação | Exigir profissional habilitado, motorização, teste, resultado, critério e referência aplicável para registrar causa confirmada. | SPEC-004 | INV-05 |
| FR-013 | Referências técnicas | Resolver mercado, variante e motor; manter origem, licença, vigência e limites de cobertura; falha não gera mock real. | SPEC-005 | INV-05 |
| FR-014 | Catálogo | Itens têm ID estável, revisão, categoria, preço em centavos e duração padrão; revisões não alteram orçamentos/execuções passados. | SPEC-006 | INV-03 |
| FR-015 | Orçamento e aceite | Autorizar exatamente revisão, itens, quantidades e valores; recusa/revogação/revisão preservam trilha. | SPEC-006 | INV-03 |
| FR-016 | Agenda | Serviço autorizado recebe escopo explícito, profissional, previsão e dependências; quantidade de itens não é confundida com um único job. | SPEC-007 | INV-03 |
| FR-017 | Execução | Começar/terminar são comandos autenticados e idempotentes; instantes do servidor e do dispositivo têm papéis distintos. | SPEC-007 | INV-04 |
| FR-018 | Validação | Concluir trabalho não valida causa. Teste pós-reparo documentado e aceito pelo profissional libera o caso; reprovação preserva pendência. | SPEC-004 | INV-06 |
| FR-019 | Recebimentos | Ledger em centavos, responsável e referência; parcelas e estornos append-only; sem duplicidade por retry. | SPEC-008 | INV-09 |
| FR-020 | Entrega | Verificar atomically a mesma revisão de escopo, jobs, casos, avarias e saldo; gerar snapshot imutável e retirar do pátio. | SPEC-009 | INV-08 |
| FR-021 | Visão e histórico | Todos os menus compartilham tenant/OS/veículo selecionados; projeções indicam frescor e não autorizam entrega por cache. | SPEC-010 | INV-10 |
| FR-022 | Sincronização e migração | Importar JSON e anexos com relatório de conflitos; múltiplos dispositivos usam versões/ETags e retomada segura. | SPEC-010 | INV-10 |
| FR-023 | IA e conhecimento | Executar fluxos limitados, com origem, avaliações, abstenção, orçamento de tokens e revisão humana. | SPEC-012 | INV-05 |
| FR-024 | AR/VR | AR exige registro/calibração verificados; VR é exploração. Animação não é telemetria; leitura visual não substitui sensores. | SPEC-011 | INV-07 |
| FR-025 | Contratos e integrações | Contratos HTTP/eventos versionados; adaptadores isolam provedores, quotas, indisponibilidade e restrições de licença. | SPEC-005 | INV-10 |
| FR-026 | Operação e privacidade | Auditoria de ações, política de retenção/exportação e respostas a incidentes com atribuição por tenant. | SPEC-010 | INV-01 |

## Requisitos não funcionais — metas propostas, não medidas da baseline

| ID | Meta inicial e como verificar |
|---|---|
| NFR-001 | Isolamento: zero leitura/escrita cruzada nos cenários de tenant, storage, fila, busca e cache; teste adversarial por endpoint. |
| NFR-002 | Consistência: nenhum replay ou concorrência produz dois inícios, recebimentos ou entregas para o mesmo comando lógico. |
| NFR-003 | Disponibilidade do core: SLO proposto 99,9% mensal; excluir manutenção somente conforme política explícita, não para esconder falhas. |
| NFR-004 | API de negócio: p95 ≤ 500 ms sob perfil acordado de 50 comandos/s por ambiente de teste; exclui uploads e provedores de IA. |
| NFR-005 | Jobs de análise: resposta 202 rápida, acompanhamento/cancelamento; meta de conclusão depende de modelo, tamanho e benchmark, sem SLA fictício. |
| NFR-006 | Recuperação: RPO proposto 15 min e RTO 4 h; só marcar atendido após restore real em ambiente isolado. |
| NFR-007 | UI: teclado, foco, contraste, mensagens de erro e leitura além de cor; validar WCAG 2.2 AA como alvo de produto. |
| NFR-008 | Responsividade: fluxo completo em 360, 768, 1024 e 1440 px, zoom 200%, retrato/paisagem; sem ações inacessíveis. |
| NFR-009 | 3D: carregamento progressivo, cancelamento e fallback; metas de FPS/memória por dispositivo após benchmark; não prometer 60 FPS universal. |
| NFR-010 | Segurança: ASVS como referência versionada, sem vulnerabilidade crítica/alta explorável sem tratamento; dependência vulnerável não some por ignorar scanner. |
| NFR-011 | Rastreabilidade: cada transição crítica tem ator, tenant, OS, revisão, request ID, instante e origem da evidência; nenhum segredo nos logs. |
| NFR-012 | Portabilidade: domínio não depende de cabeçalhos privados do hosting; adaptadores de identidade/storage/provedor substituíveis. |
| NFR-013 | Supply chain: dependências fixadas em lockfile, SBOM e provenance por imagem, artefato assinado por digest e promoção sem rebuild. |
| NFR-014 | IA: avaliação com corpus versionado e segmentado por cenário; zero confirmação autônoma, abstenção explícita e regressão em falsos positivos conhecidos. |
| NFR-015 | Custos: limites por análise/tenant, contabilização de tokens/latência e orçamento de objetos/egress; nenhum auto-upgrade pago. |
| NFR-016 | Operabilidade: health/readiness, fila/DLQ, runbooks, alertas acionáveis e teste de resposta a incidente. |

## Fora do escopo automaticamente autorizado

Escrita em ECU/CAN, acionamento remoto do veículo, diagnóstico definitivo autônomo, cobrança bancária, emissão fiscal, compra/licenciamento de dados, reconstrução OEM por foto, treinamento com dados reais sem base definida e nova exposição pública. Esses itens exigem specs, avaliação e autorização próprias.

## Decisões bloqueantes antes da produção alvo

País/mercado e cobertura; número de oficinas/usuários; modelo de identidade; região de dados; política de autorização de orçamento; política de adiantamento/estorno/reembolso; fornecedores licenciados; dispositivos AR; orçamento e operação da cloud. Defaults de desenvolvimento usam dados sintéticos e não representam decisão comercial.
