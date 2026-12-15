<?php
declare(strict_types=1);
header('Content-Type: text/html; charset=utf-8');
header('Cache-Control: no-store');
header('X-Content-Type-Options: nosniff');
header('X-Frame-Options: DENY');
header('Referrer-Policy: no-referrer');
header('X-Robots-Tag: noindex, nofollow');
header("Content-Security-Policy: default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; font-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'");
?>
<!doctype html>
<html lang="pt-BR">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><meta name="robots" content="noindex,nofollow"><meta name="referrer" content="no-referrer"><meta name="theme-color" content="#294333"><title>Seu negócio no PiriTur · Cadastro</title><link rel="icon" type="image/png" sizes="32x32" href="/assets/piritur/brand/favicon.png?v=1"><link rel="icon" type="image/svg+xml" href="/assets/piritur/brand/favicon.svg?v=1"><link rel="apple-touch-icon" sizes="180x180" href="/assets/piritur/brand/apple-touch-icon.png?v=1"><link rel="stylesheet" href="/cadastro/assets/client-registration.css?v=viewport-20261215"><script defer src="/cadastro/assets/client-registration.js?v=viewport-20261215"></script></head>
<body class="registration-page" data-registration-api="/cadastro/api.php">
<header class="registration-header"><a href="/" aria-label="PiriTur, início"><img src="/assets/piritur/brand/piritur.webp" alt="PiriTur" width="960" height="263"></a><span>Seu negócio, mais perto de Piri.</span></header>
<main id="registration-root" class="registration-root" aria-live="polite"><section class="registration-card registration-loading" role="status"><span class="registration-loader" aria-hidden="true"></span><h1>Preparando seu cadastro…</h1><p>Aguarde um instante.</p></section></main>
<footer class="registration-footer">PiriTur · Pirenópolis, do seu jeito.</footer>
</body>
</html>
