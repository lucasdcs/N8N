<?php
// Testes da painelbot 0.6.4 (figurinha da mensagem nova): Figurinha (conversão) + Editor/Bot contra o Postgres de teste, como painel_glpi.
// Uso: tests/reset-banco.sh && php tests/teste-figurinha.php [pasta do plugin] [socket/host] [porta]
define('READ', 1); define('UPDATE', 2); define('DELETE', 4);
$dir = $argv[1] ?? dirname(__DIR__);
spl_autoload_register(function ($c) use ($dir) {
    $p = 'GlpiPlugin\\Painelbot\\';
    if (str_starts_with($c, $p)) { $f = $dir . '/src/' . substr($c, strlen($p)) . '.php'; if (is_file($f)) require $f; }
});
if (!class_exists('Session')) { class Session { public static function haveRight($a, $b) { return true; } } }
use GlpiPlugin\Painelbot\Bot; use GlpiPlugin\Painelbot\Editor; use GlpiPlugin\Painelbot\ErroDeUso; use GlpiPlugin\Painelbot\Figurinha;
$host = $argv[2] ?? (getenv('PGH') ?: '/tmp/pg'); $porta = (int) ($argv[3] ?? (getenv('PGP') ?: 5499));
$cfg = ['pg_host' => $host, 'pg_porta' => $porta, 'pg_banco' => 'ixc', 'pg_usuario' => 'painel_glpi', 'pg_senha' => 'teste'];
$bot = new Bot($cfg); $ed = new Editor($bot, 'Teste GLPI');
$ok = 0; $falhas = [];
function check($n, $c, $x = '') { global $ok, $falhas; if ($c) $ok++; else { $falhas[] = $n; echo "  ✘ $n\n$x\n"; } }
function erro(callable $f) { try { $f(); return null; } catch (ErroDeUso $e) { return $e->getMessage(); } }
function img(string $tipo, int $w, int $h, bool $ruido = false): string {
    $i = imagecreatetruecolor($w, $h);
    imagealphablending($i, false); imagesavealpha($i, true);
    imagefill($i, 0, 0, imagecolorallocatealpha($i, 0, 0, 0, 127));
    imagefilledellipse($i, intdiv($w, 2), intdiv($h, 2), intdiv($w * 2, 3), intdiv($h * 2, 3), imagecolorallocatealpha($i, 230, 60, 30, 0));
    if ($ruido) for ($y = 0; $y < $h; $y++) for ($x = 0; $x < $w; $x++) imagesetpixel($i, $x, $y, mt_rand(0, 0xFFFFFF));
    ob_start();
    match ($tipo) { 'png' => imagepng($i), 'jpg' => imagejpeg($i, null, 90), 'webp' => imagewebp($i, null, 90) };
    return (string) ob_get_clean();
}
$arq = fn(string $bin, string $nome) => ['nome' => $nome, 'base64' => base64_encode($bin)];
$tam = function (string $webp) { $i = getimagesizefromstring($webp); return $i ? [$i[0], $i[1], $i[2]] : null; };
$m = fn($k) => array_values(array_filter($bot->mensagens()['itens'], fn($x) => $x['chave'] === $k))[0] ?? null;
$alfa = function (string $webp, int $x, int $y) { $i = imagecreatefromstring($webp); return (imagecolorat($i, $x, $y) >> 24) & 0x7F; };

// --- conversão (regras puras)
check('GD com WebP', Figurinha::suportado());
$w = Figurinha::converter(img('png', 800, 400));
check('PNG 800x400 -> WebP 512x512', $tam($w) === [512, 512, IMAGETYPE_WEBP], json_encode($tam($w)));
check('… até 100 KB', strlen($w) <= Figurinha::MAX_WEBP);
check('… faixa de cima transparente (imagem inteira, centralizada)', $alfa($w, 256, 10) === 127 && $alfa($w, 256, 256) === 0);
$w = Figurinha::converter(img('jpg', 300, 600));
check('JPG 300x600 -> 512x512', $tam($w) === [512, 512, IMAGETYPE_WEBP]);
check('… laterais transparentes', $alfa($w, 5, 256) === 127);
$w = Figurinha::converter(img('webp', 64, 64));
check('WebP pequeno (64) é ampliado para 512', $tam($w) === [512, 512, IMAGETYPE_WEBP]);
$w = Figurinha::converter(img('png', 1600, 1600, true));
check('foto com muito detalhe: comprime até caber em 100 KB', strlen($w) <= Figurinha::MAX_WEBP && $tam($w)[0] === 512, (string) strlen($w));
check('texto não é imagem', str_contains((string) erro(fn() => Figurinha::converter('isto nao e imagem')), 'PNG, JPG ou WebP'));
check('GIF recusado', str_contains((string) erro(fn() => Figurinha::converter(base64_decode('R0lGODlhAQABAIAAAP///wAAACH5BAEAAAAALAAAAAABAAEAAAICRAEAOw=='))), 'PNG, JPG ou WebP'));
$anim = 'RIFF' . pack('V', 30) . 'WEBPVP8X' . pack('V', 10) . str_repeat("\0", 10) . 'ANIM' . pack('V', 6) . str_repeat("\0", 6);
check('WebP animado recusado', str_contains((string) erro(fn() => Figurinha::converter($anim)), 'animada'));
check('base64 inválido', str_contains((string) erro(fn() => Figurinha::ler(['nome' => 'a.png', 'base64' => '###'])), 'corrompida'));
check('sem arquivo', str_contains((string) erro(fn() => Figurinha::ler(null)), 'não recebida'));
check('maior que 5 MB', str_contains((string) erro(fn() => Figurinha::ler(['nome' => 'g.png', 'base64' => str_repeat('A', 7100000)])), '5 MB'));
check('nome limpo', Figurinha::nome('C:\\fotos\\Bom <dia>.png') === 'Bom _dia_.png' && Figurinha::nome('') === 'figurinha');
check('ordem: só depois|antes', Figurinha::ordem('antes') === 'antes' && Figurinha::ordem('x') === 'depois' && Figurinha::ordem(null) === 'depois');

