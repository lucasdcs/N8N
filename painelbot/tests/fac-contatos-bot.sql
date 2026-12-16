-- whatsapp-ixc 0.6.12 (SCDell) - FAC: contatos no item - schema ixc
-- Idempotente. Precisa do 03_fac.sql antes. Nao apaga nada.
-- Rodar ANTES de importar o WF 07 da 0.6.12 (o no "FAC: Carregar" le estas colunas).
-- contatos: ids de ixc.contatos_setor, na ordem de envio, ex.: [3, 7]   formato: cartao (1 contato) | texto (1 ou mais)
-- O nome e o telefone ficam so em ixc.contatos_setor: trocar ou desativar la vale no FAC.

ALTER TABLE ixc.fac_artigos ADD COLUMN IF NOT EXISTS contatos jsonb NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE ixc.fac_artigos ADD COLUMN IF NOT EXISTS contatos_formato text NOT NULL DEFAULT 'cartao';

ALTER TABLE ixc.fac_artigos DROP CONSTRAINT IF EXISTS fac_artigos_contatos;
ALTER TABLE ixc.fac_artigos ADD CONSTRAINT fac_artigos_contatos CHECK (
  contatos_formato IN ('cartao', 'texto')
  AND CASE WHEN jsonb_typeof(contatos) <> 'array' THEN false
           ELSE contatos_formato <> 'cartao' OR jsonb_array_length(contatos) <= 1 END
);
