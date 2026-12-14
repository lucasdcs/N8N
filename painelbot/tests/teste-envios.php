<?php
// 0.6.2: Bot::envios (histórico de 3 meses, paginado, com destino). Uso: tests/reset-banco.sh && php tests/teste-envios.php
require __DIR__ . '/glpi-simulado.php';
use GlpiPlugin\Painelbot\Bot;

$dono = new PDO('pgsql:host=' . (getenv('PGH') ?: '/tmp/pg') . ';port=' . (getenv('PGP') ?: 5499) . ';dbname=ixc', 'ixc');
$dono->setAttribute(PDO::ATTR_ERRMODE, PDO::ERRMODE_EXCEPTION);
$ok = 0; $falhas = [];
$check = function (string $n, bool $c) use (&$ok, &$falhas) { if ($c) { $ok++; } else { $falhas[] = $n; echo "  ✘ $n\n"; } };

$dono->exec("TRUNCATE ixc.eventos, ixc.tecnicos, ixc.contatos_setor, ixc.locais, ixc.parametros");
$dono->exec("INSERT INTO ixc.tecnicos (empresa, id_func, nome, fone) VALUES ('A', '1', 'Técnico A', '(41) 9999-90001')");
$dono->exec("INSERT INTO ixc.contatos_setor (setor, nome, fone, ativo) VALUES ('n2', 'Contato B', '5541999990002', true)");
$dono->exec("INSERT INTO ixc.locais (empresa, id_condominio, nome, grupo) VALUES ('A', '1', 'Shopping Um', '111@g.us'), ('A', '2', 'Shopping Dois', '111@g.us'), ('A', '3', 'Shopping Tres', '111@g.us')");
$dono->exec("INSERT INTO ixc.parametros (chave, valor) VALUES ('grupo_automacao', '222@g.us')");
$ins = $dono->prepare('INSERT INTO ixc.eventos (ts, empresa, grupo, mentioned, status, motivo, texto, protocolo) VALUES (now() - ?::interval, ?, ?, ?::text[], ?, ?, ?, ?)');
$ev = fn(string $ha, ?string $g, string $st = 'ok', ?string $mot = null, string $m = '{}', string $prot = '') => $ins->execute([$ha, 'A', $g, $m, $st, $mot, 'texto', $prot]);
$ev('1 minute', '554199990001@c.us', 'ok', null, '{}', 'P1');
$ev('2 minutes', '5541999990002@c.us', 'ok', 'SIMULADO', '{}', 'P2');
$ev('3 minutes', '111@g.us', 'ok', null, '{5541999990001@c.us,5541988880000}', 'P3');
$ev('4 minutes', '222@g.us', 'falha', 'HTTP 500', '{}', 'P4');
$ev('5 minutes', null, 'ignorado', 'sem tecnico', '{}', 'P5');
$ev('6 minutes', '999@g.us', 'ok', null, '{}', 'P6');
for ($i = 7; $i <= 33; $i++) { $ev("$i days", '5541977770000@c.us', 'ok', null, '{}', "P$i"); }
$ev('89 days', '5541977770000@c.us', 'ok', null, '{}', 'VELHO-OK');
$ev('100 days', '5541977770000@c.us', 'ok', null, '{}', 'FORA');

$b = new Bot();
$r = $b->envios(1, 10);
$check('total só dos 3 meses', $r['total'] === 34);
$check('10 na página, mais novo primeiro', count($r['itens']) === 10 && $r['itens'][0]['protocolo'] === 'P1');
$x = $r['itens'];
$check('número com nome do técnico (com/sem 9º dígito)', $x[0]['para'] === ['tipo' => 'numero', 'fone' => '554199990001', 'nome' => 'Técnico A']);
$check('número com nome do contato', $x[1]['para']['nome'] === 'Contato B' && $x[1]['motivo'] === 'SIMULADO');
$check('grupo de shoppings', $x[2]['para']['tipo'] === 'grupo' && $x[2]['para']['nome'] === 'Shopping Dois, Shopping Tres +1');
$check('marcados do grupo', count($x[2]['marcados']) === 2 && $x[2]['marcados'][0]['nome'] === 'Técnico A' && $x[2]['marcados'][1]['nome'] === '');
$check('grupo de automação', $x[3]['para']['nome'] === 'Grupo de automação');
$check('ignorado: não enviado a ninguém', $x[4]['para'] === null);
$check('grupo desconhecido mostra o id', $x[5]['para']['nome'] === 'Grupo 999@g.us');
$check('não devolve o campo interno', !array_key_exists('destino', $x[0]));
$u = $b->envios(4, 10);
$check('última página com 4', count($u['itens']) === 4 && $u['itens'][3]['protocolo'] === 'VELHO-OK');
$check('página além do fim volta para a última', $b->envios(99, 10)['pag'] === 4);
$check('página 0 vira 1', $b->envios(0, 25)['pag'] === 1 && count($b->envios(0, 25)['itens']) === 25);
$check('"por página" inválido vira 10', $b->envios(1, 100000)['por'] === 10);
$dono->exec('TRUNCATE ixc.eventos');
$v = $b->envios(3, 10);
$check('sem envios', $v['total'] === 0 && $v['pag'] === 1 && $v['itens'] === []);
echo "ok: $ok falhas: " . json_encode($falhas, JSON_UNESCAPED_UNICODE) . "\n";
exit($falhas ? 1 : 0);
