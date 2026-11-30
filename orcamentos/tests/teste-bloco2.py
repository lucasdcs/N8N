#!/usr/bin/env python3
"""
Plugin Orçamentos comerciais — teste do bloco 2 (0.2.0, catálogo).
Uso SÓ no ambiente de validação, com o Apps Script falso rodando
(tests/apps-script-falso.py, em http://127.0.0.1:8099):
  GLPI_URL=http://127.0.0.1:8088 GLPI_DIR=/caminho/glpi python3 tests/teste-bloco2.py
Autor: SCDell
"""
import os, re, json, subprocess, threading, importlib.util, requests
from bs4 import BeautifulSoup

# Sobe o Apps Script falso numa thread se ele ainda não estiver no ar.
def _garantir_falso():
    try:
        requests.get('http://127.0.0.1:8099/contagem', timeout=1)
        return
    except Exception:
        pass
    os.environ.setdefault('CATALOGO', os.path.join(os.path.dirname(__file__), 'catalogo-teste.json'))
    os.environ.setdefault('FOTOS', os.path.join(os.path.dirname(__file__), 'fotos-teste'))
    if not os.path.isfile(os.environ['CATALOGO']):
        raise SystemExit('Defina CATALOGO e FOTOS (o catálogo real não vai para o repositório).')
    spec = importlib.util.spec_from_file_location('falso', os.path.join(os.path.dirname(__file__), 'apps-script-falso.py'))
    falso = importlib.util.module_from_spec(spec); spec.loader.exec_module(falso)
    srv = falso.iniciar()
    threading.Thread(target=srv.serve_forever, daemon=True).start()
_garantir_falso()

B = os.environ.get('GLPI_URL', 'http://127.0.0.1:8088').rstrip('/')
GLPI = os.environ.get('GLPI_DIR', '/home/claude/glpi')
FAKE = 'http://127.0.0.1:8099'
s = requests.Session()
falhas = 0

def ok(c, msg):
    global falhas
    print(('OK    ' if c else 'FALHA ') + msg)
    if not c:
        falhas += 1

def sql(q):
    return subprocess.run(['mysql', '-N', 'glpi', '-e', q], capture_output=True, text=True).stdout.strip()

def modo(m):
    open('/tmp/fake_mode', 'w').write(m)

def contagem():
    return requests.get(FAKE + '/contagem').json()

def login(u, p):
    s.cookies.clear()
    f = BeautifulSoup(s.get(B + '/').text, 'html.parser').find('form')
    d = {i.get('name'): i.get('value', '') for i in f.find_all('input') if i.get('name')}
    d[f.find('input', {'id': 'login_name'})['name']] = u
    d[f.find('input', {'type': 'password'})['name']] = p
    return s.post(B + f.get('action'), data=d)

P = B + '/plugins/orcamentos/front/produto.php'
def pagina(extra=''):
    return s.get(P + extra)

def atualizar():
    r = pagina()
    m = re.search(r'name="_glpi_csrf_token" value="([^"]+)"', r.text)
    s.post(P, data={'_glpi_csrf_token': m.group(1), 'sincronizar': '1'}, allow_redirects=False)
    return pagina()

def ultimo():
    return json.loads(sql("select value from glpi_configs where context='plugin:orcamentos' and name='catalogo_resultado'") or '{}')

ativos = lambda: int(sql('select count(*) from glpi_plugin_orcamentos_produtos where is_active=1') or 0)

