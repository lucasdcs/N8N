// Workflow: WhatsApp - Notificacoes de chamados IXC (WAHA)
// No: Rotear

function unwrap(x) {
  if (x && typeof x === 'object' && typeof x.data === 'string') {
    try { return JSON.parse(x.data); } catch (e) { return x; }
  }
  return x || {};
}
function paraData(s) { // 'YYYY-MM-DD HH:MM:SS' (horario de Brasilia) -> ms (tratado como UTC, so pra comparar)
  const [d, h] = s.split(' '); const [Y, M, D] = d.split('-').map(Number); const [hh, mm, ss] = (h || '0:0:0').split(':').map(Number);
  return Date.UTC(Y, M - 1, D, hh, mm, ss || 0);
}
function agoraBRT() { return new Date().toLocaleString('sv-SE', { timeZone: 'America/Sao_Paulo' }); }
function carregarConfig() {
  let c = $('Carregar Config').first().json.cfg;
  if (typeof c === 'string') c = JSON.parse(c);
  const idx = (lst, f) => Object.fromEntries((lst || []).map(x => [x.empresa + ':' + x[f], x]));
  return {
    empresas: Object.fromEntries((c.empresas || []).map(e => [e.id, e])),
    tec: idx(c.tecnicos, 'id_func'), loc: idx(c.locais, 'id_condominio'), func: idx(c.funcionarios, 'id_func'),
    param: c.param || {}, pendentes: c.pendentes || [], lembretes: c.lembretes || [],
  };
}
// Regras de roteamento (iguais para todas as empresas; mapas no Postgres, schema ixc)
function localDe(C, emp, chamado, cliente) {
  const id = String(chamado.id_condominio || '0') !== '0' ? String(chamado.id_condominio) : String((cliente || {}).id_condominio || '0');
  return C.loc[emp + ':' + id] || null;
}
function nomePessoa(C, emp, pid) {
  const t = C.tec[emp + ':' + pid]; if (t) return t.nome;
  const f = C.func[emp + ':' + pid]; return f ? f.nome : ('técnico id ' + pid);
}
// Sem ninguem atribuido: grupo do shopping marcando quem esta em marcar_sem_tec (+ coordenacao se escalar)
function rotaSemTecnico(C, emp, loc, escalar) {
  const P = C.param, E = C.empresas[emp] || {};
  if (loc) {
    const marcar = [...(loc.marcar_sem_tec || [])];
    if (escalar) for (const f of (loc.marcar_escalar || [])) if (!marcar.includes(f)) marcar.push(f);
    return { grupo: loc.grupo, marcar, shopping: loc.nome };
  }
  if (!E.semtec_sem_local) return null;
  const marcar = [P.supervisor_fone];
  if (escalar && P.coordenador_fone && !marcar.includes(P.coordenador_fone)) marcar.push(P.coordenador_fone);
  return { grupo: P.grupo_sem_local, marcar, shopping: 'Local não identificado' };
}
// Pessoa atribuida (pid): dono do numero -> grupo dele; senao grupo do shopping (ou do tecnico) marcando a pessoa
function rotaPessoa(C, emp, loc, pid) {
  const P = C.param, E = C.empresas[emp] || {};
  if (E.dono_id && pid === String(E.dono_id)) return { grupo: P.grupo_dono, marcar: [], nome: P.dono_nome, shopping: loc ? loc.nome : null };
  const t = C.tec[emp + ':' + pid];
  const grupo = loc ? loc.grupo : (t ? t.grupo : null);
  if (!grupo) return null;
  return { grupo, marcar: t && t.fone ? [t.fone] : [], nome: nomePessoa(C, emp, pid), shopping: loc ? loc.nome : null }; // shopping sempre: tudo no grupo Resolutto Tecnicos (regra de 29/09/2026)
}
function sqlLit(v) { return v === null || v === undefined ? 'NULL' : "'" + String(v).replace(/'/g, "''") + "'"; }
function sqlArr(a) { return 'ARRAY[' + (a || []).map(sqlLit).join(',') + ']::text[]'; }

// Feriados (ixc.feriados): re-alerta nao sai, igual domingo (regra de 27/09/2026)
let CFGRAW = $('Carregar Config').first().json.cfg; if (typeof CFGRAW === 'string') CFGRAW = JSON.parse(CFGRAW);
const FERIADOS = CFGRAW.feriados_hoje || [];
function feriadoHoje(emp, loc) {
  return FERIADOS.some(f => (!f.empresa || f.empresa === emp) && (!f.id_condominio || (loc && String(f.id_condominio) === String(loc.id_condominio))));
}
// Plantão do dia (ixc.escala_dia, planilha ESCALAS aba HOJE): quem está escalado no shopping hoje (regra de 29/09/2026)
function normTxt(s) { return String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, ''); }
const PALAVRAS_GENERICAS = new Set(['shopping', 'outlet', 'plaza', 'mall', 'open', 'patio', 'catuai', 'palladium', 'center', 'centro', 'park', 'boulevard', 'ifashion']);
function plantaoHoje(C, ESCALA, emp, loc) {
  if (!loc) return null;
  const linhas = ESCALA.filter(x => x.empresa === emp && String(x.id_condominio) === String(loc.id_condominio));
  if (!linhas.length) return null;
  const chaves = normTxt(loc.nome).split(/[^a-z0-9]+/).filter(w => w.length >= 4 && !PALAVRAS_GENERICAS.has(w));
  // "Fulano em Porto Belo e Beltrano em Tijucas" -> só a parte deste shopping
  let partes = linhas.flatMap(x => String(x.tecnico).split(/\s+e\s+|[,;/]/)).map(s => s.trim()).filter(Boolean);
  const doLocal = partes.filter(p => chaves.some(k => normTxt(p).includes(k)));
  if (doLocal.length) partes = doLocal;
  const nomes = partes.map(p => p.replace(/\s+(em|no|na|do|da)\s+.*$/i, '').trim()).filter(Boolean);
  const texto = ' ' + normTxt(nomes.join(' ')).replace(/[^a-z0-9]+/g, ' ') + ' ';
  const tem = (w) => w && texto.includes(' ' + w + ' ');
  // técnico cadastrado cujo 1º nome aparece; se dois tiverem o mesmo 1º nome, desempata pelo 2º (senão não marca ninguém)
  const porPrimeiro = {};
  for (const t of Object.values(C.tec).filter(t => t.empresa === emp)) {
    const [p1, p2] = normTxt(t.nome_planilha || t.nome).split(/\s+/);  // 0.4.1: nome na planilha (Painel do Bot); vazio = nome
    if (tem(p1)) (porPrimeiro[p1] = porPrimeiro[p1] || []).push({ t, p2 });
  }
  const tecs = [];
  for (const cands of Object.values(porPrimeiro)) {
    if (cands.length === 1) {  // 0.4.3: 2o nome da planilha nao pode contradizer ("Joao Soares" x "Joao Henrique")
      const p = cands[0], ns = nomes.map(n => normTxt(n).replace(/[^a-z0-9]+/g, ' ').trim().split(' ')).filter(w => w[0] === normTxt(p.t.nome_planilha || p.t.nome).split(/\s+/)[0]);
      if (!ns.length || ns.some(w => !w[1] || !p.p2 || w.includes(p.p2))) tecs.push(p.t);
    }
    else { const f = cands.filter(c => tem(c.p2)); if (f.length === 1) tecs.push(f[0].t); }
  }
  // 0.4.2: renomeado no painel sem "Nome na planilha" ("Juliano" -> "Testinho - Juliano"): o nome da planilha esta
  // dentro do nome do cadastro (todas as palavras, >= 3 letras) e so um tecnico da empresa bate
  const palR = s => normTxt(s).replace(/[^a-z0-9]+/g, ' ').trim().split(' ').filter(Boolean);
  const daEmp = Object.values(C.tec).filter(t => t.empresa === emp);
  const contido = n => { const w = palR(n); if (!w.length || w.some(p => p.length < 3)) return null;
    const r = daEmp.filter(t => !t.nome_planilha && w.every(p => palR(t.nome).includes(p))); return r.length === 1 ? r[0] : null; };
  const extra = {};
  for (const n of nomes) {
    const w = palR(n);
    if (tecs.some(t => { const k = palR(t.nome_planilha || t.nome); return k[0] === w[0] && (!w[1] || !k[1] || w.includes(k[1])); })) continue;  // ja ligado pela regra da 0.4.1 (0.4.3: com o 2o nome compativel)
    const t = contido(n);
    if (t && !tecs.includes(t)) { tecs.push(t); extra[n] = t; }
  }
  // 0.4.1: o plantao sai com o nome do cadastro (editado no painel) quando o tecnico da planilha foi identificado
  const pal_ = s => normTxt(s).replace(/[^a-z0-9]+/g, ' ').trim().split(' ').filter(Boolean);
  const exibe = nomes.map(n => {
    const w = pal_(n), c = tecs.filter(t => pal_(t.nome_planilha || t.nome)[0] === w[0]);
    const t = c.length === 1 ? c[0] : c.find(t => { const k = pal_(t.nome_planilha || t.nome); return k[1] && w.includes(k[1]); });
    return t ? t.nome : (extra[n] ? extra[n].nome : n);  // 0.4.2: extra = regra do nome contido
  });
  // 0.4.3: o tecnico atribuido "esta na planilha" se algum nome tem o 1o nome dele e o 2o nao contradiz
  const bate = t => { const k = palR(t.nome_planilha || t.nome); return nomes.some(n => { const w = palR(n); return w[0] === k[0] && (!w[1] || !k[1] || w.includes(k[1]) || k.includes(w[1])); }); };
  return { nomes: exibe, texto, tecs, tem, bate };
}

const ESCALA_HOJE = CFGRAW.escala_hoje || [];

// 1 mensagem por chamado por checagem (estado final). Grupo = shopping (condominio do chamado ou do cliente).
const C = carregarConfig();
// 0.6.0 (24/11/2026): avisos so no particular do tecnico atribuido; nada em grupo. aviso_privado = 'nao' volta aos grupos.
const PRIVADO_ = String(C.param.aviso_privado || 'sim').trim().toLowerCase() !== 'nao';
// 0.6.15: copia de cada aviso no grupo de gestao (aviso_grupo_gestao); 'sem tecnico' so na gestao se aviso_gestao_semtec = sim
const GESTAO_ = String(C.param.aviso_grupo_gestao || '').trim() !== '';
const GESTAO_SEMTEC_ = GESTAO_ && String(C.param.aviso_gestao_semtec || 'nao').trim().toLowerCase() === 'sim';
const agoraMs = paraData(agoraBRT());
const items = $input.all();
const porChamado = new Map();
const out = [];
for (let i = 0; i < items.length; i++) {
  const ev = $('Processar Eventos').itemMatching(i).json;
  const emp = ev.empresa, tipo = String(ev.id_evento);
  const ch = unwrap($('Buscar Chamado').itemMatching(i).json);
  const chamado = (ch.registros && ch.registros[0]) || {};
  if (!chamado.id) {
    out.push({ pairedItem: { item: i }, json: { ignorado: true, empresa: emp, id_chamado: ev.id_chamado, protocolo: null, evento: tipo, motivo: 'falha ao consultar o chamado no IXC' } });
    continue;
  }
  const cr = unwrap(items[i].json);
  const cliente = (cr.registros && cr.registros[0]) || {};
  const key = emp + ':' + chamado.id + (tipo === 'INFRA' ? ':INFRA' : ''); // aviso de infra e separado do aviso normal
  const e = porChamado.get(key) || { novo: false };
  if (tipo === '1') { e.novo = true; e.textoAbertura = ev.mensagem; }
  if (!(e.ev && e.ev !== 'SEMTEC' && tipo === 'SEMTEC')) { e.i = i; e.msg = ev; e.ev = tipo; }
  e.chamado = chamado; e.cliente = cliente; e.emp = emp;
  porChamado.set(key, e);
}
// 0.6.6: pedido de infra pelo encaminhamento, com ou sem responsavel (particular de infra_fone; so com aviso_privado):
//  - O.S. aberta ou transferida para o dono do numero (responsavel pela infra, empresas.dono_id);
//  - O.S. aberta com assunto de infra (infra_assuntos = 'EMPRESA:id,...');
//  - O.S. aberta ou transferida estando no setor de infra (infra_setores = 'EMPRESA:id,...').
// 1 pedido por O.S. a cada 6 h, a mesma trava do pedido escrito (Processar Eventos). O.S. ja finalizada nao avisa.
const listaEmp_ = s => new Set(String(s || '').split(',').map(x => x.replace(/\s+/g, '')).filter(Boolean));
const INFRA_ASS_ = listaEmp_(C.param.infra_assuntos), INFRA_SET_ = listaEmp_(C.param.infra_setores);
const stI_ = $getWorkflowStaticData('global'); stI_.infra = stI_.infra || {};
function infraPeloChamado_(e, base, loc, pid) {
  const { chamado, emp, ev, msg } = e, E = C.empresas[emp] || {};
  if (!(e.novo || ev === '4')) return;  // so aberto ou transferido (assumido nao)
  const dono = !!(pid && E.dono_id && pid === String(E.dono_id));
  const porAssunto = e.novo && INFRA_ASS_.has(emp + ':' + chamado.id_assunto);
  const porSetor = INFRA_SET_.has(emp + ':' + chamado.setor);
  if (!dono && !porAssunto && !porSetor) return;
  const ki = emp + ':' + chamado.id;
  if (agoraMs - (stI_.infra[ki] || 0) < 6 * 3600000) return;  // ja avisado (texto, dono, assunto ou setor) nas ultimas 6 h
  const j = Object.assign({}, base, { evento: 'INFRA' });
  const foneI = String(C.param.infra_fone || '').replace(/\D/g, '');
  if (String(chamado.status) === 'F') { out.push({ pairedItem: { item: e.i }, json: Object.assign(j, { ignorado: true, motivo: 'pedido de infra: O.S. já finalizada' }) }); return; }
  if (foneI.length < 12) { out.push({ pairedItem: { item: e.i }, json: Object.assign(j, { ignorado: true, motivo: 'pedido de infra: infra_fone não cadastrado' }) }); return; }
  stI_.infra[ki] = agoraMs;
  out.push({ pairedItem: { item: e.i }, json: Object.assign(j, {
    ignorado: false, chamado, cliente: e.cliente, mensagem: (e.novo && e.textoAbertura) || msg.mensagem || '', grupo_jid: foneI + '@c.us', marcar: [],
    nome: null, shopping: loc ? loc.nome : 'Local não identificado', sem_tecnico: false, evento_emoji: '🏗️',
    evento_label: 'Pedido de infra' + (pid && !dono ? ' — ' + nomePessoa(C, emp, pid) : ''), folga: null, evento_chave: null, tempo: null, folga_v: null,
    primeira: false,
  }) });
}
for (const e of porChamado.values()) {
  const { msg, chamado, cliente, ev, emp } = e;
  const E = C.empresas[emp] || {};
  const base = { empresa: emp, id_chamado: chamado.id, protocolo: chamado.protocolo, evento: ev };
  if ((E.ignorar_assuntos || []).includes(String(chamado.id_assunto))) {
    out.push({ pairedItem: { item: e.i }, json: Object.assign(base, { ignorado: true, motivo: 'assunto automático' }) });
    continue;
  }
  if ((E.assuntos_financeiros || []).includes(String(chamado.id_assunto))) {
    out.push({ pairedItem: { item: e.i }, json: Object.assign(base, { ignorado: true, motivo: 'assunto financeiro' }) });
    continue;
  }
  const loc = localDe(C, emp, chamado, cliente);
  const tecChamado = String(chamado.id_tecnico || '0') !== '0' ? String(chamado.id_tecnico) : null;
  const tecEvento = String(msg.id_tecnico || '0') !== '0' ? String(msg.id_tecnico) : null;
  let rota, emoji, label, semTec = false, folga = null, chave = null, tempo = null, folgaV = null;  // 0.3.0: chave/tempo/folgaV = mensagens do painel
  if (ev === 'INFRA') {
    if (tecChamado && tecChamado === String(E.dono_id) && !PRIVADO_) continue; // ja esta com o responsável pela infra: o aviso normal (grupo dele) cobre; 0.6.6: no particular o aviso do dono nao sai, entao o pedido sai
    if (String(chamado.status) === 'F') { out.push({ pairedItem: { item: e.i }, json: Object.assign(base, { ignorado: true, motivo: 'pedido de infra: O.S. já finalizada' }) }); continue; }  // 0.6.6
    emoji = '🏗️'; label = 'Pedido de infra' + (msg.autor && msg.autor !== '0' ? ' — ' + nomePessoa(C, emp, msg.autor) : '');
    rota = { grupo: C.param.grupo_dono, marcar: [], nome: null, shopping: loc ? loc.nome : 'Local não identificado' };
  } else if (ev === 'SEMTEC') {
    if (tecChamado || e.novo) continue; // alguem assumiu / acabou de abrir
    rota = rotaSemTecnico(C, emp, loc, msg.escalar);
    if (!rota) { out.push({ pairedItem: { item: e.i }, json: Object.assign(base, { ignorado: true, motivo: 'sem técnico e sem shopping mapeado' }) }); continue; }
    semTec = true;
    if (msg.realerta && C.param.feriados_ativo === 'sim' && feriadoHoje(emp, loc)) continue; // desligado por hora (regra de 27/09)
    if (msg.realerta) {
      const h = Math.floor((msg.idade_min || 0) / 60);
      const t = h >= 24 ? Math.floor(h / 24) + 'd ' + (h % 24) + 'h' : h + 'h';
      emoji = msg.escalar ? '🚨' : '⚠️'; label = 'Chamado segue sem técnico há ' + t + (msg.escalar ? ' (escalado)' : ''); chave = msg.escalar ? 'aviso.escalado' : 'aviso.segue_sem_tecnico'; tempo = t;
    } else { emoji = '⚠️'; label = 'Chamado sem técnico há 10+ min'; chave = 'aviso.sem_tecnico'; }
  } else {
    const pid = tecEvento || tecChamado;
    if (PRIVADO_) infraPeloChamado_(e, base, loc, pid);  // 0.6.6: pedido de infra pelo encaminhamento (dono, assunto ou setor de infra)
    if (!pid) continue; // aberto sem ninguem: espera o aviso SEMTEC
    const idade = chamado.data_abertura ? (agoraMs - paraData(chamado.data_abertura)) / 60000 : 9999;
    if (e.novo || (ev === '4' && idade < 15)) { emoji = '🆕'; label = 'Novo chamado'; chave = 'aviso.novo'; }
    else if (ev === '4') { emoji = '📨'; label = 'Chamado transferido'; chave = 'aviso.transferido'; }
    else { emoji = '👤'; label = 'Chamado assumido'; chave = 'aviso.assumido'; }
    // Auditoria do __NOME__ Del Corsi nao notifica (regra de 02/10/2026); se ele transferir pra outra pessoa, avisa normal
    const txtCh = [e.textoAbertura, msg.mensagem, chamado.mensagem].filter(Boolean).join(' ');
    if (/del\s+corsi/i.test(nomePessoa(C, emp, pid)) && /auditoria/i.test(txtCh)) {
      out.push({ pairedItem: { item: e.i }, json: Object.assign(base, { ignorado: true, motivo: 'auditoria do __NOME__ Del Corsi' }) });
      continue;
    }
    rota = rotaPessoa(C, emp, loc, pid);
    if (!rota && PRIVADO_) rota = { grupo: null, marcar: [], nome: nomePessoa(C, emp, pid), shopping: null };  // 0.6.0
    if (!rota) { out.push({ pairedItem: { item: e.i }, json: Object.assign(base, { ignorado: true, motivo: 'sem shopping mapeado e pessoa fora do mapa (' + nomePessoa(C, emp, pid) + ')' }) }); continue; }
    // Técnico de campo atribuído mas fora da escala de hoje no shopping: marca também quem está de plantão (regra de 29/09/2026)
    const tAtrib = C.tec[emp + ':' + pid];
    if (tAtrib && loc && rota.grupo === loc.grupo) {
      const pl = plantaoHoje(C, ESCALA_HOJE, emp, loc);
      if (pl && pl.nomes.length && !pl.tecs.includes(tAtrib) && !pl.bate(tAtrib)) {
        rota.marcar = [...rota.marcar];
        for (const t of pl.tecs) if (t.fone && !rota.marcar.includes(t.fone)) rota.marcar.push(t.fone);
        folga = tAtrib.nome + ' está de folga hoje — plantão no ' + loc.nome + ': ' + pl.nomes.join(' e ');
        folgaV = { tecnico: tAtrib.nome, shopping: loc.nome, plantao: pl.nomes.join(' e ') };
      }
    }
  }
  // 0.5.0: tipo de aviso desativado no Painel do Bot -> nao envia, registra como ignorado
  const MSG_OFF_ = (() => { try { let c = $('Carregar Config').first().json.cfg; if (typeof c === 'string') c = JSON.parse(c); return (c && c.mensagens) || {}; } catch (x) { return {}; } })();
  if (chave && MSG_OFF_[chave] === null) { out.push({ pairedItem: { item: e.i }, json: Object.assign(base, { ignorado: true, motivo: 'aviso desativado no Painel do Bot (' + chave + ')' }) }); continue; }
  // 0.6.0: so particular: tecnico atribuido (aberto/transferido) ou responsavel pela infra (infra_fone). Assumido, sem tecnico,
  // dono do numero, fora do cadastro ou sem telefone = nao sai (fica como ignorado)
  let tecNome_ = null, soGestao_ = false;  // 0.6.15
  if (PRIVADO_) {
    const pidP = (ev === 'INFRA' || ev === 'SEMTEC') ? null : (tecEvento || tecChamado);
    const tP = pidP ? C.tec[emp + ':' + pidP] : null;
    const foneP = tP ? String(tP.fone || '').replace(/\D/g, '') : '';
    let motivoP = null;
    const foneI = String(C.param.infra_fone || '').replace(/\D/g, '');
    if (ev === 'SEMTEC') { if (GESTAO_SEMTEC_) soGestao_ = true; else motivoP = 'sem técnico atribuído (avisos só no particular do técnico)'; }
    else if (ev === 'INFRA') { if (foneI.length < 12) motivoP = 'pedido de infra: infra_fone não cadastrado'; }
    else if (label === 'Chamado assumido') motivoP = 'chamado assumido (não notifica)';
    else if (!pidP) motivoP = 'sem técnico atribuído (avisos só no particular do técnico)';
    else if (E.dono_id && pidP === String(E.dono_id)) motivoP = 'atribuído ao dono do número (avisos só no particular do técnico)';
    else if (!tP) motivoP = 'pessoa fora do cadastro de técnicos (' + nomePessoa(C, emp, pidP) + ')';
    else if (foneP.length < 12) motivoP = 'técnico sem telefone cadastrado (' + tP.nome + ')';
    if (motivoP) { out.push({ pairedItem: { item: e.i }, json: Object.assign(base, { ignorado: true, motivo: motivoP }) }); continue; }
    tecNome_ = ev === 'INFRA' ? 'responsável pela infra' : (tP ? tP.nome : null);
    rota = soGestao_ ? { grupo: null, marcar: [], nome: null, shopping: loc ? loc.nome : 'Local não identificado' }
      : ev === 'INFRA' ? { grupo: foneI + '@c.us', marcar: [], nome: null, shopping: loc ? loc.nome : 'Local não identificado' }
      : { grupo: foneP + '@c.us', marcar: [], nome: null, shopping: loc ? loc.nome : null };
    semTec = soGestao_; folga = null; folgaV = null;
  }
  out.push({ pairedItem: { item: e.i }, json: Object.assign(base, {
    ignorado: false, ...(GESTAO_ ? { so_gestao: soGestao_, tecnico_nome: tecNome_ } : {}), chamado, cliente, mensagem: (e.novo && e.textoAbertura) || msg.mensagem || '', grupo_jid: rota.grupo, marcar: rota.marcar,
    nome: rota.nome || null, shopping: rota.shopping, sem_tecnico: semTec, evento_emoji: emoji, evento_label: label, folga, evento_chave: chave, tempo, folga_v: folgaV,
    primeira: !!(e.novo || (ev === 'SEMTEC' && !msg.realerta)), // 1a notificacao do chamado (planta da loja, regra de 29/09/2026)
  }) });
}
// 0.6.1: no maximo aviso_max_rodada avisos por rodada (anti-bloqueio); o excedente fica registrado como ignorado
const MAXR_ = C.param.aviso_max_rodada === undefined || C.param.aviso_max_rodada === '' ? 10 : +C.param.aviso_max_rodada;
// 0.6.15: com o grupo de gestao, tambem no maximo envio_max_rodada mensagens (particular + copia = 2; so gestao = 1)
const MAXM_ = C.param.envio_max_rodada === undefined || C.param.envio_max_rodada === '' ? 16 : +C.param.envio_max_rodada;
let envR_ = 0, envM_ = 0;
for (const o of out) {
  if (o.json.ignorado) continue;
  const porAviso_ = !o.json.so_gestao && ++envR_ > MAXR_;
  const porMsg_ = GESTAO_ && (envM_ += o.json.so_gestao ? 1 : 2) > MAXM_;
  if (porAviso_ || porMsg_) {
    const j = o.json;
    o.json = { empresa: j.empresa, id_chamado: j.id_chamado, protocolo: j.protocolo, evento: j.evento, ignorado: true, motivo: porAviso_ ? 'limite de ' + MAXR_ + ' avisos por rodada (anti-bloqueio)' : 'limite de ' + MAXM_ + ' mensagens por rodada (anti-bloqueio)' };
  }
}
return out;

