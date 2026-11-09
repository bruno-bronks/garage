# 19 — Melhoria contínua

Cadência proposta: revisão semanal de incidentes/feedback e quinzenal de backlog; revisão mensal de SLO, custos, licenças e corpus; frequência ajustada ao tamanho do time. Não é automação criada por este documento.

Cada melhoria contém hipótese, evidência, risco, baseline, métrica de sucesso, experimento, plano de retorno e responsável. Exemplos: reduzir falso positivo em reflexos; diminuir abandono na recepção; reduzir conflito de OS; baixar egress de GLBs sem perder detalhe necessário.

Mudanças de modelo/prompt/retrieval usam replay offline, revisão cega de amostra e rollout controlado. Canary não executa diagnóstico/entrega autônomos; respostas candidatas só entram no fluxo após os controles existentes. Mudança de infraestrutura usa medição de custo, latência e recuperação.

Após cada ciclo: atualizar requisito/spec/ADR/contrato se necessário; acrescentar regressão; publicar evidência; verificar resultado; reverter ou manter. O grafo de documentação pode relacionar requisitos, decisões e testes, mas não cria fatos técnicos OEM por extração automática.

Critério de maturidade: o time consegue explicar o que mudou, provar o que foi verificado, reproduzir a versão e corrigir sem apagar história. A presença de muitas ferramentas não é o indicador de qualidade.
