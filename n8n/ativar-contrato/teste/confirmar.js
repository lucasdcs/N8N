// Ponta a ponta do modo CONFIRMAR: os dois workflows (ativar-contrato e WF 07) com PostgreSQL REAL e IXC/WAHA falsos.
// Precisa do pacote "pg" e de um banco DESCARTAVEL com o schema ixc (01_estrutura, 03_fac, 04_fac_menus, 05_ativ_confirmacao).
// Uso: PGHOST=... PGDATABASE=ixc_t node confirmar.js <ativar.json> <wf07.json>
const fs = require('fs');
const { Client } = require('pg');
const AT = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
const FAC = JSON.parse(fs.readFileSync(process.argv[3], 'utf8'));
const FONE = '5541900000001', CHAT = FONE + '@c.us';
const loc = (d) => d.toLocaleString('sv-SE', { timeZone: 'America/Sao_Paulo' }).replace('T', ' ');
const AF = Object.getPrototypeOf(async () => {}).constructor;
let db, IXC, enviados, ativacoes, wahaFora = false, ixcFora = false, ativaFalha = false;

function ixcFake(url, c) {
  const [, host, tab] = url.match(/^https:\/\/([^/]+)\/webservice\/v1\/(\w+)$/);
  const base = { 'ixc.resolutto.com.br': 'R', 'ixc.pontotelecom.com': 'PONTO' }[host] || 'vazio';
  if (ixcFora && base === 'R') return { type: 'error', message: 'indisponivel' };
  if (tab === 'cliente_contrato_ativar_cliente') {
    ativacoes.push(c.id_contrato);
    if (ativaFalha) return { type: 'error', message: 'Contrato sem login vinculado' };
    IXC.R.cliente_contrato.find(x => x.id === c.id_contrato).status = 'A';
    return { type: 'success', message: 'ok' };
  }
  const testa = (r, tb, op, p) => { const v = String(r[tb.split('.')[1]] ?? '');
    return op === '=' ? v === String(p) : op === 'IN' ? String(p).split(',').includes(v) : op === '>=' ? v >= p : op === '>' ? +v > +p : true; };
  let rs = ((IXC[base] || {})[tab] || []).filter(r => testa(r, c.qtype, c.oper, c.query));
  for (const g of JSON.parse(c.grid_param || '[]')) rs = rs.filter(r => testa(r, g.TB, g.OP, g.P));
  return { total: String(rs.length), registros: rs.map(r => ({ ...r })) };
}

