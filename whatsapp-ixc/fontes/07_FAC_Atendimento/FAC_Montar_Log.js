// Workflow: WhatsApp - FAC (atendimento no particular)
// No: FAC: Montar Log   (vem depois de qualquer resposta enviada, ou direto da rota "registrar")
const D = $('FAC: Decidir').first().json;
const r = $json || {};
let status = D.status || 'enviado';
let motivo = D.motivo || '';
if (D.rota !== 'registrar') {
  const falhou = !!r.error || Number(r.statusCode) >= 400;
  let pdf = null;
  try { pdf = $('FAC: Conferir Envio').first().json; } catch (e) { pdf = null; }   // so existe quando a rota foi "arquivo"
  if (falhou) { status = 'falha'; motivo = String((r.error && (r.error.message || r.error)) || r.message || ('statusCode ' + r.statusCode)).slice(0, 200); }
  else if (pdf && pdf.falhou) { motivo = 'PDF nao enviado (' + pdf.pdf_erro + '); foi so o texto'; }
  else if (D.rota === 'cmd' && D.status !== 'menu') { motivo = 'comando'; }
}
return [{ json: { fone: D.fone || '', artigo_id: D.artigo_id || null, status, motivo, pergunta: (D.rota === 'cmd' && D.status !== 'menu') ? '' : (D.pergunta || '') } }];
