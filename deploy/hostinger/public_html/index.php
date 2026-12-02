<?php
declare(strict_types=1);
header('Cache-Control: no-store');
header('Content-Type: text/html; charset=utf-8');
header('X-Content-Type-Options: nosniff');
header('Referrer-Policy: no-referrer');
header('X-Frame-Options: DENY');
header("Content-Security-Policy: default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: https:; font-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'self'; frame-ancestors 'none'; form-action 'self'");
$entry = __DIR__ . '/index.html';
if (!is_file($entry)) {
    http_response_code(503);
    echo 'A interface está temporariamente indisponível.';
    exit;
}
readfile($entry);
