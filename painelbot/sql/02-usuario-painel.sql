-- Painel do Bot 0.6.4 — usuário do Postgres do bot (schema ixc) usado pelo GLPI.
-- Lê o schema (SEM a coluna ixc.empresas.auth, tokens do IXC). Grava: texto das mensagens (+ histórico), perguntas,
-- apelidos, desde a 0.3.0 os cadastros (shoppings, escala base, técnicos, contatos de setor) e, desde a 0.4.0,
-- mensagens novas (resp.N) e ligar/desligar qualquer mensagem; desde a 0.5.0 o VALOR dos parâmetros e os dados das bases
-- (inclusive TROCAR o token do IXC: grava a coluna auth, mas continua sem poder LÊ-la) e a auditoria dessas mudanças;
-- desde a 0.5.2 os alertas (ixc.alertas: criar, editar, pausar, excluir os criados no painel) e lê a sombra do motor novo.
-- desde a 0.6.0 o FAC (itens com PDF, números liberados; lê o log) — só se o whatsapp-ixc 03_fac.sql já rodou;
-- desde a 0.6.1 os menus numerados do FAC — só se o whatsapp-ixc 04_fac_menus.sql já rodou.
-- desde a 0.6.4 a figurinha das mensagens novas (ixc.mensagens_figurinha, criada pelo 01 desta versão).
-- Não altera eventos, escala do dia (planilha) nem o texto padrão das mensagens do bot
-- (o painel só grava texto_padrao nas mensagens criadas nele, resp.N). Não cria nem apaga parâmetros; cria bases (0.5.1, inativas) mas não apaga.
-- Rodar como o dono do banco (usuário ixc), DEPOIS do 01-mensagens-perguntas.sql, trocando a senha (pode ser a mesma):
--   docker exec -i n8n-compose-postgres-ixc-1 psql -U ixc -d ixc -v ON_ERROR_STOP=1 -v senha="'SENHA_FORTE'" < 02-usuario-painel.sql
-- Pode rodar de novo: recria as permissões e troca a senha. (Mesmo usuário da P15-1 descartada, se já existir.)

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'painel_glpi') THEN
    CREATE ROLE painel_glpi LOGIN;
  END IF;
END $$;
ALTER ROLE painel_glpi LOGIN PASSWORD :senha;

GRANT CONNECT ON DATABASE ixc TO painel_glpi;
GRANT USAGE ON SCHEMA ixc TO painel_glpi;
REVOKE ALL ON ALL TABLES IN SCHEMA ixc FROM painel_glpi;
GRANT SELECT ON ixc.parametros, ixc.locais, ixc.tecnicos, ixc.escala_base, ixc.escala_dia,
                ixc.contatos_setor, ixc.feriados, ixc.eventos, ixc.funcionarios,
                ixc.mensagens, ixc.mensagens_hist, ixc.perguntas, ixc.apelidos TO painel_glpi;
-- empresas: todas as colunas MENOS auth (token do IXC)
GRANT SELECT (id, nome, base_url, last_evento_id, dono_id, ignorar_assuntos, semtec_sem_local, ativo, atualizado, assuntos_financeiros)
  ON ixc.empresas TO painel_glpi;

-- 0.2.0: edição pelo painel
GRANT UPDATE (texto, atualizado, atualizado_por) ON ixc.mensagens TO painel_glpi;
-- 0.4.0: mensagens novas (resp.N: criar/excluir) e desativar qualquer mensagem
GRANT INSERT, DELETE ON ixc.mensagens TO painel_glpi;
GRANT UPDATE (titulo, exemplo, texto_padrao, ativo, frases, frases_norm, grupos) ON ixc.mensagens TO painel_glpi;
GRANT INSERT ON ixc.mensagens_hist TO painel_glpi;
GRANT INSERT, DELETE ON ixc.perguntas TO painel_glpi;
GRANT UPDATE (frase, frase_norm, grupos, ativo, atualizado, atualizado_por) ON ixc.perguntas TO painel_glpi;
GRANT UPDATE (excluida) ON ixc.perguntas TO painel_glpi;
GRANT USAGE ON SEQUENCE ixc.mensagens_hist_id_seq, ixc.perguntas_id_seq TO painel_glpi;
-- 0.3.0: cadastros e apelidos
GRANT INSERT, UPDATE, DELETE ON ixc.locais, ixc.escala_base, ixc.tecnicos, ixc.contatos_setor, ixc.apelidos TO painel_glpi;
GRANT USAGE ON SEQUENCE ixc.contatos_setor_id_seq, ixc.apelidos_id_seq TO painel_glpi;
-- 0.5.0: operação pelo painel (parâmetros, bases e o token do IXC só para gravar) + auditoria
GRANT UPDATE (valor) ON ixc.parametros TO painel_glpi;
GRANT UPDATE (nome, base_url, ativo, ignorar_assuntos, assuntos_financeiros, semtec_sem_local, dono_id, auth) ON ixc.empresas TO painel_glpi;
-- 0.5.1: nova base (o painel não apaga bases; não grava atualizado)
GRANT INSERT (id, nome, base_url, auth, last_evento_id, dono_id, ignorar_assuntos, semtec_sem_local, ativo, assuntos_financeiros) ON ixc.empresas TO painel_glpi;
GRANT SELECT, INSERT ON ixc.painel_auditoria TO painel_glpi;
GRANT USAGE ON SEQUENCE ixc.painel_auditoria_id_seq TO painel_glpi;
-- 0.5.2: alertas (F2) — o painel grava as regras; a sombra é do motor (n8n), o painel só lê
GRANT SELECT, INSERT, UPDATE, DELETE ON ixc.alertas TO painel_glpi;
GRANT USAGE ON SEQUENCE ixc.alertas_id_seq TO painel_glpi;
GRANT SELECT ON ixc.alertas_sombra TO painel_glpi;
-- 0.6.4: figurinha das mensagens novas (resp.N). O 01 desta versão cria a tabela e já dá esta permissão.
GRANT SELECT, INSERT, UPDATE, DELETE ON ixc.mensagens_figurinha TO painel_glpi;

