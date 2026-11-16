# Sobe um PostgreSQL LOCAL e EFEMERO para rodar o caminho da `adr/ADR-014`.
#
# Existe pelo mesmo motivo de `migrar-local.ps1`: em 10/11/2026 a migration
# 0003 ficou para tras porque o procedimento morava na cabeca de alguem, e o
# login OIDC morreu com "no such table: sessao". Procedimento que se repete e
# procedimento que vira script, senao volta como defeito.
#
# Uso, a partir da raiz do projeto:
#   .\scripts\pg-local.ps1                # sobe, aplica o schema e diz como usar
#   .\scripts\pg-local.ps1 -ComTestes     # idem, e roda a suite em modo pg
#   .\scripts\pg-local.ps1 -Recriar       # joga fora e recria do zero
#   .\scripts\pg-local.ps1 -Remover       # so remove
#
# ESTE BANCO NAO E PRODUCAO e nao deve ser apontado para ela. Ele:
#   - escuta SO em 127.0.0.1 (OB-31: banco nao exposto a internet);
#   - usa senha descartavel, que nao protege nada e nao deve proteger;
#   - e apagado com `-Remover` sem cerimonia.

param(
    [int]$Porta = 0,
    [switch]$ComTestes,
    [switch]$Recriar,
    [switch]$Remover
)

# NAO usar $ErrorActionPreference = 'Stop' aqui.
#
# No Windows PowerShell 5.1, redirecionar stderr de executavel nativo embrulha
# cada linha num ErrorRecord (NativeCommandError). Com 'Stop', isso ENCERRA o
# script antes de qualquer verificacao de saida — foi o que derrubou a primeira
# versao de migrar-local.ps1. O controle aqui e por $LASTEXITCODE.
$ErrorActionPreference = 'Continue'

$Nome = 'garage-pg-teste'
$Imagem = 'postgres:17-alpine'
$Banco = 'garage'
# Nao e segredo: e rotulo de banco descartavel que so escuta em 127.0.0.1.
$SenhaLocal = 'teste-local-descartavel'
$DirSchema = 'drizzle/pg'

function Test-PortaLivre([int]$p) {
    $ouvindo = docker ps --format '{{.Ports}}' 2>$null | Select-String -SimpleMatch ":$p->"
    if ($ouvindo) { return $false }
    try {
        $c = New-Object Net.Sockets.TcpClient
        $c.Connect('127.0.0.1', $p)
        $c.Close()
        return $false
    } catch {
        return $true
    }
}

# --- remocao -----------------------------------------------------------------
if ($Remover) {
    docker rm -f $Nome 2>$null | Out-Null
    Write-Host "conteiner $Nome removido." -ForegroundColor Cyan
    exit 0
}

# --- pre-requisitos ----------------------------------------------------------
docker version --format '{{.Server.Version}}' 2>$null | Out-Null
if ($LASTEXITCODE -ne 0) {
    Write-Host 'Docker nao esta respondendo. Suba o Docker Desktop e tente de novo.' -ForegroundColor Red
    exit 1
}
if (-not (Test-Path $DirSchema)) {
    Write-Host "Nao achei $DirSchema. Rode a partir da raiz do projeto." -ForegroundColor Red
    exit 1
}
# TODAS as migrations numeradas, em ordem. Aplicar so a primeira faria o banco
# local divergir do de producao sem aviso.
$Migrations = Get-ChildItem -Path $DirSchema -Filter '*.sql' |
    Where-Object { $_.Name -match '^\d{4}_' } | Sort-Object Name

# --- porta -------------------------------------------------------------------
# 5432 e 5433 costumam estar ocupadas por outros projetos nesta maquina; por
# isso a busca comeca em 5434 e nao assume nada.
if ($Porta -eq 0) {
    $Porta = 5434
    while (-not (Test-PortaLivre $Porta) -and $Porta -lt 5460) { $Porta++ }
    if ($Porta -ge 5460) {
        Write-Host 'Nenhuma porta livre entre 5434 e 5459.' -ForegroundColor Red
        exit 1
    }
}

# --- conteiner ---------------------------------------------------------------
$existe = docker ps -a --format '{{.Names}}' 2>$null | Select-String -SimpleMatch $Nome
if ($existe -and $Recriar) {
    docker rm -f $Nome 2>$null | Out-Null
    $existe = $null
}

