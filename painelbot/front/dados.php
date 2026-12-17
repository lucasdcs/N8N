<?php

/**
 * JSON do Painel do Bot (GET, só leitura no Postgres `ixc`):
 *   ?acao=tudo   dados das seções que o perfil vê (seção sem Visualizar não vem)
 *   ?acao=envios&pag=1&por=25   0.6.2: uma página do histórico de envios (seção "Últimos envios")
 *   ?acao=figurinha&chave=resp.N   0.6.4: a figurinha (image/webp) de uma mensagem nova, para a prévia (seção Mensagens)
 */

use GlpiPlugin\Painelbot\Bot;
use GlpiPlugin\Painelbot\Direito;

$json = static function (array $r, int $http = 200): never {
    http_response_code($http);
    header('Content-Type: application/json; charset=utf-8');
    header('Cache-Control: no-store');
    echo json_encode($r, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_INVALID_UTF8_SUBSTITUTE);
    exit;
};

$secoes = Direito::secoes();
if ($secoes === []) {
    $json(['ok' => false, 'erro' => 'Sem acesso ao Painel do Bot.'], 403);
}
session_write_close();

try {
    $acao = (string) ($_GET['acao'] ?? 'tudo');
    if ($acao === 'envios') {
        if (!in_array('eventos', $secoes, true)) {
            $json(['ok' => false, 'erro' => 'Sem acesso aos últimos envios.'], 403);
        }
        $json((new Bot())->envios((int) ($_GET['pag'] ?? 1), (int) ($_GET['por'] ?? 0)));
    }
    if ($acao === 'figurinha') {   // 0.6.4
        if (!in_array('mensagens', $secoes, true)) {
            $json(['ok' => false, 'erro' => 'Sem acesso às mensagens.'], 403);
        }
        $webp = (new Bot())->figurinhaWebp((string) ($_GET['chave'] ?? ''));
        if ($webp === null) {
            $json(['ok' => false, 'erro' => 'Mensagem sem figurinha.'], 404);
        }
        header('Content-Type: image/webp');
        header('Content-Length: ' . strlen($webp));
        header('Cache-Control: private, max-age=86400');   // o endereço leva &v=<hash>: imagem nova = endereço novo
        header('X-Content-Type-Options: nosniff');
        echo $webp;
        exit;
    }
    if ($acao !== 'tudo') {
        $json(['ok' => false, 'erro' => 'Ação desconhecida.'], 400);
    }
    $json((new Bot())->dados($secoes));
} catch (\RuntimeException $e) {
    $json(['ok' => false, 'erro' => $e->getMessage()], 502);   // conexão/config: mensagem já pensada para a tela
} catch (\Throwable $e) {
    Toolbox::logInFile('php-errors', 'painelbot dados: ' . Bot::limparErro($e->getMessage()) . ' @ ' . $e->getFile() . ':' . $e->getLine() . "\n");
    $json(['ok' => false, 'erro' => 'Erro ao ler o banco do bot — ver files/_log/php-errors.log (painelbot).'], 500);
}
