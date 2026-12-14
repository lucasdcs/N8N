<?php
// Testes da painelbot 0.6.1 (menus do FAC), conectando como painel_glpi.
// Uso: tests/reset-banco-fac.sh && php tests/teste-menus.php   |   SEM_MENUS=1 tests/reset-banco-fac.sh && php tests/teste-menus.php sem
define('READ', 1); define('UPDATE', 2); define('DELETE', 4);
$dir = dirname(__DIR__);
spl_autoload_register(function ($c) use ($dir) {
    $p = 'GlpiPlugin\\Painelbot\\';
    if (str_starts_with($c, $p)) { $f = $dir . '/src/' . substr($c, strlen($p)) . '.php'; if (is_file($f)) require $f; }
});
if (!class_exists('Session')) { class Session { public static function haveRight($a, $b) { return true; } } }
use GlpiPlugin\Painelbot\Bot; use GlpiPlugin\Painelbot\Fac; use GlpiPlugin\Painelbot\ErroDeUso; use GlpiPlugin\Painelbot\Parametros;
$bot = new Bot(['pg_host' => getenv('PGH') ?: '/tmp/pg', 'pg_porta' => (int) (getenv('PGP') ?: 5499), 'pg_banco' => 'ixc', 'pg_usuario' => 'painel_glpi', 'pg_senha' => 'teste']);
$fac = new Fac($bot, 'Teste GLPI');
$ok = 0; $falhas = [];
function check($n, $c, $x = '') { global $ok, $falhas; if ($c) $ok++; else { $falhas[] = $n; echo "  ✘ $n\n$x\n"; } }
function erro(callable $f) { try { $f(); return ''; } catch (ErroDeUso $e) { return $e->getMessage(); } }
function fim() { global $ok, $falhas; echo "ok: $ok falhas: " . json_encode($falhas, JSON_UNESCAPED_UNICODE) . "\n"; exit($falhas ? 1 : 0); }
$um = fn(string $q) => $bot->pdo()->query($q)->fetchColumn();
$item = fn($o = []) => $o + ['id' => 0, 'titulo' => 'Roteador Novo', 'palavras' => 'rnovo', 'texto' => 'Manual.', 'ativo' => true, 'ordem' => 9];

if (($argv[1] ?? '') === 'sem') {   // 04_fac_menus.sql ainda não rodou: o resto do FAC continua funcionando
    $d = $fac->dados();
    check('instalado sem menus', $d['instalado'] === true && $d['menus'] === null && count($d['itens']) === 3);
    $id = $fac->salvarItem($item())['id'];
    check('item grava sem as tabelas de menus', $id > 0);
    check('usadoEm vazio', $fac->usadoEm('a', $id) === []);
    check('excluir item', $fac->excluirItem($id) === 'Roteador Novo');
    check('menu recusado com o que rodar', str_contains(erro(fn() => $fac->salvarMenu(['nome' => 'x', 'texto' => 'y', 'opcoes' => [['a' => 1]]])), '04_fac_menus.sql'));
    fim();
}

$ids = []; foreach ($fac->dados()['itens'] as $i) { $ids[$i['titulo']] = $i['id']; }
[$tp, $hw, $onu] = [$ids['TP-Link AC20'], $ids['Huawei AX2S'], $ids['ONU DM986-416 AX30']];
$menu = fn($o = []) => $o + ['id' => 0, 'nome' => 'Roteadores', 'gatilhos' => 'roteador, meu roteador', 'texto' => "🤖 FAC: Qual roteador?", 'ativo' => true, 'ordem' => 2,
    'opcoes' => [['a' => $hw], ['a' => $tp, 'rotulo' => 'TP-Link']]];

$d = $fac->dados();
check('menu inicial lido', count($d['menus']) === 1 && $d['menus'][0]['nome'] === 'Equipamentos' && count($d['menus'][0]['gatilhos']) === 18 && count($d['menus'][0]['opcoes']) === 3);
$eq = $d['menus'][0];
check('salvar o menu inicial sem mudar nada passa (18 gatilhos)', erro(fn() => $fac->salvarMenu(['gatilhos' => $eq['gatilhos']] + $eq)) === '');

