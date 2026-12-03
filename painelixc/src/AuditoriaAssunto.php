<?php

namespace GlpiPlugin\Painelixc;

use DBmysql;

/**
 * 0.17.0 — Assuntos da Auditoria por base, editáveis na Configuração (antes ficavam fixos no nó "Config" do n8n).
 *
 * Duas famílias de assunto, um id por base (o id do assunto muda de base para base no IXC):
 *   - 'auditoria': assuntos da O.S. de Auditoria (as que aparecem na tela): Auditoria de Ativação, de Link + T.I, de T.I…;
 *   - 'ativacao' : assuntos da O.S. de Ativação de origem (Link Normal, Evento, Golden Jumper, Link + T.I e os que
 *                  forem acrescentados). O n8n procura a Ativação finalizada do cliente em QUALQUER um deles e traz as
 *                  mensagens e os anexos dela.
 * id 0 = não configurado (ignorado).
 *
 * O workflow "Painel IXC - Auditoria" lê isto a cada rodada em front/auditoria_assuntos.php (mesmo token do ingest).
 */
final class AuditoriaAssunto
{
    public const TABELA = 'glpi_plugin_painelixc_auditoria_assuntos';
    public const PAPEL_AUDITORIA = 'auditoria';
    public const PAPEL_ATIVACAO  = 'ativacao';
    public const ID_MAX = 2147483647;

    /** Linhas que nascem com o plugin: chave => [papel, rótulo]. Estas não podem ser apagadas (o nome pode ser trocado). */
    public const FIXOS = [
        'auditoria'         => [self::PAPEL_AUDITORIA, 'Auditoria de Ativação'],
        'auditoria_link_ti' => [self::PAPEL_AUDITORIA, 'Auditoria de Link + T.I'],
        'auditoria_ti'      => [self::PAPEL_AUDITORIA, 'Auditoria de T.I'],
        'link_normal'   => [self::PAPEL_ATIVACAO, 'Ativação Link Normal'],
        'evento'        => [self::PAPEL_ATIVACAO, 'Ativação de Evento'],
        'golden_jumper' => [self::PAPEL_ATIVACAO, 'Ativação Golden Jumper'],
        'link_ti'       => [self::PAPEL_ATIVACAO, 'Ativação Link + T.I'],
    ];

    /** Ids em uso até a 0.16.0 (nó Config do n8n): é o que a 1ª instalação grava. Os novos assuntos nascem vazios. */
    public const SEMENTE = [
        'auditoria'   => ['resolutto' => 2,  '4btelecom' => 95, 'ponto' => 54, 'cacta' => 12, 'buzz' => 2],
        'link_normal' => ['resolutto' => 41, '4btelecom' => 16, 'ponto' => 4,  'cacta' => 43, 'buzz' => 45],
    ];

    // ---------------------------------------------------------------- normalização (pura, testável)

    /** Id digitado → inteiro ≥ 0 (vazio, texto ou negativo = 0 = não configurado). */
    public static function id(mixed $v): int
    {
        $s = trim((string) $v);
        if ($s === '' || !preg_match('/^\d+$/', $s)) {
            return 0;
        }
        return min((int) $s, self::ID_MAX);
    }

    public static function rotulo(mixed $v): string
    {
        return mb_substr(trim((string) preg_replace('/\s+/u', ' ', (string) $v)), 0, 80);
    }

    /** Chave de uma linha nova: derivada do rótulo + acaso, sempre começa com "x" (nunca colide com as fixas). */
    public static function chaveNova(string $rotulo, string $sal = ''): string
    {
        return 'x' . substr(md5($rotulo . '|' . ($sal !== '' ? $sal : uniqid('', true))), 0, 9);
    }

    /**
     * Monta o que o n8n recebe.
     * @param list<array{base:string,papel:string,chave:string,rotulo:string,ixc_id:int|string}> $linhas
     * @param list<string> $codigosBases
     * @return array<string,array{auditoria:list<int>,ativacao:list<int>,ativacao_tipos:array<string,string>}>
     */
    public static function payload(array $linhas, array $codigosBases): array
    {
        $out = [];
        foreach ($codigosBases as $cod) {
            $out[$cod] = ['auditoria' => [], 'ativacao' => [], 'ativacao_tipos' => []];
        }
        foreach ($linhas as $l) {
            $cod = (string) ($l['base'] ?? '');
            $id  = self::id($l['ixc_id'] ?? 0);
            if ($id <= 0 || !isset($out[$cod])) {
                continue;
            }
            $papel = $l['papel'] === self::PAPEL_AUDITORIA ? self::PAPEL_AUDITORIA : self::PAPEL_ATIVACAO;
            if (!in_array($id, $out[$cod][$papel], true)) {
                $out[$cod][$papel][] = $id;
            }
            if ($papel === self::PAPEL_ATIVACAO && !isset($out[$cod]['ativacao_tipos'][(string) $id])) {
                $out[$cod]['ativacao_tipos'][(string) $id] = (string) $l['rotulo'];
            }
        }
        return $out;
    }

