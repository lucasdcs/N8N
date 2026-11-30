#!/usr/bin/env python3
"""
Apps Script falso para o teste do bloco 2: imita o doGet do Codigo.gs
(302 para outro endereço, como o Google faz, e {ok, itens} ou {ok:false, erro}).
  CATALOGO=/caminho/catalogo.json FOTOS=/caminho/fotos python3 tests/apps-script-falso.py
O catalogo.json e as fotos NÃO vão para o repositório (dados comerciais).
Modo em /tmp/fake_mode: normal | alterado | menos | vazio | html.
Autor: SCDell
"""
import json, os, sys, urllib.parse
from http.server import ThreadingHTTPServer, BaseHTTPRequestHandler
BASE='http://127.0.0.1:8099'
SENHA='senha-de-teste-123'
CAT=json.load(open(os.environ['CATALOGO']))['itens']
FOTOS=os.environ['FOTOS']
CONT={}
def modo(): 
    try: return open('/tmp/fake_mode').read().strip()
    except: return 'normal'
def itens():
    out=[]
    for i,it in enumerate(CAT):
        it=dict(it)
        f=it.get('foto','')
        it['foto']= BASE+'/img/'+f.split('/')[-1] if f else ''
        out.append(it)
    m=modo()
    if m=='menos': out=out[:70]
    if m=='alterado':
        out[0]=dict(out[0]); out[0]['nome']='NOME ALTERADO'; out[0]['precos']={'semPlano':'Incluso no plano','comPlano':None,'parcelado':10.5,'locacao':0}
    out.append({'codigo':'','nome':'linha sem codigo'})
    out.append(dict(out[1]))  # codigo repetido
    out.append({'codigo':'X404','nome':'Foto quebrada','foto':BASE+'/img/naoexiste.jpg','precos':{}})
    out.append({'codigo':'XTXT','nome':'Foto que nao e imagem','foto':BASE+'/texto','precos':{}})
    return out
class H(BaseHTTPRequestHandler):
    def log_message(self,*a): pass
    def env(self,code,body,ct='application/json'):
        b=body if isinstance(body,bytes) else body.encode()
        self.send_response(code); self.send_header('Content-Type',ct); self.send_header('Content-Length',str(len(b))); self.end_headers(); self.wfile.write(b)
    def do_GET(self):
        u=urllib.parse.urlparse(self.path); q=urllib.parse.parse_qs(u.query)
        CONT[u.path]=CONT.get(u.path,0)+1
        if u.path=='/contagem': return self.env(200,json.dumps(CONT))
        if u.path.startswith('/macros/s/TESTE/exec'):
            self.send_response(302); self.send_header('Location',BASE+'/echo?'+u.query); self.end_headers(); return
        if u.path=='/echo':
            m=modo()
            if (q.get('senha') or [''])[0]!=SENHA: return self.env(200,json.dumps({'ok':False,'erro':'senha inválida'}))
            if m=='html': return self.env(200,'<html>Pagina de login do Google</html>','text/html')
            if m=='vazio': return self.env(200,json.dumps({'ok':True,'itens':[]}))
            return self.env(200,json.dumps({'ok':True,'atualizadoEm':'x','itens':itens()},ensure_ascii=False))
        if u.path.startswith('/img/'):
            f=os.path.join(FOTOS,os.path.basename(u.path))
            if not os.path.isfile(f): return self.env(404,'nao achei','text/plain')
            return self.env(200,open(f,'rb').read(),'application/octet-stream')
        if u.path=='/texto': return self.env(200,'isto nao e imagem','text/plain')
        self.env(404,'?','text/plain')
def iniciar(porta=8099):
    srv = ThreadingHTTPServer(('127.0.0.1', porta), H)
    return srv

if __name__ == '__main__':
    iniciar().serve_forever()