// --- criar
$r = $fac->salvarMenu($menu());
$id = $r['id'];
check('criar menu', $r['novo'] && $id > 0);
$m = array_values(array_filter($fac->dados()['menus'], fn($x) => $x['id'] === $id))[0];
check('gatilhos e opções na ordem', $m['gatilhos'] === ['roteador', 'meu roteador'] && $m['opcoes'] === [['a' => $hw, 'm' => null, 'rotulo' => ''], ['a' => $tp, 'm' => null, 'rotulo' => 'TP-Link']], json_encode($m));
check('gatilhos_norm', $um("SELECT gatilhos_norm::text FROM ixc.fac_menus WHERE id=$id") === '{roteador,"meu roteador"}');
check('autor', $um("SELECT criado_por FROM ixc.fac_menus WHERE id=$id") === 'Teste GLPI');
check('auditoria da criação', str_contains((string) $um("SELECT depois FROM ixc.painel_auditoria WHERE alvo='fac-menu:$id' ORDER BY id DESC LIMIT 1"), '1 Huawei AX2S · 2 TP-Link'));

// --- editar: troca a ordem
$fac->salvarMenu($menu(['id' => $id, 'opcoes' => [['a' => $tp], ['a' => $hw], ['a' => $onu]]]));
check('editar substitui as opções', $um("SELECT string_agg(artigo_id::text, ',' ORDER BY ordem) FROM ixc.fac_opcoes WHERE menu_id=$id") === "$tp,$hw,$onu");

// --- recusas
check('sem nome', str_contains(erro(fn() => $fac->salvarMenu($menu(['nome' => '  ']))), 'Nome do menu'));
check('nome repetido', str_contains(erro(fn() => $fac->salvarMenu($menu(['nome' => 'roteadores', 'gatilhos' => 'outro']))), 'Já existe um menu'));
check('gatilho de outro menu', str_contains(erro(fn() => $fac->salvarMenu($menu(['nome' => 'B', 'gatilhos' => 'Como Configurar']))), 'já é gatilho do menu "Equipamentos"'));
check('gatilho igual a palavra de item', str_contains(erro(fn() => $fac->salvarMenu($menu(['nome' => 'B', 'gatilhos' => 'TP-Link']))), 'já é palavra do item "TP-Link AC20"'));
check('gatilho contendo palavra de item', str_contains(erro(fn() => $fac->salvarMenu($menu(['nome' => 'B', 'gatilhos' => 'roteador huawei']))), 'nunca abriria o menu'));
check('gatilho curto', str_contains(erro(fn() => $fac->salvarMenu($menu(['nome' => 'B', 'gatilhos' => 'ab']))), 'Gatilho "ab" curto'));
check('gatilhos demais', str_contains(erro(fn() => $fac->salvarMenu($menu(['nome' => 'B', 'gatilhos' => array_map(fn($i) => "gatilho$i", range(1, 31))]))), 'No máximo 30'));
check('sem abertura', str_contains(erro(fn() => $fac->salvarMenu($menu(['nome' => 'B', 'gatilhos' => '', 'texto' => ' ']))), 'abertura'));
check('sem opções', str_contains(erro(fn() => $fac->salvarMenu($menu(['nome' => 'B', 'gatilhos' => '', 'opcoes' => []]))), 'pelo menos uma opção'));
check('opção sem destino', str_contains(erro(fn() => $fac->salvarMenu($menu(['nome' => 'B', 'gatilhos' => '', 'opcoes' => [['rotulo' => 'x']]]))), 'Opção 1'));
check('opção com dois destinos', str_contains(erro(fn() => $fac->salvarMenu($menu(['nome' => 'B', 'gatilhos' => '', 'opcoes' => [['a' => $hw, 'm' => $id]]]))), 'Opção 1'));
check('opção repetida', str_contains(erro(fn() => $fac->salvarMenu($menu(['nome' => 'B', 'gatilhos' => '', 'opcoes' => [['a' => $hw], ['a' => $hw]]]))), 'duas vezes'));
check('item inexistente', str_contains(erro(fn() => $fac->salvarMenu($menu(['nome' => 'B', 'gatilhos' => '', 'opcoes' => [['a' => 999]]]))), 'não existe mais'));
check('menu abrindo ele mesmo', str_contains(erro(fn() => $fac->salvarMenu($menu(['id' => $id, 'opcoes' => [['m' => $id]]]))), 'ele mesmo'));
check('rótulo longo', str_contains(erro(fn() => $fac->salvarMenu($menu(['id' => $id, 'opcoes' => [['a' => $hw, 'rotulo' => str_repeat('x', 61)]]]))), '60 caracteres'));
check('menu inexistente', str_contains(erro(fn() => $fac->salvarMenu($menu(['id' => 999]))), 'não encontrado'));
check('nada foi gravado pelas recusas', (int) $um('SELECT count(*) FROM ixc.fac_menus') === 2 && (int) $um("SELECT count(*) FROM ixc.fac_opcoes WHERE menu_id=$id") === 3);

