// 0.6.2: paginação (Variáveis, FAC, Últimos envios), variáveis recolhíveis e "Enviado para", no jsdom com o painel.js real.
// Uso: tests/reset-banco-fac.sh ; php -S 127.0.0.1:8765 tests/servidor-teste.php ; NODE_PATH=... node tests/tela-paginas.js
const { JSDOM } = require('jsdom'); const fs = require('fs'); const path = require('path'); const { execSync } = require('child_process');
const JS = fs.readFileSync(path.join(__dirname, '..', 'public/js/painel.js'), 'utf8');
const BASE = 'http://127.0.0.1:8765';
const sql = q => execSync(`psql -h ${process.env.PGH || '/tmp/pg'} -p ${process.env.PGP || 5499} -U ixc -d ixc -v ON_ERROR_STOP=1 -q -tA`, { input: q }).toString().trim();
let ok = 0; const falhas = [];
const check = (n, c, x) => { if (c) ok++; else { falhas.push(n); console.log('  ✘', n, x === undefined ? '' : '\n' + x); } };
const espera = ms => new Promise(r => setTimeout(r, ms));
async function ate(f, ms = 4000) { const t = Date.now(); while (Date.now() - t < ms) { try { if (f()) return true; } catch (e) {} await espera(30); } return false; }

sql(`INSERT INTO ixc.fac_liberados (fone, nome) SELECT '55419999100' || lpad(g::text, 2, '0'), 'Pessoa ' || lpad(g::text, 2, '0') FROM generate_series(1, 23) g;
  INSERT INTO ixc.fac_menus (nome, texto, ordem) SELECT 'Menu extra ' || lpad(g::text, 2, '0'), 'x', 10 + g FROM generate_series(1, 11) g;
  INSERT INTO ixc.fac_log (fone, status, pergunta) SELECT '5541999990000', 'enviado', 'pergunta ' || g FROM generate_series(1, 75) g;
  INSERT INTO ixc.fac_log (ts, fone, status, pergunta) VALUES (now() - interval '100 days', '5541999990000', 'enviado', 'muito velha');
  INSERT INTO ixc.mensagens (chave, grupo, ordem, titulo, wf, texto_padrao, criada_painel) SELECT 'var.v' || lpad(g::text, 2, '0'), 'variaveis', g, 'descricao', '03', 'valor completo da variavel ' || g, true FROM generate_series(1, 13) g;
  INSERT INTO ixc.eventos (ts, empresa, grupo, status, protocolo, texto) SELECT now() - (g || ' hours')::interval, 'A', '5541999990001@c.us', 'ok', 'P' || lpad(g::text, 3, '0'), 'aviso' FROM generate_series(1, 27) g;`);

const tab = id => `<div class="pbot-tabela-wrap"><table class="pbot-tabela" id="${id}"></table></div>`;
function abrir(lembrado) {
  fs.writeFileSync(path.join(__dirname, 'direitos.json'), JSON.stringify({ plugin_painelbot_fac: 7, plugin_painelbot_mensagens: 7 }));
  const D = { fac: { ver: true, editar: true, excluir: true }, mensagens: { ver: true, editar: true, excluir: true } };
  const html = `<html><head><meta property="glpi:csrf_token" content="x"></head><body><div id="pbot" data-api="${BASE}/dados/fac,variaveis" data-acao="${BASE}/acao" data-direitos='${JSON.stringify(D)}'>
    <span id="pbot-status"></span><div id="pbot-erro" hidden></div>
    <section class="pbot-sec" data-sec="fac"><div id="pbot-fac-modo"></div>${tab('pbot-fac-itens')}${tab('pbot-fac-menus')}<div id="pbot-fac-liberar"></div>${tab('pbot-fac-liberados')}${tab('pbot-fac-log')}</section>
    <section class="pbot-sec" data-sec="variaveis"><div>${tab('pbot-variaveis')}<div id="pbot-var-form"></div>${tab('pbot-variaveis-bot')}<div id="pbot-varbot-form"></div></div></section>
    <section class="pbot-sec" data-sec="eventos">${tab('pbot-eventos')}</section></div></body></html>`;
  const w = new JSDOM(html, { runScripts: 'outside-only', url: BASE + '/' }).window;
  w.fetch = (u, o) => fetch(new URL(u, BASE), o); w.confirm = () => true;
  Object.entries(lembrado || {}).forEach(([k, v]) => w.localStorage.setItem(k, v));
  w.eval(JS); w.dispatchEvent(new w.Event('load'));
  return w;
}
const $ = (w, s) => w.document.querySelector(s);
const $$ = (w, s) => Array.from(w.document.querySelectorAll(s));
const linhas = (w, id) => $$(w, `#${id} tbody tr`);
const info = (w, id) => ($(w, `#${id}-pag .pbot-pag-info`) || {}).textContent;
const pag = (w, id, qual) => $(w, `#${id}-pag [data-pag="${qual}"]`);
const por = (w, id, n) => { const s = pag(w, id, 'por'); s.value = String(n); s.dispatchEvent(new w.Event('change')); };
const txt = (w, id) => $(w, '#' + id).textContent;

