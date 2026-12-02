<?php
declare(strict_types=1);
// CLI-only test transport. No extension, socket, DNS lookup or actual cURL request.
if (PHP_SAPI !== 'cli' || extension_loaded('curl')) {
    fwrite(STDERR, "Run this fixture with php -n.\n");
    exit(2);
}
foreach (['CURLOPT_CUSTOMREQUEST', 'CURLOPT_HTTPHEADER', 'CURLOPT_FOLLOWLOCATION', 'CURLOPT_MAXREDIRS',
    'CURLOPT_SSL_VERIFYPEER', 'CURLOPT_SSL_VERIFYHOST', 'CURLOPT_PROTOCOLS', 'CURLOPT_REDIR_PROTOCOLS',
    'CURLOPT_CONNECTTIMEOUT', 'CURLOPT_TIMEOUT', 'CURLOPT_NOBODY', 'CURLOPT_HEADERFUNCTION', 'CURLOPT_WRITEFUNCTION',
    'CURLOPT_POSTFIELDS', 'CURLINFO_HTTP_CODE', 'CURLPROTO_HTTPS', 'CURLE_OPERATION_TIMEDOUT'] as $index => $name) {
    define($name, $index + 1);
}
function curl_init(string $url): array { return ['url' => $url, 'options' => []]; }
function curl_setopt_array(array &$handle, array $options): bool { $handle['options'] = $options; return true; }
function curl_setopt(array &$handle, int $option, $value): bool { $handle['options'][$option] = $value; return true; }
function curl_exec(array $handle): bool {
    $options = $handle['options'];
    $header = $options[CURLOPT_HEADERFUNCTION];
    $header(null, "HTTP/1.1 200 OK\r\n"); $header(null, "Content-Type: application/json\r\n");
    $body = json_encode(['url' => $handle['url'], 'method' => $options[CURLOPT_CUSTOMREQUEST],
        'headers' => $options[CURLOPT_HTTPHEADER], 'followRedirects' => $options[CURLOPT_FOLLOWLOCATION],
        'verifyPeer' => $options[CURLOPT_SSL_VERIFYPEER], 'verifyHost' => $options[CURLOPT_SSL_VERIFYHOST],
        'timeout' => $options[CURLOPT_TIMEOUT]], JSON_UNESCAPED_SLASHES);
    $options[CURLOPT_WRITEFUNCTION](null, $body);
    return true;
}
function curl_errno(array $handle): int { return 0; }
function curl_getinfo(array $handle, int $option): int { return 200; }
function curl_close(array $handle): void {}

$_SERVER = json_decode(base64_decode((string) getenv('AGENTE_GATEWAY_TEST')), true, 16, JSON_THROW_ON_ERROR);
register_shutdown_function(static function (): void {
    fwrite(STDERR, json_encode(['status' => http_response_code() ?: 200]));
});
require $argv[1];
