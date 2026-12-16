-- $1 = MODO do workflow. Fora de CONFIRMAR, ou sem ativ_confirm_fone, nao sai nada (e nada muda de status).
WITH p AS (
  SELECT max(valor) FILTER (WHERE chave = 'waha_url') AS waha_url,
         max(valor) FILTER (WHERE chave = 'waha_session') AS waha_session,
         regexp_replace(coalesce(max(valor) FILTER (WHERE chave = 'ativ_confirm_fone'), ''), '\D', '', 'g') AS confirm_fone
  FROM ixc.parametros
), aprovadas AS (
  UPDATE ixc.ativ_pendentes SET status = 'ativando', mexido = now()
   WHERE id IN (SELECT a.id FROM ixc.ativ_pendentes a, p
                 WHERE $1 = 'CONFIRMAR' AND p.confirm_fone <> ''
                   AND (a.status = 'aprovado' OR (a.status = 'ativando' AND a.mexido < now() - interval '10 minutes'))
                 ORDER BY a.id LIMIT 5 FOR UPDATE OF a SKIP LOCKED)
  RETURNING *
), avisar AS (
  SELECT a.* FROM ixc.ativ_pendentes a, p
   WHERE $1 = 'CONFIRMAR' AND p.confirm_fone <> '' AND a.status = 'pendente'
     AND (a.avisado_em IS NULL OR a.avisado_em < now() - interval '24 hours')
   ORDER BY a.id LIMIT 5
)
SELECT t.tarefa, t.id, t.codigo, t.base, t.id_os, t.contrato_origem, t.cliente, t.id_cliente_res, t.id_contrato_res,
       (t.avisado_em IS NOT NULL) AS ja_avisado, p.waha_url, p.waha_session, p.confirm_fone
FROM (SELECT 'ativar'::text AS tarefa, * FROM aprovadas UNION ALL SELECT 'avisar', * FROM avisar) t, p
ORDER BY t.tarefa, t.id
