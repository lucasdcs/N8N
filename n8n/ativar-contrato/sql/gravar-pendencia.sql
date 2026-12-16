INSERT INTO ixc.ativ_pendentes (codigo, base, id_os, contrato_origem, cliente, id_cliente_res, id_contrato_res)
VALUES (ixc.ativ_novo_codigo(), $1, $2, $3, $4, $5, $6)
ON CONFLICT (id_contrato_res) DO UPDATE SET codigo = EXCLUDED.codigo, base = EXCLUDED.base, id_os = EXCLUDED.id_os,
  status = 'pendente', avisado_em = NULL, resultado = '', mexido = now()
  WHERE ixc.ativ_pendentes.status = 'cancelado'
