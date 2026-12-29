// Workflow: WhatsApp - Comandos ixc e consulta de escala (WAHA)
// No: Escala: Montar Resposta

// 0.3.0 (Painel do Bot): textos editaveis em ixc.mensagens; sem texto editado usa o padrao embutido na chamada.
const MSG_ = (() => { try { let c = $('Escala: Buscar Dados').first().json.cfg; if (typeof c === 'string') c = JSON.parse(c); return (c && c.mensagens) || {}; } catch (e) { return {}; } })();
const OFF_ = Object.keys(MSG_).some(k => MSG_[k] === null);  // 0.5.0: alguma mensagem desativada no Painel do Bot
function M(chave, padrao, v) {
  if (MSG_[chave] === null) return '';  // 0.5.0: desativada no Painel do Bot
  // 0.6.3: variavel do bot desativada no painel (vsys.<nome>) = vazia em todas as mensagens
  if (v) { const v2_ = {}; for (const k of Object.keys(v)) v2_[k] = MSG_['vsys.' + k] === null ? '' : v[k]; v = v2_; }
  const t = typeof MSG_[chave] === 'string' && MSG_[chave].trim() ? MSG_[chave] : padrao;
  if (!v) return t;
  const vazio = k => v[k] === null || v[k] === undefined || String(v[k]) === '';
  return t.split('\n').map(l => {
    const ks = [...l.matchAll(/\{([a-z_]+)\}/g)].map(m => m[1]).filter(k => k in v);
    const vz = ks.filter(vazio);
    // linha so com variaveis vazias (e emoji/pontuacao): some
    if (ks.length && vz.length === ks.length && !/[\p{L}\p{N}]/u.test(l.replace(/\{[a-z_]+\}/g, ''))) return null;
    const s = l.replace(/\{([a-z_]+)\}/g, (x, k) => (k in v ? (vazio(k) ? '' : String(v[k])) : x));
    return vz.length ? s.replace(/[\s—·:-]+$/u, '') : s;
  }).filter(l => l !== null).join('\n');
}
// Interpreta o comando "ixc ..." de forma deterministica (sem IA) contra a config do banco (schema ixc).
// Saida: { resposta } para consulta/erro, ou { acao, resumo } para registrar pendente, ou { aplicar/cancelar: true }.
let cfg = $('Escala: Buscar Dados').first().json.cfg;
if (typeof cfg === 'string') cfg = JSON.parse(cfg);
const f = { args: '' };
const args = f.args;
const norm = s => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, ' ').trim();
const A = norm(args);
const EMP = Object.fromEntries((cfg.empresas || []).map(e => [e.id, e.nome]));
const TEC = cfg.tecnicos || [], LOC = cfg.locais || [], P = cfg.param || {};
const out = o => [{ json: Object.assign({ resposta: null, acao: null, resumo: null, aplicar: false, cancelar: false, fone_validar: null }, o) }];

const AJUDA = M('cmd.ajuda', '🛠️ *Comandos IXC* (só valem depois de *ixc ok*)\n\n*ixc lista* [empresa ou shopping] — quem é marcado em cada shopping\n*ixc tecnicos* [empresa] — técnicos e números\n*ixc quem* <shopping ou técnico> — quem atende, horário, hoje e amanhã (*ixc quem hoje* = todos)\n\n*ixc shopping* <shopping> *tecnico* <técnico> — troca o técnico do shopping\n*ixc numero* <técnico> <telefone> — troca o número do técnico\n*ixc incluir* <técnico ou telefone> *em* <shopping> — marca também essa pessoa quando o chamado ficar sem técnico\n*ixc remover* <técnico ou telefone> *de* <shopping>\n*ixc novo tecnico* <empresa> <id no IXC> <nome> <telefone>\n\n*ixc ok* — aplica a alteração pendente · *ixc cancelar* — descarta\n\nEx.: _ixc shopping Tijucas tecnico Joao_ · _ixc numero Fulano 41 99999-0000_');

