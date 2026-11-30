<?php

/**
 * Plugin Orçamentos para GLPI — catálogo de produtos.
 *
 * @author  SCDell
 * @license GPLv3+
 */

use GlpiPlugin\Orcamentos\Catalogo;
use GlpiPlugin\Orcamentos\Produto;

Session::checkRight(Produto::$rightname, READ);

if (isset($_POST['sincronizar'])) {
    Session::checkRight(Produto::$rightname, CREATE);

    $r = Catalogo::sincronizar();
    if ($r['ok']) {
        Session::addMessageAfterRedirect(htmlescape(__('Catálogo atualizado.', 'orcamentos') . ' ' . Produto::resumo($r)), false, INFO);
    } else {
        Session::addMessageAfterRedirect(htmlescape(__('O catálogo não foi atualizado:', 'orcamentos') . ' ' . $r['erro']), false, ERROR);
    }
    /** @var array $CFG_GLPI */
    global $CFG_GLPI;
    Html::redirect($CFG_GLPI['root_doc'] . '/plugins/orcamentos/front/produto.php');
}

Html::header(
    Produto::getTypeName(Session::getPluralNumber()),
    $_SERVER['PHP_SELF'],
    'management',
    Produto::class
);

Produto::mostrarPagina(!empty($_GET['inativos']));

Html::footer();