# --- preparação: catálogo vazio, link do script falso, senha pela tela
sql("delete from glpi_plugin_orcamentos_produtos; delete from glpi_configs where context='plugin:orcamentos' and name like 'catalogo_%'")
subprocess.run(f'rm -rf {GLPI}/files/_plugins/orcamentos', shell=True)
sql(f"update glpi_configs set value='{FAKE}/macros/s/TESTE/exec' where context='plugin:orcamentos' and name='planilha_url'")
modo('normal')
login('glpi', 'glpi')
U = B + '/plugins/orcamentos/front/config.form.php'
f = BeautifulSoup(s.get(U).text, 'html.parser').find('form', {'action': '/plugins/orcamentos/front/config.form.php'})
d = {i.get('name'): (i.text if i.name == 'textarea' else i.get('value', '')) for i in f.find_all(['input', 'textarea']) if i.get('name') and i.get('type') != 'checkbox'}
d.update(update='1', planilha_senha='senha-de-teste-123', planilha_minutos='15')
s.post(U, data=d, allow_redirects=False)
sql(f"update glpi_configs set value='{FAKE}/macros/s/TESTE/exec' where context='plugin:orcamentos' and name='planilha_url'")
ok(sql("select frequency from glpi_crontasks where name='sincronizarCatalogo'") == '900', 'intervalo da configuração (15 min) vai para a ação automática')

# --- 1. menu e tela vazia
r = s.get(B + '/front/central.php')
ok('/plugins/orcamentos/front/produto.php' in r.text, 'menu Gestão > Catálogo de produtos')
r = pagina(); ok(r.status_code == 200 and 'ainda não foi atualizado' in r.text and 'Atualizar agora' in r.text, 'tela vazia com botão Atualizar agora')

# --- 2. primeira atualização
r = atualizar(); u = ultimo()
ok(u.get('ok') is True, 'primeira atualização ok')
ok(u.get('total') == 78 and u.get('novos') == 78, f"78 produtos novos (76 da planilha + 2 de teste): {u.get('total')}/{u.get('novos')}")
ok(u.get('ignorados') == 2, 'linha sem código e código repetido ignorados')
ok(u.get('fotos_falha') == 2, 'foto 404 e foto que não é imagem contadas como erro')
ok(u.get('fotos_baixadas') == 68, f"68 fotos baixadas (itens com foto na planilha): {u.get('fotos_baixadas')}")
ok('Catálogo atualizado' in r.text and '78 produtos' in r.text, 'mensagem e resumo na tela')
arquivos = os.listdir(f'{GLPI}/files/_plugins/orcamentos/fotos')
ok(len(arquivos) == 40 and all(re.match(r'^[0-9a-f]{16}\.(jpg|png|webp|gif)$', a) for a in arquivos), f'fotos gravadas sem repetir: {len(arquivos)} arquivos')
soup = BeautifulSoup(r.text, 'html.parser')
linhas = soup.select('#orcamentos-produtos tbody tr[data-busca]')
ok(len(linhas) == 78, 'tabela mostra 78 produtos')
ok('R$ 3.658,00' in r.text, 'preço em R$ (Kit CFTV 301: R$ 3.658,00)')
img = soup.select_one('#orcamentos-produtos img')
ok(img is not None, 'tabela tem foto')

# --- 3. fotos
fr = s.get(B + img['src'])
ok(fr.status_code == 200 and fr.headers.get('Content-Type', '').startswith('image/') and len(fr.content) > 100, 'foto.php entrega a imagem')
ok(s.get(B + '/plugins/orcamentos/front/foto.php?f=../../config/config_db.php').status_code == 404, 'foto.php recusa nome fora do padrão')

# --- 4. segunda rodada: nada muda, nenhuma foto baixada de novo
foto = lambda: sum(v for k, v in contagem().items() if k.startswith('/img/') or k == '/texto')
antes = foto()
atualizar(); u = ultimo(); depois = foto()
ok(u.get('novos') == 0 and u.get('atualizados') == 0, 'segunda rodada: 0 novos, 0 alterados')
ok(depois - antes == 2, f'só as 2 fotos com erro são tentadas de novo (pedidos: {depois - antes})')

# --- 5. produto alterado na planilha
modo('alterado'); r = atualizar(); u = ultimo()
ok(u.get('atualizados') == 1, 'produto alterado na planilha é atualizado')
ok('NOME ALTERADO' in r.text and 'Incluso no plano' in r.text and 'R$ 10,50' in r.text and 'R$ 0,00' in r.text, 'texto, número e zero aparecem certos')

