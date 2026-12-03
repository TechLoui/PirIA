<?php
declare(strict_types=1);
header('Content-Type: text/html; charset=UTF-8');
header('X-Content-Type-Options: nosniff');
header('Referrer-Policy: strict-origin-when-cross-origin');
header("Content-Security-Policy: default-src 'self'; script-src 'self'; style-src 'self'; font-src 'self'; img-src 'self' https:; connect-src 'self'; object-src 'none'; base-uri 'self'; frame-ancestors 'none'; form-action 'self'");
$topics = [
    ['01', 'Matriz do Rosário', 'No coração do centro histórico.', 'Conhecer a Matriz do Rosário', 'cultura', 'featured', 'Igreja Matriz'],
    ['02', 'Cachoeira do Abade', 'Água, pedra e Cerrado.', 'Conhecer a Cachoeira do Abade', 'natureza', 'natureza', 'Reserva Cachoeira do Abade'],
    ['03', 'Ponte sobre o Rio das Almas', 'Outro olhar para o caminho.', 'Conhecer a ponte sobre o Rio das Almas', 'ponte', 'ponte', 'Ponte sobre o Rio das Almas'],
    ['04', 'Cavalhadas & tradição', 'A memória viva de Pirenópolis.', 'Conhecer a tradição', 'artesanato', 'cavalhadas', 'Cavalhadas'],
];
$questions = [
    ['O que é a PirIA?', 'É a assistente turística do PiriTour, pensada para aproximar você dos lugares, sabores e experiências de Pirenópolis. Ela faz parte da plataforma e tem seu próprio jeito de apresentar a cidade.'],
    ['E o que é o PiriTour?', 'O PiriTour é a plataforma que reúne o catálogo da cidade e os espaços dos estabelecimentos. O site principal, com uma pesquisa mais completa por nichos, será a próxima etapa. A PirIA fará parte dessa descoberta.'],
    ['O que já posso explorar?', 'Você já pode buscar opções do catálogo público por nome ou categoria e consultar as informações e os canais disponíveis em cada ficha. A conversa com inteligência artificial está na próxima etapa da PirIA.'],
    ['Posso reservar por aqui?', 'Nesta primeira versão, você encontra os canais e links disponíveis dos estabelecimentos. Reservas pela assistente serão liberadas conforme as integrações de cada empresa forem concluídas. Uma indicação ou um clique não confirma uma reserva.'],
    ['Minha empresa pode fazer parte?', 'O PiriTour está sendo preparado para receber estabelecimentos de diferentes nichos. As empresas cadastradas terão seu próprio espaço para informar detalhes e configurar as integrações disponíveis. O acesso da empresa fica separado da navegação do turista.'],
];
$photos = [
    'cidade' => ['author' => 'Augusto Miranda / MTur', 'sourceUrl' => 'https://commons.wikimedia.org/wiki/File:Augusto_Miranda_Igreja_Matriz_Nossa_Senhora_Rosario_Pirenopolis_GO_(40864570501).jpg', 'license' => 'Domínio público', 'licenseUrl' => 'https://creativecommons.org/publicdomain/mark/1.0/', 'alt' => 'Vista frontal da Igreja Matriz Nossa Senhora do Rosário em Pirenópolis, com as duas torres e fachada completa.'],
    'natureza' => ['author' => 'Tiago Caramuru', 'sourceUrl' => 'https://commons.wikimedia.org/wiki/File:Cachoeira_do_Abade_-_Piren%C3%B3polis,_Goi%C3%A1s.jpg', 'license' => 'CC BY-SA 3.0', 'licenseUrl' => 'https://creativecommons.org/licenses/by-sa/3.0/', 'alt' => 'A queda da Cachoeira do Abade, entre rochas e vegetação, em Pirenópolis.'],
    'cultura' => ['author' => 'Rossyni Gomes Pompêo de Pina', 'sourceUrl' => 'https://commons.wikimedia.org/wiki/File:Mascarado_das_Cavalhadas_de_Piren%C3%B3polis.jpg', 'license' => 'CC BY-SA 4.0', 'licenseUrl' => 'https://creativecommons.org/licenses/by-sa/4.0/', 'alt' => 'Mascarado das Cavalhadas de Pirenópolis ao ar livre, com máscara verde e amarela, flores nos chifres e roupa dourada.'],
];
$creditsFile = __DIR__ . '/assets/photos/credits.json';
if (is_file($creditsFile)) {
    $credits = json_decode((string) file_get_contents($creditsFile), true);
    if (is_array($credits)) foreach ($photos as $key => $fallback) if (isset($credits[$key]) && is_array($credits[$key])) $photos[$key] = array_replace($fallback, $credits[$key]);
}
function esc(string $value): string { return htmlspecialchars($value, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8'); }
function photoCredit(array $photo): string {
    $author = (string) ($photo['credit'] ?? $photo['author'] ?? '');
    $source = (string) ($photo['sourceUrl'] ?? '');
    $license = (string) ($photo['license'] ?? '');
    $licenseUrl = (string) ($photo['licenseUrl'] ?? '');
    $authorHtml = str_starts_with($source, 'https://') ? '<a href="' . esc($source) . '" target="_blank" rel="noopener noreferrer">' . esc($author) . '</a>' : esc($author);
    $licenseHtml = str_starts_with($licenseUrl, 'https://') ? '<a href="' . esc($licenseUrl) . '" target="_blank" rel="license noopener noreferrer">' . esc($license) . '</a>' : esc($license);
    return 'Foto: ' . $authorHtml . ($license ? ' · ' . $licenseHtml : '');
}
?>
<!doctype html>
<html lang="pt-BR">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
  <meta name="theme-color" content="#07378d">
  <meta name="description" content="Conheça a PirIA, a assistente turística do PiriTour. Explore lugares, sabores, cachoeiras, experiências e artesanato de Pirenópolis.">
  <meta property="og:type" content="website">
  <meta property="og:title" content="PirIA — Pirenópolis na conversa | PiriTour">
  <meta property="og:description" content="Sua próxima descoberta começa em Piri. Conheça a assistente do PiriTour e explore o catálogo de Pirenópolis.">
  <meta property="og:url" content="https://piritur.com.br/piria/">
  <meta property="og:image" content="https://piritur.com.br/piria/assets/brand/piria-mascot.webp">
  <meta property="og:locale" content="pt_BR">
  <link rel="canonical" href="https://piritur.com.br/piria/">
  <base href="/piria/">
  <link rel="icon" type="image/png" href="assets/brand/piria-symbol.png">
  <link rel="preload" href="assets/fonts/manrope-latin.woff2" as="font" type="font/woff2" crossorigin>
  <link rel="stylesheet" href="assets/piria.css?v=1">
  <script src="assets/piria.js?v=1" defer></script>
  <title>PirIA — Pirenópolis na conversa | PiriTour</title>
</head>
<body>
  <div class="ambient-background" aria-hidden="true"><div class="ambient-glow ambient-glow-one"></div><div class="ambient-glow ambient-glow-two"></div><svg class="connected-circuits" viewBox="0 0 1600 4100" preserveAspectRatio="none" fill="none"><g class="circuit-underlay"><path d="M1510 0v460l-145 145v510l-470 470v590l-720 720v500l210 210v495"/><path d="M1570 0v490l-145 145v510l-470 470v590l-720 720v455l210 210v505"/><path d="M0 690h175l185 185h310l160 160h350l155-155h265M0 1840h250l120 120h390l160 160h680M1600 3160h-160l-100 100H650l-160 160H0"/></g><g class="circuit-flow"><path pathLength="100" d="M1510 0v460l-145 145v510l-470 470v590l-720 720v500l210 210v495"/><path pathLength="100" d="M0 690h175l185 185h310l160 160h350l155-155h265M0 1840h250l120 120h390l160 160h680M1600 3160h-160l-100 100H650l-160 160H0"/></g><g class="circuit-nodes"><circle cx="1365" cy="1115" r="9"/><circle cx="895" cy="2175" r="9"/><circle cx="175" cy="690" r="9"/><circle cx="920" cy="2120" r="9"/><circle cx="650" cy="3260" r="9"/></g></svg></div>
  <a class="skip-link" href="#conteudo">Pular para o conteúdo</a>
  <header class="site-header" id="inicio">
    <div class="shell header-inner">
      <a class="brand" href="#inicio" aria-label="PirIA, uma assistente do PiriTour — início">
        <img src="assets/brand/piria-logo.webp" alt="PirIA" width="180" height="62" fetchpriority="high">
        <span class="brand-parent">por <strong>PiriTour</strong></span>
      </a>
      <button class="menu-toggle" type="button" aria-label="Abrir menu" aria-controls="site-nav" aria-expanded="false"><span></span><span></span></button>
      <nav class="site-nav" id="site-nav" aria-label="Navegação principal">
        <a href="#a-piria">A PirIA</a>
        <a href="#descobertas">Suas descobertas</a>
        <a href="#empresas">Para empresas</a>
        <button class="button button-small button-blue" type="button" data-explore>Explorar Piri <span aria-hidden="true">↗</span></button>
      </nav>
    </div>
  </header>

  <main id="conteudo">
    <section class="hero shell" aria-labelledby="hero-title">
      <div class="hero-copy">
        <p class="eyebrow hero-eyebrow"><span class="live-dot" aria-hidden="true"></span> O PiriTour apresenta</p>
        <h1 id="hero-title">Pirenópolis<br>na <span>conversa.</span></h1>
        <p class="hero-description">Tem um pouquinho de Piri que combina com você. Conheça a <strong>PirIA</strong>, a assistente do PiriTour feita para ajudar na sua próxima descoberta.</p>
        <div class="hero-actions">
          <button class="button button-blue button-primary" type="button" data-explore>Explorar com a PirIA <span class="button-arrow" aria-hidden="true">↗</span></button>
          <a class="text-link" href="#a-piria">Conheça a ideia <span aria-hidden="true">↓</span></a>
        </div>
        <p class="hero-availability">Explore agora o catálogo.<br class="mobile-break"> A conversa com IA é a próxima etapa.</p>
      </div>
      <div class="hero-art" aria-hidden="true">
        <div class="hero-orbit orbit-one"></div><div class="hero-orbit orbit-two"></div>
        <svg class="hero-circuit circuit-top" viewBox="0 0 260 100" fill="none"><path d="M1 70h60l42-42h75l24-24h45"/><circle cx="247" cy="4" r="4"/><circle cx="178" cy="28" r="4"/></svg>
        <div class="hero-aura"></div>
        <img class="hero-mascot" src="assets/brand/piria-mascot.webp" alt="" width="900" height="1100" fetchpriority="high" decoding="async">
        <div class="art-caption"><span class="caption-line"></span> TRADIÇÃO QUE ENCONTRA O FUTURO</div>
        <span class="art-coordinate">15°51′ S · 48°57′ O</span>
      </div>
      <div class="hero-bottom"><span>Uma cidade. Muitas formas de sentir.</span><a href="#descobertas" aria-label="Descer para suas descobertas"><span aria-hidden="true">↓</span></a><span>Pirenópolis, Goiás</span></div>
    </section>

    <section class="intro-section shell" id="a-piria" aria-labelledby="intro-title">
      <div class="section-label"><span class="section-number">01 /</span><p>UMA NOVA COMPANHIA PARA EXPLORAR</p></div>
      <div class="intro-grid">
        <h2 id="intro-title">Uma boa viagem<br>começa com<br><span>uma boa descoberta.</span></h2>
        <div class="intro-copy">
          <p class="lead">Piri tem história nas ruas, encontros à mesa e surpresas depois da próxima curva.</p>
          <p>A PirIA nasce para aproximar tudo isso de você. Uma assistente com a identidade da cidade, conectada ao catálogo do PiriTour e, em breve, a uma conversa que ajuda a encontrar o que faz sentido para o seu momento.</p>
          <div class="brand-relationship"><span class="platform-name">Piri<span>Tour</span></span><span class="relationship-line" aria-hidden="true"></span><img src="assets/brand/piria-logo.webp" alt="PirIA" width="130" height="45" loading="lazy"></div>
          <p class="relationship-caption">O PiriTour é a plataforma.<br>A PirIA é a assistente que caminha com você.</p>
        </div>
      </div>
    </section>

    <section class="discovery-section" id="descobertas" aria-labelledby="discovery-title">
      <div class="shell">
        <div class="section-label"><span class="section-number">02 /</span><p>SEU JEITO DE VIVER PIRI</p></div>
        <div class="section-heading"><h2 id="discovery-title">Comece por<br>um clássico de <span>Piri.</span></h2><p>Lugares que contam a cidade.<br>Escolha seu primeiro encontro.</p></div>
        <div class="discovery-list">
          <?php foreach ($topics as [$number, $title, $description, $action, $icon, $layout, $query]): ?>
          <button class="discovery-item landmark-<?= esc($layout) ?>" type="button" data-explore data-category="passeios" data-query="<?= esc($query) ?>" aria-label="<?= esc($action) ?>">
            <span class="discovery-number"><?= esc($number) ?></span><?php if ($icon): ?><img class="discovery-icon" src="assets/brand/icons/<?= esc($icon) ?>.webp" alt="" width="120" height="120" loading="lazy" decoding="async"><?php endif; ?><span class="discovery-content"><strong><?= esc($title) ?></strong><span><?= esc($description) ?></span></span><span class="discovery-action" aria-hidden="true">↗</span>
          </button>
          <?php endforeach; ?>
        </div>
        <div class="discovery-footer"><p>Sabores, hospedagens e serviços também fazem parte do roteiro.</p><button class="text-link" type="button" data-explore>Explorar todo o catálogo <span aria-hidden="true">↗</span></button></div>
      </div>
    </section>

    <section class="how-section shell" id="como-funciona" aria-labelledby="how-title">
      <div class="section-label"><span class="section-number">03 /</span><p>DO INTERESSE AO PRÓXIMO CAMINHO</p></div>
      <div class="story-heading"><h2 id="how-title">Menos procura.<br>Mais <span>encontros.</span></h2><p>O PiriTour organiza a descoberta.<br>A PirIA vai ajudar a conectar os pontos.</p></div>
      <div class="scroll-story" id="scroll-story">
        <div class="story-copy">
          <article class="story-step is-current" data-scene="0"><span class="story-index">01</span><p class="eyebrow">UMA IDEIA VIRA CAMINHO</p><h3>Comece com<br>uma vontade.</h3><p>Uma pausa para um café. Uma rua que você ainda não conhece. Um lugar para ficar. Escolha uma categoria ou busque o que combina com seu momento.</p><button class="text-link" type="button" data-explore>Encontrar meu caminho <span aria-hidden="true">↗</span></button></article>
          <article class="story-step" data-scene="1"><span class="story-index">02</span><p class="eyebrow">TEM MAIS DE PERTO</p><h3>Conheça antes<br>de escolher.</h3><p>Do centro ao Cerrado, cada opção tem seu próprio jeito de receber. Veja as informações, a localização e os canais disponíveis no catálogo.</p><button class="text-link" type="button" data-explore data-category="passeios">Descobrir experiências <span aria-hidden="true">↗</span></button></article>
          <article class="story-step" data-scene="2"><span class="story-index">03</span><p class="eyebrow">DE PIRI, PARA A SUA HISTÓRIA</p><h3>Siga para<br>o próximo encontro.</h3><p>Converse com o estabelecimento e confirme as condições da experiência. Leve de Piri um sabor, uma história ou algo feito por quem vive aqui.</p><button class="text-link" type="button" data-explore data-category="compras">Ver arte & descobertas <span aria-hidden="true">↗</span></button></article>
        </div>
        <div class="story-media" aria-label="Olhares de Pirenópolis">
          <div class="story-image-frame">
            <figure class="story-image is-current" data-scene-image="0"><div class="story-photo"><img src="assets/photos/cidade.webp" alt="<?= esc((string) $photos['cidade']['alt']) ?>" width="1200" height="800" loading="lazy" decoding="async"></div><figcaption><span>Um primeiro encontro.</span><small data-photo-credit="cidade"><?= photoCredit($photos['cidade']) ?></small></figcaption></figure>
            <figure class="story-image" data-scene-image="1" inert><div class="story-photo"><img src="assets/photos/natureza.webp" alt="<?= esc((string) $photos['natureza']['alt']) ?>" width="1200" height="800" loading="lazy" decoding="async"></div><figcaption><span>Um novo jeito de sentir.</span><small data-photo-credit="natureza"><?= photoCredit($photos['natureza']) ?></small></figcaption></figure>
            <figure class="story-image" data-scene-image="2" inert><div class="story-photo"><img src="assets/photos/cultura.webp" alt="<?= esc((string) $photos['cultura']['alt']) ?>" width="1200" height="800" loading="lazy" decoding="async"></div><figcaption><span>Uma história para levar.</span><small data-photo-credit="cultura"><?= photoCredit($photos['cultura']) ?></small></figcaption></figure>
            <div class="story-icon-badge" aria-hidden="true"><img src="assets/brand/icons/cultura.webp" alt="" width="96" height="96"></div>
            <span class="story-photo-label">OLHARES DE PIRI</span>
            <div class="story-progress" aria-hidden="true"><span></span></div>
          </div>
          <div class="story-media-note"><span class="story-step-count">01 <i>/ 03</i></span><span>A descoberta acompanha você.</span></div>
        </div>
      </div>
    </section>

    <section class="invitation-section shell" aria-label="Explore Pirenópolis">
      <div class="invitation-inner">
        <svg class="invitation-circuit" viewBox="0 0 390 130" fill="none" aria-hidden="true"><path d="M0 104h96l40-40h110l58-58h70"/><path d="M0 126h122l40-40h97l58-58h73"/><circle cx="136" cy="64" r="6"/><circle cx="374" cy="6" r="5"/></svg>
        <div><p class="eyebrow">SUA PRÓXIMA DESCOBERTA</p><h2>Piri tem muito<br>para te contar.</h2></div>
        <button class="button button-white" type="button" data-explore>Por onde começamos? <span class="button-arrow" aria-hidden="true">↗</span></button>
      </div>
    </section>

    <section class="business-section shell" id="empresas" aria-labelledby="business-title">
      <div class="section-label"><span class="section-number">04 /</span><p>PARA QUEM FAZ PIRENÓPOLIS ACONTECER</p></div>
      <div class="business-grid"><h2 id="business-title">Sua empresa.<br>No caminho de<br><span>quem visita Piri.</span></h2><div class="business-copy"><p class="lead">Mais informação para quem visita. Mais contexto sobre o que você oferece.</p><p>O PiriTour está sendo preparado para reunir estabelecimentos de diferentes nichos. Cada empresa terá seu espaço para compartilhar informações, apresentar suas experiências e conectar os sistemas disponíveis para a sua operação.</p><p>A PirIA fará parte desse encontro, ajudando o turista a descobrir opções além da primeira ideia.</p><a class="button button-outline" href="https://nagabot-production.up.railway.app/" target="_blank" rel="noopener noreferrer">Área dos estabelecimentos <span aria-hidden="true">↗</span></a><small>Acesso para empresas cadastradas na plataforma.</small></div></div>
    </section>

    <section class="faq-section shell" aria-labelledby="faq-title">
      <div class="faq-intro"><p class="eyebrow">PODE PERGUNTAR</p><h2 id="faq-title">Antes da<br>próxima descoberta.</h2></div>
      <div class="faq-list">
        <?php foreach ($questions as [$question, $answer]): ?>
        <details><summary><?= esc($question) ?><span class="faq-plus" aria-hidden="true"></span></summary><p><?= esc($answer) ?></p></details>
        <?php endforeach; ?>
      </div>
    </section>
  </main>

  <footer class="site-footer"><div class="shell footer-inner"><div class="footer-brand"><img src="assets/brand/piria-logo.webp" alt="PirIA" width="150" height="52" loading="lazy"><p>Uma assistente do <strong>PiriTour</strong>.</p></div><p>Pirenópolis na conversa.<br><span>Feita para descobrir, com você.</span></p><a href="#inicio" class="back-top">De volta ao começo <span aria-hidden="true">↑</span></a></div><div class="shell footer-bottom"><small>© <?= date('Y') ?> PiriTour · PirIA</small><a href="assets/credits.txt" target="_blank" rel="noopener noreferrer">Créditos das imagens ↗</a><span>Pirenópolis, Goiás, Brasil</span></div></footer>

  <dialog id="explore-dialog" class="explore-dialog" aria-labelledby="explore-title">
    <div class="explore-top"><div><p class="eyebrow">BUSCA NO CATÁLOGO DO PIRITOUR</p><h2 id="explore-title">Encontre sua próxima descoberta.</h2></div><button class="close-dialog" type="button" aria-label="Fechar busca">×</button></div>
    <div class="explore-list-view" id="explore-list-view">
      <form id="explore-form" class="explore-form" role="search"><label for="explore-query">O que você quer descobrir em Piri?</label><div><input id="explore-query" name="q" type="search" maxlength="160" autocomplete="off" placeholder="Um café, uma cachoeira, um lugar…"><button class="button button-blue" type="submit">Buscar <span aria-hidden="true">↗</span></button></div></form>
      <div class="category-options" id="category-options" role="group" aria-label="Categoria da descoberta"><button type="button" class="selected" data-filter="" aria-pressed="true">Tudo em Piri</button><button type="button" data-filter="passeios" aria-pressed="false">O que fazer</button><button type="button" data-filter="gastronomia" aria-pressed="false">Onde comer</button><button type="button" data-filter="hospedagem" aria-pressed="false">Onde ficar</button><button type="button" data-filter="compras" aria-pressed="false">Arte & compras</button><button type="button" data-filter="servicos" aria-pressed="false">Serviços</button></div>
      <div class="result-bar"><p id="result-status" role="status" aria-live="polite">Escolha uma categoria ou faça uma busca.</p><span id="result-page"></span></div>
      <div class="search-results" id="search-results" aria-busy="false"></div>
      <div class="result-pagination" id="result-pagination" hidden><button id="previous-page" class="button button-outline button-small" type="button">← Anterior</button><span id="pagination-label"></span><button id="next-page" class="button button-outline button-small" type="button">Próxima →</button></div>
      <p class="explore-note">Nesta primeira versão, a descoberta começa pelo catálogo. A conversa com IA chega na próxima etapa.</p>
    </div>
    <div class="explore-detail-view" id="explore-detail-view" hidden></div>
  </dialog>
  <noscript><div class="noscript-note">Você pode conhecer a PirIA nesta página. Ative o JavaScript no navegador para usar a busca do catálogo.</div></noscript>
</body>
</html>
