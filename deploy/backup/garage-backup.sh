#!/usr/bin/env bash
# OB-26 — backup do PostgreSQL COM RESTAURAÇÃO ENSAIADA (`adr/ADR-014`).
#
# A ADR-014 registrou a contrapartida honesta da auto-hospedagem: com
# PostgreSQL na VPS, NÃO HÁ sequer a possibilidade de backup gerenciado. Ele
# passa a existir somente se for construído — e numa oficina o dado é o
# registro do que foi feito no carro de um cliente.
#
# ---------------------------------------------------------------------------
# POR QUE ESTE SCRIPT RESTAURA, E NÃO SÓ COPIA
#
# Backup nunca restaurado não é backup: é um arquivo sobre o qual se tem uma
# crença. A crença só vira fato no dia em que precisa — que é o pior dia
# possível para descobrir que o arquivo está truncado, que falta uma extensão,
# ou que o `pg_dump` vinha falhando em silêncio há semanas.
#
# Por isso o ensaio é parte do backup e não um passo opcional: ele restaura num
# banco descartável e CONFERE que as tabelas e as contagens bateram.
# ---------------------------------------------------------------------------
#
# ONDE O ARQUIVO VAI PARAR, e isto é decisão de quem opera:
#   Backup guardado SÓ na mesma VPS não é backup. Se o disco morrer, morrem os
#   dois. `DESTINO_REMOTO` existe para isso e, se estiver vazio, o script AVISA
#   em voz alta em vez de fingir que está tudo bem.
#
# Uso:
#   ./garage-backup.sh                 # backup + ensaio de restauração
#   ./garage-backup.sh --so-ensaio     # só ensaia o último backup existente
#
# Agendamento sugerido (ver 29_RUNBOOKS.md):
#   diário   — backup + ensaio
#   semanal  — conferir que o destino remoto recebeu

set -euo pipefail

DIR_BACKUP="${DIR_BACKUP:-/var/backups/garage}"
RETENCAO_DIAS="${RETENCAO_DIAS:-14}"
BANCO="${PGDATABASE:-garage}"
# Vazio de propósito: quem opera decide. Ver o aviso acima.
DESTINO_REMOTO="${DESTINO_REMOTO:-}"
ENSAIO_DB="garage_ensaio_$$"

log() { printf '%s  %s\n' "$(date -Is)" "$*"; }
morrer() { log "FALHA: $*"; exit 1; }

command -v pg_dump >/dev/null || morrer 'pg_dump nao encontrado'
command -v psql    >/dev/null || morrer 'psql nao encontrado'
mkdir -p "$DIR_BACKUP"

# ---------------------------------------------------------------------------
# 1. Backup
# ---------------------------------------------------------------------------
if [ "${1:-}" != '--so-ensaio' ]; then
  ARQUIVO="$DIR_BACKUP/garage-$(date +%Y%m%d-%H%M%S).dump"
  log "gerando $ARQUIVO"
  # Formato custom (-Fc): permite restauração seletiva e já vem comprimido.
  # --no-owner e --no-acl: o ensaio restaura com outro papel, e quebrar por
  # causa de dono seria falso negativo.
  pg_dump -d "$BANCO" -Fc --no-owner --no-acl -f "$ARQUIVO" \
    || morrer 'pg_dump falhou'

  TAM=$(stat -c%s "$ARQUIVO")
  # Um dump de schema vazio tem alguns KB. Abaixo disso, algo deu errado em
  # silencio — e um arquivo pequeno demais passaria despercebido por anos.
  [ "$TAM" -gt 4096 ] || morrer "dump pequeno demais ($TAM bytes): suspeite"
  log "dump gerado: $TAM bytes"
else
  ARQUIVO=$(ls -t "$DIR_BACKUP"/garage-*.dump 2>/dev/null | head -1) \
    || morrer 'nenhum backup para ensaiar'
  log "ensaiando o mais recente: $ARQUIVO"
fi

