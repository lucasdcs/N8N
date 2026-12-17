-- Workflow: WhatsApp - FAC (atendimento no particular)
-- No: FAC: Carregar   (queryReplacement: $1 = telefone de quem escreveu, so digitos)
-- Parametros, se o numero e cadastrado/liberado, quantas respostas ja recebeu na ultima hora, os itens ativos (sem o PDF),
-- os menus ativos e o menu que esta esperando um numero deste telefone.
SELECT max(CASE WHEN p.chave = 'waha_url' THEN p.valor END)     AS waha_url,
       max(CASE WHEN p.chave = 'waha_session' THEN p.valor END) AS waha_session,
       coalesce(max(CASE WHEN p.chave = 'fac_modo' THEN p.valor END), 'NENHUM') AS modo,
       coalesce(max(CASE WHEN p.chave = 'fac_max_hora' THEN p.valor END), '6')  AS max_hora,
       (ixc.fac_chave($1) <> '' AND EXISTS (SELECT 1 FROM ixc.tecnicos t WHERE ixc.fac_chave(t.fone) = ixc.fac_chave($1))) AS eh_cadastrado,
       (ixc.fac_chave($1) <> '' AND EXISTS (SELECT 1 FROM ixc.fac_liberados l WHERE ixc.fac_chave(l.fone) = ixc.fac_chave($1))) AS eh_liberado,
       (SELECT count(*) FROM ixc.fac_log g WHERE g.fone = $1 AND g.status = 'enviado' AND g.ts > now() - interval '1 hour')::int AS respostas_hora,
       (SELECT count(*) FROM ixc.fac_log g WHERE g.fone = $1 AND g.status = 'menu' AND g.ts > now() - interval '1 hour')::int AS menus_hora,
       (SELECT coalesce(json_agg(json_build_object('id', a.id, 'titulo', a.titulo, 'palavras', a.palavras_norm, 'texto', a.texto,
                                                   'tem_arquivo', a.arquivo IS NOT NULL,
                                                   'formato', a.contatos_formato,
                                                   'contatos', (SELECT coalesce(json_agg(json_build_object('nome', c.nome, 'fone', c.fone) ORDER BY e.ord), '[]'::json)
                                                                  FROM jsonb_array_elements_text(a.contatos) WITH ORDINALITY AS e(v, ord)
                                                                  JOIN ixc.contatos_setor c ON c.id::text = e.v AND c.ativo AND coalesce(c.fone, '') <> '')) ORDER BY a.ordem, a.id), '[]'::json)::text
          FROM ixc.fac_artigos a WHERE a.ativo) AS artigos,
       (SELECT coalesce(json_agg(json_build_object('id', m.id, 'nome', m.nome, 'gatilhos', m.gatilhos_norm, 'texto', m.texto,
                 'opcoes', (SELECT coalesce(json_agg(json_build_object('rotulo', o.rotulo, 'a', o.artigo_id, 'm', o.submenu_id) ORDER BY o.ordem, o.id), '[]'::json)
                              FROM ixc.fac_opcoes o WHERE o.menu_id = m.id)) ORDER BY m.ordem, m.id), '[]'::json)::text
          FROM ixc.fac_menus m WHERE m.ativo) AS menus,
       (SELECT s.opcoes::text FROM ixc.fac_sessao s
         WHERE s.fone = $1 AND s.criado > now() - make_interval(mins => coalesce(
                 (SELECT CASE WHEN x.valor ~ '^[0-9]{1,4}$' THEN x.valor::int END FROM ixc.parametros x WHERE x.chave = 'fac_menu_min'), 10))) AS sessao,
       (SELECT count(*) FROM ixc.fac_liberados)::int AS n_liberados,
       (SELECT coalesce(string_agg(coalesce(nullif(l.nome, ''), 'sem nome') || ' (' || l.fone || ')', E'\n' ORDER BY l.criado_em), '')
          FROM ixc.fac_liberados l) AS liberados,
       regexp_replace(coalesce(max(CASE WHEN p.chave = 'ativ_confirm_fone' THEN p.valor END), ''), '\D', '', 'g') AS confirm_fone,
       (SELECT coalesce(json_agg(json_build_object('codigo', a.codigo, 'contrato', a.id_contrato_res, 'cliente', a.cliente,
                                                   'status', a.status) ORDER BY a.id), '[]'::json)::text
          FROM ixc.ativ_pendentes a WHERE a.status IN ('pendente', 'aprovado', 'ativando')) AS ativ,
       (SELECT count(*) FROM ixc.ativ_tentativas x WHERE x.ts > now() - interval '24 hours')::int AS ativ_erros,
       (ixc.fac_chave($1) <> '' AND EXISTS (SELECT 1 FROM ixc.parametros d WHERE d.chave = 'bot_dono_fone' AND ixc.fac_chave(d.valor) = ixc.fac_chave($1))) AS eh_dono
FROM ixc.parametros p;
