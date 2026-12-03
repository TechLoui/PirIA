<?php
declare(strict_types=1);
use PiriTour\PanelError;
use PiriTour\PanelGateway;
header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: private, no-store');
header('X-Content-Type-Options: nosniff');
header('Referrer-Policy: no-referrer');
try {
    $source = dirname(__DIR__, 2) . '/src/PanelGateway.php';
    if (!is_file($source)) $source = dirname(__DIR__) . '/piria/_app/PanelGateway.php';
    require_once $source;
    $stream = fopen('php://input', 'rb');
    if ($stream === false) throw new RuntimeException('Input unavailable');
    try { $body = stream_get_contents($stream, PanelGateway::MAX_BODY_BYTES + 1); } finally { fclose($stream); }
    if (!is_string($body)) throw new RuntimeException('Input unavailable');
    $result = (new PanelGateway())->forward($_SERVER, $body);
    http_response_code($result['status']);
    foreach ($result['headers'] as $header) header($header, !str_starts_with($header, 'Set-Cookie:'));
    echo $result['body'];
} catch (Throwable $error) {
    http_response_code($error instanceof PanelError ? $error->httpStatus : 503);
    echo json_encode(['error' => $error instanceof PanelError ? $error->getMessage() : 'Não foi possível conectar ao painel. Tente novamente em instantes.', 'code' => $error instanceof PanelError ? $error->publicCode : 'PANEL_UNAVAILABLE'], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
}
