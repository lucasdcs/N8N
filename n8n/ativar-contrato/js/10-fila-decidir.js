// Confere o contrato agora (pode ter mudado desde a pergunta) e monta a mensagem.
const cfg = $('Config').first().json.cfg;
const base = $('Fila: Preparar').all();
const out = [];
$input.all().forEach((r, i) => {
  const it = { ...base[i].json };
  delete it.corpo;
  const rc = parseTolerante(r.json);
  if (falhou(rc)) return;                       // erro de leitura: não decide nada, tenta de novo depois
  const ct = regs(rc).find(x => String(x.id) === it.id_contrato_res && String(x.id_cliente) === it.id_cliente_res);
  const st = ct ? String(ct.status) : '';
  const quem = 'contrato ' + it.id_contrato_res + ' na RESOLUTTO (' + it.cliente + ')';
  if (cfg.STATUS_PRE.includes(st)) {
    if (it.tarefa === 'ativar') {
      it.fazer = 'ativar';
      it.payload = { qtype: 'cliente_contrato_ativar_cliente.id', id_contrato: it.id_contrato_res };
      it.corpo_reler = corpoIds('cliente_contrato', 'id', [it.id_contrato_res]);
    } else {
      it.fazer = 'avisar'; it.status_novo = 'pendente';
      it.texto = '🔔 *' + (it.ja_avisado ? 'Lembrete: a' : 'A') + 'tivação RESOLUTTO*\n'
        + 'Base ' + it.base + ': contrato ' + it.contrato_origem + ' (' + it.cliente + ') está ativo. O.S. ' + it.id_os + '.\n'
        + 'Pendente: ativar o contrato *' + it.id_contrato_res + '* na RESOLUTTO.\n'
        + 'Deseja ativar? Responda:\n*sim ' + it.codigo + '*  ou  *não ' + it.codigo + '*';
    }
  } else if (cfg.STATUS_ATIVO.includes(st)) {
    it.fazer = 'encerrar'; it.status_novo = 'ativado';
    it.texto = '🟢 O ' + quem + ' já está ativo. Pendência encerrada.';
  } else {
    it.fazer = 'encerrar'; it.status_novo = 'cancelado';
    it.texto = '⚠️ O ' + quem + ' não está mais como pré-contrato' + (st ? ' (status ' + st + ')' : ' (não encontrado)') + '. Não ativei.';
  }
  it.resultado = it.texto;
  out.push({ json: it });
});
return out;
