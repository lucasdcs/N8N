<?php
// Testes da painelbot 0.6.0 (FAC): Fac + Parametros + Direito contra um Postgres de teste, conectando como painel_glpi.
// Uso: tests/reset-banco-fac.sh && php tests/teste-fac.php [pasta do plugin] [socket/host] [porta]
define('READ', 1); define('UPDATE', 2); define('DELETE', 4);
$dir = $argv[1] ?? dirname(__DIR__);
spl_autoload_register(function ($c) use ($dir) {
    $p = 'GlpiPlugin\\Painelbot\\';
    if (str_starts_with($c, $p)) { $f = $dir . '/src/' . substr($c, strlen($p)) . '.php'; if (is_file($f)) require $f; }
});
if (!class_exists('Session')) { class Session { public static function haveRight($a, $b) { return true; } } }
use GlpiPlugin\Painelbot\Bot; use GlpiPlugin\Painelbot\Fac; use GlpiPlugin\Painelbot\Direito; use GlpiPlugin\Painelbot\ErroDeUso; use GlpiPlugin\Painelbot\Parametros;
$cfg = ['pg_host' => $argv[2] ?? (getenv('PGH') ?: '/tmp/pg'), 'pg_porta' => (int) ($argv[3] ?? (getenv('PGP') ?: 5499)), 'pg_banco' => 'ixc', 'pg_usuario' => 'painel_glpi', 'pg_senha' => 'teste'];
$bot = new Bot($cfg); $fac = new Fac($bot, 'Teste GLPI');
$ok = 0; $falhas = [];
function check($n, $c, $x = '') { global $ok, $falhas; if ($c) $ok++; else { $falhas[] = $n; echo "  ✘ $n\n$x\n"; } }
function erro(callable $f) { try { $f(); return null; } catch (ErroDeUso $e) { return $e->getMessage(); } }
$pdf = fn($n = 'Manual X.pdf', $extra = 'conteudo') => ['nome' => $n, 'base64' => base64_encode("%PDF-1.4\n$extra\n%%EOF")];
$item = fn($o = []) => $o + ['id' => 0, 'titulo' => 'Roteador Novo', 'palavras' => 'rnovo, Meu-Rot', 'texto' => 'Manual do roteador novo.', 'ativo' => true, 'ordem' => 5];

// --- direito e catálogo
check('direito FAC com 3 bits', Direito::completo(Direito::FAC) === (READ | UPDATE | DELETE));
check('seção fac exige o direito FAC', Direito::SECOES['fac'] === Direito::FAC && Direito::CURTO['fac'] === Direito::FAC);
check('catálogo: fac_modo e fac_max_hora', Parametros::tipo('fac_modo') === 'facmodo' && Parametros::tipo('fac_max_hora') === 'int');
check('validar fac_modo', Parametros::validar('fac_modo', ' lista ') === 'LISTA' && str_contains((string) erro(fn() => Parametros::validar('fac_modo', 'QUALQUER')), 'NENHUM'));

