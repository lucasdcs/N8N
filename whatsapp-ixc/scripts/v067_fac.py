#!/usr/bin/env python3
"""whatsapp-ixc 0.6.7, 0.6.8 e 0.6.12 - gera n8n/07_FAC_Atendimento_WhatsApp.json a partir de fontes/07_FAC_Atendimento/.
Uso: python3 scripts/v067_fac.py <pasta whatsapp-ixc>   (le fontes/, escreve n8n/)"""
import json, os, sys, uuid
raiz = sys.argv[1] if len(sys.argv) > 1 else '.'
fx = os.path.join(raiz, 'fontes', '07_FAC_Atendimento')
ler = lambda n: open(os.path.join(fx, n), encoding='utf-8').read()
PG = {'postgres': {'name': 'Postgres IXC State'}}
WAHA = {'httpHeaderAuth': {'id': 'wahaApiKey01', 'name': 'WAHA API'}}
D = "$('FAC: Decidir').first().json"
nodes, pos = [], {}
def add(nome, tipo, ver, params, x, y, cred=None, **extra):
    n = {'parameters': params, 'name': nome, 'type': tipo, 'typeVersion': ver, 'position': [x, y]}
    if cred: n['credentials'] = cred
    n.update(extra); nodes.append(n)
code = lambda nome, fonte, x, y: add(nome, 'n8n-nodes-base.code', 2, {'jsCode': ler(fonte)}, x, y)
def pg(nome, query, repl, x, y, **extra):
    o = {'queryReplacement': repl} if repl else {}
    add(nome, 'n8n-nodes-base.postgres', 2.6, {'operation': 'executeQuery', 'query': query, 'options': o}, x, y, PG, **extra)
def http(nome, url, body, x, y, timeout, **extra):
    add(nome, 'n8n-nodes-base.httpRequest', 4.2, {'method': 'POST', 'url': url, 'sendHeaders': True,
        'headerParameters': {'parameters': [{'name': 'Content-Type', 'value': 'application/json'}]},
        'sendBody': True, 'specifyBody': 'json', 'jsonBody': body, 'options': {'timeout': timeout},
        'authentication': 'genericCredentialType', 'genericAuthType': 'httpHeaderAuth'}, x, y, WAHA, **extra)
def cond(esq, dir_, op='equals', tipo='string'):
    return {'id': str(uuid.uuid5(uuid.NAMESPACE_DNS, 'fac' + esq + str(dir_))), 'leftValue': esq, 'rightValue': dir_, 'operator': {'type': tipo, 'operation': op}}
opts = {'caseSensitive': True, 'leftValue': '', 'typeValidation': 'loose'}

add('Webhook FAC (conversas privadas)', 'n8n-nodes-base.webhook', 2, {'httpMethod': 'POST', 'path': 'fac-whatsapp', 'responseMode': 'onReceived', 'options': {}}, 0, 300, webhookId='fac-whatsapp')
code('FAC: Normalizar', 'FAC_Normalizar.js', 260, 300)
pg('FAC: Carregar', ler('FAC_Carregar.sql'), '={{ $json.fone }}', 520, 300)
code('FAC: Decidir', 'FAC_Decidir.js', 780, 300)
rotas = ['cmd', 'texto', 'arquivo', 'registrar']
add('FAC: Rotear', 'n8n-nodes-base.switch', 3.2, {'rules': {'values': [
    {'conditions': {'options': opts, 'conditions': [cond('={{ $json.rota }}', r)], 'combinator': 'and'}, 'renameOutput': True, 'outputKey': r} for r in rotas]}, 'options': {}}, 1040, 300)
pg('FAC: Executar', '={{ $json.sql }}', '={{ $json.params }}', 1300, 80, alwaysOutputData=True)
http('FAC: Enviar Texto', "={{ " + D + ".waha_url }}/api/sendText",
     "={{ JSON.stringify({ session: " + D + ".waha_session, chatId: " + D + ".chatId, text: " + D + ".texto, linkPreview: false }) }}", 1560, 200, 30000, onError='continueRegularOutput')
pg('FAC: Buscar PDF', "SELECT replace(encode(arquivo, 'base64'), E'\\n', '') AS b64, arquivo_nome AS nome, arquivo_tipo AS tipo FROM ixc.fac_artigos WHERE id = $1::int",
   "={{ " + D + ".artigo_id }}", 1300, 420, alwaysOutputData=True)
