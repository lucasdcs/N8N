<?php

/**
 * Plugin Orçamentos — teste da conta do orçamento (bloco 3).
 * Compara GlpiPlugin\Orcamentos\Calculo::calcular com os totais e valores
 * do protótipo (tela public/app.js + server.js), gravados em
 * casos-calculo-esperado.json. Roda sem GLPI:
 *   php tests/calculo.test.php
 * Autor: SCDell
 */

namespace GlpiPlugin\Orcamentos;

// Dublês mínimos do GLPI (mesma regra do Catalogo::normalizarPreco e do __).
class Catalogo
{
    public static function normalizarPreco(mixed $v): float|string|null
    {
        if (is_int($v) || is_float($v)) {
            return is_finite((float) $v) ? (float) $v : null;
        }
        return is_string($v) && trim($v) !== '' ? mb_substr(trim($v), 0, 100) : null;
    }
}
function __($s, $d = null)
{
    return $s;
}

require __DIR__ . '/../src/Calculo.php';

$casos     = json_decode(file_get_contents(__DIR__ . '/casos-calculo.json'), true);
$esperados = json_decode(file_get_contents(__DIR__ . '/casos-calculo-esperado.json'), true);

$falhas = 0;
$campos = ['cobranca', 'valor', 'total', 'forma', 'texto', 'modalidade'];

foreach ($casos as $n => $caso) {
    $caso['comPlano'] = ($caso['opcoes']['plano'] ?? 'nao') === 'sim';
    $r   = Calculo::calcular($caso);
    $esp = $esperados[$n];
    $linha = $n + 1;

    $totOk = true;
    foreach (['subtotal', 'desconto', 'total', 'parcelado', 'mensal'] as $t) {
        if (abs(($r['totais'][$t] ?? 0) - ($esp['totais'][$t] ?? 0)) > 0.001) {
            $totOk = false;
            echo "FALHA caso $linha: total '$t' " . ($r['totais'][$t] ?? 'null') . " != " . ($esp['totais'][$t] ?? 'null') . "\n";
        }
    }
    if ($totOk) {
        echo "OK    caso $linha: totais (subtotal/desconto/total/parcelado/mensal)\n";
    } else {
        $falhas++;
    }

    $itensOk = true;
    foreach ($esp['itens'] as $k => $ei) {
        $ai = $r['itens'][$k] ?? [];
        foreach ($campos as $campo) {
            $a = $ai[$campo] ?? null;
            $e = $ei[$campo] ?? null;
            $igual = is_numeric($a) && is_numeric($e) ? abs($a - $e) < 0.001 : (string) $a === (string) $e;
            if (!$igual) {
                $itensOk = false;
                echo "FALHA caso $linha item $k: '$campo' = " . var_export($a, true) . " != " . var_export($e, true) . "\n";
            }
        }
    }
    if ($itensOk) {
        echo "OK    caso $linha: " . count($esp['itens']) . " itens (valor, cobrança, forma, texto)\n";
    } else {
        $falhas++;
    }
}

echo "\n" . ($falhas === 0 ? 'TUDO IGUAL ao protótipo' : "$falhas bloco(s) com diferença") . "\n";
exit($falhas === 0 ? 0 : 1);
