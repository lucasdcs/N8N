<?php

/**
 * Plugin Orçamentos para GLPI — lista de orçamentos.
 *
 * @author  SCDell
 * @license GPLv3+
 */

use GlpiPlugin\Orcamentos\Orcamento;

Session::checkRight(Orcamento::$rightname, READ);

Html::header(
    Orcamento::getTypeName(Session::getPluralNumber()),
    $_SERVER['PHP_SELF'],
    'management',
    Orcamento::class
);

Search::show(Orcamento::class);

Html::footer();
