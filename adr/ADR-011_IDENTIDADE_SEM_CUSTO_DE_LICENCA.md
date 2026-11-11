# ADR-011 — Auth.js auto-hospedado, sessão em banco e membership no servidor

Status: **PROPOSTO.** Responde Q1, delegada ao agente pelo responsável em 09/11/2026 com a restrição explícita "tem que ser gratuita". Substitui o gate de identidade da hospedagem atual (D-10, AUD-10). Não é aprovação de gate.

Data: 09/11/2026. Relaciona-se a ADR-010, D-10, L-03, FR-001, NFR-012 e à decisão aberta nº 4 de `31`.

## Contexto

Hoje a identidade é o valor cru do cabeçalho `oai-authenticated-user-id`, lido em `app/chatgpt-auth.ts` e em `lib/olp-vault.mjs`. Não há validação de assinatura, emissor, audiência ou expiração. `23_SEGURANCA_PRIVACIDADE.md` determina que o novo ingress remova esses cabeçalhos; F01-T03 exige que a identidade venha apenas de token validado.

Restrição do responsável: **sem custo de licença ou de assinatura**. Isso elimina, de saída, todo IdP cobrado por usuário ativo.

## Decisão

**1. Auth.js v5 (NextAuth), auto-hospedado dentro da aplicação.** Licença MIT, sem teto de usuários, sem cobrança por usuário ativo, hoje e depois.

**2. A credencial vem de OIDC externo, não de senha própria.** Google como provedor inicial (sem custo) e link por e-mail como alternativa. **O sistema não armazena senha.** Isso remove hashing, política de senha, reset e vazamento de credencial do escopo do projeto.

**3. Sessão com estado, em PostgreSQL — não JWT apátrida.** O cookie carrega um identificador opaco, `httpOnly`, `Secure`, `SameSite=Lax`. A sessão é uma linha no banco decidido por ADR-010.

**4. Revogação é `DELETE` na linha de sessão, com efeito imediato.** Este é o motivo central da escolha 3: JWT apátrida não revoga sem lista de bloqueio, e Q1 pergunta explicitamente como a revogação funciona. Revogar membership tem efeito igualmente imediato, porque papel e escopo são resolvidos a cada requisição.

**5. Ator, tenant, filial e papéis são resolvidos no servidor, a cada requisição, a partir do PostgreSQL.** Nunca de cabeçalho, nunca de claim do cookie, nunca de `actorId`/`tenantId` enviados pelo cliente. O cookie prova *quem*; o banco decide *o que pode*.

**6. O ingress remove todos os cabeçalhos `oai-*` recebidos do cliente**, antes de qualquer rota. Vale mesmo depois de `app/chatgpt-auth.ts` sair de uso.

### Mapeamento dos usuários existentes

**Não há migração de usuários. Cada pessoa se cadastra de novo e recadastra sua chave de API.**

Fundamento: os únicos "usuários" que existem hoje são valores de `owner_id` em `integration_secrets`, e esses valores vêm do cabeçalho forjável. Importá-los seria importar vínculos de procedência incerta — exatamente o que D-10 põe em dúvida. Não há e-mail armazenado para casar com a conta nova; o e-mail também vinha por cabeçalho, e também não é prova.

O custo é baixo e conhecido: são poucos registros, e o recadastro da chave leva um minuto por pessoa. Isto **substitui** a obrigação OB-01 de ADR-010 (migrar `integration_secrets`): não se migra, descarta-se a tabela depois que todos recadastrarem.

## Fundamento da escolha

| Opção | Custo real | Por que não foi escolhida |
|---|---|---|
| **Auth.js auto-hospedado** | **zero, permanente** | **escolhida** |
| Keycloak, Zitadel, Authentik, Ory | software grátis, **servidor 24/7 pago** | "grátis" é a licença, não a conta. Keycloak sozinho pede ~1 GB de RAM dedicada |
| Supabase Auth (plano grátis) | grátis até o teto | Tentador porque traz PostgreSQL junto. Descartado: o plano grátis **pausa por inatividade** e tem teto de armazenamento. Pausa num sistema que guarda registro de dinheiro é armadilha operacional, e o custo aparece exatamente quando a oficina cresce |
| Cloudflare Access (grátis ≤ 50 usuários) | grátis até 50 | Encaixa no deploy atual e o JWT assinado corrige D-10 de verdade. Descartado por dois motivos: teto que reaparece como custo, e **não traz modelo de membership** — filial e papéis continuariam a ser construídos por nós, só que com a identidade presa à Cloudflare |
| JWT apátrida sem sessão em banco | zero | **Não revoga.** Reprova no requisito explícito de Q1 |