// --- banco (painel_glpi)
$d = $bot->mensagens();
check('tabela instalada e PHP com WebP', $d['figurinhas'] === true && $d['figurinha_suportada'] === true);
check('mensagens do bot com figurinha = null', !array_filter($d['itens'], fn($x) => $x['figurinha'] !== null));
$n1 = $ed->criarNova('Bom dia (figurinha)', 'Bom dia, pessoal!', 'bom dia bot', 'todos', ['arquivo' => $arq(img('png', 700, 700), 'sol.png'), 'ordem' => 'antes']);
check('criar com figurinha', $n1['figurinha'] && $n1['figurinha']['ordem'] === 'antes' && $n1['figurinha']['nome'] === 'sol.png' && $n1['figurinha']['bytes'] > 0 && $n1['figurinha']['atualizado_por'] === 'Teste GLPI', json_encode($n1['figurinha']));
check('… v (hash) para a prévia', preg_match('/^[0-9a-f]{12}$/', (string) $n1['figurinha']['v']) === 1);
$webp = $bot->figurinhaWebp($n1['chave']);
check('figurinhaWebp devolve o WebP 512x512', $webp !== null && $tam($webp) === [512, 512, IMAGETYPE_WEBP]);
check('figurinhaWebp de mensagem sem figurinha = null', $bot->figurinhaWebp('escala.cabecalho') === null && $bot->figurinhaWebp('resp.999') === null);
check('lista: a nova traz a figurinha', ($m($n1['chave'])['figurinha']['ordem'] ?? '') === 'antes');
check('histórico: figurinha incluída', str_contains((string) $ed->historico($n1['chave'])[0]['depois'], 'figurinha incluída: sol.png, antes do texto'), json_encode($ed->historico($n1['chave']), JSON_UNESCAPED_UNICODE));
$n2 = $ed->criarNova('Sem figurinha', 'Texto só.', 'texto so bot', 'todos', ['arquivo' => null, 'remover' => false, 'ordem' => 'depois']);
check('criar sem figurinha', $n2['figurinha'] === null);
check('erro na imagem não cria a mensagem', str_contains((string) erro(fn() => $ed->criarNova('Ruim', 'x y', 'imagem ruim bot', 'todos', ['arquivo' => $arq('xx', 'a.png')])), 'PNG')
    && !array_filter($bot->mensagens()['itens'], fn($x) => $x['titulo'] === 'Ruim'));
