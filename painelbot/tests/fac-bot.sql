-- copia de teste do whatsapp-ixc (FAC) - banco/03_fac.sql - FAC (atendimento por WhatsApp no particular) - schema ixc
-- Idempotente: pode rodar mais de uma vez. Nao apaga nada.
-- Roda no banco do bot:  docker exec -i n8n-compose-postgres-ixc-1 psql -U ixc -d ixc -v ON_ERROR_STOP=1 < 03_fac.sql

-- Chave de comparacao de telefone: DDD (2) + ultimos 8 digitos. Ignora 55, 9o digito e formatacao.
CREATE OR REPLACE FUNCTION ixc.fac_chave(f text) RETURNS text
LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE WHEN length(b.d2) < 10 THEN '' ELSE left(b.d2, 2) || right(b.d2, 8) END
  FROM (SELECT regexp_replace(coalesce(f, ''), '\D', '', 'g') AS d) a,
       LATERAL (SELECT CASE WHEN length(a.d) >= 12 AND left(a.d, 2) = '55' THEN substr(a.d, 3) ELSE a.d END AS d2) b
$$;

-- Itens do FAC: o texto que sai e o PDF (opcional) que vai junto. O texto vira a legenda do PDF.
CREATE TABLE IF NOT EXISTS ixc.fac_artigos (
  id             serial PRIMARY KEY,
  titulo         text NOT NULL,
  palavras       text[] NOT NULL DEFAULT '{}',        -- como foram digitadas no painel
  palavras_norm  text[] NOT NULL DEFAULT '{}',        -- sem acento/maiuscula/pontuacao (o que o bot compara)
  texto          text NOT NULL,
  arquivo_nome   text,
  arquivo_tipo   text,
  arquivo        bytea,
  ativo          boolean NOT NULL DEFAULT true,
  ordem          integer NOT NULL DEFAULT 0,
  criado_por     text,
  atualizado_por text,
  atualizado     timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT fac_artigos_legenda CHECK (arquivo IS NULL OR length(texto) <= 1000)  -- legenda de midia no WhatsApp
);

-- Numeros de fora do cadastro liberados a falar com o FAC (modo LISTA).
CREATE TABLE IF NOT EXISTS ixc.fac_liberados (
  fone       text PRIMARY KEY,                         -- 55 + DDD + numero, so digitos
  nome       text,
  criado_em  timestamptz NOT NULL DEFAULT now(),
  criado_por text
);

-- O que o FAC respondeu (e por que nao respondeu, quando foi por limite ou numero sem telefone). Nao guarda conversa de quem nao foi liberado.
CREATE TABLE IF NOT EXISTS ixc.fac_log (
  id        bigserial PRIMARY KEY,
  ts        timestamptz NOT NULL DEFAULT now(),
  fone      text,
  artigo_id integer,
  status    text NOT NULL,                             -- enviado | falha | limite | sem telefone
  motivo    text,
  pergunta  text
);
CREATE INDEX IF NOT EXISTS fac_log_fone_ts ON ixc.fac_log (fone, ts);

-- Parametros (nao sobrescreve o que ja existir)
INSERT INTO ixc.parametros (chave, valor, descricao) VALUES
  ('fac_modo', 'NENHUM', 'FAC no WhatsApp: NENHUM (desligado) | EU (so a conversa do proprio numero) | LISTA (tecnicos cadastrados + ixc.fac_liberados) | TODOS'),
  ('fac_max_hora', '6', 'FAC: maximo de respostas por numero por hora (0 = sem limite). A conversa do proprio numero nao conta')
ON CONFLICT (chave) DO NOTHING;

-- Itens iniciais (texto aprovado em 04/12/2026; o PDF entra por scripts/fac_carregar_pdf.py ou pelo Painel do Bot)
INSERT INTO ixc.fac_artigos (titulo, palavras, palavras_norm, texto, ordem, criado_por)
SELECT v.titulo, v.palavras, v.palavras_norm, v.texto, v.ordem, 'instalacao 0.7.0'
FROM (VALUES
  ('TP-Link AC20', ARRAY['ac20','tp-link','tplink'], ARRAY['ac20','tp link','tplink'],
   '🤖 FAC: Manual do roteador TP-Link AC20 (PPPoE no WAN, Wi-Fi 2.4 e 5 GHz). Siga o PDF em ordem.', 1),
  ('Huawei AX2S', ARRAY['ax2s','huawei'], ARRAY['ax2s','huawei'],
   '🤖 FAC: Manual do roteador Huawei AX2S (PPPoE, Wi-Fi, acesso remoto, DHCP e reserva de IP).', 2),
  ('ONU DM986-416 AX30', ARRAY['ax30','dm986','datacom'], ARRAY['ax30','dm986','datacom'],
   '🤖 FAC: Manual da ONU DM986-416 AX30: template na OLT, PPPoE, voz e Wi-Fi.', 3)
) AS v(titulo, palavras, palavras_norm, texto, ordem)
WHERE NOT EXISTS (SELECT 1 FROM ixc.fac_artigos a WHERE a.titulo = v.titulo);
