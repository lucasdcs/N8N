// Teste de tela da painelbot 0.6.1 (menus do FAC): painel.js real no jsdom; gravações no acao.php real + Postgres de teste.
// Uso: tests/reset-banco-fac.sh ; php -S 127.0.0.1:8765 tests/servidor-teste.php ; NODE_PATH=/tmp/nm/node_modules node tests/tela-menus.js
// BOT=<pasta com FAC_Carregar.sql e FAC_Decidir.js do whatsapp-ixc> confere também o que o bot responde com o que a tela gravou.
const { JSDOM } = require('jsdom'); const fs = require('fs'); const path = require('path'); const { execFileSync } = require('child_process');
const JS = fs.readFileSync(path.join(__dirname, '..', 'public/js/painel.js'), 'utf8');
const BASE = 'http://127.0.0.1:8765';
const psql = args => execFileSync('psql', ['-h', process.env.PGH || '/tmp/pg', '-p', String(process.env.PGP || 5499), '-U', 'ixc', '-d', 'ixc', '-qtA', ...args]).toString().trim();
const sql = q => psql(['-c', q]);
let ok = 0; const falhas = [];
const check = (n, c, x) => { if (c) ok++; else { falhas.push(n); console.log('  ✘', n, x === undefined ? '' : '\n' + x); } };
const espera = ms => new Promise(r => setTimeout(r, ms));
async function ate(f, ms = 3000) { const t = Date.now(); while (Date.now() - t < ms) { try { if (f()) return true; } catch (e) {} await espera(30); } return false; }
function abrir(bits) {
  fs.writeFileSync(path.join(__dirname, 'direitos.json'), JSON.stringify({ plugin_painelbot_fac: bits }));
  const D = { fac: { ver: !!(bits & 1), editar: !!(bits & 2), excluir: !!(bits & 4) } };
  const html = `<html><head><meta property="glpi:csrf_token" content="x"></head><body><div id="pbot" data-api="${BASE}/dados/fac" data-acao="${BASE}/acao" data-direitos='${JSON.stringify(D)}'>
    <span id="pbot-status"></span><div id="pbot-erro" hidden></div>
    <section class="pbot-sec" data-sec="fac"><div class="pbot-op-modos" id="pbot-fac-modo"></div>
      <div class="pbot-tabela-wrap"><table class="pbot-tabela" id="pbot-fac-itens"></table></div>
      <div class="pbot-tabela-wrap"><table class="pbot-tabela" id="pbot-fac-menus"></table></div>
      <div id="pbot-fac-liberar"></div><div class="pbot-tabela-wrap"><table class="pbot-tabela" id="pbot-fac-liberados"></table></div>
      <div class="pbot-tabela-wrap"><table class="pbot-tabela" id="pbot-fac-log"></table></div></section></div></body></html>`;
  const dom = new JSDOM(html, { runScripts: 'outside-only', url: BASE + '/' });
  const w = dom.window; w.fetch = (u, o) => fetch(new URL(u, BASE), o); w.confirm = () => true; w.eval(JS); w.dispatchEvent(new w.Event('load'));
  return w;
}
const $ = (w, s) => w.document.querySelector(s);
const $$ = (w, s) => Array.from(w.document.querySelectorAll(s));
const bt = (w, txt, raiz) => Array.from((raiz || w.document).querySelectorAll('button')).find(b => b.textContent.trim().startsWith(txt));
const digitar = (w, e, v) => { e.value = v; e.dispatchEvent(new w.Event('input', { bubbles: true })); };
const escolher = (w, e, v) => { e.value = v; e.dispatchEvent(new w.Event('change', { bubbles: true })); };
const linhas = w => $$(w, '#pbot-fac-menus tbody tr');
const campo = (w, k) => $(w, `.pbot-modal [data-k="${k}"]`);
const ops = w => $$(w, '.pbot-modal .pbot-opcao');
const previa = w => $(w, '.pbot-modal .pbot-previa').textContent;
const salvar = w => bt(w, 'Salvar', $(w, '.pbot-modal')).click();

// --- o bot (FAC: Carregar + FAC: Decidir) lendo o banco
function bot(texto, fone = '5541999990000') {
  const dir = process.env.BOT;
  const q = fs.readFileSync(path.join(dir, 'FAC_Carregar.sql'), 'utf8').replace(/^--.*$/mg, '').replace(/\$1/g, `'${fone}'`).trim().replace(/;$/, '');
  const C = JSON.parse(sql(`select row_to_json(x) from (${q}) x`));
  const N = { chatId: fone + '@c.us', fone, texto, self: false };
  const r = new Function('$', '$json', fs.readFileSync(path.join(dir, 'FAC_Decidir.js'), 'utf8'))(() => ({ first: () => ({ json: N }) }), C);
  const j = r[0] && r[0].json;
  if (j && j.rota === 'cmd' && j.status === 'menu') sql(`insert into ixc.fac_sessao (fone, opcoes) values ('${fone}', '${j.params[1].replace(/'/g, "''")}') on conflict (fone) do update set opcoes = excluded.opcoes, criado = now()`);
  return j || { texto: '' };
}

