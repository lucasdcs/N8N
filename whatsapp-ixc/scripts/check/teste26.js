// Testes da 0.6.17: shopping "escala (equipe)" (Painel do Bot) responde a equipe cadastrada e nunca a planilha ESCALAS.
// Uso: node scripts/check/teste26.js <pasta n8n 0.6.15 (ou anterior)> <pasta n8n 0.6.17>
//   Com PGH/PGP/PGDB de um Postgres de teste com o schema ixc (banco/01 + 02 + painelbot sql/01, usuário ixc), roda também
//   as consultas "Escala: Buscar Dados", "IXC Cmd: Carregar" e "Carregar Config" (dentro de uma transação desfeita no fim).
const fs = require('fs'), path = require('path'); const { execFileSync } = require('child_process'); const { run } = require('./harness');
const [A, B] = process.argv.slice(2);
const ler = (d, w) => JSON.parse(fs.readFileSync(path.join(d, w), 'utf8'));
const W3 = '03_IXC_Comandos_e_Consulta_de_Escala.json', W1 = '01_IXC_Notificacoes_WhatsApp.json';
const a3 = ler(A, W3), b3 = ler(B, W3), a1 = ler(A, W1), b1 = ler(B, W1);
const no = (wf, n) => wf.nodes.find(x => x.name === n);
let ok = 0; const falhas = []; const check = (n, c, x) => { if (c) ok++; else { falhas.push(n); console.log('  ✘', n, x === undefined ? '' : '\n' + x); } };

// ---------- estrutura: só os nós esperados mudaram
const mudou = (a, b) => b.nodes.filter(n => JSON.stringify(n) !== JSON.stringify(no(a, n.name))).map(n => n.name).sort().join(' | ');
check('WF 03: mudaram só os 4 nós', mudou(a3, b3) === 'Escala: Buscar Dados | Escala: Montar Resposta | IXC Cmd: Carregar | IXC Cmd: Interpretar', mudou(a3, b3));
check('WF 01: mudou só o Carregar Config (Rotear igual)', mudou(a1, b1) === 'Carregar Config', mudou(a1, b1));
check('mesmos nós e ligações', JSON.stringify(a3.connections) === JSON.stringify(b3.connections) && JSON.stringify(a1.connections) === JSON.stringify(b1.connections)
  && a3.nodes.length === b3.nodes.length && a1.nodes.length === b1.nodes.length);
for (const [wf, n] of [[b3, 'Escala: Montar Resposta'], [b3, 'IXC Cmd: Interpretar']]) {
  try { new Function(no(wf, n).parameters.jsCode); check('sintaxe ' + n, true); } catch (e) { check('sintaxe ' + n, false, e.message); }
}

// ---------- comportamento (dados fictícios). A planilha tem linha para os 3 shoppings, como se o filtro do banco falhasse:
// o código também não pode usar a planilha no shopping "escala".
const H = '10:00-22:00', DIAS = { seg: H, ter: H, qua: H, qui: H, sex: H, sab: H, dom: H };
const CFG = { empresas: [{ id: 'CACTA', nome: 'Cacta' }],
  tecnicos: [{ empresa: 'CACTA', id_func: '7', nome: 'Tecnico Sete', fone: '5541900000007' }, { empresa: 'CACTA', id_func: '8', nome: 'Plantonista Oito', fone: '5541900000008' }],
  locais: [{ empresa: 'CACTA', id_condominio: '263', nome: 'Jockey Plaza', tec_padrao: '7', marcar_sem_tec: [] },
    { empresa: 'CACTA', id_condominio: '260', nome: 'Cascavel JL', tec_padrao: '7', marcar_sem_tec: [] },
    { empresa: 'CACTA', id_condominio: '253', nome: 'Park City Sumare', tec_padrao: '7', marcar_sem_tec: [] }],
  param: { escala_grupos: 'gA@g.us,gR@g.us', setores_grupo: 'gR@g.us' }, hoje: '2026-12-29 11:00',
  escala_base: [Object.assign({ empresa: 'CACTA', id_condominio: '263', tipo: '12x36', tecnicos: 'Equipe Doze (41) 97777-0000' }, DIAS),
    Object.assign({ empresa: 'CACTA', id_condominio: '260', tipo: 'escala', tecnicos: 'Carla Equipe (41) 98888-0000; Davi Equipe (41) 96666-0000' }, DIAS),
    Object.assign({ empresa: 'CACTA', id_condominio: '253', tipo: 'fixo', tecnicos: '' }, DIAS)],
  escala_dia: ['2026-12-29', '2026-12-30'].flatMap(d => ['263', '260', '253'].map(c => ({ data: d, empresa: 'CACTA', id_condominio: c, tecnico: 'Plantonista Oito' }))),
  feriados: [], mensagens: {}, apelidos: [],
  setores: [{ setor: 'n2', nome: 'Carla Equipe', fone: '5541988880000', ordem: 1, ativo: true, escala: 'CACTA:260' },
    { setor: 'n2', nome: 'Zeca Fora', fone: '5541955550000', ordem: 2, ativo: true, escala: 'CACTA:260' },
    { setor: 'n2', nome: 'Plantonista Oito', fone: '5541900000008', ordem: 3, ativo: true, escala: 'CACTA:263' }] };