# --- 6. produtos que saíram da planilha
modo('menos'); r = atualizar(); u = ultimo()
ok(u.get('desativados') == 6 and ativos() == 72, f"6 desativados, 72 ativos: {u.get('desativados')}/{ativos()}")
ok(len(BeautifulSoup(r.text, 'html.parser').select('#orcamentos-produtos tbody tr[data-busca]')) == 72, 'lista esconde os desativados')
r = pagina('?inativos=1'); ok(len(BeautifulSoup(r.text, 'html.parser').select('#orcamentos-produtos tbody tr[data-busca]')) == 78, '"Mostrar também os desativados" mostra os 78')
modo('normal'); atualizar(); ok(ativos() == 78, 'voltando para a planilha, são reativados')

# --- 7. erros não estragam o catálogo
for m, esperado in [('vazio', 'sem nenhum produto'), ('html', 'não é o catálogo')]:
    modo(m); r = atualizar(); u = ultimo()
    ok(u.get('ok') is False and esperado in u.get('erro', '') and ativos() == 78, f'planilha "{m}": erro claro e catálogo mantido')
    ok('não foi atualizado' in r.text, f'planilha "{m}": mensagem de erro na tela')
modo('normal')
sql("update glpi_configs set value='' where context='plugin:orcamentos' and name='planilha_senha'")
r = atualizar(); u = ultimo()
ok(u.get('ok') is False and 'senha inválida' in u.get('erro', '') and ativos() == 78, 'senha errada: mostra o motivo e mantém o catálogo')
ok('bg-red-lt' in r.text, 'tela marca a última atualização como Erro')
# senha de volta
f = BeautifulSoup(s.get(U).text, 'html.parser').find('form', {'action': '/plugins/orcamentos/front/config.form.php'})
d = {i.get('name'): (i.text if i.name == 'textarea' else i.get('value', '')) for i in f.find_all(['input', 'textarea']) if i.get('name') and i.get('type') != 'checkbox'}
d.update(update='1', planilha_senha='senha-de-teste-123'); s.post(U, data=d, allow_redirects=False)
sql(f"update glpi_configs set value='{FAKE}/macros/s/TESTE/exec' where context='plugin:orcamentos' and name='planilha_url'")

# --- 8. ação automática (como o cron do sistema chamaria)
sql("update glpi_plugin_orcamentos_produtos set name='MUDADO NO BANCO' where codigo='301'")
out = subprocess.run(['php', 'front/cron.php', '--force', 'sincronizarCatalogo', '--allow-superuser'], cwd=GLPI, capture_output=True, text=True)
ok(sql("select name from glpi_plugin_orcamentos_produtos where codigo='301'").startswith('Kit CFTV'), 'ação automática roda e corrige o catálogo')
ok(sql("select count(*) from glpi_crontasklogs l join glpi_crontasks c on c.id=l.crontasks_id where c.name='sincronizarCatalogo' and l.content like '%produtos:%'") != '0', 'ação automática grava o resumo no histórico')

# --- 9. permissões
sql("update glpi_profilerights set rights=1 where profiles_id=6 and name='plugin_orcamentos_orcamento'")
login('tech', 'tech')
r = pagina(); ok(r.status_code == 200 and 'Atualizar agora' not in r.text and len(BeautifulSoup(r.text, 'html.parser').select('#orcamentos-produtos tbody tr[data-busca]')) == 78, 'Technician só com Ler vê o catálogo sem o botão')
m = re.search(r'name="_glpi_csrf_token" value="([^"]+)"', s.get(B + '/front/central.php').text)
r = s.post(P, data={'_glpi_csrf_token': m.group(1) if m else '', 'sincronizar': '1'}, allow_redirects=False)
ok(r.status_code in (302, 403) and ultimo().get('ok') is True, f'Technician sem Criar não consegue atualizar ({r.status_code})')
login('normal', 'normal')
ok(s.get(P, allow_redirects=False).status_code in (302, 403), 'usuário sem direito barrado no catálogo')
ok(s.get(B + img['src'], allow_redirects=False).status_code in (302, 403), 'usuário sem direito barrado nas fotos')

print(f'\n{falhas} falha(s)')
raise SystemExit(1 if falhas else 0)
