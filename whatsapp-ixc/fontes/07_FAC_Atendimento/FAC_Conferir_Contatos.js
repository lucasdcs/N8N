// Workflow: WhatsApp - FAC (atendimento no particular)
// No: FAC: Conferir Contatos   (deu certo: para aqui; falhou: manda os numeros em texto e registra)
const r = $json || {};
const D = $('FAC: Decidir').first().json;
const M = $('FAC: Montar Contatos').first().json;
const falhou = !!r.error || Number(r.statusCode) >= 400 || (r.id === undefined && r.key === undefined && !r._data && !r.timestamp);
if (!falhou) return [];
const erro = String((r.error && (r.error.message || r.error)) || r.message || ('statusCode ' + r.statusCode) || 'sem id na resposta').slice(0, 160);
return [{ json: {
  corpo: M.reserva, fone: D.fone || '', artigo_id: D.artigo_id || null, status: 'falha', pergunta: D.pergunta || '',
  motivo: (M.cartao ? 'cartao de contato nao enviado' : 'contatos em texto nao enviados') + ' (' + erro + '); tentado de novo em texto',
} }];
