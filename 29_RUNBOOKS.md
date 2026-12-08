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

## Implantar na VPS (`adr/ADR-015`) — procedimento, NÃO executado

Arquivos em `deploy/`. **Nada aqui foi aplicado por mim:** `AGENTS.md` diz que
este pacote não autoriza deploy. O que segue é o procedimento, na ordem em que
cada passo pode ser verificado antes do seguinte.

### ⚠ ONDE CADA COMANDO RODA

**Todo bloco abaixo roda DENTRO DA VPS, por SSH.** Nenhum deles funciona no
PowerShell do Windows: `grep`, `nginx`, `systemctl`, `certbot` e `psql` não
existem lá.

Aconteceu em 11/11/2026: os comandos do passo 0 foram colados no PowerShell e
responderam *"O termo 'grep' não é reconhecido"*. O erro foi de quem escreveu o
runbook sem marcar a fronteira, não de quem o seguiu.

Entre na VPS primeiro, e só então siga:

```powershell
# NO SEU WINDOWS — só esta linha:
ssh usuario@2.25.140.67
```

A partir daqui, o prompt é o da VPS (Linux). Se você vê `PS C:\...>`, **está no
lugar errado**.

Duas coisas que valem para toda a seção:
- Comandos com `sudo` pedem senha do servidor. Ela não passa por mim.
- Se algum passo falhar, **pare**. Nenhum passo depende de "tentar o próximo".

### Passo 0 — descobrir o que JÁ roda no servidor (faça isto primeiro)

A `2.25.140.67` hospeda outro projeto. O certificado observado lá é
`CN=ar-xr.bronks.ia.br`, e há algo servido em `/panel/` que **não foi
identificado com certeza**. Então:

```bash
# Lista TODOS os vhosts, raízes e portas que o nginx já serve
sudo nginx -T | grep -nE 'server_name|listen |root |proxy_pass' | less

# Alguém já reivindica o domínio do garage?
sudo nginx -T | grep -n 'garage.bronks.ia.br'      # esperado: nada

# O que responde em /panel/ ?
curl -sI https://127.0.0.1/panel/ --resolve ...    # ou leia a saída acima
```

#### Resultado do passo 0, executado em 11/11/2026

Rodado na `2.25.140.67` (`srv1709752`). Fatos, não suposições:

| Verificação | Resultado |
|---|---|
| Algum vhost declara `garage.bronks.ia.br`? | **Não.** Nenhuma colisão |
| Porta 8787 em uso? | **Não.** Ocupadas: 8088, 8099, 8090, 8080, 8443, 8777, 18000, 5005, 3000, 3002, 3010, 3100, 1880, 30080/82/83 |
| Existe `default_server`? | **Não** em nenhum bloco |
| Quantos vhosts já existem? | ~16 (ar-xr, auth, bianca, biancantunes, brasileirao2026, bronks, grafana.hacc, hacc, leao, ligas, marcenaria, maya + homolog, nodered.hacc, sdr, sistema3d, temvaga) |

**O mistério do `/panel/` está resolvido, e o do certificado junto.** Sem
`default_server`, o nginx usa o **primeiro bloco** para hostname que não casa.
O primeiro é o `ar-xr` (linha 203 da configuração concatenada). Então
`garage.bronks.ia.br` caía no `ar-xr` — daí o `CN=ar-xr.bronks.ia.br` e o
`302 → /panel/`. O `/panel/` é do `ar-xr`. Assim que o vhost do garage existir
com certificado próprio, isso se resolve sozinho.

Correção de registro: em 10/11 atribuí o certificado estranho inteiramente à
VPN. A VPN explicava o **emissor** (CA corporativa re-assinando); não explicava
o **nome**, que era real e eu deixei passar.

