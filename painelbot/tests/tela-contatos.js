// Teste de tela da painelbot 0.6.3 (contatos no item do FAC): painel.js real no jsdom; grava pelo acao.php real + Postgres de teste.
// Uso: tests/reset-banco-fac.sh ; php -S 127.0.0.1:8765 tests/servidor-teste.php ; NODE_PATH=... node tests/tela-contatos.js
const { JSDOM } = require('jsdom'); const fs = require('fs'); const path = require('path'); const { execSync } = require('child_process');
const JS = fs.readFileSync(path.join(__dirname, '..', 'public/js/painel.js'), 'utf8');
const BASE = 'http://127.0.0.1:8765';
const sql = q => execSync(`psql -h ${process.env.PGH || '/tmp/pg'} -p ${process.env.PGP || 5499} -U ixc -d ixc -tAc "${q.replace(/"/g, '\\"')}"`).toString().trim();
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
const linhas = w => $$(w, '#pbot-fac-itens tbody tr');
const campo = (w, k) => $(w, `.pbot-modal [data-k="${k}"]`);

const sel = (w, e, v) => { e.value = String(v); e.dispatchEvent(new w.Event('change', { bubbles: true })); };
const add = w => $(w, '.pbot-modal [data-add]');
const fmt = w => $(w, '.pbot-modal [data-k="formato"] select');
const escolhidos = w => $$(w, '.pbot-modal [data-contato]').map(r => +r.getAttribute('data-contato'));
const previa = w => $(w, '.pbot-modal [data-k="contatos"] .pbot-previa').textContent;
const linha = (w, t) => linhas(w).find(l => l.textContent.includes(t));
const editar = (w, t) => linha(w, t).querySelector('button[title^="Editar"]').click();
const salvar = w => bt(w, 'Salvar', $(w, '.pbot-modal')).click();

(async () => {
  sql("DELETE FROM ixc.contatos_setor");
  sql("INSERT INTO ixc.contatos_setor (setor,nome,fone,ordem,ativo) VALUES ('financeiro','Ana Fin','5541988880001',1,true),('n2','Beto N2','5541988880002',1,true),('n2','Caio N2','5541988880003',2,false),('n2','Sem Fone','',3,true)");
  const id = n => +sql(`SELECT id FROM ixc.contatos_setor WHERE nome='${n}'`);
  const ana = id('Ana Fin'), beto = id('Beto N2'), caio = id('Caio N2');
  const gravado = () => sql("SELECT contatos_formato || ' ' || contatos::text FROM ixc.fac_artigos WHERE titulo='TP-Link AC20'");

  let w = abrir(7);
  check('lista abre com a coluna Contatos', await ate(() => linhas(w).length === 3) && /Contatos/.test($(w, '#pbot-fac-itens thead').textContent));
  editar(w, 'AC20');
  check('janela com formato e contatos', !!fmt(w) && !!add(w) && fmt(w).value === 'cartao');
  check('lista por setor, sem quem não tem fone', $$(w, '.pbot-modal [data-add] optgroup').length === 2 && !/Sem Fone/.test(add(w).textContent) && /Caio N2.*inativo/.test(add(w).textContent));
  check('prévia sem contatos', /só o texto/.test(previa(w)));
  sel(w, add(w), ana);
  check('prévia do cartão', escolhidos(w).join() === String(ana) && /cartão de contato de Ana Fin/.test(previa(w)));
  check('quem já foi escolhido sai da lista', !/Ana Fin/.test(add(w).textContent));
  sel(w, add(w), beto);
  check('cartão com 2: avisa', /um contato só/.test(previa(w)));
  salvar(w);
  check('servidor recusa e a janela fica', await ate(() => /um contato só/.test($(w, '.pbot-modal .pbot-retorno').textContent)) && gravado() === 'cartao []');
  sel(w, fmt(w), 'texto');
  check('prévia do texto', /🤖 FAC: Contatos\n• Ana Fin: .*\n• Beto N2: /.test(previa(w)), previa(w));
  $$(w, '.pbot-modal [data-contato] [data-sobe]')[1].click();
  check('subir muda a ordem', escolhidos(w).join() === `${beto},${ana}`);
  salvar(w);
  check('grava texto na ordem', await ate(() => gravado() === `texto [${beto}, ${ana}]`), gravado());
  check('tabela mostra', await ate(() => /texto: Beto N2, Ana Fin/.test(linha(w, 'AC20').textContent)));
  editar(w, 'AC20');
  check('reabre com o gravado', fmt(w).value === 'texto' && escolhidos(w).join() === `${beto},${ana}`);
  $(w, `.pbot-modal [data-contato="${beto}"] [data-tira]`).click();
  sel(w, fmt(w), 'cartao');
  sel(w, add(w), caio);
  check('2 no cartão de novo', /um contato só/.test(previa(w)));
  $(w, `.pbot-modal [data-contato="${ana}"] [data-tira]`).click();
  check('só inativo: avisa que vai só o texto', /Nenhum contato ativo/.test(previa(w)));
  salvar(w);
  check('grava cartão', await ate(() => gravado() === `cartao [${caio}]`), gravado());

  // excluir o contato pela ação real tira-o do item
  fs.writeFileSync(path.join(__dirname, 'direitos.json'), JSON.stringify({ plugin_painelbot_cadastros: 7 }));
  const r = await (await fetch(BASE + '/acao', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Glpi-Csrf-Token': 'x', 'X-Requested-With': 'XMLHttpRequest' }, body: JSON.stringify({ acao: 'contato_excluir', id: caio }) })).json();
  check('excluir contato avisa o item', r.ok && /Saiu também do item do FAC: TP-Link AC20/.test(r.aviso || ''), JSON.stringify(r));
  check('e o item fica sem ele', gravado() === 'cartao []', gravado());
  sql(`UPDATE ixc.fac_artigos SET contatos='[${ana}]' WHERE titulo='TP-Link AC20'`);

  w = abrir(1);
  check('só leitura: vê os contatos, sem editar', await ate(() => linhas(w).length === 3) && /cartão: Ana Fin/.test(linha(w, 'AC20').textContent) && !linha(w, 'AC20').querySelector('button[title^="Editar"]'));

  console.log('ok:', ok, 'falhas:', JSON.stringify(falhas)); process.exit(falhas.length ? 1 : 0);
})();