const PAR = { waha_url: 'http://waha:3000', waha_session: 'sessao_x', grupo_automacao: 'gA@g.us', setores_grupo: 'gR@g.us', perguntas: '[]', respostas: '[]', variaveis: '{}' };
function perguntar(wf, txt, grupo) {
  const nodes = { 'WAHA: Normalizar': [{ json: { data: { key: { remoteJid: grupo || 'gA@g.us', id: 'MSG1', participant: '5541900000002@c.us', fromMe: false }, message: { conversation: txt } } } }],
    'Carregar Parametros': [{ json: PAR }], 'Escala: Buscar Dados': [{ json: { cfg: CFG } }] };
  const f = run(no(wf, 'Escala: Filtrar Pergunta').parameters.jsCode, { item: { json: {} }, nodes });
  if (!f.length) return '(filtro não passou)';
  nodes['Escala: Filtrar Pergunta'] = f;
  const r = run(no(wf, 'Escala: Montar Resposta').parameters.jsCode, { item: f[0], nodes });
  return r.map(x => x.json.resposta || x.json.texto || JSON.stringify(x.json)).join('\n');
}
const ixc = (wf, args) => run(no(wf, 'IXC Cmd: Interpretar').parameters.jsCode, { item: { json: {} },
  nodes: { 'IXC Cmd: Filtrar': [{ json: { args, autor: 'x', texto: 'ixc ' + args } }], 'IXC Cmd: Carregar': [{ json: { cfg: CFG } }] } })[0].json.resposta || '';

let r = perguntar(b3, 'quem está no cascavel jl?'), rA = perguntar(a3, 'quem está no cascavel jl?');
check('antes (0.6.15): escala seguia a planilha', /Plantonista Oito/.test(rA), rA);
check('escala (equipe): responde a equipe', /Carla Equipe/.test(r) && /Davi Equipe/.test(r) && !/Plantonista Oito/.test(r), r);
r = perguntar(b3, 'quem está no jockey plaza?');
check('12x36: continua na planilha', /Plantonista Oito/.test(r) && !/Equipe Doze/.test(r), r);
check('12x36: resposta idêntica à 0.6.15', r === perguntar(a3, 'quem está no jockey plaza?'));
r = perguntar(b3, 'quem está no sumare?');
check('fixo: técnico padrão, idêntico à 0.6.15', /Tecnico Sete/.test(r) && r === perguntar(a3, 'quem está no sumare?'), r + '\n----\n' + perguntar(a3, 'quem está no sumare?'));
r = ixc(b3, 'quem cascavel');
check('ixc quem: escala (equipe) responde a equipe', /Carla Equipe/.test(r) && !/Plantonista Oito/.test(r), r);
check('ixc quem: 12x36 idêntico à 0.6.15', ixc(b3, 'quem jockey') === ixc(a3, 'quem jockey'));
r = perguntar(b3, 'quem atende hoje?');
check('quem atende hoje: Cascavel com a equipe, Jockey com o plantonista', /Cascavel JL: Carla Equipe/.test(r) && /Jockey Plaza: Plantonista Oito/.test(r), r);

