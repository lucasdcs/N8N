// Testes da 0.6.13: figurinha da mensagem nova (Painel do Bot 0.6.4) no WF 03, antes ou depois do texto.
// Uso: node scripts/check/teste23.js <pasta n8n 0.6.12 (ou anterior)> <pasta n8n 0.6.13>
//   Com PGH/PGP de um Postgres de teste que tenha o painelbot sql/01 da 0.6.4 (usuário ixc), roda também a consulta do "Figurinha: Buscar".
const fs = require('fs'), path = require('path'), vm = require('vm'), os = require('os'); const { execSync } = require('child_process'); const { run } = require('./harness');
const [A, B] = process.argv.slice(2);
const W = '03_IXC_Comandos_e_Consulta_de_Escala.json';
const wfA = JSON.parse(fs.readFileSync(path.join(A, W), 'utf8')), wfB = JSON.parse(fs.readFileSync(path.join(B, W), 'utf8'));
const no = (wf, n) => wf.nodes.find(x => x.name === n);
let ok = 0; const falhas = []; const check = (n, c, x) => { if (c) ok++; else { falhas.push(n); console.log('  ✘', n, x === undefined ? '' : '\n' + x); } };

// ---------- estrutura
const liga = (wf, de) => ((wf.connections[de] || {}).main || [[]])[0].map(c => c.node);
check('cadeia Montar Resposta -> Figurinha: Buscar -> Montar Envios -> Responder',
  liga(wfB, 'Escala: Montar Resposta').join() === 'Figurinha: Buscar' && liga(wfB, 'Figurinha: Buscar').join() === 'Escala: Montar Envios' && liga(wfB, 'Escala: Montar Envios').join() === 'Escala: Responder');
check('2 nós a mais, nenhum removido', wfB.nodes.length === wfA.nodes.length + 2 && wfA.nodes.every(n => no(wfB, n.name)));
const fb = no(wfB, 'Figurinha: Buscar'), rs = no(wfB, 'Escala: Responder'), rsA = no(wfA, 'Escala: Responder');
check('Buscar: Postgres com a credencial do Buscar Dados, segue sem erro e sem linha', fb.type === 'n8n-nodes-base.postgres' && JSON.stringify(fb.credentials) === JSON.stringify(no(wfB, 'Escala: Buscar Dados').credentials)
  && fb.onError === 'continueRegularOutput' && fb.alwaysOutputData === true);
check('Buscar: consulta por chave ($1), base64 numa linha', /FROM ixc\.mensagens_figurinha WHERE chave = \$1/.test(fb.parameters.query) && /replace\(encode\(webp, 'base64'\), E'\\n', ''\)/.test(fb.parameters.query), fb.parameters.query);
check('Responder: URL = waha_url + endpoint do item', rs.parameters.url === "={{ $('Carregar Parametros').first().json.waha_url }}{{ $json.endpoint }}", rs.parameters.url);
check('Responder: corpo do item, lotes de 1 com intervalo', rs.parameters.jsonBody === '={{ $json.corpo }}' && rs.parameters.options.batching.batch.batchSize === 1 && rs.parameters.options.batching.batch.batchInterval >= 500);
check('Responder: mantém credencial, retry e "continuar no erro"', JSON.stringify(rs.credentials) === JSON.stringify(rsA.credentials) && rs.retryOnFail === rsA.retryOnFail && rs.onError === rsA.onError);
check('nada mais mudou nos outros nós', wfA.nodes.filter(n => n.name !== 'Escala: Responder').every(n => JSON.stringify(n) === JSON.stringify(no(wfB, n.name))));

// ---------- comportamento (harness)
const CFG = { empresas: [{ id: 'CACTA', nome: 'Cacta' }], tecnicos: [{ empresa: 'CACTA', id_func: '7', nome: 'Tecnico Sete', fone: '5541900000007' }],
  locais: [{ empresa: 'CACTA', id_condominio: '263', nome: 'Jockey Plaza', tec_padrao: '7', marcar_sem_tec: [] }],
  param: { escala_grupos: 'gA@g.us', setores_grupo: 'gR@g.us' }, setores: [], hoje: '2026-12-17 10:00',
  escala_base: [{ empresa: 'CACTA', id_condominio: '263', seg: '10:00-22:00', ter: '10:00-22:00', qua: '10:00-22:00', qui: '10:00-22:00', sex: '10:00-22:00', sab: '10:00-22:00', dom: '14:00-20:00' }],
  escala_dia: [], feriados: [], mensagens: {}, apelidos: [] };
