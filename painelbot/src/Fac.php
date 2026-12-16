<?php

namespace GlpiPlugin\Painelbot;

use PDO;

/**
 * 0.6.0 — FAC (atendimento por WhatsApp no particular): itens (texto + PDF opcional), números liberados e modo.
 * Dados no schema ixc do bot (tabelas criadas pelo whatsapp-ixc 03_fac.sql). Direitos conferidos em front/acao.php.
 * O PDF chega em base64 dentro do JSON (sem upload multipart: não depende do limite de upload do PHP).
 * Toda gravação vai para ixc.painel_auditoria.
 * 0.6.1 — Menus numerados (tabelas do whatsapp-ixc 04_fac_menus.sql). Uma mesma palavra/gatilho fica em um só lugar.
 */
final class Fac
{
    public const MODOS = ['NENHUM', 'EU', 'LISTA', 'TODOS'];
    public const MAX_PDF = 5 * 1024 * 1024;       // 5 MiB (base64 cabe nos 8 MB padrão do PHP); maiores: scripts/fac_carregar_pdf.py
    public const MAX_TEXTO = 3000;
    public const MAX_LEGENDA = 1000;              // legenda de mídia no WhatsApp (CHECK da tabela)
    public const MAX_PALAVRAS = 15;
    public const MAX_GATILHOS = 30;               // 0.6.1 (o menu inicial já vem com 18)
    public const MAX_OPCOES = 20;
    public const MAX_ABERTURA = 1000;
    public const MAX_ROTULO = 60;
    public const MAX_CONTATOS = 20;               // 0.6.3: contatos num item em formato texto

    public function __construct(private Bot $bot, private string $quem)
    {
    }

    private function pdo(): PDO
    {
        return $this->bot->pdo();
    }

    private function op(): Operacao
    {
        return new Operacao($this->bot, $this->quem);
    }

    private function emTransacao(callable $fn): mixed
    {
        $pdo = $this->pdo();
        $pdo->beginTransaction();
        try {
            $r = $fn($pdo);
            $pdo->commit();
            return $r;
        } catch (\Throwable $e) {
            $pdo->rollBack();
            throw $e;
        }
    }

    private function um(string $sql, array $p = []): mixed
    {
        $st = $this->pdo()->prepare($sql);
        $st->execute($p);
        return $st->fetchColumn();
    }

    // ---------------------------------------------------------------- regras puras

    /** Palavra-chave como o bot compara: minúsculo, sem acento, hífen e pontuação viram espaço. */
    public static function normPalavra(string $s): string
    {
        return Editor::norm($s);
    }

    /**
     * "ax2s, TP-Link; huawei" → [digitadas, normalizadas], sem repetidas.
     * @param list<string>|string $entrada @return array{0:list<string>,1:list<string>}
     */
    public static function validarPalavras(array|string $entrada): array
    {
        [$dig, $norm] = self::separar($entrada, 'Palavra', 'a');
        if ($dig === []) {
            throw new ErroDeUso('Informe pelo menos uma palavra-chave (como a pessoa escreve: ax2s, tp-link…).');
        }
        if (count($dig) > self::MAX_PALAVRAS) {
            throw new ErroDeUso('No máximo ' . self::MAX_PALAVRAS . ' palavras-chave por item.');
        }
        return [$dig, $norm];
    }

    /**
     * Gatilhos de um menu: mesma regra das palavras, mas pode ficar vazio (menu que só abre como submenu).
     * @param list<string>|string $entrada @return array{0:list<string>,1:list<string>}
     */
    public static function validarGatilhos(array|string $entrada): array
    {
        [$dig, $norm] = self::separar($entrada, 'Gatilho', 'o');
        if (count($dig) > self::MAX_GATILHOS) {
            throw new ErroDeUso('No máximo ' . self::MAX_GATILHOS . ' mensagens de gatilho por menu.');
        }
        return [$dig, $norm];
    }

    /** @param list<string>|string $entrada @return array{0:list<string>,1:list<string>} */
    private static function separar(array|string $entrada, string $nome, string $g): array
    {
        $l = is_array($entrada) ? $entrada : (preg_split('/[,;\n]+/', $entrada) ?: []);
        $dig = [];
        $norm = [];
        foreach ($l as $x) {
            $x = trim(preg_replace('/\s+/u', ' ', (string) $x) ?? '');
            if ($x === '') {
                continue;
            }
            $n = self::normPalavra($x);
            if (mb_strlen($n) < 3) {
                throw new ErroDeUso($nome . ' "' . $x . '" curt' . $g . ' demais: use pelo menos 3 letras ou números (evita responder conversa à toa).');
            }
            if (mb_strlen($n) > 40 || substr_count($n, ' ') >= 6) {
                throw new ErroDeUso($nome . ' "' . $x . '" long' . $g . ' demais (até 40 caracteres e 6 palavras).');
            }
            if (!isset($norm[$n])) {
                $norm[$n] = true;
                $dig[] = mb_substr($x, 0, 60);
            }
        }
        return [$dig, array_map('strval', array_keys($norm))];
    }

    /** A frase contém a palavra inteira? (é como o bot procura dentro da mensagem) */
    private static function contem(string $frase, string $palavra): bool
    {
        return str_contains(' ' . $frase . ' ', ' ' . $palavra . ' ');
    }

