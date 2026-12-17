// Workflow: WhatsApp - FAC (atendimento no particular)
// No: FAC: Normalizar
// WAHA (message.any) -> item interno. So conversa PRIVADA segue; grupos, status, canais e transmissoes ficam de fora (o WF 03 cuida dos grupos).
// Mensagem enviada por voce (fromMe) so segue se for na conversa com voce mesmo; fromMe em conversa com terceiros nunca aciona o FAC.
const b = $json.body || $json;
const ev = String(b.event || '');
if (!/^message(\.any)?$/.test(ev)) return [];
const p = b.payload || {};
const d = p._data || {};
const info = d.Info || {};
const me = b.me || {};
const fromMe = !!p.fromMe;
const jidFrom = String(p.from || '');
const jidTo = String(p.to || '');
const jid = fromMe ? (jidTo || jidFrom) : jidFrom;               // a conversa: o outro lado (ou voce mesmo)
if (!jid || /@(g\.us|broadcast|newsletter)$/.test(jid) || jid === 'status@broadcast') return [];
// 0.6.11 (SCDell): aparelho conectado chega como <fone>:18@s.whatsapp.net; o sufixo ":18" nao faz parte do numero
const digitos = (s) => String(s || '').replace(/[:@].*$/, '').replace(/\D/g, '');
const ehFone = (s) => /@(c\.us|s\.whatsapp\.net)$/.test(String(s || ''));
// telefone do outro lado: o proprio jid (@c.us) ou o alternativo que o WAHA/GOWS informa quando o chat vem como @lid
const candidatos = fromMe ? [jidTo, jidFrom, info.RecipientAlt, info.ChatAlt] : [jidFrom, info.SenderAlt, info.ChatAlt, p.participant];
const achado = candidatos.find(ehFone) || '';
const fone = digitos(achado);
const meus = [digitos(me.id), digitos(me.lid)].filter(Boolean);
const self = fromMe && meus.length > 0 && (meus.includes(digitos(jidTo)) || (fone && meus.includes(fone)));
if (fromMe && !self) return [];                                    // voce falando com outra pessoa: nunca
const texto = typeof p.body === 'string' ? p.body.trim() : '';
if (!texto) return [];                                             // so midia / reacao / vazio
const pushName = info.PushName || d.notifyName || d.pushName || d.PushName || '';
return [{ json: {
  chatId: jid,                                                     // para onde responder (igual ao que o WAHA entregou)
  fone: self ? (meus.find(x => /^\d{10,}$/.test(x)) || fone) : fone,   // so digitos; vazio = telefone nao identificado (chat @lid sem alternativo)
  lid: !fone && /@lid$/.test(jid),
  fromMe, self, texto, nome: String(pushName || ''), msgId: String(p.id || ''), sessao: b.session || null,
} }];
