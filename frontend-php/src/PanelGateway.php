<?php
declare(strict_types=1);
namespace PiriTour;

use Closure;
use RuntimeException;
use Throwable;

require_once __DIR__ . '/BackendConfig.php';
require_once __DIR__ . '/ChatGateway.php';

final class PanelError extends RuntimeException
{
    public function __construct(public readonly string $publicCode, public readonly int $httpStatus, string $message) { parent::__construct($message); }
}

/** A same-origin, bounded bridge; application authentication remains mandatory upstream. */
final class PanelGateway
{
    public const MAX_BODY_BYTES = 11571200;
    private const MAX_RESPONSE_BYTES = 12582912;
    private readonly Closure $transport;
    public function __construct(?callable $transport = null) { $this->transport = Closure::fromCallable($transport ?? [self::class, 'httpRequest']); }
    private static function reject(int $status = 422): never { throw new PanelError('PANEL_REQUEST_REJECTED', $status, 'Abra o painel pelo endereço do PiriTur.'); }
    private static function unavailable(): PanelError { return new PanelError('PANEL_UNAVAILABLE', 503, 'Não foi possível conectar ao painel. Tente novamente em instantes.'); }

    public function forward(array $server, string $body): array
    {
        $method = $server['REQUEST_METHOD'] ?? '';
        if (!in_array($method, ['GET', 'POST', 'PUT', 'PATCH'], true)) self::reject(405);
        $uri = $server['REQUEST_URI'] ?? '';
        if (!is_string($uri) || strlen($uri) > 8192 || preg_match('/[\x00-\x20\x7f\\\\#]/', $uri)) self::reject();
        [$path, $query] = array_pad(explode('?', $uri, 2), 2, '');
        if (!str_starts_with($path, '/painel/api/') || str_contains($path, '..') || str_contains($path, '//') || str_contains($path, '%')) self::reject();
        $path = substr($path, strlen('/painel'));
        if (!preg_match('~^/api/(?:nagabot(?:/[A-Za-z0-9_.-]+)*|piria/(?:access-activation|ipag/callback|(?:media|branding)/[A-Za-z0-9_-]+/[A-Za-z0-9_-]+))$~D', $path)) self::reject(404);
        $callback = $path === '/api/piria/ipag/callback';
        if ($callback && $method !== 'POST') self::reject(405);
        try { $origin = ChatGateway::requestOrigin($server, $callback ? 'GET' : $method); } catch (Throwable) { self::reject(403); }
        if (preg_match('/%(?![0-9a-fA-F]{2})/', $query) || preg_match('/%0[ad]/i', $query)) self::reject();
        $binary = preg_match('~^/api/(?:piria/(?:media|branding)/|nagabot/admin/crm/prospects/[A-Za-z0-9_-]+/onboarding/photos/[A-Za-z0-9_-]+$|nagabot/tenants/[A-Za-z0-9_-]+/(?:(?:media|branding)/[A-Za-z0-9_-]+/content|workspace/report\.pdf)$)~', $path) === 1;
        if ($binary && $method !== 'GET') self::reject(405);
        $maxBody = $callback ? 262144 : ($path === '/api/piria/access-activation' ? 2048 : ($method === 'POST' && preg_match('~^/api/nagabot/tenants/[A-Za-z0-9_-]+/(?:media|branding)$~D', $path) ? self::MAX_BODY_BYTES : 32768));
        if (strlen($body) > $maxBody || isset($server['CONTENT_LENGTH']) && (!ctype_digit((string)$server['CONTENT_LENGTH']) || (int)$server['CONTENT_LENGTH'] > $maxBody)) self::reject(413);
        if ($method === 'GET' && $body !== '') self::reject();
        if ($method !== 'GET' && strtolower(trim(explode(';', (string)($server['CONTENT_TYPE'] ?? ''))[0])) !== 'application/json') self::reject(415);
        if ($body !== '') { try { $decoded = json_decode($body, true, 64, JSON_THROW_ON_ERROR); if (!is_array($decoded)) self::reject(); } catch (PanelError $error) { throw $error; } catch (Throwable) { self::reject(); } }
        $key = BackendConfig::bridgeKey();
        $headers = ['Accept: ' . ($binary ? '*/*' : 'application/json'), 'Origin: ' . ($key !== '' ? BackendConfig::publicOrigin() : $origin), 'User-Agent: PiriTur-Panel/1.0'];
        if ($method !== 'GET') $headers[] = 'Content-Type: application/json';
        if ($key !== '') $headers[] = 'X-Piritur-Bridge: ' . $key;
        $clientIp = $server['REMOTE_ADDR'] ?? '';
        if ($key !== '' && is_string($clientIp) && filter_var($clientIp, FILTER_VALIDATE_IP)) $headers[] = 'X-Piritur-Client-IP: ' . $clientIp;
        $cookies = [];
        foreach (explode(';', $callback ? '' : (string)($server['HTTP_COOKIE'] ?? '')) as $cookie) {
            $cookie = trim($cookie);
            if (str_starts_with($cookie, '__Host-nagabot_session=')) $cookies[] = $cookie;
        }
        if (count($cookies) > 1) self::reject(403);
        if ($cookies !== []) {
            if (strlen($cookies[0]) > 4200 || !preg_match('/^__Host-nagabot_session=[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/D', $cookies[0])) self::reject(403);
            $headers[] = 'Cookie: ' . $cookies[0];
        }
        if ($path === '/api/piria/access-activation') {
            $token = $server['HTTP_X_ACCESS_TOKEN'] ?? '';
            if (!is_string($token) || !preg_match('/^[A-Za-z0-9_-]{43}$/D', $token)) self::reject();
            $headers[] = 'X-Access-Token: ' . $token;
        }
        if ($callback) {
            $signature = $server['HTTP_X_IPAG_SIGNATURE'] ?? '';
            if (!is_string($signature) || !preg_match('/^[\x21-\x7e]{1,2048}$/D', $signature) || ($server['HTTP_X_IPAG_EVENT'] ?? '') !== 'TransactionCallback') self::reject();
            $headers[] = 'X-Ipag-Signature: ' . $signature;
            $headers[] = 'X-Ipag-Event: TransactionCallback';
        }
        $url = BackendConfig::endpoint($path) . ($query !== '' ? '?' . $query : '');
        try { $raw = ($this->transport)($method, $url, $method === 'GET' ? null : $body, $headers, self::MAX_RESPONSE_BYTES); }
        catch (Throwable) { throw self::unavailable(); }
        $status = $raw['status'] ?? 0; $content = $raw['body'] ?? null;
        if (!is_int($status) || $status < 200 || $status > 599 || $status >= 300 && $status < 400 || !is_string($content) || strlen($content) > self::MAX_RESPONSE_BYTES) throw self::unavailable();
        $type = strtolower(trim(explode(';', (string)($raw['type'] ?? ''))[0]));
        $allowedTypes = $binary && $status < 400 ? [str_ends_with($path, '/report.pdf') ? 'application/pdf' : 'image/webp'] : ['application/json'];
        if (!in_array($type, $allowedTypes, true)) throw self::unavailable();
        if ($type === 'application/json') { try { json_decode($content, true, 128, JSON_THROW_ON_ERROR); } catch (Throwable) { throw self::unavailable(); } }
        $output = ['Content-Type: ' . $type . ($type === 'application/json' ? '; charset=utf-8' : ''), 'Cache-Control: private, no-store', 'X-Content-Type-Options: nosniff', 'Referrer-Policy: no-referrer'];
        foreach ($raw['headers'] ?? [] as $header) {
            if (!is_string($header) || preg_match('/[\r\n]/', $header)) continue;
            if (strncasecmp($header, 'Set-Cookie:', 11) === 0) {
                $value = trim(substr($header, 11));
                $attributes = [];
                foreach (array_slice(explode(';', $value), 1) as $attribute) {
                    $name = strtolower(trim(explode('=', trim($attribute), 2)[0]));
                    if ($name === '' || isset($attributes[$name])) throw self::unavailable();
                    $attributes[$name] = true;
                }
                if (strlen($value) > 4600 || !preg_match('/^__Host-nagabot_session=[A-Za-z0-9_.-]*;/', $value) || preg_match('/;\s*Domain=/i', $value) || !preg_match('~;\s*Path=/(?:;|$)~i', $value) || !preg_match('/;\s*Secure(?:;|$)/i', $value) || !preg_match('/;\s*HttpOnly(?:;|$)/i', $value) || !preg_match('/;\s*SameSite=Strict(?:;|$)/i', $value)) throw self::unavailable();
                $output[] = 'Set-Cookie: ' . $value;
            }
            if (strncasecmp($header, 'Content-Disposition:', 20) === 0 && $type === 'application/pdf') $output[] = 'Content-Disposition: attachment; filename="PiriTur-relatorio.pdf"';
            if (preg_match('/^(Retry-After|RateLimit|RateLimit-Policy): [A-Za-z0-9 ,;=._-]{1,500}$/D', $header)) $output[] = $header;
        }
        return ['status' => $status, 'headers' => $output, 'body' => $content];
    }

    public static function httpRequest(string $method, string $url, ?string $body, array $headers, int $limit): array
    {
        if (!function_exists('curl_init')) throw self::unavailable();
        $base = BackendConfig::baseUrl();
        if (!str_starts_with($url, $base . '/api/')) throw self::unavailable();
        $handle = curl_init($url); $received = ''; $receivedHeaders = []; $overflow = false;
        curl_setopt_array($handle, [CURLOPT_CUSTOMREQUEST => $method, CURLOPT_HTTPHEADER => $headers, CURLOPT_FOLLOWLOCATION => false, CURLOPT_MAXREDIRS => 0,
            CURLOPT_PROTOCOLS => str_starts_with($base, 'https:') ? CURLPROTO_HTTPS : CURLPROTO_HTTP, CURLOPT_SSL_VERIFYPEER => true, CURLOPT_SSL_VERIFYHOST => 2,
            CURLOPT_CONNECTTIMEOUT_MS => 5000, CURLOPT_TIMEOUT_MS => 35000,
            CURLOPT_HEADERFUNCTION => static function ($handle, string $line) use (&$receivedHeaders): int { $value = trim($line); if ($value !== '' && count($receivedHeaders) < 100) $receivedHeaders[] = $value; return strlen($line); },
            CURLOPT_WRITEFUNCTION => static function ($handle, string $chunk) use (&$received, &$overflow, $limit): int { if (strlen($received) + strlen($chunk) > $limit) { $overflow = true; return 0; } $received .= $chunk; return strlen($chunk); }]);
        if ($body !== null) curl_setopt($handle, CURLOPT_POSTFIELDS, $body);
        try { if (curl_exec($handle) === false || $overflow) throw self::unavailable(); return ['status' => (int)curl_getinfo($handle, CURLINFO_RESPONSE_CODE), 'type' => (string)curl_getinfo($handle, CURLINFO_CONTENT_TYPE), 'headers' => $receivedHeaders, 'body' => $received]; }
        finally { curl_close($handle); }
    }
}
