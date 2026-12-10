// Workflow: WhatsApp - FAC (atendimento no particular)
// No: FAC: Decidir
// Sai um unico item com "rota": cmd (grava e responde) | texto (so responde) | arquivo (PDF + legenda) | registrar (so anota no log) ; sem rota = nao faz nada.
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
    return resp('Modo ' + modo + ' (' + DESC[modo] + '). Itens ativos: ' + n + '. Numeros liberados: ' + (C.n_liberados || 0) + '.');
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
        sql: "INSERT INTO ixc.fac_liberados (fone, nome, criado_por) VALUES ($1, $2, 'celular') ON CONFLICT (fone) DO UPDATE SET nome = coalesce(nullif(EXCLUDED.nome, ''), ixc.fac_liberados.nome)",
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

// --- Casamento com os itens ---
let artigos = [];
try { artigos = JSON.parse(String(C.artigos || '[]')); } catch (e) { artigos = []; }
const nn = ' ' + n.replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim() + ' ';
const nh = ' ' + n.replace(/-/g, '').replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim() + ' ';   // "wi-fi" vale para "wifi"
const achados = artigos.filter(a => (a.palavras || []).some(f => f && (nn.includes(' ' + f + ' ') || nh.includes(' ' + f + ' '))));
const menu = (lista, cab) => PREFIXO + cab + '\n' + lista.map(a => '• ' + a.titulo + ' → ' + ((a.palavras || [])[0] || a.titulo)).join('\n');
if (achados.length === 1) {
  const a = achados[0];
  const t = /^🤖/u.test(a.texto) ? a.texto : PREFIXO + a.texto;
  return [{ json: Object.assign({}, base, { rota: a.tem_arquivo ? 'arquivo' : 'texto', texto: t, artigo_id: a.id }) }];
}
if (achados.length > 1) return [{ json: Object.assign({}, base, { rota: 'texto', texto: menu(achados, 'Qual destes? Responda com o nome:') }) }];
// nada casou: so responde com o menu se a mensagem parece pedido de manual/ajuda (senao, conversa normal: silencio)
if (/\b(fac|ajuda|menu|manual|manuais|passo a passo|como\s+(fa[cz]o|faz|configur\w*|ativ\w*)|configurar|configuracao|ativacao|ativar)\b/.test(n)) {
  if (!artigos.length) return resp('Ainda nao ha manuais cadastrados.');
  return [{ json: Object.assign({}, base, { rota: 'texto', texto: menu(artigos, 'Qual equipamento? Digite o nome:') }) }];
}
return nada();
