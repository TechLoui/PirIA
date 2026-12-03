<?php
declare(strict_types=1);
use PiriTour\ChatGateway;
use PiriTour\ChatError;
use PiriTour\RegistrationGateway;
use PiriTour\RegistrationError;

header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');
header('X-Content-Type-Options: nosniff');
header('Referrer-Policy: no-referrer');
$source = dirname(__DIR__, 2) . '/src/';
if (!is_file($source . 'RegistrationGateway.php')) $source = dirname(__DIR__) . '/piria/_app/';
try {
    if (!is_file($source . 'ChatGateway.php') || !is_file($source . 'RegistrationGateway.php')) throw new RuntimeException('Gateway indisponível.');
    require_once $source . 'ChatGateway.php'; require_once $source . 'RegistrationGateway.php';
    $method = $_SERVER['REQUEST_METHOD'] ?? 'GET';
    if (!in_array($method, ['GET','POST'], true)) { header('Allow: GET, POST'); throw new RegistrationError('METHOD_NOT_ALLOWED', 405, 'Use o formulário de cadastro.'); }
    if ($_GET !== []) throw new RegistrationError('REGISTRATION_INVALID', 422, 'Abra o link de cadastro recebido.');
    try { $origin = ChatGateway::requestOrigin($_SERVER, $method); }
    catch (ChatError $error) { throw new RegistrationError('ORIGIN_REJECTED', $error->httpStatus, 'Abra o cadastro pelo link recebido da equipe.'); }
    $token = $_SERVER['HTTP_X_REGISTRATION_TOKEN'] ?? '';
    $payload = null;
    if ($method === 'POST') {
        if (strtolower(trim(explode(';', $_SERVER['CONTENT_TYPE'] ?? '')[0])) !== 'application/json') throw new RegistrationError('JSON_REQUIRED', 415, 'Envie os dados pelo formulário.');
        if ((int) ($_SERVER['CONTENT_LENGTH'] ?? 0) > RegistrationGateway::MAX_BYTES) throw new RegistrationError('BODY_TOO_LARGE', 413, 'Reduza os textos do cadastro.');
        $stream = fopen('php://input', 'rb'); $body = $stream === false ? false : stream_get_contents($stream, RegistrationGateway::MAX_BYTES + 1); if ($stream !== false) fclose($stream);
        if ($body === false || strlen($body) > RegistrationGateway::MAX_BYTES) throw new RegistrationError('BODY_TOO_LARGE', 413, 'Reduza os textos do cadastro.');
        try { $payload = json_decode($body, true, 20, JSON_THROW_ON_ERROR); } catch (JsonException) { throw new RegistrationError('INVALID_JSON', 400, 'Confira os dados do formulário.'); }
        if (!is_array($payload) || array_is_list($payload)) throw new RegistrationError('REGISTRATION_INVALID', 422, 'Confira os dados do formulário.');
    }
    echo json_encode((new RegistrationGateway())->request($method, $token, $payload, $origin), JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_THROW_ON_ERROR);
} catch (Throwable $error) {
    $known = $error instanceof RegistrationError || $error instanceof ChatError;
    $status = $known ? $error->httpStatus : 503; http_response_code($status);
    if (in_array($status, [429,503], true)) header('Retry-After: ' . ($status === 429 ? '60' : '15'));
    echo json_encode(['error' => $known ? $error->getMessage() : 'O cadastro está temporariamente indisponível. Tente novamente.', 'code' => $known ? $error->publicCode : 'REGISTRATION_UNAVAILABLE'], JSON_UNESCAPED_UNICODE);
}
