<?php
declare(strict_types=1);

header('Content-Type: text/html; charset=utf-8');
header('Cache-Control: no-cache');
header('X-Content-Type-Options: nosniff');
header('X-Frame-Options: DENY');
header('Referrer-Policy: strict-origin-when-cross-origin');
header("Content-Security-Policy: default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data: https:; font-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'");
$source = dirname(__DIR__, 2) . '/src/CatalogueGateway.php';
if (!is_file($source)) $source = dirname(__DIR__) . '/piria/_app/CatalogueGateway.php';
require_once $source;
use PiriTour\CatalogueGateway;
use PiriTour\CatalogueError;
function h(string $value): string { return htmlspecialchars($value, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8'); }
function publicChannelLinks(array $business): string {
    $links = [];
    if ($business['website'] !== '') $links[] = ['Site ↗', $business['website'], 'Site de ' . $business['name']];
    if ($business['instagram'] !== '' && in_array(strtolower((string) parse_url($business['instagram'], PHP_URL_HOST)), ['instagram.com', 'www.instagram.com'], true)) $links[] = ['Instagram ↗', $business['instagram'], 'Instagram de ' . $business['name']];
    if (!$links) return '';
    $html = '<div class="place-public-channels">';
    foreach ($links as [$label, $url, $description]) $html .= '<a class="place-channel-link" href="' . h($url) . '" target="_blank" rel="noopener noreferrer" aria-label="' . h($description) . '">' . h($label) . '</a>';
    return $html . '</div>';
}
$categories = ['' => ['Todos os lugares', 'bussola'], 'hospedagem' => ['Onde ficar', 'hospedagem'], 'gastronomia' => ['Onde comer', 'gastronomia'], 'passeios' => ['O que fazer', 'cachoeira'], 'compras' => ['Arte e compras', 'artesanato'], 'servicos' => ['Serviços locais', 'servicos']];
$payload = null; $error = '';
try {
    $filters = CatalogueGateway::validateQuery($_GET, 'all');
    $payload = (new CatalogueGateway(audience: 'all'))->query([...$filters, 'pageSize' => 24])['payload'];
} catch (CatalogueError $exception) {
    http_response_code($exception->httpStatus);
    $error = $exception->getMessage();
    $filters = ['q' => '', 'category' => '', 'type' => ''];
}
$counts = array_column($payload['categories'] ?? [], 'count', 'id');
$title = $filters['type'] !== '' ? CatalogueGateway::LODGING_TYPES[$filters['type']] : ($categories[$filters['category']][0] ?? 'Todos os lugares');
?>
<!doctype html>
<html lang="pt-BR">
<head>
  <meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
  <title><?= h($title) ?> em Pirenópolis · Guia PiriTur</title>
  <meta name="description" content="Explore o guia de Pirenópolis: pousadas, casas de temporada, restaurantes, passeios, artesanato e serviços. Encontre informações, contatos e fontes por categoria.">
  <link rel="icon" type="image/png" sizes="32x32" href="/assets/piritur/brand/favicon.png?v=1">
  <link rel="icon" type="image/svg+xml" href="/assets/piritur/brand/favicon.svg?v=1">
  <link rel="apple-touch-icon" sizes="180x180" href="/assets/piritur/brand/apple-touch-icon.png?v=1">
  <link rel="stylesheet" href="/piria/assets/assistant.css?v=partner-focus-20261212">
  <link rel="stylesheet" href="/piria/assets/flow-frame.css?v=viewport-20261215">
  <link rel="stylesheet" href="/assets/piritur/site.css?v=4">
  <link rel="stylesheet" href="/assets/piritur/design.css?v=3">
  <link rel="stylesheet" href="/assets/piritur/journey.css?v=13">
  <link rel="stylesheet" href="/assets/piritur/chapters.css?v=4">
  <link rel="stylesheet" href="/assets/piritur/refinements.css?v=8">
  <link rel="stylesheet" href="/assets/piritur/directory.css?v=2">
  <link rel="stylesheet" href="/assets/piritur/place-detail.css?v=hostinger-20261211">
  <link rel="stylesheet" href="/assets/piritur/partner-gallery.css?v=gallery-20261215">
  <script defer src="/assets/piritur/partner-gallery.js?v=gallery-20261215"></script>
  <script defer src="/assets/piritur/metrics.js?v=partners-1"></script>
  <script defer src="/piria/assets/flow-frame.js?v=viewport-20261215"></script>
  <script defer src="/assets/piritur/experiences.js?v=viewport-20261215"></script>
  <script defer src="/piria/assets/inline-booking.js?v=viewport-20261215"></script>
  <script defer src="/piria/assets/assistant.js?v=gallery-20261215"></script>
  <script defer src="/assets/piritur/site.js?v=3"></script>
  <script defer src="/assets/piritur/explore.js?v=gallery-20261215"></script>
</head>
<body class="journey-page directory-page">
  <a class="skip-link" href="#discover-query">Pular para a busca</a>
  <header class="travel-header is-scrolled" id="travel-header">
    <div class="header-inner">
      <a class="brand" href="/" aria-label="PiriTur, início"><img src="/assets/piritur/brand/piritur.webp" alt="PiriTur" width="960" height="263"></a>
      <button class="menu-toggle" id="travel-menu-toggle" type="button" aria-label="Abrir menu" aria-controls="travel-nav" aria-expanded="false"><span></span><span></span></button>
      <nav class="travel-nav" id="travel-nav" aria-label="Navegação principal"><a href="/">Início</a><a href="/explorar/" aria-current="page">Guia de Piri</a><a href="/#cultura">Cultura</a><a href="/piria/">Conheça a PirIA</a><a class="nav-business" href="/piria/#participar">Seja parceiro ↗</a></nav>
    </div>
  </header>
  <main>
    <section class="directory-hero" aria-labelledby="directory-title">
      <img class="directory-hero-art" src="/assets/piritur/art/casario.webp" alt="" width="1536" height="1024" fetchpriority="high">
      <div class="container directory-hero-copy">
        <a class="directory-back" href="/">← Voltar ao PiriTur</a>
        <p class="eyebrow">SEU PRÓXIMO ENCONTRO COM A CIDADE</p>
        <h1 id="directory-title">Um lugar para cada<br><em>jeito de viver Piri.</em></h1>
        <p>Da pousada ao café da esquina. Explore hospedagens, sabores, experiências e quem faz a cidade acontecer.</p>
        <span class="directory-guide-note">Guia da cidade · Informações e contatos em um só lugar</span>
      </div>
    </section>
    <section class="container directory-catalogue" id="lugares" aria-labelledby="discover-title">
      <div class="directory-intro"><div><p class="eyebrow">ESCOLHA SEU CAMINHO</p><h2 id="discover-title">Explore <em>Pirenópolis.</em></h2></div><p>Já sabe o que procura? Busque pelo nome ou escolha uma categoria.</p></div>
      <form class="directory-search" id="discover-form" role="search" method="get" action="/explorar/">
        <div class="directory-search-input"><label for="discover-query">Nome ou característica</label><input id="discover-query" name="q" type="search" maxlength="160" placeholder="Ex.: pousada, casa com piscina, café…" value="<?= h($filters['q']) ?>"></div>
        <label class="directory-category-select">Categoria<select id="discover-category" name="category"><?php foreach ($categories as $id => [$label]): ?><option value="<?= h($id) ?>"<?= $filters['category'] === $id ? ' selected' : '' ?>><?= h($label) ?></option><?php endforeach; ?></select></label>
        <button class="button button-forest" type="submit">Encontrar lugares ↗</button>
      </form>
      <nav class="directory-categories" aria-label="Categorias do guia">
        <?php foreach ($categories as $id => [$label, $icon]): ?><button class="directory-category<?= $filters['category'] === $id ? ' is-active' : '' ?>" type="button" data-discover-category="<?= h($id) ?>" aria-pressed="<?= $filters['category'] === $id ? 'true' : 'false' ?>" aria-controls="discover-results"><img src="/assets/piritur/icons/<?= h($icon) ?>.webp" alt="" width="48" height="48"><span><?= h($label) ?></span><?php if ($id): ?><small data-directory-count="<?= h($id) ?>"><?= number_format($counts[$id] ?? 0, 0, ',', '.') ?></small><?php endif; ?></button><?php endforeach; ?>
      </nav>
      <div class="directory-type-filter"<?= $filters['category'] !== 'hospedagem' ? ' hidden' : '' ?>><label for="discover-type">Como você quer se hospedar?</label><select id="discover-type" name="type" form="discover-form"<?= $filters['category'] !== 'hospedagem' ? ' disabled' : '' ?>><option value="">Todas as hospedagens</option><?php foreach (CatalogueGateway::LODGING_TYPES as $id => $label): ?><option value="<?= h($id) ?>"<?= $filters['type'] === $id ? ' selected' : '' ?>><?= h($label) ?></option><?php endforeach; ?></select></div>
      <div class="discover-results-top"><p id="discover-status" role="status" aria-live="polite"><?= h($error ?: ('Explore os ' . number_format($payload['total'] ?? 0, 0, ',', '.') . ' lugares desta seleção.')) ?></p><span id="discover-total"><?= number_format($payload['total'] ?? 0, 0, ',', '.') ?> lugares</span></div>
      <div class="discover-results directory-grid" id="discover-results" data-catalogue-audience="all" aria-busy="false">
        <?php foreach ($payload['businesses'] ?? [] as $business): ?>
        <article class="place-card" data-category="<?= h($business['category']) ?>"><div class="place-card-surface"><figure class="place-photo directory-placeholder"><img src="/assets/piritur/icons/<?= h($categories[$business['category']][1]) ?>.webp" alt="" width="128" height="128" loading="lazy"></figure><div class="place-body"><p class="place-category"><?= h($categories[$business['category']][0]) ?></p><h3 class="place-title"><?= h($business['name']) ?></h3><p class="place-summary"><?= h($business['summary']) ?></p><p class="place-locality"><?= h($business['address']) ?></p><?php if ($business['phone']): ?><p><?= h($business['phone']) ?></p><?php endif; ?><?= publicChannelLinks($business) ?><noscript><?php foreach (array_slice($business['sources'], 0, 1) as $link): ?><a class="place-details" href="<?= h($link['url']) ?>" target="_blank" rel="noopener noreferrer">Ver informações ↗</a><?php endforeach; ?></noscript></div></div></article>
        <?php endforeach; ?>
      </div>
      <div class="discover-empty" id="discover-empty" hidden><h3>Nenhum lugar nesta seleção.</h3><p>Tente outro nome ou escolha uma categoria diferente.</p><a class="button button-outline" href="/explorar/">Ver todos os lugares</a></div>
      <div class="discover-more"><button class="button button-forest" id="discover-load-more" type="button" hidden>Ver mais lugares</button></div>
      <noscript><nav class="directory-pagination" aria-label="Páginas do guia"><?php if (($filters['page'] ?? 1) > 1): ?><a href="?<?= h(http_build_query([...$_GET, 'page' => $filters['page'] - 1])) ?>">← Página anterior</a><?php endif; ?><?php if (($payload['page'] ?? 0) < ($payload['pages'] ?? 0)): ?><a href="?<?= h(http_build_query([...$_GET, 'page' => ($payload['page'] ?? 1) + 1])) ?>">Próxima página →</a><?php endif; ?></nav></noscript>
      <p class="directory-information">Informações reunidas de fontes públicas. Confirme funcionamento, valores e disponibilidade com o local. Os estabelecimentos parceiros têm identificação na ficha.<?php if (isset($payload['updatedAt'])): ?> Catálogo atualizado em <?= h(implode('/', array_reverse(explode('-', $payload['updatedAt'])))) ?>.<?php endif; ?></p>
    </section>
    <section class="directory-help container"><img src="/piria/assets/brand/chat/piria-avatar.webp" alt="" width="80" height="80"><div><p class="eyebrow">VAMOS DESCOBRIR JUNTOS?</p><h2>Conte seus planos <em>para a PirIA.</em></h2><p>Converse sobre a sua viagem e encontre caminhos que combinam com você.</p></div><button class="button button-blue" type="button" data-open-piria>Abrir conversa ↗</button></section>
  </main>
  <footer class="directory-footer container"><a class="brand" href="/"><img src="/assets/piritur/brand/piritur.webp" alt="PiriTur" width="960" height="263"></a><p>Pirenópolis, Goiás · Feito para descobrir.</p><a href="/piria/#participar">Seu negócio no PiriTur ↗</a></footer>
  <dialog class="place-dialog" id="place-dialog" aria-labelledby="place-detail-title"><button class="place-close" id="place-close" type="button" aria-label="Fechar detalhes">×</button><div id="place-dialog-content"></div></dialog>
  <button class="assistant-launcher assistant-launcher-invite" id="assistant-launcher" data-assistant-base="/piria/" type="button" aria-label="Fale com a PirIA para te ajudar em tudo" aria-haspopup="dialog" aria-controls="assistant-dialog" aria-expanded="false"><span class="assistant-launcher-label" aria-hidden="true"><strong>Fale com a PirIA</strong><small>Pra te ajudar em tudo.</small></span><span class="assistant-launcher-portrait"><img src="/piria/assets/brand/chat/piria-avatar.webp" alt="" width="400" height="400" loading="lazy" decoding="async"><span class="assistant-launcher-spark" aria-hidden="true">✦</span></span></button>
  <dialog class="assistant-dialog" id="assistant-dialog" aria-labelledby="assistant-title" aria-describedby="assistant-description"><div class="assistant-shell"><header class="assistant-header"><img class="assistant-header-avatar" src="/piria/assets/brand/chat/piria-avatar.webp" alt="" width="400" height="400" loading="lazy" decoding="async"><div><h2 id="assistant-title">PirIA</h2><p id="assistant-description">Pirenópolis na conversa.</p></div><button class="assistant-close" id="assistant-close" type="button" aria-label="Fechar conversa">×</button></header><div class="assistant-scroll" id="assistant-scroll"><div class="assistant-messages" id="assistant-messages" role="log" aria-label="Mensagens da conversa" aria-live="polite" aria-relevant="additions" aria-atomic="false"><article class="assistant-message assistant-message-piria"><img class="assistant-message-avatar" src="/piria/assets/brand/chat/piria-avatar.webp" alt="" width="400" height="400" loading="lazy" decoding="async"><div class="assistant-message-content"><strong>PirIA</strong><p>Oi! Eu sou a PirIA. O que você quer descobrir em Pirenópolis?</p></div></article></div><div class="assistant-suggestions" id="assistant-suggestions" aria-label="Sugestões para começar"><button type="button" data-assistant-question="Quero conhecer Piri">Quero conhecer Piri</button><button type="button" data-assistant-question="Onde comer?">Onde comer?</button><button type="button" data-assistant-question="Natureza e passeios">Natureza e passeios</button></div><div class="assistant-typing" id="assistant-typing" hidden aria-hidden="true"><span></span><span></span><span></span></div></div><div class="assistant-notice" id="assistant-notice" hidden><p id="assistant-notice-text"></p><button id="assistant-retry" type="button">Tentar novamente</button></div><form class="assistant-form" id="assistant-form"><label class="assistant-visually-hidden" for="assistant-input">Sua mensagem para a PirIA</label><div class="assistant-composer"><textarea id="assistant-input" name="message" rows="1" maxlength="1000" placeholder="O que você quer descobrir em Piri?" autocomplete="off" enterkeyhint="send" disabled></textarea><button class="assistant-send" id="assistant-send" type="submit" aria-label="Enviar mensagem" disabled><svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="m5 12 7-7 7 7M12 5v14"/></svg></button></div><p class="assistant-status" id="assistant-status" role="status" aria-live="polite">A conversa será preparada quando você abrir.</p><small>Confira horários e condições nos canais dos locais.</small></form></div></dialog>
  <noscript><div class="noscript-note">Ative o JavaScript para buscar no catálogo e conversar com a PirIA. Você também pode <a href="/piria/">conhecer a proposta para empresas</a>.</div></noscript>
</body>
</html>