    /**
     * Avisos de configuração: o mesmo id em dois assuntos da mesma base (a Auditoria viraria a própria origem,
     * ou o mesmo assunto contaria duas vezes).
     * @param list<array{base:string,papel:string,chave:string,rotulo:string,ixc_id:int|string}> $linhas
     * @return list<string>
     */
    public static function conflitos(array $linhas): array
    {
        $vistos = [];
        $avisos = [];
        foreach ($linhas as $l) {
            $id = self::id($l['ixc_id'] ?? 0);
            if ($id <= 0) {
                continue;
            }
            $k = $l['base'] . '#' . $id;
            if (isset($vistos[$k])) {
                $avisos[$k] = 'Base ' . $l['base'] . ': o id ' . $id . ' está em "' . $vistos[$k] . '" e em "' . $l['rotulo'] . '". Cada assunto precisa de um id próprio.';
            } else {
                $vistos[$k] = $l['rotulo'];
            }
        }
        return array_values($avisos);
    }

    // ---------------------------------------------------------------- banco

    public static function existe(DBmysql $db): bool
    {
        return $db->tableExists(self::TABELA);
    }

    /** 1ª instalação / reinstalação: cria as linhas que faltam (não mexe no que o administrador já editou). */
    public static function semear(DBmysql $db): void
    {
        if (!self::existe($db)) {
            return;
        }
        // a linha única "Auditoria" da 0.17.0 inicial passa a se chamar "Auditoria de Ativação" (nome trocado pelo administrador é mantido)
        $db->update(self::TABELA, ['rotulo' => self::FIXOS['auditoria'][1]], ['chave' => 'auditoria', 'rotulo' => 'Auditoria (O.S. de Auditoria)']);
        $bases = iterator_to_array($db->request(['SELECT' => ['id', 'codigo'], 'FROM' => 'glpi_plugin_painelixc_bases']), false);
        $ordem = 0;
        foreach (self::FIXOS as $chave => [$papel, $rotulo]) {
            $ordem += 10;
            foreach ($bases as $b) {
                $ja = $db->request(['FROM' => self::TABELA, 'WHERE' => ['plugin_painelixc_bases_id' => (int) $b['id'], 'chave' => $chave]])->count();
                if ($ja === 0) {
                    $db->insert(self::TABELA, [
                        'plugin_painelixc_bases_id' => (int) $b['id'], 'papel' => $papel, 'chave' => $chave, 'rotulo' => $rotulo,
                        'ixc_id' => (int) (self::SEMENTE[$chave][$b['codigo']] ?? 0), 'ordem' => $ordem, 'date_mod' => date('Y-m-d H:i:s'),
                    ]);
                }
            }
        }
    }

    /** @return list<array{base:string,base_id:int,papel:string,chave:string,rotulo:string,ixc_id:int,ordem:int}> */
    public static function linhas(DBmysql $db): array
    {
        if (!self::existe($db)) {
            return [];
        }
        $out = [];
        $it = $db->request([
            'SELECT'     => ['a.plugin_painelixc_bases_id AS base_id', 'b.codigo AS base', 'a.papel', 'a.chave', 'a.rotulo', 'a.ixc_id', 'a.ordem'],
            'FROM'       => self::TABELA . ' AS a',
            'INNER JOIN' => ['glpi_plugin_painelixc_bases AS b' => ['ON' => ['a' => 'plugin_painelixc_bases_id', 'b' => 'id']]],
            'ORDER'      => ['a.ordem', 'a.chave', 'b.ordem'],
        ]);
        foreach ($it as $r) {
            $out[] = ['base' => (string) $r['base'], 'base_id' => (int) $r['base_id'], 'papel' => (string) $r['papel'], 'chave' => (string) $r['chave'],
                'rotulo' => (string) $r['rotulo'], 'ixc_id' => (int) $r['ixc_id'], 'ordem' => (int) $r['ordem']];
        }
        return $out;
    }

    /**
     * Matriz para a tela: uma linha por assunto, com o id de cada base.
     * @return list<array{chave:string,papel:string,rotulo:string,fixo:bool,ids:array<int,int>}>
     */
    public static function matriz(DBmysql $db): array
    {
        $m = [];
        foreach (self::linhas($db) as $l) {
            $c = $l['chave'];
            if (!isset($m[$c])) {
                $m[$c] = ['chave' => $c, 'papel' => $l['papel'], 'rotulo' => $l['rotulo'], 'fixo' => isset(self::FIXOS[$c]), 'ids' => [], 'ordem' => $l['ordem']];
            }
            $m[$c]['ids'][$l['base_id']] = $l['ixc_id'];
        }
        uasort($m, static fn ($x, $y) => [$x['papel'] === self::PAPEL_AUDITORIA ? 0 : 1, $x['ordem'], $x['chave']] <=> [$y['papel'] === self::PAPEL_AUDITORIA ? 0 : 1, $y['ordem'], $y['chave']]);
        return array_values(array_map(static function ($x) {
            unset($x['ordem']);
            return $x;
        }, $m));
    }