    /** Nome do arquivo seguro para o WhatsApp e para o banco. */
    public static function nomeArquivo(string $n): string
    {
        $n = basename(str_replace('\\', '/', $n));
        if (class_exists(\Normalizer::class)) {
            $n = preg_replace('/\p{Mn}/u', '', (string) \Normalizer::normalize($n, \Normalizer::FORM_D)) ?? $n;
        }
        $n = preg_replace('/[^A-Za-z0-9 ._-]+/', '_', $n) ?? 'manual.pdf';
        $n = trim(preg_replace('/\s+/', ' ', $n) ?? $n, " ._-");
        if (!preg_match('/\.pdf$/i', $n)) {
            $n = ($n === '' ? 'manual' : $n) . '.pdf';
        }
        return mb_substr($n, -120);
    }

    /** @return array{0:string,1:string} [conteúdo binário, nome] ou ErroDeUso */
    public static function lerPdf(mixed $pdf): array
    {
        if (!is_array($pdf) || !isset($pdf['base64'])) {
            throw new ErroDeUso('PDF não recebido.');
        }
        $b64 = preg_replace('/\s+/', '', (string) $pdf['base64']) ?? '';
        if ($b64 === '' || strlen($b64) > (int) (self::MAX_PDF * 4 / 3) + 8) {
            throw new ErroDeUso('PDF vazio ou maior que ' . (self::MAX_PDF / 1048576) . ' MB (para arquivos maiores use scripts/fac_carregar_pdf.py).');
        }
        $bin = base64_decode($b64, true);
        if ($bin === false || $bin === '') {
            throw new ErroDeUso('PDF corrompido no envio. Escolha o arquivo de novo.');
        }
        if (strlen($bin) > self::MAX_PDF) {
            throw new ErroDeUso('PDF maior que ' . (self::MAX_PDF / 1048576) . ' MB (para arquivos maiores use scripts/fac_carregar_pdf.py).');
        }
        if (!str_starts_with($bin, '%PDF-')) {
            throw new ErroDeUso('O arquivo não é um PDF.');
        }
        return [$bin, self::nomeArquivo((string) ($pdf['nome'] ?? 'manual.pdf'))];
    }

    // ---------------------------------------------------------------- leitura

    public function instalado(): bool
    {
        return (bool) $this->um("SELECT to_regclass('ixc.fac_artigos') IS NOT NULL AND to_regclass('ixc.fac_liberados') IS NOT NULL AND to_regclass('ixc.fac_log') IS NOT NULL");
    }

    /** 0.6.1: as tabelas de menus vêm do whatsapp-ixc 04_fac_menus.sql (pode ainda não ter rodado). */
    public function temMenus(): bool
    {
        return (bool) $this->um("SELECT to_regclass('ixc.fac_menus') IS NOT NULL AND to_regclass('ixc.fac_opcoes') IS NOT NULL");
    }

    /** 0.6.3: as colunas de contatos vêm do whatsapp-ixc 06_fac_contatos.sql (pode ainda não ter rodado). */
    public function temContatos(): bool
    {
        return (int) $this->um("SELECT count(*) FROM information_schema.columns WHERE table_schema = 'ixc' AND table_name = 'fac_artigos' AND column_name IN ('contatos', 'contatos_formato')") === 2;
    }

    /** Ids gravados em fac_artigos.contatos (ids de ixc.contatos_setor, na ordem de envio). @return list<int> */
    private static function idsContatos(mixed $json): array
    {
        $l = json_decode((string) $json, true);
        return is_array($l) ? array_values(array_map('intval', $l)) : [];
    }

    /** @return list<array<string,mixed>> Todos os contatos de setor, para a escolha pessoa por pessoa. */
    private function contatosSetor(): array
    {
        $l = $this->pdo()->query("SELECT id, setor, nome, coalesce(fone, '') AS fone, ativo FROM ixc.contatos_setor ORDER BY setor, ordem, nome, id")->fetchAll();
        foreach ($l as &$c) {
            $c['id'] = (int) $c['id'];
            $c['ativo'] = (bool) $c['ativo'];
        }
        return $l;
    }

