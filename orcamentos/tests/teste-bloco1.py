#!/usr/bin/env python3
"""
Plugin Orçamentos comerciais — teste do bloco 1 (0.1.x) pelo navegador simulado.
Uso SÓ em GLPI de teste, recém-instalado o plugin (sem senha gravada):
  GLPI_URL=http://127.0.0.1:8088 GLPI_DB=glpi python3 tests/teste-bloco1.py
Precisa dos usuários padrão do GLPI de teste (glpi, tech, normal) e do
cliente mysql com acesso ao banco. Altera o perfil Technician (id 6).
Autor: SCDell
"""
import os, re, html as H, subprocess, requests
from bs4 import BeautifulSoup

B = os.environ.get('GLPI_URL', 'http://127.0.0.1:8088').rstrip('/')
DB = os.environ.get('GLPI_DB', 'glpi')
s = requests.Session()
falhas = 0

def ok(c, msg):
    global falhas
    print(('OK    ' if c else 'FALHA ') + msg)
    if not c:
        falhas += 1

def sql(q):
    return subprocess.run(['mysql', '-N', DB, '-e', q], capture_output=True, text=True).stdout.strip()

def cfg(nome):
    return sql(f"select value from glpi_configs where context='plugin:orcamentos' and name='{nome}'")

def login(u, p):
    s.cookies.clear()
    f = BeautifulSoup(s.get(B + '/').text, 'html.parser').find('form')
    d = {i.get('name'): i.get('value', '') for i in f.find_all('input') if i.get('name')}
    d[f.find('input', {'id': 'login_name'})['name']] = u
    d[f.find('input', {'type': 'password'})['name']] = p
    return s.post(B + f.get('action'), data=d)

def aba_direitos(perfil):
    r = s.get(f'{B}/front/profile.form.php?id={perfil}')
    m = re.search(r"(/ajax/common\.tabs\.php\?[^\"']*ProfileRights[^\"']*)", r.text)
    if not m:
        return None
    return s.get(B + H.unescape(m.group(1)), headers={'X-Requested-With': 'XMLHttpRequest'})

U = B + '/plugins/orcamentos/front/config.form.php'
def form_config():
    f = BeautifulSoup(s.get(U).text, 'html.parser').find('form', {'action': '/plugins/orcamentos/front/config.form.php'})
    d = {}
    for i in f.find_all(['input', 'textarea']):
        n = i.get('name')
        if n and i.get('type') != 'checkbox':
            d[n] = i.text if i.name == 'textarea' else i.get('value', '')
    d['update'] = '1'
    return d

# --- 1. Super-Admin: menu, lista, aba de direitos
r = login('glpi', 'glpi'); ok(r.url.endswith('central.php'), 'login glpi')
r = s.get(B + '/front/central.php'); ok('/plugins/orcamentos/front/orcamento.php' in r.text, 'menu Gestão > Orçamentos comerciais')
menu = [a.get_text(' ', strip=True) for a in BeautifulSoup(r.text, 'html.parser').find_all('a', href=True)
        if a['href'] == '/plugins/orcamentos/front/orcamento.php']
ok(any('Orçamentos comerciais' in m for m in menu), 'nome do menu diferente do "Orçamentos" (verbas) do GLPI')
r = s.get(B + '/plugins/orcamentos/front/orcamento.php'); ok(r.status_code == 200 and 'Orçamentos comerciais' in r.text, 'lista abre')
cab = [th.get_text(strip=True) for th in BeautifulSoup(r.text, 'html.parser').select('table.search-results th')]
ok(all(c in cab for c in ['Número', 'Cliente', 'Vendedor', 'Total à vista', 'Total parcelado', 'Total mensal', 'Data de criação']),
   'lista vazia já mostra as colunas')
r = aba_direitos(4); ok(r is not None and 'plugin_orcamentos_orcamento' in r.text, 'aba Orçamentos no perfil Super-Admin')

# --- 2. Liberar Ler para o Technician pela aba
r = aba_direitos(6); f = BeautifulSoup(r.text, 'html.parser').find('form')
d = {}
for i in f.find_all('input'):
    n = i.get('name')
    if not n:
        continue
    if i.get('type') == 'checkbox':
        if n == '_plugin_orcamentos_orcamento[1_0]':
            d[n] = '1'
        elif i.has_attr('checked'):
            d[n] = i.get('value', '1')
    else:
        d[n] = i.get('value', '')
d['update'] = '1'
s.post(B + f.get('action'), data=d, allow_redirects=False)
ok(sql("select rights from glpi_profilerights where profiles_id=6 and name='plugin_orcamentos_orcamento'") == '1', 'Technician ficou com Ler')

# --- 3. Configuração
r = s.get(U); ok(r.status_code == 200 and 'Nenhuma senha gravada' in r.text, 'configuração abre, sem senha')
ok('Codigo.gs' in r.text and 'Gerenciar implantações' in r.text, 'tela explica onde achar o link e a senha')
d = form_config()
d.update(empresa_nome='Empresa Teste Ltda', planilha_url='https://script.google.com/macros/s/TESTE/exec',
         planilha_senha='senha-de-teste-123', cor_principal='#112233')
s.post(U, data=d, allow_redirects=False); r = s.get(U)
ok('Configuração salva' in r.text, 'salvar mostra mensagem')
ok('senha-de-teste-123' not in r.text and 'Já existe uma senha gravada' in r.text, 'senha não volta para a tela')
cifrada = cfg('planilha_senha'); ok(cifrada not in ('', 'senha-de-teste-123'), 'senha cifrada no banco')
d = form_config(); d.update(planilha_senha='', cor_principal='azul', validade_dias='900')
s.post(U, data=d, allow_redirects=False); r = s.get(U)
ok('Cor inválida' in r.text and 'validade deve ficar' in r.text, 'validação mostra os erros')
ok(cfg('cor_principal') == '#112233' and cfg('planilha_senha') == cifrada, 'erro não grava e senha vazia mantém a atual')
d = form_config(); d.pop('_glpi_csrf_token', None); d['empresa_nome'] = 'X'
s.post(U, data=d, allow_redirects=False); ok(cfg('empresa_nome') == 'Empresa Teste Ltda', 'POST sem token CSRF recusado')
d = form_config(); d['_apagar_senha'] = '1'; s.post(U, data=d, allow_redirects=False)
ok(cfg('planilha_senha') == '', 'caixa "Apagar a senha" apaga')

# --- 4. Outros perfis
login('tech', 'tech')
r = s.get(B + '/plugins/orcamentos/front/orcamento.php'); ok(r.status_code == 200 and 'Orçamentos' in r.text, 'Technician vê a lista')
r = s.get(U, allow_redirects=False); ok(r.status_code in (302, 403), 'Technician barrado na configuração')
login('normal', 'normal')
r = s.get(B + '/plugins/orcamentos/front/orcamento.php', allow_redirects=False); ok(r.status_code in (302, 403), 'usuário sem direito barrado na lista')

print(f'\n{falhas} falha(s)')
raise SystemExit(1 if falhas else 0)
