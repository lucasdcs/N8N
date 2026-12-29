# Painel do Bot (`painelbot`) — plugin GLPI 11

Gerencia o bot de WhatsApp da automação [`whatsapp-ixc`](../whatsapp-ixc/README.md) (n8n + WAHA) de dentro do GLPI.
Autor SCDell, GPLv3+. Requisitos: GLPI 11.0.x, PHP 8.2+ com `pdo_pgsql` (`apt install php-pgsql`).

Os dados **não** ficam no MariaDB do GLPI: o plugin lê e grava o Postgres do bot (schema `ixc`) com o usuário `painel_glpi`,
que não lê os tokens do IXC e só grava nas tabelas do painel (mensagens, histórico, perguntas, apelidos e cadastros) e, desde a 0.5.0,
no valor dos parâmetros, nos dados das bases (o token só se troca, nunca se lê) e na auditoria. Desde a 0.5.0 o painel também fala com o
**n8n** (API pública) e o **WAHA** para operar o bot: o objetivo do painel é fazer na tela o que antes era feito por linha de comando.

## O que tem

**0.6.5** — **escala (equipe) passa a valer**: no shopping com tipo "escala (equipe)", "Responde hoje" mostra a equipe cadastrada e não a planilha ESCALAS (antes seguia a planilha como o 12x36). A coluna "amanhã" fica só para os 12x36. O bot só responde igual com o WF 03 e o WF 01 do whatsapp-ixc 0.6.17. Sem mudança de banco. Testes: `tests/teste-escala-equipe.php`.

**0.6.4** — **figurinha na mensagem nova** (Mensagens > resposta automática no grupo): anexe uma imagem PNG, JPG ou WebP parada (até 5 MB) e escolha se vai **antes ou depois do texto**. O painel converte para figurinha do WhatsApp (WebP 512×512, fundo transparente, até 100 KB; precisa do `php-gd` com WebP, padrão no Debian), mostra a miniatura e a prévia na ordem certa, troca e remove; uma figurinha por mensagem, e excluir a mensagem apaga a figurinha. Fica em `ixc.mensagens_figurinha` (nova no `sql/01`; rodar de novo o `sql/01` basta, ele já dá a permissão ao `painel_glpi`). Quem envia é o WF 03 do whatsapp-ixc 0.6.13; antes dele, a resposta sai só com o texto. Sem a tabela, a tela avisa e o resto funciona como antes. Testes: `tests/teste-figurinha.php` 44, `tests/tela-figurinha.js` 37.

**0.6.3** — **contatos no item do FAC**: escolha pessoa por pessoa entre os contatos de setor e o formato (**cartão**, um só; ou **texto**, um ou mais). Excluir um contato tira-o dos itens. Precisa do `banco/06_fac_contatos.sql` do whatsapp-ixc 0.6.12; sem ele, a aba funciona como antes.

**0.6.2** — **Variáveis recolhidas** (clicar na linha expande); **paginação** com "por página" (10/25/50/100) em Variáveis, nas quatro listas do FAC e em Últimos envios; "Últimos envios" mostra os **últimos 3 meses** com a coluna **Enviado para** (número e nome, ou grupo e quem foi marcado). "Últimas respostas do FAC" passa de 60 para até 500 (3 meses). Não mexe no banco.

**0.6.1** — **Menus numerados** na aba FAC (whatsapp-ixc 0.6.8, `04_fac_menus.sql`): criar, editar, excluir e desativar menus; mensagens de gatilho, texto de abertura e opções em ordem apontando para um item ou para outro menu, com prévia da mensagem. A mesma palavra/gatilho não pode ficar em dois lugares (o painel recusa e diz onde está). Menus enviados deixam de contar como "sem envio". Parâmetro `fac_menu_min` editável. Rode de novo o `sql/02`.

**0.6.0** — **Aba FAC** (atendimento por WhatsApp no particular, workflow 07 do whatsapp-ixc 0.6.7): cadastro dos itens com **PDF e, abaixo, o texto exato que o bot envia** (com PDF o texto vira a legenda, até 1000 caracteres), palavras que acionam cada item, liga/desliga por item, **números liberados** (modo Lista) e **modo** do FAC — Desligado / Só eu / Lista / Todos (Todos pede digitar TODOS) — com limite de respostas por número por hora, mais as últimas respostas do bot. Direito novo **FAC (atendimento no WhatsApp)** (Visualizar / Editar / Excluir) no perfil; o Super-Admin recebe na atualização. O PDF vai em base64 dentro do JSON (até 5 MB; maiores pelo `scripts/fac_carregar_pdf.py` do whatsapp-ixc). Tudo grava em `ixc.painel_auditoria`. **Mexe no instalador (direito novo): Atualizar o plugin no GLPI.** Banco: o `banco/03_fac.sql` do whatsapp-ixc 0.6.7 e depois o `sql/02` desta versão (grants do FAC). Testes: `tests/teste-fac.php` (62), `tests/tela-fac.js` (38).
**0.5.2** — **Banco dos alertas** (F2a do roadmap de ações; sem mudança na tela nem nos workflows): `ixc.alertas` (regras dos avisos de chamado: Quando / Filtros / Para quem / Texto / Repetição, situação só teste / ativo / pausado) com os avisos de hoje pré-cadastrados — aberto, transferido e pedido de infra no particular **ativos**; os 6 do modo grupo (`aviso_privado = nao`) **pausados** — e `ixc.alertas_sombra` (o que o motor novo mandaria × o que o WF 01 mandou; o whatsapp-ixc 0.7.0 grava, o painel só lê). Nenhum workflow lê as tabelas ainda. Banco: `sql/01` e `sql/02` desta versão. Teste: `tests/teste-alertas-banco.sh` 23/23 (também sobre o schema real `whatsapp-ixc/banco/01+02`).

