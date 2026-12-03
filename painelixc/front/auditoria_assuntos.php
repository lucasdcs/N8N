<?php

/**
 * 0.17.0 — Leitura (GET) dos assuntos da Auditoria por base, para o workflow "Painel IXC - Auditoria" do n8n.
 * Sem sessão do GLPI (stateless + no_check no setup.php); a autenticação é o token do n8n, igual ao ingest.php.
 *
 * Resposta: { "ok": true, "versao": "0.17.0",
 *             "bases": { "<codigo>": { "auditoria": [ids], "ativacao": [ids], "ativacao_tipos": { "<id>": "<nome>" } } } }
 */

use GlpiPlugin\Painelixc\AuditoriaAssunto;
use GlpiPlugin\Painelixc\Config;

/** @var \DBmysql $DB */
global $DB;

$responder = static function (int $codigo, array $dados): never {
    http_response_code($codigo);
    header('Content-Type: application/json; charset=utf-8');
    header('Cache-Control: no-store');
    echo json_encode($dados, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_INVALID_UTF8_SUBSTITUTE);
    exit;
};

if (($_SERVER['REQUEST_METHOD'] ?? '') !== 'GET') {
    $responder(405, ['ok' => false, 'erro' => 'use GET']);
}

try {
    if (!Config::tokenDoN8nValido()) {
        $responder(401, ['ok' => false, 'erro' => 'token inválido']);
    }
    if (!AuditoriaAssunto::existe($DB)) {
        $responder(503, ['ok' => false, 'erro' => 'tabela de assuntos não existe: rode plugin:install --force e plugin:activate']);
    }
    $responder(200, ['ok' => true, 'versao' => PLUGIN_PAINELIXC_VERSION, 'bases' => AuditoriaAssunto::paraN8n($DB)]);
} catch (\Throwable $e) {
    $msg = 'painelixc auditoria_assuntos: ' . $e->getMessage() . ' @ ' . $e->getFile() . ':' . $e->getLine();
    Toolbox::logInFile('php-errors', $msg . "\n");
    error_log('[' . $msg . ']');
    $responder(500, ['ok' => false, 'erro' => 'erro interno — ver files/_log/php-errors.log: ' . mb_substr($e->getMessage(), 0, 200)]);
}
