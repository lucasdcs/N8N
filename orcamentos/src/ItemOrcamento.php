<?php

/**
 * Plugin Orçamentos para GLPI
 *
 * @author  SCDell
 * @license GPLv3+
 */

namespace GlpiPlugin\Orcamentos;

use CommonDBChild;

/**
 * Uma linha de um orçamento. Guarda uma "fotografia" do produto no momento
 * (nome, descrição, preços), para o orçamento antigo não mudar quando a
 * planilha mudar.
 */
class ItemOrcamento extends CommonDBChild
{
    public static $itemtype = Orcamento::class;
    public static $items_id = 'plugin_orcamentos_orcamentos_id';

    /** A tabela foi criada como glpi_plugin_orcamentos_itens no bloco 1. */
    public static function getTable($classname = null)
    {
        return 'glpi_plugin_orcamentos_itens';
    }

    public $dohistory = false;

    public static function getTypeName($nb = 0)
    {
        return _n('Item', 'Itens', $nb, 'orcamentos');
    }

    /**
     * Regrava todos os itens de um orçamento já calculado.
     *
     * @param array $calc resultado de Calculo::calcular
     */
    public static function regravar(int $orcamentoId, array $calc): void
    {
        /** @var \DBmysql $DB */
        global $DB;

        $DB->delete(self::getTable(), ['plugin_orcamentos_orcamentos_id' => $orcamentoId]);

        foreach (($calc['itens'] ?? []) as $ordem => $i) {
            $DB->insert(self::getTable(), [
                'plugin_orcamentos_orcamentos_id' => $orcamentoId,
                'ordem'      => $ordem + 1,
                'codigo'     => (string) ($i['codigo'] ?? ''),
                'name'       => (string) ($i['nome'] ?? ''),
                'foto'       => (string) ($i['foto'] ?? ''),
                'descricao'  => (string) ($i['descricao'] ?? ''),
                'unidade'    => (string) ($i['unidade'] ?? ''),
                'tipo'       => (string) ($i['tipo'] ?? ''),
                'categoria'  => (string) ($i['categoria'] ?? ''),
                'precos'     => json_encode($i['precos'] ?? [], JSON_UNESCAPED_UNICODE),
                'forma'      => (string) ($i['forma'] ?? 'vista'),
                'modalidade' => (string) ($i['modalidade'] ?? ''),
                'texto'      => (string) ($i['texto'] ?? ''),
                'cobranca'   => (string) ($i['cobranca'] ?? 'vista'),
                'qtd'        => (float) ($i['qtd'] ?? 0),
                'valor'      => (float) ($i['valor'] ?? 0),
                'desconto'   => (float) ($i['desconto'] ?? 0),
                'total'      => (float) ($i['total'] ?? 0),
            ]);
        }
    }

    /**
     * Itens de um orçamento no formato que a Calculo e a tela usam.
     *
     * @return list<array<string, mixed>>
     */
    public static function doOrcamento(int $orcamentoId): array
    {
        /** @var \DBmysql $DB */
        global $DB;

        $itens = [];
        $busca = $DB->request([
            'FROM'  => self::getTable(),
            'WHERE' => ['plugin_orcamentos_orcamentos_id' => $orcamentoId],
            'ORDER' => ['ordem'],
        ]);
        foreach ($busca as $linha) {
            $itens[] = [
                'codigo'    => $linha['codigo'],
                'nome'      => $linha['name'],
                'foto'      => $linha['foto'],
                'descricao' => $linha['descricao'],
                'unidade'   => $linha['unidade'],
                'tipo'      => $linha['tipo'],
                'categoria' => $linha['categoria'],
                'precos'    => json_decode((string) $linha['precos'], true) ?: [],
                'forma'     => $linha['forma'],
                'qtd'       => (float) $linha['qtd'],
                'desconto'  => (float) $linha['desconto'],
            ];
        }
        return $itens;
    }
}
