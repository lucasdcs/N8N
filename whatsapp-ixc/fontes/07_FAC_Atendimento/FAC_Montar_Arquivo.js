// Workflow: WhatsApp - FAC (atendimento no particular)
// No: FAC: Montar Arquivo   (entra a linha de "FAC: Buscar PDF": b64, nome, tipo)
const D = $('FAC: Decidir').first().json;
const r = $json || {};
if (!r.b64) {   // item sem PDF no banco (apagado entre a consulta e o envio): segue so com o texto
  return [{ json: { semArquivo: true, corpo: JSON.stringify({ session: D.waha_session, chatId: D.chatId, text: D.texto, linkPreview: false }), endpoint: '/api/sendText' } }];
}
const nome = String(r.nome || 'manual.pdf').replace(/[^\w .\-]/gu, '').trim() || 'manual.pdf';
return [{ json: { semArquivo: false, endpoint: '/api/sendFile', corpo: JSON.stringify({
  session: D.waha_session, chatId: D.chatId,
  file: { mimetype: r.tipo || 'application/pdf', filename: nome, data: r.b64 },
  caption: D.texto,
}) } }];
