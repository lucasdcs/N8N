// Só é "ativado" se a releitura mostrar o contrato ativo.
const cfg = $('Config').first().json.cfg;
const dec = $('Fila: Ativar?').all(0), atv = $('Fila: Ativar').all(), rel = $input.all();
return rel.map((r, i) => {
  const it = { ...dec[i].json };
  delete it.payload; delete it.corpo_reler;
  const ra = parseTolerante(atv[i].json);
  const ea = (ra && ra.type === 'error') ? String(ra.message || 'erro') : (ra && ra.erro_parse) ? ra.erro_parse : (ra && ra.error) ? msgErro(ra.error) : '';
  const ct = regs(parseTolerante(r.json))[0];
  const st = ct ? String(ct.status) : '?';
  if (cfg.STATUS_ATIVO.includes(st)) {
    it.status_novo = 'ativado';
    it.texto = '✅ Contrato *' + it.id_contrato_res + '* ativado na RESOLUTTO (' + it.cliente + ').';
  } else {
    it.status_novo = 'pendente';
    it.texto = '❌ Não consegui ativar o contrato ' + it.id_contrato_res + ' (' + it.cliente + '): continua "' + st + '"'
      + (ea ? ' — ' + ea.slice(0, 200) : '') + '.\nSegue pendente. Para tentar de novo: *sim ' + it.codigo + '*';
  }
  it.resultado = it.texto;
  return { json: it };
});
