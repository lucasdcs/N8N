<?php

/**
 * Plugin Orçamentos para GLPI
 *
 * @author  SCDell
 * @license GPLv3+
 */

namespace GlpiPlugin\Orcamentos;

use RuntimeException;
use Toolbox;

/**
 * Catálogo de produtos: lê a planilha pelo Apps Script, grava em
 * glpi_plugin_orcamentos_produtos e baixa as fotos para dentro do GLPI.
 * Mesma regra do protótipo (server.js, sincronizarCatalogo).
 */
class Catalogo
{
    /** Tamanho máximo de uma foto baixada (bytes). */
    public const FOTO_MAX_BYTES = 5 * 1024 * 1024;

    /** Tipos de imagem aceitos => extensão do arquivo. */
    public const FOTO_TIPOS = [
        'image/jpeg' => 'jpg',
        'image/png'  => 'png',
        'image/webp' => 'webp',
        'image/gif'  => 'gif',
    ];

    /** Formato do nome das fotos gravadas (16 hex do sha1 + extensão). */
    public const FOTO_NOME_REGEX = '/^[0-9a-f]{16}\.(jpg|png|webp|gif)$/';

    public const CHAVE_ULTIMA    = 'catalogo_ultima';
    public const CHAVE_RESULTADO = 'catalogo_resultado';

    /** Pasta das fotos, fora da pasta pública do GLPI. */
    public static function diretorioFotos(): string
    {
        return GLPI_PLUGIN_DOC_DIR . '/orcamentos/fotos';
    }

    /**
     * Pede a lista de produtos ao Apps Script (GET link?senha=...).
     *
     * @param array<string, string> $cfg configuração (Config::valores())
     * @return list<array<string, mixed>>
     */
    public static function buscarPlanilha(array $cfg): array
    {
        $url = trim((string) ($cfg['planilha_url'] ?? ''));
        if ($url === '') {
            throw new RuntimeException(__('O link do script da planilha não está configurado.', 'orcamentos'));
        }
        $senha = (string) ($cfg[Config::CHAVE_SENHA_PLANILHA] ?? '');
        $url  .= (str_contains($url, '?') ? '&' : '?') . 'senha=' . rawurlencode($senha);

        $erro = null;
        $resposta = Toolbox::callCurl($url, [CURLOPT_TIMEOUT => 90], $erro);
        if ($resposta === '' || $resposta === false) {
            throw new RuntimeException(sprintf(
                __('A planilha não respondeu: %s', 'orcamentos'),
                $erro ?: __('resposta vazia', 'orcamentos')
            ));
        }

        $dados = json_decode((string) $resposta, true);
        if (!is_array($dados)) {
            throw new RuntimeException(__('A planilha respondeu algo que não é o catálogo (confira o link e se o script foi publicado como App da Web).', 'orcamentos'));
        }
        if (empty($dados['ok'])) {
            // ex.: "senha inválida" — vem do próprio script
            throw new RuntimeException(sprintf(
                __('O script da planilha recusou: %s', 'orcamentos'),
                (string) ($dados['erro'] ?? __('sem detalhe', 'orcamentos'))
            ));
        }
        if (!isset($dados['itens']) || !is_array($dados['itens'])) {
            throw new RuntimeException(__('A resposta da planilha não tem a lista de itens.', 'orcamentos'));
        }

        return array_values($dados['itens']);
    }

    /**
     * Preço da planilha: número, texto (ex.: "Incluso no plano") ou null
     * (célula vazia = opção não existe). Igual ao limpaPreco() do protótipo.
     */
    public static function normalizarPreco(mixed $v): float|string|null
    {
        if (is_int($v) || is_float($v)) {
            return is_finite((float) $v) ? (float) $v : null;
        }
        if (is_string($v) && trim($v) !== '') {
            return mb_substr(trim($v), 0, 100);
        }
        return null;
    }

