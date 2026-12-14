#!/usr/bin/env python3
"""teste19 (SQL) - FAC 0.6.8 contra um PostgreSQL real com o schema ixc ja carregado (01_estrutura + 03_fac + 04_fac_menus).
Uso: python3 teste19.py "psql -X -q -At -v ON_ERROR_STOP=1 -d ixc_t" <pasta whatsapp-ixc>   (o comando psql le o SQL da entrada padrao)"""
import json, os, re, shlex, subprocess, sys
psql = shlex.split(sys.argv[1]); raiz = sys.argv[2] if len(sys.argv) > 2 else '.'
ok = falhas = 0
def sql(s):
    r = subprocess.run(psql, input=s, capture_output=True, text=True)
    if r.returncode: raise RuntimeError(r.stderr.strip().splitlines()[-1] if r.stderr.strip() else 'erro psql')
    return r.stdout.strip()
def t(nome, fn):
    global ok, falhas
    try: fn(); ok += 1
    except Exception as e: falhas += 1; print('FALHOU:', nome, '\n   ', str(e).splitlines()[0])
def igual(a, b, m=''):
    if a != b: raise AssertionError('%s esperado %r, veio %r' % (m, b, a))
carregar = open(os.path.join(raiz, 'fontes/07_FAC_Atendimento/FAC_Carregar.sql'), encoding='utf-8').read()
wf = json.load(open(os.path.join(raiz, 'n8n/07_FAC_Atendimento_WhatsApp.json'), encoding='utf-8'))
q = {n['name']: n['parameters']['query'] for n in wf['nodes'] if n['type'].endswith('postgres')}
lit = lambda s: "'" + s.replace("'", "''") + "'"
def uma(fone):   # roda o SQL do no com o $1 trocado pelo literal
    corpo = carregar.strip().rstrip(';').replace('$1', lit(fone))
    return json.loads(sql('SELECT row_to_json(x) FROM (%s) x;' % corpo))

# empresa de teste (colunas obrigatorias variam: descobre)
cols = sql("SELECT string_agg(column_name, ',') FROM information_schema.columns WHERE table_schema='ixc' AND table_name='empresas' AND is_nullable='NO' AND column_default IS NULL")
sql("DELETE FROM ixc.fac_log; DELETE FROM ixc.fac_liberados; DELETE FROM ixc.tecnicos WHERE id_func = 'T999';")
if not sql("SELECT 1 FROM ixc.empresas WHERE id='TESTE'"):
    vals = {'id': "'TESTE'", 'nome': "'Teste'", 'auth': "'x'", 'url': "'http://x'", 'base_url': "'http://x'"}
    cs = cols.split(',')
    sql("INSERT INTO ixc.empresas (%s) VALUES (%s)" % (','.join(cs), ','.join(vals.get(c, "'x'") for c in cs)))
sql("INSERT INTO ixc.tecnicos (empresa, id_func, nome, fone) VALUES ('TESTE', 'T999', 'Tecnico Teste', '(41) 98888-7777')")

t('fac_chave: formatos do mesmo numero dao a mesma chave', lambda: [igual(sql("SELECT ixc.fac_chave(%s)" % lit(f)), '4188887777', f) for f in ['5541988887777', '41988887777', '(41) 98888-7777', '+55 41 98888-7777', '554188887777', '4188887777']])
t('fac_chave: numero curto/vazio = vazio', lambda: [igual(sql("SELECT ixc.fac_chave(%s)" % lit(f)), '', f) for f in ['', '12345', None or '']])
t('fac_chave: DDD diferente = chave diferente', lambda: igual(sql("SELECT ixc.fac_chave('5549988887777') <> ixc.fac_chave('5541988887777')"), 't'))
t('Carregar: tecnico cadastrado reconhecido (com ou sem 9, com 55)', lambda: [igual(uma(f)['eh_cadastrado'], True, f) for f in ['5541988887777', '554188887777', '41988887777']])
t('Carregar: estranho nao e cadastrado nem liberado', lambda: (igual(uma('5541977776666')['eh_cadastrado'], False), igual(uma('5541977776666')['eh_liberado'], False)))
t('Carregar: telefone vazio nunca bate', lambda: (igual(uma('')['eh_cadastrado'], False), igual(uma('')['eh_liberado'], False)))
t('Carregar: modo padrao NENHUM, limite 6, 3 itens ativos', lambda: (lambda c: (igual(c['modo'], 'NENHUM'), igual(c['max_hora'], '6'), igual(len(json.loads(c['artigos'])), 3)))(uma('5541977776666')))
t('Carregar: item desativado some', lambda: (sql("UPDATE ixc.fac_artigos SET ativo = false WHERE titulo = 'Huawei AX2S'"), igual(len(json.loads(uma('1')['artigos'])), 2), sql("UPDATE ixc.fac_artigos SET ativo = true WHERE titulo = 'Huawei AX2S'")))

