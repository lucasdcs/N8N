// Testes da 0.6.15: copia de cada aviso no grupo de gestao (WF 01), "sem tecnico" so na gestao, limite de mensagens por rodada.
// Uso: node scripts/check/teste24.js <WF01 antes.json> <WF01 0.6.15.json>   (dados ficticios, sem banco)
// Diferencial: com aviso_grupo_gestao vazio, Rotear/Montar Mensagem/Resultado Envio saem identicos a versao anterior.
const fs = require('fs'); const { run } = require('./harness');
const [A, B] = process.argv.slice(2);
const ler = f => { let d = JSON.parse(fs.readFileSync(f, 'utf8')); if (Array.isArray(d)) d = d[0]; return Object.fromEntries(d.nodes.filter(n => n.parameters.jsCode).map(n => [n.name, n.parameters.jsCode])); };
const V = ler(A), N = ler(B);
let ok = 0; const falhas = []; const check = (n, c, x) => { if (c) ok++; else { falhas.push(n); console.log('  ✘', n, x === undefined ? '' : '\n' + JSON.stringify(x, null, 1)); } };
const clone = x => JSON.parse(JSON.stringify(x));
const agora = new Date().toLocaleString('sv-SE', { timeZone: 'America/Sao_Paulo' });
const ms = s => { const [d, h] = s.split(' '); const [Y, M, D] = d.split('-').map(Number); const [a, b, c] = h.split(':').map(Number); return Date.UTC(Y, M - 1, D, a, b, c || 0); };
const menos = min => new Date(ms(agora) - min * 60000).toISOString().replace('T', ' ').slice(0, 19);

const GG = '120363000000000000@g.us', INFRA = '5545900000555';
const CFG = {
  empresas: [{ id: 'BZ', ativo: true, dono_id: '51', ignorar_assuntos: ['99'], assuntos_financeiros: ['98'], semtec_sem_local: true }],
  tecnicos: [{ empresa: 'BZ', id_func: '46', nome: 'Ana Um', fone: '5541900000046', grupo: 'gT@g.us' },
    { empresa: 'BZ', id_func: '47', nome: 'Beto Dois', fone: '5541900000047', grupo: 'gT@g.us' }],
  locais: [{ empresa: 'BZ', id_condominio: '199', nome: 'Shopping Teste', grupo: 'gS@g.us', marcar_sem_tec: ['5541900000777'], marcar_escalar: [] }],
  funcionarios: [{ empresa: 'BZ', id_func: '51', nome: 'Resp Infra' }],
  param: { envio: 'REAL', envio_teste_para: '5541900000001', grupo_dono: 'gD@g.us', dono_nome: 'Dono', grupo_sem_local: 'gL@g.us',
    supervisor_fone: '5541900000777', coordenador_fone: '5541900000888', falha_max_tentativas: '5', planta_ativo: 'nao', infra_fone: INFRA },
  pendentes: [], lembretes: [], escala_hoje: [], feriados_hoje: [], mensagens: {},
};
const cfgCom = p => { const c = clone(CFG); Object.assign(c.param, p); return c; };
const GEST = cfgCom({ aviso_grupo_gestao: GG, aviso_gestao_semtec: 'sim' });

let nCh = 0;
const ch = o => Object.assign({ id: String(900 + ++nCh) }, o);
function rotear(code, cfg, casos) {
  const pe = [], bc = [], cl = [];
  for (const k of casos) {
    pe.push({ json: Object.assign({ empresa: 'BZ', id_evento: k.ev, id_chamado: k.ch.id, id_tecnico: k.tecMsg === undefined ? (k.ch.id_tecnico || '0') : k.tecMsg, mensagem: k.texto || 'texto da O.S.' }, k.extra || {}) });
    bc.push({ json: { registros: [Object.assign({ protocolo: 'P' + k.ch.id, id_condominio: '199', id_tecnico: '0', id_assunto: '1', setor: '11', status: 'A', data_abertura: menos(1) }, k.ch)] } });
    cl.push({ json: { registros: [{ id: '5', razao: 'Cliente Teste', fantasia: 'Loja Teste', id_condominio: '199' }] } });
  }
  return run(code['Rotear'], { items: cl, static_: {}, nodes: { 'Carregar Config': [{ json: { cfg } }], 'Processar Eventos': pe, 'Buscar Chamado': bc } }).map(x => x.json);
}
function montar(code, cfg, rot) {
  const env = rot.filter(x => !x.ignorado);
  if (!env.length) return [];
  return run(code['Montar Mensagem'], { items: env.map(() => ({ json: { registros: [{ assunto: 'Ativação' }] } })), static_: {},
    nodes: { 'Carregar Config': [{ json: { cfg } }], 'Rotear': env.map(j => ({ json: j })) } }).map(x => x.json);
}
function resultado(code, msgs) {
  return run(code['Resultado Envio'], { items: msgs.map(() => ({ json: { id: 'msg1' } })), static_: {},
    nodes: { 'Montar Mensagem': msgs.map(j => ({ json: j })), 'Anexar Planta': msgs.map(() => ({ json: { planta_info: null } })) } }).map(x => x.json.sql);
}
const tudo = (code, cfg, casos) => { const r = rotear(code, cfg, casos); const m = montar(code, cfg, r); return { r, m, s: m.length ? resultado(code, m) : [] }; };
const sem = x => JSON.stringify(x);

