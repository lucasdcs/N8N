-- Workflow: WhatsApp - FAC (atendimento no particular)
-- No: FAC: Carregar   (queryReplacement: $1 = telefone de quem escreveu, so digitos)
-- Parametros, se o numero e cadastrado/liberado, quantas respostas ja recebeu na ultima hora e os itens ativos (sem o PDF).
SELECT max(CASE WHEN p.chave = 'waha_url' THEN p.valor END)     AS waha_url,
       max(CASE WHEN p.chave = 'waha_session' THEN p.valor END) AS waha_session,
       coalesce(max(CASE WHEN p.chave = 'fac_modo' THEN p.valor END), 'NENHUM') AS modo,
       coalesce(max(CASE WHEN p.chave = 'fac_max_hora' THEN p.valor END), '6')  AS max_hora,
       (ixc.fac_chave($1) <> '' AND EXISTS (SELECT 1 FROM ixc.tecnicos t WHERE ixc.fac_chave(t.fone) = ixc.fac_chave($1))) AS eh_cadastrado,
       (ixc.fac_chave($1) <> '' AND EXISTS (SELECT 1 FROM ixc.fac_liberados l WHERE ixc.fac_chave(l.fone) = ixc.fac_chave($1))) AS eh_liberado,
       (SELECT count(*) FROM ixc.fac_log g WHERE g.fone = $1 AND g.status = 'enviado' AND g.ts > now() - interval '1 hour')::int AS respostas_hora,
       (SELECT coalesce(json_agg(json_build_object('id', a.id, 'titulo', a.titulo, 'palavras', a.palavras_norm, 'texto', a.texto,
                                                   'tem_arquivo', a.arquivo IS NOT NULL) ORDER BY a.ordem, a.id), '[]'::json)::text
          FROM ixc.fac_artigos a WHERE a.ativo) AS artigos,
       (SELECT count(*) FROM ixc.fac_liberados)::int AS n_liberados,
       (SELECT coalesce(string_agg(coalesce(nullif(l.nome, ''), 'sem nome') || ' (' || l.fone || ')', E'\n' ORDER BY l.criado_em), '')
          FROM ixc.fac_liberados l) AS liberados
FROM ixc.parametros p;
