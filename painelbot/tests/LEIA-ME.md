# Testes do painelbot (fora do GLPI)

Postgres de teste (socket/porta em `PGH`/`PGP`, padrão `/tmp/pg` e `5499`), usuário dono `ixc`. O banco `ixc` é recriado a cada rodada com `base-bot-minima.sql` + `sql/01` + `sql/02` (senha `teste`), e os testes conectam como **`painel_glpi`**: falta de permissão aparece como erro.

| Arquivo | O que testa |
|---|---|
| `teste-mensagens.php` | `Editor` + `Bot` (Mensagens 0.4.0, Variáveis e {shopping} 0.4.1): desativar, mensagens novas, variáveis, validações, o que o bot lê |
| `teste-migracao.php` | `Install::migrar` (Excluir em Mensagens para quem tem Configuração > Atualizar; uma vez só) |
| `teste-operacao.php` | 0.5.0: `Parametros` (validação por tipo), `Operacao` (parâmetros, bases, token, auditoria, o que o painel_glpi NÃO pode) e `Servicos` (n8n/WAHA com HTTP falso). Usa `semente-operacao.sql` |
| `teste-config.php` | 0.5.0: campos novos da Configuração (endereço e chave do n8n e do WAHA, ids pausáveis) |
| `tela-operacao.js` | 0.5.0: aba Operação e Parâmetros no jsdom, gravando pelo `acao.php` real; n8n, WAHA e IXC falsos em `n8n-falso.php` (porta 8766); 0.5.1: Rodar agora e Nova base |
| `teste-alertas-banco.sh` | 0.5.2: `ixc.alertas`/`ixc.alertas_sombra` do `sql/01` — linhas padrão, permissões do `painel_glpi`, restrições, rodar o 01/02 de novo sem desfazer edição |
| `teste-fac.php` | 0.6.0: `Fac` (itens, PDF, palavras, liberados, modo, auditoria), direito FAC e o que o `painel_glpi` não pode no log. Banco com FAC: `reset-banco-fac.sh` (usa `fac-bot.sql`, cópia do `03_fac.sql` do whatsapp-ixc) |
| `tela-fac.js` | 0.6.0: aba FAC no jsdom (modo, TODOS com confirmação, item com PDF, remover PDF, liberados, log, só leitura, servidor recusa sem o direito) |
| `teste-menus.php` | 0.6.1: `Fac` menus (criar, editar, gatilho único entre menus e itens, opções, submenu, ligar, excluir, resumo do cartão) e o caso sem o `04_fac_menus.sql` (`SEM_MENUS=1` + argumento `sem`). `fac-menus-bot.sql` é cópia do `04_fac_menus.sql` do whatsapp-ixc 0.6.8 |
| `tela-menus.js` | 0.6.1: tela de Menus no jsdom; com `BOT=<pasta com FAC_Carregar.sql e FAC_Decidir.js>` confere o que o bot responde com o que a tela gravou |
| `teste-contatos.php` | 0.6.3: contatos no item do FAC (formato, ordem, validações, auditoria, excluir contato) e o caso sem o `06_fac_contatos.sql` (`SEM_CONTATOS=1` + argumento `sem`). `fac-contatos-bot.sql` é cópia do 06 do whatsapp-ixc 0.6.12 |
| `tela-contatos.js` | 0.6.3: escolha de formato e contatos na janela do item, no jsdom |
| `teste-envios.php` | 0.6.2: `Bot::envios` (3 meses, paginação, destino por número/grupo, marcados) |
| `tela-paginas.js` | 0.6.2: paginação (Variáveis, FAC, Últimos envios), variáveis recolhíveis e coluna "Enviado para" |
| `teste-figurinha.php` | 0.6.4: `Figurinha` (PNG/JPG/WebP → WebP 512x512 até 100 KB, transparência, animada/GIF/arquivo errado recusados) e a figurinha da mensagem nova no `Editor`/`Bot` (incluir, ordem, trocar, remover, histórico, excluir a mensagem, a consulta do WF 03, banco sem a tabela) |
| `tela-figurinha.js` | 0.6.4: campo Figurinha no jsdom (escolher, ordem na prévia, gravar, miniatura pelo `dados.php` real, mudar ordem, remover, só Visualizar, servidor recusa sem Editar, banco sem a tabela) |
| `teste-escala-equipe.php` | 0.6.5: `Bot::quem` e `Bot::shoppings` — "escala (equipe)" responde a equipe e ignora a planilha; 12x36 e fixo como antes |
| `tela-mensagens.js` | `public/js/painel.js` no jsdom, gravando pelo `front/acao.php` real (GLPI simulado em `glpi-simulado.php`, servido por `servidor-teste.php`) |

```
tests/reset-banco.sh && php tests/teste-envios.php
tests/reset-banco-fac.sh && NODE_PATH=... node tests/tela-paginas.js              # com o servidor 8765 no ar
tests/reset-banco.sh && php tests/teste-mensagens.php
tests/reset-banco.sh && php tests/teste-figurinha.php
tests/reset-banco.sh && php tests/teste-escala-equipe.php
NODE_PATH=... node tests/tela-figurinha.js            # com o servidor 8765 no ar (recria o banco sozinho)
php -S 127.0.0.1:8765 tests/servidor-teste.php &   # outro terminal
node tests/tela-mensagens.js                        # precisa do jsdom (npm i jsdom@24 numa pasta fora do plugin, NODE_PATH)
tests/reset-banco.sh && php tests/teste-operacao.php
php -S 127.0.0.1:8766 tests/n8n-falso.php &          # n8n/WAHA falsos (estado em n8n-estado.json)
node tests/tela-operacao.js
tests/teste-alertas-banco.sh                        # recria o banco sozinho
tests/reset-banco-fac.sh && php tests/teste-fac.php
tests/reset-banco-fac.sh && NODE_PATH=... node tests/tela-fac.js   # com o servidor 8765 no ar
tests/reset-banco-fac.sh && php tests/teste-contatos.php
SEM_CONTATOS=1 tests/reset-banco-fac.sh && php tests/teste-contatos.php sem
tests/reset-banco-fac.sh && NODE_PATH=... node tests/tela-contatos.js               # com o servidor 8765 no ar
tests/reset-banco-fac.sh && php tests/teste-menus.php
SEM_MENUS=1 tests/reset-banco-fac.sh && php tests/teste-menus.php sem
tests/reset-banco-fac.sh && NODE_PATH=... node tests/tela-menus.js                 # com o servidor 8765 no ar
```
