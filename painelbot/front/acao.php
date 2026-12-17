<?php

/**
 * 0.2.0 — gravações do Painel do Bot (POST JSON {acao, ...}). O core valida o CSRF (header X-Glpi-Csrf-Token).
 *
 *   mensagem_salvar      {chave, texto}        Mensagens > Editar
 *   mensagem_restaurar   {chave}               Mensagens > Editar
 *   mensagem_historico   {chave}               Mensagens > Visualizar
 *   pergunta_criar       {alvo, frase, grupos} Perguntas > Editar
 *   pergunta_editar      {id, frase, grupos}   Perguntas > Editar   (só as criadas no painel)
 *   pergunta_ligar       {id, ativo}           Perguntas > Editar
 *   pergunta_excluir     {id}                  Perguntas > Excluir  (só as criadas no painel)
 *   perguntas_restaurar  {alvo}                Perguntas > Editar   (religa as padrão desligadas e as excluídas)
 * 0.3.0 — cadastros (depois de gravar, a tela recarrega os dados):
 *   shopping_salvar      {novo, dados}         Shoppings e escala > Editar
 *   shopping_excluir     {empresa, id_condominio}  Shoppings e escala > Excluir
 *   tecnico_salvar       {novo, dados}         Técnicos e contatos > Editar
 *   tecnico_excluir      {empresa, id_func}    Técnicos e contatos > Excluir
 *   contato_salvar       {dados}               Técnicos e contatos > Editar  (dados.id = 0 cria)
 *   contato_excluir      {id}                  Técnicos e contatos > Excluir
 * 0.4.0 — mensagens:
 *   mensagem_ligar       {chave, ativo}        Mensagens > Editar   (qualquer mensagem; desativada = trecho vazio no bot)
 *   mensagem_nova        {titulo, texto, frases, grupos}         Mensagens > Editar   (resposta no grupo, chave resp.N)
 *   mensagem_editar_nova {chave, titulo, texto, frases, grupos}  Mensagens > Editar   (só as criadas no painel)
 * 0.6.4 — as duas acima aceitam figurinha {arquivo: {nome, base64} | null, remover, ordem: depois|antes} (PNG/JPG/WebP,
 *         convertida aqui para WebP 512x512; o WF 03 do whatsapp-ixc 0.6.13 envia antes ou depois do texto)
 *   mensagem_excluir     {chave}               Mensagens > Excluir  (só as criadas no painel)
 * 0.4.1 — variáveis das mensagens novas ({nome} = valor fixo; aba Variáveis, direitos de Mensagens):
 *   variavel_criar {nome, valor, descricao} · variavel_editar {nome, valor, descricao} · variavel_ligar {nome, ativo}  Mensagens > Editar
 *   variavel_excluir {nome}  Mensagens > Excluir (só se nenhuma mensagem nova usa) · variavel_historico {nome}  Mensagens > Visualizar
 * 0.4.2 — variavel_criar/editar aceitam {tipo: fixo|shopping, valores: {"EMPRESA:ID": valor}}; variáveis do bot:
 *   varbot_editar {nome, descricao, exemplo} · varbot_ligar {nome, ativo} · varbot_restaurar {nome}  Mensagens > Editar
 * 0.5.0 — operação (aba Operação; toda mudança vai para ixc.painel_auditoria):
 *   operacao_status   {}                          Operação > Visualizar  (n8n: workflows/execuções; WAHA: sessão)
 *   workflow_ligar    {id, ativo}                 Operação > Editar      (pausar/retomar; só os workflows do bot)
 *   modo_envio        {chave, valor, confirmar}   Operação > Editar      (envio / envio_lembretes; REAL pede confirmar = "REAL")
 *   parametro_salvar  {chave, valor, confirmar}   Parâmetros > Editar    (valor validado pelo tipo, ver src/Parametros.php)
 *   base_salvar       {id, dados}                 Parâmetros > Editar    (ixc.empresas, sem token)
 *   base_token        {id, token}                 Parâmetros > Editar + Configuração > Atualizar do GLPI (só grava; ninguém lê)
 *   auditoria         {alvo}                      Parâmetros > Visualizar
 * 0.5.1:
 *   workflow_rodar    {id}                        Operação > Editar      (webhook "Rodar agora (painel)" do whatsapp-ixc 0.6.5)
 *   base_criar        {dados}                     Parâmetros > Editar + Configuração > Atualizar do GLPI (nasce inativa)
 *   fac_item_salvar   {dados:{id,titulo,palavras,texto,ativo,ordem,pdf:{nome,base64},remover_pdf,formato,contatos:[id]}}  FAC > Editar
 *   fac_item_ligar    {id, ativo}                 FAC > Editar
 *   fac_item_excluir  {id}                        FAC > Excluir
 *   fac_liberar       {fone, nome}                FAC > Editar
 *   fac_liberado_remover {fone}                   FAC > Excluir
 *   fac_modo          {modo, max_hora, confirmar} FAC > Editar (TODOS pede digitar TODOS)
 *   fac_menu_salvar   {dados:{id,nome,gatilhos,texto,ativo,ordem,opcoes:[{a|m,rotulo}]}}  FAC > Editar   (0.6.1)
 *   fac_menu_ligar    {id, ativo}                 FAC > Editar
 *   fac_menu_excluir  {id}                        FAC > Excluir
 */

