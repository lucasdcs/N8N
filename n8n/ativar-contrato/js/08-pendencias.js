// Modo CONFIRMAR: separa as O.S. que precisam de confirmação (vão para o banco; a fila envia a pergunta).
return $input.all().filter(x => x.json.acao === 'perguntar').map(x => ({ json: x.json }));