if ($existe) {
    docker start $Nome 2>$null | Out-Null
    Write-Host "conteiner $Nome reaproveitado." -ForegroundColor DarkGray
    $portaAtual = (docker port $Nome 5432/tcp 2>$null) -replace '.*:', ''
    if ($portaAtual) { $Porta = [int]$portaAtual }
} else {
    Write-Host "subindo $Imagem em 127.0.0.1:$Porta ..." -ForegroundColor Cyan
    docker run -d --name $Nome `
        -e "POSTGRES_PASSWORD=$SenhaLocal" -e "POSTGRES_DB=$Banco" `
        -p "127.0.0.1:${Porta}:5432" $Imagem 2>&1 | Out-Null
    if ($LASTEXITCODE -ne 0) {
        Write-Host 'falhou ao subir o conteiner.' -ForegroundColor Red
        exit 1
    }
}

# --- espera o banco aceitar conexao -----------------------------------------
$pronto = $false
foreach ($i in 1..30) {
    docker exec $Nome pg_isready -U postgres -q 2>$null
    if ($LASTEXITCODE -eq 0) { $pronto = $true; break }
    Start-Sleep -Milliseconds 700
}
if (-not $pronto) {
    Write-Host 'o banco nao ficou pronto a tempo.' -ForegroundColor Red
    docker logs --tail 20 $Nome
    exit 1
}

# --- schema ------------------------------------------------------------------
# Reaplicar e caso ESPERADO: o conteiner pode ser reaproveitado entre rodadas.
# `CREATE TABLE` sem IF NOT EXISTS e de proposito (falha ruidosa e melhor que
# divergencia silenciosa), entao "already exists" aqui nao e erro.
foreach ($m in $Migrations) {
    docker cp $m.FullName "${Nome}:/tmp/$($m.Name)" 2>&1 | Out-Null
    $saida = docker exec $Nome psql -U postgres -d $Banco -v ON_ERROR_STOP=1 -f "/tmp/$($m.Name)" 2>&1 | Out-String
    if ($LASTEXITCODE -eq 0) {
        Write-Host "  $($m.Name) aplicada" -ForegroundColor Green
    } elseif ($saida -match 'already exists') {
        Write-Host "  $($m.Name) ja estava aplicada, seguindo" -ForegroundColor DarkGray
    } else {
        Write-Host $saida
        Write-Host "falhou em $($m.Name)." -ForegroundColor Red
        exit 1
    }
}

# --- conferencia do RLS ------------------------------------------------------
# Nao e enfeite: um schema que sobe sem FORCE deixa o RLS escrito e INATIVO
# para o dono da tabela, e todos os testes passariam com a protecao desligada.
# E a armadilha de OB-27, conferida toda vez que este script roda.
$semForce = docker exec $Nome psql -U postgres -d $Banco -tAc `
    "SELECT count(*) FROM pg_class WHERE relkind='r' AND relrowsecurity AND NOT relforcerowsecurity" 2>$null
if ($semForce -and $semForce.Trim() -ne '0') {
    Write-Host "  AVISO: $($semForce.Trim()) tabela(s) com RLS ligado e FORCE DESLIGADO." -ForegroundColor Red
    Write-Host '  O RLS nao se aplica ao dono da tabela assim. Ver OB-27.' -ForegroundColor Red
}

$url = "postgres://postgres:$SenhaLocal@127.0.0.1:$Porta/$Banco"

Write-Host ''
Write-Host "  banco pronto em 127.0.0.1:$Porta (so loopback)" -ForegroundColor Cyan
Write-Host '  para rodar a suite no caminho PostgreSQL:' -ForegroundColor Cyan
Write-Host "    `$env:GARAGE_MOTOR='pg'; `$env:GARAGE_PG_URL='$url'" -ForegroundColor Gray
Write-Host '    node --test tests/*.test.mjs' -ForegroundColor Gray
Write-Host "  para remover:  .\scripts\pg-local.ps1 -Remover" -ForegroundColor DarkGray
Write-Host ''

if ($ComTestes) {
    $env:GARAGE_MOTOR = 'pg'
    $env:GARAGE_PG_URL = $url
    Write-Host 'rodando a suite em modo pg...' -ForegroundColor Cyan
    node --test (Get-ChildItem tests/*.test.mjs | ForEach-Object { $_.FullName })
    $codigo = $LASTEXITCODE
    Remove-Item Env:GARAGE_MOTOR, Env:GARAGE_PG_URL -ErrorAction SilentlyContinue
    exit $codigo
}