    /**
     * Converte um item da planilha nas colunas da tabela.
     * Devolve null para linha sem código (não dá para atualizar depois).
     *
     * @param array<string, mixed> $item
     * @return array<string, mixed>|null
     */
    public static function prepararItem(array $item, int $ordem): ?array
    {
        $texto = static fn ($v, int $max): string => mb_substr(trim(is_scalar($v) ? (string) $v : ''), 0, $max);

        $codigo = $texto($item['codigo'] ?? '', 100);
        if ($codigo === '') {
            return null;
        }
        $precos = is_array($item['precos'] ?? null) ? $item['precos'] : [];
        $qtd    = is_numeric($item['quantidade'] ?? null) ? (float) $item['quantidade'] : 1.0;

        return [
            'codigo'     => $codigo,
            'name'       => $texto($item['nome'] ?? '', 255),
            'descricao'  => $texto($item['descricao'] ?? '', 65000),
            'quantidade' => $qtd > 0 ? $qtd : 1.0,
            'unidade'    => $texto($item['unidade'] ?? '', 50),
            'tipo'       => $texto($item['tipo'] ?? '', 100),
            'categoria'  => $texto($item['categoria'] ?? '', 100),
            'precos'     => json_encode([
                'semPlano'  => self::normalizarPreco($precos['semPlano'] ?? null),
                'comPlano'  => self::normalizarPreco($precos['comPlano'] ?? null),
                'parcelado' => self::normalizarPreco($precos['parcelado'] ?? null),
                'locacao'   => self::normalizarPreco($precos['locacao'] ?? null),
            ], JSON_UNESCAPED_UNICODE),
            'ordem'      => $ordem,
            '_foto_url'  => $texto($item['foto'] ?? '', 4000),
        ];
    }

    /**
     * Baixa uma foto e grava com nome = começo do sha1 do conteúdo
     * (a mesma foto nunca é gravada duas vezes). Devolve o nome do arquivo.
     */
    public static function baixarFoto(string $url): string
    {
        if (!preg_match('#^https?://#i', $url)) {
            throw new RuntimeException(__('link de foto inválido', 'orcamentos'));
        }
        $erro = null;
        $conteudo = Toolbox::callCurl($url, [CURLOPT_TIMEOUT => 30], $erro);
        if (!is_string($conteudo) || $conteudo === '') {
            throw new RuntimeException($erro ?: __('foto vazia', 'orcamentos'));
        }
        if (strlen($conteudo) > self::FOTO_MAX_BYTES) {
            throw new RuntimeException(__('foto maior que 5 MB', 'orcamentos'));
        }
        // O tipo vem do conteúdo, não do cabeçalho (o Drive às vezes não informa).
        $tipo = (new \finfo(FILEINFO_MIME_TYPE))->buffer($conteudo) ?: '';
        if (!isset(self::FOTO_TIPOS[$tipo])) {
            throw new RuntimeException(sprintf(__('não é uma imagem (%s)', 'orcamentos'), $tipo));
        }

        $dir = self::diretorioFotos();
        if (!is_dir($dir) && !@mkdir($dir, 0755, true) && !is_dir($dir)) {
            throw new RuntimeException(sprintf(__('não consegui criar a pasta %s', 'orcamentos'), $dir));
        }
        $nome    = substr(sha1($conteudo), 0, 16) . '.' . self::FOTO_TIPOS[$tipo];
        $destino = $dir . '/' . $nome;
        if (!is_file($destino) && file_put_contents($destino, $conteudo) === false) {
            throw new RuntimeException(sprintf(__('não consegui gravar %s', 'orcamentos'), $destino));
        }
        return $nome;
    }

    /**
     * Sincroniza o catálogo. Só um de cada vez (trava em arquivo).
     * Grava o resultado na configuração e devolve o mesmo resultado.
     *
     * @param list<array<string, mixed>>|null $itens itens já lidos (testes); null = lê a planilha
     * @return array<string, mixed>
     */
    public static function sincronizar(?array $itens = null): array
    {
        /** @var \DBmysql $DB */
        global $DB;

        $inicio    = microtime(true);
        $resultado = [
            'ok' => false, 'total' => 0, 'novos' => 0, 'atualizados' => 0, 'desativados' => 0,
            'ignorados' => 0, 'fotos_baixadas' => 0, 'fotos_falha' => 0, 'erro' => '', 'avisos' => [],
        ];

        $dirTrava = GLPI_PLUGIN_DOC_DIR . '/orcamentos';
        if (!is_dir($dirTrava)) {
            @mkdir($dirTrava, 0755, true);
        }
        $trava = @fopen($dirTrava . '/catalogo.lock', 'c');
        if ($trava === false || !flock($trava, LOCK_EX | LOCK_NB)) {
            $resultado['erro'] = __('Já existe uma atualização do catálogo em andamento.', 'orcamentos');
            return $resultado; // não grava: a outra rodada vai gravar o dela
        }

        try {
            $itens = $itens ?? self::buscarPlanilha(Config::valores());

            $preparados = [];
            foreach ($itens as $i => $item) {
                $linha = is_array($item) ? self::prepararItem($item, (int) $i + 1) : null;
                if ($linha === null) {
                    $resultado['ignorados']++;
                    continue;
                }
                if (isset($preparados[$linha['codigo']])) {
                    $resultado['ignorados']++;
                    $resultado['avisos'][] = sprintf(__('Código repetido na planilha: %s (vale a primeira linha)', 'orcamentos'), $linha['codigo']);
                    continue;
                }
                $preparados[$linha['codigo']] = $linha;
            }
            // Planilha vazia ou ilegível: não desativa o catálogo inteiro.
            if ($preparados === []) {
                throw new RuntimeException(__('A planilha voltou sem nenhum produto com código; o catálogo atual foi mantido.', 'orcamentos'));
            }

            $existentes = [];
            foreach ($DB->request(['FROM' => Produto::getTable()]) as $linha) {
                $existentes[$linha['codigo']] = $linha;
            }

            $tabela = Produto::getTable();
            $agora  = $_SESSION['glpi_currenttime'] ?? date('Y-m-d H:i:s');
            foreach ($preparados as $codigo => $novo) {
                $url   = $novo['_foto_url'];
                unset($novo['_foto_url']);
                $atual = $existentes[$codigo] ?? null;

                // Foto: só baixa de novo se o link mudou ou o arquivo sumiu.
                $novo['foto']        = $atual['foto'] ?? '';
                $novo['foto_origem'] = $atual['foto_origem'] ?? '';
                if ($url === '') {
                    $novo['foto'] = '';
                    $novo['foto_origem'] = '';
                } elseif ($url !== $novo['foto_origem'] || !self::fotoExiste((string) $novo['foto'])) {
                    try {
                        $novo['foto']        = self::baixarFoto($url);
                        $novo['foto_origem'] = $url;
                        $resultado['fotos_baixadas']++;
                    } catch (\Throwable $e) {
                        // mantém a foto anterior (se houver) e tenta de novo na próxima rodada
                        $resultado['fotos_falha']++;
                        if (count($resultado['avisos']) < 20) {
                            $resultado['avisos'][] = sprintf(__('Foto do código %1$s: %2$s', 'orcamentos'), $codigo, $e->getMessage());
                        }
                    }
                }
                $novo['is_active'] = 1;

                if ($atual === null) {
                    $DB->insert($tabela, $novo + ['date_mod' => $agora]);
                    $resultado['novos']++;
                } elseif (self::mudou($atual, $novo)) {
                    $DB->update($tabela, $novo + ['date_mod' => $agora], ['id' => $atual['id']]);
                    $resultado['atualizados']++;
                }
            }

            // Saiu da planilha: desativa (não apaga — orçamentos antigos guardam cópia do item).
            $sumiram = array_diff(array_keys($existentes), array_keys($preparados));
            foreach ($sumiram as $codigo) {
                if ((int) $existentes[$codigo]['is_active'] === 1) {
                    $DB->update($tabela, ['is_active' => 0, 'date_mod' => $agora], ['id' => $existentes[$codigo]['id']]);
                    $resultado['desativados']++;
                }
            }

            $resultado['total'] = count($preparados);
            $resultado['ok']    = true;
        } catch (\Throwable $e) {
            $resultado['erro'] = $e->getMessage();
        } finally {
            flock($trava, LOCK_UN);
            fclose($trava);
        }

        $resultado['segundos'] = round(microtime(true) - $inicio, 1);
        self::gravarResultado($resultado);
        return $resultado;
    }

    public static function fotoExiste(string $nome): bool
    {
        return $nome !== '' && preg_match(self::FOTO_NOME_REGEX, $nome) && is_file(self::diretorioFotos() . '/' . $nome);
    }

    /**
     * @param array<string, mixed> $atual
     * @param array<string, mixed> $novo
     */
    private static function mudou(array $atual, array $novo): bool
    {
        foreach ($novo as $campo => $valor) {
            $antes = $atual[$campo] ?? null;
            if (is_float($valor)) {
                if (abs((float) $antes - $valor) > 0.00001) {
                    return true;
                }
            } elseif ((string) $antes !== (string) $valor) {
                return true;
            }
        }
        return false;
    }

    /** @param array<string, mixed> $resultado */
    private static function gravarResultado(array $resultado): void
    {
        \Config::setConfigurationValues(Config::CONTEXTO, [
            self::CHAVE_ULTIMA    => date('Y-m-d H:i:s'),
            self::CHAVE_RESULTADO => json_encode($resultado, JSON_UNESCAPED_UNICODE),
        ]);
    }

    /**
     * Último resultado gravado (para a tela).
     *
     * @return array<string, mixed>|null
     */
    public static function ultimoResultado(): ?array
    {
        $cfg = \Config::getConfigurationValues(Config::CONTEXTO, [self::CHAVE_ULTIMA, self::CHAVE_RESULTADO]);
        $r   = json_decode((string) ($cfg[self::CHAVE_RESULTADO] ?? ''), true);
        if (!is_array($r)) {
            return null;
        }
        $r['quando'] = (string) ($cfg[self::CHAVE_ULTIMA] ?? '');
        return $r;
    }
}