-- 0.6.0: FAC (tabelas criadas pelo whatsapp-ixc 03_fac.sql). Se ainda não existem, rode este arquivo de novo depois dele.
DO $$ BEGIN
  IF to_regclass('ixc.fac_artigos') IS NOT NULL THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON ixc.fac_artigos, ixc.fac_liberados TO painel_glpi;
    GRANT SELECT ON ixc.fac_log TO painel_glpi;
    GRANT USAGE ON SEQUENCE ixc.fac_artigos_id_seq TO painel_glpi;
  END IF;
  -- 0.6.1: menus (04_fac_menus.sql). A sessão (ixc.fac_sessao) é só do bot.
  IF to_regclass('ixc.fac_menus') IS NOT NULL THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON ixc.fac_menus, ixc.fac_opcoes TO painel_glpi;
    GRANT USAGE ON SEQUENCE ixc.fac_menus_id_seq, ixc.fac_opcoes_id_seq TO painel_glpi;
  END IF;
END $$;

-- conferência: t | t | t | f | t | t | f | t | t | t | f | (FAC) t | f | (menus) t | (figurinha) t
SELECT has_table_privilege('painel_glpi', 'ixc.mensagens', 'SELECT') AS le_mensagens,
       has_column_privilege('painel_glpi', 'ixc.mensagens', 'texto', 'UPDATE') AS edita_texto,
       has_table_privilege('painel_glpi', 'ixc.mensagens', 'INSERT') AS cria_mensagem,          -- 0.4.0 (resp.N)
       has_column_privilege('painel_glpi', 'ixc.mensagens', 'variaveis', 'UPDATE') AS muda_variaveis,
       has_table_privilege('painel_glpi', 'ixc.locais', 'UPDATE') AS edita_shoppings,
       has_column_privilege('painel_glpi', 'ixc.parametros', 'valor', 'UPDATE') AS muda_parametros,   -- 0.5.0
       has_column_privilege('painel_glpi', 'ixc.empresas', 'auth', 'SELECT') AS le_tokens,              -- sempre f
       has_column_privilege('painel_glpi', 'ixc.empresas', 'auth', 'UPDATE') AS troca_token,            -- 0.5.0
       has_table_privilege('painel_glpi', 'ixc.painel_auditoria', 'INSERT') AS audita,                 -- 0.5.0
       has_table_privilege('painel_glpi', 'ixc.alertas', 'UPDATE') AS edita_alertas,                  -- 0.5.2
       has_table_privilege('painel_glpi', 'ixc.alertas_sombra', 'INSERT') AS grava_sombra,              -- sempre f
       coalesce(has_table_privilege('painel_glpi', to_regclass('ixc.fac_artigos'), 'UPDATE'), false) AS edita_fac,   -- 0.6.0 (t se o FAC existe)
       coalesce(has_table_privilege('painel_glpi', to_regclass('ixc.fac_log'), 'INSERT'), false) AS grava_log_fac,     -- sempre f
       coalesce(has_table_privilege('painel_glpi', to_regclass('ixc.fac_opcoes'), 'DELETE'), false) AS edita_menus,     -- 0.6.1 (t se os menus existem)
       has_table_privilege('painel_glpi', 'ixc.mensagens_figurinha', 'INSERT') AS grava_figurinha;                     -- 0.6.4