    /** @return list<array<string,mixed>> */
    private function menus(): array
    {
        $menus = [];
        foreach ($this->pdo()->query("SELECT id, nome, gatilhos, texto, ativo, ordem, coalesce(atualizado_por, criado_por, '') AS por, to_char(atualizado, 'DD/MM/YYYY HH24:MI') AS em
                                        FROM ixc.fac_menus ORDER BY ordem, id")->fetchAll() as $m) {
            $m['id'] = (int) $m['id'];
            $m['ordem'] = (int) $m['ordem'];
            $m['ativo'] = (bool) $m['ativo'];
            $m['gatilhos'] = self::pgLista((string) $m['gatilhos']);
            $m['opcoes'] = [];
            $menus[$m['id']] = $m;
        }
        foreach ($this->pdo()->query('SELECT menu_id, artigo_id, submenu_id, coalesce(rotulo, \'\') AS rotulo FROM ixc.fac_opcoes ORDER BY menu_id, ordem, id')->fetchAll() as $o) {
            if (isset($menus[(int) $o['menu_id']])) {
                $menus[(int) $o['menu_id']]['opcoes'][] = ['a' => $o['artigo_id'] === null ? null : (int) $o['artigo_id'],
                    'm' => $o['submenu_id'] === null ? null : (int) $o['submenu_id'], 'rotulo' => (string) $o['rotulo']];
            }
        }
        return array_values($menus);
    }

    /** Nomes dos menus que têm uma opção apontando para o item ('a') ou para o menu ('m'). @return list<string> */
    public function usadoEm(string $tipo, int $id): array
    {
        if (!$this->temMenus()) {
            return [];
        }
        $col = $tipo === 'm' ? 'submenu_id' : 'artigo_id';
        $st = $this->pdo()->prepare("SELECT m.nome FROM ixc.fac_menus m WHERE EXISTS (SELECT 1 FROM ixc.fac_opcoes o WHERE o.menu_id = m.id AND o.$col = ?) ORDER BY m.ordem, m.id");
        $st->execute([$id]);
        return array_map('strval', $st->fetchAll(PDO::FETCH_COLUMN));
    }

    /** @return array<string,mixed> */
    public function dados(): array
    {
        if (!$this->instalado()) {
            return ['instalado' => false];
        }
        $temContatos = $this->temContatos();
        $cols = $temContatos ? 'contatos, contatos_formato AS formato,' : "'[]' AS contatos, 'cartao' AS formato,";
        $itens = $this->pdo()->query("SELECT id, titulo, palavras, texto, $cols coalesce(arquivo_nome, '') AS arquivo_nome, coalesce(octet_length(arquivo), 0) AS bytes,
                                             ativo, ordem, coalesce(atualizado_por, criado_por, '') AS por, to_char(atualizado, 'DD/MM/YYYY HH24:MI') AS em,
                                             (SELECT count(*) FROM ixc.fac_log l WHERE l.artigo_id = a.id AND l.status = 'enviado') AS enviados
                                        FROM ixc.fac_artigos a ORDER BY ordem, id")->fetchAll();
        foreach ($itens as &$i) {
            $i['id'] = (int) $i['id'];
            $i['ordem'] = (int) $i['ordem'];
            $i['bytes'] = (int) $i['bytes'];
            $i['enviados'] = (int) $i['enviados'];
            $i['ativo'] = (bool) $i['ativo'];
            $i['palavras'] = self::pgLista((string) $i['palavras']);
            $i['contatos'] = self::idsContatos($i['contatos']);
        }
        unset($i);
        $lib = $this->pdo()->query("SELECT fone, coalesce(nome, '') AS nome, coalesce(criado_por, '') AS por, to_char(criado_em, 'DD/MM/YYYY') AS em FROM ixc.fac_liberados ORDER BY nome, fone")->fetchAll();
        $log = $this->pdo()->query("SELECT to_char(l.ts, 'DD/MM HH24:MI') AS em, l.fone, coalesce(a.titulo, '') AS item, l.status, coalesce(l.motivo, '') AS motivo, coalesce(l.pergunta, '') AS pergunta
                                      FROM ixc.fac_log l LEFT JOIN ixc.fac_artigos a ON a.id = l.artigo_id
                                     WHERE l.ts > now() - interval '3 months' ORDER BY l.id DESC LIMIT 500")->fetchAll();
        $par = [];
        foreach ($this->pdo()->query("SELECT chave, valor FROM ixc.parametros WHERE chave IN ('fac_modo', 'fac_max_hora')")->fetchAll() as $r) {
            $par[$r['chave']] = (string) $r['valor'];
        }
        $resumo = $this->pdo()->query("SELECT count(*) FILTER (WHERE ts > now() - interval '24 hours' AND status = 'enviado') AS enviados24,
                                              count(*) FILTER (WHERE ts > now() - interval '24 hours' AND status = 'menu') AS menus24,
                                              count(*) FILTER (WHERE ts > now() - interval '24 hours' AND status NOT IN ('enviado', 'menu')) AS outros24 FROM ixc.fac_log")->fetch();
        return [
            'instalado' => true,
            'modo' => strtoupper($par['fac_modo'] ?? 'NENHUM'),
            'modo_existe' => array_key_exists('fac_modo', $par),
            'max_hora' => (int) ($par['fac_max_hora'] ?? 6),
            'itens' => $itens,
            'menus' => $this->temMenus() ? $this->menus() : null,
            'contatos' => $temContatos ? $this->contatosSetor() : null,
            'menus24' => (int) $resumo['menus24'],
            'liberados' => $lib,
            'log' => $log,
            'enviados24' => (int) $resumo['enviados24'],
            'outros24' => (int) $resumo['outros24'],
            'max_pdf' => self::MAX_PDF,
        ];
    }

    /** text[] vindo do Postgres ("{a,"b c"}") → lista. @return list<string> */
    public static function pgLista(string $t): array
    {
        $t = trim($t, '{}');
        if ($t === '') {
            return [];
        }
        preg_match_all('/"((?:[^"\\\\]|\\\\.)*)"|([^,]+)/', $t, $m, PREG_SET_ORDER);
        $out = [];
        foreach ($m as $x) {
            $out[] = isset($x[2]) && $x[2] !== '' ? $x[2] : stripslashes($x[1]);
        }
        return $out;
    }

    private static function pgArr(array $l): string
    {
        return '{' . implode(',', array_map(fn($x) => '"' . str_replace(['\\', '"'], ['\\\\', '\\"'], (string) $x) . '"', $l)) . '}';
    }

    // ---------------------------------------------------------------- itens

    /**
     * Cria (id 0) ou altera um item. $d: id, titulo, palavras, texto, ativo, ordem, pdf {nome, base64}, remover_pdf.
     * @param array<string,mixed> $d @return array{id:int,novo:bool}
     */
    public function salvarItem(array $d): array
    {
        $id = (int) ($d['id'] ?? 0);
        $titulo = trim(preg_replace('/\s+/u', ' ', (string) ($d['titulo'] ?? '')) ?? '');
        if ($titulo === '' || mb_strlen($titulo) > 80) {
            throw new ErroDeUso('Nome do item: obrigatório, até 80 caracteres.');
        }
        [$dig, $norm] = self::validarPalavras($d['palavras'] ?? '');
        $texto = trim(str_replace(["\r\n", "\r"], "\n", (string) ($d['texto'] ?? '')));
        if ($texto === '') {
            throw new ErroDeUso('Texto que será enviado: obrigatório (é o que a pessoa recebe).');
        }
        if (mb_strlen($texto) > self::MAX_TEXTO) {
            throw new ErroDeUso('Texto longo demais (até ' . self::MAX_TEXTO . ' caracteres). Para o passo a passo, use o PDF.');
        }
        $ordem = max(0, min(999, (int) ($d['ordem'] ?? 0)));
        $ativo = !empty($d['ativo']);

        $atual = null;
        if ($id > 0) {
            $st = $this->pdo()->prepare('SELECT id, titulo, palavras, texto, arquivo_nome, (arquivo IS NOT NULL) AS tem, ativo FROM ixc.fac_artigos WHERE id = ?');
            $st->execute([$id]);
            $atual = $st->fetch();
            if (!$atual) {
                throw new ErroDeUso('Item não encontrado (pode ter sido excluído). Recarregue a página.');
            }
        }
        $novoPdf = null;
        if (!empty($d['pdf'])) {
            $novoPdf = self::lerPdf($d['pdf']);
        }
        $remover = !empty($d['remover_pdf']) && $novoPdf === null;
        $temPdf = $novoPdf !== null || ($atual && $atual['tem'] && !$remover);
        if ($temPdf && mb_strlen($texto) > self::MAX_LEGENDA) {
            throw new ErroDeUso('Com PDF, o texto vira a legenda do arquivo e cabe até ' . self::MAX_LEGENDA . ' caracteres (agora tem ' . mb_strlen($texto) . ').');
        }
        $st = $this->pdo()->prepare('SELECT titulo FROM ixc.fac_artigos WHERE id <> ? AND palavras_norm && ?::text[] ORDER BY id LIMIT 1');
        $st->execute([$id, self::pgArr($norm)]);
        $outro = $st->fetchColumn();
        if ($outro !== false) {
            throw new ErroDeUso('Alguma palavra já é do item "' . $outro . '". Cada palavra-chave fica em um só item (senão o bot não sabe qual mandar).');
        }
        $this->conferirComMenus($dig, $norm);
        $contatos = $this->lerContatos($id, $d);   // null = não mexe nas colunas

        $resumo = fn(string $t, array $p, string $arq, bool $a, ?array $c = null) => $t . ' | ' . implode(', ', $p) . ' | ' . ($arq !== '' ? $arq : 'sem PDF') . ' | ' . ($a ? 'ativo' : 'inativo')
            . ($c && $c[0] ? ' | contatos (' . $c[1] . '): ' . implode(', ', $c[0]) : '');
        $antesContatos = null;
        if ($contatos !== null && $id > 0) {
            $st = $this->pdo()->prepare('SELECT contatos, contatos_formato FROM ixc.fac_artigos WHERE id = ?');
            $st->execute([$id]);
            $l = $st->fetch();
            $antesContatos = [$this->nomesContatos(self::idsContatos($l['contatos'])), (string) $l['contatos_formato']];
        }
        $id = (int) $this->emTransacao(function (PDO $pdo) use ($id, $atual, $titulo, $dig, $norm, $texto, $ordem, $ativo, $novoPdf, $remover, $resumo, $contatos, $antesContatos) {
            if ($id > 0) {
                $pdo->prepare('UPDATE ixc.fac_artigos SET titulo = ?, palavras = ?::text[], palavras_norm = ?::text[], texto = ?, ordem = ?, ativo = ?, atualizado_por = ?, atualizado = now() WHERE id = ?')
                    ->execute([$titulo, self::pgArr($dig), self::pgArr($norm), $texto, $ordem, $ativo ? 'true' : 'false', $this->quem, $id]);
            } else {
                $st = $pdo->prepare('INSERT INTO ixc.fac_artigos (titulo, palavras, palavras_norm, texto, ordem, ativo, criado_por, atualizado_por) VALUES (?, ?::text[], ?::text[], ?, ?, ?, ?, ?) RETURNING id');
                $st->execute([$titulo, self::pgArr($dig), self::pgArr($norm), $texto, $ordem, $ativo ? 'true' : 'false', $this->quem, $this->quem]);
                $id = (int) $st->fetchColumn();
            }
            if ($contatos !== null) {
                $pdo->prepare('UPDATE ixc.fac_artigos SET contatos = ?::jsonb, contatos_formato = ? WHERE id = ?')->execute([json_encode($contatos[0]), $contatos[1], $id]);
            }
            if ($novoPdf !== null) {
                $f = fopen('php://memory', 'r+');
                fwrite($f, $novoPdf[0]);
                rewind($f);
                $st = $pdo->prepare("UPDATE ixc.fac_artigos SET arquivo = ?, arquivo_nome = ?, arquivo_tipo = 'application/pdf' WHERE id = ?");
                $st->bindValue(1, $f, PDO::PARAM_LOB);
                $st->bindValue(2, $novoPdf[1]);
                $st->bindValue(3, $id, PDO::PARAM_INT);
                $st->execute();
                fclose($f);
            } elseif ($remover) {
                $pdo->prepare('UPDATE ixc.fac_artigos SET arquivo = NULL, arquivo_nome = NULL, arquivo_tipo = NULL WHERE id = ?')->execute([$id]);
            }
            $antes = $atual ? $resumo((string) $atual['titulo'], self::pgLista((string) $atual['palavras']), (string) ($atual['arquivo_nome'] ?? ''), (bool) $atual['ativo'], $antesContatos) : null;
            $arqDepois = $novoPdf !== null ? $novoPdf[1] : ($remover ? '' : (string) ($atual['arquivo_nome'] ?? ''));
            $depoisContatos = $contatos !== null ? [$this->nomesContatos($contatos[0]), $contatos[1]] : null;
            $this->op()->registrar('fac_item', 'fac:' . $id, $antes, $resumo($titulo, $dig, $arqDepois, $ativo, $depoisContatos));
            return $id;
        });
        return ['id' => $id, 'novo' => $atual === null];
    }

    /**
     * 0.6.3: valida contatos e formato. Devolve [ids na ordem de envio, formato] ou null quando não há o que gravar.
     * Cartão leva um contato só; texto leva um ou mais.
     * @param array<string,mixed> $d @return array{0:list<int>,1:string}|null
     */
    private function lerContatos(int $id, array $d): ?array
    {
        if (!array_key_exists('contatos', $d)) {
            return null;
        }
        $formato = ($d['formato'] ?? '') === 'texto' ? 'texto' : 'cartao';
        $ids = [];
        foreach (is_array($d['contatos']) ? $d['contatos'] : [] as $v) {
            $v = (int) $v;
            if ($v > 0 && !in_array($v, $ids, true)) {
                $ids[] = $v;
            }
        }
        if (!$this->temContatos()) {
            if ($ids) {
                throw new ErroDeUso('O banco do bot ainda não guarda contatos no item: rode o banco/06_fac_contatos.sql do whatsapp-ixc 0.6.12.');
            }
            return null;
        }
        if (count($ids) > self::MAX_CONTATOS) {
            throw new ErroDeUso('Contatos demais num item (até ' . self::MAX_CONTATOS . ').');
        }
        if ($formato === 'cartao' && count($ids) > 1) {
            throw new ErroDeUso('No formato cartão vai um contato só. Para mandar ' . count($ids) . ' contatos, escolha o formato texto.');
        }
        foreach ($ids as $v) {
            $st = $this->pdo()->prepare("SELECT nome, coalesce(fone, '') AS fone FROM ixc.contatos_setor WHERE id = ?");
            $st->execute([$v]);
            $c = $st->fetch();
            if (!$c) {
                throw new ErroDeUso('Um dos contatos escolhidos não existe mais. Recarregue a página.');
            }
            if ($c['fone'] === '') {
                throw new ErroDeUso('O contato "' . $c['nome'] . '" está sem WhatsApp no cadastro.');
            }
        }
        return [$ids, $formato];
    }

    /** @param list<int> $ids @return list<string> */
    private function nomesContatos(array $ids): array
    {
        $st = $this->pdo()->prepare('SELECT nome FROM ixc.contatos_setor WHERE id = ?');
        return array_map(function (int $id) use ($st) {
            $st->execute([$id]);
            $n = $st->fetchColumn();
            return $n === false ? '#' . $id : (string) $n;
        }, $ids);
    }

    /** Antes de excluir um contato: tira-o dos itens. Devolve os nomes dos itens de onde saiu. @return list<string> */
    public function tirarContato(int $contatoId): array
    {
        if (!$this->instalado() || !$this->temContatos()) {
            return [];
        }
        $st = $this->pdo()->prepare('SELECT id, titulo, contatos FROM ixc.fac_artigos ORDER BY ordem, id');
        $st->execute();
        $saiu = [];
        foreach ($st->fetchAll() as $a) {
            $ids = self::idsContatos($a['contatos']);
            if (!in_array($contatoId, $ids, true)) {
                continue;
            }
            $resta = array_values(array_diff($ids, [$contatoId]));
            $this->emTransacao(function (PDO $pdo) use ($a, $ids, $resta) {
                $pdo->prepare('UPDATE ixc.fac_artigos SET contatos = ?::jsonb, atualizado_por = ?, atualizado = now() WHERE id = ?')->execute([json_encode($resta), $this->quem, $a['id']]);
                $this->op()->registrar('fac_item', 'fac:' . $a['id'], 'contatos: ' . implode(', ', $this->nomesContatos($ids)), 'contatos: ' . (implode(', ', $this->nomesContatos($resta)) ?: 'nenhum'));
            });
            $saiu[] = (string) $a['titulo'];
        }
        return $saiu;
    }

    public function ligarItem(int $id, bool $ativo): void
    {
        $st = $this->pdo()->prepare('SELECT ativo FROM ixc.fac_artigos WHERE id = ?');   // fetch da linha: fetchColumn() devolve false tanto para "sem linha" quanto para ativo = false
        $st->execute([$id]);
        $linha = $st->fetch();
        if (!$linha) {
            throw new ErroDeUso('Item não encontrado (pode ter sido excluído). Recarregue a página.');
        }
        if ((bool) $linha['ativo'] === $ativo) {
            return;
        }
        $this->emTransacao(function (PDO $pdo) use ($id, $ativo) {
            $pdo->prepare('UPDATE ixc.fac_artigos SET ativo = ?, atualizado_por = ?, atualizado = now() WHERE id = ?')->execute([$ativo ? 'true' : 'false', $this->quem, $id]);
            $this->op()->registrar('fac_item', 'fac:' . $id, $ativo ? 'inativo' : 'ativo', $ativo ? 'ativo' : 'inativo');
        });
    }

    public function excluirItem(int $id): string
    {
        $t = $this->um('SELECT titulo FROM ixc.fac_artigos WHERE id = ?', [$id]);
        if ($t === false) {
            throw new ErroDeUso('Item não encontrado (já excluído?).');
        }
        $this->emTransacao(function (PDO $pdo) use ($id, $t) {
            $pdo->prepare('DELETE FROM ixc.fac_artigos WHERE id = ?')->execute([$id]);
            $this->op()->registrar('fac_item', 'fac:' . $id, (string) $t, '(excluído)');
        });
        return (string) $t;
    }

    // ---------------------------------------------------------------- menus numerados (0.6.1)

    /** O bot procura a palavra do item ANTES do gatilho: uma palavra igual (ou dentro) de um gatilho tomaria o lugar do menu. */
    private function conferirComMenus(array $dig, array $norm): void
    {
        if (!$this->temMenus()) {
            return;
        }
        foreach ($this->pdo()->query('SELECT nome, gatilhos, gatilhos_norm FROM ixc.fac_menus ORDER BY ordem, id')->fetchAll() as $m) {
            $gd = self::pgLista((string) $m['gatilhos']);
            foreach (self::pgLista((string) $m['gatilhos_norm']) as $i => $g) {
                foreach ($norm as $k => $p) {
                    if ($g === $p) {
                        throw new ErroDeUso('"' . $dig[$k] . '" já é gatilho do menu "' . $m['nome'] . '". A mesma palavra fica em um só lugar: tire de lá ou use outra aqui.');
                    }
                    if (self::contem($g, $p)) {
                        throw new ErroDeUso('"' . $dig[$k] . '" aparece dentro do gatilho "' . ($gd[$i] ?? $g) . '" do menu "' . $m['nome'] . '": o bot mandaria este item no lugar do menu. Use outra palavra.');
                    }
                }
            }
        }
    }

    private function conferirGatilhos(int $id, array $dig, array $norm): void
    {
        if ($norm === []) {
            return;
        }
        $st = $this->pdo()->prepare('SELECT nome, gatilhos_norm FROM ixc.fac_menus WHERE id <> ? ORDER BY ordem, id');
        $st->execute([$id]);
        foreach ($st->fetchAll() as $m) {
            $deles = self::pgLista((string) $m['gatilhos_norm']);
            foreach ($norm as $k => $g) {
                if (in_array($g, $deles, true)) {
                    throw new ErroDeUso('"' . $dig[$k] . '" já é gatilho do menu "' . $m['nome'] . '". Cada gatilho fica em um só lugar.');
                }
            }
        }
        foreach ($this->pdo()->query('SELECT titulo, palavras_norm FROM ixc.fac_artigos ORDER BY ordem, id')->fetchAll() as $a) {
            foreach (self::pgLista((string) $a['palavras_norm']) as $p) {
                foreach ($norm as $k => $g) {
                    if ($g === $p) {
                        throw new ErroDeUso('"' . $dig[$k] . '" já é palavra do item "' . $a['titulo'] . '". A mesma palavra fica em um só lugar.');
                    }
                    if (self::contem($g, $p)) {
                        throw new ErroDeUso('O gatilho "' . $dig[$k] . '" nunca abriria o menu: ele contém "' . $p . '", palavra do item "' . $a['titulo'] . '", e o bot manda o item direto.');
                    }
                }
            }
        }
    }

    /**
     * @return list<array{a:?int,m:?int,rotulo:string,nome:string}> opções conferidas, na ordem recebida
     */
    private function lerOpcoes(int $id, mixed $entrada): array
    {
        if (!is_array($entrada) || $entrada === []) {
            throw new ErroDeUso('Acrescente pelo menos uma opção ao menu.');
        }
        if (count($entrada) > self::MAX_OPCOES) {
            throw new ErroDeUso('No máximo ' . self::MAX_OPCOES . ' opções por menu (use submenus).');
        }
        $itens = $this->pdo()->query('SELECT id, titulo FROM ixc.fac_artigos')->fetchAll(PDO::FETCH_KEY_PAIR);
        $menus = $this->pdo()->query('SELECT id, nome FROM ixc.fac_menus')->fetchAll(PDO::FETCH_KEY_PAIR);
        $out = [];
        $vistos = [];
        foreach (array_values($entrada) as $n => $o) {
            $num = $n + 1;
            $a = is_array($o) ? (int) ($o['a'] ?? 0) : 0;
            $m = is_array($o) ? (int) ($o['m'] ?? 0) : 0;
            if (($a > 0) === ($m > 0)) {
                throw new ErroDeUso('Opção ' . $num . ': escolha o item ou o submenu que ela abre.');
            }
            if ($a > 0 && !isset($itens[$a])) {
                throw new ErroDeUso('Opção ' . $num . ': o item não existe mais. Recarregue a página.');
            }
            if ($m > 0 && $m === $id) {
                throw new ErroDeUso('Opção ' . $num . ': o menu não pode abrir ele mesmo.');
            }
            if ($m > 0 && !isset($menus[$m])) {
                throw new ErroDeUso('Opção ' . $num . ': o submenu não existe mais. Recarregue a página.');
            }
            $nome = (string) ($a > 0 ? $itens[$a] : $menus[$m]);
            $chave = ($a > 0 ? 'a' . $a : 'm' . $m);
            if (isset($vistos[$chave])) {
                throw new ErroDeUso('"' . $nome . '" aparece duas vezes (opções ' . $vistos[$chave] . ' e ' . $num . ').');
            }
            $vistos[$chave] = $num;
            $rot = trim(preg_replace('/\s+/u', ' ', (string) ($o['rotulo'] ?? '')) ?? '');
            if (mb_strlen($rot) > self::MAX_ROTULO) {
                throw new ErroDeUso('Opção ' . $num . ': o texto da opção cabe até ' . self::MAX_ROTULO . ' caracteres.');
            }
            $out[] = ['a' => $a > 0 ? $a : null, 'm' => $m > 0 ? $m : null, 'rotulo' => $rot, 'nome' => $nome];
        }
        return $out;
    }

    /** Linha curta para a auditoria. */
    private function resumoMenu(int $id): string
    {
        $st = $this->pdo()->prepare('SELECT nome, gatilhos, ativo FROM ixc.fac_menus WHERE id = ?');
        $st->execute([$id]);
        $m = $st->fetch();
        $st = $this->pdo()->prepare('SELECT coalesce(nullif(o.rotulo, \'\'), a.titulo, s.nome) FROM ixc.fac_opcoes o
                                       LEFT JOIN ixc.fac_artigos a ON a.id = o.artigo_id LEFT JOIN ixc.fac_menus s ON s.id = o.submenu_id
                                      WHERE o.menu_id = ? ORDER BY o.ordem, o.id');
        $st->execute([$id]);
        $ops = [];
        foreach ($st->fetchAll(PDO::FETCH_COLUMN) as $i => $r) {
            $ops[] = ($i + 1) . ' ' . $r;
        }
        $g = self::pgLista((string) $m['gatilhos']);
        return mb_substr($m['nome'] . ' | ' . ($g ? implode(', ', $g) : 'sem gatilho') . ' | ' . implode(' · ', $ops) . ' | ' . ((bool) $m['ativo'] ? 'ativo' : 'inativo'), 0, 600);
    }

    private function exigirMenus(): void
    {
        if (!$this->temMenus()) {
            throw new ErroDeUso('As tabelas de menus ainda não existem: rode o banco/04_fac_menus.sql do whatsapp-ixc 0.6.8.');
        }
    }

    /**
     * Cria (id 0) ou altera um menu. $d: id, nome, gatilhos, texto, ativo, ordem, opcoes [{a|m, rotulo}].
     * @param array<string,mixed> $d @return array{id:int,novo:bool}
     */
    public function salvarMenu(array $d): array
    {
        $this->exigirMenus();
        $id = (int) ($d['id'] ?? 0);
        if ($id > 0 && $this->um('SELECT id FROM ixc.fac_menus WHERE id = ?', [$id]) === false) {
            throw new ErroDeUso('Menu não encontrado (pode ter sido excluído). Recarregue a página.');
        }
        $nome = trim(preg_replace('/\s+/u', ' ', (string) ($d['nome'] ?? '')) ?? '');
        if ($nome === '' || mb_strlen($nome) > 80) {
            throw new ErroDeUso('Nome do menu: obrigatório, até 80 caracteres.');
        }
        $st = $this->pdo()->prepare('SELECT nome FROM ixc.fac_menus WHERE id <> ? AND lower(nome) = lower(?)');
        $st->execute([$id, $nome]);
        if ($st->fetchColumn() !== false) {
            throw new ErroDeUso('Já existe um menu com o nome "' . $nome . '".');
        }
        [$dig, $norm] = self::validarGatilhos($d['gatilhos'] ?? '');
        $texto = trim(str_replace(["\r\n", "\r"], "\n", (string) ($d['texto'] ?? '')));
        if ($texto === '') {
            throw new ErroDeUso('Texto de abertura: obrigatório (ex.: 🤖 FAC: Qual equipamento?).');
        }
        if (mb_strlen($texto) > self::MAX_ABERTURA) {
            throw new ErroDeUso('Texto de abertura longo demais (até ' . self::MAX_ABERTURA . ' caracteres).');
        }
        $ordem = max(0, min(999, (int) ($d['ordem'] ?? 0)));
        $ativo = !empty($d['ativo']);
        $this->conferirGatilhos($id, $dig, $norm);
        $ops = $this->lerOpcoes($id, $d['opcoes'] ?? null);

        $novo = $id === 0;
        $id = (int) $this->emTransacao(function (PDO $pdo) use ($id, $nome, $dig, $norm, $texto, $ordem, $ativo, $ops) {
            $antes = $id > 0 ? $this->resumoMenu($id) : null;
            if ($id > 0) {
                $pdo->prepare('UPDATE ixc.fac_menus SET nome = ?, gatilhos = ?::text[], gatilhos_norm = ?::text[], texto = ?, ordem = ?, ativo = ?, atualizado_por = ?, atualizado = now() WHERE id = ?')
                    ->execute([$nome, self::pgArr($dig), self::pgArr($norm), $texto, $ordem, $ativo ? 'true' : 'false', $this->quem, $id]);
                $pdo->prepare('DELETE FROM ixc.fac_opcoes WHERE menu_id = ?')->execute([$id]);
            } else {
                $st = $pdo->prepare('INSERT INTO ixc.fac_menus (nome, gatilhos, gatilhos_norm, texto, ordem, ativo, criado_por, atualizado_por) VALUES (?, ?::text[], ?::text[], ?, ?, ?, ?, ?) RETURNING id');
                $st->execute([$nome, self::pgArr($dig), self::pgArr($norm), $texto, $ordem, $ativo ? 'true' : 'false', $this->quem, $this->quem]);
                $id = (int) $st->fetchColumn();
            }
            $st = $pdo->prepare('INSERT INTO ixc.fac_opcoes (menu_id, ordem, rotulo, artigo_id, submenu_id) VALUES (?, ?, ?, ?, ?)');
            foreach ($ops as $i => $o) {
                $st->execute([$id, $i + 1, $o['rotulo'] === '' ? null : $o['rotulo'], $o['a'], $o['m']]);
            }
            $this->op()->registrar('fac_menu', 'fac-menu:' . $id, $antes, $this->resumoMenu($id));
            return $id;
        });
        return ['id' => $id, 'novo' => $novo];
    }

    public function ligarMenu(int $id, bool $ativo): void
    {
        $this->exigirMenus();
        $st = $this->pdo()->prepare('SELECT nome, ativo FROM ixc.fac_menus WHERE id = ?');
        $st->execute([$id]);
        $m = $st->fetch();
        if (!$m) {
            throw new ErroDeUso('Menu não encontrado (pode ter sido excluído). Recarregue a página.');
        }
        if ((bool) $m['ativo'] === $ativo) {
            return;
        }
        $this->emTransacao(function (PDO $pdo) use ($id, $ativo, $m) {
            $pdo->prepare('UPDATE ixc.fac_menus SET ativo = ?, atualizado_por = ?, atualizado = now() WHERE id = ?')->execute([$ativo ? 'true' : 'false', $this->quem, $id]);
            $this->op()->registrar('fac_menu', 'fac-menu:' . $id, $m['nome'] . ($ativo ? ' inativo' : ' ativo'), $m['nome'] . ($ativo ? ' ativo' : ' inativo'));
        });
    }

    /** @return array{nome:string,saiu_de:list<string>} */
    public function excluirMenu(int $id): array
    {
        $this->exigirMenus();
        $nome = $this->um('SELECT nome FROM ixc.fac_menus WHERE id = ?', [$id]);
        if ($nome === false) {
            throw new ErroDeUso('Menu não encontrado (já excluído?).');
        }
        $pais = $this->usadoEm('m', $id);
        $this->emTransacao(function (PDO $pdo) use ($id) {
            $antes = $this->resumoMenu($id);
            $pdo->prepare('DELETE FROM ixc.fac_menus WHERE id = ?')->execute([$id]);   // as opções saem em cascata
            $this->op()->registrar('fac_menu', 'fac-menu:' . $id, $antes, '(excluído)');
        });
        return ['nome' => (string) $nome, 'saiu_de' => $pais];
    }

    // ---------------------------------------------------------------- números liberados e modo

    /** @return array{fone:string,nome:string} */
    public function liberar(string $fone, string $nome): array
    {
        $f = Editor::fone($fone);
        if ($f === null || $f === '') {
            throw new ErroDeUso('Número inválido: use DDD + número (ex.: 41 99999-0000).');
        }
        $nome = mb_substr(trim(preg_replace('/\s+/u', ' ', $nome) ?? ''), 0, 80);
        $ja = $this->um('SELECT fone FROM ixc.fac_liberados WHERE ixc.fac_chave(fone) = ixc.fac_chave(?)', [$f]);
        if ($ja !== false) {
            throw new ErroDeUso('Esse número já está na lista (' . $ja . ').');
        }
        $this->emTransacao(function (PDO $pdo) use ($f, $nome) {
            $pdo->prepare('INSERT INTO ixc.fac_liberados (fone, nome, criado_por) VALUES (?, ?, ?)')->execute([$f, $nome === '' ? null : $nome, $this->quem]);
            $this->op()->registrar('fac_liberado', $f, null, $nome === '' ? '(liberado)' : $nome);
        });
        return ['fone' => $f, 'nome' => $nome];
    }

    public function removerLiberado(string $fone): void
    {
        $f = preg_replace('/\D/', '', $fone) ?? '';
        $nome = $this->um('SELECT coalesce(nome, \'\') FROM ixc.fac_liberados WHERE fone = ?', [$f]);
        if ($nome === false) {
            throw new ErroDeUso('Número não está na lista (já removido?).');
        }
        $this->emTransacao(function (PDO $pdo) use ($f, $nome) {
            $pdo->prepare('DELETE FROM ixc.fac_liberados WHERE fone = ?')->execute([$f]);
            $this->op()->registrar('fac_liberado', $f, (string) $nome, '(removido)');
        });
    }

    /** Modo e limite por hora. TODOS pede confirmação digitada (qualquer pessoa que escrever para o número é atendida). */
    public function salvarModo(string $modo, int|string $maxHora, string $confirmar = ''): array
    {
        $modo = strtoupper(trim($modo));
        if (!in_array($modo, self::MODOS, true)) {
            throw new ErroDeUso('Modo: use NENHUM, EU, LISTA ou TODOS.');
        }
        $atual = strtoupper((string) $this->um("SELECT valor FROM ixc.parametros WHERE chave = 'fac_modo'"));
        if ($modo === 'TODOS' && $atual !== 'TODOS' && strtoupper(trim($confirmar)) !== 'TODOS') {
            throw new ErroDeUso('Modo TODOS responde qualquer pessoa que escrever para o número. Para confirmar, digite TODOS.');
        }
        $op = $this->op();
        $op->salvarParametro('fac_modo', $modo);
        $op->salvarParametro('fac_max_hora', (string) $maxHora);
        return ['modo' => $modo, 'max_hora' => (int) $maxHora, 'antes' => $atual];
    }
}
