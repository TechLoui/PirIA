<?php
declare(strict_types=1);

use PiriTour\CatalogueError;
use PiriTour\CatalogueGateway;

$source = dirname(__DIR__, 3) . '/src/CatalogueGateway.php';
if (!is_file($source)) $source = dirname(__DIR__) . '/_app/CatalogueGateway.php';
header('Content-Type: application/json; charset=utf-8');
header('X-Content-Type-Options: nosniff');
header('Referrer-Policy: no-referrer');

try {
    if (!is_file($source)) throw new RuntimeException('Gateway indisponível.');
    require_once $source;
    if (($_SERVER['REQUEST_METHOD'] ?? 'GET') !== 'GET') {
        header('Allow: GET');
        throw new CatalogueError('METHOD_NOT_ALLOWED', 405, 'Use a consulta de catálogo.');
    }
    $result = (new CatalogueGateway(audience: 'all'))->query($_GET);
    header('Cache-Control: public, max-age=' . ($result['stale'] ? 15 : max(0, 60 - $result['age'])));
    if ($result['stale']) header('Warning: 110 - "Response is stale"');
    echo json_encode($result['payload'], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_THROW_ON_ERROR);
} catch (Throwable $error) {
    $known = $error instanceof CatalogueError;
    $status = $known ? $error->httpStatus : 503;
    http_response_code($status);
    header('Cache-Control: no-store');
    if ($status === 503) header('Retry-After: 15');
    echo json_encode(['error' => $known ? $error->getMessage() : 'Não foi possível consultar o catálogo agora. Tente novamente em instantes.',
        'code' => $known ? $error->publicCode : 'CATALOGUE_TEMPORARILY_UNAVAILABLE'], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
}
