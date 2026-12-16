// Fila de confirmação: 1 leitura do contrato na RESOLUTTO por pendência.
return $input.all().map(x => x.json).filter(x => x.id && x.id_contrato_res)
  .map(x => ({ json: { ...x, corpo: corpoIds('cliente_contrato', 'id', [x.id_contrato_res]) } }));
