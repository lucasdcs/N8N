# Orçamentos comerciais (`orcamentos`) — plugin GLPI 11

Monta propostas comerciais com os produtos da planilha Google, gera o PDF e envia por e-mail,
usando o login e os perfis do próprio GLPI. Substitui o sistema Node.js que rodava em `/opt/orcamentos`
(porta 3010, sem login). Autor SCDell, GPLv3+. Requisitos: GLPI 11.0.x, PHP 8.2+ com `curl`.

Os dados ficam no MariaDB do GLPI (`glpi_plugin_orcamentos_*`). A configuração fica na tabela de
configuração do GLPI (contexto `plugin:orcamentos`); a senha do Apps Script é gravada cifrada com a
chave do GLPI e nunca volta para a tela.

## O que tem

**0.2.0** — **Catálogo de produtos** (bloco 2): menu *Gestão > Catálogo de produtos* com foto, código, nome, categoria e os 4 preços da planilha (sem plano, com plano, parcelado 6x, locação + plano), filtro por texto e "Mostrar também os desativados". Botão **Atualizar agora** (quem tem Orçamentos > Criar) e ação automática **sincronizarCatalogo** (Configurar > Ações automáticas; intervalo = "Atualizar o catálogo a cada (minutos)" da configuração; modo GLPI por padrão). A atualização lê o Apps Script (`GET link?senha=`), grava pelo código (o que sai da planilha é desativado, não apagado; planilha vazia ou resposta inválida não mexe no catálogo), baixa as fotos para `files/_plugins/orcamentos/fotos/` (nome = hash do conteúdo; só baixa de novo se o link mudar) e mostra o resultado e os avisos na tela. Fotos só para quem pode ver orçamentos (`front/foto.php`). Sem mudança no banco. Testes: `tests/teste-bloco1.py` 19/19, `tests/teste-bloco2.py` 35/35 (com Apps Script falso), filtro da tela 6/6 em jsdom.

**0.1.1** — menu e plugin passam a se chamar **Orçamentos comerciais** (o GLPI já tem *Gestão > Orçamentos*, que são as verbas/Budget, e os dois itens apareciam com o mesmo nome) e a configuração explica onde achar o link e a senha do Apps Script. Sem mudança no banco. Teste: `tests/teste-bloco1.py` 19/19.

**0.1.0** — esqueleto (bloco 1 do roadmap):

| Parte | Onde |
|---|---|
| Menu **Gestão > Orçamentos comerciais**: lista com Número, Cliente, Vendedor, totais à vista / parcelado / mensal e data | `front/orcamento.php` |
| Direito **Orçamentos** (Ler, Criar, Atualizar, Apagar, Expurgar) na aba *Orçamentos* de cada perfil. Na instalação, acesso total só para quem tem Configurar > Atualizar (Super-Admin); os outros ficam sem acesso | `src/ProfileRights.php` |
| **Configuração** (engrenagem em Configurar > Plugins): empresa, cores, condições padrão, link e senha do Apps Script, intervalo do catálogo, remetente e cópia do e-mail. Substitui o `config.json` | `front/config.form.php`, `templates/config.html.twig` |
| Tabelas de orçamentos, itens e catálogo, já com todos os campos do sistema antigo | `hook.php` |

Na 0.1.x ainda não lia a planilha (veio na 0.2.0); criar orçamento chega no bloco 3, PDF e e-mail nos blocos 4 e 5.
Teste: `tests/teste-bloco1.py` 16/16 em GLPI 11.0.6.

A atualização de template (`.twig`) só aparece depois do `cache:clear`.

## Instalar / atualizar

```bash
cd /var/www/html/glpi/plugins
unzip -o /home/resolutto/orcamentos-X.Y.Z-N.zip
chown -R www-data:www-data orcamentos
runuser -u www-data -- php /var/www/html/glpi/bin/console plugin:install --force --username=glpi orcamentos
runuser -u www-data -- php /var/www/html/glpi/bin/console plugin:activate orcamentos
runuser -u www-data -- php /var/www/html/glpi/bin/console cache:clear
```

A instalação é idempotente: rodar de novo não apaga orçamentos nem a configuração.
**Desinstalar apaga as tabelas, os orçamentos, o catálogo e as fotos.**