    /** Para o endpoint do n8n. @return array<string,mixed> */
    public static function paraN8n(DBmysql $db): array
    {
        $codigos = array_column(iterator_to_array($db->request(['SELECT' => ['codigo'], 'FROM' => 'glpi_plugin_painelixc_bases', 'ORDER' => 'ordem']), false), 'codigo');
        return self::payload(self::linhas($db), array_map('strval', $codigos));
    }

    /**
     * Grava o POST da Configuração.
     *   aud_id[chave][baseId]      id de cada base
     *   aud_rotulo[chave]          novo nome
     *   aud_apagar[chave]=1        remove a linha (só as que não são fixas)
     *   aud_novo[k][papel|rotulo], aud_novo[k][id][baseId]   linha nova (papel auditoria|ativacao)
     * @param array<string,mixed> $post @return list<string> avisos para mostrar ao usuário
     */
    public static function salvar(DBmysql $db, array $post): array
    {
        if (!self::existe($db) || !(isset($post['aud_id']) || isset($post['aud_novo']) || isset($post['aud_apagar']) || isset($post['aud_rotulo']))) {
            return [];
        }
        $bases = [];
        foreach ($db->request(['SELECT' => ['id', 'codigo'], 'FROM' => 'glpi_plugin_painelixc_bases']) as $b) {
            $bases[(int) $b['id']] = (string) $b['codigo'];
        }
        $agora = date('Y-m-d H:i:s');
        $existentes = [];
        foreach (self::linhas($db) as $l) {
            $existentes[$l['chave']][$l['base_id']] = $l;
        }

        // apagar (nunca as fixas)
        foreach ((array) ($post['aud_apagar'] ?? []) as $chave => $x) {
            $chave = (string) $chave;
            if (!empty($x) && isset($existentes[$chave]) && !isset(self::FIXOS[$chave])) {
                $db->delete(self::TABELA, ['chave' => $chave]);
                unset($existentes[$chave], $post['aud_id'][$chave], $post['aud_rotulo'][$chave]);
            }
        }
        // editar
        foreach ((array) ($post['aud_id'] ?? []) as $chave => $porBase) {
            $chave = (string) $chave;
            if (!isset($existentes[$chave]) || !is_array($porBase)) {
                continue;
            }
            $papel  = (string) reset($existentes[$chave])['papel'];
            $rotulo = self::rotulo($post['aud_rotulo'][$chave] ?? '');
            if ($rotulo !== '') {   // o nome vale para o assunto em todas as bases
                $db->update(self::TABELA, ['rotulo' => $rotulo, 'date_mod' => $agora], ['chave' => $chave]);
            }
            foreach ($bases as $baseId => $cod) {
                if (!array_key_exists($baseId, $porBase)) {
                    continue;
                }
                $dados = ['ixc_id' => self::id($porBase[$baseId]), 'date_mod' => $agora];
                if ($rotulo !== '') {
                    $dados['rotulo'] = $rotulo;
                }
                if (isset($existentes[$chave][$baseId])) {
                    $db->update(self::TABELA, $dados, ['plugin_painelixc_bases_id' => $baseId, 'chave' => $chave]);
                } else {   // base criada depois da semeadura
                    $ref = reset($existentes[$chave]);
                    $db->insert(self::TABELA, $dados + ['plugin_painelixc_bases_id' => $baseId, 'papel' => $papel, 'chave' => $chave,
                        'rotulo' => $dados['rotulo'] ?? $ref['rotulo'], 'ordem' => $ref['ordem']]);
                }
            }
        }
        // novas
        $ordemMax = 0;
        foreach (self::linhas($db) as $l) {
            $ordemMax = max($ordemMax, $l['ordem']);
        }
        foreach ((array) ($post['aud_novo'] ?? []) as $k => $n) {
            if (!is_array($n)) {
                continue;
            }
            $rotulo = self::rotulo($n['rotulo'] ?? '');
            $ids = [];
            foreach ($bases as $baseId => $cod) {
                $ids[$baseId] = self::id($n['id'][$baseId] ?? 0);
            }
            if ($rotulo === '' && !array_filter($ids)) {
                continue;   // linha em branco
            }
            $papelNovo = ($n['papel'] ?? '') === self::PAPEL_AUDITORIA ? self::PAPEL_AUDITORIA : self::PAPEL_ATIVACAO;
            if ($rotulo === '') {
                $rotulo = $papelNovo === self::PAPEL_AUDITORIA ? 'Auditoria (sem nome)' : 'Ativação (sem nome)';
            }
            $chave = self::chaveNova($rotulo, (string) $k);
            $ordemMax += 10;
            foreach ($ids as $baseId => $id) {
                $db->insert(self::TABELA, ['plugin_painelixc_bases_id' => $baseId, 'papel' => $papelNovo, 'chave' => $chave, 'rotulo' => $rotulo,
                    'ixc_id' => $id, 'ordem' => $ordemMax, 'date_mod' => $agora]);
            }
        }
        return self::conflitos(self::linhas($db));
    }
}
