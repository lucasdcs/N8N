<?php

/**
 * Plugin Orçamentos para GLPI — configuração.
 *
 * @author  SCDell
 * @license GPLv3+
 */

use GlpiPlugin\Orcamentos\Config;

Session::checkRight('config', READ);

if (isset($_POST['update'])) {
    Session::checkRight('config', UPDATE);

    [$gravar, $erros] = Config::prepararParaGravar($_POST);
    if ($gravar !== []) {
        \Config::setConfigurationValues(Config::CONTEXTO, $gravar);
    }
    if (isset($gravar['planilha_minutos'])) {
        \GlpiPlugin\Orcamentos\Produto::registrarCron((int) $gravar['planilha_minutos']);
    }
    foreach ($erros as $erro) {
        Session::addMessageAfterRedirect(htmlescape($erro), false, ERROR);
    }
    if ($erros === []) {
        Session::addMessageAfterRedirect(htmlescape(__('Configuração salva.', 'orcamentos')), false, INFO);
    }
    Html::back();
}

Html::header(Config::getTypeName(), $_SERVER['PHP_SELF'], 'config', 'plugin');
Config::mostrarFormulario();
Html::footer();
