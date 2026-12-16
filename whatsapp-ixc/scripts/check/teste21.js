// whatsapp-ixc 0.6.11 (SCDell): o FAC: Normalizar ignora o sufixo de aparelho (":18") no telefone.
// Numeros ficticios. Uso: node whatsapp-ixc/scripts/check/teste21.js
const fs = require('fs'), path = require('path');
const wf = JSON.parse(fs.readFileSync(path.join(__dirname, '../../n8n/07_FAC_Atendimento_WhatsApp.json'), 'utf8'));
const code = (Array.isArray(wf) ? wf[0] : wf).nodes.find((n) => n.name === 'FAC: Normalizar').parameters.jsCode;
const rodar = (body) => new Function('$json', code)({ body });
const me = { id: '5541900000001@c.us', lid: '1000@lid' };
const msg = (payload) => ({ event: 'message.any', me, payload: { id: 'x', body: 'fac status', ...payload } });
const casos = [
  ['@lid com SenderAlt de aparelho conectado', { from: '999@lid', _data: { Info: { SenderAlt: '5541900000002:18@s.whatsapp.net' } } }, '5541900000002', false],
  ['@lid com SenderAlt do celular', { from: '999@lid', _data: { Info: { SenderAlt: '5541900000002@s.whatsapp.net' } } }, '5541900000002', false],
  ['@c.us direto', { from: '5541900000002@c.us' }, '5541900000002', false],
  ['conversa consigo mesmo, de aparelho conectado', { fromMe: true, from: '5541900000001:2@s.whatsapp.net', to: '5541900000001@c.us' }, '5541900000001', true],
  ['@lid sem alternativo', { from: '999@lid' }, '', false],
];
let falhas = 0;
for (const [nome, payload, fone, self] of casos) {
  const r = rodar(msg(payload));
  const j = r[0] && r[0].json;
  const ok = !!j && j.fone === fone && j.self === self;
  if (!ok) falhas++;
  console.log((ok ? 'ok    ' : 'FALHA ') + nome + (ok ? '' : ' -> ' + JSON.stringify(j && { fone: j.fone, self: j.self })));
}
console.log(falhas ? falhas + ' falha(s)' : casos.length + ' ok');
process.exit(falhas ? 1 : 0);