async function fluxo(wf, gatilho, itens, modo, staticData) {
  const N = Object.fromEntries(wf.nodes.map(n => [n.name, n]));
  const saidas = {};
  const ref = (cur) => (nome) => ({
    isExecuted: !!saidas[nome],
    all: (b = 0) => saidas[nome][b] || [], first: () => saidas[nome][0][0],
    get item() { return saidas[nome][0][cur.i]; },
  });
  const contexto = (entrada, i) => { const cur = { i }; return {
    $: ref(cur), $input: { all: () => entrada, first: () => entrada[0], item: entrada[i] }, $json: entrada[i] && entrada[i].json,
    $itemIndex: i, $getWorkflowStaticData: () => staticData }; };
  const expr = (s, c) => new Function(...Object.keys(c), 'return (' + s.replace(/^=\{\{/, '').replace(/\}\}$/, '') + ')')(...Object.values(c));
  const texto = (s, c) => !String(s).startsWith('=') ? s : s.startsWith('={{') && s.endsWith('}}') && s.indexOf('{{', 3) < 0 ? expr(s, c)
    : s.slice(1).replace(/\{\{([\s\S]*?)\}\}/g, (_, e) => expr('={{' + e + '}}', c));
  const fila = [[gatilho, itens]];
  while (fila.length) {
    const [nome, entrada] = fila.shift();
    const n = N[nome]; const tipo = n.type.split('.').pop(); let out = [[]];
    if (/Trigger|webhook/i.test(tipo)) out = [entrada];
    else if (tipo === 'code') {
      let js = n.parameters.jsCode;
      if (nome === 'Config') js = js.replace("MODO: 'SIMULAR'", `MODO: '${modo}'`);
      if (n.parameters.mode === 'runOnceForEachItem') {
        for (let i = 0; i < entrada.length; i++) { const c = contexto(entrada, i); const r = await new AF(...Object.keys(c), js)(...Object.values(c)); out[0].push(r); }
      } else { const c = contexto(entrada, 0); out = [await new AF(...Object.keys(c), js)(...Object.values(c))]; }
    } else if (tipo === 'if') {
      out = [[], []];
      const cd = n.parameters.conditions.conditions[0];
      entrada.forEach((it, i) => { const c = contexto(entrada, i); const v = texto(cd.leftValue, c);
        out[(cd.operator.operation === 'true' ? v === true : v === cd.rightValue) ? 0 : 1].push(it); });
    } else if (tipo === 'switch') {
      const regras = n.parameters.rules.values; out = regras.map(() => []);
      entrada.forEach((it, i) => { const c = contexto(entrada, i); const k = regras.findIndex(r => texto(r.conditions.conditions[0].leftValue, c) === r.conditions.conditions[0].rightValue);
        if (k >= 0) out[k].push(it); });
    } else if (tipo === 'postgres') {
      for (let i = 0; i < entrada.length; i++) {
        const c = contexto(entrada, i);
        const sql = texto(n.parameters.query, c);
        const rep = n.parameters.options.queryReplacement;
        const v = rep ? expr(rep, c) : []; const params = Array.isArray(v) ? v : [v];
        const r = await db.query(sql, params.length ? params : undefined);
        out[0].push(...(r.rows.length ? r.rows.map(row => ({ json: row })) : [{ json: { success: true } }]));
      }
    } else if (tipo === 'httpRequest') {
      for (let i = 0; i < entrada.length; i++) {
        const c = contexto(entrada, i);
        const url = texto(n.parameters.url, c), corpo = JSON.parse(texto(n.parameters.jsonBody, c));
        if (url.includes('/api/send')) {
          if (wahaFora) out[0].push({ json: { error: { message: 'ECONNREFUSED' } } });
          else { enviados.push(corpo); out[0].push({ json: { id: 'm' + enviados.length } }); }
        } else out[0].push({ json: { data: JSON.stringify(ixcFake(url, corpo)) } });
      }
    } else throw new Error('tipo ' + tipo);
    saidas[nome] = out;
    const lig = (wf.connections[nome] || {}).main || [];
    lig.forEach((destinos, b) => { if ((out[b] || []).length) for (const d of destinos) fila.push([d.node, out[b]]); });
  }
  return saidas;
}

const st = {};
const rodada = (modo = 'CONFIRMAR') => fluxo(AT, 'Executar manualmente', [{ json: {} }], modo, st);
const minuto = (modo = 'CONFIRMAR') => fluxo(AT, 'A cada 1 min', [{ json: {} }], modo, st);
const digito = async (body, extra = {}) => {
  const me = extra.me || { id: CHAT };
  const payload = { id: 'x', from: CHAT, to: CHAT, fromMe: true, body, ...(extra.payload || {}) };
  const antes = enviados.length;
  await fluxo(FAC, 'Webhook FAC (conversas privadas)', [{ json: { body: { event: 'message.any', session: 's1', me, payload } } }], '', {});
  return enviados.slice(antes);
};
const um = async (sql, p) => (await db.query(sql, p)).rows[0];
const linha = () => um('SELECT * FROM ixc.ativ_pendentes ORDER BY id LIMIT 1');
let falhas = 0, total = 0;
const ok = (cond, msg) => { total++; if (!cond) falhas++; console.log((cond ? '  ok   ' : '  FALHA ') + msg); };

async function zera(status = 'P') {
  IXC = { PONTO: { su_oss_chamado: [{ id: '2354', id_assunto: '4', status: 'F', data_fechamento: loc(new Date(Date.now() - 3600000)), id_cliente: '20', id_contrato_kit: '12132' }],
      cliente_contrato: [{ id: '12132', id_cliente: '20', status: 'A' }], cliente: [{ id: '20', razao: 'ADORATTO', cnpj_cpf: '22.222.222/0001-22' }] },
    R: { cliente: [{ id: '42315', cnpj_cpf: '22.222.222/0001-22' }], cliente_contrato: [{ id: '29773', id_cliente: '42315', status }] } };
  enviados = []; ativacoes = []; wahaFora = ixcFora = ativaFalha = false;
  delete st.feitos;
  await db.query('DELETE FROM ixc.ativ_pendentes; DELETE FROM ixc.ativ_tentativas; DELETE FROM ixc.fac_log;');
  await db.query("UPDATE ixc.parametros SET valor = $1 WHERE chave = 'ativ_confirm_fone'", [FONE]);
}

