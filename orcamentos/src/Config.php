<?php

/**
 * Plugin Orçamentos para GLPI
 *
 * @author  SCDell
 * @license GPLv3+
 */

namespace GlpiPlugin\Orcamentos;

use CommonGLPI;
use GLPIKey;
use Glpi\Application\View\TemplateRenderer;
use Session;

/**
 * Configuração do plugin, guardada na tabela de configuração do GLPI
 * (contexto "plugin:orcamentos"). Substitui o antigo config.json.
 */
class Config extends CommonGLPI
{
    public const CONTEXTO = 'plugin:orcamentos';
    public const CHAVE_SENHA_PLANILHA = 'planilha_senha';

    public static $rightname = 'config';

    public static function getTypeName($nb = 0)
    {
        return __('Configuração de orçamentos comerciais', 'orcamentos');
    }

    /**
     * Valores iniciais (os mesmos do config.json do sistema antigo,
     * sem as senhas e sem os dados que dependem da empresa).
     *
     * @return array<string, string>
     */
    public static function padroes(): array
    {
        return [
            'empresa_nome'          => '',
            'empresa_cnpj'          => '',
            'empresa_telefone'      => '',
            'empresa_email'         => '',
            'empresa_site'          => '',
            'empresa_endereco'      => '',
            'cor_principal'         => '#12355B',
            'cor_destaque'          => '#379BA0',
            'cor_fundo'             => '#F4F6F9',
            'validade_dias'         => '15',
            'pagamento'             => 'Boleto ou PIX - 28 dias',
            'prazo_entrega'         => 'Até 10 dias úteis após aprovação',
            'observacoes'           => 'Valores sujeitos a alteração sem aviso prévio após o vencimento desta proposta.',
            'planilha_url'          => '',
            self::CHAVE_SENHA_PLANILHA => '',
            'planilha_minutos'      => '30',
            'email_remetente'       => '',
            'email_copia'           => '',
        ];
    }

    /**
     * Configuração atual, já com os padrões para o que faltar.
     * A senha da planilha volta decifrada.
     *
     * @return array<string, string>
     */
    public static function valores(): array
    {
        $salvos  = \Config::getConfigurationValues(self::CONTEXTO);
        $valores = array_merge(self::padroes(), array_map('strval', $salvos));

        $senha = $valores[self::CHAVE_SENHA_PLANILHA];
        $valores[self::CHAVE_SENHA_PLANILHA] = $senha !== '' ? (string) (new GLPIKey())->decrypt($senha) : '';

        return $valores;
    }

    /**
     * Limpa e valida o que veio do formulário.
     * Devolve [valores_para_gravar, lista_de_erros].
     *
     * @param array<string, mixed> $entrada
     * @return array{0: array<string, string>, 1: string[]}
     */
    public static function prepararParaGravar(array $entrada): array
    {
        $erros   = [];
        $gravar  = [];
        $texto   = static fn ($v): string => trim((string) $v);

        foreach (array_keys(self::padroes()) as $chave) {
            if ($chave === self::CHAVE_SENHA_PLANILHA || !array_key_exists($chave, $entrada)) {
                continue;
            }
            $gravar[$chave] = $texto($entrada[$chave]);
        }

        foreach (['cor_principal', 'cor_destaque', 'cor_fundo'] as $cor) {
            if (isset($gravar[$cor]) && !preg_match('/^#[0-9a-fA-F]{6}$/', $gravar[$cor])) {
                $erros[] = sprintf(__('Cor inválida em "%s": use o formato #RRGGBB.', 'orcamentos'), $cor);
                unset($gravar[$cor]);
            }
        }

        if (isset($gravar['validade_dias'])) {
            $dias = (int) $gravar['validade_dias'];
            if ($dias < 1 || $dias > 365) {
                $erros[] = __('A validade deve ficar entre 1 e 365 dias.', 'orcamentos');
                unset($gravar['validade_dias']);
            } else {
                $gravar['validade_dias'] = (string) $dias;
            }
        }

        if (isset($gravar['planilha_minutos'])) {
            $min = (int) $gravar['planilha_minutos'];
            if ($min < 5 || $min > 1440) {
                $erros[] = __('A atualização do catálogo deve ficar entre 5 e 1440 minutos.', 'orcamentos');
                unset($gravar['planilha_minutos']);
            } else {
                $gravar['planilha_minutos'] = (string) $min;
            }
        }

        if (isset($gravar['planilha_url']) && $gravar['planilha_url'] !== ''
            && !preg_match('#^https://script\.google\.com/#', $gravar['planilha_url'])) {
            $erros[] = __('O link do script deve começar com https://script.google.com/', 'orcamentos');
            unset($gravar['planilha_url']);
        }

        foreach (['empresa_email', 'email_copia'] as $campo) {
            if (isset($gravar[$campo]) && $gravar[$campo] !== '' && !filter_var($gravar[$campo], FILTER_VALIDATE_EMAIL)) {
                $erros[] = sprintf(__('E-mail inválido: %s', 'orcamentos'), $gravar[$campo]);
                unset($gravar[$campo]);
            }
        }

        // Senha: campo vazio mantém a atual; a caixa "apagar" remove.
        if (!empty($entrada['_apagar_senha'])) {
            $gravar[self::CHAVE_SENHA_PLANILHA] = '';
        } elseif ($texto($entrada[self::CHAVE_SENHA_PLANILHA] ?? '') !== '') {
            $gravar[self::CHAVE_SENHA_PLANILHA] = $texto($entrada[self::CHAVE_SENHA_PLANILHA]);
        }

        return [$gravar, $erros];
    }

    /**
     * Mostra o formulário de configuração.
     */
    public static function mostrarFormulario(): void
    {
        $valores = self::valores();
        $temSenha = $valores[self::CHAVE_SENHA_PLANILHA] !== '';
        // A senha nunca vai para a tela.
        $valores[self::CHAVE_SENHA_PLANILHA] = '';

        TemplateRenderer::getInstance()->display('@orcamentos/config.html.twig', [
            'acao'      => '/plugins/orcamentos/front/config.form.php',
            'valores'   => $valores,
            'tem_senha' => $temSenha,
            'chave_senha' => self::CHAVE_SENHA_PLANILHA,
            'pode_editar' => Session::haveRight('config', UPDATE),
        ]);
    }
}
