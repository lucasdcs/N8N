// Workflow: WhatsApp - FAC (atendimento no particular)
// No: FAC: Montar Contatos   (roda depois do log da resposta; sem contato ou com a resposta falhada, para aqui)
const D = $('FAC: Decidir').first().json;
if ($('FAC: Montar Log').first().json.status !== 'enviado') return [];

const bonito = (f) => {
  const m = f.match(/^55(\d{2})(\d{4,5})(\d{4})$/);
  return m ? '(' + m[1] + ') ' + m[2] + '-' + m[3] : '+' + f;
};
const contatos = (Array.isArray(D.contatos) ? D.contatos : []).map(c => {
  let fone = String((c && c.fone) || '').replace(/\D/g, '');
  if (fone.length === 10 || fone.length === 11) fone = '55' + fone;
  const nome = String((c && c.nome) || '').replace(/[\r\n;]+/g, ' ').trim().slice(0, 60);
  return { nome: nome || bonito(fone), fone };
}).filter(c => c.fone.length >= 12 && c.fone.length <= 15);
if (!contatos.length) return [];

const base = { session: D.waha_session, chatId: D.chatId };
// O texto comeca com o robo para o proprio bot ignorar na conversa consigo mesmo
const texto = '🤖 FAC: Contatos\n' + contatos.map(c => '• ' + c.nome + ': ' + bonito(c.fone)).join('\n');
const reserva = JSON.stringify(Object.assign({}, base, { text: texto, linkPreview: false }));
const cartao = D.formato !== 'texto' && contatos.length === 1;
return [{ json: {
  cartao, reserva,
  endpoint: cartao ? '/api/sendContactVcard' : '/api/sendText',
  corpo: cartao ? JSON.stringify(Object.assign({}, base, { contacts: contatos.map(c => (
    { fullName: c.nome, organization: '', phoneNumber: '+' + c.fone, whatsappId: c.fone })) })) : reserva,
} }];
