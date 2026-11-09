# 11 — Quality Gates executáveis e evidências

## Gate de PR

Links FR/spec/ADR e revisão; nenhuma mudança de contrato não declarada; schemas válidos; type check; testes críticos, isolamento e regressão; SAST/SCA/segredos; acessibilidade do fluxo alterado; evidência de migração quando houver. Falta de fonte OEM mantém comportamento ilustrativo e limita a aceitação da funcionalidade correspondente.

## Gate de release

Imagem por digest com SBOM/provenance; staging equivalente; teste de contratos consumidor/produtor; concorrência/retry; DAST autenticado; restore/recovery aplicáveis; dashboards/alertas/runbooks; orçamento de custos; plano de rollback de código e compatibilidade de dados; aprovação operacional registrada.

## Critérios objetivos iniciais

- Zero falha na suíte de invariantes e zero leitura cruzada de tenant nos testes previstos.
- 100% dos endpoints mutáveis documentados com permissão, idempotência e concorrência.
- Zero confirmação/validação/liberação autônoma por IA.
- Nenhuma especificação numérica sem referência aplicável no corpus de avaliação aprovado.
- Nenhuma vulnerabilidade crítica/alta explorável sem tratamento aceito e vigente.
- Contratos extraídos do Markdown e validados antes de serem promovidos a arquivos canônicos; links/$refs e exemplos testados.
- Metas de latência/recuperação são atendidas apenas quando medidas sob perfil identificado. Ausência de teste é `not_run`, nunca `passed`.

## Evidência de gate

Registrar commit, spec_revision, ambiente, dataset, tool/version, comando, exit code, artefato/hash, revisor e conclusão. Um screenshot de UI, um resumo do agente ou a palavra “aprovado” sem artefato não comprovam teste.

## Política de risco

Classificar severidade e probabilidade com impacto no negócio; manter riscos de reparo incorreto e exposição de dados separados de bugs cosméticos. Não conceder waiver para esconder ausência de autoridade de backend, diagnóstico sem evidência ou entrega inconsistente. Revisar qualidade após release com os mesmos IDs usados no planejamento.
