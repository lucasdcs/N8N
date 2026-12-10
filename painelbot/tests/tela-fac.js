// Teste de tela da painelbot 0.6.0 (aba FAC): painel.js real no jsdom; gravações no acao.php real (GLPI simulado) + Postgres de teste com o FAC.
// Uso: tests/reset-banco-fac.sh ; php -S 127.0.0.1:8765 tests/servidor-teste.php ; NODE_PATH=/tmp/nm/node_modules node tests/tela-fac.js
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

(async () => {
  let w = abrir(7);
  check('carrega os 3 itens iniciais', await ate(() => linhas(w).length === 3));
  check('linha: nome, palavras, só texto', /TP-Link AC20/.test(linhas(w)[0].textContent) && /ac20, tp-link, tplink/.test(linhas(w)[0].textContent) && /só texto/.test(linhas(w)[0].textContent));
  check('cartão do modo: desligado', /DESLIGADO/.test($(w, '#pbot-fac-modo').textContent));
  check('4 botões de modo', $$(w, '#pbot-fac-modo [data-modo]').length === 4);

  // modo EU
  $(w, '#pbot-fac-modo [data-modo="EU"]').click();
  check('modo EU gravado', await ate(() => sql("SELECT valor FROM ixc.parametros WHERE chave='fac_modo'") === 'EU'));
  check('cartão mostra EU', await ate(() => $$(w, '#pbot-fac-modo .pbot-chips .pbot-st').some(x => x.textContent === 'EU')));
  // TODOS pede confirmação
  $(w, '#pbot-fac-modo [data-modo="TODOS"]').click();
  const conf = $(w, '#pbot-fac-modo .pbot-op-confirma:not([hidden])');
  check('TODOS abre a confirmação', !!conf && /Digite TODOS/.test(conf.textContent));
  digitar(w, $(w, '[data-confirma]'), 'talvez'); bt(w, 'Confirmar', conf).click();
  check('TODOS errado: recusa e não grava', await ate(() => /digite TODOS/.test($(w, '#pbot-fac-modo .pbot-retorno').textContent)) && sql("SELECT valor FROM ixc.parametros WHERE chave='fac_modo'") === 'EU');
  digitar(w, $(w, '[data-confirma]'), 'TODOS'); bt(w, 'Confirmar', $(w, '#pbot-fac-modo .pbot-op-confirma:not([hidden])')).click();
  check('TODOS confirmado', await ate(() => sql("SELECT valor FROM ixc.parametros WHERE chave='fac_modo'") === 'TODOS'));
  await ate(() => $$(w, '#pbot-fac-modo [data-modo]').length === 4);
  $(w, '#pbot-fac-modo [data-modo="LISTA"]').click();
  check('volta para LISTA', await ate(() => sql("SELECT valor FROM ixc.parametros WHERE chave='fac_modo'") === 'LISTA'));
  // limite por hora
  await ate(() => $(w, '#pbot-fac-modo input[type=number]'));
  digitar(w, $(w, '#pbot-fac-modo input[type=number]'), '3'); bt(w, 'Salvar limite').click();
  check('limite 3 gravado', await ate(() => sql("SELECT valor FROM ixc.parametros WHERE chave='fac_max_hora'") === '3'));

  // novo item com PDF
  bt(w, 'Novo item').click();
  check('form: PDF vem antes do texto', campo(w, 'arquivo').compareDocumentPosition(campo(w, 'texto')) & 4);
  check('form: contador de caracteres', /0 \/ 1000/.test(campo(w, 'texto').textContent));
  digitar(w, campo(w, 'titulo').querySelector('input'), 'Switch Novo');
  digitar(w, campo(w, 'palavras').querySelector('input'), 'sw24, Switch-Novo');
  digitar(w, campo(w, 'texto').querySelector('textarea'), '🤖 FAC: Manual do switch novo.');
  check('contador atualiza', /\d+ \/ 1000/.test(campo(w, 'texto').textContent) && !/^0 \//.test(campo(w, 'texto').querySelector('.pbot-dica').textContent));
  const fi = campo(w, 'arquivo').querySelector('input[type=file]');
  const arq = new w.File(['%PDF-1.4\nmanual do switch\n%%EOF'], 'Central - Switch.pdf', { type: 'application/pdf' });
  Object.defineProperty(fi, 'files', { value: [arq] }); fi.dispatchEvent(new w.Event('change'));
  check('mostra o PDF escolhido', await ate(() => /Novo PDF: Central - Switch\.pdf/.test(campo(w, 'arquivo').textContent)));
  bt(w, 'Salvar', $(w, '.pbot-modal')).click();
  check('item criado com PDF', await ate(() => sql("SELECT arquivo_nome || '|' || length(arquivo) || '|' || palavras_norm::text FROM ixc.fac_artigos WHERE titulo='Switch Novo'").startsWith('Central - Switch.pdf|')));
  check('palavras_norm do banco', sql("SELECT palavras_norm::text FROM ixc.fac_artigos WHERE titulo='Switch Novo'") === '{sw24,"switch novo"}');
  check('lista ganhou a linha com o PDF', await ate(() => linhas(w).length === 4 && /Central - Switch\.pdf/.test(linhas(w)[3].textContent)));
  check('aviso no topo', /criado/.test($(w, '#pbot-retorno-topo').textContent));

  // erro de validação aparece no formulário (palavra de outro item)
  bt(w, 'Novo item').click();
  digitar(w, campo(w, 'titulo').querySelector('input'), 'Repetido'); digitar(w, campo(w, 'palavras').querySelector('input'), 'huawei'); digitar(w, campo(w, 'texto').querySelector('textarea'), 'x');
  bt(w, 'Salvar', $(w, '.pbot-modal')).click();
  check('erro de palavra repetida no formulário', await ate(() => /Huawei AX2S/.test($(w, '.pbot-modal .pbot-retorno').textContent)));
  bt(w, 'Cancelar', $(w, '.pbot-modal')).click();
  check('cancelar fecha', !$(w, '.pbot-modal'));
  // PDF grande demais barrado no navegador
  bt(w, 'Novo item').click();
  const fi2 = campo(w, 'arquivo').querySelector('input[type=file]');
  Object.defineProperty(fi2, 'files', { value: [{ name: 'g.pdf', size: 9 * 1048576, type: 'application/pdf' }] }); fi2.dispatchEvent(new w.Event('change'));
  check('PDF > 5 MB barrado', /limite aqui é 5 MB/.test(campo(w, 'arquivo').textContent));
  bt(w, 'Cancelar', $(w, '.pbot-modal')).click();

  // editar: remover PDF
  $$(w, '#pbot-fac-itens button[title^="Editar"]')[3].click();
  check('editar mostra o PDF atual', /PDF atual: Central - Switch\.pdf/.test(campo(w, 'arquivo').textContent));
  campo(w, 'arquivo').querySelector('input[type=checkbox]').click();
  digitar(w, campo(w, 'texto').querySelector('textarea'), 'Texto sem PDF agora.');
  bt(w, 'Salvar', $(w, '.pbot-modal')).click();
  check('PDF removido', await ate(() => sql("SELECT (arquivo IS NULL)::text || '|' || texto FROM ixc.fac_artigos WHERE titulo='Switch Novo'") === 'true|Texto sem PDF agora.'));
  // ligar/desligar
  await ate(() => linhas(w).length === 4);
  $(w, '#pbot-fac-itens [data-ligar]').click();
  check('desativar pela tabela', await ate(() => sql("SELECT ativo FROM ixc.fac_artigos ORDER BY ordem, id LIMIT 1") === 'f'));
  // liberados
  await ate(() => $(w, '[data-lib-fone]'));
  digitar(w, $(w, '[data-lib-nome]'), 'Maria Campo'); digitar(w, $(w, '[data-lib-fone]'), '(41) 99999-0001'); bt(w, 'Liberar número').click();
  check('número liberado', await ate(() => sql("SELECT fone || '|' || nome FROM ixc.fac_liberados") === '5541999990001|Maria Campo'));
  check('tabela mostra o número formatado', await ate(() => /Maria Campo/.test($(w, '#pbot-fac-liberados').textContent) && /99999/.test($(w, '#pbot-fac-liberados').textContent)));
  digitar(w, $(w, '[data-lib-fone]'), '41 9999-90001'); bt(w, 'Liberar número').click();
  check('repetido recusado', await ate(() => /já está na lista/.test($(w, '#pbot-fac-liberar .pbot-retorno') ? $(w, '#pbot-fac-liberar .pbot-retorno').textContent : '')));
  let xl = $(w, '#pbot-fac-liberados button[title^="Excluir"]'); xl.click(); xl.click();
  check('remover liberado (2 cliques)', await ate(() => sql('SELECT count(*) FROM ixc.fac_liberados') === '0'));
  // log
  sql("INSERT INTO ixc.fac_log (fone, artigo_id, status, motivo, pergunta) SELECT '5541999990001', id, 'enviado', NULL, 'manual do ax2s' FROM ixc.fac_artigos WHERE titulo = 'Huawei AX2S'");
  await w.pbot.recarregar();
  check('log aparece', await ate(() => /Huawei AX2S/.test($(w, '#pbot-fac-log').textContent) && /enviado/.test($(w, '#pbot-fac-log').textContent)));
  check('cartão: respostas 24h', /1 respostas nas últimas 24 h/.test($(w, '#pbot-fac-modo').textContent));
  // excluir item (2 cliques)
  let xi = $$(w, '#pbot-fac-itens button[title^="Excluir"]')[3]; xi.click(); xi.click();
  check('item excluído', await ate(() => sql("SELECT count(*) FROM ixc.fac_artigos WHERE titulo='Switch Novo'") === '0'));
  const aud = sql("SELECT count(*) FROM ixc.painel_auditoria WHERE quem='Fulano GLPI' AND acao LIKE 'fac_%'");
  check('auditoria com o nome do usuário do GLPI', +aud >= 6, aud);

  // só leitura: sem botões de edição
  w.close(); w = abrir(1);
  check('leitura: vê os itens', await ate(() => linhas(w).length === 3));
  check('leitura: sem Novo item, sem lápis, sem lixeira, sem modo', !bt(w, 'Novo item') && !$(w, '#pbot-fac-itens button[title^="Editar"]') && !$(w, '#pbot-fac-itens button[title^="Excluir"]') && $$(w, '#pbot-fac-modo [data-modo]').length === 0 && !$(w, '[data-lib-fone]'));
  // editar sem excluir: o servidor recusa mesmo que alguém force a chamada
  w.close(); w = abrir(3);
  await ate(() => linhas(w).length === 3);
  check('editar sem excluir: lápis sim, lixeira não', !!$(w, '#pbot-fac-itens button[title^="Editar"]') && !$(w, '#pbot-fac-itens button[title^="Excluir"]'));
  const r = await (await fetch(BASE + '/acao', { method: 'POST', body: JSON.stringify({ acao: 'fac_item_excluir', id: 1 }) })).json();
  check('servidor recusa Excluir sem o direito', r.ok === false && /Excluir/.test(r.erro), JSON.stringify(r));
  const r2 = await (await fetch(BASE + '/acao', { method: 'POST', body: JSON.stringify({ acao: 'fac_modo', modo: 'LISTA', max_hora: 6 }) })).json();
  check('servidor aceita Editar', r2.ok === true, JSON.stringify(r2));
  w.close();
  console.log(`ok: ${ok} falhas: ${JSON.stringify(falhas)}`);
  process.exit(falhas.length ? 1 : 0);
})();