// contatos de setor que seguem a escala de um shopping
const SETOR_PERG = ['alguém do n2?', 'algum n2?', 'contato n2', 'quem é do n2?'];
let rs = '', perg = '';
for (const p of SETOR_PERG) { rs = perguntar(b3, p, 'gR@g.us'); if (/Carla Equipe/.test(rs)) { perg = p; break; } }
if (perg) {
  const linha = n => (rs.split('\n').find(l => l.includes(n)) || '') + ' ' + (rs.split('\n')[rs.split('\n').findIndex(l => l.includes(n)) + 1] || '');
  check('setor: quem está na equipe = de plantão', /plant[aã]o/i.test(linha('Carla Equipe')) && !/folga hoje/.test(linha('Carla Equipe')), rs);
  check('setor: quem não está na equipe = folga', /folga/.test(linha('Zeca Fora')), rs);
  const rsA = perguntar(a3, perg, 'gR@g.us');
  const lA = (rsA.split('\n').findIndex(l => l.includes('Plantonista Oito')));
  check('setor: contato do 12x36 sem mudança', lA >= 0 && rsA.split('\n')[lA] === rs.split('\n')[rs.split('\n').findIndex(l => l.includes('Plantonista Oito'))], rsA + '\n----\n' + rs);
} else check('setor: pergunta de setor reconhecida', false, SETOR_PERG.map(p => p + ' => ' + perguntar(b3, p, 'gR@g.us')).join('\n'));

// ---------- WF 01: Rotear (sem mudança) com o plantão da equipe que o Carregar Config passa a montar.
// Modo grupo (aviso_privado = nao): no modo particular o Rotear não usa o plantão (nem no 12x36).
const CF1 = { empresas: [{ id: 'BZ', ativo: true, semtec_sem_local: true }],
  tecnicos: [{ empresa: 'BZ', id_func: '46', nome: 'Ana Um', fone: '5541900000046', grupo: 'gT@g.us' }, { empresa: 'BZ', id_func: '48', nome: 'Carla Equipe', fone: '5541900000048', grupo: 'gT@g.us' }],
  locais: [{ empresa: 'BZ', id_condominio: '199', nome: 'Shopping Teste', grupo: 'gS@g.us', marcar_sem_tec: [], marcar_escalar: [] }], funcionarios: [],
  param: { envio: 'REAL', envio_teste_para: '5541900000001', grupo_dono: 'gD@g.us', dono_nome: 'Dono', grupo_sem_local: 'gL@g.us', supervisor_fone: '5541900000777', falha_max_tentativas: '5', planta_ativo: 'nao', aviso_privado: 'nao' },
  pendentes: [], lembretes: [], feriados_hoje: [], mensagens: {},
  escala_hoje: [{ empresa: 'BZ', id_condominio: '199', tecnico: 'Carla Equipe' }, { empresa: 'BZ', id_condominio: '199', tecnico: 'Davi' }] };
const agoraSP = new Date().toLocaleString('sv-SE', { timeZone: 'America/Sao_Paulo' });
function rotear(tec) {
  return run(no(b1, 'Rotear').parameters.jsCode, { items: [{ json: { registros: [{ id: '5', razao: 'Cliente', fantasia: 'Loja', id_condominio: '199' }] } }], static_: {},
    nodes: { 'Carregar Config': [{ json: { cfg: CF1 } }], 'Processar Eventos': [{ json: { empresa: 'BZ', id_evento: '1', id_chamado: '901', id_tecnico: tec, mensagem: 'x' } }],
      'Buscar Chamado': [{ json: { registros: [{ id: '901', protocolo: 'P1', id_condominio: '199', id_tecnico: tec, id_assunto: '1', setor: '11', status: 'A', data_abertura: agoraSP }] } }] } })[0].json;
}
let ro = rotear('46');
check('aviso: atribuído fora da equipe = "de folga, plantão: equipe"', /Ana Um está de folga hoje — plantão no Shopping Teste: Carla Equipe e Davi/.test(ro.folga || ''), JSON.stringify(ro));
check('aviso: marca quem da equipe está no cadastro', (ro.marcar || []).includes('5541900000048') && (ro.marcar || []).includes('5541900000046'), JSON.stringify(ro.marcar));
ro = rotear('48');
check('aviso: atribuído na equipe = sem folga', !ro.folga && JSON.stringify(ro.marcar) === '["5541900000048"]', JSON.stringify(ro));