const PAR = { waha_url: 'http://waha:3000', waha_session: 'sessao_x', grupo_automacao: 'gA@g.us', setores_grupo: 'gR@g.us', perguntas: '[]',
  respostas: JSON.stringify([{ chave: 'resp.4', f: ['bom dia bot'], g: 'todos', t: 'Bom dia! Dúvidas: (41) 90000-0001' }]), variaveis: '{}' };
const code = (wf, n) => no(wf, n).parameters.jsCode;
function rodar(wf, txt, linhaFig) {
  const nodes = { 'WAHA: Normalizar': [{ json: { data: { key: { remoteJid: 'gA@g.us', id: 'MSG1', participant: '5541900000002@c.us', fromMe: false }, message: { conversation: txt } } } }],
    'Carregar Parametros': [{ json: PAR }], 'Escala: Buscar Dados': [{ json: { cfg: CFG } }] };
  const f = run(code(wf, 'Escala: Filtrar Pergunta'), { item: { json: {} }, nodes });
  if (!f.length) return { filtro: [] };
  nodes['Escala: Filtrar Pergunta'] = f;
  const r = run(code(wf, 'Escala: Montar Resposta'), { item: f[0], nodes });
  if (!r.length) return { resp: [] };
  nodes['Escala: Montar Resposta'] = r;
  if (!no(wf, 'Escala: Montar Envios')) return { resp: r };
  const e = run(code(wf, 'Escala: Montar Envios'), { items: [{ json: linhaFig || {} }], nodes });
  return { resp: r, envios: e.map(x => x.json), nodes };
}
// corpo que a 0.6.12 mandava (expressão antiga do Responder avaliada com o mesmo item)
function corpoAntigo(item, nodes) {
  const ex = rsA.parameters.jsonBody.replace(/^=\{\{\s*/, '').replace(/\s*\}\}$/, '');
  const $ = n => ({ first: () => nodes[n][0] });
  return vm.runInNewContext('(' + ex + ')', { $json: item, $ });
}
const WEBP = Buffer.from('RIFF\x1a\x00\x00\x00WEBPVP8L\x0d\x00\x00\x00/\x00\x00\x00\x10\x07\x10\x11\x11\x88\x88\xfe\x07\x00', 'latin1').toString('base64');
const tipos = r => r.envios.map(e => e.tipo).join(',');
let r = rodar(wfB, 'bom dia bot', {});
check('sem figurinha: só o texto', tipos(r) === 'texto', tipos(r));
check('… texto idêntico ao da 0.6.12 (reply_to, @, linkPreview)', r.envios[0].corpo === corpoAntigo(r.resp[0].json, r.nodes), r.envios[0].corpo + '\n' + corpoAntigo(r.resp[0].json, r.nodes));
check('… endpoint sendText', r.envios[0].endpoint === '/api/sendText' && /"mentions":\["5541900000001@c.us"\]/.test(r.envios[0].corpo) && /"reply_to":"MSG1"/.test(r.envios[0].corpo));
r = rodar(wfB, 'bom dia bot', { ordem: 'depois', b64: WEBP });
check('depois: texto e depois figurinha', tipos(r) === 'texto,figurinha', tipos(r));
const fig = JSON.parse(r.envios[1].corpo);
check('… sendSticker WebP no grupo, sessão do banco', r.envios[1].endpoint === '/api/sendSticker' && fig.chatId === 'gA@g.us' && fig.session === 'sessao_x' && fig.file.mimetype === 'image/webp' && fig.file.data === WEBP && !('caption' in fig));
r = rodar(wfB, 'bom dia bot', { ordem: 'antes', b64: WEBP.slice(0, 20) + '\n' + WEBP.slice(20) });
check('antes: figurinha e depois texto', tipos(r) === 'figurinha,texto', tipos(r));
check('… base64 com quebra de linha é limpo', JSON.parse(r.envios[0].corpo).file.data === WEBP);
r = rodar(wfB, 'bom dia bot', { error: 'relation "ixc.mensagens_figurinha" does not exist' });
check('sem a tabela (erro no Buscar): só o texto', tipos(r) === 'texto');
r = rodar(wfB, 'bom dia bot', { ordem: 'antes', b64: '' });
check('linha sem imagem: só o texto', tipos(r) === 'texto');
r = rodar(wfB, 'quem esta no jockey?', { ordem: 'antes', b64: WEBP });
check('resposta de escala (sem resposta_chave): só o texto', r.envios && tipos(r) === 'texto' && /Jockey Plaza/.test(JSON.parse(r.envios[0].corpo).text), JSON.stringify(r).slice(0, 300));
check('… texto da escala idêntico ao da 0.6.12', r.envios[0].corpo === corpoAntigo(r.resp[0].json, r.nodes));
// parâmetro da consulta
const qr = fb.parameters.options.queryReplacement.replace(/^=\{\{\s*/, '').replace(/\s*\}\}$/, '');
const qv = j => vm.runInNewContext('(' + qr + ')', { $: n => ({ first: () => ({ json: j }) }) });
check('parâmetro: chave da resposta ou "-"', JSON.stringify(qv({ resposta_chave: 'resp.4' })) === '["resp.4"]' && JSON.stringify(qv({})) === '["-"]');

