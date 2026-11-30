# N8N — Automações IXC + Painel IXC

Repositório da verdade das automações sobre a API do IXC em 5 bases (Resolutto, 4BTELECOM, PONTO, CACTA e BUZZ).

| Pasta | Conteúdo | Versões |
|---|---|---|
| `painelixc/` | Plugin **Painel IXC** para GLPI 11 (autor SCDell, GPLv3+). Copie para `glpi/plugins/painelixc` | tags `painelixc-vX.Y.Z` |
| `painelixc/n8n/` | Modelos e scripts de geração dos workflows do painel | junto com o plugin |
| `n8n/` | Cópia limpa dos workflows **ativos** na produção ([detalhes](n8n/README.md)) | tags `n8n-AAAA-MM-DD` |
| `n8n/ativar-contrato/` | Fonte do workflow **Ativar contrato RESOLUTTO (espelho)**: ativação nas bases de origem → ativa o pré-contrato na RESOLUTTO ([detalhes](n8n/ativar-contrato/README.md)) | tags `ativar-contrato-vX.Y.Z` |
| `painelbot/` | Plugin **Painel do Bot** para GLPI 11 (SCDell, GPLv3+): gerencia o bot do `whatsapp-ixc` — escala, contatos, mensagens e perguntas ([detalhes](painelbot/README.md)) | tags `painelbot-vX.Y.Z` |
| `whatsapp-ixc/` | Notificações de chamados IXC no WhatsApp (WAHA) — no particular do técnico desde a 0.6.0: 4 workflows + schema `ixc` no PostgreSQL ([detalhes](whatsapp-ixc/README.md)) | tags `whatsapp-ixc-vX.Y.Z` |
| `orcamentos/` | Plugin **Orçamentos comerciais** para GLPI 11 (SCDell, GPLv3+): propostas comerciais com os produtos da planilha Google, PDF e e-mail, com login e perfis do GLPI; substitui o sistema Node de `/opt/orcamentos` ([detalhes](orcamentos/README.md)) | tags `orcamentos-vX.Y.Z` |

## Versões

Cada versão é publicada como **tag anotada** (`<componente>-vX.Y.Z`) no commit dela **e como Release no GitHub** apontando para essa tag: o código da versão é o da tag.

## Plugin: instalar / atualizar

```bash
cd /var/www/html/glpi/plugins
unzip -o /home/resolutto/painelixc-X.Y.Z.zip
chown -R www-data:www-data painelixc
runuser -u www-data -- php /var/www/html/glpi/bin/console plugin:install --force --username=glpi painelixc
runuser -u www-data -- php /var/www/html/glpi/bin/console plugin:activate painelixc
runuser -u www-data -- php /var/www/html/glpi/bin/console cache:clear
systemctl restart apache2
```

Requisitos: GLPI 11.0.x e PHP 8.2+.

Quando a versão muda, o GLPI desativa o plugin até rodar o `plugin:install`. A instalação é idempotente e não apaga dados.

## Segurança (repositório público)

Nunca versionar:
- tokens, senhas, hash de API do IXC, `.ixc_token`;
- dumps `.sql`, backups;
- telefones, CPF ou nomes de clientes e de funcionários.

Antes de cada push, rode a busca de segredos, e ela tem que voltar vazia. Se algo vazar, revogue o segredo na hora: apagar do histórico não basta.
