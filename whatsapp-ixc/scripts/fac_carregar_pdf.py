#!/usr/bin/env python3
# Gera o SQL que grava um PDF em ixc.fac_artigos (enquanto o Painel do Bot 0.6.0 nao tem o upload).
# Uso:  python3 fac_carregar_pdf.py "TP-Link AC20" "/caminho/manual.pdf" > /tmp/fac_pdf.sql
#       docker exec -i n8n-compose-postgres-ixc-1 psql -U ixc -d ixc -v ON_ERROR_STOP=1 < /tmp/fac_pdf.sql
import base64, os, re, sys
if len(sys.argv) != 3:
    sys.exit('uso: fac_carregar_pdf.py "<titulo do item>" <arquivo.pdf>')
titulo, caminho = sys.argv[1], sys.argv[2]
dados = open(caminho, 'rb').read()
if not dados.startswith(b'%PDF'):
    sys.exit('nao parece um PDF: ' + caminho)
if len(dados) > 12 * 1024 * 1024:
    sys.exit('PDF maior que 12 MB: reduza antes de gravar')
nome = os.path.basename(caminho)
nome = re.sub(r'[^\w .\-]', '', nome, flags=re.UNICODE).strip() or 'manual.pdf'   # so letras, digitos, espaco, . _ -
lit = lambda s: "'" + s.replace("'", "''") + "'"
print("UPDATE ixc.fac_artigos SET arquivo = decode('%s', 'base64'), arquivo_nome = %s, arquivo_tipo = 'application/pdf', atualizado = now(), atualizado_por = 'script'" % (base64.b64encode(dados).decode(), lit(nome)))
print("WHERE titulo = %s;" % lit(titulo))
print("SELECT id, titulo, arquivo_nome, length(arquivo) AS bytes FROM ixc.fac_artigos WHERE titulo = %s;" % lit(titulo))
