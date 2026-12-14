// Workflow: WhatsApp - FAC (atendimento no particular)
// No: FAC: Decidir
// Sai um unico item com "rota": cmd (grava e responde: comandos e menus numerados) | texto (so responde) | arquivo (PDF + legenda) | registrar (so anota no log) ; sem rota = nao faz nada.
const N = $('FAC: Normalizar').first().json;
const C = $json || {};
const PREFIXO = '🤖 FAC: ';
const modo = String(C.modo || 'NENHUM').toUpperCase();
const maxHora = parseInt(C.max_hora, 10);
const base = { chatId: N.chatId, fone: N.fone, waha_url: C.waha_url, waha_session: C.waha_session, pergunta: N.texto.slice(0, 200) };
const nada = () => [];
const resp = (t, extra) => [{ json: Object.assign({}, base, { rota: 'texto', texto: PREFIXO + t }, extra || {}) }];
const norm = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');

// Resposta do proprio bot ou emoji/simbolo no comeco: ignora (evita laco na conversa com voce mesmo)
if (/^[^\p{L}\p{N}]/u.test(N.texto)) return nada();

// --- Comandos: so na conversa com voce mesmo (fromMe) ---
const mc = N.self ? N.texto.match(/^fac\b[:,]?\s*([\s\S]*)$/i) : null;
if (mc) {
  const arg = norm(mc[1]).trim();
  const MODOS = { off: 'NENHUM', desligar: 'NENHUM', nenhum: 'NENHUM', eu: 'EU', on: 'LISTA', ligar: 'LISTA', lista: 'LISTA', todos: 'TODOS' };
  const DESC = { NENHUM: 'desligado: ninguem recebe resposta', EU: 'so a conversa com voce mesmo', LISTA: 'tecnicos cadastrados e numeros liberados', TODOS: 'qualquer numero' };
  const AJUDA = 'Comandos (so aqui, na conversa com voce mesmo):\n' +
    '• fac status\n• fac off | fac eu | fac lista | fac todos (fac on = lista)\n• fac liberar 41999990000 Nome\n• fac remover 41999990000\n• fac liberados';
  if (arg === '' || arg === 'ajuda') return resp(AJUDA);
  if (arg === 'status') {
    let n = 0; try { n = JSON.parse(String(C.artigos || '[]')).length; } catch (e) { n = 0; }
    let nm = 0; try { nm = JSON.parse(String(C.menus || '[]')).length; } catch (e) { nm = 0; }
    return resp('Modo ' + modo + ' (' + DESC[modo] + '). Itens ativos: ' + n + '. Menus ativos: ' + nm + '. Numeros liberados: ' + (C.n_liberados || 0) + '.');
  }
  if (arg === 'liberados') return resp(C.liberados ? 'Numeros liberados:\n' + C.liberados : 'Nenhum numero liberado alem dos tecnicos cadastrados.');
  if (MODOS[arg]) {
    const v = MODOS[arg];
    return [{ json: Object.assign({}, base, { rota: 'cmd', texto: PREFIXO + 'Modo ' + v + ' (' + DESC[v] + ').',
      sql: "INSERT INTO ixc.parametros (chave, valor, descricao) VALUES ('fac_modo', $1, 'FAC no WhatsApp') ON CONFLICT (chave) DO UPDATE SET valor = EXCLUDED.valor",
      params: [v] }) }];
  }
  const ml = mc[1].trim().match(/^(liberar|remover)\s+([+(\d][\d\s().+-]{7,})\s*(.*)$/i);
  if (ml) {
    let f = ml[2].replace(/\D/g, '');
    if (f.length === 10 || f.length === 11) f = '55' + f;
    if (!/^55\d{10,11}$/.test(f)) return resp('Numero invalido: ' + ml[2].trim() + '. Use DDD + numero, ex.: fac ' + ml[1].toLowerCase() + ' 41999990000');
    if (ml[1].toLowerCase() === 'liberar') {
      const nome = ml[3].trim().slice(0, 60);
      return [{ json: Object.assign({}, base, { rota: 'cmd', texto: PREFIXO + 'Liberado: ' + f + (nome ? ' (' + nome + ')' : '') + '. Vale no modo LISTA.',
        sql: "WITH antigo AS (DELETE FROM ixc.fac_liberados WHERE ixc.fac_chave(fone) = ixc.fac_chave($1) AND fone <> $1 RETURNING nome) INSERT INTO ixc.fac_liberados (fone, nome, criado_por) VALUES ($1, coalesce(nullif($2, ''), (SELECT max(nome) FROM antigo)), 'celular') ON CONFLICT (fone) DO UPDATE SET nome = coalesce(nullif(EXCLUDED.nome, ''), ixc.fac_liberados.nome)",
        params: [f, nome] }) }];
    }
    return [{ json: Object.assign({}, base, { rota: 'cmd', texto: PREFIXO + 'Removido: ' + f + '.',
      sql: 'DELETE FROM ixc.fac_liberados WHERE ixc.fac_chave(fone) = ixc.fac_chave($1)', params: [f] }) }];
  }
  return resp('Nao entendi. ' + AJUDA);
}

// --- Pergunta: quem pode ---
if (modo === 'NENHUM') return nada();
const permitido = modo === 'TODOS' || N.self || (modo === 'LISTA' && (C.eh_cadastrado === true || C.eh_liberado === true));
if (!N.self && !N.fone) {
  // chat @lid sem telefone alternativo: so da para liberar quando o WAHA informar o numero; deixa rastro para diagnostico
  return modo === 'TODOS' ? nada() : [{ json: Object.assign({}, base, { rota: 'registrar', status: 'sem telefone', motivo: 'chat sem telefone identificavel (lid)', pergunta: '' }) }];
}
if (!permitido) return nada();                                      // fora da lista: silencio, nada gravado
if (!N.self && maxHora > 0 && Number(C.respostas_hora) >= maxHora) {
  return [{ json: Object.assign({}, base, { rota: 'registrar', status: 'limite', motivo: 'limite de ' + maxHora + ' respostas/hora' }) }];
}
const n = norm(N.texto);
if (n.length > 200) return nada();

// --- Itens, menus e numero respondido ---
const lista = (v) => { try { const x = JSON.parse(String(v || '[]')); return Array.isArray(x) ? x : []; } catch (e) { return []; } };
const artigos = lista(C.artigos);
const menus = lista(C.menus);
const comPrefixo = (t) => (/^🤖/u.test(t) ? t : PREFIXO + t);

const entregar = (a) => [{ json: Object.assign({}, base, { rota: a.tem_arquivo ? 'arquivo' : 'texto', texto: comPrefixo(a.texto), artigo_id: a.id }) }];

// Opcoes validas de um menu (item ou submenu desativado/apagado nao aparece)
const opcoesDe = (m) => (m.opcoes || []).map(o => {
  const alvo = o.a ? artigos.find(x => x.id === o.a) : menus.find(x => x.id === o.m);
  return alvo ? { rotulo: String(o.rotulo || '').trim() || alvo.titulo || alvo.nome, d: o.a ? { a: o.a } : { m: o.m } } : null;
}).filter(Boolean);

// Envia uma lista numerada e guarda a numeracao enviada (o numero so vale por fac_menu_min minutos)
const numerado = (abertura, ops) => {
  if (!ops.length) return nada();
  // trava contra laco com respondedor automatico: menus nao contam no limite de entregas, mas tem teto proprio
  if (!N.self && maxHora > 0 && Number(C.menus_hora) >= maxHora * 3) {
    return [{ json: Object.assign({}, base, { rota: 'registrar', status: 'limite', motivo: 'limite de ' + (maxHora * 3) + ' menus/hora' }) }];
  }
  const texto = comPrefixo(abertura) + '\n' + ops.map((o, i) => (i + 1) + ' - ' + o.rotulo).join('\n') + '\nResponda com o número.';
  const guardar = JSON.stringify(ops.map(o => o.d));
  if (!N.fone) return [{ json: Object.assign({}, base, { rota: 'texto', texto, status: 'menu' }) }];
  return [{ json: Object.assign({}, base, { rota: 'cmd', status: 'menu', texto,
    sql: 'INSERT INTO ixc.fac_sessao (fone, opcoes) VALUES ($1, $2::jsonb) ON CONFLICT (fone) DO UPDATE SET opcoes = EXCLUDED.opcoes, criado = now()',
    params: [N.fone, guardar] }) }];
};

// 1) numero respondido a um menu que ainda esta valendo
const num = n.trim().match(/^(\d{1,2})\s*[.)]?$/);
if (num) {
  const dest = lista(C.sessao)[Number(num[1]) - 1];
  if (!dest) return nada();                                        // sem menu aberto ou numero fora da lista: conversa normal
  if (dest.a) { const a = artigos.find(x => x.id === dest.a); return a ? entregar(a) : nada(); }
  const m = menus.find(x => x.id === dest.m);
  return m ? numerado(m.texto, opcoesDe(m)) : nada();
}

// 2) a mensagem cita um item: entrega direto
const nn = ' ' + n.replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim() + ' ';
const nh = ' ' + n.replace(/-/g, '').replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim() + ' ';   // "wi-fi" vale para "wifi"
const cita = (f) => !!f && (nn.includes(' ' + f + ' ') || nh.includes(' ' + f + ' '));
const achados = artigos.filter(a => (a.palavras || []).some(cita));
if (achados.length === 1) return entregar(achados[0]);
if (achados.length > 1) return numerado('Qual destes?', achados.map(a => ({ rotulo: a.titulo, d: { a: a.id } })));

// 3) gatilho de menu: vence o gatilho mais longo (mais especifico); empate, a ordem do menu
let escolhido = null, tam = 0;
for (const m of menus) for (const g of (m.gatilhos || [])) if (cita(g) && g.length > tam) { escolhido = m; tam = g.length; }
if (escolhido) return numerado(escolhido.texto, opcoesDe(escolhido));
return nada();                                                      // conversa normal: silencio
