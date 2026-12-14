#!/bin/sh
# Teste do FAC no SERVIDOR DE TESTE (mexe em dados; so existe o container pbot-pg-teste no teste).
# Antes de cada envio, clicar em "Listen for test event" no no do webhook do WF 07.
#   sh fac_teste.sh eu "fac status"     mensagem sua, na conversa com voce mesmo
#   sh fac_teste.sh msg "manual"        mensagem de um numero ficticio de fora (5541999990000)
#   sh fac_teste.sh liberados           mostra os numeros liberados
#   sh fac_teste.sh vencer              envelhece o menu aberto em 11 minutos
#   sh fac_teste.sh submenu             cria um menu de teste "inicio" que abre o menu Equipamentos
#   sh fac_teste.sh limpar              apaga o menu de teste, a sessao e o numero ficticio
URL=${URL:-http://localhost:5678/webhook-test/fac-whatsapp}
EU=5541900000001
FORA=5541999990000
sql() { docker exec -i pbot-pg-teste psql -U ixc -d ixc -v ON_ERROR_STOP=1 -P pager=off -c "$1"; }

envia() {  # $1 = eu|msg  $2 = texto
  corpo=$(python3 -I -c '
import json, sys, time
quem, texto, eu, fora = sys.argv[1:5]
p = {"id": "t%d" % time.time(), "body": texto}
if quem == "eu": p.update({"from": eu + "@c.us", "to": eu + "@c.us", "fromMe": True})
else: p.update({"from": fora + "@c.us", "fromMe": False})
print(json.dumps({"event": "message.any", "session": "teste", "me": {"id": eu + "@c.us"}, "payload": p}))
' "$1" "$2" "$EU" "$FORA") || exit 1
  cod=$(curl -s -m 20 -o /dev/null -w '%{http_code}' -X POST "$URL" -H 'Content-Type: application/json' -d "$corpo")
  case "$cod" in
    200) echo "enviado: \"$2\"  -> veja a execucao no n8n (no FAC: Decidir)" ;;
    404) echo "404: clique em 'Listen for test event' e repita"; exit 1 ;;
    *)   echo "falhou (HTTP $cod) em $URL"; exit 1 ;;
  esac
}

case "$1" in
  eu|msg) [ -n "$2" ] || { echo "falta o texto"; exit 1; }; envia "$1" "$2" ;;
  liberados) sql "SELECT fone, nome FROM ixc.fac_liberados ORDER BY criado_em" ;;
  vencer) sql "UPDATE ixc.fac_sessao SET criado = now() - interval '11 minutes'" ;;
  submenu)
    sql "WITH m AS (INSERT INTO ixc.fac_menus (nome, gatilhos, gatilhos_norm, texto, criado_por) VALUES ('Teste submenu', ARRAY['inicio'], ARRAY['inicio'], 'Menu de teste:', 'fac_teste') RETURNING id)
         INSERT INTO ixc.fac_opcoes (menu_id, ordem, submenu_id) SELECT m.id, 1, x.id FROM m, ixc.fac_menus x WHERE x.nome = 'Equipamentos'" ;;
  limpar)
    sql "DELETE FROM ixc.fac_menus WHERE criado_por = 'fac_teste'"
    sql "DELETE FROM ixc.fac_sessao"
    sql "DELETE FROM ixc.fac_liberados WHERE ixc.fac_chave(fone) = ixc.fac_chave('$FORA')" ;;
  *) sed -n '2,10p' "$0" ;;
esac
