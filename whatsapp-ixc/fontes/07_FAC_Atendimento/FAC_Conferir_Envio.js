// Workflow: WhatsApp - FAC (atendimento no particular)
// No: FAC: Conferir Envio   (resposta do sendFile; o no HTTP continua mesmo com erro)
const r = $json || {};
const falhou = !!r.error || (Number(r.statusCode) >= 400) || (r.id === undefined && r.key === undefined && !r._data && !r.timestamp);
const msg = falhou ? String((r.error && (r.error.message || r.error)) || r.message || ('statusCode ' + r.statusCode) || 'sem id na resposta').slice(0, 200) : '';
return [{ json: { falhou, pdf_erro: msg } }];