def comando(no, params):   # executa o SQL de um comando do Decidir, trocando $1/$2 pelos literais
    s = no
    for i, p in reversed(list(enumerate(params, 1))): s = s.replace('$%d' % i, lit(p))
    return sql(s)
dec = [n for n in wf['nodes'] if n['name'] == 'FAC: Decidir'][0]['parameters']['jsCode']
SQL_MODO = re.search(r'sql: "(INSERT INTO ixc\.parametros[^"]*)"', dec).group(1)
SQL_LIB = re.search(r'sql: "(WITH antigo[^"]*)"', dec).group(1)
SQL_SES = re.search(r"sql: '(INSERT INTO ixc\.fac_sessao[^']*)'", dec).group(1)
SQL_REM = re.search(r"sql: '(DELETE FROM ixc\.fac_liberados[^']*)'", dec).group(1)
t('comando modo: grava e relê', lambda: (comando(SQL_MODO, ['LISTA']), igual(uma('1')['modo'], 'LISTA'), comando(SQL_MODO, ['NENHUM']), igual(uma('1')['modo'], 'NENHUM')))
t('comando liberar: libera, reconhece com/sem 9 e atualiza nome', lambda: (comando(SQL_LIB, ['5541999990000', 'Ana']), igual(uma('41999990000')['eh_liberado'], True), igual(uma('554199990000')['eh_liberado'], True),
    comando(SQL_LIB, ['5541999990000', '']), igual(sql("SELECT nome FROM ixc.fac_liberados"), 'Ana', 'nome nao some com liberar sem nome'), igual(uma('1')['n_liberados'], 1), igual('Ana' in uma('1')['liberados'], True)))
t('comando liberar: nome com aspas e SQL malicioso fica como dado', lambda: (comando(SQL_LIB, ['5541955554444', "O'Brien'; DROP TABLE ixc.fac_log;--"]), igual(sql("SELECT count(*) FROM ixc.fac_log"), '0'), igual(sql("SELECT nome FROM ixc.fac_liberados WHERE fone='5541955554444'"), "O'Brien'; DROP TABLE ixc.fac_log;--")))
t('comando remover: tira pelo numero em qualquer formato', lambda: (comando(SQL_REM, ['5541999990000']), igual(uma('41999990000')['eh_liberado'], False)))

SQL_REG = q['FAC: Registrar']; SQL_PDF = q['FAC: Buscar PDF']
def registrar(fone, art, st, mot, perg):
    s = SQL_REG
    for i, v in reversed(list(enumerate([fone, art, st, mot, perg], 1))): s = s.replace('$%d' % i, lit(v))
    return sql(s)
t('Registrar: grava; artigo vazio vira NULL; texto longo e cortado', lambda: (registrar('5541988887777', '2', 'enviado', '', 'ax2s'), registrar('5541988887777', '', 'limite', 'limite de 6 respostas/hora', 'x' * 500),
    igual(sql("SELECT count(*) FROM ixc.fac_log WHERE fone='5541988887777'"), '2'), igual(sql("SELECT artigo_id IS NULL FROM ixc.fac_log WHERE status='limite'"), 't'), igual(sql("SELECT max(length(pergunta)) FROM ixc.fac_log"), '200')))
