// Workflow: WhatsApp - FAC (atendimento no particular)
// No: FAC: Decidir
// Sai um unico item com "rota": cmd (grava e responde: comandos e menus numerados) | texto (so responde) | arquivo (PDF + legenda) | registrar (so anota no log) ; sem rota = nao faz nada.
const N = $('FAC: Normalizar').first().json;
const C = $json || {};
const PREFIXO = '🤖 FAC: ';
const modo = String(C.modo || 'NENHUM').toUpperCase();
const maxHora = parseInt(C.max_hora, 10);
const base = { chatId: N.chatId, fone: N.fone, waha_url: C.waha_url, waha_session: C.waha_session, pergunta: N.texto.slice(0, 200) };
// 0.6.10: dono = conversa do bot com ele mesmo OU o numero do parametro bot_dono_fone falando no particular com o bot
const dono = N.self || C.eh_dono === true;
const nada = () => [];
const resp = (t, extra) => [{ json: Object.assign({}, base, { rota: 'texto', texto: PREFIXO + t }, extra || {}) }];
const norm = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');

// Resposta do proprio bot ou emoji/simbolo no comeco: ignora (evita laco na conversa com voce mesmo)
if (/^[^\p{L}\p{N}]/u.test(N.texto)) return nada();
// 0.6.12: cartao de contato (enviado pelo bot ou por alguem) nao e pergunta; sem isto o cartao poderia acionar o proprio item
if (/^BEGIN:VCARD/i.test(N.texto)) return nada();

// --- Confirmacao de ativacao de contrato: "sim 1234" / "nao 1234", so do dono do bot.
// Protecao: so vale com o codigo aleatorio da pergunta, e a resposta vai SEMPRE para o numero gravado no banco.
const ma = dono ? N.texto.trim().match(/^(sim|s|n[aã]o|n)(?:\s+(\d{1,8}))?\s*[.!]?$/i) : null;
if (ma && C.confirm_fone) {
  let ativ = []; try { ativ = JSON.parse(String(C.ativ || '[]')); } catch (e) { ativ = []; }
  const pend = ativ.filter(x => x.status === 'pendente');
  const fixo = { chatId: C.confirm_fone + '@c.us', fone: C.confirm_fone, pergunta: '' };
  const diz = (t, extra) => [{ json: Object.assign({}, base, fixo, { rota: 'texto', texto: '🤖 Ativação: ' + t }, extra || {}) }];
  const grava = (t, sql, params) => diz(t, { rota: 'cmd', sql, params });
  const lista = () => pend.map(x => '• contrato ' + x.contrato + ' (' + x.cliente + '): sim ' + x.codigo + ' ou não ' + x.codigo).join('\n');
  const cod = ma[2] || '';
  if (!cod) { if (pend.length) return diz('responda com o código.\n' + lista()); }
  else if (ativ.length) {
    if (Number(C.ativ_erros) >= 5) return diz('5 códigos errados em 24 h. Confirmações travadas até esse prazo passar.');
    const alvo = ativ.find(x => x.codigo === cod);
    if (!alvo) {
      if (pend.some(x => x.contrato === cod)) return diz('use o código, não o número do contrato.\n' + lista());
      return grava('código ' + cod + ' não encontrado.', 'INSERT INTO ixc.ativ_tentativas (codigo) VALUES ($1)', [cod]);
    }
    if (alvo.status !== 'pendente') return diz('o contrato ' + alvo.contrato + ' já está sendo ativado.');
    const sim = /^s/i.test(ma[1]);
    return grava(sim ? 'ok, vou ativar o contrato ' + alvo.contrato + ' (' + alvo.cliente + '). Aviso quando terminar.'
                     : 'certo, não vou ativar o contrato ' + alvo.contrato + ' (' + alvo.cliente + ') e não pergunto de novo.',
      "UPDATE ixc.ativ_pendentes SET status = $2, decidido_em = now(), mexido = now() WHERE codigo = $1 AND status = 'pendente'",
      [cod, sim ? 'aprovado' : 'recusado']);
  }
}

// --- Comandos: so do dono do bot ---
const mc = dono ? N.texto.match(/^fac\b[:,]?\s*([\s\S]*)$/i) : null;
if (mc) {
  const arg = norm(mc[1]).trim();
  const MODOS = { off: 'NENHUM', desligar: 'NENHUM', nenhum: 'NENHUM', eu: 'EU', on: 'LISTA', ligar: 'LISTA', lista: 'LISTA', todos: 'TODOS' };
  const DESC = { NENHUM: 'desligado: ninguem recebe resposta', EU: 'so o dono do bot', LISTA: 'tecnicos cadastrados e numeros liberados', TODOS: 'qualquer numero' };
  const AJUDA = 'Comandos (so o dono do bot):\n' +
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
const permitido = modo === 'TODOS' || dono || (modo === 'LISTA' && (C.eh_cadastrado === true || C.eh_liberado === true));
if (!dono && !N.fone) {
  // chat @lid sem telefone alternativo: so da para liberar quando o WAHA informar o numero; deixa rastro para diagnostico
  return modo === 'TODOS' ? nada() : [{ json: Object.assign({}, base, { rota: 'registrar', status: 'sem telefone', motivo: 'chat sem telefone identificavel (lid)', pergunta: '' }) }];
}
if (!permitido) return nada();                                      // fora da lista: silencio, nada gravado
if (!dono && maxHora > 0 && Number(C.respostas_hora) >= maxHora) {
  return [{ json: Object.assign({}, base, { rota: 'registrar', status: 'limite', motivo: 'limite de ' + maxHora + ' respostas/hora' }) }];
}
const n = norm(N.texto);
if (n.length > 200) return nada();

// --- Itens, menus e numero respondido ---
const lista = (v) => { try { const x = JSON.parse(String(v || '[]')); return Array.isArray(x) ? x : []; } catch (e) { return []; } };
const artigos = lista(C.artigos);
const menus = lista(C.menus);
const comPrefixo = (t) => (/^🤖/u.test(t) ? t : PREFIXO + t);

const entregar = (a) => [{ json: Object.assign({}, base, { rota: a.tem_arquivo ? 'arquivo' : 'texto', texto: comPrefixo(a.texto), artigo_id: a.id,
  contatos: Array.isArray(a.contatos) ? a.contatos : [], formato: a.formato === 'texto' ? 'texto' : 'cartao' }) }];

// Opcoes validas de um menu (item ou submenu desativado/apagado nao aparece)
const opcoesDe = (m) => (m.opcoes || []).map(o => {
  const alvo = o.a ? artigos.find(x => x.id === o.a) : menus.find(x => x.id === o.m);
  return alvo ? { rotulo: String(o.rotulo || '').trim() || alvo.titulo || alvo.nome, d: o.a ? { a: o.a } : { m: o.m } } : null;
}).filter(Boolean);

// Envia uma lista numerada e guarda a numeracao enviada (o numero so vale por fac_menu_min minutos)
const numerado = (abertura, ops) => {
  if (!ops.length) return nada();
  // trava contra laco com respondedor automatico: menus nao contam no limite de entregas, mas tem teto proprio
  if (!dono && maxHora > 0 && Number(C.menus_hora) >= maxHora * 3) {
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