// ---------- consultas no banco (opcional)
const PGH = process.env.PGH, PGP = process.env.PGP || '5432', PGDB = process.env.PGDB || 'ixc';
if (PGH) {
  const q = (wf, n) => { let s = no(wf, n).parameters.query; return s.startsWith('=') ? s.slice(1) : s; };
  // shoppings fictícios 9991 (12x36), 9992 (escala) e 9993 (fixo) na base 4B, desfeitos pelo ROLLBACK
  const hoje = "(now() AT TIME ZONE 'America/Sao_Paulo')::date";
  const seed = "DELETE FROM ixc.escala_dia;" +
    "INSERT INTO ixc.locais (empresa, id_condominio, nome, grupo) VALUES ('4B','9991','T1','g'),('4B','9992','T2','g'),('4B','9993','T3','g'),('4B','9994','T4','g');" +
    "INSERT INTO ixc.escala_base (empresa, id_condominio, tipo, tecnicos, seg, ter, qua, qui, sex, sab, dom) VALUES ('4B','9991','12x36','A','10-22','10-22','10-22','10-22','10-22','10-22','10-22')," +
    "('4B','9992','escala','Carla Equipe (41) 98888-0000; Davi ; ','10-22','10-22','10-22','10-22','10-22','10-22','10-22'),('4B','9993','fixo','C',NULL,NULL,NULL,NULL,NULL,NULL,NULL)," +
    "('4B','9994','escala','Sem Horario',NULL,NULL,NULL,NULL,NULL,NULL,NULL);" +
    "INSERT INTO ixc.escala_dia (data, empresa, id_condominio, tecnico) SELECT d, '4B', c, 'P' || c FROM unnest(ARRAY['9991','9992','9993','9994']) c, " +
    "unnest(ARRAY[" + hoje + ", " + hoje + " + 1]) d;";
  const rodaSql = sql => execFileSync('psql', ['-h', PGH, '-p', PGP, '-U', 'ixc', '-d', PGDB, '-tAq', '-v', 'ON_ERROR_STOP=1'],
    { input: 'BEGIN;\n' + seed + '\n' + sql + ';\nROLLBACK;\n', encoding: 'utf8' }).trim();
  const conds = (js, k) => (JSON.parse(js)[k] || []).filter(x => /^999/.test(x.id_condominio)).map(x => x.id_condominio.slice(3)).sort();
  for (const n of ['Escala: Buscar Dados', 'IXC Cmd: Carregar']) {
    const novo = conds(rodaSql(q(b3, n)), 'escala_dia'), velho = conds(rodaSql(q(a3, n)), 'escala_dia');
    check('SQL ' + n + ': planilha sem o shopping escala', novo.join() === '1,1,3,3' && velho.join() === '1,1,2,2,3,3,4,4', novo.join() + ' / antes ' + velho.join());
  }
  const hj = js => (JSON.parse(js).escala_hoje || []).filter(x => /^999/.test(x.id_condominio)).map(x => x.id_condominio.slice(3) + ':' + x.tecnico).sort().join(', ');
  const n1 = hj(rodaSql(q(b1, 'Carregar Config'))), v1 = hj(rodaSql(q(a1, 'Carregar Config')));
  check('SQL Carregar Config (WF 01): escala = equipe sem telefone (só com horário hoje), 12x36 e fixo pela planilha como antes',
    n1 === '1:P9991, 2:Carla Equipe, 2:Davi, 3:P9993' && v1 === '1:P9991, 2:P9992, 3:P9993, 4:P9994', n1 + ' / antes ' + v1);
} else console.log('  (sem PGH: consultas no banco não testadas)');

console.log(`\n${ok} ok, ${falhas.length} falha(s)`);
process.exit(falhas.length ? 1 : 0);