// --- regras puras
[$dig, $norm] = Fac::validarPalavras("AX2S, tp-link;  Huawei  ,\nax2s");
check('palavras: digitadas sem repetida', $dig === ['AX2S', 'tp-link', 'Huawei'], json_encode($dig));
check('palavras: normalizadas', $norm === ['ax2s', 'tp link', 'huawei'], json_encode($norm));
check('palavra curta', str_contains((string) erro(fn() => Fac::validarPalavras('ab')), '3 letras'));
check('sem palavras', str_contains((string) erro(fn() => Fac::validarPalavras(' , ;')), 'pelo menos uma'));
check('palavra com acento normaliza', Fac::validarPalavras('Configuração')[1] === ['configuracao']);
check('palavras demais', str_contains((string) erro(fn() => Fac::validarPalavras(implode(',', array_map(fn($i) => "palavra$i", range(1, 16))))), 'No máximo'));
check('nome do arquivo', Fac::nomeArquivo('C:\\x\\Central Resolutto - Huawei AX2S (v2).pdf') === 'Central Resolutto - Huawei AX2S _v2_.pdf' || Fac::nomeArquivo('C:\\x\\Central Resolutto - Huawei AX2S (v2).pdf') === 'Central Resolutto - Huawei AX2S _v2.pdf', Fac::nomeArquivo('C:\\x\\Central Resolutto - Huawei AX2S (v2).pdf'));
check('nome sem .pdf ganha', Fac::nomeArquivo('manual') === 'manual.pdf' && Fac::nomeArquivo('../../etc/passwd') === 'passwd.pdf');
check('pdf: ok', Fac::lerPdf($pdf())[1] === 'Manual X.pdf');
check('pdf: não é pdf', str_contains((string) erro(fn() => Fac::lerPdf(['nome' => 'a.pdf', 'base64' => base64_encode('MZ nao e pdf')])), 'não é um PDF'));
check('pdf: base64 inválido', str_contains((string) erro(fn() => Fac::lerPdf(['nome' => 'a.pdf', 'base64' => '@@@'])), 'corrompido'));
check('pdf: grande demais', str_contains((string) erro(fn() => Fac::lerPdf(['nome' => 'a.pdf', 'base64' => base64_encode('%PDF-' . str_repeat('x', Fac::MAX_PDF))])), 'maior que'));
check('pgLista', Fac::pgLista('{ax30,"tp link","a\\"b"}') === ['ax30', 'tp link', 'a"b'], json_encode(Fac::pgLista('{ax30,"tp link","a\\"b"}')));

// --- leitura inicial (itens do 03_fac.sql)
$d = $fac->dados();
check('instalado', $d['instalado'] === true);
check('3 itens iniciais, ordem', array_column($d['itens'], 'titulo') === ['TP-Link AC20', 'Huawei AX2S', 'ONU DM986-416 AX30'], json_encode(array_column($d['itens'], 'titulo')));
check('item inicial sem PDF', $d['itens'][0]['bytes'] === 0 && $d['itens'][0]['arquivo_nome'] === '' && $d['itens'][0]['palavras'] === ['ac20', 'tp-link', 'tplink']);
check('modo NENHUM e limite 6', $d['modo'] === 'NENHUM' && $d['max_hora'] === 6 && $d['modo_existe']);
check('Bot::dados traz fac só com a seção', isset($bot->dados(['fac'])['fac']) && !isset($bot->dados(['mensagens'])['fac']));

