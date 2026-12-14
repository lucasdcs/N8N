// teste19 - FAC 0.6.8 (menus numerados; inclui a regressao do teste18): nos de codigo do WF 07 com dados falsos (sem n8n, sem banco). Uso: node teste19.js <pasta whatsapp-ixc>
const fs = require('fs'), path = require('path'), assert = require('assert');
const { run } = require('./harness.js');
const raiz = process.argv[2] || path.join(__dirname, '..', '..');
const wf = JSON.parse(fs.readFileSync(path.join(raiz, 'n8n', '07_FAC_Atendimento_WhatsApp.json'), 'utf8'));
const cod = (nome) => wf.nodes.find(n => n.name === nome).parameters.jsCode;
let ok = 0, falhas = 0;
// arrays criados dentro do vm tem outro prototipo: compara por JSON
assert.deepStrictEqual = (a, b, m) => assert.strictEqual(JSON.stringify(a), JSON.stringify(b), m);
const t = (nome, fn) => { try { fn(); ok++; } catch (e) { falhas++; console.log('FALHOU: ' + nome + '\n   ' + e.message.split('\n')[0]); } };

// ---------- Normalizar ----------
const ME = { id: '5541900000001@c.us', lid: '9999999999@lid' };
const hook = (payload, extra) => ({ json: { body: Object.assign({ event: 'message.any', session: 's1', me: ME, payload }, extra || {}) } });
const norm = (payload, extra) => run(cod('FAC: Normalizar'), { item: hook(payload, extra) });
t('grupo fica fora', () => assert.deepStrictEqual(norm({ from: '120363@g.us', body: 'ac20', fromMe: false }), []));
t('status/broadcast e canal fora', () => { assert.deepStrictEqual(norm({ from: 'status@broadcast', body: 'x' }), []); assert.deepStrictEqual(norm({ from: '1@newsletter', body: 'x' }), []); });
t('evento que nao e mensagem', () => assert.deepStrictEqual(norm({ from: '5541999990000@c.us', body: 'x' }, { event: 'session.status' }), []));
t('privado recebido', () => { const r = norm({ id: 'm1', from: '5541999990000@c.us', body: ' ac20 ', fromMe: false, _data: { Info: { PushName: 'Ana' } } }); assert.strictEqual(r.length, 1); const j = r[0].json; assert.strictEqual(j.fone, '5541999990000'); assert.strictEqual(j.self, false); assert.strictEqual(j.texto, 'ac20'); assert.strictEqual(j.chatId, '5541999990000@c.us'); assert.strictEqual(j.nome, 'Ana'); });
t('fromMe para terceiro: nunca', () => assert.deepStrictEqual(norm({ from: '5541900000001@c.us', to: '5541999990000@c.us', body: 'oi', fromMe: true }), []));
t('fromMe na conversa com voce mesmo', () => { const r = norm({ from: '5541900000001@c.us', to: '5541900000001@c.us', body: 'fac status', fromMe: true }); assert.strictEqual(r.length, 1); assert.strictEqual(r[0].json.self, true); assert.strictEqual(r[0].json.fone, '5541900000001'); });
t('fromMe self por lid', () => { const r = norm({ from: '5541900000001@c.us', to: '9999999999@lid', body: 'fac off', fromMe: true }); assert.strictEqual(r.length, 1); assert.strictEqual(r[0].json.self, true); });
t('sem "me" no webhook: fromMe nunca passa', () => assert.deepStrictEqual(norm({ from: '5541900000001@c.us', to: '5541900000001@c.us', body: 'fac off', fromMe: true }, { me: undefined }), []));
t('chat @lid sem alternativo', () => { const r = norm({ from: '1234@lid', body: 'ac20', fromMe: false }); assert.strictEqual(r[0].json.fone, ''); assert.strictEqual(r[0].json.lid, true); });
t('chat @lid com SenderAlt', () => { const r = norm({ from: '1234@lid', body: 'ac20', fromMe: false, _data: { Info: { SenderAlt: '5541988887777@s.whatsapp.net' } } }); assert.strictEqual(r[0].json.fone, '5541988887777'); assert.strictEqual(r[0].json.lid, false); assert.strictEqual(r[0].json.chatId, '1234@lid'); });
t('so midia (sem texto)', () => assert.deepStrictEqual(norm({ from: '5541999990000@c.us', body: '', hasMedia: true }), []));