const CASOS = () => [
  { ev: '1', ch: ch({ id_tecnico: '46' }) },                                    // novo, com tecnico
  { ev: '4', ch: ch({ id_tecnico: '47', data_abertura: menos(600) }) },          // transferido
  { ev: '8', ch: ch({ id_tecnico: '46', data_abertura: menos(600) }) },          // assumido (nao notifica)
  { ev: 'SEMTEC', ch: ch({}), extra: { realerta: false, escalar: false, idade_min: 12 } }, // sem tecnico
  { ev: '1', ch: ch({ id_tecnico: '51' }) },                                    // dono do numero
  { ev: 'INFRA', ch: ch({ id_tecnico: '46', data_abertura: menos(600) }), tecMsg: '46', extra: { autor: '46' } },
];

// 1) diferencial: sem o parametro, tudo identico (com nomes extras so no Rotear)
{
  const casos = CASOS(), a = tudo(V, CFG, casos), b = tudo(N, CFG, casos);
  const limpa = r => r.map(x => { const y = Object.assign({}, x); delete y.so_gestao; delete y.tecnico_nome; return y; });
  check('desligado: Rotear identico', sem(a.r) === sem(b.r), { a: a.r, b: b.r });
  check('desligado: Montar Mensagem identico', sem(a.m) === sem(b.m), { a: a.m, b: b.m });
  check('desligado: SQL do Resultado Envio identico', sem(a.s) === sem(b.s));
  check('desligado: sem tecnico continua ignorado', b.r.some(x => x.evento === 'SEMTEC' && x.ignorado));
  check('desligado: nenhuma mensagem para grupo', b.m.every(x => /@c\.us$/.test(x.grupo_jid)));
}
// 2) ligado (mesmos chamados para comparar com a versao anterior sem gestao)
const CASOS_FIXOS = CASOS();
{
  const t = tudo(N, GEST, CASOS_FIXOS);
  const part = t.m.filter(x => /@c\.us$/.test(x.grupo_jid)), gest = t.m.filter(x => x.grupo_jid === GG);
  check('ligado: particulares = os de antes (gestao nao muda quem recebe)', sem(part) === sem(tudo(V, CFG, CASOS_FIXOS).m), part.map(x => x.grupo_jid));
  check('ligado: 1 copia por particular + 1 do sem tecnico', gest.length === part.length + 1 && part.every(p => gest.some(g => g.evento === p.evento && g.id_chamado === p.id_chamado)), gest.map(x => x.texto));
  const pNovo = part.find(x => x.evento === '1'), gNovo = gest.find(x => x.evento === '1');
  check('copia = texto do particular com "Para: Ana Um" no topo', gNovo && pNovo && gNovo.texto === '📤 Para: *Ana Um*\n' + pNovo.texto, { gNovo, pNovo });
  check('copia sem @ e sem planta, tipo notificacao_gestao', gest.every(x => x.mentioned.length === 0 && x.planta === null && x.tipo === 'notificacao_gestao'));
  check('particular sem tipo (grava notificacao como antes)', part.every(x => !x.tipo));
  check('transferido: copia para Beto Dois', gest.some(x => x.evento === '4' && x.texto.startsWith('📤 Para: *Beto Dois*')));
  check('infra: toda copia de infra diz "responsável pela infra" e o particular vai ao infra_fone', gest.filter(x => x.evento === 'INFRA').length > 0 && gest.filter(x => x.evento === 'INFRA').every(x => x.texto.startsWith('📤 Para: *responsável pela infra*')) && part.filter(x => x.evento === 'INFRA').every(x => x.grupo_jid === INFRA + '@c.us'));
  const gSem = gest.find(x => x.evento === 'SEMTEC');
  check('sem tecnico: so na gestao, sem "Para", com shopping e "sem técnico atribuído"', gSem && !gSem.texto.includes('Para:') && /Shopping Teste · sem técnico atribuído/.test(gSem.texto) && /sem técnico há 10\+ min/.test(gSem.texto), gSem);
  check('sem tecnico: nao vai para particular', !part.some(x => x.evento === 'SEMTEC'));
  check('assumido e dono continuam ignorados', t.r.filter(x => x.ignorado).length === 2, t.r.filter(x => x.ignorado));
  check('SQL: copia grava tipo notificacao_gestao; particular notificacao', t.s.filter(s => s.includes("'notificacao_gestao'")).length === gest.length && t.s.filter(s => s.includes(", 'notificacao', ")).length === part.length, t.s);
  check('SQL: copia grava o grupo de gestao', t.s.filter(s => s.includes(GG)).length === gest.length);
}
// 3) aviso_gestao_semtec = nao: sem tecnico continua ignorado, copias dos outros saem
{
  const t = tudo(N, cfgCom({ aviso_grupo_gestao: GG }), CASOS());
  check('semtec nao: sem tecnico ignorado', t.r.some(x => x.evento === 'SEMTEC' && x.ignorado));
  check('semtec nao: 1 copia por particular, nenhuma do sem tecnico', t.m.filter(x => x.grupo_jid === GG).length === t.m.filter(x => /@c\.us$/.test(x.grupo_jid)).length && !t.m.some(x => x.evento === 'SEMTEC'));
}
// 4) grupo sem @g.us no parametro
{
  const t = tudo(N, cfgCom({ aviso_grupo_gestao: '120363000000000000' }), [{ ev: '1', ch: ch({ id_tecnico: '46' }) }]);
  check('id sem @g.us vira @g.us', t.m.some(x => x.grupo_jid === GG));
}
// 5) limites
{
  const muitos = n => Array.from({ length: n }, () => ({ ev: '1', ch: ch({ id_tecnico: '46' }) }));
  let r = rotear(N, GEST, muitos(10));
  check('10 avisos com gestao: 8 saem (16 mensagens), 2 no limite de mensagens', r.filter(x => !x.ignorado).length === 8 && r.filter(x => /16 mensagens/.test(x.motivo || '')).length === 2, r.map(x => x.motivo));
  r = rotear(N, cfgCom({ aviso_grupo_gestao: GG, envio_max_rodada: '30' }), muitos(12));
  check('envio_max_rodada 30: vale o limite de 10 avisos', r.filter(x => !x.ignorado).length === 10 && r.filter(x => /10 avisos/.test(x.motivo || '')).length === 2);
  r = rotear(N, CFG, muitos(12));
  check('desligado: limite de 10 avisos como antes', sem(r.map(x => x.motivo || null)) === sem(rotear(V, CFG, muitos(12)).map(x => x.motivo || null)) && r.filter(x => !x.ignorado).length === 10);
  const semtecs = Array.from({ length: 20 }, () => ({ ev: 'SEMTEC', ch: ch({}), extra: { realerta: false, escalar: false, idade_min: 12 } }));
  r = rotear(N, GEST, semtecs);
  check('so gestao conta 1 mensagem: 16 de 20 saem', r.filter(x => !x.ignorado).length === 16, r.map(x => x.motivo));
}
// 6) modo grupo (aviso_privado = nao): nada novo acontece alem da copia
{
  const c = cfgCom({ aviso_privado: 'nao' }), casos = CASOS();
  const a = tudo(V, c, casos), b = tudo(N, c, casos);
  check('aviso_privado nao + gestao desligada: identico', sem(a.m) === sem(b.m));
}
console.log(`teste24: ${ok} ok, ${falhas.length} falha(s)`);
process.exit(falhas.length ? 1 : 0);
