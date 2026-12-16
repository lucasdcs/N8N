-- ativar-contrato 0.2.0 / whatsapp-ixc 0.6.9 - confirmacao de ativacao pelo WhatsApp - schema ixc
-- Idempotente: pode rodar mais de uma vez. Nao apaga nada. Rodar ANTES de importar o WF 07 novo.

CREATE TABLE IF NOT EXISTS ixc.ativ_pendentes (
  id              bigserial PRIMARY KEY,
  codigo          text NOT NULL,                      -- 4 digitos aleatorios que vao na pergunta
  base            text NOT NULL,
  id_os           text NOT NULL,
  contrato_origem text NOT NULL DEFAULT '',
  cliente         text NOT NULL DEFAULT '',
  id_cliente_res  text NOT NULL,
  id_contrato_res text NOT NULL UNIQUE,               -- 1 pergunta por contrato da RESOLUTTO
  status          text NOT NULL DEFAULT 'pendente'
                  CHECK (status IN ('pendente','aprovado','ativando','ativado','recusado','cancelado')),
  criado          timestamptz NOT NULL DEFAULT now(),
  avisado_em      timestamptz,                        -- ultima pergunta/lembrete enviado
  decidido_em     timestamptz,
  mexido          timestamptz NOT NULL DEFAULT now(),
  resultado       text NOT NULL DEFAULT ''
);
CREATE UNIQUE INDEX IF NOT EXISTS ativ_pendentes_codigo ON ixc.ativ_pendentes (codigo)
  WHERE status IN ('pendente','aprovado','ativando');

-- Codigos errados digitados (trava: 5 em 24 h)
CREATE TABLE IF NOT EXISTS ixc.ativ_tentativas (ts timestamptz NOT NULL DEFAULT now(), codigo text NOT NULL DEFAULT '');

CREATE OR REPLACE FUNCTION ixc.ativ_novo_codigo() RETURNS text LANGUAGE plpgsql VOLATILE AS $$
DECLARE c text;
BEGIN
  LOOP
    c := (1000 + floor(random() * 9000))::int::text;
    EXIT WHEN NOT EXISTS (SELECT 1 FROM ixc.ativ_pendentes WHERE codigo = c AND status IN ('pendente','aprovado','ativando'));
  END LOOP;
  RETURN c;
END $$;

INSERT INTO ixc.parametros (chave, valor, descricao) VALUES
  ('ativ_confirm_fone', '', 'Ativar contrato: WhatsApp (55 + DDD + numero) que recebe e responde a confirmacao. Vazio = nao pergunta')
ON CONFLICT (chave) DO NOTHING;

-- whatsapp-ixc 0.6.10: numero do dono do bot (comandos fac e sim/nao pelo particular)
INSERT INTO ixc.parametros (chave, valor, descricao) VALUES
  ('bot_dono_fone', '', 'Bot: WhatsApp (55 + DDD + numero) do dono; vale como a conversa do bot consigo mesmo. Vazio = so a propria conversa')
ON CONFLICT (chave) DO NOTHING;
