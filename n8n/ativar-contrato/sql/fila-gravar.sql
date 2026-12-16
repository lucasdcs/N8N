-- $1 id, $2 status novo, $3 resultado, $4 'sim' se a mensagem saiu. Nao passa por cima de resposta que chegou no meio.
UPDATE ixc.ativ_pendentes SET status = $2, resultado = left($3, 300), mexido = now(),
       avisado_em = CASE WHEN $4 = 'sim' THEN now() ELSE avisado_em END
 WHERE id = $1::bigint AND status IN ('pendente', 'ativando')