**Observação de operação, não de configuração:** as portas 30080–30083 são
faixa de NodePort — há Kubernetes nessa VPS. O doc `39` mantém Kubernetes fora
de escopo *para este projeto*. Mas deixa de ser verdade que o alvo seja "uma
VPS simples": ela hospeda dezesseis serviços, incluindo Grafana e Node-RED. O
custo operacional que a `adr/ADR-014` registrou como recaindo sobre uma pessoa
só é maior do que eu estimei quando a escrevi.

**Se algum vhost já declarar `garage.bronks.ia.br`, pare e me diga.** O
`deploy/nginx/garage.conf` foi escrito para ser aditivo — sem `default_server`,
sem diretiva global, sem `location` que capture outro domínio — mas aditivo por
construção não substitui conferir.

### Passo 0.5 — pré-requisitos, medidos em 11/11/2026

Na `2.25.140.67` (`srv1709752`):

| | Encontrado | Veredito |
|---|---|---|
| PostgreSQL | **16.15**, ativo | Serve. O schema e os 7 testes de RLS foram reexecutados contra um 16-alpine: idênticos ao 17 |
| Banco `garage` | não existe | Sem colisão |
| Node | **18.19.1** | **Serve para produção** — ver abaixo |
| certbot | 2.9.0 | Serve |
| Disco | 22 GB livres, 78% usado | Apertado. Confira o tamanho do primeiro dump antes de manter a retenção de 14 dias |
| Porta 8787 | livre (`ss`) | Serve |

**Sobre o Node 18.19.1:** o `package.json` pede `>=22.13.0`, e eu teria
repetido isso como impedimento. **Não é.** Verificado nessa versão exata:
`getSetCookie`, `structuredClone`, `crypto.subtle` e `Request`/`Response`
existem. Falta só `node:sqlite`, que é usado pelo **duplo de teste** e não
roda em produção.

**Mesmo assim, suba para o Node 22 LTS.** O motivo não é funcional: o Node 18
está em fim de vida desde abril de 2025, sem correções de segurança — num
processo exposto à internet que trata autenticação. É postura, e a distinção
entre "não funciona" e "não deveria" precisa ficar clara.

```bash
curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash -
sudo apt-get install -y nodejs
node --version      # v22.x
```

### Passo 1 — usuário do banco com o papel certo

```bash
sudo -u postgres psql -c "CREATE USER garage_app LOGIN PASSWORD '...';"
sudo -u postgres psql -d garage -f drizzle/pg/0001_core_f01.sql
```

**`garage_app` NÃO pode ser dono da tabela nem superusuário.** O PostgreSQL
ignora o RLS para superusuário e, sem `FORCE`, para o dono — conectar assim
deixa a política escrita no esquema e **inativa**, com todos os testes verdes.
É a armadilha de OB-27, e `tests/rls-postgres.test.mjs` (PG-02) a demonstra.

Confira na própria VPS, antes de seguir:

```sql
SELECT count(*) FROM pg_class
 WHERE relkind='r' AND relrowsecurity AND NOT relforcerowsecurity;   -- 0
SELECT rolsuper FROM pg_roles WHERE rolname='garage_app';            -- f
```

#### OB-31 e menor privilégio — verificado na VPS em 16/11/2026

**O `postgresql.conf` mente.** Ele diz `listen_addresses = 'localhost'`, mas o
valor efetivo é `*`, vindo do `postgresql.auto.conf` — gravado por um
`ALTER SYSTEM` e que vence o arquivo principal em silêncio. Confira sempre com:

```bash
sudo -u postgres psql -c "SELECT setting, sourcefile FROM pg_settings WHERE name='listen_addresses';"
```

O bind aberto **é necessário**: pods do k3s (Zitadel, Esquadro) conectam pela
bridge `10.42.0.1`. Restringi-lo para `localhost` derrubaria esses serviços, e
listar `10.42.0.1` explicitamente arrisca o boot (a bridge nasce com o k3s, e
se o PostgreSQL subir antes, não sobe).

Por isso o OB-31 é atendido em **duas camadas, não pelo bind**:

