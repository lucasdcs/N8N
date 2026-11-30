<?php

/**
 * Plugin Orçamentos para GLPI — catálogo em JSON para a tela de montagem.
 *
 * @author  SCDell
 * @license GPLv3+
 */

use GlpiPlugin\Orcamentos\Produto;
use Symfony\Component\HttpFoundation\JsonResponse;

Session::checkRight(Produto::$rightname, READ);

$lista = [];
foreach (Produto::listar(false) as $p) {
    $lista[] = [
        'codigo'    => $p['codigo'],
        'nome'      => $p['name'],
        'descricao' => $p['descricao'],
        'unidade'   => $p['unidade'],
        'tipo'      => $p['tipo'],
        'categoria' => $p['categoria'],
        'precos'    => $p['precos'],
        'foto'      => $p['foto'],
        'foto_url'  => $p['foto_url'],
    ];
}

return new JsonResponse($lista);