// ---------- Decidir ----------
const ART = [
  { id: 1, titulo: 'TP-Link AC20', palavras: ['ac20', 'tp link', 'tplink'], texto: '🤖 FAC: Manual do AC20.', tem_arquivo: true },
  { id: 2, titulo: 'Huawei AX2S', palavras: ['ax2s', 'huawei'], texto: '🤖 FAC: Manual do AX2S.', tem_arquivo: true },
  { id: 3, titulo: 'ONU DM986-416 AX30', palavras: ['ax30', 'dm986', 'datacom'], texto: 'Manual da ONU.', tem_arquivo: false },
];
const MENUS = [
  { id: 10, nome: 'Equipamentos', gatilhos: ['manual', 'ajuda', 'menu', 'como faz', 'ativacao', 'como configurar'], texto: '🤖 FAC: Qual equipamento?', opcoes: [{ rotulo: null, a: 1 }, { rotulo: null, a: 2 }, { rotulo: null, a: 3 }] },
  { id: 11, nome: 'Roteadores', gatilhos: ['roteador', 'manual do roteador'], texto: 'Qual roteador?', opcoes: [{ rotulo: 'AC20 da TP-Link', a: 1 }, { rotulo: '', a: 2 }] },
  { id: 12, nome: 'Principal', gatilhos: ['inicio'], texto: 'Escolha:', opcoes: [{ rotulo: null, m: 11 }, { rotulo: 'ONU', a: 3 }, { rotulo: 'sumido', a: 99 }, { rotulo: 'menu desativado', m: 98 }] },
  { id: 13, nome: 'Vazio', gatilhos: ['vazio'], texto: 'Nada', opcoes: [] },
];
const base = { menus: JSON.stringify(MENUS), sessao: null, menus_hora: 0, waha_url: 'http://waha:3000', waha_session: 's1', modo: 'LISTA', max_hora: '6', eh_cadastrado: true, eh_liberado: false, respostas_hora: 0, artigos: JSON.stringify(ART), n_liberados: 1, liberados: 'Ana (5541999990000)' };
const msg = (texto, o) => ({ json: Object.assign({ chatId: '5541999990000@c.us', fone: '5541999990000', lid: false, fromMe: false, self: false, texto, nome: 'Ana' }, o || {}) });
const decide = (texto, c, n) => run(cod('FAC: Decidir'), { item: { json: Object.assign({}, base, c || {}) }, nodes: { 'FAC: Normalizar': [msg(texto, n)] } });
const um = (r) => { assert.strictEqual(r.length, 1); return r[0].json; };
t('NENHUM: silencio', () => assert.deepStrictEqual(decide('ac20', { modo: 'NENHUM' }), []));
t('LISTA cadastrado pergunta equipamento -> PDF', () => { const j = um(decide('como configuro o ax2s?')); assert.strictEqual(j.rota, 'arquivo'); assert.strictEqual(j.artigo_id, 2); assert.strictEqual(j.chatId, '5541999990000@c.us'); assert(j.texto.startsWith('🤖')); });
t('item sem PDF -> texto, com prefixo', () => { const j = um(decide('ax30')); assert.strictEqual(j.rota, 'texto'); assert(j.texto.startsWith('🤖 FAC: ')); });
t('LISTA fora da lista: silencio e nada gravado', () => assert.deepStrictEqual(decide('ac20', { eh_cadastrado: false }), []));
t('LISTA liberado responde', () => assert.strictEqual(um(decide('ac20', { eh_cadastrado: false, eh_liberado: true })).rota, 'arquivo'));
t('EU: terceiro cadastrado nao recebe', () => assert.deepStrictEqual(decide('ac20', { modo: 'EU' }), []));
t('EU: voce mesmo recebe', () => assert.strictEqual(um(decide('ac20', { modo: 'EU' }, { self: true, fromMe: true, fone: '5541900000001' })).rota, 'arquivo'));
t('TODOS: estranho recebe', () => assert.strictEqual(um(decide('huawei', { modo: 'TODOS', eh_cadastrado: false })).artigo_id, 2));
t('sinonimos: tp-link, tplink, "TP Link"', () => { for (const q of ['tp-link', 'TPLINK', 'preciso do tp link']) assert.strictEqual(um(decide(q)).artigo_id, 1, q); });
t('acento/maiuscula', () => assert.strictEqual(um(decide('Configuração do AX2S')).artigo_id, 2));
t('palavra inteira (ac200 nao casa ac20)', () => assert.deepStrictEqual(decide('ac200'), []));
t('mais de um item -> lista dos achados', () => { const j = um(decide('ac20 ou ax2s?')); assert.strictEqual(j.rota, 'cmd'); assert.strictEqual(j.status, 'menu'); assert(j.texto.includes('1 - TP-Link AC20\n2 - Huawei AX2S') && !j.texto.includes('AX30')); assert.deepStrictEqual(JSON.parse(j.params[1]), [{ a: 1 }, { a: 2 }]); });
t('pedido generico -> menu completo', () => { const j = um(decide('como faz uma ativação?')); assert.strictEqual(j.rota, 'cmd'); assert.strictEqual(j.texto, '🤖 FAC: Qual equipamento?\n1 - TP-Link AC20\n2 - Huawei AX2S\n3 - ONU DM986-416 AX30\nResponda com o número.'); });
t('conversa normal sem pedido: silencio', () => { for (const q of ['bom dia', 'a onu caiu no shopping', 'obrigado', 'tá ativo?']) assert.deepStrictEqual(decide(q), [], q); });
t('emoji no comeco (resposta do bot): ignora', () => assert.deepStrictEqual(decide('🤖 FAC: Manual do ac20'), []));
t('limite por hora', () => { const j = um(decide('ac20', { respostas_hora: 6 })); assert.strictEqual(j.rota, 'registrar'); assert.strictEqual(j.status, 'limite'); });
t('limite nao vale para voce mesmo', () => assert.strictEqual(um(decide('ac20', { respostas_hora: 99 }, { self: true, fromMe: true, fone: '5541900000001' })).rota, 'arquivo'));
t('limite 0 = sem limite', () => assert.strictEqual(um(decide('ac20', { respostas_hora: 50, max_hora: '0' })).rota, 'arquivo'));
t('@lid sem telefone: registra e nao responde', () => { const j = um(decide('ac20', {}, { fone: '', lid: true, chatId: '1234@lid' })); assert.strictEqual(j.rota, 'registrar'); assert.strictEqual(j.status, 'sem telefone'); assert.strictEqual(j.pergunta, ''); });
t('@lid em TODOS: silencio', () => assert.deepStrictEqual(decide('ac20', { modo: 'TODOS' }, { fone: '', lid: true }), []));
t('mensagem longa: ignora', () => assert.deepStrictEqual(decide('ac20 ' + 'x'.repeat(250)), []));
const S = { self: true, fromMe: true, fone: '5541900000001', chatId: '5541900000001@c.us' };
t('comando: fac off', () => { const j = um(decide('fac off', {}, S)); assert.strictEqual(j.rota, 'cmd'); assert.deepStrictEqual(j.params, ['NENHUM']); assert(/ON CONFLICT \(chave\)/.test(j.sql)); assert(j.texto.includes('NENHUM')); });
t('comando: fac on = LISTA; eu; todos; lista', () => { for (const [c, v] of [['fac on', 'LISTA'], ['fac eu', 'EU'], ['fac todos', 'TODOS'], ['FAC Lista', 'LISTA'], ['fac desligar', 'NENHUM']]) assert.deepStrictEqual(um(decide(c, {}, S)).params, [v], c); });
t('comando funciona mesmo com modo NENHUM', () => assert.strictEqual(um(decide('fac eu', { modo: 'NENHUM' }, S)).rota, 'cmd'));
t('comando: liberar com mascara e nome', () => { const j = um(decide('fac liberar (41) 99999-0000 João da Silva', {}, S)); assert.deepStrictEqual(j.params, ['5541999990000', 'João da Silva']); assert(!/João/.test(j.sql)); });
t('comando: liberar numero com aspas no nome nao vai para o SQL', () => { const j = um(decide("fac liberar 41999990000 O'Brien'; DROP TABLE x;--", {}, S)); assert(!/DROP|Brien/.test(j.sql)); assert.strictEqual(j.params[1], "O'Brien'; DROP TABLE x;--"); });
t('comando: remover', () => { const j = um(decide('fac remover 41999990000', {}, S)); assert.deepStrictEqual(j.params, ['5541999990000']); assert(/^DELETE FROM ixc\.fac_liberados/.test(j.sql)); });
t('comando: numero invalido', () => { const j = um(decide('fac liberar 123456', {}, S)); assert.notStrictEqual(j.rota, 'cmd'); });
t('comando: status e liberados e ajuda', () => { assert(um(decide('fac status', {}, S)).texto.includes('Modo LISTA')); assert(um(decide('fac liberados', {}, S)).texto.includes('Ana')); assert(um(decide('fac', {}, S)).texto.includes('fac liberar')); });
t('comando de terceiro NAO executa', () => { const r = decide('fac off', {}); assert(r.length === 0 || r[0].json.rota !== 'cmd'); });
t('autoconversa: resposta do bot nao volta como pergunta', () => assert.deepStrictEqual(decide('🤖 FAC: Modo EU (...)', {}, S), []));