**0.5.1** — Operação: **Rodar agora** nos workflows do bot (precisa da whatsapp-ixc 0.6.5: webhook com a chave `painel_rodar_chave` do banco, que o painel lê e nunca mostra; recusa se pausado ou já rodando; o workflow ignora se a última rodada começou há pouco — trava contra aviso em dobro) e **Nova base** (só administrador do GLPI): o painel pergunta ao IXC, com o token digitado, o último evento e cria a base **inativa** a partir dele (não lê o histórico); se o IXC recusar, nada é criado. Parâmetros internos (`painel_rodar_chave`, `rodada_*`) fora da tela. Endereço do IXC aceita http (simulador). WAHA que devolve lista de sessões (simulador 0.1.1) agora funciona. Banco: `sql/01` desta versão (chave + permissão de criar base). Testes: Operação 107, tela Operação 61, Configuração 10, Editor 90, tela Mensagens 73.

**0.5.0** — **Operação** (primeira aba, F1 do roadmap de ações): **modo de envio** dos avisos e dos lembretes (NENHUM / SIMULAR / REAL; ligar REAL pede digitar REAL), **workflows do n8n** (ativo/pausado, última execução, último erro; **pausar/retomar** só os 4 do bot e as cópias [SIM], o resto fica só leitura), **sessão do WhatsApp** no WAHA, **bases do IXC** (último evento lido, editar nome/endereço/ativa/assuntos/dono; **trocar token** só administrador do GLPI) e **auditoria** de toda mudança (`ixc.painel_auditoria`). **Parâmetros editáveis** com validação por tipo (`src/Parametros.php`). Configuração ganha endereço + chave do n8n e do WAHA (chaves cifradas). Banco: rodar o `sql/01` e o `sql/02` desta versão. Testes: Operação 77, tela Operação 45 (n8n/WAHA falsos), Editor 90, tela Mensagens 73.

**0.4.2** — Variáveis: tipo **por shopping** (um valor para cada shopping + valor padrão; ex. `{holding}`: "qual a holding do jockey?" responde o do Jockey) e lista das **36 variáveis do bot** (o que traz, exemplo, em quais mensagens aparece), com descrição/exemplo editáveis, **desativar** (fica vazia em todas as mensagens do bot) e restaurar padrão (linhas `vsys.<nome>` em `ixc.mensagens`). Sem mudança no banco. Vale no WhatsApp com o whatsapp-ixc 0.6.3. Testes: Editor 90, tela 73.

**0.4.1** — aba **Variáveis**: criar, editar (valor e descrição), ativar/desativar, excluir (só se nenhuma mensagem nova usa) e histórico de variáveis de **valor fixo** para o texto das mensagens novas (`{nome}`; guardadas em `ixc.mensagens` com chave `var.<nome>`, sem mudança no banco). Frase da mensagem nova aceita **`{shopping}`** (casa com qualquer shopping, nome ou apelido; sem shopping reconhecido, o bot responde para todos) e o texto usa `{shopping}` = nome do shopping. Botões das variáveis no editor, pré-visualização com os valores e teste da frase mostrando o shopping. Vale no WhatsApp com o whatsapp-ixc 0.6.2 (entregue antes como 0.5.1). Testes: Editor 69, tela 60.

**0.4.0** — **Mensagens**: **Nova mensagem** = resposta automática no grupo quando alguém escreve uma das frases escolhidas (nome, até 10 frases, todos os grupos ou só o Recados, texto com formatação do WhatsApp; telefone vira @; prioridade sobre escala e setores; chave `resp.N` em `ixc.mensagens`); editar, **excluir** (direito novo Mensagens > Excluir, dado na atualização a quem tem Configuração > Atualizar) e **ativar/desativar qualquer mensagem** (desativada = o trecho fica vazio; mensagem inteira vazia não é enviada; tipo de aviso de chamado desativado = registrado como ignorado). Filtro "Desativadas", teste da frase e pré-visualização. `sql/01` ganha as colunas `ativo, criada_painel, frases, frases_norm, grupos, criado_por, criado_em` (e as permissões do `painel_glpi`, sem precisar rodar o `02`). Vale no WhatsApp com o whatsapp-ixc 0.5.0. Testes em `tests/` (Editor 43, tela 42, migração).