| Camada | Estado verificado |
|---|---|
| ufw | 5432 fora da lista de permitidos; confirmado por fora que não responde |
| `pg_hba.conf` | Sem `0.0.0.0/0`; pods restritos a banco e usuário nominais; `scram-sha-256` |

**`garage_app` preso ao banco `garage`.** Por padrão `CONNECT` é de `PUBLIC`,
então `REVOKE ... FROM garage_app` não faz nada — e revogar de `PUBLIC`
quebraria outros projetos. A restrição vai no `pg_hba.conf`, **antes** da
linha genérica `host all all 127.0.0.1/32` (primeira regra que casa vence):

```
host    garage          garage_app      127.0.0.1/32            scram-sha-256
host    all             garage_app      all                     reject
```

Depois de editar, **sempre**:

```bash
sudo -u postgres psql -tAc "SELECT line_number, error FROM pg_hba_file_rules WHERE error IS NOT NULL;"
sudo -u postgres psql -c "SELECT pg_reload_conf();"
```

A primeira consulta importa: reload com linha inválida mantém a configuração
antiga **em silêncio**. Prova de que vale:

```bash
psql -h 127.0.0.1 -U garage_app -d zitadel -c 'select 1'   # rejects, antes da senha
```

### Passo 2 — ambiente

```bash
sudo mkdir -p /etc/garage
sudo install -o root -g garage -m 0640 deploy/garage.env.exemplo /etc/garage/garage.env
sudo nano /etc/garage/garage.env     # preencher; NENHUM valor passa por mim
```

Comece com `CORE_F01_ENABLED=0`. P3 pede implantação atrás de flag, e **ligar é
um ato separado de implantar**.

### Passo 3 — processo

```bash
sudo cp deploy/systemd/garage.service /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now garage
journalctl -u garage -n 20
```

O banner diz, em uma linha, o que está ligado. Flag silenciosa vira incidente
de madrugada.

### Passo 4 — nginx, em duas etapas

**Não habilite o bloco HTTPS antes de o certificado existir** — sem os arquivos
do certbot, o nginx recusa carregar e você derruba o que já estava no ar.

**São dois arquivos, e nenhum exige edição à mão.** Até 14/11/2026 este passo
pedia para comentar o bloco 443 do `garage.conf` — frágil, e a fragilidade era
minha. Separar resolveu.

```bash
# 4a. só HTTP, para o desafio do certbot
sudo mkdir -p /var/www/certbot
sudo cp deploy/nginx/garage-http.conf /etc/nginx/sites-available/garage
sudo ln -sf /etc/nginx/sites-available/garage /etc/nginx/sites-enabled/garage
sudo nginx -t && sudo systemctl reload nginx

# 4b. certificado (OB-30)
sudo certbot certonly --webroot -w /var/www/certbot   -d garage.bronks.ia.br -d www.garage.bronks.ia.br

# 4c. troca para o arquivo completo, com o bloco 443
sudo cp deploy/nginx/garage.conf /etc/nginx/sites-available/garage
sudo nginx -t && sudo systemctl reload nginx
```

**Se o `nginx -t` falhar, NÃO recarregue** — e se recarregar por engano, o
nginx recusa aplicar e mantém a configuração antiga no ar. Foi o que
aconteceu em 14/11/2026 com `ssl_prefer_server_ciphers duplicate`: o reload
falhou e as dezesseis vhosts continuaram servindo. O teste existe para isso.

**Depois de cada `reload`, confirme que o vizinho continua vivo:**

```bash
curl -sI https://ar-xr.bronks.ia.br | head -1
```

### Passo 5 — OIDC (OB-36)

No console do Google, o `redirect_uri` autorizado precisa ser **idêntico** a:

```
https://www.garage.bronks.ia.br/v1/auth/callback/google
```

IP nu não serve: o cookie `__Host-` exige `Secure`.

### Passo 6 — backup, e só então ligar a flag

```bash
sudo cp deploy/backup/garage-backup.sh /usr/local/bin/
sudo DESTINO_REMOTO=... /usr/local/bin/garage-backup.sh
```

