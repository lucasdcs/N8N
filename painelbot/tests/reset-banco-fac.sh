#!/bin/bash
# recria o banco de teste COM o FAC: base -> sql/01 -> 03_fac + 04_fac_menus (do whatsapp-ixc) -> sql/02. SEM_MENUS=1 pula o 04.
set -e
PBOT="${1:-$(cd "$(dirname "$0")/.." && pwd)}"
PGH="${PGH:-/tmp/pg}"; PGP="${PGP:-5499}"
P="psql -h "$PGH" -p "$PGP" -U ixc -q -v ON_ERROR_STOP=1"
$P -d postgres -c "DROP DATABASE IF EXISTS ixc" -c "CREATE DATABASE ixc" >/dev/null
$P -d ixc -f "$(dirname "$0")/base-bot-minima.sql"
$P -d ixc < "$PBOT/sql/01-mensagens-perguntas.sql" >/dev/null
$P -d ixc -f "$(dirname "$0")/fac-bot.sql" >/dev/null
[ "${SEM_MENUS:-}" = 1 ] || $P -d ixc -f "$(dirname "$0")/fac-menus-bot.sql" >/dev/null   # 0.6.1: 04_fac_menus do whatsapp-ixc 0.6.8
[ "${SEM_CONTATOS:-}" = 1 ] || $P -d ixc -f "$(dirname "$0")/fac-contatos-bot.sql" >/dev/null   # 0.6.3: 06_fac_contatos do whatsapp-ixc 0.6.12
$P -d ixc -v senha="'teste'" < "$PBOT/sql/02-usuario-painel.sql" >/dev/null