t('Carregar: conta so respostas enviadas na ultima hora', lambda: (igual(uma('5541988887777')['respostas_hora'], 1), sql("UPDATE ixc.fac_log SET ts = now() - interval '2 hours' WHERE status = 'enviado'"), igual(uma('5541988887777')['respostas_hora'], 0)))
t('Buscar PDF: base64 em uma linha e item sem PDF = vazio', lambda: (
    sql("UPDATE ixc.fac_artigos SET arquivo = decode(repeat('JVBERi0xLjQK', 400), 'base64'), arquivo_nome = 'm.pdf', arquivo_tipo = 'application/pdf' WHERE titulo = 'TP-Link AC20'"),
    (lambda r: (igual('\n' in r, False), igual(len(r) > 76, True)))(sql(SQL_PDF.replace('$1::int', "(SELECT id FROM ixc.fac_artigos WHERE titulo='TP-Link AC20')").replace("E'\\n'", "E'\\n'")).split('|')[0]),
    igual(sql(SQL_PDF.replace('$1::int', "(SELECT id FROM ixc.fac_artigos WHERE titulo='Huawei AX2S')")), '||')))
def rc(cmd): return subprocess.run(psql, input=cmd, capture_output=True, text=True).returncode
t('Legenda: texto > 1000 com PDF e recusado; sem PDF passa', lambda: (
    igual(rc("UPDATE ixc.fac_artigos SET texto = repeat('a', 1001) WHERE titulo = 'TP-Link AC20'") != 0, True, 'com PDF'),
    igual(rc("UPDATE ixc.fac_artigos SET texto = repeat('a', 1001) WHERE titulo = 'ONU DM986-416 AX30'"), 0, 'sem PDF')))
# ---------- menus numerados ----------
def menus(): return json.loads(uma('1')['menus'])
t('menu inicial: um menu com os itens ativos na ordem', lambda: (igual([m['nome'] for m in menus()], ['Equipamentos']), igual(len(menus()[0]['opcoes']), 3), igual([o['a'] for o in menus()[0]['opcoes']], [a['id'] for a in json.loads(uma('1')['artigos'])]), igual('manual' in menus()[0]['gatilhos'], True)))
migr = open(os.path.join(raiz, 'banco/04_fac_menus.sql'), encoding='utf-8').read()
def outra_vez():
    sql("UPDATE ixc.fac_menus SET texto = 'editado'; " + migr)
    igual(sql("SELECT count(*) || '/' || min(texto) FROM ixc.fac_menus"), '1/editado')
    sql("UPDATE ixc.fac_menus SET texto = '🤖 FAC: Qual equipamento?'")
t('migracao pode rodar de novo sem duplicar nem desfazer edicao', outra_vez)
t('sessao: grava, relê e troca', lambda: (comando(SQL_SES, ['5541999990000', '[{"a":1},{"a":2}]']), igual(json.loads(uma('5541999990000')['sessao']), [{'a': 1}, {'a': 2}]),
    comando(SQL_SES, ['5541999990000', '[{"m":3}]']), igual(json.loads(uma('5541999990000')['sessao']), [{'m': 3}]), igual(sql("SELECT count(*) FROM ixc.fac_sessao"), '1'), igual(uma('5541911112222')['sessao'], None)))
t('sessao: vence em 10 minutos e o prazo vem do parametro', lambda: (
    sql("UPDATE ixc.fac_sessao SET criado = now() - interval '9 minutes'"), igual(uma('5541999990000')['sessao'] is not None, True),
    sql("UPDATE ixc.fac_sessao SET criado = now() - interval '11 minutes'"), igual(uma('5541999990000')['sessao'], None),
    sql("UPDATE ixc.parametros SET valor = '30' WHERE chave = 'fac_menu_min'"), igual(uma('5541999990000')['sessao'] is not None, True),
    sql("UPDATE ixc.parametros SET valor = 'abc' WHERE chave = 'fac_menu_min'"), igual(uma('5541999990000')['sessao'], None),
    sql("UPDATE ixc.parametros SET valor = '10' WHERE chave = 'fac_menu_min'")))
