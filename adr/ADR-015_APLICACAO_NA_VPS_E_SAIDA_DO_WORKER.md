# ADR-015 — A aplicação acompanha o banco: servidor Node na VPS, Worker descontinuado

Status: **PROPOSTO.** Decide o que `adr/ADR-014` deixou explicitamente em aberto: *"Onde a aplicação roda. Portar o Worker para a VPS é decisão separada."* **Não altera** `ADR-011` (identidade), `ADR-012` (visita/OS) nem `ADR-014` (PostgreSQL e RLS).

Data: 11/11/2026. Decisão do responsável, informado do que se perde. Relaciona-se a D-10, `adr/ADR-008`, OB-30 a OB-32.

## Contexto

Com a `ADR-014`, o banco passou para a VPS. Restava escolher entre deixar a aplicação no Cloudflare falando com o Postgres pela internet, ou movê-la junto. **O responsável escolheu mover junto.**

Antes de escrever esta ADR, medi o que de fato prende a aplicação à plataforma. O resultado mudou o tamanho da decisão.

### O que foi medido neste commit

| Fato | Evidência |
|---|---|
| O núcleo não usa nada do Cloudflare | `lib/core/` usa só `crypto.randomUUID`, `crypto.subtle`, `crypto.getRandomValues` — globais no Node 20+. Zero KV, R2, Durable Objects, `caches`, `waitUntil` |
| A camada Next/vinext não carrega a aplicação | **`app/page.tsx` tem três linhas e só faz `redirect("/index.html")`.** A aplicação real é a SPA em `public/` |
| O binding de conectores não é usado pelo sistema | `runWithConnectorBinding` aparece **só** em `worker/index.ts`, para repassar ao handler do vinext. Nem o núcleo nem os cinco handlers de `/api/*` o tocam |
| Os handlers de `/api/*` tratam `env` como saco de propriedades | `env.OLP_API_KEY`, `env.TECRMI_*`, `env.VISION_MODEL`, etc. Em Node isso é `process.env` |
| Só `olp-vault` usa `env.DB` | É o cofre legado, origem de D-10, que a `ADR-011` já decidiu descartar |

**Conclusão da medição: a camada que não atravessa é a que não faz nada.** O vinext existe para servir um redirecionamento que o nginx faz com uma linha.

## Decisão

**1. A aplicação passa a rodar na VPS, em processo Node, atrás de nginx.** O Worker do Cloudflare é descontinuado como alvo de produção.

**2. O nginx serve `public/` como estático e termina o TLS.** A SPA é HTML e módulos ES; não precisa de runtime.

**3. Um servidor Node responde `/v1/*` e `/api/*`.** Ele traduz `IncomingMessage` → `Request` e `Response` → `ServerResponse`, e entrega ao mesmo `criarRoteadorCore` que já existe, sem alterá-lo.

**4. `vinext`, `app/`, `components/` e o aparato de conectores saem do caminho de produção.** Não os apago nesta ADR — apagar é irreversível e a decisão de remover código é separada de parar de usá-lo.

**5. `env` vira `process.env`.** Os cinco handlers de `/api/*` continuam recebendo um objeto com as mesmas chaves; muda a origem, não a forma.

## O que se perde, dito sem rodeio

| Perda | Peso |
|---|---|
| **Conectores de app do ChatGPT** | Real, mas não usada: nada no sistema chama o binding |
| **Rede de borda e cache global** | Uma oficina atende de uma cidade; latência de borda não é o problema dela |
| **Escala automática e DDoS da plataforma** | Passa a ser uma VPS única, sem SLA. Já registrado como R-30 na `ADR-014` |
| **Deploy por `wrangler deploy`** | Passa a exigir processo próprio. GitOps segue adiado (`39`) |

## O que se GANHA em segurança, e não é pouco

A hospedagem atual injeta `oai-authenticated-user-id`, e `lib/olp-vault.mjs` o trata como prova de identidade **sem validar nada** — é a divergência **D-10**, a mais grave do inventário, e a razão de `R-23` existir (ela está publicada em repositório público).

**Saindo dessa hospedagem, a fonte do cabeçalho deixa de existir.** D-10 não é mitigada por controle: ela perde o sujeito. O roteador do núcleo já descarta cabeçalhos `oai-*` (OB-06), então o núcleo nunca dependeu disso; quem dependia era o cofre legado, que a `ADR-011` descarta.

Somando à `ADR-014`: o isolamento entre contas ganha RLS, e a identidade perde o cabeçalho forjável. As duas maiores dívidas de segurança do inventário saem juntas.

## Alternativa descartada

**Aplicação no Cloudflare, banco na VPS.** Descartada, mas é a opção honesta se a operação da VPS se mostrar cara demais. Ela mantém borda e escala, e evita operar um processo Node — mas põe cada consulta do núcleo atravessando a internet pública, com latência de ida e volta por consulta num repositório que faz várias por requisição, e exige expor o PostgreSQL para fora, **contradizendo OB-31**. A combinação de latência e porta aberta é pior do que a perda de borda.

## O que precisa ser construído

| ID | Obrigação | Onde fecha |
|---|---|---|
| OB-33 | Adaptador `node:http` ↔ `Request`/`Response`, com teste cobrindo método, cabeçalhos, corpo, status e **múltiplos `Set-Cookie`** — o login emite dois, e um adaptador ingênuo colapsa em um | G07 |
| OB-34 | Entrada única de produção que monta o pool PostgreSQL, resolve `process.env` e encerra limpo em `SIGTERM`, devolvendo conexões | G15 |
| OB-35 | nginx servindo `public/`, terminando TLS e repassando `/v1/` e `/api/`. **Cabeçalhos `oai-*` recebidos do cliente descartados na borda**, por cinto e suspensório sobre OB-06 | G15 |
| OB-36 | `OIDC_REDIRECT_URI` apontando para o domínio real; o cookie `__Host-` exige `Secure`, e IP nu não serve (reforça OB-30) | G15 |
| OB-37 | Processo supervisionado, que reinicia sozinho e sobe no boot | G15 |

## Gatilho de reabertura

Reabrir quando: operar o processo Node se mostrar custoso demais para uma pessoa; a oficina passar a atender de mais de uma região com latência sentida; houver necessidade real de conector de app do ChatGPT; ou um incidente de disponibilidade mostrar que a VPS única não basta.

## O que esta ADR NÃO decide

- nginx *versus* outro servidor; systemd *versus* contêiner. Escolha de quem opera.
- Como o código chega à VPS. GitOps segue adiado por `39`.
- Apagar `vinext`, `app/` e `components/`. Parar de usar não é apagar.
- Onde ficam fotos e GLBs. Continuam fora do banco, ainda indecidido.
- **Nada aqui autoriza deploy.** Autoriza construir o que a lista acima descreve.
