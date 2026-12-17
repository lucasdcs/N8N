// Workflow: WhatsApp - Comandos ixc e consulta de escala (WAHA)
// No: Escala: Montar Envios

// Workflow: WhatsApp - Comandos ixc e consulta de escala (WAHA)
// No: Escala: Montar Envios

// 0.6.13 (Painel do Bot 0.6.4): FIGURINHA da mensagem nova (resp.N), antes ou depois do texto.
// Entra a linha de "Figurinha: Buscar" (ordem, b64): vazia quando a resposta nao tem figurinha, com "error" se o banco ainda
// nao tem a tabela (painelbot sql/01 da 0.6.4). Nos dois casos sai so o texto, como antes.
// Sai 1 item por mensagem, na ordem de envio; "Escala: Responder" manda um de cada vez (lotes de 1, com intervalo).
const R = $('Escala: Montar Resposta').first().json;
const P = $('Carregar Parametros').first().json;
const f = ($input.first() && $input.first().json) || {};
const texto = { tipo: 'texto', endpoint: '/api/sendText', corpo: JSON.stringify(Object.assign(
  { session: P.waha_session, chatId: R.grupo, text: R.resposta, linkPreview: false },
  (R.quoted && R.quoted.key && R.quoted.key.id) ? { reply_to: R.quoted.key.id } : {},
  (R.mentioned || []).length ? { mentions: R.mentioned.map(x => String(x).replace(/\D/g, '') + '@c.us') } : {})) };
const out = [texto];
const b64 = String(f.b64 || '').replace(/\s+/g, '');
if (R.resposta_chave && !f.error && b64) {
  // WAHA /api/sendSticker: so WebP (o painel ja converte para 512x512); figurinha nao tem legenda nem citacao
  const fig = { tipo: 'figurinha', endpoint: '/api/sendSticker', corpo: JSON.stringify({ session: P.waha_session, chatId: R.grupo, file: { mimetype: 'image/webp', data: b64 } }) };
  if (f.ordem === 'antes') out.unshift(fig); else out.push(fig);
}
return out.map(j => ({ json: j }));