t('menus_hora conta so menus e nao entra nas respostas', lambda: (registrar('5541900001111', '', 'menu', '', 'manual'), igual(uma('5541900001111')['menus_hora'], 1), igual(uma('5541900001111')['respostas_hora'], 0)))
def destinos():
    m = sql("SELECT id FROM ixc.fac_menus LIMIT 1")
    igual(rc("INSERT INTO ixc.fac_opcoes (menu_id) VALUES (%s)" % m) != 0, True, 'sem destino')
    igual(rc("INSERT INTO ixc.fac_opcoes (menu_id, artigo_id, submenu_id) VALUES (%s, (SELECT id FROM ixc.fac_artigos LIMIT 1), %s)" % (m, m)) != 0, True, 'dois destinos')
    igual(rc("INSERT INTO ixc.fac_opcoes (menu_id, submenu_id) VALUES (%s, %s)" % (m, m)) != 0, True, 'menu apontando para si')
t('opcao: exatamente um destino e nunca o proprio menu', destinos)
def cascata():
    sql("INSERT INTO ixc.fac_artigos (titulo, texto) VALUES ('ZZ', 'zz'); INSERT INTO ixc.fac_menus (nome, texto) VALUES ('Sub', 's');")
    sql("INSERT INTO ixc.fac_opcoes (menu_id, artigo_id, ordem) SELECT (SELECT id FROM ixc.fac_menus WHERE nome='Equipamentos'), (SELECT id FROM ixc.fac_artigos WHERE titulo='ZZ'), 9")
    sql("INSERT INTO ixc.fac_opcoes (menu_id, submenu_id, ordem) SELECT (SELECT id FROM ixc.fac_menus WHERE nome='Equipamentos'), (SELECT id FROM ixc.fac_menus WHERE nome='Sub'), 10")
    igual(len([m for m in menus() if m['nome'] == 'Equipamentos'][0]['opcoes']), 5)
    sql("DELETE FROM ixc.fac_artigos WHERE titulo='ZZ'; DELETE FROM ixc.fac_menus WHERE nome='Sub';")
    igual(len(menus()[0]['opcoes']), 3)
t('apagar item ou submenu tira a opcao', cascata)
t('menu desativado some', lambda: (sql("UPDATE ixc.fac_menus SET ativo = false"), igual(menus(), []), sql("UPDATE ixc.fac_menus SET ativo = true")))
t('BUG-W19: liberar o mesmo numero com e sem o 9 deixa uma linha so e mantem o nome', lambda: (
    sql("DELETE FROM ixc.fac_liberados"), comando(SQL_LIB, ['5541999990000', 'Ana']), comando(SQL_LIB, ['554199990000', '']),
    igual(sql("SELECT string_agg(fone || ':' || nome, ',') FROM ixc.fac_liberados"), '554199990000:Ana'),
    comando(SQL_LIB, ['5541999990000', 'Bia']), igual(sql("SELECT string_agg(fone || ':' || nome, ',') FROM ixc.fac_liberados"), '5541999990000:Bia'),
    comando(SQL_LIB, ['5549999990000', 'Outro DDD']), igual(sql("SELECT count(*) FROM ixc.fac_liberados"), '2'), sql("DELETE FROM ixc.fac_liberados")))
sql("DELETE FROM ixc.fac_sessao; DELETE FROM ixc.fac_log; DELETE FROM ixc.fac_liberados; DELETE FROM ixc.tecnicos WHERE id_func = 'T999'; DELETE FROM ixc.empresas WHERE id = 'TESTE';")
print('teste19 SQL: %d ok, %d falhas' % (ok, falhas)); sys.exit(1 if falhas else 0)