function fmtFone(x) {
  const d = String(x || '').replace(/\D/g, '');
  const m = d.match(/^55(\d{2})(\d{4,5})(\d{4})$/);
  return m ? '(' + m[1] + ') ' + m[2] + '-' + m[3] : d;
}
function lerFone(s) {
  let d = String(s || '').replace(/\D/g, '').replace(/^0+/, '');
  if (d.length === 10 || d.length === 11) d = '55' + d;
  return /^55\d{10,11}$/.test(d) ? d : null;
}
function nomeFone(emp, fone) {
  const t = TEC.find(t => t.fone === fone && (!emp || t.empresa === emp)) || TEC.find(t => t.fone === fone);
  if (t) return t.nome;
  if (fone === P.supervisor_fone) return (P.supervisor_nome || 'Supervisor') + ' (supervisor)';
  if (fone === P.coordenador_fone) return (P.coordenador_nome || 'Coordenador') + ' (coordenador)';
  return fmtFone(fone);
}
// Acha 1 shopping pelo nome (aceita "4B Palladium" pra desambiguar)
function acharLocal(q, emp) {
  let s = norm(q);
  if (!s) return { erro: 'Faltou o shopping.' };
  const pref = Object.keys(EMP).find(e => s.startsWith(norm(e) + ' '));
  if (pref && !emp) { emp = pref; s = s.slice(norm(pref).length + 1); }
  const cand = LOC.filter(l => !emp || l.empresa === emp);
  let hits = cand.filter(l => norm(l.nome) === s);
  if (!hits.length) hits = cand.filter(l => norm(l.nome).includes(s));
  if (!hits.length) hits = cand.filter(l => s.split(' ').every(p => norm(l.nome).includes(p)));
  if (hits.length === 1) return { loc: hits[0] };
  if (!hits.length) return { erro: M('cmd.nao_achei_shopping', 'Não achei o shopping "{busca}". Veja os nomes com *ixc lista*.', { busca: q }) };
  return { erro: 'Mais de um shopping bate com "' + q + '":\n' + hits.map(l => '• ' + l.empresa + ' ' + l.nome).join('\n') + '\nEscreva com a empresa na frente, ex.: _' + hits[0].empresa + ' ' + hits[0].nome + '_' };
}
// Acha 1 tecnico pelo nome (opcionalmente dentro de uma empresa)
function acharTec(q, emp) {
  let s = norm(q);
  if (!s) return { erro: 'Faltou o técnico.' };
  const pref = Object.keys(EMP).find(e => s.startsWith(norm(e) + ' '));
  if (pref && !emp) { emp = pref; s = s.slice(norm(pref).length + 1); }
  const cand = TEC.filter(t => !emp || t.empresa === emp);
  let hits = cand.filter(t => norm(t.nome) === s);
  if (!hits.length) hits = cand.filter(t => s.split(' ').every(p => norm(t.nome).split(' ').some(w => w.startsWith(p))));
  if (hits.length === 1) return { tec: hits[0] };
  if (!hits.length) return { erro: M('cmd.nao_achei_tecnico', 'Não achei o técnico "{busca}"{na_empresa}. Veja com *ixc tecnicos*{empresa} (técnico novo: *ixc novo tecnico*).', { busca: q, na_empresa: emp ? ' na ' + emp : '', empresa: emp ? ' ' + emp : '' }) };
  return { erro: 'Mais de um técnico bate com "' + q + '":\n' + hits.map(t => '• ' + t.empresa + ' ' + t.nome).join('\n') + '\nEscreva o nome completo ou com a empresa na frente.' };
}
function lerData(s) {
  const m = String(s).match(/^(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?$/);
  if (!m) return null;
  const hoje = new Date(new Date().toLocaleString('en-US', { timeZone: 'America/Sao_Paulo' }));
  let y = m[3] ? +m[3] : hoje.getFullYear();
  if (y < 100) y += 2000;
  const d = new Date(Date.UTC(y, +m[2] - 1, +m[1]));
  if (d.getUTCDate() !== +m[1] || d.getUTCMonth() !== +m[2] - 1) return null;
  if (!m[3] && d < Date.UTC(hoje.getFullYear(), hoje.getMonth(), hoje.getDate())) d.setUTCFullYear(y + 1);
  return d.toISOString().slice(0, 10);
}
const brData = iso => iso.slice(8, 10) + '/' + iso.slice(5, 7) + '/' + iso.slice(0, 4);
const locTxt = l => l.nome + ' (' + l.empresa + ')';
// separa "X em Y" / "X de Y" pelo ULTIMO separador (nome de shopping nao costuma ter " em ")
function dividir(s, sep) {
  const i = s.toLowerCase().lastIndexOf(' ' + sep + ' ');
  return i < 0 ? null : [s.slice(0, i).trim(), s.slice(i + sep.length + 2).trim()];
}

// ---- ixc quem: tecnico x shopping x horario (escala_base + escala_dia sincronizada da planilha ESCALAS) ----
const EB = Object.fromEntries((cfg.escala_base || []).map(b => [b.empresa + ':' + b.id_condominio, b]));
const ED = cfg.escala_dia || [];
const DIAS = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sab'];
const DIAS_TXT = { dom: 'dom', seg: 'seg', ter: 'ter', qua: 'qua', qui: 'qui', sex: 'sex', sab: 'sáb' };
const [hojeIso, horaAgora] = String(cfg.hoje || '').split(' ');
const addDia = (iso, n) => { const d = new Date(iso + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const diaSem = iso => DIAS[new Date(iso + 'T12:00:00Z').getUTCDay()];
const ddmm = iso => iso.slice(8, 10) + '/' + iso.slice(5, 7);
const hfmt = h => h ? h.replace('-', '–') : null;
// 2o nome "compativel": algum dos dois nao tem 2o nome, ou o 2o de um aparece no outro (0.4.3)
const palN = s => norm(s).replace(/\(\d{2}\).*$/, '').replace(/[^a-z0-9 ]+/g, ' ').trim().split(/\s+/).filter(Boolean);
const compat = (a, k) => !a[1] || !k[1] || a.includes(k[1]) || k.includes(a[1]);
function foneDe(nome, loc, b) {  // 0.4.3: nome inteiro > 2o nome > unico com o 1o nome (antes: 1a linha com o 1o nome)
  const w = palN(nome); if (!w.length) return '';
  const eq = String((b && b.tecnicos) || '').split(';').map(x => x.trim()).filter(x => palN(x)[0] === w[0]);
  const ok = eq.filter(x => compat(w, palN(x)));
  const m = eq.find(x => palN(x).join(' ') === w.join(' ')) || (w[1] && ok.find(x => palN(x).includes(w[1]))) || (ok.length === 1 ? ok[0] : null);
  const f = m && m.match(/\(\d{2}\)\s*[\d-]+/);
  if (f) return f[0];
  const ts = TEC.filter(t => t.empresa === loc.empresa && palN(t.nome)[0] === w[0] && compat(w, palN(t.nome)));
  return ts.length === 1 && ts[0].fone ? fmtFone(ts[0].fone) : '';
}
function pessoaTxt(x) {  // 0.3.0: "Nome (dd) nnnn-nnnn" -> mensagem escala.shopping.pessoa
  const m = String(x).trim().match(/^(.*?)\s*(\(\d{2}\)\s*[\d-]+)?$/);
  return M('escala.shopping.pessoa', '👤 {tecnico} — {telefone}', { tecnico: m ? m[1] : String(x).trim(), telefone: m && m[2] ? m[2] : '' });
}
// 0.4.1 (Painel do Bot): nome da planilha ESCALAS -> tecnico cadastrado ("nome na planilha"; vazio = nome).
// Nome inteiro igual; senao 1o nome (empate desfeito pelo 2o). Achou: a resposta usa o nome e o telefone do cadastro.
function tecDaPlanilha(emp, nome) {
  const pal = s => norm(s).replace(/[^a-z0-9 ]+/g, ' ').trim().split(/\s+/).filter(Boolean);
  const w = pal(nome); if (!w.length) return null;
  const da = TEC.filter(t => t.empresa === emp);
  const ex = da.filter(t => pal(t.nome_planilha || t.nome).join(' ') === w.join(' '));
  if (ex.length === 1) return ex[0];
  const c = da.filter(t => pal(t.nome_planilha || t.nome)[0] === w[0]);
  if (c.length === 1 && compat(w, pal(c[0].nome_planilha || c[0].nome))) return c[0];  // 0.4.3: 2o nome nao pode contradizer
  if (c.length === 1) return contido_(da, w);  // 0.4.3: "Joao Soares" nao e o "Joao Henrique" que sobrou
  const d = c.filter(t => { const k = pal(t.nome_planilha || t.nome); return k[1] && w.includes(k[1]); });
  if (d.length === 1) return d[0];
  if (c.length) return null;  // 1o nome bate com mais de um e o 2o nao desempatou: como na 0.4.1
  // 0.4.2: renomeado no painel sem "Nome na planilha" ("Juliano" -> "Testinho - Juliano")
  return contido_(da, w);
}
function contido_(da, w) {  // 0.4.2: nome da planilha dentro do nome do cadastro (so com "Nome na planilha" vazio)
  if (w.some(p => p.length < 3)) return null;
  const r = da.filter(t => !t.nome_planilha && w.every(p => palN(t.nome).includes(p)));
  return r.length === 1 ? r[0] : null;
}
// 0.4.2: tecnico do dia no 12x36 = regras acima; senao o telefone da Equipe do shopping (o mesmo que vira o @)
function tecDoDia(loc, nome) {
  const t = tecDaPlanilha(loc.empresa, nome);
  if (t) return t;
  const b = EB[loc.empresa + ':' + loc.id_condominio] || {};
  const f = String(foneDe(nome, loc, b) || '').replace(/\D/g, '');
  if (f.length < 10) return null;
  const r = TEC.filter(x => x.empresa === loc.empresa && String(x.fone || '').replace(/\D/g, '').slice(-10) === f.slice(-10));
  return r.length === 1 ? r[0] : null;
}
function quemNoDia(loc, iso) {
  const b = EB[loc.empresa + ':' + loc.id_condominio] || {};
  // 0.6.17: escala (equipe) = so a equipe do shopping, nunca a planilha ESCALAS (antes seguia a planilha como o 12x36)
  if (b.tipo === 'escala') return b.tecnicos ? b.tecnicos.replace(/;/g, ' /') : M('escala.sem_tecnico', 'sem técnico cadastrado');
  if (b.tipo === '12x36') {
    const ns = ED.filter(d => d.empresa === loc.empresa && d.id_condominio === loc.id_condominio && String(d.data).slice(0, 10) === iso).map(d => d.tecnico);
    if (ns.length) return ns.map(n => { const t = tecDoDia(loc, n); return t ? t.nome + (t.fone ? ' ' + fmtFone(t.fone) : '') : n + ' ' + foneDe(n, loc, b); }).join(' / ').trim();  // 0.4.1
    return b.tecnicos ? b.tecnicos.replace(/;/g, ' /') : M('escala.sem_escala_dia', '_(escala do dia não encontrada na planilha)_');  // sem escala do dia -> equipe da escala base
  }
  const tp = TEC.find(t => t.empresa === loc.empresa && t.id_func === loc.tec_padrao);
  if (tp) return tp.nome + (tp.fone ? ' ' + fmtFone(tp.fone) : '');
  return b.tecnicos ? b.tecnicos.replace(/;/g, ' /') : M('escala.sem_tecnico', 'sem técnico cadastrado');
}
function statusAgora(h) {
  if (!h) return '';
  const [ini, fim] = h.split('-');
  if (horaAgora < ini) return M('escala.status.comeca', ' · ⏳ começa às {inicio}', { inicio: ini });
  if (horaAgora <= fim) return M('escala.status.atendendo', ' · 🟢 em atendimento (até {fim})', { fim });
  return M('escala.status.encerrou', ' · 🔴 encerrou às {fim}', { fim });
}
function semana(b) {
  const ordem = ['seg', 'ter', 'qua', 'qui', 'sex', 'sab', 'dom'], grupos = [];
  for (const d of ordem) {
    const h = b[d] || null, g = grupos[grupos.length - 1];
    if (g && g.h === h) g.fim = d; else grupos.push({ ini: d, fim: d, h });
  }
  return grupos.filter(g => g.h).map(g => DIAS_TXT[g.ini] + (g.fim !== g.ini ? '–' + DIAS_TXT[g.fim] : '') + ' ' + hfmt(g.h)).join(' · ') || 'sem horário cadastrado';
}
function linhaDia(loc, iso, agora) {
  const b = EB[loc.empresa + ':' + loc.id_condominio] || {};
  const h = b[diaSem(iso)];
  const rv = { rotulo: agora ? 'Hoje' : 'Amanhã', dia: DIAS_TXT[diaSem(iso)], data: ddmm(iso) };
  if (!h) return M('escala.shopping.nao_atende', '*{rotulo} ({dia} {data})*: não atende', rv);
  const pessoas = quemNoDia(loc, iso).split(' / ').map(x => pessoaTxt(x)).join('\n');
  return M('escala.shopping.dia', '*{rotulo} ({dia} {data})* — {horario}{status}', Object.assign(rv, { horario: hfmt(h), status: agora ? statusAgora(h) : '' })) + '\n' + pessoas;
}
// proximo dia (a partir de depois de amanha) em que o shopping atende - pra sempre mostrar o tecnico
function proximoDia(loc, de) {
  const b = EB[loc.empresa + ':' + loc.id_condominio] || {};
  for (let i = de; i <= 7; i++) { const iso = addDia(hojeIso, i); if (b[diaSem(iso)]) return iso; }
  return null;
}
function pessoasDe(loc, iso) {
  return quemNoDia(loc, iso).split(' / ').map(x => pessoaTxt(x)).join('\n');
}
function detalheLocal(loc) {
  const b = EB[loc.empresa + ':' + loc.id_condominio] || {};
  const linhas = [M('escala.shopping.titulo', '🏬 *{shopping}* ({empresa}){regime}', { shopping: loc.nome, empresa: EMP[loc.empresa] || loc.empresa, regime: b.tipo === '12x36' ? ' · 12x36' : '' }),
    linhaDia(loc, hojeIso, true), '\n', linhaDia(loc, addDia(hojeIso, 1), false)];  // blocos separados (formato de 02/10)
  if (!b[diaSem(hojeIso)] && !b[diaSem(addDia(hojeIso, 1))]) {
    const px = proximoDia(loc, 2);
    if (px) linhas.push('\n', M('escala.shopping.proximo', '*Próximo atendimento ({dia} {data})* — {horario}', { dia: DIAS_TXT[diaSem(px)], data: ddmm(px), horario: hfmt(b[diaSem(px)]) }) + '\n' + pessoasDe(loc, px));
  }
  return linhas.concat([M('escala.shopping.horario', 'Horário: {semana}', { semana: semana(b) })]).concat(b.obs ? ['_' + b.obs + '_'] : []).join('\n');
}
function quem(q) {
  q = String(q || '').replace(/[?!.]+\s*$/, '').replace(/^\s*(e|é|esta|está|ta|tá|atende|trabalha|fica|ficou)?\s*(hoje\s+)?(no|na|em|o|a|do|da)?\s+/i, ' ').trim();
  if (/\s(hoje|amanh[aã]|agora)$/i.test(q)) q = q.replace(/\s+(hoje|amanh[aã]|agora)$/i, '').trim();
  const s = norm(q);
  if (!s || s === 'hoje' || s === 'agora') {
    const linhas = [M('escala.quem_hoje.titulo', '👷 *Quem atende hoje* ({dia} {data}, {hora})', { dia: DIAS_TXT[diaSem(hojeIso)], data: ddmm(hojeIso), hora: horaAgora })];
    let e0 = null;
    for (const l of LOC.slice().sort((a, b) => (a.empresa + a.nome).localeCompare(b.empresa + b.nome))) {
      if (l.empresa !== e0) { e0 = l.empresa; linhas.push('', '*' + (EMP[e0] || e0) + '*'); }
      const b = EB[l.empresa + ':' + l.id_condominio] || {}, h = b[diaSem(hojeIso)];
      linhas.push('• ' + l.nome + ': ' + (h ? quemNoDia(l, hojeIso).replace(/ \(\d{2}\)\s*[\d-]+/g, '') + ' ' + hfmt(h) + statusAgora(h).replace(/^ · /, ' ') : 'não atende hoje'));
    }
    return linhas.join('\n');
  }
  const r = acharLocal(q);
  if (r.loc) return detalheLocal(r.loc);
  // tecnico: onde aparece (tecnico padrao, lista da escala base ou escala do dia)
  const primeiro = s.split(' ')[0];
  const locs = LOC.filter(l => {
    const b = EB[l.empresa + ':' + l.id_condominio] || {};
    const tp = TEC.find(t => t.empresa === l.empresa && t.id_func === l.tec_padrao);
    const nomes = [tp ? tp.nome : '', b.tecnicos || ''].concat(ED.filter(d => d.empresa === l.empresa && d.id_condominio === l.id_condominio).map(d => d.tecnico))
      .concat(ED.filter(d => d.empresa === l.empresa && d.id_condominio === l.id_condominio).map(d => (tecDoDia(l, d.tecnico) || {}).nome || ''));  // 0.4.1 / 0.4.2
    return nomes.some(n => norm(n).split(/[;\s()]+/).some(w => w && w === primeiro) && s.split(' ').every(p => norm(n).includes(p)));
  });
  if (locs.length) return locs.map(detalheLocal).join('\n\n');
  return r.erro.startsWith('Mais de um') ? r.erro : M('cmd.nao_achei_nada', 'Não achei shopping nem técnico "{busca}". Tente *ixc quem hoje* ou *ixc lista*.', { busca: q });
}
const P0 = $('Escala: Filtrar Pergunta').first().json;
const ALIAS = { 
  '4B:199': ['palladium curitiba', 'palladium cwb', 'palladium ctba', 'paladiun curitiba', 'paladium curitiba', 'palladium', 'paladiun', 'paladium'], '4B:199|4B:200|CACTA:263|BUZZ:269': ['curitiba'], '4B:201': ['catuai palladium', 'catuai foz', 'palladium foz', 'foz do iguacu', 'foz'],
  '4B:202': ['palladium umuarama', 'umuarama'], '4B:275': ['cidade dos lagos', 'guarapuava'], '4B:244': ['outlet city center', 'city center campo largo', 'city center', 'citty center', 'city centre', 'cit center', 'sity center', 'citycenter', 'outlet campo largo', 'campo largo'],
  '4B:276': ['pato branco'], '4B:243': ['petropolis'], '4B:200': ['ventura'],
  'BUZZ:280': ['plaza campos gerais', 'campos gerais', 'ponta grossa'], 'BUZZ:269': ['estacao'], 'BUZZ:271': ['gravatai'], 'BUZZ:281': ['canoas shopping', 'canoas'],
  'CACTA:260': ['catuai cascavel', 'cascavel'], 'CACTA:263': ['jockey plaza', 'jockey plazza', 'jockey'], 'CACTA:253': ['park city sumare', 'parck city sumare', 'park city', 'parck city', 'parque city', 'park citi', 'parkcity', 'park sumare', 'shopping sumare', 'sumare'],
  'CACTA:247': ['patteo urupema', 'patteo', 'pateo', 'patio urupema', 'urupema', 'mogi das cruzes'], 'CACTA:253|CACTA:248': ['park shopping', 'parkshopping', 'parck shopping', 'park', 'parck'], 'CACTA:248': ['parkshopping mogi mirim', 'park shopping mogi mirim', 'parkshopping mogi', 'park shopping mogi', 'parck shopping mogi', 'parque shopping mogi', 'park mogi', 'parck mogi', 'shopping mogi mirim', 'mogi mirim', 'mogi mirin'], 'CACTA:206': ['pontal'],
  'PONTO:144': ['ifashion', 'i fashion', 'fashion outlet', 'ifosc', 'tijucas'], 'PONTO:104': ['itajai'], 'PONTO:134': ['porto belo', 'portobelo'],
  'PONTO:159': ['passo fundo'], 'PONTO:273': ['pulse'], 'PONTO:84': ['patio chapeco', 'patio'], 'PONTO:84|PONTO:273': ['chapeco'], 'PONTO:110': ['riviera'],
  'PONTO:216': ['sinop'], 'PELOTAS': ['pelotas'], '4B:201|CACTA:260': ['catuai'] };  // apelidos vistos no historico do N1/N2 (27/07-26/09)
const GENERICOS = ['curitiba'];  // so vale se nenhum shopping especifico foi citado
// 0.4.0 (Painel do Bot): apelidos de ixc.apelidos, editados no painel. Banco sem apelidos = os fixos acima.
const AP_ = Array.isArray(cfg.apelidos) ? cfg.apelidos : [];
if (AP_.length) {
  for (const k of Object.keys(ALIAS)) if (k !== 'PELOTAS') delete ALIAS[k];
  GENERICOS.length = 0;
  for (const a of AP_) {
    const k = (Array.isArray(a.alvos) ? a.alvos : []).join('|'), ap = String(a.a || '').replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();
    if (!k || !ap) continue;
    (ALIAS[k] = ALIAS[k] || []).push(ap);
    if (a.g) GENERICOS.push(ap);
  }
}

const grupos = String((cfg.param || {}).escala_grupos || '').split(',').map(s => s.trim()).filter(Boolean);
if (!grupos.includes(P0.grupo)) return [];
const CAB_ = c => (c ? c + '\n\n' : '');  // 0.5.0: cabecalho desativado nao deixa linha em branco no topo
const marcarFones_ = (r, menc) => r.replace(/()\((\d{2})\)\s*(\d{4,5})-(\d{4})/g, (x, pre, dd, p1, p2) => { const num = '55' + dd + p1 + p2; if (!menc.includes(num)) menc.push(num); return pre + '@' + num; });
// 0.5.0: MENSAGEM NOVA do Painel do Bot (resposta fixa): cabecalho + texto; telefone (dd) nnnnn-nnnn vira @
if (P0.resposta_fixa !== undefined) {
  const corpo0_ = String(P0.resposta_fixa || '').trim();
  if (!corpo0_) return [];
  // 0.6.2: variaveis do painel ({nome} = valor) e {shopping}; M() com chave inexistente = o texto dado, com as variaveis
  // 0.6.3: variavel por shopping {p: padrao, s: {"EMPRESA:ID": valor}}; a 0.6.2 mandava so o valor (texto)
  const VRAW_ = P0.resposta_vars || {};
  const varsDe_ = l => { const o = {}; for (const [k, d] of Object.entries(VRAW_)) {
    if (d && typeof d === 'object') { const s = d.s || {}, ch = l ? l.empresa + ':' + l.id_condominio : null; o[k] = String(ch && s[ch] !== undefined ? s[ch] : (d.p || '')); }
    else o[k] = String(d === null || d === undefined ? '' : d); } return o; };
  const VR_ = varsDe_(null);
  let corpo_;
  if (P0.resposta_shopping === undefined || P0.resposta_shopping === null) corpo_ = M('__resp__', corpo0_, VR_);
  else {
    let t2 = ' ' + norm(P0.resposta_shopping).replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim() + ' ';
    const td = [];
    for (const [k, al] of Object.entries(ALIAS)) for (const a of al) td.push([a, k]);
    td.sort((a, b) => (GENERICOS.includes(a[0]) - GENERICOS.includes(b[0])) || b[0].length - a[0].length);
    const ach = [];
    for (const [a, k] of td) {
      if (GENERICOS.includes(a) && ach.length) continue;
      if (t2.includes(' ' + a + ' ')) { t2 = t2.replace(' ' + a + ' ', ' # '); for (const kk of k.split('|')) if (!ach.includes(kk)) ach.push(kk); }
    }
    let locs_ = ach.map(k => LOC.find(l => l.empresa + ':' + l.id_condominio === k)).filter(Boolean);
    if (!locs_.length) locs_ = LOC.slice().sort((a, b) => String(a.nome).localeCompare(String(b.nome), 'pt-BR'));   // nenhum reconhecido: todos
    const partes_ = locs_.map(l => M('__resp__', corpo0_, Object.assign(varsDe_(l), { shopping: l.nome }))).filter(x => x.trim())
      // 0.6.4: ordem do texto montado (o que vem primeiro agrupa: "{holding} - {shopping}" = por holding)
      .sort((a, b) => a.localeCompare(b, 'pt-BR', { sensitivity: 'base', numeric: true }));
    corpo_ = partes_.join(corpo0_.includes('\n') ? '\n\n' : '\n');
  }
  if (!corpo_.trim()) return [];
  const menc = [];
  const resp = marcarFones_(CAB_(M('escala.cabecalho', '🤖 *Resposta automática do bot de escalas*')) + corpo_, menc);
  return [{ json: { grupo: P0.grupo, resposta: resp, mentioned: menc, resposta_chave: P0.resposta_chave, quoted: { key: { id: P0.id, remoteJid: P0.grupo, fromMe: P0.fromMe, participant: P0.participant }, message: { conversation: P0.texto } } } }];
}
// RESPOSTA DE SETOR (regra de 04/10): contatos de ixc.contatos_setor + horario + se esta atendendo agora; marca o numero
if (P0.setores && P0.setores.length) {
  const ST = cfg.setores || [];
  const TIT = { rh: M('setor.titulo.rh', '👥 *RH*'), financeiro: M('setor.titulo.financeiro', '💰 *Financeiro*'), compras: M('setor.titulo.compras', '🛒 *Compras*'),
    comercial: M('setor.titulo.comercial', '💼 *Comercial*'), n2: M('setor.titulo.n2', '🛠️ *Suporte N2*') };
  const ORD = ['seg', 'ter', 'qua', 'qui', 'sex', 'sab', 'dom'];
  const ivs = h => String(h || '').split(',').map(x => x.trim()).filter(Boolean).map(x => x.split('-'));
  const fH = h => ivs(h).map(([a, b]) => a + '–' + b).join(' e ');
  const sem = c => { const g = []; for (const d of ORD) { const h = c[d] || null, u = g[g.length - 1]; if (u && u.h === h) u.f = d; else g.push({ i: d, f: d, h }); }
    return g.filter(x => x.h).map(x => DIAS_TXT[x.i] + (x.f !== x.i ? '–' + DIAS_TXT[x.f] : '') + ' ' + fH(x.h)).join(' · '); };
  // ESCALA 12x36 NO SETOR (04/10): contato com c.escala ('4B:199') segue a escala do shopping (__NOME__/__NOME__ = 12x36 Palladium Curitiba)
  // 0.6.17: escala de shopping "escala (equipe)": de plantao = 1o nome na equipe do shopping (o horario do dia vem de hEsc)
  const naEquipe = c => String((EB[c.escala] || {}).tecnicos || '').split(';').some(x => norm(x).split(' ')[0] === norm(c.nome).split(' ')[0]);
  const plantao = (c, iso) => (EB[c.escala] || {}).tipo === 'escala' ? naEquipe(c) : ED.some(d => d.empresa + ':' + d.id_condominio === c.escala && String(d.data).slice(0, 10) === iso && norm(d.tecnico).split(' ')[0] === norm(c.nome).split(' ')[0]);
  const hEsc = (c, iso) => ((EB[c.escala] || {})[diaSem(iso)]) || null;
  const nomeEsc = c => { const l = LOC.find(l => l.empresa + ':' + l.id_condominio === c.escala); return l ? l.nome : c.escala; };
  const agora = c => {
    if (c.escala) { const h = hEsc(c, hojeIso); if (!h || !plantao(c, hojeIso)) return false; const [a, b] = h.split('-'); return horaAgora >= a && horaAgora <= b; }
    for (const [a, b] of ivs(c[diaSem(hojeIso)])) if (horaAgora >= a && horaAgora <= b) return true; return false; };
  const status = c => {
    if (c.escala) {
      const h = hEsc(c, hojeIso), amanha = addDia(hojeIso, 1);
      if (plantao(c, hojeIso) && h) { const [a, b] = h.split('-'); if (horaAgora < a) return M('setor.status.plantao_comeca', '⏳ de plantão hoje, começa às {inicio}', { inicio: a }); if (horaAgora <= b) return M('setor.status.plantao_agora', '🟢 de plantão agora (até {fim})', { fim: b });
        const px = addDia(hojeIso, 2); return M('setor.status.plantao_encerrou', '🔴 plantão de hoje encerrou às {fim} · próximo {dia} {data} às {inicio}', { fim: b, dia: DIAS_TXT[diaSem(px)], data: ddmm(px), inicio: (hEsc(c, px) || a + '-').split('-')[0] }); }
      if (plantao(c, amanha) && hEsc(c, amanha)) return M('setor.status.folga_amanha', '🔴 folga hoje · plantão amanhã às {inicio}', { inicio: hEsc(c, amanha).split('-')[0] });
      return M('setor.status.folga', '🔴 folga hoje (12x36)');
    }
    const iv = ivs(c[diaSem(hojeIso)]);
    if (!ORD.some(d => c[d])) return M('setor.status.sem_horario', '⚪ horário não informado');
    for (const [a, b] of iv) if (horaAgora >= a && horaAgora <= b) return M('setor.status.atendendo', '🟢 atendendo agora (até {fim})', { fim: b });
    for (const [a] of iv) if (horaAgora < a) return M('setor.status.volta_hoje', '⏳ volta hoje às {inicio}', { inicio: a });
    for (let i = 1; i <= 7; i++) { const iso = addDia(hojeIso, i), iv2 = ivs(c[diaSem(iso)]); if (iv2.length) return M('setor.status.fora', '🔴 fora do horário · volta {quando} às {inicio}', { quando: i === 1 ? 'amanhã' : DIAS_TXT[diaSem(iso)] + ' ' + ddmm(iso), inicio: iv2[0][0] }); }
    return M('setor.status.sem_horario', '⚪ horário não informado');
  };
  // SO NO RECADOS (regra de 04/10): escala N1/N2 responde em qualquer grupo; financeiro/comercial/compras/rh so no grupo de Recados
  const RECADOS = String((cfg.param || {}).setores_grupo || '__GRUPO_RECADOS__@g.us');
  const NOME_S = { financeiro: 'Financeiro', comercial: 'Comercial', compras: 'Compras', rh: 'RH' };
  const foraRecados = P0.grupo !== RECADOS ? P0.setores.filter(s => s !== 'n2') : [];
  const blocos = [];
  for (const s of ['n2', 'financeiro', 'comercial', 'compras', 'rh']) {
    if (!P0.setores.includes(s) || foraRecados.includes(s)) continue;
    let cs = ST.filter(c => c.setor === s);
    if (s === 'n2') cs = cs.slice().sort((a, b) => agora(b) - agora(a));
    const L = [TIT[s] || s];
    const obsSetor = s === 'comercial' && cs[0] && cs[0].obs ? cs[0].obs : null;
    if (obsSetor) L.push(obsSetor);
    for (const c of cs) {
      L.push(M('setor.contato', '👤 {nome} — {telefone}\n🕐 {horario} · {status}', { nome: c.nome, telefone: fmtFone(c.fone),
        horario: c.escala ? '12x36 ' + nomeEsc(c) + ' ' + hfmt((EB[c.escala] || {})[diaSem(hojeIso)] || '') : (sem(c) || 'sem horário'), status: status(c) }));
      if (c.obs && c.obs !== obsSetor && !/sem horário/i.test(c.obs)) L.push('_' + c.obs + '_');
    }
    if (!cs.length) L.push(M('setor.sem_contato', '_sem contato cadastrado_'));
    blocos.push((OFF_ ? L.filter(x => String(x).trim()) : L).join('\n'));
  }
  if (foraRecados.length) {
    const lista = foraRecados.map(s => NOME_S[s]);
    const txt = lista.length > 1 ? lista.slice(0, -1).join(', ') + ' e ' + lista[lista.length - 1] : lista[0];
    blocos.push(M('setor.ir_recados', '📌 Para falar com *{setores}*, pergunte no grupo *Resolutto - Recados*: é lá que estão todos os setores (Financeiro, Comercial, Compras e RH).', { setores: txt }));
  }
  const corpoSet_ = (OFF_ ? blocos.filter(b => b.trim()) : blocos).join('\n\n');
  if (OFF_ && !corpoSet_.trim()) return [];  // 0.5.0: tudo desativado (so sobraria o cabecalho): nao responde
  let resp = CAB_(M('escala.cabecalho', '🤖 *Resposta automática do bot de escalas*')) + corpoSet_;
  if (OFF_) resp = resp.replace(/\n{3,}/g, '\n\n').trim();
  const menc = [];
  resp = resp.replace(/()\((\d{2})\)\s*(\d{4,5})-(\d{4})/g, (x, pre, dd, p1, p2) => { const num = '55' + dd + p1 + p2; if (!menc.includes(num)) menc.push(num); return pre + '@' + num; });
  return [{ json: { grupo: P0.grupo, resposta: resp, mentioned: menc, quoted: { key: { id: P0.id, remoteJid: P0.grupo, fromMe: P0.fromMe, participant: P0.participant }, message: { conversation: P0.texto } } } }];
}
let t = ' ' + norm(P0.texto).replace(/[^a-z0-9 ]/g, ' ') + ' ';
const achados = [];
const todos = [];
for (const [k, al] of Object.entries(ALIAS)) for (const a of al) todos.push([a, k]);
todos.sort((a, b) => (GENERICOS.includes(a[0]) - GENERICOS.includes(b[0])) || b[0].length - a[0].length);
for (const [a, k] of todos) {
  if (GENERICOS.includes(a) && achados.some(k => k !== 'PELOTAS')) continue;  // Pelotas nao e shopping cadastrado, nao conta
  const re = new RegExp(' ' + a + ' ');
  if (re.test(t)) { t = t.replace(re, ' # '); for (const kk of k.split('|')) if (!achados.includes(kk)) achados.push(kk); }
}
const locs = achados.map(k => LOC.find(l => l.empresa + ':' + l.id_condominio === k)).filter(Boolean);
const extras = achados.includes('PELOTAS') ? [M('escala.pelotas', '🏬 *Shopping Pelotas*\nSem técnico no momento (em fase de entrega de contrato).')] : [];
function compacto(l) {  // varios shoppings de uma vez (ex.: "quem esta em curitiba")
  const b = EB[l.empresa + ':' + l.id_condominio] || {}, h = b[diaSem(hojeIso)];
  if (!h) { const px = proximoDia(l, 1); return '🏬 *' + l.nome + '* — não atende hoje' + (px ? ' (volta ' + DIAS_TXT[diaSem(px)] + ' ' + (b[diaSem(px)] || '').split('-')[0] + ')\n' + pessoasDe(l, px) : ''); }
  return '🏬 *' + l.nome + '* — hoje ' + hfmt(h) + statusAgora(h).replace(/^ · /, ' ') + '\n' +
    quemNoDia(l, hojeIso).split(' / ').map(x => pessoaTxt(x)).join('\n');
}
let resposta;
if (!locs.length && extras.length) resposta = extras.join('\n\n');
else if (!locs.length) {
  if (!/\bhoje\b|\bagora\b/.test(t) || !/\bquem\b/.test(t)) return [];   // "quem ta hoje?" sem shopping -> lista geral
  resposta = quem('hoje');
} else resposta = (locs.length > 2 ? locs.map(compacto) : locs.map(detalheLocal)).concat(extras).join('\n\n');
if (OFF_ && !String(resposta || '').trim()) return [];  // 0.5.0: tudo desativado (so sobraria o cabecalho): nao responde
resposta = CAB_(M('escala.cabecalho', '🤖 *Resposta automática do bot de escalas*')) + resposta;  // legenda do bot (regra de 04/10)
if (OFF_) resposta = resposta.replace(/\n{3,}/g, '\n\n').trim();  // 0.5.0: trechos desativados
// Marca os tecnicos (regra de 02/10/2026): telefone da linha 👤 vira mencao de verdade (@55...). Lista geral "quem atende hoje" nao tem telefone -> nao marca ninguem.
const mencoes = [];
resposta = resposta.replace(/()\((\d{2})\)\s*(\d{4,5})-(\d{4})/g, (m, pre, dd, p1, p2) => {
  const num = '55' + dd + p1 + p2;
  if (!mencoes.includes(num)) mencoes.push(num);
  return pre + '@' + num;
});
return [{ json: { grupo: P0.grupo, resposta, mentioned: mencoes, quoted: { key: { id: P0.id, remoteJid: P0.grupo, fromMe: P0.fromMe, participant: P0.participant }, message: { conversation: P0.texto } } } }];