code('FAC: Montar Arquivo', 'FAC_Montar_Arquivo.js', 1560, 420)
http('FAC: Enviar Arquivo', "={{ " + D + ".waha_url + $json.endpoint }}", "={{ $json.corpo }}", 1820, 420, 90000, onError='continueRegularOutput')
code('FAC: Conferir Envio', 'FAC_Conferir_Envio.js', 2080, 420)
add('FAC: PDF falhou?', 'n8n-nodes-base.if', 2, {'conditions': {'options': opts, 'conditions': [
    {'id': str(uuid.uuid5(uuid.NAMESPACE_DNS, 'fac-falhou')), 'leftValue': '={{ $json.falhou }}', 'rightValue': '', 'operator': {'type': 'boolean', 'operation': 'true', 'singleValue': True}}], 'combinator': 'and'}, 'options': {}}, 2340, 420)
code('FAC: Montar Log', 'FAC_Montar_Log.js', 2600, 300)
pg('FAC: Registrar', "INSERT INTO ixc.fac_log (fone, artigo_id, status, motivo, pergunta) VALUES (NULLIF($1, ''), NULLIF($2, '')::int, $3, NULLIF($4, ''), NULLIF(left($5, 200), ''))",
   "={{ [$json.fone, String($json.artigo_id || ''), $json.status, $json.motivo, $json.pergunta] }}", 2860, 300, alwaysOutputData=True)
# 0.6.12: contatos do item, depois da resposta registrada
code('FAC: Montar Contatos', 'FAC_Montar_Contatos.js', 3120, 300)
http('FAC: Enviar Contatos', "={{ " + D + ".waha_url + $json.endpoint }}", "={{ $json.corpo }}", 3380, 300, 30000, onError='continueRegularOutput')
code('FAC: Conferir Contatos', 'FAC_Conferir_Contatos.js', 3640, 300)
http('FAC: Contatos em Texto', "={{ " + D + ".waha_url }}/api/sendText", "={{ $json.corpo }}", 3900, 200, 30000, onError='continueRegularOutput')
pg('FAC: Registrar Falha Contatos', next(n for n in nodes if n['name'] == 'FAC: Registrar')['parameters']['query'],
   "={{ [$json.fone, String($json.artigo_id || ''), $json.status, $json.motivo, $json.pergunta] }}", 3900, 420)

L = lambda *a: {'main': [[{'node': n, 'type': 'main', 'index': 0} for n in a]]}
conn = {
  'Webhook FAC (conversas privadas)': L('FAC: Normalizar'), 'FAC: Normalizar': L('FAC: Carregar'), 'FAC: Carregar': L('FAC: Decidir'), 'FAC: Decidir': L('FAC: Rotear'),
  'FAC: Rotear': {'main': [[{'node': 'FAC: Executar', 'type': 'main', 'index': 0}], [{'node': 'FAC: Enviar Texto', 'type': 'main', 'index': 0}],
                           [{'node': 'FAC: Buscar PDF', 'type': 'main', 'index': 0}], [{'node': 'FAC: Montar Log', 'type': 'main', 'index': 0}]]},
  'FAC: Executar': L('FAC: Enviar Texto'), 'FAC: Enviar Texto': L('FAC: Montar Log'),
  'FAC: Buscar PDF': L('FAC: Montar Arquivo'), 'FAC: Montar Arquivo': L('FAC: Enviar Arquivo'), 'FAC: Enviar Arquivo': L('FAC: Conferir Envio'), 'FAC: Conferir Envio': L('FAC: PDF falhou?'),
  'FAC: PDF falhou?': {'main': [[{'node': 'FAC: Enviar Texto', 'type': 'main', 'index': 0}], [{'node': 'FAC: Montar Log', 'type': 'main', 'index': 0}]]},
  'FAC: Montar Log': L('FAC: Registrar'),
  'FAC: Registrar': L('FAC: Montar Contatos'), 'FAC: Montar Contatos': L('FAC: Enviar Contatos'), 'FAC: Enviar Contatos': L('FAC: Conferir Contatos'),
  'FAC: Conferir Contatos': L('FAC: Contatos em Texto', 'FAC: Registrar Falha Contatos'),
}
wf = {'name': 'WhatsApp - FAC atendimento no particular (WAHA)', 'nodes': nodes, 'connections': conn, 'settings': {'executionOrder': 'v1'}, 'active': False}
os.makedirs(os.path.join(raiz, 'n8n'), exist_ok=True)
saida = os.path.join(raiz, 'n8n', '07_FAC_Atendimento_WhatsApp.json')
json.dump(wf, open(saida, 'w', encoding='utf-8'), ensure_ascii=False, indent=2)
print('gerado', saida, len(nodes), 'nos')
