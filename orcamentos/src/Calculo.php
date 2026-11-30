<?php

/**
 * Plugin Orçamentos para GLPI
 *
 * @author  SCDell
 * @license GPLv3+
 */

namespace GlpiPlugin\Orcamentos;

/**
 * A conta do orçamento, portada do protótipo (public/app.js: precoBase,
 * aplicarPreco; server.js: calcular). Sem estado e sem banco, para o
 * teste comparar com os mesmos números do protótipo.
 *
 * As 4 colunas da planilha e a forma escolhida:
 *   - "À vista"               -> semPlano (sem plano) ou comPlano (com plano)
 *   - "Parcelado 6x"          -> parcelado
 *   - "Locação + Plano Basic" -> locacao (só com plano); cobrança mensal
 * Célula vazia = a forma não existe para o item.
 * Texto (ex.: "Incluso no plano") = entra com R$ 0,00 e mostra o texto.
 */
class Calculo
{
    /** Formas de pagamento (chave => rótulo). */
    public const FORMAS = [
        'vista'     => 'À vista',
        'parcelado' => 'Parcelado 6x',
        'locacao'   => 'Locação + Plano Basic',
    ];

    public static function num(mixed $v): float
    {
        return is_numeric($v) ? (float) $v : 0.0;
    }

    public static function arred(float $n): float
    {
        return round($n, 2);
    }

    /** Preço da coluna correspondente à forma, ou null se a célula estiver vazia. */
    public static function precoBase(array $precos, string $forma, bool $comPlano): float|string|null
    {
        return match ($forma) {
            'vista'     => $comPlano ? ($precos['comPlano'] ?? null) : ($precos['semPlano'] ?? null),
            'parcelado' => $precos['parcelado'] ?? null,
            'locacao'   => $comPlano ? ($precos['locacao'] ?? null) : null,
            default     => null,
        };
    }

    public static function temPreco(float|string|null $v): bool
    {
        return $v !== null && $v !== '';
    }

    /**
     * Formas que existem para o item, dado se o orçamento é com plano.
     *
     * @return list<string>
     */
    public static function formasDisponiveis(array $precos, bool $comPlano): array
    {
        $out = [];
        foreach (array_keys(self::FORMAS) as $forma) {
            if (self::temPreco(self::precoBase($precos, $forma, $comPlano))) {
                $out[] = $forma;
            }
        }
        return $out;
    }

    /**
     * Resolve a forma de um item: aplica o preço, define a cobrança
     * (vista | parcelado | mensal) e avisa quando a forma pedida não existe.
     * Porta de aplicarPreco() do protótipo.
     *
     * @param array $item  item com precos, forma, qtd, desconto
     * @return array        item com valor, texto, cobranca, modalidade, aviso
     */
    public static function aplicarPreco(array $item, bool $comPlano): array
    {
        $precos = is_array($item['precos'] ?? null) ? $item['precos'] : [];
        $forma  = (string) ($item['forma'] ?? '');
        $disp   = self::formasDisponiveis($precos, $comPlano);
        $item['aviso'] = '';

        if ($disp === []) {
            $item['forma']      = 'vista';
            $item['valor']      = 0.0;
            $item['texto']      = '';
            $item['cobranca']   = 'vista';
            $item['modalidade'] = self::FORMAS['vista'];
            $item['aviso']      = sprintf(
                __('Sem preço para cliente %s na planilha', 'orcamentos'),
                $comPlano ? __('com plano mensal', 'orcamentos') : __('sem plano mensal', 'orcamentos')
            );
            return $item;
        }

        if (!in_array($forma, $disp, true)) {
            if ($forma !== '' && isset(self::FORMAS[$forma])) {
                $item['aviso'] = sprintf(
                    __('"%1$s" não existe para este item — trocado para %2$s', 'orcamentos'),
                    self::FORMAS[$forma],
                    self::FORMAS[$disp[0]]
                );
            }
            $forma = $disp[0];
        }

        $v = self::precoBase($precos, $forma, $comPlano);
        $item['forma']      = $forma;
        $item['valor']      = is_int($v) || is_float($v) ? (float) $v : 0.0;
        $item['texto']      = is_int($v) || is_float($v) ? '' : (string) $v;
        $item['cobranca']   = $forma === 'locacao' ? 'mensal' : $forma;
        $item['modalidade'] = self::FORMAS[$forma];
        return $item;
    }

