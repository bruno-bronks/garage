# Aplica TODAS as migrations numeradas ao D1 local, em ordem.
#
# Existe porque em 10/11/2026 a migration 0003_sessao.sql ficou para tras: as
# duas primeiras tinham sido aplicadas a mao, a terceira nasceu depois, e o
# login OIDC morreu com "no such table: sessao" — usuario criado, sessao nao.
#
# Uso, a partir da raiz do projeto:
#   .\scripts\migrar-local.ps1
#   .\scripts\migrar-local.ps1 -ComSeed      # tambem aplica o seed de dev
#
# Exige `npm run build` antes, pelo menos uma vez: o wrangler precisa do
# dist/server/wrangler.json, que e onde o binding DB esta declarado.

param(
    [switch]$ComSeed
)

# NAO usar $ErrorActionPreference = 'Stop' aqui.
#
# No Windows PowerShell 5.1, redirecionar stderr de um executavel nativo com
# `2>&1` embrulha cada linha num ErrorRecord (NativeCommandError). Com
# ErrorActionPreference='Stop', isso ENCERRA o script antes de qualquer
# verificacao de saida — foi o que aconteceu na primeira versao deste arquivo:
# o wrangler dizia "table conta already exists", que e o caso esperado de
# reaplicacao, e o script morria em vez de seguir. O controle de erro aqui e
# feito por $LASTEXITCODE, que e o que de fato reflete o resultado do wrangler.
$ErrorActionPreference = 'Continue'

$config = 'dist/server/wrangler.json'
if (-not (Test-Path $config)) {
    Write-Host "Nao encontrei $config. Rode 'npm run build' primeiro: e esse arquivo que declara o binding DB." -ForegroundColor Red
    exit 1
}

function Invoke-Migration {
    param([string]$Arquivo)

    $saida = & npx wrangler d1 execute DB --local --persist-to .wrangler/state `
        --config $config --file="./drizzle/$Arquivo" 2>&1 | Out-String
    return [pscustomobject]@{ Codigo = $LASTEXITCODE; Saida = $saida }
}

# Apenas arquivos numerados. O seed fica de fora por padrao porque e fixture,
# nao schema — A-02 de 36: a primeira prova nao migra dados reais.
$migrations = Get-ChildItem -Path 'drizzle' -Filter '*.sql' |
    Where-Object { $_.Name -match '^\d{4}_' } |
    Sort-Object Name

if ($migrations.Count -eq 0) {
    Write-Host 'Nenhuma migration numerada encontrada em drizzle/.' -ForegroundColor Red
    exit 1
}

$aplicadas = 0
$puladas = 0

foreach ($m in $migrations) {
    Write-Host "aplicando $($m.Name)..." -ForegroundColor Cyan
    $r = Invoke-Migration -Arquivo $m.Name

    if ($r.Codigo -eq 0) {
        Write-Host '  ok' -ForegroundColor Green
        $aplicadas++
    }
    # Migrations usam CREATE TABLE sem IF NOT EXISTS de proposito: falha
    # ruidosa e melhor que divergencia silenciosa de schema. Reaplicar uma ja
    # aplicada e caso esperado, nao erro.
    elseif ($r.Saida -match 'already exists') {
        Write-Host '  ja aplicada, seguindo' -ForegroundColor DarkGray
        $puladas++
    }
    else {
        Write-Host $r.Saida
        Write-Host "falhou em $($m.Name)" -ForegroundColor Red
        exit 1
    }
}

if ($ComSeed) {
    Write-Host 'aplicando seed_local_dev.sql...' -ForegroundColor Cyan
    # O seed usa INSERT OR IGNORE, entao reaplicar e inofensivo.
    $r = Invoke-Migration -Arquivo 'seed_local_dev.sql'
    if ($r.Codigo -eq 0) {
        Write-Host '  ok' -ForegroundColor Green
    }
    else {
        Write-Host $r.Saida
        Write-Host 'falhou no seed' -ForegroundColor Red
        exit 1
    }
}

Write-Host ''
Write-Host "resumo: $aplicadas aplicada(s), $puladas ja existente(s)" -ForegroundColor Cyan
Write-Host 'tabelas agora:' -ForegroundColor Cyan
& npx wrangler d1 execute DB --local --persist-to .wrangler/state `
    --config $config --command "SELECT name FROM sqlite_master WHERE type='table' ORDER BY name"