O script **restaura o backup num banco descartável e confere** tabelas,
contagens e as políticas de RLS. Backup nunca restaurado não é backup: é um
arquivo sobre o qual se tem uma crença.

Com `DESTINO_REMOTO` vazio ele avisa em voz alta — backup guardado só na mesma
VPS não cumpre OB-26: se o disco morrer, morrem os dois.

### Passo 7 — ligar a flag

Só depois dos passos 1 a 6 conferidos:

```bash
sudo sed -i 's/^CORE_F01_ENABLED=0/CORE_F01_ENABLED=1/' /etc/garage/garage.env
sudo sed -i 's/^CORE_SESSAO_ATIVA=0/CORE_SESSAO_ATIVA=1/' /etc/garage/garage.env
sudo systemctl restart garage
```

**Rollback:** voltar as duas para `0` e reiniciar. `/v1/*` passa a responder
404 `CORE_DISABLED` e a tela legada volta a gravar no navegador — nunca os dois
gravando (A-01 de `36`, `adr/ADR-008`).

## Atualizar a VPS com migration nova — `updateClient` (`adr/ADR-016`)

Procedimento para a migration `drizzle/pg/0003_cliente_revisao_e_retrato.sql`.
**Estado: executado em 30/11/2026.** O ensaio da tela passou; o rollback desta versão não foi ensaiado (ver `adr/ADR-016`, seção P3). Os comandos rodam **na VPS** (`ssh garage-vps`), não no PowerShell.

```bash
# 1. Backup ANTES. Sem destino fora da VPS (OB-26), ele protege do erro de
#    migration, não da perda da máquina.
sudo /usr/local/bin/garage-backup.sh   # instalado no Passo 6

# 2. Código novo.
cd /opt/garage && sudo -u garage git pull --ff-only

# 3. Migration como superusuário. Com FORCE RLS, outro papel veria zero
#    linhas no backfill; a própria migration falha nesse caso, em vez de
#    concluir sem preencher.
sudo -u postgres psql -d garage -v ON_ERROR_STOP=1 \
  -f /opt/garage/drizzle/pg/0003_cliente_revisao_e_retrato.sql

# 4. Conferência: nenhuma visita sem retrato, RLS ainda com FORCE.
sudo -u postgres psql -d garage -tAc \
  "SELECT count(*) FROM visita WHERE cliente_nome IS NULL"            # espera 0
sudo -u postgres psql -d garage -tAc \
  "SELECT count(*) FROM pg_class WHERE relkind='r' AND relrowsecurity AND NOT relforcerowsecurity"  # espera 0

# 5. Reiniciar e conferir.
sudo systemctl restart garage && systemctl is-active garage
```

**P3, ensaio real:** na tela, abrir uma entrada nova escolhendo um cliente já
criado nesta sessão e mudar o telefone. Conferir:
- `SELECT revisao FROM cliente` subiu;
- a visita antiga manteve o telefone antigo em `cliente_telefone`;
- `auditoria` tem `cliente.atualizar`.

**Rollback:** `git checkout` do commit anterior e `systemctl restart garage`.
As colunas novas são aditivas e o código antigo não as lê, então o schema não
precisa ser revertido. Se for preciso reverter mesmo assim:
`ALTER TABLE cliente DROP COLUMN revisao; ALTER TABLE visita DROP COLUMN cliente_nome, DROP COLUMN cliente_telefone;`.
Isso perde os retratos gravados depois da migration.

**Ao voltar para a versão atual depois de um rollback**, rode o preenchimento de novo. O código antigo abre visitas sem retrato:

```bash
cd /opt/garage && sudo git checkout main && sudo git pull --ff-only
sudo -u postgres psql -d garage -c "UPDATE visita v SET cliente_nome = c.nome, cliente_telefone = c.telefone FROM cliente c WHERE c.id = v.cliente_id AND v.cliente_nome IS NULL"
sudo -u postgres psql -d garage -tAc "SELECT count(*) FROM visita WHERE cliente_nome IS NULL"   # espera 0
sudo systemctl restart garage && sleep 2 && systemctl is-active garage && git log --oneline -1
```