use GlpiPlugin\Painelbot\Bot;
use GlpiPlugin\Painelbot\Direito;
use GlpiPlugin\Painelbot\Editor;
use GlpiPlugin\Painelbot\ErroDeUso;
use GlpiPlugin\Painelbot\Fac;
use GlpiPlugin\Painelbot\Operacao;
use GlpiPlugin\Painelbot\Servicos;

header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');

$saida = static function (array $r, int $http = 200): never {
    http_response_code($http);
    echo json_encode($r, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_INVALID_UTF8_SUBSTITUTE);
    exit;
};

if (($_SERVER['REQUEST_METHOD'] ?? '') !== 'POST') {
    $saida(['ok' => false, 'erro' => 'use POST'], 405);
}
$corpo = json_decode((string) file_get_contents('php://input'), true);
if (!is_array($corpo)) {
    $saida(['ok' => false, 'erro' => 'Corpo inválido.'], 400);
}
$acao = (string) ($corpo['acao'] ?? '');

/** Direito exigido por ação: [área, bit]. */
$exige = [
    'mensagem_salvar'     => [Direito::MENSAGENS, UPDATE],
    'mensagem_restaurar'  => [Direito::MENSAGENS, UPDATE],
    'mensagem_historico'  => [Direito::MENSAGENS, READ],
    'mensagem_ligar'      => [Direito::MENSAGENS, UPDATE],
    'mensagem_nova'       => [Direito::MENSAGENS, UPDATE],
    'mensagem_editar_nova' => [Direito::MENSAGENS, UPDATE],
    'mensagem_excluir'    => [Direito::MENSAGENS, DELETE],
    'variavel_criar'      => [Direito::MENSAGENS, UPDATE],
    'variavel_editar'     => [Direito::MENSAGENS, UPDATE],
    'variavel_ligar'      => [Direito::MENSAGENS, UPDATE],
    'variavel_excluir'    => [Direito::MENSAGENS, DELETE],
    'variavel_historico'  => [Direito::MENSAGENS, READ],
    'varbot_editar'       => [Direito::MENSAGENS, UPDATE],
    'varbot_ligar'        => [Direito::MENSAGENS, UPDATE],
    'varbot_restaurar'    => [Direito::MENSAGENS, UPDATE],
    'pergunta_criar'      => [Direito::PERGUNTAS, UPDATE],
    'pergunta_editar'     => [Direito::PERGUNTAS, UPDATE],
    'pergunta_ligar'      => [Direito::PERGUNTAS, UPDATE],
    'pergunta_excluir'    => [Direito::PERGUNTAS, DELETE],
    'perguntas_restaurar' => [Direito::PERGUNTAS, UPDATE],
    'shopping_salvar'     => [Direito::ESCALA, UPDATE],
    'shopping_excluir'    => [Direito::ESCALA, DELETE],
    'tecnico_salvar'      => [Direito::CADASTROS, UPDATE],
    'tecnico_excluir'     => [Direito::CADASTROS, DELETE],
    'contato_salvar'      => [Direito::CADASTROS, UPDATE],
    'contato_excluir'     => [Direito::CADASTROS, DELETE],
    'operacao_status'     => [Direito::AVISOS, READ],
    'workflow_ligar'      => [Direito::AVISOS, UPDATE],
    'modo_envio'          => [Direito::AVISOS, UPDATE],
    'parametro_salvar'    => [Direito::CONFIG, UPDATE],
    'base_salvar'         => [Direito::CONFIG, UPDATE],
    'base_token'          => [Direito::CONFIG, UPDATE],
    'auditoria'           => [Direito::CONFIG, READ],
    'workflow_rodar'      => [Direito::AVISOS, UPDATE],
    'base_criar'          => [Direito::CONFIG, UPDATE],
    'fac_item_salvar'     => [Direito::FAC, UPDATE],
    'fac_item_ligar'      => [Direito::FAC, UPDATE],
    'fac_item_excluir'    => [Direito::FAC, DELETE],
    'fac_liberar'         => [Direito::FAC, UPDATE],
    'fac_liberado_remover' => [Direito::FAC, DELETE],
    'fac_modo'            => [Direito::FAC, UPDATE],
    'fac_menu_salvar'     => [Direito::FAC, UPDATE],
    'fac_menu_ligar'      => [Direito::FAC, UPDATE],
    'fac_menu_excluir'    => [Direito::FAC, DELETE],
];
if (!isset($exige[$acao])) {
    $saida(['ok' => false, 'erro' => 'Ação desconhecida.'], 400);
}
[$area, $bit] = $exige[$acao];
if (!Direito::pode($area, $bit)) {
    $nomes = [READ => 'Visualizar', UPDATE => 'Editar', DELETE => 'Excluir'];
    $saida(['ok' => false, 'erro' => 'Seu perfil não tem "' . Direito::AREAS[$area][0] . ' > ' . $nomes[$bit] . '" (Administração > Perfis > Painel do Bot).'], 403);
}

