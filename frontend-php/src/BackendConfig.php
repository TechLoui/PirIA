<?php
declare(strict_types=1);

namespace PiriTour;

use RuntimeException;
use Throwable;

/** Server configuration only: never serialize this class into browser assets. */
final class BackendConfig
{
    public const DEFAULT_BASE_URL = 'https://api.piritur.com.br';
    public const DEFAULT_PUBLIC_ORIGIN = 'https://piritur.com.br';

    private static function unavailable(): RuntimeException
    {
        return new RuntimeException('A configuração privada da conexão não está disponível.');
    }

    private static function config(): array
    {
        $explicit = getenv('PIRITUR_PRIVATE_CONFIG');
        if ($explicit !== false && $explicit !== '') {
            if (!preg_match('~^(?:[A-Za-z]:[\\\\/]|/)~D', $explicit) || str_contains($explicit, "\0")) throw self::unavailable();
            $paths = [$explicit];
        } else {
            $paths = [__DIR__ . '/../private/backend.php'];
            if (basename(__DIR__) === '_app') $paths[] = dirname(__DIR__, 2) . '/.piritur/backend.php';
        }
        foreach ($paths as $path) {
            if (!is_file($path)) {
                if ($explicit !== false && $explicit !== '') throw self::unavailable();
                continue;
            }
            if (!is_readable($path)) throw self::unavailable();
            try { $config = require $path; } catch (Throwable) { throw self::unavailable(); }
            if (!is_array($config) || array_is_list($config) && $config !== []) throw self::unavailable();
            return $config;
        }
        return [];
    }

    private static function value(array $names, string $field, string $default = ''): string
    {
        foreach ($names as $name) {
            $value = getenv($name);
            if ($value !== false && $value !== '') return $value;
        }
        $value = self::config()[$field] ?? $default;
        if (!is_string($value)) throw self::unavailable();
        return $value;
    }

    private static function origin(string $value, array $local = []): string
    {
        if ($value === '' || strlen($value) > 2048 || preg_match('/[^\x21-\x7e]/', $value)) throw self::unavailable();
        if (in_array($value, $local, true)) return $value;
        $parts = parse_url($value);
        if (!is_array($parts) || ($parts['scheme'] ?? '') !== 'https' || isset($parts['user'], $parts['pass']) || isset($parts['user']) || isset($parts['pass']) || isset($parts['query']) || isset($parts['fragment']) || isset($parts['port']) && $parts['port'] !== 443 || !in_array($parts['path'] ?? '', ['', '/'], true)) throw self::unavailable();
        $host = strtolower($parts['host'] ?? '');
        if (strlen($host) > 253 || !preg_match('/^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z](?:[a-z0-9-]{0,61}[a-z0-9])?$/D', $host)) throw self::unavailable();
        return 'https://' . $host;
    }

    public static function baseUrl(): string
    {
        return self::origin(self::value(['PIRITUR_BACKEND_URL'], 'backend_url', self::DEFAULT_BASE_URL), ['http://127.0.0.1:8093']);
    }

    public static function publicOrigin(): string
    {
        return self::origin(self::value(['PIRITUR_PUBLIC_ORIGIN'], 'public_origin', self::DEFAULT_PUBLIC_ORIGIN), ['http://localhost:8086']);
    }

    public static function allowedOrigins(): array
    {
        $origins = [self::publicOrigin(), self::DEFAULT_PUBLIC_ORIGIN, 'http://localhost:8086'];
        $preview = self::value(['PIRITUR_PREVIEW_ORIGIN'], 'preview_origin');
        if ($preview !== '') $origins[] = self::origin($preview);
        return array_values(array_unique($origins));
    }

    public static function bridgeKey(): string
    {
        $key = self::value(['PIRITUR_HOSTINGER_BRIDGE_KEY', 'PIRITUR_BRIDGE_KEY', 'NAGABOT_HOSTINGER_BRIDGE_KEY'], 'bridge_key');
        if ($key !== '' && !preg_match('/^[\x21-\x7e]{24,256}$/D', $key)) throw self::unavailable();
        return $key;
    }

    public static function headers(): array
    {
        $key = self::bridgeKey();
        if ($key === '') return [];
        $headers = ['X-Piritur-Bridge: ' . $key];
        $ip = $_SERVER['REMOTE_ADDR'] ?? null;
        if (is_string($ip) && filter_var($ip, FILTER_VALIDATE_IP) !== false) $headers[] = 'X-Piritur-Client-IP: ' . $ip;
        return $headers;
    }

    private static function validPath(string $path): bool
    {
        return preg_match('~^/api/(?:[A-Za-z0-9_-]+/)*[A-Za-z0-9_.-]+$~D', $path) === 1 && !in_array('.', explode('/', $path), true) && !in_array('..', explode('/', $path), true);
    }

    public static function endpoint(string $path): string
    {
        if (!self::validPath($path)) throw self::unavailable();
        return self::baseUrl() . $path;
    }

    public static function allowedEndpoint(string $url, string $path): bool
    {
        if (!self::validPath($path)) return false;
        try { return $url === self::endpoint($path) || $url === 'http://127.0.0.1:8093' . $path; }
        catch (Throwable) { return false; }
    }
}