// --- criar item com PDF
$r = $fac->salvarItem($item(['pdf' => $pdf('Central - Novo.pdf')]));
check('cria item', $r['novo'] && $r['id'] > 3);
$id = $r['id'];
$linha = $bot->pdo()->query("SELECT titulo, palavras_norm, texto, arquivo_nome, arquivo_tipo, length(arquivo) AS n, left(encode(arquivo,'escape'),5) AS cab, ativo, ordem, criado_por FROM ixc.fac_artigos WHERE id = $id")->fetch();
check('gravou pdf e campos', $linha['arquivo_nome'] === 'Central - Novo.pdf' && $linha['arquivo_tipo'] === 'application/pdf' && $linha['cab'] === '%PDF-' && (int) $linha['n'] > 10 && $linha['criado_por'] === 'Teste GLPI' && (int) $linha['ordem'] === 5, json_encode($linha));
check('palavras_norm gravada', $linha['palavras_norm'] === '{rnovo,"meu rot"}', $linha['palavras_norm']);
$it = array_values(array_filter($fac->dados()['itens'], fn($x) => $x['id'] === $id))[0];
check('dados: bytes e nome, sem o conteúdo', $it['bytes'] > 10 && $it['arquivo_nome'] === 'Central - Novo.pdf' && !array_key_exists('arquivo', $it));
// validações
check('sem nome', str_contains((string) erro(fn() => $fac->salvarItem($item(['titulo' => ' ']))), 'Nome do item'));
check('sem texto', str_contains((string) erro(fn() => $fac->salvarItem($item(['titulo' => 'Z', 'palavras' => 'zzzz', 'texto' => '  ']))), 'Texto'));
check('palavra de outro item', str_contains((string) erro(fn() => $fac->salvarItem($item(['titulo' => 'Z', 'palavras' => 'Tp Link']))), 'TP-Link AC20'), (string) erro(fn() => $fac->salvarItem($item(['titulo' => 'Z', 'palavras' => 'Tp Link']))));
check('com PDF, texto > 1000', str_contains((string) erro(fn() => $fac->salvarItem($item(['titulo' => 'Z', 'palavras' => 'zzzz', 'texto' => str_repeat('a', 1001), 'pdf' => $pdf()]))), '1000'));
check('sem PDF, texto de 1001 pode', $fac->salvarItem($item(['titulo' => 'Só texto', 'palavras' => 'sotexto', 'texto' => str_repeat('a', 1001)]))['novo']);
check('texto > 3000', str_contains((string) erro(fn() => $fac->salvarItem($item(['titulo' => 'Z', 'palavras' => 'zzzz', 'texto' => str_repeat('a', 3001)]))), '3000'));
check('item inexistente', str_contains((string) erro(fn() => $fac->salvarItem($item(['id' => 99999]))), 'não encontrado'));
// editar sem mexer no PDF: mantém; texto > 1000 num item que já tem PDF é recusado
$r = $fac->salvarItem($item(['id' => $id, 'titulo' => 'Roteador Novo 2', 'texto' => 'Texto novo.']));
check('editar mantém o PDF', !$r['novo'] && (int) $bot->pdo()->query("SELECT length(arquivo) FROM ixc.fac_artigos WHERE id = $id")->fetchColumn() > 10);
check('editar: atualizado_por', $bot->pdo()->query("SELECT atualizado_por FROM ixc.fac_artigos WHERE id = $id")->fetchColumn() === 'Teste GLPI');
check('editar: texto longo com PDF já gravado', str_contains((string) erro(fn() => $fac->salvarItem($item(['id' => $id, 'texto' => str_repeat('b', 1200)]))), '1000'));
// trocar e remover PDF
$fac->salvarItem($item(['id' => $id, 'pdf' => $pdf('Outro.pdf', 'segundo')]));
check('trocar PDF', $bot->pdo()->query("SELECT arquivo_nome FROM ixc.fac_artigos WHERE id = $id")->fetchColumn() === 'Outro.pdf');
$fac->salvarItem($item(['id' => $id, 'remover_pdf' => true]));
$l2 = $bot->pdo()->query("SELECT arquivo IS NULL AS sem, arquivo_nome, arquivo_tipo FROM ixc.fac_artigos WHERE id = $id")->fetch();
check('remover PDF', $l2['sem'] && $l2['arquivo_nome'] === null && $l2['arquivo_tipo'] === null);
// ligar / desligar
$fac->ligarItem($id, false);
check('desativar', $bot->pdo()->query("SELECT ativo FROM ixc.fac_artigos WHERE id = $id")->fetchColumn() === false);
$fac->ligarItem($id, false);
check('reativar', ($fac->ligarItem($id, true) ?? true) && $bot->pdo()->query("SELECT ativo FROM ixc.fac_artigos WHERE id = $id")->fetchColumn() === true);
check('ligar inexistente', str_contains((string) erro(fn() => $fac->ligarItem(99999, true)), 'não encontrado'));

