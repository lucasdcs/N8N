<?php

/**
 * Plugin Orçamentos para GLPI
 *
 * @author  SCDell
 * @license GPLv3+
 */

namespace GlpiPlugin\Orcamentos;

use CommonDBTM;
use Session;
use User;

/**
 * Um orçamento (proposta comercial).
 */
class Orcamento extends CommonDBTM
{
    public static $rightname = 'plugin_orcamentos_orcamento';

    public $dohistory = true;

    public static function getTypeName($nb = 0)
    {
        return _n('Orçamento comercial', 'Orçamentos comerciais', $nb, 'orcamentos');
    }

    public static function getIcon()
    {
        return 'ti ti-file-dollar';
    }

    /**
     * O cadastro de orçamento chega no bloco 3. Até lá o menu não oferece
     * o botão "Adicionar", para não levar a uma página que ainda não existe.
     */
    public static function getForbiddenActionsForMenu()
    {
        return ['add', 'template'];
    }

    public function rawSearchOptions()
    {
        // A opção 1 padrão do GLPI é o "Nome"; aqui ela vira o número do
        // orçamento (o link para abrir), e o nome do cliente vai na opção 3.
        $tab = array_values(array_filter(
            parent::rawSearchOptions(),
            static fn (array $opcao): bool => ($opcao['id'] ?? null) != 1
        ));

        $tab[] = [
            'id'            => '1',
            'table'         => $this->getTable(),
            'field'         => 'numero',
            'name'          => __('Número', 'orcamentos'),
            'datatype'      => 'itemlink',
            'massiveaction' => false,
        ];

        $tab[] = [
            'id'            => '2',
            'table'         => $this->getTable(),
            'field'         => 'id',
            'name'          => __('ID'),
            'datatype'      => 'number',
            'massiveaction' => false,
        ];

        $tab[] = [
            'id'            => '3',
            'table'         => $this->getTable(),
            'field'         => 'name',
            'name'          => __('Cliente', 'orcamentos'),
            'datatype'      => 'string',
        ];

        $tab[] = [
            'id'            => '4',
            'table'         => $this->getTable(),
            'field'         => 'vendedor_nome',
            'name'          => __('Vendedor', 'orcamentos'),
            'datatype'      => 'string',
        ];

        $tab[] = [
            'id'            => '5',
            'table'         => User::getTable(),
            'field'         => 'name',
            'linkfield'     => 'users_id',
            'name'          => __('Usuário do vendedor', 'orcamentos'),
            'datatype'      => 'dropdown',
            'right'         => 'all',
            'massiveaction' => false,
        ];

        $tab[] = [
            'id'            => '6',
            'table'         => $this->getTable(),
            'field'         => 'total',
            'name'          => __('Total à vista', 'orcamentos'),
            'datatype'      => 'decimal',
            'massiveaction' => false,
        ];

        $tab[] = [
            'id'            => '7',
            'table'         => $this->getTable(),
            'field'         => 'total_parcelado',
            'name'          => __('Total parcelado', 'orcamentos'),
            'datatype'      => 'decimal',
            'massiveaction' => false,
        ];

        $tab[] = [
            'id'            => '8',
            'table'         => $this->getTable(),
            'field'         => 'total_mensal',
            'name'          => __('Total mensal', 'orcamentos'),
            'datatype'      => 'decimal',
            'massiveaction' => false,
        ];

        $tab[] = [
            'id'            => '9',
            'table'         => $this->getTable(),
            'field'         => 'cliente_email',
            'name'          => __('E-mail do cliente', 'orcamentos'),
            'datatype'      => 'email',
        ];

        $tab[] = [
            'id'            => '15',
            'table'         => $this->getTable(),
            'field'         => 'date_creation',
            'name'          => __('Creation date'),
            'datatype'      => 'datetime',
            'massiveaction' => false,
        ];

        $tab[] = [
            'id'            => '19',
            'table'         => $this->getTable(),
            'field'         => 'date_mod',
            'name'          => __('Last update'),
            'datatype'      => 'datetime',
            'massiveaction' => false,
        ];

        $tab[] = [
            'id'            => '80',
            'table'         => 'glpi_entities',
            'field'         => 'completename',
            'name'          => \Entity::getTypeName(1),
            'datatype'      => 'dropdown',
            'massiveaction' => false,
        ];

        return $tab;
    }

    /**
     * Próximo número no formato AAAA-NNNN, recomeçando a cada ano.
     * Conta também os orçamentos na lixeira, para nunca repetir um número.
     */
    public static function proximoNumero(?int $ano = null): string
    {
        /** @var \DBmysql $DB */
        global $DB;

        $ano = $ano ?? (int) date('Y');
        $maior = 0;
        $iterator = $DB->request([
            'SELECT' => ['numero'],
            'FROM'   => self::getTable(),
            'WHERE'  => ['numero' => ['LIKE', $ano . '-%']],
        ]);
        foreach ($iterator as $linha) {
            $partes = explode('-', (string) $linha['numero']);
            $maior  = max($maior, (int) ($partes[1] ?? 0));
        }

        return sprintf('%d-%04d', $ano, $maior + 1);
    }
}
