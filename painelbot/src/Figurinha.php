<?php

namespace GlpiPlugin\Painelbot;

/**
 * 0.6.4 — figurinha das mensagens novas (resp.N). O arquivo chega em base64 dentro do JSON (como o PDF do FAC) e o painel
 * converte aqui, com o GD do PHP, para o que o WhatsApp exige de figurinha parada: WebP 512x512 (imagem inteira, centralizada,
 * fundo transparente) com até 100 KB. O WAHA (/api/sendSticker) não converte nada.
 *
 * Regras puras (sem banco) para o harness testar.
 */
final class Figurinha
{
    public const MAX_ENVIO = 5 * 1024 * 1024;   // arquivo enviado (PNG, JPG ou WebP)
    public const MAX_WEBP = 100 * 1024;         // limite do WhatsApp para figurinha parada
    public const LADO = 512;
    public const MAX_PIXELS = 16_000_000;       // 4000x4000 (~64 MB no GD): acima disso arrisca estourar a memória do PHP
    public const ORDENS = ['depois', 'antes'];  // em relação ao texto; o padrão é a primeira

    /** O PHP tem o que precisa para converter? (php-gd com WebP) */
    public static function suportado(): bool
    {
        return function_exists('imagecreatefromstring') && function_exists('imagewebp') && function_exists('imagecreatetruecolor');
    }

    public static function ordem(mixed $o): string
    {
        return in_array($o, self::ORDENS, true) ? (string) $o : self::ORDENS[0];
    }

    /** Nome do arquivo só para mostrar na tela. */
    public static function nome(string $n): string
    {
        $n = basename(str_replace('\\', '/', $n));
        $n = trim(preg_replace('/[^\p{L}\p{N} ._()-]+/u', '_', $n) ?? '');
        return mb_substr($n !== '' ? $n : 'figurinha', 0, 120);
    }

    /**
     * Lê o {nome, base64} da tela e devolve a figurinha pronta. @return array{0:string,1:string} [webp, nome original]
     */
    public static function ler(mixed $f): array
    {
        if (!is_array($f) || !isset($f['base64'])) {
            throw new ErroDeUso('Figurinha não recebida. Escolha o arquivo de novo.');
        }
        $b64 = preg_replace('/\s+/', '', (string) $f['base64']) ?? '';
        if ($b64 === '' || strlen($b64) > (int) (self::MAX_ENVIO * 4 / 3) + 8) {
            throw new ErroDeUso('Imagem vazia ou maior que ' . (self::MAX_ENVIO / 1048576) . ' MB.');
        }
        $bin = base64_decode($b64, true);
        if ($bin === false || $bin === '') {
            throw new ErroDeUso('Imagem corrompida no envio. Escolha o arquivo de novo.');
        }
        if (strlen($bin) > self::MAX_ENVIO) {
            throw new ErroDeUso('Imagem maior que ' . (self::MAX_ENVIO / 1048576) . ' MB.');
        }
        return [self::converter($bin), self::nome((string) ($f['nome'] ?? 'figurinha'))];
    }

    /** WebP animado (tem quadros ANMF)? */
    public static function animada(string $bin): bool
    {
        return str_starts_with($bin, 'RIFF') && substr($bin, 8, 4) === 'WEBP' && (str_contains($bin, 'ANMF') || str_contains(substr($bin, 0, 64), 'ANIM'));
    }

    /** PNG, JPG ou WebP parado -> WebP 512x512 de até 100 KB. */
    public static function converter(string $bin): string
    {
        if (!self::suportado()) {
            throw new ErroDeUso('O PHP deste servidor está sem suporte a WebP (php-gd). Peça para instalar o pacote php-gd e reiniciar o Apache.');
        }
        if (self::animada($bin)) {
            throw new ErroDeUso('Figurinha animada não é aceita: use uma imagem parada (PNG, JPG ou WebP).');
        }
        $info = @getimagesizefromstring($bin);
        $tipos = [IMAGETYPE_PNG => 'PNG', IMAGETYPE_JPEG => 'JPG', IMAGETYPE_WEBP => 'WebP'];
        if (!$info || !isset($tipos[$info[2]])) {
            throw new ErroDeUso('O arquivo não é uma imagem PNG, JPG ou WebP.');
        }
        [$w, $h] = [(int) $info[0], (int) $info[1]];
        if ($w < 1 || $h < 1 || $w * $h > self::MAX_PIXELS) {
            throw new ErroDeUso('Imagem grande demais (' . $w . 'x' . $h . ' pixels). Diminua para até uns 4000x4000 (uma foto de celular de 12 MP passa).');
        }
        $src = @imagecreatefromstring($bin);
        if (!$src) {
            throw new ErroDeUso('Não deu para abrir a imagem (' . $tipos[$info[2]] . '). Tente salvar de novo como PNG.');
        }
        if ($info[2] === IMAGETYPE_JPEG) {
            $src = self::girarJpeg($src, $bin);
            [$w, $h] = [imagesx($src), imagesy($src)];
        }
        if (!imageistruecolor($src)) {
            imagepalettetotruecolor($src);
        }
        $dst = imagecreatetruecolor(self::LADO, self::LADO);
        imagealphablending($dst, false);
        imagesavealpha($dst, true);
        imagefill($dst, 0, 0, imagecolorallocatealpha($dst, 0, 0, 0, 127));
        $esc = min(self::LADO / $w, self::LADO / $h);   // imagem inteira dentro do quadrado (aumenta as pequenas)
        $nw = max(1, (int) round($w * $esc));
        $nh = max(1, (int) round($h * $esc));
        imagecopyresampled($dst, $src, intdiv(self::LADO - $nw, 2), intdiv(self::LADO - $nh, 2), 0, 0, $nw, $nh, $w, $h);
        imagedestroy($src);
        $out = '';
        foreach ([90, 80, 70, 60, 50, 40, 30] as $q) {
            ob_start();
            imagewebp($dst, null, $q);
            $out = (string) ob_get_clean();
            if ($out !== '' && strlen($out) <= self::MAX_WEBP) {
                break;
            }
        }
        imagedestroy($dst);
        if ($out === '' || !str_starts_with($out, 'RIFF') || substr($out, 8, 4) !== 'WEBP') {
            throw new ErroDeUso('Falhou a conversão para WebP. Tente outra imagem (PNG).');
        }
        if (strlen($out) > self::MAX_WEBP) {
            throw new ErroDeUso('Mesmo comprimida, a figurinha passa de 100 KB (limite do WhatsApp). Use uma imagem mais simples.');
        }
        return $out;
    }

    /** Foto de celular: aplica a rotação do EXIF (senão a figurinha sai deitada). */
    private static function girarJpeg(\GdImage $src, string $bin): \GdImage
    {
        if (!function_exists('exif_read_data')) {
            return $src;
        }
        $exif = @exif_read_data('data://image/jpeg;base64,' . base64_encode($bin));
        $o = (int) ($exif['Orientation'] ?? 1);
        $graus = [3 => 180, 6 => -90, 8 => 90][$o] ?? 0;
        if ($graus === 0) {
            return $src;
        }
        $r = imagerotate($src, $graus, 0);
        return $r ?: $src;
    }
}
