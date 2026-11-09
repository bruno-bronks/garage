# 26 — Matriz de rastreabilidade

IDs TST são testes de aceitação planejados em 09_TDD, não nomes de testes já executados. Os arquivos de teste da baseline são evidência separada e precisam de mapping refinado por cenário. Status PROPOSTO significa que o requisito alvo ainda não foi aprovado/implementado/verificado nesta documentação.

| Requisito | Spec | Invariante | Testes alvo | Estado |
|---|---|---|---|---|
| FR-001 | SPEC-010 | INV-01 | TST-001, TST-011, TST-016, TST-017, TST-018 | PROPOSTO |
| FR-002 | SPEC-001 | INV-01 | TST-001, TST-002 | PROPOSTO |
| FR-003 | SPEC-001 | INV-02 | TST-001, TST-002 | PROPOSTO |
| FR-004 | SPEC-009 | INV-08 | TST-009, TST-010 | PROPOSTO |
| FR-005 | SPEC-010 | INV-01 | TST-001, TST-011, TST-016, TST-017, TST-018 | PROPOSTO |
| FR-006 | SPEC-002 | INV-05 | TST-012 | PROPOSTO |
| FR-007 | SPEC-002 | INV-05 | TST-012 | PROPOSTO |
| FR-008 | SPEC-003 | INV-05 | TST-012, TST-014 | PROPOSTO |
| FR-009 | SPEC-003 | INV-07 | TST-012, TST-014 | PROPOSTO |
| FR-010 | SPEC-004 | INV-05 | TST-007, TST-009 | PROPOSTO |
| FR-011 | SPEC-004 | INV-05 | TST-007, TST-009 | PROPOSTO |
| FR-012 | SPEC-004 | INV-05 | TST-007, TST-009 | PROPOSTO |
| FR-013 | SPEC-005 | INV-05 | TST-013, TST-015 | PROPOSTO |
| FR-014 | SPEC-006 | INV-03 | TST-005 | PROPOSTO |
| FR-015 | SPEC-006 | INV-03 | TST-005 | PROPOSTO |
| FR-016 | SPEC-007 | INV-03 | TST-003, TST-004, TST-006 | PROPOSTO |
| FR-017 | SPEC-007 | INV-04 | TST-003, TST-004, TST-006 | PROPOSTO |
| FR-018 | SPEC-004 | INV-06 | TST-007, TST-009 | PROPOSTO |
| FR-019 | SPEC-008 | INV-09 | TST-003, TST-008 | PROPOSTO |
| FR-020 | SPEC-009 | INV-08 | TST-009, TST-010 | PROPOSTO |
| FR-021 | SPEC-010 | INV-10 | TST-001, TST-011, TST-016, TST-017, TST-018 | PROPOSTO |
| FR-022 | SPEC-010 | INV-10 | TST-001, TST-011, TST-016, TST-017, TST-018 | PROPOSTO |
| FR-023 | SPEC-012 | INV-05 | TST-007, TST-012, TST-013, TST-015 | PROPOSTO |
| FR-024 | SPEC-011 | INV-07 | TST-014, TST-017 | PROPOSTO |
| FR-025 | SPEC-005 | INV-10 | TST-013, TST-015 | PROPOSTO |
| FR-026 | SPEC-010 | INV-01 | TST-001, TST-011, TST-016, TST-017, TST-018 | PROPOSTO |

## Cadeia exigida no repositório futuro

FR/NFR → spec_revision → ADR/C4 → schema/operação/evento → serviço/arquivo → teste → evidência → digest de release → dashboard/runbook → feedback/incidente. Não basta ligar um épico genérico a “todos os testes”.

## Evidência atual por grupo

Recepção: tests/reception.test.mjs e reception-vision.test.mjs. Diagnóstico: mechanical.test.mjs. Fechamento: order-workflow.test.mjs. Imagem: vision.test.mjs e vision-verification.test.mjs. 3D: powertrain.test.mjs, vehicle-xray.test.mjs, xray-workflow.test.mjs e vehicle-models.test.mjs. Integrações: oem-api, olp-api, olp-vault e technical-query-state. Os testes são relevantes, mas não demonstram concorrência real de banco, tenant, scanner físico, AR ou prova formal do alvo.

Para NFRs, registrar ambiente, perfil de carga, dataset, ferramenta e medição. Um gate com evidência faltante permanece pendente. IDs removidos ficam tombstoned; não reutilizar FR/TST/ADR para outro significado.
