<?php

/**
 * Plugin Orçamentos para GLPI — criar, editar e gravar um orçamento.
 *
 * @author  SCDell
 * @license GPLv3+
 */

use GlpiPlugin\Orcamentos\ItemOrcamento;
use GlpiPlugin\Orcamentos\Orcamento;
use Symfony\Component\HttpFoundation\JsonResponse;

$orcamento = new Orcamento();

// Salvar (a tela manda por fetch e espera JSON)
if (isset($_POST['add']) || isset($_POST['update'])) {
    $ehAjax = isset($_SERVER['HTTP_X_REQUESTED_WITH']);
    try {
        if (isset($_POST['add'])) {
            $orcamento->check(-1, CREATE, $_POST);
            $id = $orcamento->add($_POST);
        } else {
            $orcamento->check((int) $_POST['id'], UPDATE, $_POST);
            $orcamento->update($_POST);
            $id = (int) $_POST['id'];
        }
        if ($ehAjax) {
            return new JsonResponse(['ok' => (bool) $id, 'id' => $id]);
        }
        Html::redirect(Orcamento::getFormURLWithID($id));
    } catch (\Throwable $e) {
        if ($ehAjax) {
            return new JsonResponse(['ok' => false, 'erro' => $e->getMessage()], 400);
        }
        Session::addMessageAfterRedirect(htmlescape($e->getMessage()), false, ERROR);
        Html::back();
    }
}

// Apagar (os itens saem junto, por cleanDBonPurge)
if (isset($_POST['purge'])) {
    $orcamento->check((int) $_POST['id'], PURGE, $_POST);
    $orcamento->delete(['id' => (int) $_POST['id']], true);
    Session::addMessageAfterRedirect(htmlescape(__('Orçamento apagado.', 'orcamentos')), false, INFO);
    /** @var array $CFG_GLPI */
    global $CFG_GLPI;
    Html::redirect($CFG_GLPI['root_doc'] . '/plugins/orcamentos/front/orcamento.php');
}

// Abrir o formulário (novo ou edição)
$id = (int) ($_GET['id'] ?? 0);
if ($id > 0) {
    $orcamento->check($id, READ);
} else {
    $orcamento->check(-1, CREATE);
    $orcamento->getEmpty();
}

Html::header(
    Orcamento::getTypeName(1),
    $_SERVER['PHP_SELF'],
    'management',
    Orcamento::class
);

$podeEditar = $id > 0 ? $orcamento->canUpdateItem() : $orcamento->canCreateItem();
$orcamento->mostrarFormularioMontagem($podeEditar);

Html::footer();