**0.3.1** — Técnicos: campo **Nome na planilha ESCALAS** (`ixc.tecnicos.nome_planilha`, coluna nova no `sql/01`): liga o nome da planilha dos 12x36 ao cadastro, para o nome editado no painel aparecer também nos 12x36 (com o whatsapp-ixc 0.4.1). Vazio = usa o nome. Coluna "Na planilha" na lista.

**0.3.0** — **cadastros editáveis**: Shoppings e escala (novo/editar/excluir: base, id do condomínio, nome, grupo do WhatsApp, técnico padrão, tipo, horários, equipe, quem marcar sem técnico e ao escalar, **apelidos**), Técnicos (novo/editar/excluir; trocar o número atualiza as marcações) e Contatos de setor (novo/editar/excluir). Pergunta padrão agora também se exclui (some da lista e o bot para de responder; volta em "Restaurar padrões"). Tabela nova `ixc.apelidos` (os apelidos valem no WhatsApp com o whatsapp-ixc 0.4.0).

**0.2.1** — catálogo de textos padrão igual ao do whatsapp-ixc 0.3.0 (ajuda dos comandos, lembretes, técnico não encontrado, linha "sem técnico").

**0.2.0** — edição em **Mensagens** (salvar com conferência das `{variáveis}`, restaurar o padrão, histórico) e nas **perguntas** de cada setor
(nova, editar, ligar/desligar, excluir as criadas no painel, religar padrões). Os textos e perguntas passam a valer no WhatsApp com o whatsapp-ixc 0.3.0.

**0.1.0** — consulta:

| Seção | Conteúdo | Área do perfil |
|---|---|---|
| Visão geral | as 4 funcionalidades (avisos de chamado, lembretes de visita, bot de escalas, sync da planilha) com modo e números de 24 h; IXCs lidos | Visão geral e últimos envios |
| Shoppings e escala | quem o bot responde hoje/amanhã, horários, tipo (fixo/12x36) | Shoppings e escala |
| Técnicos · Contatos de setor | técnicos de campo e contatos de N2/financeiro/comercial/compras/RH | Técnicos e contatos de setor |
| Mensagens | catálogo dos ~55 textos do bot, com pré-visualização WhatsApp; no título de cada setor, as perguntas que acionam a resposta e um campo para testar uma frase | Mensagens (+ Perguntas) |
| Parâmetros | `ixc.parametros` e próximos feriados | Parâmetros e conexão |
| Últimos envios | `ixc.eventos` | Visão geral e últimos envios |

Tema claro/escuro (botão só com ícone, gravado por usuário). Conexão em **Configurar > Geral > Painel do Bot**.

## Permissões (Administração > Perfis > aba Painel do Bot)

Matriz Área × **Visualizar / Editar / Excluir**: Visão geral e últimos envios (V) · Mensagens (V, E) · Perguntas (V, E, X) ·
Shoppings e escala (V, E, X) · Técnicos e contatos (V, E, X) · Operação e avisos automáticos (V = aba Operação, E = modo de envio e pausar/retomar) ·
Parâmetros e conexão (V, E = editar parâmetros e bases). Trocar o token do IXC exige também **Configuração > Atualizar** do GLPI.
Na instalação só os perfis com Configuração > Atualizar (Super-Admin) recebem tudo; os demais nascem sem acesso.

## Banco do bot (`sql/`)

1. `01-mensagens-perguntas.sql` — cria `ixc.mensagens`, `ixc.mensagens_hist`, `ixc.perguntas`, `ixc.apelidos`, (0.5.0) `ixc.painel_auditoria`, (0.5.2) `ixc.alertas` + `ixc.alertas_sombra` e (0.6.4) `ixc.mensagens_figurinha` (idempotente; não sobrescreve texto nem alerta editado).
2. `02-usuario-painel.sql` — cria/atualiza o usuário `painel_glpi` (leitura sem `empresas.auth`; grava em mensagens, perguntas, apelidos e, desde a 0.3.0, em `locais`, `escala_base`, `tecnicos` e `contatos_setor`; desde a 0.5.0 no `valor` de `parametros`, nas colunas editáveis de `empresas` — inclusive gravar `auth`, sem ler — e na auditoria; desde a 0.5.2 nos alertas (lê a sombra, não grava); desde a 0.6.0 nos itens e números liberados do FAC (lê o log, não grava); desde a 0.6.4 na figurinha das mensagens novas; nunca cria/apaga parâmetros e bases, nem mexe em eventos e no último evento lido). Rodar com `-v senha="'...'"` (rodar de novo a cada versão que mude permissões).

`catalogo-mensagens.json` é a fonte do 01; regere com `python3 sql/gerar-sql.py sql/catalogo-mensagens.json sql/01-mensagens-perguntas.sql`.

## Instalar / atualizar

```bash
cd /var/www/html/glpi/plugins
unzip -o /home/resolutto/painelbot-X.Y.Z.zip
chown -R www-data:www-data painelbot
runuser -u www-data -- php /var/www/html/glpi/bin/console plugin:install --force --username=<admin> painelbot
runuser -u www-data -- php /var/www/html/glpi/bin/console plugin:activate painelbot
runuser -u www-data -- php /var/www/html/glpi/bin/console cache:clear
systemctl restart apache2
```