// ---------- Montar Arquivo / Conferir / Log ----------
const D1 = { json: { chatId: '5541999990000@c.us', waha_session: 's1', waha_url: 'http://waha:3000', texto: '🤖 FAC: Manual', artigo_id: 2, fone: '5541999990000', rota: 'arquivo', pergunta: 'ax2s' } };
t('Montar Arquivo com PDF', () => { const j = run(cod('FAC: Montar Arquivo'), { item: { json: { b64: 'JVBERi0=', nome: 'Huawei: AX2S.pdf', tipo: 'application/pdf' } }, nodes: { 'FAC: Decidir': [D1] } })[0].json; const c = JSON.parse(j.corpo); assert.strictEqual(j.endpoint, '/api/sendFile'); assert.strictEqual(c.file.filename, 'Huawei AX2S.pdf'); assert.strictEqual(c.file.data, 'JVBERi0='); assert.strictEqual(c.caption, '🤖 FAC: Manual'); assert.strictEqual(c.chatId, '5541999990000@c.us'); });
t('Montar Arquivo sem PDF no banco -> sendText', () => { const j = run(cod('FAC: Montar Arquivo'), { item: { json: { b64: null } }, nodes: { 'FAC: Decidir': [D1] } })[0].json; assert.strictEqual(j.endpoint, '/api/sendText'); assert.strictEqual(JSON.parse(j.corpo).text, '🤖 FAC: Manual'); });
const conf = (r) => run(cod('FAC: Conferir Envio'), { item: { json: r } })[0].json;
t('Conferir: sucesso com id', () => assert.strictEqual(conf({ id: 'true_5541_ABC', timestamp: 1 }).falhou, false));
t('Conferir: erro do no HTTP', () => { const c = conf({ error: { message: 'Request failed with status code 422' } }); assert.strictEqual(c.falhou, true); assert(c.pdf_erro.includes('422')); });
t('Conferir: statusCode 500', () => assert.strictEqual(conf({ statusCode: 500, message: 'x' }).falhou, true));
const log = (rJson, d, pdf) => { const nodes = { 'FAC: Decidir': [{ json: d }] }; if (pdf) nodes['FAC: Conferir Envio'] = [{ json: pdf }]; return run(cod('FAC: Montar Log'), { item: { json: rJson }, nodes })[0].json; };
t('Log: enviado', () => { const j = log({ id: 'x' }, D1.json, { falhou: false, pdf_erro: '' }); assert.strictEqual(j.status, 'enviado'); assert.strictEqual(j.artigo_id, 2); assert.strictEqual(j.pergunta, 'ax2s'); });
t('Log: PDF falhou, foi so o texto', () => { const j = log({ id: 'x' }, D1.json, { falhou: true, pdf_erro: 'timeout' }); assert.strictEqual(j.status, 'enviado'); assert(j.motivo.includes('so o texto') && j.motivo.includes('timeout')); });
t('Log: falha do WAHA', () => { const j = log({ error: { message: 'ECONNREFUSED' } }, Object.assign({}, D1.json, { rota: 'texto' })); assert.strictEqual(j.status, 'falha'); assert(j.motivo.includes('ECONNREFUSED')); });
t('Log: rota registrar (limite) nao depende do envio', () => { const j = log({}, { fone: '5541999990000', rota: 'registrar', status: 'limite', motivo: 'limite de 6 respostas/hora', pergunta: 'ac20' }); assert.strictEqual(j.status, 'limite'); });
t('Log: comando nao guarda a pergunta', () => assert.strictEqual(log({ id: 'x' }, { fone: '5541900000001', rota: 'cmd', pergunta: 'fac liberar 4199' }).pergunta, ''));
t('Log: sem no Conferir Envio (rota texto) nao quebra', () => assert.strictEqual(log({ id: 'x' }, { fone: '1', rota: 'texto', pergunta: 'q' }).status, 'enviado'));