if (in_array($acao, ['base_token', 'base_criar'], true) && !Session::haveRight('config', UPDATE)) {   // token do IXC só para administrador do GLPI
    $saida(['ok' => false, 'erro' => ($acao === 'base_criar' ? 'Criar base' : 'Trocar o token do IXC') . ' é só para quem tem Configuração > Atualizar no GLPI (administrador).'], 403);
}

$quem = trim((string) ($_SESSION['glpifriendlyname'] ?? $_SESSION['glpiname'] ?? ''));
$quem = $quem !== '' ? $quem : ('usuário #' . Session::getLoginUserID());
session_write_close();

try {
    $ed = new Editor(new Bot(), mb_substr($quem, 0, 100));
    $id = (int) ($corpo['id'] ?? 0);
    $valores = is_array($corpo['valores'] ?? null) ? array_map('strval', $corpo['valores']) : [];   // 0.4.2
    $frases = is_array($corpo['frases'] ?? null) ? array_map('strval', array_values($corpo['frases'])) : (string) ($corpo['frases'] ?? '');
    $fig = is_array($corpo['figurinha'] ?? null) ? $corpo['figurinha'] : [];   // 0.6.4
    $r = match ($acao) {
        'mensagem_salvar'     => ['mensagem' => $ed->salvarMensagem((string) ($corpo['chave'] ?? ''), (string) ($corpo['texto'] ?? ''))],
        'mensagem_restaurar'  => ['mensagem' => $ed->restaurarMensagem((string) ($corpo['chave'] ?? ''))],
        'mensagem_historico'  => ['historico' => $ed->historico((string) ($corpo['chave'] ?? ''))],
        'mensagem_ligar'      => ['mensagem' => $ed->ligarMensagem((string) ($corpo['chave'] ?? ''), !empty($corpo['ativo']))],
        'mensagem_nova'       => ['mensagem' => $ed->criarNova((string) ($corpo['titulo'] ?? ''), (string) ($corpo['texto'] ?? ''), $frases, (string) ($corpo['grupos'] ?? 'todos'), $fig)],
        'mensagem_editar_nova' => ['mensagem' => $ed->editarNova((string) ($corpo['chave'] ?? ''), (string) ($corpo['titulo'] ?? ''), (string) ($corpo['texto'] ?? ''), $frases, (string) ($corpo['grupos'] ?? 'todos'), $fig)],
        'variavel_criar'      => ['variavel' => $ed->criarVariavel((string) ($corpo['nome'] ?? ''), (string) ($corpo['valor'] ?? ''), (string) ($corpo['descricao'] ?? ''), (string) ($corpo['tipo'] ?? 'fixo'), $valores)],
        'variavel_editar'     => ['variavel' => $ed->editarVariavel((string) ($corpo['nome'] ?? ''), (string) ($corpo['valor'] ?? ''), (string) ($corpo['descricao'] ?? ''), (string) ($corpo['tipo'] ?? 'fixo'), $valores)],
        'varbot_editar'       => ['variavel' => $ed->editarVariavelBot((string) ($corpo['nome'] ?? ''), (string) ($corpo['descricao'] ?? ''), (string) ($corpo['exemplo'] ?? ''))],
        'varbot_ligar'        => ['variavel' => $ed->ligarVariavelBot((string) ($corpo['nome'] ?? ''), !empty($corpo['ativo']))],
        'varbot_restaurar'    => ['variavel' => $ed->restaurarVariavelBot((string) ($corpo['nome'] ?? ''))],
        'variavel_ligar'      => ['variavel' => $ed->ligarVariavel((string) ($corpo['nome'] ?? ''), !empty($corpo['ativo']))],
        'variavel_excluir'    => (function () use ($ed, $corpo) { $ed->excluirVariavel((string) ($corpo['nome'] ?? '')); return ['excluida' => (string) ($corpo['nome'] ?? '')]; })(),
        'variavel_historico'  => ['historico' => $ed->historicoVariavel((string) ($corpo['nome'] ?? ''))],
        'mensagem_excluir'    => (function () use ($ed, $corpo) { $ed->excluirNova((string) ($corpo['chave'] ?? '')); return ['excluida' => (string) ($corpo['chave'] ?? '')]; })(),
        'pergunta_criar'      => ['pergunta' => $ed->criarPergunta((string) ($corpo['alvo'] ?? ''), (string) ($corpo['frase'] ?? ''), (string) ($corpo['grupos'] ?? 'todos'))],
        'pergunta_editar'     => ['pergunta' => $ed->editarPergunta($id, (string) ($corpo['frase'] ?? ''), (string) ($corpo['grupos'] ?? ''))],
        'pergunta_ligar'      => ['pergunta' => $ed->ligarPergunta($id, !empty($corpo['ativo']))],
        'pergunta_excluir'    => (function () use ($ed, $id) { $ed->excluirPergunta($id); return ['excluida' => $id]; })(),
        'perguntas_restaurar' => ['religadas' => $ed->restaurarPadroes((string) ($corpo['alvo'] ?? ''))],
        'shopping_salvar'     => ['shopping' => $ed->salvarShopping(is_array($corpo['dados'] ?? null) ? $corpo['dados'] : [], !empty($corpo['novo']))],
        'shopping_excluir'    => (function () use ($ed, $corpo) { $ed->excluirShopping((string) ($corpo['empresa'] ?? ''), (string) ($corpo['id_condominio'] ?? '')); return ['excluido' => true]; })(),
        'tecnico_salvar'      => ['tecnico' => $ed->salvarTecnico(is_array($corpo['dados'] ?? null) ? $corpo['dados'] : [], !empty($corpo['novo']))],
        'tecnico_excluir'     => ['aviso' => $ed->excluirTecnico((string) ($corpo['empresa'] ?? ''), (string) ($corpo['id_func'] ?? ''))],
        'contato_salvar'      => ['id' => $ed->salvarContato(is_array($corpo['dados'] ?? null) ? $corpo['dados'] : [])],
        'contato_excluir'     => (function () use ($ed, $id, $quem) {
            $itens = (new Fac(new Bot(), mb_substr($quem, 0, 100)))->tirarContato($id);   // 0.6.3: sai também dos itens do FAC
            $ed->excluirContato($id);
            return ['excluido' => true, 'aviso' => $itens ? ' Saiu também do item do FAC: ' . implode(', ', $itens) . '.' : ''];
        })(),
        'operacao_status'     => (function () {
            $sv = Servicos::daConfig();
            $sessao = (string) ((new Bot())->parametro('waha_session') ?? '');
            return ['n8n' => $sv->workflows(), 'waha' => $sv->waha($sessao) + ['sessao' => $sessao]];
        })(),
        'workflow_ligar'      => (function () use ($quem, $corpo) {
            $r = Servicos::daConfig()->alternar((string) ($corpo['id'] ?? ''), !empty($corpo['ativo']));
            if ($r['antes'] !== $r['depois']) {
                (new Operacao(new Bot(), mb_substr($quem, 0, 100)))->registrar($r['depois'] ? 'workflow_retomar' : 'workflow_pausar',
                    (string) ($corpo['id'] ?? '') . ' ' . $r['nome'], $r['antes'] ? 'ativo' : 'pausado', $r['depois'] ? 'ativo' : 'pausado');
            }
            return ['workflow' => $r];
        })(),
        'modo_envio'          => (function () use ($quem, $corpo) {
            $chave = (string) ($corpo['chave'] ?? '');
            if (!in_array($chave, ['envio', 'envio_lembretes'], true)) {
                throw new ErroDeUso('Modo de envio: só envio ou envio_lembretes.');
            }
            return ['parametro' => (new Operacao(new Bot(), mb_substr($quem, 0, 100)))->salvarParametro($chave, (string) ($corpo['valor'] ?? ''), (string) ($corpo['confirmar'] ?? ''))];
        })(),
        'parametro_salvar'    => ['parametro' => (new Operacao(new Bot(), mb_substr($quem, 0, 100)))->salvarParametro((string) ($corpo['chave'] ?? ''), (string) ($corpo['valor'] ?? ''), (string) ($corpo['confirmar'] ?? ''))],
        'base_salvar'         => ['base' => (new Operacao(new Bot(), mb_substr($quem, 0, 100)))->salvarBase((string) ($corpo['id'] ?? ''), is_array($corpo['dados'] ?? null) ? $corpo['dados'] : [])],
        'base_token'          => (function () use ($quem, $corpo) { (new Operacao(new Bot(), mb_substr($quem, 0, 100)))->trocarToken((string) ($corpo['id'] ?? ''), (string) ($corpo['token'] ?? '')); return ['trocado' => true]; })(),
        'workflow_rodar'      => (function () use ($quem, $corpo) {
            $bot = new Bot();
            $id = (string) ($corpo['id'] ?? '');
            $r = Servicos::daConfig()->rodar($id, (string) ($bot->parametro('painel_rodar_chave') ?? ''));
            (new Operacao($bot, mb_substr($quem, 0, 100)))->registrar('workflow_rodar', $id . ' ' . $r['nome'], null, 'pedido');
            return ['workflow' => $r];
        })(),
        'base_criar'          => (function () use ($quem, $corpo) {
            $sv = Servicos::daConfig();
            return ['base' => (new Operacao(new Bot(), mb_substr($quem, 0, 100)))->criarBase(is_array($corpo['dados'] ?? null) ? $corpo['dados'] : [],
                fn(string $url, string $auth) => $sv->ultimoEventoIxc($url, $auth))];
        })(),
        'fac_item_salvar'     => ['fac' => (new Fac(new Bot(), mb_substr($quem, 0, 100)))->salvarItem(is_array($corpo['dados'] ?? null) ? $corpo['dados'] : [])],
        'fac_item_ligar'      => (function () use ($quem, $id, $corpo) { (new Fac(new Bot(), mb_substr($quem, 0, 100)))->ligarItem($id, !empty($corpo['ativo'])); return ['id' => $id]; })(),
        'fac_item_excluir'    => (function () use ($quem, $id) {
            $f = new Fac(new Bot(), mb_substr($quem, 0, 100));
            $menus = $f->usadoEm('a', $id);   // antes de excluir: a opção sai do menu em cascata
            return ['titulo' => $f->excluirItem($id), 'aviso' => $menus ? ' Saiu também do menu: ' . implode(', ', $menus) . '.' : ''];
        })(),
        'fac_menu_salvar'     => ['menu' => (new Fac(new Bot(), mb_substr($quem, 0, 100)))->salvarMenu(is_array($corpo['dados'] ?? null) ? $corpo['dados'] : [])],
        'fac_menu_ligar'      => (function () use ($quem, $id, $corpo) { (new Fac(new Bot(), mb_substr($quem, 0, 100)))->ligarMenu($id, !empty($corpo['ativo'])); return ['id' => $id]; })(),
        'fac_menu_excluir'    => (function () use ($quem, $id) {
            $r = (new Fac(new Bot(), mb_substr($quem, 0, 100)))->excluirMenu($id);
            return ['nome' => $r['nome'], 'aviso' => $r['saiu_de'] ? ' Saiu também de: ' . implode(', ', $r['saiu_de']) . '.' : ''];
        })(),
        'fac_liberar'         => ['liberado' => (new Fac(new Bot(), mb_substr($quem, 0, 100)))->liberar((string) ($corpo['fone'] ?? ''), (string) ($corpo['nome'] ?? ''))],
        'fac_liberado_remover' => (function () use ($quem, $corpo) { (new Fac(new Bot(), mb_substr($quem, 0, 100)))->removerLiberado((string) ($corpo['fone'] ?? '')); return []; })(),
        'fac_modo'            => ['fac' => (new Fac(new Bot(), mb_substr($quem, 0, 100)))->salvarModo((string) ($corpo['modo'] ?? ''), $corpo['max_hora'] ?? 6, (string) ($corpo['confirmar'] ?? ''))],
        'auditoria'           => ['auditoria' => (new Operacao(new Bot(), mb_substr($quem, 0, 100)))->auditoria(60, (string) ($corpo['alvo'] ?? ''))],
    };
    $saida(['ok' => true] + $r);
} catch (ErroDeUso $e) {
    $saida(['ok' => false, 'erro' => $e->getMessage()], 422);
} catch (\PDOException $e) {
    if ($e->getCode() === '42501') {   // insufficient_privilege: usuário do banco com as permissões de uma versão anterior
        $saida(['ok' => false, 'erro' => 'O usuário do banco do bot ainda não pode gravar aqui. Rode de novo o painelbot/sql/02-usuario-painel.sql desta versão.'], 502);
    }
    if (in_array($e->getCode(), ['42703', '42P01'], true)) {   // coluna/tabela nova ainda não criada
        $saida(['ok' => false, 'erro' => 'Falta atualizar o banco do bot: rode de novo o painelbot/sql/01-mensagens-perguntas.sql desta versão.'], 502);
    }
    if ($e->getCode() === '23503') {   // foreign_key_violation
        $saida(['ok' => false, 'erro' => 'Não deu para gravar: o item ainda é usado em outro cadastro (' . Bot::limparErro($e->getMessage()) . ').'], 422);
    }
    Toolbox::logInFile('php-errors', 'painelbot acao ' . $acao . ': ' . Bot::limparErro($e->getMessage()) . "\n");
    $saida(['ok' => false, 'erro' => 'Erro ao gravar no banco do bot — ver files/_log/php-errors.log (painelbot).'], 500);
} catch (\RuntimeException $e) {
    $saida(['ok' => false, 'erro' => $e->getMessage()], 502);   // conexão/config
} catch (\Throwable $e) {
    Toolbox::logInFile('php-errors', 'painelbot acao ' . $acao . ': ' . $e->getMessage() . ' @ ' . $e->getFile() . ':' . $e->getLine() . "\n");
    $saida(['ok' => false, 'erro' => 'Erro interno — ver files/_log/php-errors.log (painelbot).'], 500);
}
