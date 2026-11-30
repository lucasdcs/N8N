<?php

/**
 * Plugin Orçamentos para GLPI — instalação e desinstalação.
 *
 * @author  SCDell
 * @license GPLv3+
 */

use GlpiPlugin\Orcamentos\Config;
use GlpiPlugin\Orcamentos\Orcamento;
use GlpiPlugin\Orcamentos\Produto;

/**
 * Cria as tabelas, a configuração padrão e o direito do plugin.
 * Pode rodar de novo sem perder dados (só cria o que falta).
 */
function plugin_orcamentos_install(): bool
{
    /** @var \DBmysql $DB */
    global $DB;

    $migration = new Migration(PLUGIN_ORCAMENTOS_VERSION);

    $charset   = DBConnection::getDefaultCharset();
    $collation = DBConnection::getDefaultCollation();
    $sign      = DBConnection::getDefaultPrimaryKeySignOption();
    $tail      = "ENGINE=InnoDB DEFAULT CHARSET={$charset} COLLATE={$collation} ROW_FORMAT=DYNAMIC";

    // Orçamentos (cabeçalho). Os dados do cliente e do vendedor são uma
    // "fotografia" do momento: o PDF antigo não muda se o cadastro mudar.
    if (!$DB->tableExists('glpi_plugin_orcamentos_orcamentos')) {
        $DB->doQuery("CREATE TABLE `glpi_plugin_orcamentos_orcamentos` (
            `id` int {$sign} NOT NULL AUTO_INCREMENT,
            `entities_id` int {$sign} NOT NULL DEFAULT '0',
            `is_recursive` tinyint NOT NULL DEFAULT '0',
            `numero` varchar(20) NOT NULL DEFAULT '',
            `name` varchar(255) DEFAULT NULL,
            `cliente_documento` varchar(50) DEFAULT NULL,
            `cliente_contato` varchar(255) DEFAULT NULL,
            `cliente_telefone` varchar(50) DEFAULT NULL,
            `cliente_email` varchar(255) DEFAULT NULL,
            `cliente_endereco` text,
            `users_id` int {$sign} NOT NULL DEFAULT '0',
            `vendedor_nome` varchar(255) DEFAULT NULL,
            `vendedor_telefone` varchar(50) DEFAULT NULL,
            `vendedor_email` varchar(255) DEFAULT NULL,
            `tickets_id` int {$sign} NOT NULL DEFAULT '0',
            `validade_dias` int NOT NULL DEFAULT '15',
            `pagamento` varchar(255) DEFAULT NULL,
            `prazo_entrega` varchar(255) DEFAULT NULL,
            `observacoes` text,
            `com_plano` tinyint NOT NULL DEFAULT '0',
            `desconto_tipo` varchar(2) NOT NULL DEFAULT '%',
            `desconto_valor` decimal(20,4) NOT NULL DEFAULT '0.0000',
            `subtotal` decimal(20,2) NOT NULL DEFAULT '0.00',
            `desconto` decimal(20,2) NOT NULL DEFAULT '0.00',
            `total` decimal(20,2) NOT NULL DEFAULT '0.00',
            `total_parcelado` decimal(20,2) NOT NULL DEFAULT '0.00',
            `total_mensal` decimal(20,2) NOT NULL DEFAULT '0.00',
            `enviar_cliente` tinyint NOT NULL DEFAULT '0',
            `email_status` text,
            `is_deleted` tinyint NOT NULL DEFAULT '0',
            `date_creation` timestamp NULL DEFAULT NULL,
            `date_mod` timestamp NULL DEFAULT NULL,
            PRIMARY KEY (`id`),
            UNIQUE KEY `numero` (`numero`),
            KEY `name` (`name`),
            KEY `entities_id` (`entities_id`),
            KEY `is_recursive` (`is_recursive`),
            KEY `users_id` (`users_id`),
            KEY `tickets_id` (`tickets_id`),
            KEY `is_deleted` (`is_deleted`),
            KEY `date_creation` (`date_creation`),
            KEY `date_mod` (`date_mod`)
        ) {$tail}");
    }

    // Itens de cada orçamento. "precos" guarda as 4 colunas da planilha
    // (número, texto como "Incluso no plano" ou vazio) em JSON.
    if (!$DB->tableExists('glpi_plugin_orcamentos_itens')) {
        $DB->doQuery("CREATE TABLE `glpi_plugin_orcamentos_itens` (
            `id` int {$sign} NOT NULL AUTO_INCREMENT,
            `plugin_orcamentos_orcamentos_id` int {$sign} NOT NULL DEFAULT '0',
            `ordem` int NOT NULL DEFAULT '0',
            `codigo` varchar(100) DEFAULT NULL,
            `name` varchar(255) DEFAULT NULL,
            `foto` varchar(255) DEFAULT NULL,
            `descricao` text,
            `unidade` varchar(50) DEFAULT NULL,
            `tipo` varchar(100) DEFAULT NULL,
            `categoria` varchar(100) DEFAULT NULL,
            `precos` text,
            `forma` varchar(50) DEFAULT NULL,
            `modalidade` varchar(100) DEFAULT NULL,
            `texto` varchar(255) DEFAULT NULL,
            `cobranca` varchar(20) NOT NULL DEFAULT 'vista',
            `qtd` decimal(20,4) NOT NULL DEFAULT '0.0000',
            `valor` decimal(20,2) NOT NULL DEFAULT '0.00',
            `desconto` decimal(5,2) NOT NULL DEFAULT '0.00',
            `total` decimal(20,2) NOT NULL DEFAULT '0.00',
            PRIMARY KEY (`id`),
            KEY `plugin_orcamentos_orcamentos_id` (`plugin_orcamentos_orcamentos_id`),
            KEY `ordem` (`ordem`)
        ) {$tail}");
    }

    // Catálogo de produtos, copiado da planilha pela sincronização.
    if (!$DB->tableExists('glpi_plugin_orcamentos_produtos')) {
        $DB->doQuery("CREATE TABLE `glpi_plugin_orcamentos_produtos` (
            `id` int {$sign} NOT NULL AUTO_INCREMENT,
            `codigo` varchar(100) NOT NULL DEFAULT '',
            `name` varchar(255) DEFAULT NULL,
            `descricao` text,
            `quantidade` decimal(20,4) NOT NULL DEFAULT '1.0000',
            `unidade` varchar(50) DEFAULT NULL,
            `tipo` varchar(100) DEFAULT NULL,
            `categoria` varchar(100) DEFAULT NULL,
            `precos` text,
            `foto` varchar(255) DEFAULT NULL,
            `foto_origem` text,
            `ordem` int NOT NULL DEFAULT '0',
            `is_active` tinyint NOT NULL DEFAULT '1',
            `date_mod` timestamp NULL DEFAULT NULL,
            PRIMARY KEY (`id`),
            UNIQUE KEY `codigo` (`codigo`),
            KEY `name` (`name`),
            KEY `ordem` (`ordem`),
            KEY `is_active` (`is_active`),
            KEY `date_mod` (`date_mod`)
        ) {$tail}");
    }

    // Configuração padrão: só preenche o que ainda não existe,
    // para uma reinstalação não apagar os ajustes já feitos.
    $atual   = \Config::getConfigurationValues(Config::CONTEXTO);
    $faltam  = array_diff_key(Config::padroes(), $atual);
    if ($faltam !== []) {
        \Config::setConfigurationValues(Config::CONTEXTO, $faltam);
    }

    // Direito novo em todos os perfis: acesso total para quem administra
    // a configuração do GLPI (Super-Admin) e nenhum acesso para os demais.
    // Perfis que já têm o direito (reinstalação) não são alterados.
    $migration->addRight(Orcamento::$rightname, ALLSTANDARDRIGHT, ['config' => UPDATE]);

    // Ação automática que atualiza o catálogo (intervalo da configuração).
    // Na atualização, mantém o intervalo e o estado que já estiverem gravados.
    Produto::registrarCron((int) (\Config::getConfigurationValue(Config::CONTEXTO, 'planilha_minutos') ?: 30));

    // Colunas que a lista mostra por padrão (cada usuário pode mudar depois)
    $existe = countElementsInTable('glpi_displaypreferences', [
        'itemtype' => Orcamento::class,
        'users_id' => 0,
    ]);
    if ($existe === 0) {
        // 1 Número, 3 Cliente, 4 Vendedor, 6/7/8 totais, 15 data de criação
        foreach ([1, 3, 4, 6, 7, 8, 15] as $posicao => $opcao) {
            $DB->insert('glpi_displaypreferences', [
                'itemtype'  => Orcamento::class,
                'num'       => $opcao,
                'rank'      => $posicao + 1,
                'users_id'  => 0,
                'interface' => 'central',
            ]);
        }
    }

    $migration->executeMigration();
    return true;
}

