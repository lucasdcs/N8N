<?php

/**
 * Plugin Orçamentos para GLPI
 *
 * Monta propostas comerciais com os produtos da planilha, gera o PDF
 * e envia por e-mail, usando o login e os perfis do próprio GLPI.
 *
 * @author  SCDell
 * @license GPLv3+
 */

use Glpi\Plugin\Hooks;
use GlpiPlugin\Orcamentos\Config;
use GlpiPlugin\Orcamentos\Orcamento;
use GlpiPlugin\Orcamentos\Produto;
use GlpiPlugin\Orcamentos\ProfileRights;

define('PLUGIN_ORCAMENTOS_VERSION', '0.3.0');
// Versão mínima do GLPI (inclusiva) e máxima (exclusiva)
define('PLUGIN_ORCAMENTOS_MIN_GLPI', '11.0.0');
define('PLUGIN_ORCAMENTOS_MAX_GLPI', '11.0.99');

/**
 * Registra classes, menu e ganchos do plugin.
 */
function plugin_init_orcamentos(): void
{
    /** @var array $PLUGIN_HOOKS */
    global $PLUGIN_HOOKS;

    $PLUGIN_HOOKS[Hooks::CSRF_COMPLIANT]['orcamentos'] = true;

    // A senha da planilha é gravada criptografada com a chave do GLPI
    $PLUGIN_HOOKS[Hooks::SECURED_CONFIGS]['orcamentos'] = [Config::CHAVE_SENHA_PLANILHA];

    // Aba "Orçamentos comerciais" na tela de cada perfil, para liberar os direitos
    Plugin::registerClass(ProfileRights::class, ['addtabon' => [\Profile::class]]);

    // Menu Gestão > Orçamentos comerciais e Gestão > Catálogo de produtos. O nome não pode ser só "Orçamentos":
    // o GLPI já tem Gestão > Orçamentos (verbas). Só aparece para quem tem o direito de ver.
    // (só aparece para quem tem o direito de ver)
    if (Orcamento::canView()) {
        $PLUGIN_HOOKS[Hooks::MENU_TOADD]['orcamentos'] = ['management' => [Orcamento::class, Produto::class]];
    }

    // Página de configuração (botão de engrenagem em Configurar > Plugins)
    if (Session::haveRight('config', UPDATE)) {
        $PLUGIN_HOOKS[Hooks::CONFIG_PAGE]['orcamentos'] = 'front/config.form.php';
    }
}

/**
 * Nome, versão e requisitos do plugin.
 */
function plugin_version_orcamentos(): array
{
    return [
        'name'         => 'Orçamentos comerciais',
        'version'      => PLUGIN_ORCAMENTOS_VERSION,
        'author'       => 'SCDell',
        'license'      => 'GPLv3+',
        'homepage'     => '',
        'requirements' => [
            'glpi' => [
                'min' => PLUGIN_ORCAMENTOS_MIN_GLPI,
                'max' => PLUGIN_ORCAMENTOS_MAX_GLPI,
            ],
            'php'  => [
                'exts' => [
                    'curl' => ['required' => true],
                ],
            ],
        ],
    ];
}

function plugin_orcamentos_check_prerequisites(): bool
{
    return true;
}

function plugin_orcamentos_check_config($verbose = false): bool
{
    return true;
}