    /**
     * Calcula um orçamento inteiro. Porta de calcular() do protótipo.
     * Entrada: ['comPlano'=>bool, 'descontoGeral'=>['tipo'=>'%'|'R$','valor'=>n], 'itens'=>[...]].
     * Cada item: codigo, nome, foto, descricao, unidade, tipo, categoria,
     *            precos{semPlano,comPlano,parcelado,locacao}, forma, qtd, desconto.
     *
     * @return array itens (resolvidos, com total) + totais{subtotal,desconto,total,parcelado,mensal}
     */
    public static function calcular(array $orc): array
    {
        $comPlano = !empty($orc['comPlano']);
        $itens    = [];

        foreach (($orc['itens'] ?? []) as $bruto) {
            $qtd      = max(0.0, self::num($bruto['qtd'] ?? 0));
            $desconto = min(100.0, max(0.0, self::num($bruto['desconto'] ?? 0)));
            $precos   = is_array($bruto['precos'] ?? null) ? $bruto['precos'] : [];

            $item = self::aplicarPreco([
                'precos' => [
                    'semPlano'  => Catalogo::normalizarPreco($precos['semPlano'] ?? null),
                    'comPlano'  => Catalogo::normalizarPreco($precos['comPlano'] ?? null),
                    'parcelado' => Catalogo::normalizarPreco($precos['parcelado'] ?? null),
                    'locacao'   => Catalogo::normalizarPreco($precos['locacao'] ?? null),
                ],
                'forma'  => (string) ($bruto['forma'] ?? 'vista'),
            ], $comPlano);

            $item['codigo']    = (string) ($bruto['codigo'] ?? '');
            $item['nome']      = (string) ($bruto['nome'] ?? '');
            $item['foto']      = (string) ($bruto['foto'] ?? '');
            $item['descricao'] = (string) ($bruto['descricao'] ?? '');
            $item['unidade']   = (string) ($bruto['unidade'] ?? '');
            $item['tipo']      = (string) ($bruto['tipo'] ?? '');
            $item['categoria'] = (string) ($bruto['categoria'] ?? '');
            $item['qtd']       = $qtd;
            $item['desconto']  = $desconto;
            $item['total']     = self::arred($qtd * $item['valor'] * (1 - $desconto / 100));

            $itens[] = $item;
        }

        $soma = static function (string $cobranca) use ($itens): float {
            $s = 0.0;
            foreach ($itens as $i) {
                if ($i['cobranca'] === $cobranca) {
                    $s += $i['total'];
                }
            }
            return self::arred($s);
        };

        $subtotal = $soma('vista');

        $dg    = is_array($orc['descontoGeral'] ?? null) ? $orc['descontoGeral'] : [];
        $tipo  = (($dg['tipo'] ?? '%') === 'R$') ? 'R$' : '%';
        $valor = max(0.0, self::num($dg['valor'] ?? 0));
        // O desconto geral vale só para o pagamento à vista.
        $valorDesconto = self::arred(min($subtotal, $tipo === '%' ? $subtotal * $valor / 100 : $valor));

        return [
            'comPlano'      => $comPlano,
            'itens'         => $itens,
            'descontoGeral' => ['tipo' => $tipo, 'valor' => $valor],
            'totais'        => [
                'subtotal'  => $subtotal,
                'desconto'  => $valorDesconto,
                'total'     => self::arred($subtotal - $valorDesconto),
                'parcelado' => $soma('parcelado'),
                'mensal'    => $soma('mensal'),
            ],
        ];
    }
}