Rollback para `706463b` ensaiado em 30/11/2026: `active`, 401 sem sessão, tela detectando o servidor.

## Atualizar a VPS — km na visita e recepção lendo o servidor (`adr/ADR-017`)

Migration `drizzle/pg/0004_km_na_visita.sql`. **Estado: proposto, NÃO executado.** Os comandos rodam **na VPS** (`ssh garage-vps`).

```bash
sudo /usr/local/bin/garage-backup.sh
cd /opt/garage && sudo git pull --ff-only && git log --oneline -1

# Superusuário: com FORCE RLS, outro papel veria zero linhas na trava e no
# preenchimento. A migration falha em voz alta nesse caso, e também se algum
# veículo tiver mais de uma visita (o preenchimento inventaria passado).
sudo -u postgres psql -d garage -v ON_ERROR_STOP=1 -f /opt/garage/drizzle/pg/0004_km_na_visita.sql

sudo -u postgres psql -d garage -tAc "SELECT count(*) FROM visita WHERE km_entrada IS NULL"   # espera 0
sudo systemctl restart garage && sleep 2 && systemctl is-active garage
```

**P3, ensaio na tela** (Ctrl+F5, selo em DADOS NO SERVIDOR):
1. Recarregar a página: a lista da recepção mostra as OS do servidor, e "Clientes cadastrados" não é mais 0.
2. Encerrar a visita anterior do carro, porque a FR-003 não deixa uma placa ter duas visitas ativas. A tela ainda não tem esse botão para registros do servidor; o fechamento é outra fatia. Use as rotas reais, com sessão e auditoria, nunca um UPDATE no banco. No console do navegador (F12), na aba do app, troque o número da OS:

   ```js
   const os = (await (await fetch('/v1/work-orders-list', {headers: {'X-Tenant-Id': 'conta-bronks'}})).json()).items.find(o => o.number === 'OFI2026000NN');
   const h = {'X-Tenant-Id': 'conta-bronks', 'Content-Type': 'application/json'};
   await fetch(`/v1/work-orders/${os.id}/commands`, {method: 'POST', headers: {...h, 'If-Match': os.etag, 'Idempotency-Key': crypto.randomUUID()}, body: JSON.stringify({command: 'CancelOrder', reason: 'ensaio P3 ADR-017'})});
   (await fetch(`/v1/visits/${os.visitId}/close`, {method: 'POST', headers: h})).json();   // espera closed: true
   ```
3. **+ Receber veículo** → escolher o cliente → em "Usar veículo já cadastrado", escolher o carro → os campos travam, menos a km → gravar com outra km.
4. Conferir que `SELECT placa, km_entrada FROM visita ORDER BY entrada_servidor` mostra a km de cada entrada, e que `SELECT count(*) FROM veiculo` **não** subiu.

**Rollback:** `git checkout 0703d84 && systemctl restart garage`. A coluna é aditiva. Visitas abertas durante o rollback ficam sem `km_entrada`. Ao voltar, rode `UPDATE visita v SET km_entrada = ve.km FROM veiculo ve WHERE ve.id = v.veiculo_id AND v.km_entrada IS NULL`. É seguro porque o código antigo cria veículo novo a cada entrada, e a km dele é a daquela entrada.

## Atualizar a VPS — ciclo da OS na tela e entrega declarada (`adr/ADR-018`)

Migration `drizzle/pg/0005_entrega_declarada.sql`. **Estado: proposto, NÃO executado.** Os comandos rodam **na VPS** (`ssh garage-vps`).

```bash
sudo /usr/local/bin/garage-backup.sh
cd /opt/garage && sudo git pull --ff-only && git log --oneline -1
sudo -u postgres psql -d garage -v ON_ERROR_STOP=1 -f /opt/garage/drizzle/pg/0005_entrega_declarada.sql
sudo -u postgres psql -d garage -tAc "SELECT count(*) FROM ordem_servico WHERE status='delivered' AND entrega_sem_saldo_verificado=0"   # espera 0
sudo systemctl restart garage && sleep 2 && systemctl is-active garage
```

