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
use UserEmail;
use Entity;
use Ticket;
use Glpi\Application\View\TemplateRenderer;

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
        return ['template'];
    }

    /** O botão "Adicionar" do menu abre a tela de montagem. */
    public static function getAdditionalMenuLinks()
    {
        return [];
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
            'datatype'      => 'specific',
            'searchtype'    => ['equals', 'notequals'],
            'additionalfields' => [],
            'massiveaction' => false,
        ];

        $tab[] = [
            'id'            => '7',
            'table'         => $this->getTable(),
            'field'         => 'total_parcelado',
            'name'          => __('Total parcelado', 'orcamentos'),
            'datatype'      => 'specific',
            'massiveaction' => false,
        ];

        $tab[] = [
            'id'            => '8',
            'table'         => $this->getTable(),
            'field'         => 'total_mensal',
            'name'          => __('Total mensal', 'orcamentos'),
            'datatype'      => 'specific',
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
    /** Mostra os totais em reais (R$ 1.234,56) na lista. */
    public static function getSpecificValueToDisplay($field, $values, array $options = [])
    {
        if (in_array($field, ['total', 'total_parcelado', 'total_mensal'], true)) {
            $v = is_array($values) ? ($values[$field] ?? 0) : $values;
            return 'R$ ' . number_format((float) $v, 2, ',', '.');
        }
        return parent::getSpecificValueToDisplay($field, $values, $options);
    }

    public function post_getEmpty()
    {
        $cfg = Config::valores();
        $this->fields['validade_dias'] = (int) $cfg['validade_dias'];
        $this->fields['pagamento']     = $cfg['pagamento'];
        $this->fields['prazo_entrega'] = $cfg['prazo_entrega'];
        $this->fields['observacoes']   = $cfg['observacoes'];
        $this->fields['com_plano']     = 0;
        $this->fields['desconto_tipo'] = '%';
    }

    public function prepareInputForAdd($input)
    {
        if (empty($input['numero'])) {
            $input['numero'] = self::proximoNumero();
        }
        // Vendedor = usuário logado (cópia do nome/e-mail para o PDF futuro).
        if (!isset($input['users_id'])) {
            $input['users_id'] = (int) Session::getLoginUserID();
        }
        $input = $this->preencherVendedor($input);
        $input = $this->calcularParaGravar($input);
        return $input;
    }

    public function prepareInputForUpdate($input)
    {
        $input = $this->calcularParaGravar($input);
        return $input;
    }

    /**
     * Copia nome, telefone e e-mail do usuário vendedor para o orçamento,
     * se ainda não vieram no formulário.
     *
     * @param array $input
     * @return array
     */
    protected function preencherVendedor(array $input): array
    {
        $uid = (int) ($input['users_id'] ?? 0);
        if ($uid > 0 && empty($input['vendedor_nome'])) {
            $user = new User();
            if ($user->getFromDB($uid)) {
                $input['vendedor_nome']     = ($input['vendedor_nome'] ?? '')     ?: $user->getFriendlyName();
                $input['vendedor_email']    = ($input['vendedor_email'] ?? '')    ?: (string) UserEmail::getDefaultForUser($uid);
                $input['vendedor_telefone'] = ($input['vendedor_telefone'] ?? '') ?: (string) ($user->fields['phone'] ?? '');
            }
        }
        return $input;
    }

    /**
     * Calcula os totais a partir dos itens enviados (campo _itens, JSON da tela)
     * e guarda tudo no $input. Os itens em si são gravados depois, em post_*,
     * quando já existe o id do orçamento.
     *
     * @param array $input
     * @return array
     */
    protected function calcularParaGravar(array $input): array
    {
        if (!array_key_exists('_itens', $input)) {
            return $input; // gravação que não mexe nos itens (ex.: vínculo com chamado)
        }

        $itens = json_decode((string) $input['_itens'], true);
        $calc  = Calculo::calcular([
            'comPlano'      => !empty($input['com_plano']),
            'descontoGeral' => [
                'tipo'  => ($input['desconto_tipo'] ?? '%') === 'R$' ? 'R$' : '%',
                'valor' => Calculo::num($input['desconto_valor'] ?? 0),
            ],
            'itens'         => is_array($itens) ? $itens : [],
        ]);

        $t = $calc['totais'];
        $input['com_plano']      = $calc['comPlano'] ? 1 : 0;
        $input['desconto_tipo']  = $calc['descontoGeral']['tipo'];
        $input['desconto_valor'] = $calc['descontoGeral']['valor'];
        $input['subtotal']       = $t['subtotal'];
        $input['desconto']       = $t['desconto'];
        $input['total']          = $t['total'];
        $input['total_parcelado'] = $t['parcelado'];
        $input['total_mensal']   = $t['mensal'];

        // guarda o resultado para o post_* gravar os itens
        $this->calcPronto = $calc;
        return $input;
    }

    /** @var array|null resultado do cálculo, passado de prepare* para post_* */
    protected $calcPronto = null;

    public function post_addItem()
    {
        if ($this->calcPronto !== null) {
            ItemOrcamento::regravar((int) $this->getID(), $this->calcPronto);
        }
    }

    public function post_updateItem($history = true)
    {
        if ($this->calcPronto !== null) {
            ItemOrcamento::regravar((int) $this->getID(), $this->calcPronto);
        }
    }

    public function cleanDBonPurge()
    {
        (new ItemOrcamento())->deleteByCriteria(
            ['plugin_orcamentos_orcamentos_id' => $this->getID()],
            true
        );
    }

    /**
     * Mostra a tela de montagem (catálogo + itens + cliente + totais).
     */
    public function mostrarFormularioMontagem(bool $podeEditar): void
    {
        $id = (int) $this->getID();
        $itens = $id > 0 ? ItemOrcamento::doOrcamento($id) : [];

        $entidade = Entity::dropdown([
            'value'   => $this->fields['entities_id'] ?? $_SESSION['glpiactive_entity'] ?? 0,
            'name'    => 'entities_id',
            'display' => false,
            'width'   => '100%',
        ]);
        $chamado = Ticket::dropdown([
            'value'     => $this->fields['tickets_id'] ?? 0,
            'name'      => 'tickets_id',
            'display'   => false,
            'width'     => '100%',
            'condition' => [],
            'comments'  => false,
        ]);

        TemplateRenderer::getInstance()->display('@orcamentos/orcamento.html.twig', [
            'orcamento'       => $this->fields,
            'itens_json'      => json_encode($itens, JSON_UNESCAPED_UNICODE),
            'pode_editar'     => $podeEditar,
            'entity_dropdown' => $entidade,
            'ticket_dropdown' => $chamado,
            'versao'          => PLUGIN_ORCAMENTOS_VERSION,
            'rotulo_entidade' => Entity::getTypeName(1),
        ]);
    }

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