// ---------- Menus numerados ----------
const SES = JSON.stringify([{ a: 1 }, { a: 2 }, { a: 3 }]);
t('menu: guarda a numeracao do telefone', () => { const j = um(decide('manual')); assert.strictEqual(j.params[0], '5541999990000'); assert.deepStrictEqual(JSON.parse(j.params[1]), [{ a: 1 }, { a: 2 }, { a: 3 }]); assert(/ON CONFLICT \(fone\)/.test(j.sql)); });
t('numero entrega o item certo (PDF)', () => { const j = um(decide('2', { sessao: SES })); assert.strictEqual(j.rota, 'arquivo'); assert.strictEqual(j.artigo_id, 2); });
t('numero com ponto, parentese e espacos', () => { for (const q of ['1.', '1)', '1 .', '01']) assert.strictEqual(um(decide(q, { sessao: SES })).artigo_id, 1, q); });
t('numero entrega item so de texto', () => assert.strictEqual(um(decide('3', { sessao: SES })).rota, 'texto'));
t('numero sem menu aberto (ou vencido): silencio', () => { for (const q of ['1', '2', '10']) assert.deepStrictEqual(decide(q), [], q); });
t('numero fora da lista e zero: silencio', () => { for (const q of ['0', '4', '99']) assert.deepStrictEqual(decide(q, { sessao: SES }), [], q); });
t('numero no meio de frase nao escolhe', () => { for (const q of ['2 horas', 'sao 2', 'bloco 3']) assert.deepStrictEqual(decide(q, { sessao: SES }), [], q); });
t('item apagado depois do menu: silencio', () => assert.deepStrictEqual(decide('1', { sessao: JSON.stringify([{ a: 99 }]) }), []));
t('citar o modelo entrega direto, mesmo com gatilho de menu', () => { const j = um(decide('como configurar huawei')); assert.strictEqual(j.rota, 'arquivo'); assert.strictEqual(j.artigo_id, 2); });
t('gatilho mais longo vence', () => assert(um(decide('quero o manual do roteador')).texto.includes('Qual roteador?')));
t('gatilho curto', () => assert(um(decide('manual')).texto.includes('Qual equipamento?')));
t('rotulo proprio, rotulo vazio usa o titulo, abertura ganha o prefixo', () => assert.strictEqual(um(decide('roteador')).texto, '🤖 FAC: Qual roteador?\n1 - AC20 da TP-Link\n2 - Huawei AX2S\nResponda com o número.'));
t('submenu no menu; destino apagado/desativado nao aparece', () => { const j = um(decide('inicio')); assert.strictEqual(j.texto, '🤖 FAC: Escolha:\n1 - Roteadores\n2 - ONU\nResponda com o número.'); assert.deepStrictEqual(JSON.parse(j.params[1]), [{ m: 11 }, { a: 3 }]); });
t('numero abre o submenu e troca a numeracao', () => { const j = um(decide('1', { sessao: JSON.stringify([{ m: 11 }, { a: 3 }]) })); assert.strictEqual(j.rota, 'cmd'); assert(j.texto.includes('Qual roteador?')); assert.deepStrictEqual(JSON.parse(j.params[1]), [{ a: 1 }, { a: 2 }]); });
t('menu sem opcao: silencio', () => assert.deepStrictEqual(decide('vazio'), []));
t('sem menus cadastrados: pedido generico fica em silencio', () => assert.deepStrictEqual(decide('manual', { menus: '[]' }), []));
t('limite de entregas barra o numero', () => assert.strictEqual(um(decide('1', { sessao: SES, respostas_hora: 6 })).status, 'limite'));
t('menus tem teto proprio (3x o limite)', () => { assert.strictEqual(um(decide('manual', { menus_hora: 17 })).status, 'menu'); assert.strictEqual(um(decide('manual', { menus_hora: 18 })).status, 'limite'); });
t('teto de menus nao vale para voce nem com limite 0', () => { assert.strictEqual(um(decide('manual', { menus_hora: 99 }, S)).status, 'menu'); assert.strictEqual(um(decide('manual', { menus_hora: 99, max_hora: '0' })).status, 'menu'); });
t('fora da lista: numero e gatilho em silencio', () => { assert.deepStrictEqual(decide('1', { eh_cadastrado: false, sessao: SES }), []); assert.deepStrictEqual(decide('manual', { eh_cadastrado: false }), []); });
t('TODOS sem telefone (lid): menu sem guardar sessao', () => assert.deepStrictEqual(decide('manual', { modo: 'TODOS' }, { fone: '', lid: true }), []));
t('o proprio menu nao dispara o bot (autoconversa)', () => assert.deepStrictEqual(decide(um(decide('manual', {}, S)).texto, {}, S), []));
t('Log: menu grava status menu com a pergunta', () => { const j = log({ id: 'x' }, { fone: '5541999990000', rota: 'cmd', status: 'menu', pergunta: 'manual' }); assert.strictEqual(j.status, 'menu'); assert.strictEqual(j.motivo, ''); assert.strictEqual(j.pergunta, 'manual'); });
t('Log: menu que falhou no WAHA vira falha', () => assert.strictEqual(log({ error: { message: 'x' } }, { fone: '1', rota: 'cmd', status: 'menu', pergunta: 'manual' }).status, 'falha'));
t('comando status conta os menus', () => assert(um(decide('fac status', {}, S)).texto.includes('Menus ativos: 4')));

