#!/usr/bin/env bash
# Liga o FAC (WF 07) no simulador ja instalado em /opt/ixc-simulador. SOMENTE no servidor de TESTE, como root:
#   bash instalar-fac.sh
# Faz: aplica o 04_fac_menus.sql e o 06_fac_contatos.sql no pbot-pg-teste, atualiza o simulador para 0.3.0 (guarda os arquivos antigos),
# recria o container e importa no n8n de teste SO o workflow "[SIM] ... FAC" (publicar pela tela). Nao mexe nos [SIM] 01-04.
# Pode rodar de novo.
set -euo pipefail
AQUI="$(cd "$(dirname "$0")" && pwd)"
DIR="${DIR_SIM:-/opt/ixc-simulador}"
PG="${PG_CONTAINER:-pbot-pg-teste}"
PORTA="${PORTA:-3999}"
ok() { echo "  ✔ $*"; }
falha() { echo "  ✘ $*" >&2; exit 1; }

echo "FAC no simulador 0.3.0"
[ "$(id -u)" = 0 ] || falha "rode como root (su -)"
if [ "${FORCAR:-}" != 1 ]; then
  [ "$(hostname)" != glpi ] || falha "este e o servidor de PRODUCAO (hostname glpi). So no teste."
  [[ " $(hostname -I) " == *" 10.120.100.54 "* ]] || falha "nao e o 10.120.100.54 (servidor de teste)"
fi
[ -f "$DIR/.env" ] && [ -f "$DIR/servidor.js" ] || falha "simulador nao encontrado em $DIR"
[ "$(docker inspect -f '{{.State.Running}}' "$PG" 2>/dev/null)" = true ] || falha "container $PG parado ou inexistente"
ok "servidor de teste, simulador em $DIR"

# 1. banco de teste
docker exec -i "$PG" psql -U ixc -d ixc -q -v ON_ERROR_STOP=1 < "$AQUI/04_fac_menus.sql"
docker exec -i "$PG" psql -U ixc -d ixc -q -v ON_ERROR_STOP=1 < "$AQUI/05_ativ_confirmacao.sql"
docker exec -i "$PG" psql -U ixc -d ixc -q -v ON_ERROR_STOP=1 < "$AQUI/06_fac_contatos.sql"
R="$(docker exec "$PG" psql -U ixc -d ixc -Atc "SELECT (SELECT count(*) FROM ixc.fac_menus) || ' menu(s), ' || (SELECT count(*) FROM ixc.fac_artigos WHERE ativo) || ' item(ns), ' || (SELECT count(*) FROM ixc.fac_artigos WHERE arquivo IS NOT NULL) || ' com PDF'")"
ok "banco: $R"

# 2. arquivos do simulador (copia de seguranca so na primeira vez)
if [ ! -d "$DIR/antes-0.3.0" ]; then
  mkdir -p "$DIR/antes-0.3.0/public"
  cp "$DIR/servidor.js" "$DIR/package.json" "$DIR/antes-0.3.0/"
  cp "$DIR/public/app.js" "$DIR/public/index.html" "$DIR/antes-0.3.0/public/"
fi
cp "$AQUI/arquivos/servidor.js" "$AQUI/arquivos/package.json" "$DIR/"
cp "$AQUI/arquivos/public/app.js" "$AQUI/arquivos/public/index.html" "$DIR/public/"
ok "arquivos atualizados (os antigos em $DIR/antes-0.3.0)"

# 3. container
N8N="${N8N_CONTAINER:-$(docker ps --format '{{.Names}}' | grep -E 'n8n' | grep -vE 'postgres|runner|worker|redis|simulador' | sed -n 1p || true)}"
[ -n "$N8N" ] || falha "nao achei o container do n8n (use N8N_CONTAINER=nome)"
REDE="$(docker inspect -f '{{range $k, $v := .NetworkSettings.Networks}}{{$k}} {{end}}' "$N8N" | awk '{print $1}')"
docker build -q -t ixc-simulador:0.3.0 "$DIR" >/dev/null
docker rm -f ixc-simulador >/dev/null 2>&1 || true
docker run -d --name ixc-simulador --restart unless-stopped --network "$REDE" -p "$PORTA:3999" \
  -v ixc_simulador_dados:/dados --env-file "$DIR/.env" ixc-simulador:0.3.0 >/dev/null
for i in $(seq 1 20); do curl -fs "http://127.0.0.1:$PORTA/saude" >/dev/null 2>&1 && break; sleep 1; done
curl -fs "http://127.0.0.1:$PORTA/saude" | grep -q '0\.3\.0' || { docker logs --tail 20 ixc-simulador; falha "simulador 0.3.0 nao respondeu"; }
ok "container ixc-simulador 0.3.0 no ar (porta $PORTA)"

# 4. workflow [SIM] do FAC
docker cp "$AQUI/SIM_07_FAC_Atendimento.json" "$N8N:/tmp/sim-wf07.json"
docker exec -u 0 "$N8N" chmod 644 /tmp/sim-wf07.json
docker exec -u node "$N8N" n8n import:workflow --input=/tmp/sim-wf07.json 2>&1 | grep -viE 'deprecat|^\s*$' | tail -2 | sed 's/^/    /' || true
docker exec -u 0 "$N8N" rm -f /tmp/sim-wf07.json
ok "workflow [SIM] FAC importado (despublicado)"
echo
echo "FALTA UM PASSO: no n8n de TESTE, abra \"[SIM] WhatsApp - FAC atendimento no particular (WAHA)\" e clique em Publish (so este)."
echo
echo "Tela: http://10.120.100.54:$PORTA/  (usuario sim; senha: cat $DIR/.senha — nao cole no chat)"
