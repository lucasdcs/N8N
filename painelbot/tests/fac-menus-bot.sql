-- whatsapp-ixc 0.6.8 - FAC: menus numerados configuraveis - schema ixc
-- Idempotente. Precisa do 03_fac.sql antes. Nao apaga nem altera o que ja existe.
-- Rodar ANTES de importar o WF 07 da 0.6.8 (o no "FAC: Carregar" le estas tabelas).

CREATE TABLE IF NOT EXISTS ixc.fac_menus (
  id             serial PRIMARY KEY,
  nome           text NOT NULL,
  gatilhos       text[] NOT NULL DEFAULT '{}',   -- como foram digitados no painel
  gatilhos_norm  text[] NOT NULL DEFAULT '{}',   -- sem acento/maiuscula/pontuacao (o que o bot compara)
  texto          text NOT NULL,                  -- abertura; o bot acrescenta a lista numerada
  ativo          boolean NOT NULL DEFAULT true,
  ordem          integer NOT NULL DEFAULT 0,
  criado_por     text,
  atualizado_por text,
  atualizado     timestamptz NOT NULL DEFAULT now()
);

-- Cada opcao aponta para UM item (texto/PDF) ou para OUTRO menu.
CREATE TABLE IF NOT EXISTS ixc.fac_opcoes (
  id         serial PRIMARY KEY,
  menu_id    integer NOT NULL REFERENCES ixc.fac_menus(id) ON DELETE CASCADE,
  ordem      integer NOT NULL DEFAULT 0,
  rotulo     text,                               -- vazio = titulo do item / nome do menu
  artigo_id  integer REFERENCES ixc.fac_artigos(id) ON DELETE CASCADE,
  submenu_id integer REFERENCES ixc.fac_menus(id) ON DELETE CASCADE,
  CONSTRAINT fac_opcoes_um_destino CHECK ((artigo_id IS NULL) <> (submenu_id IS NULL)),
  CONSTRAINT fac_opcoes_nao_si CHECK (submenu_id IS NULL OR submenu_id <> menu_id)
);
CREATE INDEX IF NOT EXISTS fac_opcoes_menu ON ixc.fac_opcoes (menu_id, ordem, id);

-- Menu que esta esperando um numero de cada telefone. Guarda a numeracao que foi enviada.
CREATE TABLE IF NOT EXISTS ixc.fac_sessao (
  fone   text PRIMARY KEY,
  opcoes jsonb NOT NULL,                         -- [{"a": id do item} ou {"m": id do menu}], na ordem 1, 2, 3...
  criado timestamptz NOT NULL DEFAULT now()
);

INSERT INTO ixc.parametros (chave, valor, descricao) VALUES
  ('fac_menu_min', '10', 'FAC: por quantos minutos o numero respondido a um menu e aceito')
ON CONFLICT (chave) DO NOTHING;

-- Menu inicial: a lista generica que a 0.6.7 tinha fixa no codigo, agora um menu comum (uma opcao por item ativo).
-- So na primeira vez: se for editado ou apagado, rodar este arquivo de novo nao mexe nele.
DO $$
DECLARE novo integer;
BEGIN
  INSERT INTO ixc.parametros (chave, valor, descricao)
  VALUES ('fac_menu_inicial', 'feito', 'FAC: menu inicial ja criado (nao apagar)')
  ON CONFLICT (chave) DO NOTHING;
  IF NOT FOUND THEN RETURN; END IF;

  INSERT INTO ixc.fac_menus (nome, gatilhos, gatilhos_norm, texto, ordem, criado_por)
  VALUES ('Equipamentos',
    ARRAY['fac','menu','manual','manuais','ajuda','passo a passo','como faço','como faz','como configurar','como configuro','como configura','como ativar','como ativo','como ativa','configurar','configuração','ativação','ativar'],
    ARRAY['fac','menu','manual','manuais','ajuda','passo a passo','como faco','como faz','como configurar','como configuro','como configura','como ativar','como ativo','como ativa','configurar','configuracao','ativacao','ativar'],
    '🤖 FAC: Qual equipamento?', 1, 'instalacao 0.6.8')
  RETURNING id INTO novo;

  INSERT INTO ixc.fac_opcoes (menu_id, ordem, artigo_id)
  SELECT novo, row_number() OVER (ORDER BY a.ordem, a.id), a.id FROM ixc.fac_artigos a WHERE a.ativo;
END $$;

-- Permissao do painel (quando o usuario ja existe). A tela de menus vem no painelbot seguinte;
-- a leitura e a escrita ja ficam liberadas aqui para nao exigir outro passo no banco.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'painel_glpi') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON ixc.fac_menus, ixc.fac_opcoes TO painel_glpi;
    GRANT USAGE, SELECT ON SEQUENCE ixc.fac_menus_id_seq, ixc.fac_opcoes_id_seq TO painel_glpi;
  END IF;
END $$;
