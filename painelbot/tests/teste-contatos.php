<?php
// Testes da painelbot 0.6.3: contatos no item do FAC, conectando como painel_glpi.
// Uso: tests/reset-banco-fac.sh && php tests/teste-contatos.php   |   SEM_CONTATOS=1 tests/reset-banco-fac.sh && php tests/teste-contatos.php sem
define('READ', 1); define('UPDATE', 2); define('DELETE', 4);
$sem = in_array('sem', $argv, true); $dir = dirname(__DIR__);
spl_autoload_register(function ($c) use ($dir) {
    $p = 'GlpiPlugin\\Painelbot\\';
    if (str_starts_with($c, $p)) { $f = $dir . '/src/' . substr($c, strlen($p)) . '.php'; if (is_file($f)) require $f; }
});
if (!class_exists('Session')) { class Session { public static function haveRight($a, $b) { return true; } } }
use GlpiPlugin\Painelbot\Bot; use GlpiPlugin\Painelbot\Fac; use GlpiPlugin\Painelbot\Direito; use GlpiPlugin\Painelbot\ErroDeUso; use GlpiPlugin\Painelbot\Parametros;
$cfg = ['pg_host' => getenv('PGH') ?: '/tmp/pg', 'pg_porta' => (int) (getenv('PGP') ?: 5499), 'pg_banco' => 'ixc', 'pg_usuario' => 'painel_glpi', 'pg_senha' => 'teste'];
$bot = new Bot($cfg); $fac = new Fac($bot, 'Teste GLPI');
$ok = 0; $falhas = [];
function check($n, $c, $x = '') { global $ok, $falhas; if ($c) $ok++; else { $falhas[] = $n; echo "  ✘ $n\n$x\n"; } }
function erro(callable $f) { try { $f(); return null; } catch (ErroDeUso $e) { return $e->getMessage(); } }
$pdf = fn($n = 'Manual X.pdf', $extra = 'conteudo') => ['nome' => $n, 'base64' => base64_encode("%PDF-1.4\n$extra\n%%EOF")];
$item = fn($o = []) => $o + ['id' => 0, 'titulo' => 'Roteador Novo', 'palavras' => 'rnovo, Meu-Rot', 'texto' => 'Manual do roteador novo.', 'ativo' => true, 'ordem' => 5];

use GlpiPlugin\Painelbot\Editor;
$ed = new Editor($bot, 'Teste GLPI');
$sql = fn(string $s) => $bot->pdo()->query($s);
$sql("DELETE FROM ixc.contatos_setor");
foreach ([['financeiro', 'Ana Fin', '5541988880001', 't'], ['n2', 'Beto N2', '5541988880002', 't'], ['n2', 'Caio N2', '5541988880003', 'f'], ['n2', 'Sem Fone', '', 't']] as $c) {
    $bot->pdo()->prepare('INSERT INTO ixc.contatos_setor (setor, nome, fone, ordem, ativo) VALUES (?, ?, ?, 1, ?)')->execute($c);
}
$id = fn(string $n) => (int) $sql("SELECT id FROM ixc.contatos_setor WHERE nome = '$n'")->fetchColumn();
[$ana, $beto, $caio, $semfone] = [$id('Ana Fin'), $id('Beto N2'), $id('Caio N2'), $id('Sem Fone')];
$item = fn($o = []) => $o + ['id' => 0, 'titulo' => 'Contato Fin', 'palavras' => 'contato fin', 'texto' => 'Segue o contato.', 'ativo' => true, 'ordem' => 9];
$linha = fn(int $i) => $sql("SELECT contatos::text AS c, contatos_formato AS f FROM ixc.fac_artigos WHERE id = $i")->fetch();
$um = fn(int $i) => array_values(array_filter($fac->dados()['itens'], fn($x) => $x['id'] === $i))[0];