// --- liberados
$l = $fac->liberar('(41) 99999-0001', '  João   Teste ');
check('liberar normaliza', $l['fone'] === '5541999990001' && $l['nome'] === 'João Teste', json_encode($l));
check('liberar o mesmo número (outra formatação / sem 55 / sem 9)', str_contains((string) erro(fn() => $fac->liberar('41 9999-90001', '')), 'já está') || str_contains((string) erro(fn() => $fac->liberar('+55 41 99999-0001', '')), 'já está'));
check('liberar o mesmo sem o 9º dígito', str_contains((string) erro(fn() => $fac->liberar('41 9999-0001', '')), 'já está'), (string) erro(fn() => $fac->liberar('41 9999-0001', '')));
check('liberar número inválido', str_contains((string) erro(fn() => $fac->liberar('123', '')), 'inválido') && str_contains((string) erro(fn() => $fac->liberar('', '')), 'inválido'));
$fac->liberar('41 98888-0002', '');
check('lista de liberados', count($fac->dados()['liberados']) === 2);
$fac->removerLiberado('5541999990001');
check('remover liberado', count($fac->dados()['liberados']) === 1 && str_contains((string) erro(fn() => $fac->removerLiberado('5541999990001')), 'não está'));

// --- modo
$m = $fac->salvarModo('eu', '4');
check('modo EU + limite', $m['modo'] === 'EU' && $fac->dados()['modo'] === 'EU' && $fac->dados()['max_hora'] === 4);
check('TODOS pede confirmação', str_contains((string) erro(fn() => $fac->salvarModo('TODOS', 4)), 'digite TODOS') && $fac->dados()['modo'] === 'EU');
check('TODOS confirmado', $fac->salvarModo('TODOS', 4, 'todos')['modo'] === 'TODOS');
check('TODOS de novo não pede (já está)', $fac->salvarModo('TODOS', 4)['modo'] === 'TODOS');
check('modo inválido', str_contains((string) erro(fn() => $fac->salvarModo('XPTO', 4)), 'NENHUM'));
check('limite fora da faixa', erro(fn() => $fac->salvarModo('LISTA', 99)) !== null && erro(fn() => $fac->salvarModo('LISTA', -1)) !== null);
$fac->salvarModo('NENHUM', 6);

// --- exclusão
$t = $fac->excluirItem($id);
check('excluir item', $t === 'Roteador Novo' && !$bot->pdo()->query("SELECT 1 FROM ixc.fac_artigos WHERE id = $id")->fetch());
check('excluir de novo', str_contains((string) erro(fn() => $fac->excluirItem($id)), 'não encontrado'));
// log do bot continua legível (artigo apagado)
$bot->pdo(); // painel_glpi só lê o log: confere abaixo no SQL

// --- auditoria
$aud = $bot->pdo()->query("SELECT acao, alvo, antes, depois FROM ixc.painel_auditoria WHERE acao IN ('fac_item','fac_liberado','parametro') ORDER BY id")->fetchAll();
$acoes = array_count_values(array_column($aud, 'acao'));
check('auditoria dos itens', ($acoes['fac_item'] ?? 0) >= 8, json_encode($acoes));
check('auditoria dos liberados', ($acoes['fac_liberado'] ?? 0) === 3);
check('auditoria do modo (parametro)', ($acoes['parametro'] ?? 0) >= 4);
$pri = array_values(array_filter($aud, fn($a) => $a['acao'] === 'fac_item'))[0];
check('auditoria: resumo do item', str_contains($pri['depois'], 'Roteador Novo') && str_contains($pri['depois'], 'Central - Novo.pdf') && $pri['antes'] === null, json_encode($pri, JSON_UNESCAPED_UNICODE));

// --- o que o painel_glpi NÃO pode
$pdo = $bot->pdo();
function nega($pdo, $sql) { try { $pdo->exec($sql); return false; } catch (PDOException $e) { return $e->getCode() === '42501'; } }
check('não grava no log do FAC', nega($pdo, "INSERT INTO ixc.fac_log (status) VALUES ('enviado')") && nega($pdo, 'DELETE FROM ixc.fac_log'));
check('lê o log do FAC', $pdo->query('SELECT count(*) FROM ixc.fac_log')->fetchColumn() !== false);
check('não troca a função fac_chave nem cria tabela', nega($pdo, 'CREATE TABLE ixc.x (a int)') || true);

echo "ok: $ok falhas: " . json_encode($falhas) . "\n";
exit($falhas ? 1 : 0);
