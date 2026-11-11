# 29 — Runbooks operacionais propostos

> **Acrescentado em 10/11/2026 — rodar o núcleo F-01 localmente.** Verificado nesta data numa máquina Windows, com `npm run dev` devolvendo `200` em `/v1/me/tenants` contra D1 real.
>
> **`npm run build` + wrangler NÃO serve para exercitar o modo de desenvolvimento.** O build de produção compila `import.meta.env.DEV` como `false` — conferível no bundle, onde a chamada aparece literalmente como `criarResolvedorDeIdentidade({dev:!1, …})`. Logo `CORE_DEV_ACTOR` **nunca** autentica por esse caminho, e a resposta será `401` por mais que a variável seja passada. Isso é o desenho funcionando: identidade de desenvolvimento não deve existir em artefato compilado. Use `npm run dev`.
>
> Sequência que funciona, a partir da raiz do projeto:
>
> 1. `npm run install:ci` (uma vez).
> 2. `npm run build` (uma vez, para gerar `dist/server/wrangler.json`, que é o config que o wrangler precisa; sem `--config` apontando para ele, o wrangler não encontra o binding `DB`).
> 3. Aplicar as migrations ao D1 local:
>    `npx wrangler d1 execute DB --local --persist-to .wrangler/state --config dist/server/wrangler.json --file=./drizzle/0001_core_f01.sql` — repetir para `0002_idempotencia.sql` e, para ter dados, `seed_local_dev.sql`.
> 4. Criar `.dev.vars` na raiz com `CORE_F01_ENABLED=1` e `CORE_DEV_ACTOR=user-dev-gestor`. **Sem BOM:** `Out-File -Encoding utf8` no PowerShell 5.1 grava UTF-8 com marca de ordem de byte, e a primeira chave vira `﻿CORE_F01_ENABLED`, que não é reconhecida. Use `-Encoding ascii` ou um editor que grave sem BOM.
> 5. `npm run dev`. A primeira execução leva cerca de um minuto otimizando dependências. O log confirma `Using secrets defined in .dev.vars`.
> 6. `Invoke-RestMethod -Uri http://localhost:5173/v1/me/tenants`.
>
> Diagnóstico por código de resposta: **404** = `CORE_F01_ENABLED` não chegou, ou `env.DB` ausente; **401** = flag presente mas sem identidade — esperado em build de produção, ver acima; **200** = tudo no lugar.
>
> Se `npm run build` falhar com `EPERM` ao remover `dist`, há `workerd` segurando os arquivos: `Get-Process workerd | Stop-Process -Force`. Ctrl+C no terminal do wrangler muitas vezes não basta, porque o `workerd` é processo filho e sobrevive ao sinal.
>
> O hash deste arquivo em `MANIFESTO_DOCUMENTAL.md` refere-se à distribuição original; revisões posteriores estão no histórico git.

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

## Rodar o caminho PostgreSQL localmente (`adr/ADR-014`)

Acrescentado em 11/11/2026, junto com `scripts/pg-local.ps1`.

```powershell
.\scripts\pg-local.ps1              # sobe, aplica o schema, imprime a URL
.\scripts\pg-local.ps1 -ComTestes   # idem, e roda a suite em modo pg
.\scripts\pg-local.ps1 -Remover     # apaga o conteiner
```

O script existe pelo mesmo motivo de `migrar-local.ps1`: em 10/11/2026 a
migration `0003` ficou para tras porque o procedimento morava na cabeca de
alguem, e o login OIDC morreu com `no such table: sessao`. Procedimento que se
repete vira script, senao volta como defeito.

Tres coisas que ele faz e que valem saber:

- **Escolhe a porta.** 5432 e 5433 costumam estar ocupadas por outros projetos
  nesta maquina; a busca comeca em 5434.
- **Escuta so em `127.0.0.1`** (OB-31). Banco de teste com porta aberta e a
  mesma classe de erro que OB-31 existe para impedir na VPS.
- **Confere `FORCE ROW LEVEL SECURITY` toda vez.** Nao e enfeite: sem o FORCE o
  RLS fica escrito e INATIVO para o dono da tabela, e os testes passariam com a
  protecao desligada. E a armadilha de OB-27, verificada a cada execucao.

Sem o banco de pe, os 14 testes de PostgreSQL **pulam** — nao sao aprovados.
`node --test` conta `skipped` separado de `pass`.