/**
 * Remove tudo o que o plugin criou. ATENÇÃO: apaga os orçamentos e o catálogo.
 */
function plugin_orcamentos_uninstall(): bool
{
    /** @var \DBmysql $DB */
    global $DB;

    foreach (
        [
            'glpi_plugin_orcamentos_itens',
            'glpi_plugin_orcamentos_orcamentos',
            'glpi_plugin_orcamentos_produtos',
        ] as $tabela
    ) {
        if ($DB->tableExists($tabela)) {
            $DB->doQuery("DROP TABLE `{$tabela}`");
        }
    }

    $chaves = array_keys(\Config::getConfigurationValues(Config::CONTEXTO));
    if ($chaves !== []) {
        (new \Config())->deleteConfigurationValues(Config::CONTEXTO, $chaves);
    }

    ProfileRight::deleteProfileRights([Orcamento::$rightname]);

    CronTask::unregister('orcamentos');

    // Fotos do catálogo e arquivos de trabalho
    $pasta = GLPI_PLUGIN_DOC_DIR . '/orcamentos';
    if (is_dir($pasta)) {
        $itens = new RecursiveIteratorIterator(
            new RecursiveDirectoryIterator($pasta, FilesystemIterator::SKIP_DOTS),
            RecursiveIteratorIterator::CHILD_FIRST
        );
        foreach ($itens as $item) {
            $item->isDir() ? @rmdir($item->getPathname()) : @unlink($item->getPathname());
        }
        @rmdir($pasta);
    }

    foreach (['DisplayPreference', 'SavedSearch'] as $itemtype) {
        (new $itemtype())->deleteByCriteria(['itemtype' => Orcamento::class]);
    }

    return true;
}