// ---------- cópia [SIM] (URL fixa do simulador, sem credencial) e arquivo exportado do n8n
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 't23-'));
const sim = JSON.parse(JSON.stringify(wfA)); sim.name = '[SIM] ' + sim.name;
const rsS = sim.nodes.find(n => n.name === 'Escala: Responder'); rsS.parameters.url = 'http://ixc-simulador:3999/api/sendText'; delete rsS.credentials;
sim.nodes.filter(n => n.type === 'n8n-nodes-base.postgres').forEach(n => { n.credentials = { postgres: { id: 'SimIxcPostgres01', name: 'Postgres SIMULADOR' } }; });
fs.writeFileSync(path.join(tmp, 'sim.json'), JSON.stringify(sim));
const SCRIPT = path.join(__dirname, '..', 'v0613_figurinha.py');
execSync(`python3 ${SCRIPT} ${path.join(tmp, 'sim.json')} ${path.join(tmp, 'sim2.json')}`);
const sim2 = JSON.parse(fs.readFileSync(path.join(tmp, 'sim2.json'), 'utf8'));
check('[SIM]: URL fixa vira expressão com o endpoint', no(sim2, 'Escala: Responder').parameters.url === '=http://ixc-simulador:3999{{ $json.endpoint }}', no(sim2, 'Escala: Responder').parameters.url);
check('[SIM]: Buscar usa a credencial do simulador', no(sim2, 'Figurinha: Buscar').credentials.postgres.name === 'Postgres SIMULADOR');
check('[SIM]: sem credencial do WAHA continua sem', !no(sim2, 'Escala: Responder').credentials);
let rec = ''; try { execSync(`python3 ${SCRIPT} ${path.join(tmp, 'sim2.json')}`, { stdio: 'pipe' }); } catch (e) { rec = String(e.stderr); }
check('rodar de novo recusa (já está na 0.6.13)', /ja esta na 0\.6\.13/.test(rec), rec);
const outro = JSON.parse(JSON.stringify(wfA)); no(outro, 'Escala: Responder').parameters.url = '={{ $json.x }}/api/sendFile';
fs.writeFileSync(path.join(tmp, 'outro.json'), JSON.stringify(outro)); rec = '';
try { execSync(`python3 ${SCRIPT} ${path.join(tmp, 'outro.json')}`, { stdio: 'pipe' }); } catch (e) { rec = String(e.stderr); }
check('URL inesperada: recusa sem gravar', /URL inesperada/.test(rec) && JSON.parse(fs.readFileSync(path.join(tmp, 'outro.json'), 'utf8')).nodes.length === wfA.nodes.length);
fs.rmSync(tmp, { recursive: true });

// ---------- consulta no Postgres (opcional)
if (process.env.PGH) {
  const q = fb.parameters.query.replace(/^--.*\n/, '').replace('$1', "'resp.teste23'");
  const P = `psql -h ${process.env.PGH} -p ${process.env.PGP || 5499} -U ixc -d ixc -v ON_ERROR_STOP=1 -tA`;
  execSync(`${P} -c "INSERT INTO ixc.mensagens (chave, grupo, titulo, wf, texto_padrao) VALUES ('resp.teste23','x','x','03','x') ON CONFLICT DO NOTHING" -c "INSERT INTO ixc.mensagens_figurinha (chave, ordem, webp) VALUES ('resp.teste23', 'antes', decode('${Buffer.from(WEBP, 'base64').toString('hex')}', 'hex')) ON CONFLICT (chave) DO UPDATE SET webp = EXCLUDED.webp"`);
  const out = execSync(`${P} -F '|' -c "${q.replace(/"/g, '\\"')}"`).toString().trim();
  check('Postgres: a consulta do nó devolve ordem e o base64', out === 'antes|' + WEBP, out);
  execSync(`${P} -c "DELETE FROM ixc.mensagens WHERE chave = 'resp.teste23'"`);
  check('Postgres: excluir a mensagem leva a figurinha', execSync(`${P} -c "SELECT count(*) FROM ixc.mensagens_figurinha WHERE chave = 'resp.teste23'"`).toString().trim() === '0');
}
console.log('ok: ' + ok + ' falhas: ' + JSON.stringify(falhas));
process.exit(falhas.length ? 1 : 0);
