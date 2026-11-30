<?php

/**
 * Plugin Orçamentos para GLPI — entrega as fotos do catálogo
 * (ficam fora da pasta pública do GLPI; só quem pode ver orçamentos vê).
 *
 * @author  SCDell
 * @license GPLv3+
 */

use Glpi\Exception\Http\NotFoundHttpException;
use GlpiPlugin\Orcamentos\Catalogo;
use GlpiPlugin\Orcamentos\Produto;
use Symfony\Component\HttpFoundation\BinaryFileResponse;

Session::checkRight(Produto::$rightname, READ);

$nome = (string) ($_GET['f'] ?? '');
if (!Catalogo::fotoExiste($nome)) {
    throw new NotFoundHttpException();
}

$tipos = array_flip(Catalogo::FOTO_TIPOS);

// O nome é o hash do conteúdo: o arquivo nunca muda, pode ficar em cache.
return new BinaryFileResponse(
    Catalogo::diretorioFotos() . '/' . $nome,
    200,
    [
        'Content-Type'           => $tipos[pathinfo($nome, PATHINFO_EXTENSION)],
        'Cache-Control'          => 'private, max-age=2592000, immutable',
        'X-Content-Type-Options' => 'nosniff',
    ]
);
