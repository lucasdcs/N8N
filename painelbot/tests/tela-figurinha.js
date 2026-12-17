// Teste de tela da painelbot 0.6.4: figurinha na mensagem nova (painel.js real no jsdom; acao.php e dados.php reais, GLPI simulado, Postgres de teste).
// Uso: npm i jsdom@24 (fora do plugin) ; php -S 127.0.0.1:8765 tests/servidor-teste.php ; NODE_PATH=... node tests/tela-figurinha.js
const { JSDOM } = require('jsdom'); const fs = require('fs'); const path = require('path'); const { execSync } = require('child_process');
const JS = fs.readFileSync(path.join(__dirname, '..', 'public/js/painel.js'), 'utf8');
const BASE = 'http://127.0.0.1:8765';
const sql = q => execSync(`psql -h ${process.env.PGH || '/tmp/pg'} -p ${process.env.PGP || 5499} -U ixc -d ixc -tAc "${q.replace(/"/g, '\\"')}"`).toString().trim();
let ok = 0; const falhas = [];
const check = (n, c, x) => { if (c) ok++; else { falhas.push(n); console.log('  ✘', n, x === undefined ? '' : '\n' + x); } };
const espera = ms => new Promise(r => setTimeout(r, ms));
async function ate(f, ms = 4000) { const t = Date.now(); while (Date.now() - t < ms) { try { if (f()) return true; } catch (e) {} await espera(30); } return false; }
// imagem de teste gerada pelo GD do PHP (PNG 300x200 com um círculo)
const PNG = execSync(`php -r '$i=imagecreatetruecolor(300,200);imagealphablending($i,false);imagesavealpha($i,true);imagefill($i,0,0,imagecolorallocatealpha($i,0,0,0,127));imagefilledellipse($i,150,100,180,180,imagecolorallocate($i,250,200,0));imagepng($i);'`);
function abrir(m) {
  fs.writeFileSync(path.join(__dirname, 'direitos.json'), JSON.stringify({ plugin_painelbot_mensagens: m, plugin_painelbot_perguntas: 7 }));
  const D = { mensagens: { ver: !!(m & 1), editar: !!(m & 2), excluir: !!(m & 4) }, perguntas: { ver: true, editar: true, excluir: true } };
  const html = `<html><head><meta property="glpi:csrf_token" content="x"></head><body><div id="pbot" data-api="${BASE}/dados" data-acao="${BASE}/acao" data-direitos='${JSON.stringify(D)}'>
    <span id="pbot-status"></span><div id="pbot-erro" hidden></div>
    <section class="pbot-sec" data-sec="mensagens"><div class="pbot-msg"><div class="pbot-msg-lista"><input type="search" id="pbot-busca-msg"><div class="pbot-chips" id="pbot-msg-filtros"></div><div id="pbot-msg-itens"></div></div><div class="pbot-msg-ed" id="pbot-msg-ed"></div></div></section>
  </div></body></html>`;
  const dom = new JSDOM(html, { runScripts: 'outside-only', url: BASE + '/' });
  const w = dom.window;
  w.fetch = (u, o) => fetch(new URL(u, BASE), o);
  w.confirm = () => true;
  w.eval(JS);
  w.dispatchEvent(new w.Event('load'));
  return w;
}
const $ = (w, s) => w.document.querySelector(s);
const $$ = (w, s) => Array.from(w.document.querySelectorAll(s));
const bt = (w, txt) => Array.from(w.document.querySelectorAll('button')).find(b => b.textContent.trim().startsWith(txt));
const digitar = (w, elx, v) => { elx.value = v; elx.dispatchEvent(new w.Event('input')); };
const item = (w, titulo) => $$(w, '.pbot-msg-item').find(b => b.querySelector('.pbot-msg-t').firstChild.textContent === titulo);
const escolher = (w, inp, buf, nome, tipo) => {
  const f = new w.File([new Uint8Array(buf)], nome, { type: tipo });
  Object.defineProperty(inp, 'files', { value: [f], configurable: true });
  inp.dispatchEvent(new w.Event('change'));
};
const ordemPrevia = w => Array.from($(w, '#pbot-msg-ed .pbot-wa').children).map(c => c.className.includes('pbot-wa-fig') ? 'fig' : c.className.includes('pbot-wa-bolha') ? 'texto' : '').filter(Boolean).join(',');