(async () => {
  let w = abrir(7);
  check('mostra o menu inicial', await ate(() => linhas(w).length === 1 && /Equipamentos/.test(linhas(w)[0].textContent)));
  check('opções numeradas na tabela', /1 - TP-Link AC20/.test(linhas(w)[0].textContent) && /3 - ONU/.test(linhas(w)[0].textContent));

  // criar submenu sem gatilho
  bt(w, 'Novo menu').click();
  check('form: abertura sugerida e uma linha de opção', /Qual equipamento/.test(campo(w, 'texto').querySelector('textarea').value) && ops(w).length === 1);
  check('prévia sem opção', /Sem opção ativa/.test(previa(w)));
  digitar(w, campo(w, 'nome').querySelector('input'), 'Roteadores');
  digitar(w, campo(w, 'texto').querySelector('textarea'), 'Qual roteador?');
  const val = (nome) => Array.from(ops(w)[0].querySelectorAll('option')).find(o => o.textContent === nome).value;
  escolher(w, ops(w)[0].querySelector('select'), val('TP-Link AC20'));
  bt(w, 'Acrescentar opção', $(w, '.pbot-modal')).click();
  escolher(w, ops(w)[1].querySelector('select'), val('Huawei AX2S'));
  check('prévia numerada com prefixo', previa(w) === '🤖 FAC: Qual roteador?\n1 - TP-Link AC20\n2 - Huawei AX2S\nResponda com o número.', previa(w));
  ops(w)[1].querySelector('[data-sobe]').click();
  check('subir muda a ordem', /1 - Huawei AX2S\n2 - TP-Link AC20/.test(previa(w)));
  digitar(w, ops(w)[1].querySelector('input'), 'TP-Link');
  check('texto da opção na prévia', /2 - TP-Link\n/.test(previa(w)));
  bt(w, 'Acrescentar opção', $(w, '.pbot-modal')).click();   // linha em branco é ignorada
  salvar(w);
  check('submenu gravado', await ate(() => sql("select count(*) from ixc.fac_opcoes o join ixc.fac_menus m on m.id=o.menu_id where m.nome='Roteadores'") === '2'));
  check('tabela: avisa que nunca abre', await ate(() => linhas(w).length === 2 && /sem gatilho: nunca abre/.test(linhas(w)[1].textContent)), linhas(w)[1] && linhas(w)[1].textContent);

  // menu principal com gatilho, item e submenu
  bt(w, 'Novo menu').click();
  digitar(w, campo(w, 'nome').querySelector('input'), 'Principal');
  digitar(w, campo(w, 'gatilhos').querySelector('textarea'), 'como configurar');
  digitar(w, campo(w, 'texto').querySelector('textarea'), '🤖 FAC: O que você precisa?');
  escolher(w, ops(w)[0].querySelector('select'), val('Roteadores'));
  bt(w, 'Acrescentar opção', $(w, '.pbot-modal')).click();
  escolher(w, ops(w)[1].querySelector('select'), val('ONU DM986-416 AX30'));
  salvar(w);
  check('recusa gatilho repetido dizendo onde', await ate(() => /já é gatilho do menu "Equipamentos"/.test($(w, '.pbot-modal .pbot-retorno').textContent)));
  check('formulário continua aberto', !!$(w, '.pbot-modal') && ops(w).length === 2);
  digitar(w, campo(w, 'gatilhos').querySelector('textarea'), 'preciso de suporte');
  salvar(w);
  check('menu principal gravado', await ate(() => !$(w, '.pbot-modal') && sql("select gatilhos_norm::text from ixc.fac_menus where nome='Principal'") === '{"preciso de suporte"}'));
  check('tabela: submenu marcado', await ate(() => linhas(w).length === 3 && /1 - Roteadores ▸ menu/.test(linhas(w)[2].textContent)));
  check('Roteadores agora só dentro de outro', /só dentro de outro menu/.test(linhas(w)[1].textContent));

  if (process.env.BOT) {
    sql("update ixc.parametros set valor='TODOS' where chave='fac_modo'");
    let r = bot('preciso de suporte');
    check('bot: manda o menu do painel', r.texto === '🤖 FAC: O que você precisa?\n1 - Roteadores\n2 - ONU DM986-416 AX30\nResponda com o número.', r.texto);
    r = bot('1');
    check('bot: abre o submenu', r.texto === '🤖 FAC: Qual roteador?\n1 - Huawei AX2S\n2 - TP-Link\nResponda com o número.', r.texto);
    r = bot('2');
    check('bot: entrega o item escolhido', r.artigo_id === +sql("select id from ixc.fac_artigos where titulo='TP-Link AC20'"), JSON.stringify(r));
  }

  // editar: pré-preenchido, tirar opção
  $(w, '#pbot-fac-menus button[title="Editar menu Roteadores"]').click();
  check('editar traz as opções na ordem', ops(w).length === 2 && ops(w)[1].querySelector('input').value === 'TP-Link');
  check('editar não oferece o próprio menu', !Array.from(ops(w)[0].querySelectorAll('option')).some(o => o.textContent === 'Roteadores'));
  ops(w)[1].querySelector('[data-tira]').click();
  salvar(w);
  check('opção tirada', await ate(() => sql("select count(*) from ixc.fac_opcoes o join ixc.fac_menus m on m.id=o.menu_id where m.nome='Roteadores'") === '1'));

  // desativar submenu: some do pai
  await ate(() => !$(w, '.pbot-modal') && linhas(w).length === 3);
  linhas(w)[1].querySelector('[data-ligar-menu]').click();
  check('desativar menu', await ate(() => sql("select ativo from ixc.fac_menus where nome='Roteadores'") === 'f'));
  check('pai mostra que a opção não aparece', await ate(() => /Roteadores ▸ menu \(desativado: não aparece\)/.test(linhas(w)[2].textContent)), linhas(w)[2].textContent);
  if (process.env.BOT) {
    const r = bot('preciso de suporte');
    check('bot: esconde o submenu desativado', r.texto === '🤖 FAC: O que você precisa?\n1 - ONU DM986-416 AX30\nResponda com o número.', r.texto);
  }

  // excluir item que está em menu: avisa de onde saiu
  let xi = $(w, '#pbot-fac-itens button[title="Excluir Huawei AX2S"]'); xi.click(); xi.click();
  check('excluir item avisa os menus', await ate(() => /Saiu também do menu: Equipamentos, Roteadores\./.test($(w, '#pbot-retorno-topo').textContent)), $(w, '#pbot-retorno-topo') && $(w, '#pbot-retorno-topo').textContent);
  check('Roteadores ficou sem opção', await ate(() => /sem opção ativa/.test(linhas(w)[1].textContent)));
  // excluir menu (2 cliques)
  let xm = $(w, '#pbot-fac-menus button[title="Excluir menu Roteadores"]'); xm.click(); xm.click();
  check('excluir menu', await ate(() => sql("select count(*) from ixc.fac_menus where nome='Roteadores'") === '0'));
  check('aviso diz de onde saiu', await ate(() => /Saiu também de: Principal\./.test($(w, '#pbot-retorno-topo').textContent)));

  // item novo lembra de pôr no menu
  bt(w, 'Novo item').click();
  digitar(w, campo(w, 'titulo').querySelector('input'), 'Switch'); digitar(w, campo(w, 'palavras').querySelector('input'), 'sw24'); digitar(w, campo(w, 'texto').querySelector('textarea'), 'x');
  salvar(w);
  check('item novo: aviso sobre o menu', await ate(() => /acrescente-o em um menu/.test($(w, '#pbot-retorno-topo').textContent)));

  // log e cartão
  sql("insert into ixc.fac_log (fone, status, pergunta) values ('5541999990000', 'menu', 'como configurar')");
  await w.pbot.recarregar();
  check('cartão: menu não é sem envio', /1 menu enviado/.test($(w, '#pbot-fac-modo').textContent) && !/sem envio/.test($(w, '#pbot-fac-modo').textContent));
  check('log: status menu em azul', $$(w, '#pbot-fac-log .pbot-st').some(x => x.textContent === 'menu' && x.style.getPropertyValue('--c') === '#2563eb'));

  // permissões
  w.close(); w = abrir(1);
  check('leitura: vê os menus', await ate(() => linhas(w).length === 2));
  check('leitura: sem Novo menu, lápis ou lixeira', !bt(w, 'Novo menu') && !$(w, '#pbot-fac-menus button[title^="Editar"]') && !$(w, '#pbot-fac-menus button[title^="Excluir"]') && $(w, '#pbot-fac-menus [data-ligar-menu]').disabled);
  const post = async b => (await fetch(BASE + '/acao', { method: 'POST', body: JSON.stringify(b) })).json();
  let r = await post({ acao: 'fac_menu_salvar', dados: {} });
  check('servidor recusa salvar sem Editar', r.ok === false && /Editar/.test(r.erro), JSON.stringify(r));
  w.close(); w = abrir(3);
  await ate(() => linhas(w).length === 2);
  r = await post({ acao: 'fac_menu_excluir', id: 1 });
  check('servidor recusa excluir sem Excluir', r.ok === false && /Excluir/.test(r.erro), JSON.stringify(r));
  w.close();
  console.log(`ok: ${ok} falhas: ${JSON.stringify(falhas)}`);
  process.exit(falhas.length ? 1 : 0);
})();