(async () => {
  let w = abrir();
  check('carregou', await ate(() => linhas(w, 'pbot-eventos').length === 10 && linhas(w, 'pbot-fac-liberados').length === 10));
  // variáveis
  check('variáveis: 10 por página', linhas(w, 'pbot-variaveis').length === 10 && info(w, 'pbot-variaveis') === '1–10 de 13');
  check('variáveis: recolhidas por padrão', $$(w, '#pbot-variaveis [aria-expanded="false"]').length === 10 && !$(w, '#pbot-variaveis .pbot-var-valor'));
  linhas(w, 'pbot-variaveis')[0].children[3].click();
  check('clique na linha expande', $$(w, '#pbot-variaveis .pbot-var-valor').length === 1 && /valor completo da variavel 1/.test($(w, '#pbot-variaveis .pbot-var-valor').textContent));
  linhas(w, 'pbot-variaveis')[0].children[3].click();
  check('clique de novo recolhe', !$(w, '#pbot-variaveis .pbot-var-valor'));
  $(w, '#pbot-variaveis .pbot-var-alternar').click();
  check('o nome (botão) também expande', $$(w, '#pbot-variaveis .pbot-var-valor').length === 1);
  $(w, '#pbot-variaveis button[title^="Editar"]').click();
  check('editar não recolhe a linha', $$(w, '#pbot-variaveis .pbot-var-valor').length === 1 && $(w, '#pbot-var-form').textContent.length > 0);
  pag(w, 'pbot-variaveis', 'proxima').click();
  check('página 2', linhas(w, 'pbot-variaveis').length === 3 && info(w, 'pbot-variaveis') === '11–13 de 13' && pag(w, 'pbot-variaveis', 'proxima').disabled);
  pag(w, 'pbot-variaveis', 'anterior').click();
  check('linha continua expandida ao voltar', $$(w, '#pbot-variaveis .pbot-var-valor').length === 1);
  check('variáveis do bot paginadas', linhas(w, 'pbot-variaveis-bot').length === 10 && /^1–10 de \d\d$/.test(info(w, 'pbot-variaveis-bot')));
  // FAC: cada lista tem a sua paginação
  check('itens', linhas(w, 'pbot-fac-itens').length === 3 && info(w, 'pbot-fac-itens') === '1–3 de 3');
  check('menus', info(w, 'pbot-fac-menus') === '1–10 de 12');
  check('liberados', info(w, 'pbot-fac-liberados') === '1–10 de 23');
  check('log: só 3 meses e além dos 60', info(w, 'pbot-fac-log') === '1–10 de 75' && !/muito velha/.test(txt(w, 'pbot-fac-log')));
  pag(w, 'pbot-fac-liberados', 'ultima').click();
  check('liberados na última', info(w, 'pbot-fac-liberados') === '21–23 de 23');
  check('as outras listas não se mexem', info(w, 'pbot-fac-menus') === '1–10 de 12' && info(w, 'pbot-fac-log') === '1–10 de 75');
  por(w, 'pbot-fac-log', 50);
  check('log: 50 por página', linhas(w, 'pbot-fac-log').length === 50 && info(w, 'pbot-fac-log') === '1–50 de 75' && info(w, 'pbot-fac-liberados') === '21–23 de 23');
  await w.pbot.recarregar();
  check('recarregar mantém página e tamanho', info(w, 'pbot-fac-liberados') === '21–23 de 23' && info(w, 'pbot-fac-log') === '1–50 de 75');
  check('um só rodapé por tabela', $$(w, '.pbot-pag').length === 7, $$(w, '.pbot-pag').map(x => x.id).join(' '));
  // excluir o último item da última página volta uma página
  pag(w, 'pbot-fac-menus', 'ultima').click();
  sql("DELETE FROM ixc.fac_menus WHERE nome IN ('Menu extra 10', 'Menu extra 11')");
  await w.pbot.recarregar();
  check('página some: volta para a anterior', info(w, 'pbot-fac-menus') === '1–10 de 10');
  // últimos envios (paginação no servidor)
  check('envios 1–10 de 27', await ate(() => info(w, 'pbot-eventos') === '1–10 de 27') && /P001/.test(txt(w, 'pbot-eventos')));
  check('coluna Enviado para', /Enviado para/.test(txt(w, 'pbot-eventos')) && /\(41\) 99999-0001/.test(txt(w, 'pbot-eventos')));
  pag(w, 'pbot-eventos', 'proxima').click();
  check('envios página 2', await ate(() => info(w, 'pbot-eventos') === '11–20 de 27' && /P011/.test(txt(w, 'pbot-eventos'))));
  por(w, 'pbot-eventos', 25);
  check('envios 25 por página', await ate(() => info(w, 'pbot-eventos') === '1–25 de 27' && linhas(w, 'pbot-eventos').length === 25));
  check('escolha lembrada', w.localStorage.getItem('pbot.por.pbot-eventos') === '25');
  w.close();
  w = abrir({ 'pbot.por.pbot-eventos': '50', 'pbot.por.pbot-fac-liberados': 'lixo' });
  check('reabre com o tamanho lembrado; valor inválido vira 10', await ate(() => info(w, 'pbot-eventos') === '1–27 de 27' && info(w, 'pbot-fac-liberados') === '1–10 de 23'));
  sql('TRUNCATE ixc.eventos'); await w.pbot.recarregar();
  check('sem envios: aviso e sem rodapé', await ate(() => /últimos 3 meses/.test(txt(w, 'pbot-eventos')) && !$(w, '#pbot-eventos-pag')));
  w.close();
  console.log('ok:', ok, 'falhas:', JSON.stringify(falhas)); process.exit(falhas.length ? 1 : 0);
})();