(async () => {
  execSync(path.join(__dirname, 'reset-banco.sh') + ' 2>/dev/null');
  let w = abrir(7);
  check('carregou', await ate(() => $$(w, '.pbot-msg-item').length === 55));
  bt(w, 'Nova mensagem').click();
  const [iNome] = $$(w, '#pbot-msg-ed input.form-control'); const [iFr, iTx] = $$(w, '#pbot-msg-ed textarea');
  const fIn = $(w, '#pbot-msg-ed .pbot-fig input[type=file]');
  check('campo Figurinha (opcional) na nova', !!fIn && $$(w, '#pbot-msg-ed .pbot-rot').some(l => l.textContent === 'Figurinha (opcional)'));
  check('sem figurinha: "Sem figurinha." e ordem escondida', $(w, '.pbot-fig-info').textContent === 'Sem figurinha.' && $(w, '.pbot-fig-ordlin').hidden);
  digitar(w, iNome, 'Bom dia do bot'); digitar(w, iFr, 'bom dia bot'); digitar(w, iTx, 'Bom dia, pessoal! ☀️');
  check('prévia só com texto', ordemPrevia(w) === 'texto', ordemPrevia(w));
  // arquivo errado
  escolher(w, fIn, Buffer.from('GIF89a'), 'anim.gif', 'image/gif');
  check('GIF recusado na tela', /PNG, JPG ou WebP/.test($(w, '#pbot-ret-texto').textContent) && $(w, '.pbot-fig-info').textContent === 'Sem figurinha.');
  escolher(w, fIn, PNG, 'sol.png', 'image/png');
  check('escolheu: "Nova: sol.png"', await ate(() => /^Nova: sol\.png/.test($(w, '.pbot-fig-info').textContent)), $(w, '.pbot-fig-info').textContent);
  check('… ordem aparece (padrão Depois)', !$(w, '.pbot-fig-ordlin').hidden && $(w, '.pbot-fig-ordem').value === 'depois');
  check('… miniatura local', /^data:image\/png;base64,/.test($(w, '.pbot-fig-img img').src));
  check('… prévia texto e depois figurinha', ordemPrevia(w) === 'texto,fig', ordemPrevia(w));
  const sel = $(w, '.pbot-fig-ordem'); sel.value = 'antes'; sel.dispatchEvent(new w.Event('change'));
  check('ordem Antes: prévia figurinha e depois texto', ordemPrevia(w) === 'fig,texto', ordemPrevia(w));
  check('Criar habilitado', !bt(w, 'Criar mensagem').disabled);
  bt(w, 'Criar mensagem').click();
  check('criou', await ate(() => /Mensagem criada.*figurinha sai com o whatsapp-ixc 0\.6\.13/.test(($(w, '#pbot-ret-texto') || {}).textContent || '')), ($(w, '#pbot-ret-texto') || {}).textContent);
  check('banco: figurinha antes, WebP até 100 KB', sql("SELECT ordem||'|'||(octet_length(webp) <= 102400)::text||'|'||encode(substr(webp,9,4),'escape')||'|'||nome_original||'|'||atualizado_por FROM ixc.mensagens_figurinha WHERE chave='resp.1'") === 'antes|true|WEBP|sol.png|Fulano GLPI');
  check('lista: etiqueta de figurinha', !!item(w, 'Bom dia do bot').querySelector('.pbot-tag.fig'));
  const img = $(w, '#pbot-msg-ed .pbot-fig-img img');
  check('editor: miniatura vem do servidor (acao=figurinha&v=)', img && /\/dados\?acao=figurinha&chave=resp\.1&v=[0-9a-f]{12}$/.test(img.src), img && img.src);
  const r = await fetch(img.src);
  const b = Buffer.from(await r.arrayBuffer());
  check('dados.php devolve image/webp', r.status === 200 && /image\/webp/.test(r.headers.get('content-type')) && b.slice(8, 12).toString() === 'WEBP', r.status + ' ' + r.headers.get('content-type'));
  const r404 = await fetch(BASE + '/dados?acao=figurinha&chave=escala.cabecalho');
  check('sem figurinha: 404', r404.status === 404);
  check('info da gravada: nome · KB · data por', /^sol\.png · \d+ KB · \d\d\/\d\d\/\d{4} \d\d:\d\d por Fulano GLPI$/.test($(w, '.pbot-fig-info').textContent), $(w, '.pbot-fig-info').textContent);
  check('Salvar desabilitado sem mudança', bt(w, 'Salvar').disabled);
  // mudar a ordem
  const sel2 = $(w, '.pbot-fig-ordem'); sel2.value = 'depois'; sel2.dispatchEvent(new w.Event('change'));
  check('mudar só a ordem habilita Salvar', !bt(w, 'Salvar').disabled && ordemPrevia(w) === 'texto,fig');
  bt(w, 'Salvar').click();
  check('salvou a ordem', await ate(() => sql("SELECT ordem FROM ixc.mensagens_figurinha WHERE chave='resp.1'") === 'depois'));
  check('histórico tem a mudança', sql("SELECT depois FROM ixc.mensagens_hist WHERE chave='resp.1' ORDER BY id DESC LIMIT 1") === '(figurinha depois do texto)');
  // remover
  await ate(() => !!$(w, '#pbot-msg-ed .pbot-fig .pbot-multi-it input'));
  const rm = $(w, '#pbot-msg-ed .pbot-fig .pbot-multi-it input');
  check('caixa Remover a figurinha', !!rm && /Remover a figurinha/.test(rm.parentNode.textContent));
  rm.checked = true; rm.dispatchEvent(new w.Event('change'));
  check('remover: aviso e prévia sem figurinha', $(w, '.pbot-fig-info').textContent === 'A figurinha será removida ao salvar.' && ordemPrevia(w) === 'texto' && !bt(w, 'Salvar').disabled);
  bt(w, 'Salvar').click();
  check('removeu no banco', await ate(() => sql("SELECT count(*) FROM ixc.mensagens_figurinha") === '0'));
  check('lista sem etiqueta', await ate(() => !item(w, 'Bom dia do bot').querySelector('.pbot-tag.fig')));
  // pôr de novo numa mensagem existente
  escolher(w, $(w, '#pbot-msg-ed .pbot-fig input[type=file]'), PNG, 'de-novo.png', 'image/png');
  check('escolheu de novo', await ate(() => /^Nova: de-novo\.png/.test($(w, '.pbot-fig-info').textContent)));
  bt(w, 'Salvar').click();
  check('incluiu na existente (ordem padrão depois)', await ate(() => sql("SELECT ordem||'|'||nome_original FROM ixc.mensagens_figurinha WHERE chave='resp.1'") === 'depois|de-novo.png'));

  // ---------------- só Visualizar: vê a figurinha, não troca
  w = abrir(1);
  check('só ver: carregou', await ate(() => !!item(w, 'Bom dia do bot')));
  item(w, 'Bom dia do bot').click();
  check('só ver: miniatura, sem arquivo e sem remover', await ate(() => !!$(w, '#pbot-msg-ed .pbot-fig-img img')) && !$(w, '#pbot-msg-ed .pbot-fig input[type=file]') && !$(w, '#pbot-msg-ed .pbot-fig .pbot-multi-it'));
  check('só ver: ordem desabilitada', $(w, '.pbot-fig-ordem').disabled);
  check('só ver: prévia com a figurinha', ordemPrevia(w) === 'texto,fig');
  // o servidor recusa sem Editar
  const rr = await (await fetch(BASE + '/acao', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ acao: 'mensagem_editar_nova', chave: 'resp.1', titulo: 'Bom dia do bot', texto: 'x', frases: ['bom dia bot'], grupos: 'todos', figurinha: { remover: true } }) })).json();
  check('servidor recusa sem Editar', rr.ok === false && /Editar/.test(rr.erro), JSON.stringify(rr));

  // ---------------- banco sem a tabela (sql/01 da 0.6.4 não rodou)
  sql('DROP TABLE ixc.mensagens_figurinha');
  w = abrir(7);
  check('sem tabela: carregou', await ate(() => !!item(w, 'Bom dia do bot')));
  item(w, 'Bom dia do bot').click();
  check('sem tabela: aviso do sql/01 e sem campo de arquivo', await ate(() => $$(w, '#pbot-msg-ed .pbot-pq-nota').some(n => /sql\/01-mensagens-perguntas\.sql desta versão/.test(n.textContent))) && !$(w, '#pbot-msg-ed .pbot-fig'));
  digitar(w, $$(w, '#pbot-msg-ed textarea')[1], 'Bom dia, editado.');
  bt(w, 'Salvar').click();
  check('sem tabela: editar o texto continua funcionando', await ate(() => sql("SELECT texto_padrao FROM ixc.mensagens WHERE chave='resp.1'") === 'Bom dia, editado.'));
  const r2 = await fetch(BASE + '/dados?acao=figurinha&chave=resp.1');
  check('sem tabela: figurinha 404', r2.status === 404);

  console.log('ok: ' + ok + ' falhas: ' + JSON.stringify(falhas));
  process.exit(falhas.length ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });
