<?php

/**
 * Plugin Orçamentos para GLPI
 *
 * @author  SCDell
 * @license GPLv3+
 */

namespace GlpiPlugin\Orcamentos;

use CommonDBTM;
use CronTask;
use Glpi\Application\View\TemplateRenderer;
use Session;

/**
 * Produto do catálogo (cópia da planilha). Não é editado no GLPI:
 * a planilha é a fonte; aqui só se consulta e se manda atualizar.
 */
class Produto extends CommonDBTM
{
    /** Quem vê orçamentos vê o catálogo; quem cria orçamento pode atualizar. */
    public static $rightname = 'plugin_orcamentos_orcamento';

    public const CRON_NOME = 'sincronizarCatalogo';

    public static function getTypeName($nb = 0)
    {
        return _n('Produto do catálogo', 'Catálogo de produtos', $nb, 'orcamentos');
    }

    public static function getIcon()
    {
        return 'ti ti-packages';
    }

    /** Sem cadastro manual: os produtos vêm da planilha. */
    public static function getForbiddenActionsForMenu()
    {
        return ['add', 'template'];
    }

    public static function canCreate(): bool
    {
        return false;
    }

    public static function podeAtualizarCatalogo(): bool
    {
        return Session::haveRight(self::$rightname, CREATE);
    }

    // ------------------------------------------------------------------
    // Ação automática (Configurar > Ações automáticas > sincronizarCatalogo)
    // ------------------------------------------------------------------

    public static function cronInfo($name)
    {
        if ($name === self::CRON_NOME) {
            return ['description' => __('Atualiza o catálogo de produtos a partir da planilha (Orçamentos comerciais)', 'orcamentos')];
        }
        return [];
    }

    /**
     * @return int 1 = fez, 0 = nada a fazer, -1 = erro
     */
    public static function cronSincronizarCatalogo(CronTask $task): int
    {
        if (trim(Config::valores()['planilha_url']) === '') {
            $task->log(__('Link da planilha não configurado: nada a fazer.', 'orcamentos'));
            return 0;
        }
        $r = Catalogo::sincronizar();
        if (!$r['ok']) {
            $task->log($r['erro']);
            return -1;
        }
        $task->addVolume((int) $r['total']);
        $task->log(self::resumo($r));
        return 1;
    }

    /** Registra (ou ajusta) a ação automática com o intervalo da configuração. */
    public static function registrarCron(int $minutos): void
    {
        $frequencia = max(5, $minutos) * MINUTE_TIMESTAMP;
        $cron = new CronTask();
        if ($cron->getFromDBbyName(self::class, self::CRON_NOME)) {
            if ((int) $cron->fields['frequency'] !== $frequencia) {
                $cron->update(['id' => $cron->getID(), 'frequency' => $frequencia]);
            }
            return;
        }
        CronTask::register(self::class, self::CRON_NOME, $frequencia, [
            'comment' => __('Lê a planilha de produtos pelo Apps Script e baixa as fotos.', 'orcamentos'),
            'mode'    => CronTask::MODE_INTERNAL,
            'state'   => CronTask::STATE_WAITING,
        ]);
    }

    /** @param array<string, mixed> $r */
    public static function resumo(array $r): string
    {
        return sprintf(
            __('%1$d produtos: %2$d novos, %3$d alterados, %4$d desativados; %5$d fotos baixadas, %6$d com erro; %7$d linhas ignoradas.', 'orcamentos'),
            $r['total'] ?? 0,
            $r['novos'] ?? 0,
            $r['atualizados'] ?? 0,
            $r['desativados'] ?? 0,
            $r['fotos_baixadas'] ?? 0,
            $r['fotos_falha'] ?? 0,
            $r['ignorados'] ?? 0
        );
    }

    // ------------------------------------------------------------------
    // Tela
    // ------------------------------------------------------------------

    /**
     * Produtos para a tela, na ordem da planilha.
     *
     * @return list<array<string, mixed>>
     */
    public static function listar(bool $incluirInativos = false): array
    {
        /** @var \DBmysql $DB */
        global $DB;

        $where = $incluirInativos ? [] : ['is_active' => 1];
        $lista = [];
        foreach ($DB->request(['FROM' => self::getTable(), 'WHERE' => $where, 'ORDER' => ['is_active DESC', 'ordem', 'name']]) as $p) {
            $p['precos'] = json_decode((string) $p['precos'], true) ?: [];
            $p['precos_tela'] = [];
            foreach (['semPlano', 'comPlano', 'parcelado', 'locacao'] as $chave) {
                $p['precos_tela'][$chave] = self::precoParaTela($p['precos'][$chave] ?? null);
            }
            $p['foto_url'] = Catalogo::fotoExiste((string) $p['foto'])
                ? '/plugins/orcamentos/front/foto.php?f=' . rawurlencode((string) $p['foto'])
                : '';
            $lista[] = $p;
        }
        return $lista;
    }

    /**
     * Preço da planilha para a tela: número em R$, texto como veio, vazio = "—".
     *
     * @return array{tipo: string, texto: string}
     */
    public static function precoParaTela(mixed $v): array
    {
        if (is_int($v) || is_float($v)) {
            return ['tipo' => 'numero', 'texto' => 'R$ ' . number_format((float) $v, 2, ',', '.')];
        }
        if (is_string($v) && trim($v) !== '') {
            return ['tipo' => 'texto', 'texto' => trim($v)];
        }
        return ['tipo' => 'vazio', 'texto' => ''];
    }

    public static function mostrarPagina(bool $incluirInativos = false): void
    {
        $cron = new CronTask();
        $temCron = $cron->getFromDBbyName(self::class, self::CRON_NOME);
        $cfg = Config::valores();
        $ultimo = Catalogo::ultimoResultado();

        TemplateRenderer::getInstance()->display('@orcamentos/produtos.html.twig', [
            'produtos'          => self::listar($incluirInativos),
            'inativos'          => $incluirInativos,
            'ultimo'            => $ultimo,
            'resumo'            => $ultimo !== null ? self::resumo($ultimo) : '',
            'pode_atualizar'    => self::podeAtualizarCatalogo(),
            'configurado'       => trim($cfg['planilha_url']) !== '',
            'minutos'           => (int) $cfg['planilha_minutos'],
            'cron_id'           => $temCron ? $cron->getID() : 0,
            'cron_ativo'        => $temCron && (int) $cron->fields['state'] !== CronTask::STATE_DISABLE,
            'pode_config'       => Session::haveRight('config', UPDATE),
        ]);
    }
}