// --- item não pode pegar palavra de menu
check('item com gatilho de menu', str_contains(erro(fn() => $fac->salvarItem($item(['palavras' => 'Roteador']))), 'já é gatilho do menu "Roteadores"'));
check('item com palavra de dentro de um gatilho', str_contains(erro(fn() => $fac->salvarItem($item(['palavras' => 'como']))), 'aparece dentro do gatilho'));
check('item com palavra mais específica que o gatilho passa', erro(fn() => $fac->salvarItem($item(['palavras' => 'configurar switch']))) === '');

// --- submenu e menu sem gatilho
$sub = $fac->salvarMenu($menu(['nome' => 'Onu', 'gatilhos' => '', 'texto' => 'Qual ONU?', 'opcoes' => [['a' => $onu]]]))['id'];
$pai = $fac->salvarMenu($menu(['nome' => 'Tudo', 'gatilhos' => 'equipamentos', 'opcoes' => [['m' => $sub, 'rotulo' => 'ONUs'], ['m' => $id]]]))['id'];
check('submenu gravado', $um("SELECT submenu_id FROM ixc.fac_opcoes WHERE menu_id=$pai ORDER BY ordem LIMIT 1") == $sub);
check('usadoEm menu', $fac->usadoEm('m', $sub) === ['Tudo']);
check('usadoEm item', in_array('Onu', $fac->usadoEm('a', $onu), true));

// --- ligar / desligar
$fac->ligarMenu($sub, false);
check('desativar', $um("SELECT ativo::int FROM ixc.fac_menus WHERE id=$sub") == 0);
$fac->ligarMenu($sub, false);
$fac->ligarMenu($sub, true);
check('reativar', $um("SELECT ativo::int FROM ixc.fac_menus WHERE id=$sub") == 1);

// --- excluir
$x = $fac->excluirMenu($sub);
check('excluir informa de onde saiu', $x === ['nome' => 'Onu', 'saiu_de' => ['Tudo']], json_encode($x));
check('opção saiu em cascata', (int) $um("SELECT count(*) FROM ixc.fac_opcoes WHERE menu_id=$pai") === 1);
check('excluir de novo', str_contains(erro(fn() => $fac->excluirMenu($sub)), 'não encontrado'));
check('auditoria da exclusão', $um("SELECT depois FROM ixc.painel_auditoria WHERE alvo='fac-menu:$sub' ORDER BY id DESC LIMIT 1") === '(excluído)');

// --- resumo do cartão (PEND-B47) e parâmetro
$dono = new PDO('pgsql:host=' . (getenv('PGH') ?: '/tmp/pg') . ';port=' . (getenv('PGP') ?: 5499) . ';dbname=ixc', 'ixc');
$dono->exec("INSERT INTO ixc.fac_log (fone, status) VALUES ('5541999990000','enviado'), ('5541999990000','menu'), ('5541999990000','menu'), ('5541999990000','limite')");
$d = $fac->dados();
check('menu não conta como sem envio', $d['enviados24'] === 1 && $d['menus24'] === 2 && $d['outros24'] === 1, json_encode([$d['enviados24'], $d['menus24'], $d['outros24']]));
check('parâmetro fac_menu_min', Parametros::tipo('fac_menu_min') === 'int' && Parametros::validar('fac_menu_min', '15') === '15' && erro(fn() => Parametros::validar('fac_menu_min', '0')) !== '');
check('painel não lê a sessão do bot', (function () use ($bot) { try { $bot->pdo()->query('SELECT 1 FROM ixc.fac_sessao'); return false; } catch (\PDOException $e) { return $e->getCode() === '42501'; } })());
fim();
