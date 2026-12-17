#!/usr/bin/env python3
"""teste22 (SQL) - whatsapp-ixc 0.6.12 (SCDell): item do FAC aponta para ixc.contatos_setor. Numeros ficticios.
Uso: python3 teste22.py "psql -X -q -At -v ON_ERROR_STOP=1 -d ixc_t" <pasta whatsapp-ixc>   (schema com 01, 03, 04, 05 e 06)"""
import json, os, shlex, subprocess, sys
psql = shlex.split(sys.argv[1]); raiz = sys.argv[2] if len(sys.argv) > 2 else '.'
ok = falhas = 0
def run(s): return subprocess.run(psql, input=s, capture_output=True, text=True)
def sql(s):
    r = run(s)
    if r.returncode: raise RuntimeError(r.stderr)
    return r.stdout.strip()
def chk(nome, v):
    global ok, falhas
    if v: ok += 1
    else: falhas += 1; print('FALHOU:', nome)
carregar = open(os.path.join(raiz, 'fontes/07_FAC_Atendimento/FAC_Carregar.sql'), encoding='utf-8').read().strip().rstrip(';').replace('$1', "'5541900000002'")
def item():
    r = json.loads(sql('SELECT row_to_json(x) FROM (%s) x;' % carregar))
    return next(a for a in json.loads(r['artigos']) if a['titulo'] == 'T22')
limpa = "DELETE FROM ixc.fac_artigos WHERE titulo = 'T22'; DELETE FROM ixc.contatos_setor WHERE obs = 't22';"
sql(limpa)
ids = [sql("INSERT INTO ixc.contatos_setor (setor, ordem, nome, fone, obs) VALUES ('n2', %d, 'P%d', '554190000000%d', 't22') RETURNING id" % (i, i, i)) for i in (1, 2, 3)]
sql("INSERT INTO ixc.fac_artigos (titulo, texto, contatos, contatos_formato) VALUES ('T22', 'x', '[%s, %s, %s]', 'texto')" % (ids[2], ids[0], ids[1]))
nomes = lambda: [c['nome'] for c in item()['contatos']]
chk('vem na ordem escolhida', nomes() == ['P3', 'P1', 'P2'])
sql("UPDATE ixc.contatos_setor SET fone = '5541911112222' WHERE id = %s" % ids[2])
chk('telefone novo vale sem editar o item', item()['contatos'][0]['fone'] == '5541911112222')
sql("UPDATE ixc.contatos_setor SET ativo = false WHERE id = %s" % ids[0]); chk('desativado some', nomes() == ['P3', 'P2'])
sql("DELETE FROM ixc.contatos_setor WHERE id = %s" % ids[1]); chk('excluido some', nomes() == ['P3'])
sql("UPDATE ixc.contatos_setor SET fone = '' WHERE id = %s" % ids[2]); chk('sem telefone = lista vazia', nomes() == [])
chk('cartao com 2 e recusado', run("UPDATE ixc.fac_artigos SET contatos_formato = 'cartao' WHERE titulo = 'T22'").returncode != 0)
chk('cartao com 1 passa', run("UPDATE ixc.fac_artigos SET contatos = '[1]', contatos_formato = 'cartao' WHERE titulo = 'T22'").returncode == 0)
chk('nao-lista e recusado', run("UPDATE ixc.fac_artigos SET contatos = '{}' WHERE titulo = 'T22'").returncode != 0)
sql(limpa)
print('teste22 SQL: %d ok, %d falhas' % (ok, falhas))
sys.exit(1 if falhas else 0)
