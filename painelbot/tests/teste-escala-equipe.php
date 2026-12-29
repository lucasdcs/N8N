<?php
// Testes da painelbot 0.6.5: tipo "escala (equipe)" responde a equipe cadastrada e nunca a planilha ESCALAS.
// 12x36 e fixo continuam como antes. Conecta como painel_glpi (falta de permissão aparece como erro).
// Uso: tests/reset-banco.sh && php tests/teste-escala-equipe.php [pasta do plugin]
$dir = $argv[1] ?? dirname(__DIR__);
spl_autoload_register(function ($c) use ($dir) {
    $p = 'GlpiPlugin\\Painelbot\\';
    if (str_starts_with($c, $p)) { $f = $dir . '/src/' . substr($c, strlen($p)) . '.php'; if (is_file($f)) require $f; }
});
use GlpiPlugin\Painelbot\Bot;
$pgh = getenv('PGH') ?: '/tmp/pg'; $pgp = (int) (getenv('PGP') ?: 5499);
$cfg = ['pg_host' => $pgh, 'pg_porta' => $pgp, 'pg_banco' => 'ixc', 'pg_usuario' => 'painel_glpi', 'pg_senha' => 'teste'];
$dono = new PDO("pgsql:host=$pgh;port=$pgp;dbname=ixc", 'ixc', null, [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION]);
$ok = 0; $falhas = [];
function check($n, $c, $x = '') { global $ok, $falhas; if ($c) $ok++; else { $falhas[] = $n; echo "  ✘ $n\n$x\n"; } }

// ---------------- quem() (regra pura)
check('escala: equipe mesmo com planilha', Bot::quem('escala', 'Plantonista X', 'Tec Padrao', 'Ana (41) 99999-0000; Beto') === ['texto' => 'Ana (41) 99999-0000 / Beto', 'fonte' => 'equipe (escala do painel)']);
check('escala: sem equipe', Bot::quem('escala', 'Plantonista X', 'Tec Padrao', '') === ['texto' => '—', 'fonte' => 'sem equipe cadastrada']);
check('12x36: planilha', Bot::quem('12x36', 'Plantonista X', '', 'Ana') === ['texto' => 'Plantonista X', 'fonte' => 'planilha (escala do dia)']);
check('12x36: sem o dia = equipe', Bot::quem('12x36', '', '', 'Ana; Beto') === ['texto' => 'Ana / Beto', 'fonte' => 'escala base (planilha sem o dia)']);
check('fixo: técnico padrão', Bot::quem('fixo', 'Plantonista X', 'Tec Padrao', 'Ana') === ['texto' => 'Tec Padrao', 'fonte' => 'técnico padrão']);
check('fixo: sem técnico = equipe', Bot::quem('fixo', '', '', 'Ana') === ['texto' => 'Ana', 'fonte' => 'escala base']);

// ---------------- shoppings() no banco (o banco de teste mínimo não tem as colunas dos dias)
foreach (['seg', 'ter', 'qua', 'qui', 'sex', 'sab', 'dom'] as $d) $dono->exec("ALTER TABLE ixc.escala_base ADD COLUMN IF NOT EXISTS $d text");
$dono->exec("DELETE FROM ixc.escala_dia; DELETE FROM ixc.escala_base; DELETE FROM ixc.locais WHERE empresa = 'T'; DELETE FROM ixc.tecnicos WHERE empresa = 'T';
  INSERT INTO ixc.tecnicos (empresa, id_func, nome, fone) VALUES ('T', '9', 'Tec Padrao', '5541900000009');
  INSERT INTO ixc.locais (empresa, id_condominio, nome, tec_padrao) VALUES ('T', '1', 'Doze', NULL), ('T', '2', 'Equipe', '9'), ('T', '3', 'Fixo', '9');
  INSERT INTO ixc.escala_base (empresa, id_condominio, tipo, tecnicos, seg) VALUES ('T', '1', '12x36', 'Ana', '10:00-22:00'), ('T', '2', 'escala', 'Carla (41) 98888-0000; Davi', '10:00-22:00'), ('T', '3', 'fixo', 'Eva', NULL);
  INSERT INTO ixc.escala_dia (data, empresa, id_condominio, tecnico) VALUES
    (current_date, 'T', '1', 'Plantonista Doze'), (current_date + 1, 'T', '1', 'Amanha Doze'),
    (current_date, 'T', '2', 'Planilha Equipe'), (current_date + 1, 'T', '2', 'Planilha Equipe Amanha'),
    (current_date, 'T', '3', 'Planilha Fixo');");
$s = array_column(array_filter((new Bot($cfg))->shoppings(), fn($x) => $x['empresa'] === 'T'), null, 'nome');
check('12x36 lê a planilha', $s['Doze']['quem']['texto'] === 'Plantonista Doze' && $s['Doze']['dia_amanha'] === 'Amanha Doze', json_encode($s['Doze'], JSON_UNESCAPED_UNICODE));
check('escala (equipe) ignora a planilha', $s['Equipe']['quem'] === ['texto' => 'Carla (41) 98888-0000 / Davi', 'fonte' => 'equipe (escala do painel)'], json_encode($s['Equipe'], JSON_UNESCAPED_UNICODE));
check('escala (equipe) sem dia_hoje/dia_amanha', $s['Equipe']['dia_hoje'] === '' && $s['Equipe']['dia_amanha'] === '');
check('fixo continua no técnico padrão', $s['Fixo']['quem']['texto'] === 'Tec Padrao');
check('fixo: dia_hoje como antes (não é mostrado)', $s['Fixo']['dia_hoje'] === 'Planilha Fixo');
$dono->exec("UPDATE ixc.escala_base SET tipo = '12x36' WHERE id_condominio = '2'");
$s2 = array_column(array_filter((new Bot($cfg))->shoppings(), fn($x) => $x['empresa'] === 'T'), null, 'nome');
check('voltar para 12x36 volta a ler a planilha', $s2['Equipe']['quem']['texto'] === 'Planilha Equipe');
$dono->exec("DELETE FROM ixc.escala_dia; DELETE FROM ixc.escala_base; DELETE FROM ixc.locais WHERE empresa = 'T'; DELETE FROM ixc.tecnicos WHERE empresa = 'T';");

echo "\n$ok ok, " . count($falhas) . " falha(s)\n";
exit($falhas ? 1 : 0);
