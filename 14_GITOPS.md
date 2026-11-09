# 14 — GitOps

Estado desejado declarativo, versionado/imutável, obtido automaticamente e reconciliado continuamente conforme os princípios OpenGitOps. Escolha proposta: Argo CD; Flux é alternativa a decidir, não instalar os dois.

## Organização

Repositório de aplicação contém código/contratos. Repositório de ambiente contém charts/overlays, digests, políticas e versões de configuração por ambiente. Segredos entram por referência a cofre/External Secrets, nunca em texto aberto ou em values versionado. GitOps não guarda backups de banco no Git.

## Promoção

CI publica imagem assinada e evidências; PR de ambiente fixa o digest aprovado; revisão registra release e migração; controlador reconcilia. Detecção de drift alerta alterações manuais. Acesso emergencial é limitado, auditado e reconciliado; não vira operação normal por kubectl.

## Rollout e retorno

Rolling update inicial; canary/Argo Rollouts só quando métricas e operação justificarem. Gatilhos de retorno: erro/latência ou invariantes de dados; retorno de imagem só é seguro com schema compatível. Não reverter ledger, consentimentos ou entregas apagando eventos. Se dados incorretos foram gravados, executar reparação/reconciliação específica.

## Verificações

Imagem sem assinatura ou tag mutável bloqueada; service account mínima; NetworkPolicy efetiva; política de admission; recurso sem owner/runbook rejeitado. Cluster ou namespace não constitui tenant de negócio por si só.