# ---------------------------------------------------------------------------
# 2. ENSAIO DE RESTAURAÇÃO — a parte que torna isto um backup
# ---------------------------------------------------------------------------
limpar_ensaio() {
  psql -d postgres -qc "DROP DATABASE IF EXISTS $ENSAIO_DB" >/dev/null 2>&1 || true
}
trap limpar_ensaio EXIT

log "restaurando em $ENSAIO_DB"
psql -d postgres -qc "CREATE DATABASE $ENSAIO_DB" >/dev/null \
  || morrer 'nao consegui criar o banco de ensaio'

# `pg_restore` devolve codigo != 0 por avisos benignos tambem. O que decide se
# a restauracao serviu sao as CONFERENCIAS abaixo, nao o codigo de saida — por
# isso o erro aqui e registrado e nao aborta.
if ! pg_restore -d "$ENSAIO_DB" --no-owner --no-acl "$ARQUIVO" 2>/tmp/restore.err; then
  log "pg_restore relatou avisos:"
  tail -5 /tmp/restore.err || true
fi

# Conferencia 1: as tabelas do nucleo existem?
ESPERADAS="conta cliente veiculo visita ordem_servico membership usuario sessao auditoria"
FALTANDO=''
for t in $ESPERADAS; do
  existe=$(psql -d "$ENSAIO_DB" -tAc \
    "SELECT count(*) FROM information_schema.tables WHERE table_name='$t'")
  [ "$existe" = '1' ] || FALTANDO="$FALTANDO $t"
done
[ -z "$FALTANDO" ] || morrer "tabelas ausentes na restauracao:$FALTANDO"

# Conferencia 2: as contagens batem com o banco de origem?
#
# Um dump que restaura o SCHEMA e perde as LINHAS passaria na conferencia 1.
# Esta e a que pega isso.
DIVERGENTES=''
for t in conta cliente veiculo visita ordem_servico; do
  origem=$(psql -d "$BANCO"    -tAc "SELECT count(*) FROM $t")
  copia=$( psql -d "$ENSAIO_DB" -tAc "SELECT count(*) FROM $t")
  [ "$origem" = "$copia" ] || DIVERGENTES="$DIVERGENTES $t(origem=$origem,copia=$copia)"
done
[ -z "$DIVERGENTES" ] || morrer "contagens divergentes:$DIVERGENTES"

# Conferencia 3: o RLS sobreviveu?
#
# Um backup que restaura os dados e PERDE as politicas devolveria um sistema
# sem isolamento entre contas, e nada avisaria. OB-27 vale para a copia
# tambem — restaurar sem FORCE e restaurar a protecao desligada.
SEM_FORCE=$(psql -d "$ENSAIO_DB" -tAc \
  "SELECT count(*) FROM pg_class WHERE relkind='r' AND relrowsecurity AND NOT relforcerowsecurity")
[ "$SEM_FORCE" = '0' ] || morrer "restauracao com $SEM_FORCE tabela(s) sem FORCE ROW LEVEL SECURITY"

POLITICAS=$(psql -d "$ENSAIO_DB" -tAc "SELECT count(*) FROM pg_policies")
[ "$POLITICAS" -ge 10 ] || morrer "so $POLITICAS politicas de RLS na restauracao: suspeite"

log "ensaio OK: tabelas, contagens e RLS conferidos ($POLITICAS politicas)"

# ---------------------------------------------------------------------------
# 3. Destino remoto
# ---------------------------------------------------------------------------
if [ -n "$DESTINO_REMOTO" ]; then
  log "enviando para $DESTINO_REMOTO"
  rsync -a "$ARQUIVO" "$DESTINO_REMOTO/" || morrer 'envio remoto falhou'
  log 'enviado'
else
  log 'AVISO: DESTINO_REMOTO vazio. O backup esta SO nesta VPS.'
  log '  Se o disco morrer, morrem os dois. Isto NAO cumpre OB-26.'
fi

# ---------------------------------------------------------------------------
# 4. Retenção
# ---------------------------------------------------------------------------
find "$DIR_BACKUP" -name 'garage-*.dump' -mtime +"$RETENCAO_DIAS" -delete
log "pronto. retencao: $RETENCAO_DIAS dias"