## Onde "gratuito" tem limite — dito sem maquiagem

A decisão entrega **mecanismo de identidade sem custo de licença nem por usuário, para sempre**. Ela **não** torna o sistema inteiro gratuito. Continuam a custar, e nenhum deles é decidido aqui:

- **Hospedar a aplicação.** Fora do escopo desta ADR; depende de Q5.
- **Hospedar o PostgreSQL de ADR-010.** Há planos grátis (Neon, Supabase) com limites reais de armazenamento e de pausa por inatividade. Para dados de oficina em produção, o plano grátis é ensaio, não operação.
- **Enviar e-mail do link mágico.** Exige remetente; há faixas grátis. Se não houver, o login fica só com Google, e **toda pessoa da oficina precisa de conta Google** — consequência a confirmar com quem opera.

Se Q5 responder que não haverá orçamento algum para banco de dados, **ADR-010 e esta ADR precisam ser reabertas juntas**, porque sessão em banco e autoridade em PostgreSQL dependem de um banco operado de verdade.

## Consequências e obrigações

| ID | Obrigação | Onde fecha |
|---|---|---|
| OB-05 | Tabelas `user`, `account`, `session`, `tenant`, `filial`, `membership` em PostgreSQL, com papel por membership, não por usuário | G03, G07 |
| OB-06 | Ingress remove todo cabeçalho `oai-*` de entrada; teste F01-T03 prova com cabeçalho forjado | G04 |
| OB-07 | Teste que prove revogação imediata: sessão apagada → próxima requisição rejeitada, sem janela de cache | G07 |
| OB-08 | Teste que prove que `actorId` e `tenantId` enviados pelo cliente são ignorados (F01-T02) | G07 |
| OB-09 | Runbook de recadastro das chaves de API e descarte de `integration_secrets` | G09 |

## Nota de 11/11/2026 — Zitadel visto, avaliado e NÃO adotado

Ao inspecionar a VPS para a `adr/ADR-015`, apareceu um provedor de identidade
próprio já em operação: `auth.bronks.ia.br`, servindo Zitadel em
`127.0.0.1:30082`. Isso atende, em tese, o gatilho que esta ADR escreveu — "se
toda pessoa da oficina precisar de conta no provedor escolhido não servir na
prática".

**Avaliado e descartado, por falta de requisito.** `AGENTS.md`: *"não implantar
[...] apenas porque constam deste pacote. Justificar com requisito, ADR,
operação e teste."* Disponibilidade não é justificativa.

| | Google (em uso) | Zitadel |
|---|---|---|
| Estado | Exercitado ponta a ponta: login real, sessão em banco, membership resolvido | Nunca exercitado com este sistema |
| Indisponibilidade | Do provedor | **Do responsável**, que já opera dezesseis serviços nessa VPS |
| Requisito que resolveria | — | Nenhum relatado |

Trocar um caminho de autenticação verificado por outro não exercitado, para
resolver um problema que ninguém relatou, é churn e não melhoria.

**Volta à mesa quando qualquer um ocorrer:** alguém da oficina não tiver ou não
quiser conta Google (o gatilho literal acima); houver decisão declarada de que
o login não deve passar pelo Google, por privacidade; ou o Zitadel já for o
provedor dos demais sistemas e manter dois passar a pesar na operação.

Nada no mecanismo mudaria: Auth.js, OIDC, sessão com estado e revogação
imediata seguem valendo. Mudaria o `issuer` — uma variável de ambiente.

## O que esta ADR não decide

Hospedagem, região e orçamento (Q5). Se a oficina terá login por Google, por e-mail, ou ambos — é escolha de quem opera, não de arquitetura. Política de autorização remota do cliente final (decisão nº 5 de `31`); esta ADR trata de quem trabalha na oficina, não do cliente que autoriza orçamento à distância.