if ($sem) {
    $d = $fac->dados();
    check('sem 06: dados abrem, contatos null', $d['instalado'] && $d['contatos'] === null && $d['itens'][0]['contatos'] === [] && $d['itens'][0]['formato'] === 'cartao');
    check('sem 06: item sem contatos salva', $fac->salvarItem($item())['novo']);
    check('sem 06: com contatos avisa o que rodar', str_contains((string) erro(fn() => $fac->salvarItem($item(['titulo' => 'X', 'palavras' => 'xxx', 'contatos' => [$ana]]))), '06_fac_contatos'));
    check('sem 06: excluir contato funciona', $fac->tirarContato($ana) === [] && erro(fn() => $ed->excluirContato($ana)) === null);
} else {
    $d = $fac->dados();
    check('dados: lista de contatos', count($d['contatos']) === 4 && is_bool($d['contatos'][0]['ativo']) && is_int($d['contatos'][0]['id']));
    $c = $fac->salvarItem($item(['formato' => 'cartao', 'contatos' => [$ana]]))['id'];
    check('cartão grava 1', $linha($c)['c'] === "[$ana]" && $linha($c)['f'] === 'cartao', json_encode($linha($c)));
    check('dados: item com ids e formato', $um($c)['contatos'] === [$ana] && $um($c)['formato'] === 'cartao');
    check('cartão recusa 2', str_contains((string) erro(fn() => $fac->salvarItem($item(['id' => $c, 'formato' => 'cartao', 'contatos' => [$ana, $beto]]))), 'um contato só'));
    check('recusa não mudou nada', $linha($c)['c'] === "[$ana]");
    $fac->salvarItem($item(['id' => $c, 'formato' => 'texto', 'contatos' => [$beto, (string) $ana, $beto, 0]]));
    check('texto: vários, na ordem, sem repetir', $um($c)['contatos'] === [$beto, $ana] && $um($c)['formato'] === 'texto', $linha($c)['c']);
    check('contato inexistente', str_contains((string) erro(fn() => $fac->salvarItem($item(['id' => $c, 'formato' => 'texto', 'contatos' => [99999]]))), 'não existe'));
    check('contato sem WhatsApp', str_contains((string) erro(fn() => $fac->salvarItem($item(['id' => $c, 'formato' => 'texto', 'contatos' => [$semfone]]))), 'sem WhatsApp'));
    $fac->salvarItem($item(['id' => $c, 'texto' => 'Outro texto.']));
    check('salvar sem o campo preserva', $um($c)['contatos'] === [$beto, $ana] && $um($c)['formato'] === 'texto');
    $aud = $sql("SELECT depois FROM ixc.painel_auditoria WHERE alvo = 'fac:$c' ORDER BY id")->fetchAll(PDO::FETCH_COLUMN);
    check('auditoria com os nomes', str_contains(implode("\n", $aud), 'contatos (texto): Beto N2, Ana Fin'), implode("\n", $aud));
    $c2 = $fac->salvarItem($item(['titulo' => 'Cartao N2', 'palavras' => 'cartao n2', 'contatos' => [$caio]]))['id'];
    check('inativo pode ser vinculado, formato padrão cartão', $um($c2)['contatos'] === [$caio] && $um($c2)['formato'] === 'cartao');
    check('tirar contato: nomes dos itens', $fac->tirarContato($beto) === ['Contato Fin']);
    check('tirar contato: resto fica', $um($c)['contatos'] === [$ana] && $um($c2)['contatos'] === [$caio]);
    check('excluir o contato depois', erro(fn() => $ed->excluirContato($beto)) === null);
    check('tirar o último deixa vazio', $fac->tirarContato($ana) === ['Contato Fin'] && $um($c)['contatos'] === []);
    check('contato sem vínculo', $fac->tirarContato($semfone) === []);
    check('esvaziar pela tela', $fac->salvarItem($item(['id' => $c2, 'titulo' => 'Cartao N2', 'palavras' => 'cartao n2', 'contatos' => []]))['id'] === $c2 && $um($c2)['contatos'] === []);
}
echo "ok: $ok falhas: " . json_encode($falhas, JSON_UNESCAPED_UNICODE) . "\n";
exit($falhas ? 1 : 0);
