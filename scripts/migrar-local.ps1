# Aplica TODAS as migrations numeradas ao D1 local, em ordem.
#
# Existe porque em 10/11/2026 a migration 0003_sessao.sql ficou para tras: as
# duas primeiras tinham sido aplicadas a mao, a terceira nasceu depois, e o
# login OIDC morreu com "no such table: sessao" — usuario criado, sessao nao.
# Aplicar uma por uma a mao nao escala com o numero de migrations.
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

$ErrorActionPreference = 'Stop'

$config = 'dist/server/wrangler.json'
if (-not (Test-Path $config)) {
    Write-Error "Nao encontrei $config. Rode 'npm run build' primeiro: e esse arquivo que declara o binding DB."
}

# Apenas arquivos numerados. O seed fica de fora por padrao porque e fixture,
# nao schema — A-02 de 36: a primeira prova nao migra dados reais.
$migrations = Get-ChildItem -Path 'drizzle' -Filter '*.sql' |
    Where-Object { $_.Name -match '^\d{4}_' } |
    Sort-Object Name

if ($migrations.Count -eq 0) {
    Write-Error 'Nenhuma migration numerada encontrada em drizzle/.'
}

foreach ($m in $migrations) {
    Write-Host "aplicando $($m.Name)..." -ForegroundColor Cyan
    # Migrations usam CREATE TABLE sem IF NOT EXISTS, entao reaplicar falha.
    # Isso e proposital: falha ruidosa e melhor que divergencia silenciosa de
    # schema. A saida abaixo distingue "ja aplicada" de erro de verdade.
    $saida = & npx wrangler d1 execute DB --local --persist-to .wrangler/state `
        --config $config --file="./drizzle/$($m.Name)" 2>&1 | Out-String

    if ($LASTEXITCODE -eq 0) {
        Write-Host "  ok" -ForegroundColor Green
    }
    elseif ($saida -match 'already exists') {
        Write-Host "  ja aplicada, seguindo" -ForegroundColor DarkGray
    }
    else {
        Write-Host $saida
        Write-Error "falhou em $($m.Name)"
    }
}

if ($ComSeed) {
    Write-Host 'aplicando seed_local_dev.sql...' -ForegroundColor Cyan
    & npx wrangler d1 execute DB --local --persist-to .wrangler/state `
        --config $config --file='./drizzle/seed_local_dev.sql' | Out-Null
    Write-Host '  ok' -ForegroundColor Green
}

Write-Host ''
Write-Host 'tabelas agora:' -ForegroundColor Cyan
& npx wrangler d1 execute DB --local --persist-to .wrangler/state `
    --config $config --command "SELECT name FROM sqlite_master WHERE type='table' ORDER BY name"