// ---------- Desenho do fluxo ----------
t('fluxo: 4 saidas no Rotear e todo no alcancavel', () => {
  const alc = new Set(['Webhook FAC (conversas privadas)']); const fila = [...alc];
  while (fila.length) { const n = fila.pop(); for (const o of (wf.connections[n] || {}).main || []) for (const c of o) if (!alc.has(c.node)) { alc.add(c.node); fila.push(c.node); } }
  assert.strictEqual(alc.size, wf.nodes.length, 'nos soltos: ' + wf.nodes.filter(n => !alc.has(n.name)).map(n => n.name));
  assert.strictEqual(wf.connections['FAC: Rotear'].main.length, 4);
});
t('fluxo: HTTP do WAHA com credencial e continuar em erro', () => { for (const n of wf.nodes.filter(n => n.type.endsWith('httpRequest'))) { assert.strictEqual(n.credentials.httpHeaderAuth.name, 'WAHA API'); assert.strictEqual(n.onError, 'continueRegularOutput'); } });
t('fluxo: SQL com parametros, sem interpolar dados do usuario', () => { for (const n of wf.nodes.filter(n => n.type.endsWith('postgres'))) { const q = n.parameters.query; if (q.startsWith('=')) continue; assert(!/\{\{/.test(q), n.name); } });
console.log(`teste19: ${ok} ok, ${falhas} falhas`);
process.exit(falhas ? 1 : 0);
