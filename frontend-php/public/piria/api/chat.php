<?php
declare(strict_types=1);

use PiriTour\ChatError;
use PiriTour\ChatGateway;

$source = dirname(__DIR__, 3) . '/src/ChatGateway.php';
if (!is_file($source)) $source = dirname(__DIR__) . '/_app/ChatGateway.php';
header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');
header('X-Content-Type-Options: nosniff');
header('Referrer-Policy: no-referrer');

try {
    if (!is_file($source)) throw new RuntimeException('Gateway indisponível.');
    require_once $source;
    $method = $_SERVER['REQUEST_METHOD'] ?? 'GET';
    if (!in_array($method, ['GET', 'POST'], true)) {
        header('Allow: GET, POST');
        throw new ChatError('METHOD_NOT_ALLOWED', 405, 'Use a consulta ou envie sua mensagem.');
    }
    if ($_GET !== []) throw ChatGateway::invalid();
    $origin = ChatGateway::requestOrigin($_SERVER, $method);
    $gateway = new ChatGateway();
    if ($method === 'GET') $result = $gateway->status($origin);
    else {
        if (strtolower(trim(explode(';', $_SERVER['CONTENT_TYPE'] ?? '')[0])) !== 'application/json') throw new ChatError('JSON_REQUIRED', 415, 'Envie sua mensagem pelo formulário da conversa.');
        if (isset($_SERVER['CONTENT_LENGTH']) && (int) $_SERVER['CONTENT_LENGTH'] > ChatGateway::MAX_BODY_BYTES) throw ChatGateway::tooLarge();
        $stream = fopen('php://input', 'rb');
        $body = $stream === false ? false : stream_get_contents($stream, ChatGateway::MAX_BODY_BYTES + 1);
        if ($stream !== false) fclose($stream);
        if ($body === false || strlen($body) > ChatGateway::MAX_BODY_BYTES) throw ChatGateway::tooLarge();
        try { $payload = json_decode($body, true, 16, JSON_THROW_ON_ERROR); }
        catch (JsonException) { throw ChatGateway::invalid(); }
        $result = $gateway->chat($payload, $origin, is_string($_SERVER['REMOTE_ADDR'] ?? null) ? $_SERVER['REMOTE_ADDR'] : '');
    }
    echo json_encode($result, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_THROW_ON_ERROR);
} catch (Throwable $error) {
    $known = $error instanceof ChatError;
    $status = $known ? $error->httpStatus : 503;
    http_response_code($status);
    $retryAfter = $known && $error->retryAfterSeconds > 0 ? min(86400, $error->retryAfterSeconds) : ($status === 429 ? 60 : 15);
    if (in_array($status, [429, 503], true)) header('Retry-After: ' . $retryAfter);
    echo json_encode(['error' => $known ? $error->getMessage() : 'A PirIA não conseguiu responder agora. Tente novamente em instantes.',
        'code' => $known ? $error->publicCode : 'CHAT_TEMPORARILY_UNAVAILABLE',
        ...(in_array($status, [429, 503], true) ? ['retryAfterSeconds' => $retryAfter] : [])], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
}
