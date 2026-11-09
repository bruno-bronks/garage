# 29 — Runbooks operacionais propostos

## RB-01 — Provedor técnico/IA indisponível

Verificar status/correlação sem expor credenciais; distinguir timeout, quota, contrato e falta de cobertura. Preservar tarefa como failed/abstained/retryable conforme política. Não gerar mock como resposta real. Repetir somente com conhecimento da idempotência/custo; registrar operador e causa. Core continua registrando evidências manuais autorizadas.

## RB-02 — Divergência de ledger ou entrega

Bloquear novas liberações da OS afetada; capturar IDs/revisões/eventos sanitizados; conferir ledger, escopo, idempotency e reconciliação externa. Não apagar lançamento nem editar comprovante para “acertar”. Resolver por ajuste documentado e testes; reabrir permissão somente após revisão do responsável.

## RB-03 — Outbox/DLQ atrasados

Comparar idade da mensagem com SLO, disponibilidade do broker e taxa de erro por consumidor. Identificar evento poison/schema. Reprocessar com mesmo event ID e inbox, sem executar novamente ação externa. Conferir projeção e auditoria. Não considerar atraso do pátio como estado do core.

## RB-04 — Suspeita de tenant leak/segredo exposto

Conter acesso afetado, preservar evidência mínima, acionar segurança, rotacionar credencial quando aplicável, revisar escopos e exports. Não copiar dados vazados para issue pública. Comunicações e obrigações seguem política de incidente/privacidade revisada. Retestar toda a fronteira de identidade antes de reabrir.

## RB-05 — Restore e rollback

Restaurar banco e objetos em ambiente isolado; validar chaves de criptografia, hashes, referências, somas e revisões; medir RPO/RTO. Rollback de imagem só com schema compatível. Descrever destino dos dados novos antes de qualquer retorno de banco; proibir restauração cega sobre transações recentes.

## RB-06 — Erro visual/AR

Suspender marcação precisa se motor/revisão/transform não coincidirem ou tracking cair. Voltar a esquema ilustrativo identificado; registrar asset/modelo/dispositivo e captura de teste consentida. Validar capô/teto/geometria/materiais antes de atribuir o problema à câmera. Não usar overlay para decisão de alta tensão ou reparo crítico sem validação aplicável.

Cada execução de runbook guarda owner, instante, IDs de correlação, resultado e ação preventiva. Estes runbooks são drafts; devem ser exercitados no staging antes de serem considerados operacionais.