**P3, ensaio na tela** (Ctrl+F5, selo em DADOS NO SERVIDOR). Abra uma OS do servidor em **Abrir OS**:
1. **Confirmar reparo**: a situação passa a mostrar "Reparo confirmado em…".
2. Abra a OS de novo. Em **Liberar entrega**, tente sem marcar a declaração de pagamento: a tela recusa. Marque os três itens do checklist, a declaração e quem retirou, e libere.
3. O aviso deve dizer "Visita encerrada: o veículo saiu do pátio" (ou quantas OS ainda seguram a visita).
4. Na VPS:

```bash
sudo -u postgres psql -d garage -c "SELECT numero, status, entregue_a, entrega_sem_saldo_verificado, entrega_sem_segregacao FROM ordem_servico ORDER BY criado_em DESC LIMIT 3"
sudo -u postgres psql -d garage -c "SELECT acao FROM auditoria ORDER BY instante DESC LIMIT 4"
```

O esperado é a OS com `delivered`, `entregue_a` preenchido e as duas marcas em `1`, e na auditoria `os.entregar` e `os.entregar.sem_segregacao`, **sem** o nome de quem retirou.

**Rollback:** `git checkout 9788fbb && systemctl restart garage`. As colunas são aditivas. **Atenção:** o código antigo entrega sem a declaração e grava `entrega_sem_saldo_verificado = 0`, o que é falso. Ao voltar, rode `UPDATE ordem_servico SET entrega_sem_saldo_verificado = 1 WHERE status = 'delivered'`. É verdade para toda entrega já feita, porque nenhuma verificou saldo.

## Atualizar a VPS — pátio lendo o servidor (`adr/ADR-019`)

**Sem migration.** **Estado: proposto, NÃO executado.** Na VPS (`ssh garage-vps`):

```bash
cd /opt/garage && sudo git pull --ff-only && git log --oneline -1
sudo systemctl restart garage && sleep 2 && systemctl is-active garage
```

**P3, ensaio na tela** (Ctrl+F5, selo em DADOS NO SERVIDOR):
1. **Pátio da oficina** dentro do sistema: o rótulo diz "dados do servidor", aparecem só os carros com visita aberta, com o nome completo, e "Aguardando aprovação" e "Em serviço" dizem "Sem dados no servidor".
2. **Abrir painel separado**: o selo diz "PAINEL · DADOS NO SERVIDOR", e o cartão mostra **só o primeiro nome**. Busque pelo sobrenome: nada deve aparecer.
3. Entregue a OS de um carro pela recepção. Em até 60 s, o carro sai do painel separado (no pátio embutido, ao reabrir a tela).
4. Numa janela anônima, abra `/patio.html` sem entrar: o selo diz "DADOS LOCAIS · ENTRAR" e aparecem os carros de demonstração.
5. Confira os carros no pátio contra o banco:

```bash
sudo -u postgres psql -d garage -c "SELECT v.id, ve.placa FROM visita v JOIN veiculo ve ON ve.id = v.veiculo_id AND ve.conta_id = v.conta_id WHERE v.encerrada_em IS NULL"
```

As placas devem ser as mesmas do pátio.

**Rollback:** `git checkout 9844a64 && systemctl restart garage`. Nada a desfazer no banco.

### Correção de 08/12/2026: a migration da ADR-018 não tinha sido aplicada

A VPS foi de `37f1933` direto para `4ab35ed`. Antes de qualquer ensaio, aplique a `0005` da seção da ADR-018 (backup, `psql -1 ... -f drizzle/pg/0005_entrega_declarada.sql`, conferência esperando 0, restart). **Regra daqui em diante: todo P3 começa colando a saída de `git log --oneline -1` da VPS.**
