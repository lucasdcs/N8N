<?php

/**
 * Plugin Orçamentos para GLPI
 *
 * @author  SCDell
 * @license GPLv3+
 */

namespace GlpiPlugin\Orcamentos;

use CommonGLPI;
use Html;
use Profile;
use Session;

/**
 * Aba "Orçamentos" na tela de perfil (Administração > Perfis),
 * onde se liberam os direitos de ver, criar, alterar e apagar orçamentos.
 * Grava pelo formulário padrão de perfil do GLPI.
 */
class ProfileRights extends CommonGLPI
{
    public static $rightname = 'profile';

    public static function getTypeName($nb = 0)
    {
        return Orcamento::getTypeName(Session::getPluralNumber());
    }

    public function getTabNameForItem(CommonGLPI $item, $withtemplate = 0)
    {
        if ($item instanceof Profile && $item->getID() > 0 && Session::haveRight('profile', READ)) {
            return self::createTabEntry(self::getTypeName(), 0, $item::getType(), Orcamento::getIcon());
        }
        return '';
    }

    public static function displayTabContentForItem(CommonGLPI $item, $tabnum = 1, $withtemplate = 0)
    {
        if (!$item instanceof Profile) {
            return false;
        }
        self::mostrarDireitos($item);
        return true;
    }

    /**
     * Matriz de direitos do plugin para um perfil.
     */
    public static function mostrarDireitos(Profile $perfil): void
    {
        $podeEditar = Session::haveRight('profile', UPDATE) && $perfil->canUpdateItem();

        echo "<div class='spaced'>";
        if ($podeEditar) {
            echo "<form method='post' action='" . htmlescape(Profile::getFormURL()) . "'>";
        }

        $perfil->displayRightsChoiceMatrix(
            [
                [
                    'itemtype' => Orcamento::class,
                    'label'    => Orcamento::getTypeName(Session::getPluralNumber()),
                    'field'    => Orcamento::$rightname,
                ],
            ],
            [
                'canedit' => $podeEditar,
                'title'   => __('Orçamentos comerciais', 'orcamentos'),
            ]
        );

        if ($podeEditar) {
            echo "<div class='text-center'>";
            echo Html::hidden('id', ['value' => $perfil->getID()]);
            echo Html::submit(_sx('button', 'Save'), ['name' => 'update']);
            echo '</div>';
            Html::closeForm();
        }
        echo '</div>';
    }
}