(async () => {
  db = new Client(); await db.connect();
  await db.query("UPDATE ixc.parametros SET valor = 'http://waha:3000' WHERE chave = 'waha_url'");
  await db.query("INSERT INTO ixc.parametros (chave, valor) VALUES ('waha_url','http://waha:3000'),('waha_session','s1') ON CONFLICT (chave) DO NOTHING");

  console.log('A) pergunta e SIM');
  await zera(); await rodada();
  let p = await linha();
  ok(p && p.status === 'pendente' && p.contrato_origem === '12132' && /^\d{4}$/.test(p.codigo), 'rodada grava a pendência com código de 4 dígitos');
  await rodada(); ok((await um('SELECT count(*)::int n FROM ixc.ativ_pendentes')).n === 1, 'rodada repetida não duplica');
  await minuto();
  ok(enviados.length === 1 && enviados[0].chatId === CHAT && /contrato 12132 \(ADORATTO\)/.test(enviados[0].text) && enviados[0].text.includes('29773') && enviados[0].text.includes('sim ' + p.codigo), 'pergunta vai para o número do banco, com contratos e código');
  await minuto(); ok(enviados.length === 1, 'não repete a pergunta no minuto seguinte');
  ok(ativacoes.length === 0, 'nada ativado sem resposta');
  let r = await digito(enviados[0].text); ok(r.length === 0 && (await linha()).status === 'pendente', 'a própria pergunta não é lida como resposta');
  r = await digito('Sim ' + p.codigo);
  ok(r.length === 1 && /vou ativar o contrato 29773/.test(r[0].text) && (await linha()).status === 'aprovado', '"Sim <código>" aprova e confirma o recebimento');
  await minuto();
  ok(ativacoes.join() === '29773' && (await linha()).status === 'ativado' && /✅/.test(enviados.at(-1).text), 'fila ativa, relê e avisa');
  await minuto(); await rodada(); await minuto(); ok(ativacoes.length === 1, 'não ativa duas vezes');

  console.log('B) NÃO');
  await zera(); await rodada(); await minuto(); p = await linha();
  await digito('nao ' + p.codigo); await minuto(); await rodada(); await minuto();
  ok((await linha()).status === 'recusado' && ativacoes.length === 0 && enviados.length === 2, 'recusa fica gravada: não ativa nem pergunta de novo');
  await zera(); await rodada(); await minuto(); p = await linha();
  await digito('Não ' + p.codigo); ok((await linha()).status === 'recusado', '"Não" com acento também vale');

  console.log('C) segurança');
  await zera(); await rodada(); await minuto(); p = await linha();
  const errado = p.codigo === '1111' ? '2222' : '1111';
  r = await digito('sim');
  ok((await linha()).status === 'pendente' && /responda com o código/.test(r[0].text), '"sim" sem código não ativa');
  r = await digito('sim 29773');
  ok((await linha()).status === 'pendente' && /não o número do contrato/.test(r[0].text), 'número do contrato não serve de código');
  r = await digito('sim ' + errado, { me: { id: '5541977776666@c.us' }, payload: { from: '5541977776666@c.us', to: '5541977776666@c.us' } });
  ok(r.every(m => m.chatId === CHAT), 'requisição forjada: resposta vai para o número do banco, não para quem forjou');
  r = await digito('sim ' + p.codigo, { payload: { fromMe: false, from: '5541977776666@c.us' } });
  ok((await linha()).status === 'pendente' && r.length === 0, 'mensagem de terceiro não aprova, mesmo com o código certo');
  for (let i = 0; i < 5; i++) await digito('sim ' + errado);
  r = await digito('sim ' + p.codigo);
  ok((await linha()).status === 'pendente' && /travadas/.test(r[0].text), '5 códigos errados travam as confirmações por 24 h');
  await db.query("UPDATE ixc.ativ_tentativas SET ts = now() - interval '25 hours'");
  await digito('sim ' + p.codigo); ok((await linha()).status === 'aprovado', 'trava expira em 24 h');

  console.log('D) lembrete e mudanças no IXC');
  await zera(); await rodada(); await minuto();
  await db.query("UPDATE ixc.ativ_pendentes SET avisado_em = now() - interval '25 hours'");
  await minuto(); ok(enviados.length === 2 && /Lembrete/.test(enviados[1].text), 'lembrete 1x por dia');
  IXC.PONTO.su_oss_chamado = [];
  await db.query("UPDATE ixc.ativ_pendentes SET avisado_em = now() - interval '25 hours'");
  await rodada(); await minuto(); ok(enviados.length === 3, 'continua pendente depois que a O.S. sai da janela');
  IXC.R.cliente_contrato[0].status = 'A';
  await db.query("UPDATE ixc.ativ_pendentes SET avisado_em = now() - interval '25 hours'");
  await minuto(); ok((await linha()).status === 'ativado' && /já está ativo/.test(enviados.at(-1).text), 'ativado à mão: encerra sozinho');
  await zera(); await rodada(); await minuto(); p = await linha(); await digito('sim ' + p.codigo);
  IXC.R.cliente_contrato[0].status = 'I';
  await minuto(); ok(ativacoes.length === 0 && (await linha()).status === 'cancelado', 'deixou de ser pré-contrato: não ativa');

  console.log('E) falhas');
  await zera(); wahaFora = true; await rodada(); await minuto();
  ok((await linha()).avisado_em === null, 'WhatsApp fora do ar: não marca como perguntado');
  wahaFora = false; await minuto(); ok(enviados.length === 1, 'pergunta sai quando o WhatsApp volta');
  p = await linha(); await digito('sim ' + p.codigo);
  ixcFora = true; await minuto(); ok(ativacoes.length === 0 && (await linha()).status === 'ativando', 'IXC fora do ar: não decide');
  ixcFora = false; await db.query("UPDATE ixc.ativ_pendentes SET mexido = now() - interval '11 minutes'");
  ativaFalha = true; await minuto();
  ok((await linha()).status === 'pendente' && /❌.*sem login/.test(enviados.at(-1).text), 'IXC recusa: avisa o motivo e segue pendente');
  ativaFalha = false; await digito('sim ' + p.codigo); await minuto(); ok((await linha()).status === 'ativado', 'novo "sim" tenta outra vez');

  ok(enviados.length > 3, 'há avisos para conferir');
  const textos = enviados.map(m => m.text);
  let eco = 0; for (const t of textos) eco += (await digito(t)).length;
  ok(eco === 0, 'nenhum aviso do próprio bot vira pergunta ou resposta');
  await zera(); await rodada(); await minuto(); p = await linha(); IXC.R.cliente_contrato[0].status = 'A';
  await db.query("UPDATE ixc.ativ_pendentes SET avisado_em = now() - interval '25 hours'"); await minuto();
  ok(/^🟢/u.test(enviados.at(-1).text) && (await digito(enviados.at(-1).text)).length === 0, 'aviso de "já ativo" também é ignorado');

  console.log('F) travas de modo');
  await zera(); await rodada(); await minuto(); p = await linha(); await digito('sim ' + p.codigo);
  for (const m of ['SIMULAR', 'NENHUM', 'REAL']) await minuto(m);
  ok(ativacoes.length === 0 && (await linha()).status === 'aprovado', 'fora do modo CONFIRMAR a fila não faz nada');
  await zera(); await db.query("UPDATE ixc.parametros SET valor = '' WHERE chave = 'ativ_confirm_fone'");
  await rodada(); await minuto(); ok(enviados.length === 0, 'sem número configurado não pergunta');
  await zera(); await rodada('SIMULAR'); ok(!(await linha()), 'SIMULAR não grava pendência');

  await db.end();
  console.log(`\nconfirmar: ${total - falhas} ok, ${falhas} falhas`);
  process.exit(falhas ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });
