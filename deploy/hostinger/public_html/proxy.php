<?php
declare(strict_types=1);

// Same-origin gateway to one fixed Node service. No credentials are stored here.
ini_set('display_errors', '0');
ini_set('log_errors', '0');
header('X-Content-Type-Options: nosniff');
header('Referrer-Policy: no-referrer');
header('Cache-Control: no-store');

function gatewayError(int $status, string $code): void
{
    http_response_code($status);
    header('Content-Type: application/json; charset=utf-8');
    echo json_encode(['error' => 'Não foi possível concluir esta solicitação. Tente novamente.', 'code' => $code], JSON_UNESCAPED_UNICODE);
    exit;
}

$config = require __DIR__ . '/config.php';
$upstream = rtrim((string) ($config['upstream'] ?? ''), '/');
$origin = rtrim((string) ($config['public_origin'] ?? ''), '/');
$target = parse_url($upstream);
$public = parse_url($origin);
if (!$target || ($target['scheme'] ?? '') !== 'https' ||
    !preg_match('/^[a-z0-9-]+\.up\.railway\.app$/D', $target['host'] ?? '') ||
    isset($target['port']) || isset($target['user']) || isset($target['pass']) ||
    isset($target['query']) || isset($target['fragment']) || !empty($target['path']) ||
    !$public || ($public['scheme'] ?? '') !== 'https' || ($public['host'] ?? '') !== 'agent.grupozanottohotelaria.com.br') {
    gatewayError(503, 'GATEWAY_CONFIGURATION_INVALID');
}

$uri = (string) ($_SERVER['REQUEST_URI'] ?? '');
if (strlen($uri) > 8192 || preg_match('/[\x00-\x20\x7f]/', $uri)) {
    gatewayError(400, 'GATEWAY_INVALID_PATH');
}
$request = parse_url($uri);
if (!$request || isset($request['scheme']) || isset($request['host']) || isset($request['fragment'])) {
    gatewayError(400, 'GATEWAY_INVALID_PATH');
}
// Works without .htaccess: the ONLY outer parameter is one fully encoded route.
// The route's own query belongs inside path, so it reaches Node unchanged.
if (($request['path'] ?? '') === '/proxy.php') {
    $outerQuery = (string) ($request['query'] ?? '');
    if (!preg_match('/^path=([^&;]*)$/D', $outerQuery, $match) || preg_match('/%(?![a-f0-9]{2})/i', $match[1])) {
        gatewayError(400, 'GATEWAY_INVALID_PATH');
    }
    $uri = rawurldecode($match[1]);
}
if ($uri === '' || $uri[0] !== '/' || strlen($uri) > 8192 || preg_match('/[\x00-\x20\x7f\\\\]/', $uri)) {
    gatewayError(400, 'GATEWAY_INVALID_PATH');
}
$route = parse_url($uri);
if (!$route || isset($route['scheme']) || isset($route['host']) || isset($route['user']) || isset($route['pass']) || isset($route['port']) || isset($route['fragment'])) {
    gatewayError(400, 'GATEWAY_INVALID_PATH');
}
$path = $route['path'] ?? '';
$query = $route['query'] ?? null;
$health = is_string($path) && preg_match('#^/api/health/?$#D', $path);
$agentApi = is_string($path) && preg_match('#^/api/agente/(?:admin|checkout)(?:/[A-Za-z0-9_-]+)*/?$#D', $path);
if (!$health && !$agentApi) {
    gatewayError(404, 'GATEWAY_ROUTE_NOT_FOUND');
}
$method = strtoupper((string) ($_SERVER['REQUEST_METHOD'] ?? 'GET'));
if (!in_array($method, ['GET', 'HEAD', 'POST', 'PATCH', 'DELETE'], true) || ($health && !in_array($method, ['GET', 'HEAD'], true))) {
    header('Allow: GET, HEAD, POST, PATCH, DELETE');
    gatewayError(405, 'GATEWAY_METHOD_NOT_ALLOWED');
}
$safeMethod = in_array($method, ['GET', 'HEAD'], true);
$requestOrigin = (string) ($_SERVER['HTTP_ORIGIN'] ?? '');
if (!$safeMethod && (($requestOrigin !== '' && $requestOrigin !== $origin) || ($_SERVER['HTTP_SEC_FETCH_SITE'] ?? '') === 'cross-site')) {
    gatewayError(403, 'GATEWAY_ORIGIN_REJECTED');
}
$maxRequestBytes = 32768;
if ((int) ($_SERVER['CONTENT_LENGTH'] ?? 0) > $maxRequestBytes) {
    gatewayError(413, 'GATEWAY_REQUEST_TOO_LARGE');
}
$input = fopen('php://input', 'rb');
$body = $input ? stream_get_contents($input, $maxRequestBytes + 1) : '';
if (is_resource($input)) {
    fclose($input);
}
if ($body === false || strlen($body) > $maxRequestBytes) {
    gatewayError(413, 'GATEWAY_REQUEST_TOO_LARGE');
}
if ($safeMethod && $body !== '') {
    gatewayError(400, 'GATEWAY_BODY_NOT_ALLOWED');
}
$contentType = (string) ($_SERVER['CONTENT_TYPE'] ?? '');
if ($body !== '' && !preg_match('#^application/json(?:\s*;[^\r\n]*)?$#iD', $contentType)) {
    gatewayError(415, 'GATEWAY_JSON_REQUIRED');
}

$requestHeaders = ['Accept: application/json', 'X-Forwarded-Proto: https', 'X-Forwarded-Host: ' . $public['host']];
$headersToForward = ['HTTP_ACCEPT' => 'Accept', 'HTTP_COOKIE' => 'Cookie', 'HTTP_AUTHORIZATION' => 'Authorization',
    'HTTP_ORIGIN' => 'Origin', 'HTTP_SEC_FETCH_SITE' => 'Sec-Fetch-Site', 'HTTP_IF_NONE_MATCH' => 'If-None-Match'];
foreach ($headersToForward as $serverKey => $name) {
    $value = (string) ($_SERVER[$serverKey] ?? '');
    if ($value !== '' && strlen($value) <= 16384 && !preg_match('/[\r\n\x00]/', $value)) {
        $requestHeaders[] = $name . ': ' . $value;
    }
}
if ($contentType !== '' && !preg_match('/[\r\n\x00]/', $contentType)) {
    $requestHeaders[] = 'Content-Type: ' . $contentType;
}
$clientIp = (string) ($_SERVER['REMOTE_ADDR'] ?? '');
if (filter_var($clientIp, FILTER_VALIDATE_IP)) {
    $requestHeaders[] = 'X-Forwarded-For: ' . $clientIp;
}

$responseHeaders = [];
$responseBody = '';
$tooLarge = false;
$isPhoto = $method === 'GET' && preg_match('#^/api/agente/admin/properties/[A-Za-z0-9_-]+/photos/[0-9]{1,2}$#D', $path);
$maxResponseBytes = $isPhoto ? 10 * 1024 * 1024 : 8 * 1024 * 1024;
if (!function_exists('curl_init')) {
    gatewayError(503, 'GATEWAY_CURL_REQUIRED');
}
$handle = curl_init($upstream . $path . ($query !== null && $query !== '' ? '?' . $query : ''));
if ($handle === false) {
    gatewayError(502, 'GATEWAY_UPSTREAM_UNAVAILABLE');
}
curl_setopt_array($handle, [
    CURLOPT_CUSTOMREQUEST => $method,
    CURLOPT_HTTPHEADER => $requestHeaders,
    CURLOPT_FOLLOWLOCATION => false,
    CURLOPT_MAXREDIRS => 0,
    CURLOPT_SSL_VERIFYPEER => true,
    CURLOPT_SSL_VERIFYHOST => 2,
    CURLOPT_PROTOCOLS => CURLPROTO_HTTPS,
    CURLOPT_REDIR_PROTOCOLS => CURLPROTO_HTTPS,
    CURLOPT_CONNECTTIMEOUT => 10,
    CURLOPT_TIMEOUT => 60,
    CURLOPT_NOBODY => $method === 'HEAD',
    CURLOPT_HEADERFUNCTION => static function ($curl, string $line) use (&$responseHeaders): int {
        $length = strlen($line);
        if (preg_match('#^HTTP/\S+\s+\d{3}#', $line)) {
            $responseHeaders = [];
        } elseif (strpos($line, ':') !== false) {
            [$name, $value] = explode(':', $line, 2);
            $name = strtolower(trim($name));
            $value = trim($value);
            if (!preg_match('/[\r\n\x00]/', $value)) {
                $responseHeaders[$name][] = $value;
            }
        }
        return $length;
    },
    CURLOPT_WRITEFUNCTION => static function ($curl, string $chunk) use (&$responseBody, &$tooLarge, $maxResponseBytes): int {
        if (strlen($responseBody) + strlen($chunk) > $maxResponseBytes) {
            $tooLarge = true;
            return 0;
        }
        $responseBody .= $chunk;
        return strlen($chunk);
    },
]);
if ($body !== '') {
    curl_setopt($handle, CURLOPT_POSTFIELDS, $body);
}
$success = curl_exec($handle);
$curlCode = curl_errno($handle);
$httpCode = (int) curl_getinfo($handle, CURLINFO_HTTP_CODE);
curl_close($handle);
if ($success === false || $httpCode < 100 || $httpCode > 599) {
    gatewayError($curlCode === CURLE_OPERATION_TIMEDOUT ? 504 : 502, $tooLarge ? 'GATEWAY_RESPONSE_TOO_LARGE' : 'GATEWAY_UPSTREAM_UNAVAILABLE');
}

http_response_code($httpCode);
$allowedResponseHeaders = ['content-type', 'cache-control', 'etag', 'last-modified', 'retry-after', 'ratelimit-limit', 'ratelimit-remaining', 'ratelimit-reset', 'ratelimit-policy'];
foreach ($allowedResponseHeaders as $name) {
    foreach ($responseHeaders[$name] ?? [] as $value) {
        header($name . ': ' . $value, true);
    }
}
foreach ($responseHeaders['set-cookie'] ?? [] as $value) {
    // Browser receives these from this PHP origin. Keep cookies host-only;
    // never bind them to the Railway hostname or a parent domain.
    $value = preg_replace('/;\s*Domain=[^;]*/i', '', $value);
    header('Set-Cookie: ' . $value, false);
}
if ($method !== 'HEAD' && $httpCode !== 304) {
    echo $responseBody;
}