// editar: só a ordem
$v0 = $n1['figurinha']['v'];
$e = $ed->editarNova($n1['chave'], 'Bom dia (figurinha)', 'Bom dia, pessoal!', 'bom dia bot', 'todos', ['arquivo' => null, 'remover' => false, 'ordem' => 'depois']);
check('mudar só a ordem', $e['figurinha']['ordem'] === 'depois' && $e['figurinha']['v'] === $v0);
check('… histórico da ordem', $ed->historico($n1['chave'])[0]['depois'] === '(figurinha depois do texto)');
$nh = count($ed->historico($n1['chave']));
$e = $ed->editarNova($n1['chave'], 'Bom dia (figurinha)', 'Bom dia, pessoal!', 'bom dia bot', 'todos', ['arquivo' => null, 'remover' => false, 'ordem' => 'depois']);
check('salvar igual não suja o histórico', count($ed->historico($n1['chave'])) === $nh);
$e = $ed->editarNova($n1['chave'], 'Bom dia (figurinha)', 'Bom dia, pessoal!', 'bom dia bot', 'todos');
check('editar sem o campo figurinha (tela antiga) mantém', $e['figurinha']['ordem'] === 'depois' && $e['figurinha']['v'] === $v0);
// trocar
$e = $ed->editarNova($n1['chave'], 'Bom dia (figurinha)', 'Bom dia, pessoal!', 'bom dia bot', 'todos', ['arquivo' => $arq(img('jpg', 400, 200), 'lua.jpg')]);
check('trocar a imagem (sem ordem = mantém a atual)', $e['figurinha']['nome'] === 'lua.jpg' && $e['figurinha']['v'] !== $v0 && $e['figurinha']['ordem'] === 'depois');
check('… histórico "trocada"', str_contains((string) $ed->historico($n1['chave'])[0]['depois'], 'figurinha trocada: lua.jpg'));
// remover
$e = $ed->editarNova($n1['chave'], 'Bom dia (figurinha)', 'Bom dia, pessoal!', 'bom dia bot', 'todos', ['arquivo' => null, 'remover' => true, 'ordem' => 'depois']);
check('remover', $e['figurinha'] === null && $bot->figurinhaWebp($n1['chave']) === null);
check('… histórico "removida"', $ed->historico($n1['chave'])[0]['depois'] === '(figurinha removida)');
$e = $ed->editarNova($n1['chave'], 'Bom dia (figurinha)', 'Bom dia, pessoal!', 'bom dia bot', 'todos', ['remover' => true]);
check('remover de novo (já sem) não suja', $e['figurinha'] === null && $ed->historico($n1['chave'])[0]['depois'] === '(figurinha removida)' && $ed->historico($n1['chave'])[1]['depois'] !== '(figurinha removida)');
$e = $ed->editarNova($n1['chave'], 'Bom dia (figurinha)', 'Bom dia, pessoal!', 'bom dia bot', 'todos', ['arquivo' => $arq(img('webp', 512, 512), 'pronta.webp'), 'remover' => true, 'ordem' => 'antes']);
check('arquivo novo + remover marcado = vale o arquivo', $e['figurinha'] && $e['figurinha']['ordem'] === 'antes');
// excluir a mensagem leva a figurinha
$ed->excluirNova($n1['chave']);
$pdoDono = new PDO((str_starts_with($host, '/') ? "pgsql:host=$host" : "pgsql:host=$host") . ";port=$porta;dbname=ixc", 'ixc', '', [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION]);
check('excluir a mensagem apaga a figurinha', (int) $pdoDono->query("SELECT count(*) FROM ixc.mensagens_figurinha WHERE chave = '{$n1['chave']}'")->fetchColumn() === 0);
// o que o WF 03 lê (mesma consulta do nó "Figurinha: Buscar")
$n3 = $ed->criarNova('Figurinha WF', 'Oi', 'figurinha wf teste', 'todos', ['arquivo' => $arq(img('png', 100, 100), 'x.png'), 'ordem' => 'antes']);
$r = $pdoDono->prepare("SELECT ordem, replace(encode(webp, 'base64'), E'\\n', '') AS b64 FROM ixc.mensagens_figurinha WHERE chave = ?");
$r->execute([$n3['chave']]); $row = $r->fetch(PDO::FETCH_ASSOC);
check('consulta do WF 03: base64 numa linha só, WebP', $row && $row['ordem'] === 'antes' && !str_contains($row['b64'], "\n") && str_starts_with(base64_decode($row['b64']), 'RIFF'));
// restrições do banco
check('banco recusa ordem inválida', (function () use ($bot, $n3) { try { $bot->pdo()->prepare("UPDATE ixc.mensagens_figurinha SET ordem = 'meio' WHERE chave = ?")->execute([$n3['chave']]); return false; } catch (\PDOException $e) { return $e->getCode() === '23514'; } })());
check('banco recusa figurinha de mensagem que não existe', (function () use ($bot) { try { $bot->pdo()->prepare("INSERT INTO ixc.mensagens_figurinha (chave, webp) VALUES ('resp.999', '\\x52494646000000005745425056503820')")->execute(); return false; } catch (\PDOException $e) { return $e->getCode() === '23503'; } })());

// --- banco sem a tabela (sql/01 da 0.6.4 não rodou)
$pdoDono->exec('DROP TABLE ixc.mensagens_figurinha');
$bot2 = new Bot($cfg); $ed2 = new Editor($bot2, 'Teste GLPI');
$d2 = $bot2->mensagens();
check('sem a tabela: lista funciona, figurinhas = false', $d2['figurinhas'] === false && count($d2['itens']) > 0 && !array_filter($d2['itens'], fn($x) => $x['figurinha'] !== null));
check('sem a tabela: criar com figurinha pede o sql/01', str_contains((string) erro(fn() => $ed2->criarNova('X fig', 'x', 'sem tabela fig', 'todos', ['arquivo' => $arq(img('png', 50, 50), 'a.png')])), 'sql/01'));
$e = $ed2->editarNova($n3['chave'], 'Figurinha WF', 'Oi editado', 'figurinha wf teste', 'todos', ['arquivo' => null, 'remover' => false, 'ordem' => 'antes']);
check('sem a tabela: editar só o texto funciona (tela nova)', $e['texto_padrao'] === 'Oi editado');
check('sem a tabela: figurinhaWebp = null', $bot2->figurinhaWebp($n3['chave']) === null);

echo 'ok: ' . $ok . ' falhas: ' . json_encode($falhas, JSON_UNESCAPED_UNICODE) . "\n";
exit($falhas ? 1 : 0);
