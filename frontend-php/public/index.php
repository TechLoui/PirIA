<?php
declare(strict_types=1);
header('Content-Type: text/html; charset=utf-8');
header('Cache-Control: no-cache');
header('X-Content-Type-Options: nosniff');
header('X-Frame-Options: DENY');
header('Referrer-Policy: strict-origin-when-cross-origin');
header("Content-Security-Policy: default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data: https:; font-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'");
function html(string $value): string { return htmlspecialchars($value, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8'); }
$categories = [
    ['hospedagem', 'Onde ficar', 'hospedagem'],
    ['gastronomia', 'Onde comer', 'gastronomia'],
    ['passeios', 'O que fazer', 'cachoeira'],
    ['compras', 'Arte e compras', 'artesanato'],
    ['servicos', 'Serviços locais', 'servicos'],
];
$heroPaintings = ['casario', 'matriz', 'ponte', 'mascarado', 'cavalhadas', 'escultura', 'anoitecer'];
$heroSuggestionPool = [
    ['Onde ficar', 'Onde ficar em Pirenópolis para um fim de semana?'],
    ['Cachoeiras', 'Quais cachoeiras posso conhecer em Pirenópolis?'],
    ['Centro Histórico', 'O que fazer no Centro Histórico de Pirenópolis?'],
    ['Onde comer', 'Quero sugestões de lugares para comer em Pirenópolis.'],
    ['Com crianças', 'O que fazer em Pirenópolis com crianças?'],
    ['Fim de semana', 'Me ajude a montar um roteiro de fim de semana em Pirenópolis.'],
    ['Mascarados', 'Quem são os mascarados das Cavalhadas de Pirenópolis?'],
    ['Artesanato', 'Onde conhecer o artesanato e a arte local de Pirenópolis?'],
    ['Trilhas', 'Quais trilhas posso conhecer em Pirenópolis e o que preciso saber antes de ir?'],
    ['Pôr do sol', 'Onde posso apreciar o pôr do sol em Pirenópolis?'],
    ['Café da manhã', 'Onde tomar um bom café da manhã em Pirenópolis?'],
    ['Viagem a dois', 'Quero ideias para uma viagem a dois em Pirenópolis.'],
    ['Um dia em Piri', 'Tenho um dia em Pirenópolis. O que posso conhecer?'],
    ['Dias de chuva', 'O que fazer em Pirenópolis em um dia de chuva?'],
    ['Sabores de Goiás', 'Quero experimentar a culinária goiana em Pirenópolis. Por onde começar?'],
    ['História de Piri', 'Me conte um pouco da história e das curiosidades de Pirenópolis.'],
    ['Acessibilidade', 'Como planejar um passeio acessível em Pirenópolis e o que devo confirmar com os locais?'],
    ['Perto do Centro', 'Quero encontrar uma hospedagem perto do Centro Histórico de Pirenópolis.'],
];
$heroSuggestions = $heroSuggestionPool;
shuffle($heroSuggestions);
$heroSuggestions = array_slice($heroSuggestions, 0, 3);
function travelArtIcon(string $name): string {
    return '<img class="travel-watercolor-icon" src="/assets/piritur/icons/' . html($name) . '.webp" alt="" width="128" height="128" loading="lazy" decoding="async">';
}
function travelIcon(string $name): string {
    $paths = [
        'arrow' => '<path d="M4 12h15m-6-6 6 6-6 6"/>',
        'left' => '<path d="M20 12H5m6-6-6 6 6 6"/>',
        'down' => '<path d="M12 4v15m-6-6 6 6 6-6"/>',
        'up-right' => '<path d="M6 18 18 6M7 6h11v11"/>',
        'search' => '<circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 4 4"/>',
        'pause' => '<path d="M9 5v14m6-14v14"/>',
        'play' => '<path d="m9 5 11 7-11 7V5Z"/>',
        'refresh' => '<path d="M20 7v5h-5M4 17v-5h5M6.1 7a7 7 0 0 1 11.6-1.4L20 8M4 16l2.3 2.4A7 7 0 0 0 17.9 17"/>',
    ];
    return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' . $paths[$name] . '</svg>';
}
$gallery = [
    ['casario', 'RUAS DE PEDRA', 'Centro Histórico', '/assets/piritur/photos/casario.webp', 'Casario colonial e rua de pedra no Centro Histórico de Pirenópolis.', 1920, 1282, 'Augusto Miranda / MTur', 'https://commons.wikimedia.org/wiki/File:Augusto_Miranda_Centro_Historico_Pirenopolis_GO_(25992535007).jpg'],
    ['ponte', 'PELOS CAMINHOS DA CIDADE', 'Ponte do Carmo', '/assets/piritur/photos/carousel/ponte-carmo.webp', 'Ponte de madeira vermelha e branca sobre o Rio das Almas, no Centro Histórico de Pirenópolis.', 1600, 1200, 'Fronteira · CC BY-SA 4.0', 'https://commons.wikimedia.org/wiki/File:Ponte_do_Carmo,_Piren%C3%B3polis,_agosto_de_2023_(1).jpg'],
    ['abade', 'UM RESPIRO NO CERRADO', 'Cachoeira do Abade', '/assets/piritur/photos/natureza.webp', 'Queda da Cachoeira do Abade, com rochas e água em primeiro plano, em Pirenópolis.', 1280, 853, 'Tiago Caramuru · CC BY-SA 3.0', 'https://commons.wikimedia.org/wiki/File:Cachoeira_do_Abade_-_Piren%C3%B3polis,_Goi%C3%A1s.jpg'],
    ['matriz', 'HISTÓRIA PARA VER DE PERTO', 'Matriz do Rosário', '/assets/piritur/photos/cidade.webp', 'Fachada e torres da Igreja Matriz Nossa Senhora do Rosário, em Pirenópolis.', 1400, 935, 'Augusto Miranda / MTur', 'https://commons.wikimedia.org/wiki/File:Augusto_Miranda_Igreja_Matriz_Nossa_Senhora_Rosario_Pirenopolis_GO_(40864570501).jpg'],
    ['pireneus', 'O HORIZONTE SE ABRE', 'Parque dos Pireneus', '/assets/piritur/photos/carousel/parque-pireneus.webp', 'Estrada de terra entre a vegetação do Cerrado e formações rochosas no Parque dos Pireneus.', 1600, 899, 'Augusto Miranda / MTur', 'https://commons.wikimedia.org/wiki/File:Augusto_Miranda_Parque_Pirineus_Pirenopolis_GO_(25992449197).jpg'],
    ['cavalhadas', 'A CULTURA VIVE AQUI', 'Mascarados de Piri', '/assets/piritur/photos/cultura.webp', 'Mascarado das Cavalhadas de Pirenópolis com máscara verde e amarela e traje dourado.', 1280, 853, 'Rossyni Gomes Pompêo de Pina · CC BY-SA 4.0', 'https://commons.wikimedia.org/wiki/File:Mascarado_das_Cavalhadas_de_Piren%C3%B3polis.jpg'],
    ['anoitecer', 'SEM PRESSA DE IR EMBORA', 'O anoitecer no Cerrado', '/assets/piritur/photos/carousel/anoitecer-pireneus.webp', 'Silhuetas das árvores do Cerrado contra o céu ao anoitecer, perto do Parque dos Pireneus, em Pirenópolis.', 1600, 1200, 'Pwoli · CC BY-SA 4.0', 'https://commons.wikimedia.org/wiki/File:Anoitecer_nos_Pireneus_(Piren%C3%B3polis,_GO).jpg'],
];
$galleryById = array_column($gallery, null, 0);
function photoRibbon(array $photo, string $class): void {
    [, , $title, $src, $alt, $width, $height, $credit, $source] = $photo;
    ?>
    <figure class="chapter-ribbon <?= html($class) ?>">
      <div class="chapter-ribbon-media"><img src="<?= html($src) ?>" alt="<?= html($alt) ?>" width="<?= $width ?>" height="<?= $height ?>" loading="lazy" decoding="async"></div>
      <figcaption class="container chapter-ribbon-caption"><a href="<?= html($source) ?>" target="_blank" rel="noopener noreferrer"><span><?= html($title) ?></span><small><?= html($credit) ?></small><?= travelIcon('up-right') ?></a></figcaption>
    </figure>
    <?php
}
function paintedEdge(): void { ?>
    <div class="chapter-edge" aria-hidden="true">
      <svg viewBox="0 0 1440 160" preserveAspectRatio="none" focusable="false">
        <path class="edge-wash" d="M0 58C110 13 193 90 330 62S523 7 670 37 858 97 1004 55 1250 8 1440 35V160H0Z"/>
        <path class="edge-pigment" d="M0 84C125 44 222 114 360 82S567 43 736 75 959 105 1108 70 1301 47 1440 73V160H0Z"/>
        <path d="M0 111C93 101 119 125 208 117S324 87 418 101 547 124 642 113 746 90 845 106 977 127 1089 109 1300 90 1440 105V160H0Z"/>
      </svg>
    </div>
<?php }
?>
<!doctype html>
<html lang="pt-BR">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
  <meta name="theme-color" content="#294333">
  <meta name="description" content="Encontre onde ficar, comer e o que fazer em Pirenópolis. Descubra lugares no PiriTur e converse com a PirIA para planejar sua visita.">
  <meta property="og:type" content="website">
  <meta property="og:title" content="PiriTur · Piri, do seu jeito.">
  <meta property="og:description" content="Lugares, sabores e experiências de Pirenópolis. Sua próxima descoberta começa aqui.">
  <meta property="og:url" content="https://piritur.com.br/">
  <meta property="og:image" content="https://piritur.com.br/assets/piritur/photos/casario.webp">
  <meta property="og:image:alt" content="Casario e rua de pedra no Centro Histórico de Pirenópolis.">
  <link rel="canonical" href="https://piritur.com.br/">
  <title>PiriTur · Piri, do seu jeito.</title>
  <link rel="icon" type="image/png" sizes="32x32" href="/assets/piritur/brand/favicon.png?v=1">
  <link rel="icon" type="image/svg+xml" href="/assets/piritur/brand/favicon.svg?v=1">
  <link rel="apple-touch-icon" sizes="180x180" href="/assets/piritur/brand/apple-touch-icon.png?v=1">
  <link rel="preload" href="/piria/assets/fonts/manrope-latin.woff2" as="font" type="font/woff2" crossorigin>
  <link rel="preload" href="/assets/piritur/fonts/fraunces-latin.woff2" as="font" type="font/woff2" crossorigin>
  <link rel="stylesheet" href="/piria/assets/assistant.css?v=partner-focus-20261212">
  <link rel="stylesheet" href="/piria/assets/flow-frame.css?v=viewport-20261215">
  <link rel="stylesheet" href="/assets/piritur/site.css?v=4">
  <link rel="stylesheet" href="/assets/piritur/design.css?v=3">
  <link rel="stylesheet" href="/assets/piritur/carousel.css?v=2">
  <link rel="stylesheet" href="/assets/piritur/companion.css?v=2">
  <link rel="stylesheet" href="/assets/piritur/journey.css?v=13">
  <link rel="stylesheet" href="/assets/piritur/chapters.css?v=4">
  <link rel="stylesheet" href="/assets/piritur/refinements.css?v=8">
  <link rel="stylesheet" href="/assets/piritur/motion.css?v=3">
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
  <script defer src="/assets/piritur/carousel.js?v=5"></script>
  <script defer src="/assets/piritur/journey.js?v=7"></script>
  <script defer src="/assets/piritur/partner-rail.js?v=gallery-20261215"></script>
  <script defer src="/assets/piritur/category-loop.js?v=2"></script>
  <script defer src="/assets/piritur/motion.js?v=4"></script>
</head>
<body class="journey-page">
  <a class="skip-link" href="#hero-question">Pular para a busca</a>
  <header class="travel-header" id="travel-header">
    <div class="header-inner">
      <a class="brand" href="/" aria-label="PiriTur, início" data-header-brand><img src="/assets/piritur/brand/piritur.webp" alt="PiriTur" width="960" height="263"></a>
      <button class="menu-toggle" id="travel-menu-toggle" type="button" aria-label="Abrir menu" aria-controls="travel-nav" aria-expanded="false"><span></span><span></span></button>
      <nav class="travel-nav" id="travel-nav" aria-label="Navegação principal">
        <a href="/explorar/">Guia de Piri</a><a href="#cultura">Cultura</a><a href="#natureza">Natureza</a><a href="#duvidas">Dúvidas</a><a class="nav-business" href="/piria/#participar">Seja parceiro <?= travelIcon('up-right') ?></a>
      </nav>
    </div>
  </header>
  <main id="conteudo">
    <section class="journey-hero" aria-labelledby="home-title" data-hero>
      <div class="hero-art" aria-hidden="true">
        <?php foreach ($heroPaintings as $index => $painting): ?>
          <?php $artSrc = '/assets/piritur/art/' . $painting . '.webp' . ($painting === 'matriz' ? '?v=2' : ''); ?>
          <img class="hero-painting" data-hero-painting="<?= html($painting) ?>" alt="" decoding="async" <?php if ($index === 0): ?>src="<?= html($artSrc) ?>" fetchpriority="high"<?php else: ?>data-src="<?= html($artSrc) ?>" hidden<?php endif; ?>>
        <?php endforeach; ?>
      </div>
      <div class="container hero-content">
        <div class="journey-intro">
          <img class="hero-brand" data-hero-brand src="/assets/piritur/brand/piritur.webp" alt="PiriTur" width="960" height="263">
          <p class="journey-location"><?= travelArtIcon('servicos') ?> Pirenópolis, Goiás</p>
          <h1 id="home-title">Viva Piri <em>de perto.</em></h1>
          <p>Descubra o que fazer, onde ficar e os sabores de Pirenópolis.</p>
          <form class="hero-query" data-hero-query role="search" aria-label="Perguntar à PirIA" action="/piria/">
            <label for="hero-question"><img class="hero-query-avatar" src="/piria/assets/brand/chat/piria-avatar.webp" alt="" width="400" height="400"><span class="assistant-visually-hidden">Pergunte à PirIA sobre Pirenópolis</span></label>
            <input id="hero-question" type="search" maxlength="1000" placeholder="Ex.: <?= html($heroSuggestions[0][1]) ?>" autocomplete="off" required>
            <button class="button button-forest" type="submit">Perguntar <span class="hero-query-destination">à PirIA</span> <?= travelIcon('arrow') ?></button>
          </form>
          <div class="hero-suggestions" role="group" aria-label="Perguntas recomendadas" data-hero-suggestions="<?= html(json_encode($heroSuggestionPool, JSON_UNESCAPED_UNICODE | JSON_THROW_ON_ERROR)) ?>">
            <div class="hero-suggestion-list" id="hero-suggestion-list">
              <?php foreach ($heroSuggestions as [$label,$question]): ?><button type="button" data-hero-question="<?= html($question) ?>"><?= html($label) ?></button><?php endforeach; ?>
            </div>
            <button class="hero-suggestions-more" type="button" data-hero-more aria-controls="hero-suggestion-list" hidden><?= travelIcon('refresh') ?> Outras ideias</button>
          </div>
          <p class="assistant-visually-hidden" data-hero-suggestion-status role="status" aria-live="polite" aria-atomic="true"></p>
        </div>
        <div class="hero-controls">
          <a class="hero-discover-link" href="#explorar">Explorar parceiros <?= travelIcon('down') ?></a>
        </div>
      </div>
      <?php paintedEdge(); ?>
    </section>

    <section class="discovery-section container" id="explorar" aria-labelledby="discover-title">
      <div class="partner-heading">
        <div><p class="eyebrow">ENCONTROS PELO CAMINHO</p><h2 id="discover-title">Parceiros do PiriTur</h2></div>
      </div>
      <div class="category-loop" data-category-loop role="group" aria-label="Filtrar parceiros por categoria">
        <div class="category-loop-track">
          <div class="discovery-categories" data-category-original>
            <button type="button" class="category-chip is-active" data-discover-category="" aria-pressed="true" aria-controls="discover-results"><?= travelArtIcon('bussola') ?><span>Todos</span></button>
            <?php foreach ($categories as [$id,$name,$icon]): ?><button type="button" class="category-chip" data-discover-category="<?= html($id) ?>" aria-pressed="false" aria-controls="discover-results"><?= travelArtIcon($icon) ?><span><?= html($name) ?></span></button><?php endforeach; ?>
          </div>
        </div>
      </div>
      <div class="discover-results-top"><p id="discover-status" role="status" aria-live="polite">Escolha uma categoria para conhecer os parceiros.</p><span id="discover-total" hidden></span><p id="partner-rail-hint" hidden>Arraste para explorar<span class="assistant-visually-hidden">. No teclado, use as setas laterais.</span></p></div>
      <div class="partner-rail-stage">
        <div class="discover-results" id="discover-results" role="region" aria-label="Sugestões de parceiros" aria-describedby="partner-rail-hint" tabindex="0" aria-busy="false"></div>
        <div class="partner-rail-meter" data-rail-meter aria-hidden="true" hidden><span></span></div>
      </div>
      <div class="discover-more"><button class="button button-outline" id="discover-load-more" type="button" hidden>Ver mais lugares</button></div>
    </section>

    <section class="directory-preview" aria-labelledby="directory-preview-title">
      <div class="container">
        <div class="directory-preview-heading"><div><p class="eyebrow">PIRI, DO SEU JEITO</p><h2 id="directory-preview-title">Cada caminho,<br><em>uma descoberta.</em></h2></div><p>Encontre seu cantinho para ficar e conheça os sabores, os passeios e os negócios de Pirenópolis no guia da cidade.</p></div>
        <div class="directory-niches">
          <a class="directory-niche" href="/explorar/?category=hospedagem&amp;type=pousadas"><img src="/assets/piritur/art/matriz.webp?v=2" alt="" width="1536" height="1024" loading="lazy" decoding="async"><div><p class="eyebrow">ACONCHEGO COM JEITO DE PIRI</p><h3>Pousadas</h3><p>Uma pausa para descansar e se sentir em casa.</p><span class="directory-niche-link">Encontrar minha pousada ↗</span></div></a>
          <a class="directory-niche" href="/explorar/?category=hospedagem&amp;type=casas-temporada"><img src="/assets/piritur/art/casario.webp" alt="" width="1536" height="1024" loading="lazy" decoding="async"><div><p class="eyebrow">ESPAÇO PARA VIVER A VIAGEM</p><h3>Casas de<br>temporada</h3><p>Casas e chácaras para reunir quem vem com você.</p><span class="directory-niche-link">Descobrir meu refúgio ↗</span></div></a>
        </div>
        <nav class="directory-preview-links" aria-label="Mais caminhos no guia de Pirenópolis"><a href="/explorar/?category=gastronomia"><?= travelArtIcon('gastronomia') ?> Sabores de Piri ↗</a><a href="/explorar/?category=passeios"><?= travelArtIcon('cachoeira') ?> Passeios e natureza ↗</a><a href="/explorar/?category=compras"><?= travelArtIcon('artesanato') ?> Arte e compras ↗</a><a href="/explorar/?category=servicos"><?= travelArtIcon('servicos') ?> Serviços locais ↗</a></nav>
        <div class="directory-preview-all"><a class="button button-outline" href="/explorar/">Explorar o guia completo <?= travelIcon('arrow') ?></a></div>
      </div>
    </section>

    <?php photoRibbon($galleryById['casario'], 'town-ribbon'); ?>

    <section class="story-fold culture-fold" id="cultura" aria-labelledby="culture-title" data-paint>
      <img class="paint-image" src="/assets/piritur/art/mascarado.webp" alt="" width="1536" height="1024" loading="lazy" decoding="async">
      <div class="container fold-layout">
        <div class="fold-copy" data-reveal>
          <span class="fold-icon" aria-hidden="true"><?= travelArtIcon('mascarado') ?></span>
          <p class="eyebrow">CULTURA E TRADIÇÃO</p>
          <h2 id="culture-title">A cidade veste<br><em>a festa.</em></h2>
          <p>Os mascarados dão cor à Festa do Divino. Nas Cavalhadas, suas máscaras de boi, flores e fitas fazem parte de uma tradição que atravessa gerações.</p>
          <button class="button button-forest" type="button" data-open-piria data-piria-prompt="Quem são os mascarados das Cavalhadas de Pirenópolis?">Perguntar sobre os mascarados <?= travelIcon('arrow') ?></button>
        </div>
        <div class="fold-visual" data-reveal>
          <img class="fold-study culture-study" src="/assets/piritur/art/cavalhadas.webp" alt="Aquarela com quatro mascarados a cavalo." width="960" height="640" loading="lazy" decoding="async">
          <a class="fold-photo" href="https://commons.wikimedia.org/wiki/File:Mascarado_das_Cavalhadas_de_Piren%C3%B3polis.jpg" target="_blank" rel="noopener noreferrer">
            <img src="/assets/piritur/photos/cultura.webp" alt="Mascarado das Cavalhadas de Pirenópolis, com traje dourado e máscara verde e amarela." width="1280" height="853" loading="lazy" decoding="async">
            <span>Mascarado das Cavalhadas <?= travelIcon('up-right') ?></span>
          </a>
        </div>
      </div>
      <?php paintedEdge(); ?>
    </section>

    <section class="story-fold nature-fold" id="natureza" aria-labelledby="nature-title" data-paint>
      <img class="paint-image" src="/assets/piritur/art/ponte.webp" alt="" width="1536" height="1024" loading="lazy" decoding="async">
      <div class="container fold-layout">
        <div class="fold-copy" data-reveal>
          <span class="fold-icon" aria-hidden="true"><?= travelArtIcon('cachoeira') ?></span>
          <p class="eyebrow">RIOS, TRILHAS E CERRADO</p>
          <h2 id="nature-title">Do Rio das Almas<br><em>às cachoeiras.</em></h2>
          <p>Cruze a Ponte do Carmo para ver o rio de perto. Se quiser seguir viagem, descubra as trilhas e quedas d’água de Pirenópolis.</p>
          <a class="button button-forest" href="/explorar/?category=passeios">Encontrar passeios <?= travelIcon('arrow') ?></a>
        </div>
        <div class="fold-visual" data-reveal>
          <a class="fold-photo" href="https://commons.wikimedia.org/wiki/File:Cachoeira_do_Abade_-_Piren%C3%B3polis,_Goi%C3%A1s.jpg" target="_blank" rel="noopener noreferrer">
            <img src="/assets/piritur/photos/natureza.webp" alt="Queda d’água da Cachoeira do Abade em Pirenópolis." width="1280" height="853" loading="lazy" decoding="async">
            <span>Cachoeira do Abade <?= travelIcon('up-right') ?></span>
          </a>
          <span class="float-icon fold-compass" aria-hidden="true"><?= travelArtIcon('bussola') ?></span>
        </div>
      </div>
    </section>

    <?php photoRibbon($galleryById['pireneus'], 'cerrado-ribbon'); ?>

    <section class="pc-section" id="inspiracao" aria-labelledby="inspiration-title" data-photo-carousel>
      <div class="container">
        <div class="pc-heading" data-reveal><div><p class="eyebrow">UM LUGAR, MUITOS OLHARES</p><h2 id="inspiration-title">Piri em <em>fotografias.</em></h2><p class="pc-intro">Do casario histórico aos caminhos do Cerrado.</p></div><p class="pc-gallery-hint">Escolha uma cena.<br>Abra a foto para ver de perto.</p></div>
        <div class="pc-gallery">
        <div class="pc-track" data-pc-track tabindex="0" role="region" aria-label="Fotos de Pirenópolis. Use as setas do teclado ou arraste para navegar.">
          <?php foreach ($gallery as $index => [$id,$kicker,$title,$src,$alt,$width,$height,$credit,$source]): ?>
          <figure class="pc-slide" id="foto-<?= html($id) ?>" data-pc-slide role="group" aria-label="<?= $index + 1 ?> de <?= count($gallery) ?>">
            <div class="pc-image"><img src="<?= html($src) ?>" alt="<?= html($alt) ?>" width="<?= $width ?>" height="<?= $height ?>" loading="lazy" decoding="async"><button class="pc-photo-open" type="button" data-pc-open aria-label="Ampliar foto de <?= html($title) ?>" hidden><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 3H3v5m13-5h5v5M3 16v5h5m13-5v5h-5"/></svg></button></div>
            <figcaption class="pc-caption"><div><span class="pc-kicker"><?= html($kicker) ?></span><h3><?= html($title) ?></h3></div><a class="pc-credit" href="<?= html($source) ?>" target="_blank" rel="noopener noreferrer">Foto: <?= html($credit) ?> ↗</a></figcaption>
          </figure>
          <?php endforeach; ?>
        </div>
        <div class="pc-footer"><div class="pc-browser-heading"><span>Escolha seu próximo olhar</span><p class="pc-index" role="status" aria-live="polite" aria-atomic="true"><strong data-pc-current>01</strong> / <?= str_pad((string) count($gallery), 2, '0', STR_PAD_LEFT) ?></p></div><div class="pc-tabs" role="group" aria-label="Escolher uma foto"><?php foreach ($gallery as $index => [$id,$kicker,$title]): ?><button class="pc-tab" type="button" data-pc-to="<?= $index ?>" aria-label="Ver foto: <?= html($title) ?>" aria-pressed="<?= $index === 0 ? 'true' : 'false' ?>" disabled><img src="/assets/piritur/photos/thumbs/<?= html($id) ?>.webp" alt="" width="168" height="112" loading="lazy" decoding="async"><span><?= html($title) ?></span></button><?php endforeach; ?></div></div>
        </div>
      </div>
      <?php paintedEdge(); ?>
    </section>


    <div class="companion-stage">
    <section class="companion-section container" id="sua-companhia" aria-labelledby="companion-title" data-paint>
      <div class="companion-art" data-reveal>
        <img class="companion-mascot" src="/assets/piritur/art/piria-mascot-watercolor.webp" alt="Mascarado da PirIA em aquarela branca e azul, com flores nos chifres e circuitos, olhando para a direita." width="960" height="1152" loading="lazy" decoding="async">
      </div>
      <div class="companion-copy piria-invitation" data-reveal>
        <img class="companion-piria-logo" src="/piria/assets/brand/piria-logo.webp" alt="PirIA" width="180" height="62" loading="lazy" decoding="async">
        <p class="eyebrow">SUA COMPANHIA PARA VIVER PIRI</p>
        <h2 id="companion-title">Descubra Piri.<br><em>Do seu jeito.</em></h2>
        <p>Conte seus planos. A PirIA ajuda a encontrar lugares, sabores e experiências que combinam com a sua viagem.</p>
        <div class="companion-start">
          <p class="companion-start-label">Uma ideia para começar</p>
          <button class="companion-prompt" type="button" data-open-piria data-piria-prompt="Quero conhecer uma cachoeira e um lugar para almoçar." aria-label="Abrir o chat com a sugestão: Quero conhecer uma cachoeira e um lugar para almoçar.">
            <img src="/piria/assets/brand/chat/visitor.webp" alt="" width="80" height="80" loading="lazy" decoding="async">
            <span><small>Você</small><strong>Quero uma cachoeira e um bom almoço.</strong></span>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14m-6-6 6 6-6 6"/></svg>
          </button>
          <div class="companion-quick-prompts" role="group" aria-label="Outras ideias para conversar com a PirIA">
            <button type="button" data-open-piria data-piria-prompt="O que fazer em Pirenópolis com a família?">Um passeio em família <span aria-hidden="true">↗</span></button>
            <button type="button" data-open-piria data-piria-prompt="Quero conhecer a história e a cultura de Pirenópolis.">História e cultura <span aria-hidden="true">↗</span></button>
          </div>
        </div>
        <button class="button companion-chat-button" type="button" data-open-piria>Abrir conversa com a PirIA <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14m-6-6 6 6-6 6"/></svg></button>
        <a class="companion-page-link" href="/piria/">Conheça a PirIA <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 18 18 6M6 6h12v12"/></svg></a>
      </div>
    </section>
    <?php paintedEdge(); ?>
    </div>

    <section class="journey-faq" id="duvidas" aria-labelledby="faq-title" data-paint>
      <img class="paint-image faq-painting" src="/assets/piritur/art/anoitecer.webp" alt="" width="960" height="640" loading="lazy" decoding="async">
      <div class="container faq-layout">
        <div class="faq-intro" data-reveal><h2 id="faq-title">Dúvidas de <em>viagem.</em></h2></div>
        <div class="faq-list" data-reveal>
          <details name="viagem"><summary>Como encontro um lugar em Pirenópolis?</summary><p>Pergunte à PirIA na <a href="#hero-question">abertura</a> ou escolha uma categoria no <a href="/explorar/">guia de Pirenópolis</a>. Abra a ficha para ver os detalhes, as fontes e os contatos disponíveis do lugar.</p></details>
          <details name="viagem"><summary>A PirIA pode ajudar a montar meu roteiro?</summary><p>Sim. Conte quanto tempo você tem, com quem viaja e o que quer conhecer. <button type="button" class="faq-link" data-open-piria>Abra a conversa com a PirIA</button> para receber sugestões.</p></details>
          <details name="viagem"><summary>Como confirmo preços e disponibilidade?</summary><p>Abra a ficha do lugar e use o canal indicado para consultar preços, horários e disponibilidade para as suas datas.</p></details>
          <details name="viagem"><summary>Como meu negócio pode participar?</summary><p><a href="/piria/#participar">Apresente sua empresa pelo formulário</a> para conhecer a proposta de participação no PiriTur.</p></details>
        </div>
      </div>
      <?php paintedEdge(); ?>
    </section>

    <section class="partner-invite" aria-labelledby="business-title" data-paint>
      <img class="paint-image partner-painting" src="/assets/piritur/art/escultura.webp" alt="" width="960" height="640" loading="lazy" decoding="async">
      <div class="container">
        <div class="partner-invite-copy" data-reveal>
          <h2 id="business-title">Seu negócio no <em>PiriTur.</em></h2>
          <p>Apresente sua empresa a quem está planejando visitar Pirenópolis.</p>
          <a class="button button-forest" href="/piria/#participar">Quero ser parceiro <?= travelIcon('up-right') ?></a>
        </div>
      </div>
      <?php paintedEdge(); ?>
    </section>
  </main>
  <footer class="travel-footer">
    <div class="container footer-main">
      <div class="footer-about">
        <a class="brand footer-brand" href="/" aria-label="PiriTur, início"><img src="/assets/piritur/brand/piritur.webp" alt="PiriTur" width="960" height="263"></a>
        <p class="footer-tagline">Encontros, caminhos<br>e um pouco mais <em>de Piri.</em></p>
        <p class="footer-location"><?= travelArtIcon('servicos') ?> Pirenópolis, Goiás</p>
      </div>
      <nav class="footer-links" aria-label="Navegação do rodapé">
        <p class="footer-nav-title">CONTINUE DESCOBRINDO</p>
        <a href="#explorar">Explorar parceiros</a>
        <a href="/explorar/">Guia completo de Pirenópolis</a>
        <a href="/diarias/">Diárias e oportunidades em Piri</a>
        <a href="#cultura">Cultura e tradições</a>
        <a href="#natureza">Natureza e passeios</a>
        <a href="#duvidas">Dúvidas de viagem</a>
        <a class="footer-piria-link" href="/piria/">Conheça a PirIA <?= travelIcon('up-right') ?></a>
      </nav>
      <div class="footer-enrollment">
        <div class="footer-enrollment-copy">
          <span class="footer-invite-label"><?= travelArtIcon('hospedagem') ?> PARA QUEM É DE PIRI</span>
          <h3>Seu negócio<br> também é Piri.</h3>
          <p>Apresente sua empresa a quem está descobrindo a cidade.</p>
        </div>
        <div class="footer-enrollment-actions">
          <a class="button footer-enrollment-cta" href="/piria/#participar">Cadastrar minha empresa <?= travelIcon('up-right') ?></a>
          <a class="footer-company-access" href="/painel/" target="_blank" rel="noopener noreferrer">Já é parceiro? Acesse o painel <?= travelIcon('up-right') ?></a>
        </div>
      </div>
    </div>
    <div class="container footer-bottom"><small>© <?= date('Y') ?> PiriTur · Pirenópolis, Goiás.</small><a href="/assets/piritur/credits.txt" target="_blank" rel="noopener noreferrer">Créditos das imagens <?= travelIcon('up-right') ?></a><span>Feito para descobrir. Pensado para conectar.</span></div>
  </footer>

  <dialog class="place-dialog" id="place-dialog" aria-label="Detalhes do lugar"><button class="place-close" id="place-close" type="button" aria-label="Fechar detalhes">×</button><div id="place-dialog-content"></div></dialog>
  <button class="assistant-launcher assistant-launcher-invite" id="assistant-launcher" data-assistant-base="/piria/" type="button" aria-label="Fale com a PirIA para te ajudar em tudo" aria-haspopup="dialog" aria-controls="assistant-dialog" aria-expanded="false"><span class="assistant-launcher-label" aria-hidden="true"><strong>Fale com a PirIA</strong><small>Pra te ajudar em tudo.</small></span><span class="assistant-launcher-portrait"><img src="/piria/assets/brand/chat/piria-avatar.webp" alt="" width="400" height="400" loading="lazy" decoding="async"><span class="assistant-launcher-spark" aria-hidden="true">✦</span></span></button>
  <dialog class="assistant-dialog" id="assistant-dialog" aria-labelledby="assistant-title" aria-describedby="assistant-description"><div class="assistant-shell"><header class="assistant-header"><img class="assistant-header-avatar" src="/piria/assets/brand/chat/piria-avatar.webp" alt="" width="400" height="400" loading="lazy" decoding="async"><div><h2 id="assistant-title">PirIA</h2><p id="assistant-description">Pirenópolis na conversa.</p></div><button class="assistant-close" id="assistant-close" type="button" aria-label="Fechar conversa">×</button></header><div class="assistant-scroll" id="assistant-scroll"><div class="assistant-messages" id="assistant-messages" role="log" aria-label="Mensagens da conversa" aria-live="polite" aria-relevant="additions" aria-atomic="false"><article class="assistant-message assistant-message-piria"><img class="assistant-message-avatar" src="/piria/assets/brand/chat/piria-avatar.webp" alt="" width="400" height="400" loading="lazy" decoding="async"><div class="assistant-message-content"><strong>PirIA</strong><p>Oi! Eu sou a PirIA. O que você quer descobrir em Pirenópolis?</p></div></article></div><div class="assistant-suggestions" id="assistant-suggestions" aria-label="Sugestões para começar"><button type="button" data-assistant-question="Quero conhecer Piri">Quero conhecer Piri</button><button type="button" data-assistant-question="Onde comer?">Onde comer?</button><button type="button" data-assistant-question="Natureza e passeios">Natureza e passeios</button></div><div class="assistant-typing" id="assistant-typing" hidden aria-hidden="true"><span></span><span></span><span></span></div></div><div class="assistant-notice" id="assistant-notice" hidden><p id="assistant-notice-text"></p><button id="assistant-retry" type="button">Tentar novamente</button></div><form class="assistant-form" id="assistant-form"><label class="assistant-visually-hidden" for="assistant-input">Sua mensagem para a PirIA</label><div class="assistant-composer"><textarea id="assistant-input" name="message" rows="1" maxlength="1000" placeholder="O que você quer descobrir em Piri?" autocomplete="off" enterkeyhint="send" disabled></textarea><button class="assistant-send" id="assistant-send" type="submit" aria-label="Enviar mensagem" disabled><svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="m5 12 7-7 7 7M12 5v14"/></svg></button></div><p class="assistant-status" id="assistant-status" role="status" aria-live="polite">A conversa será preparada quando você abrir.</p><small>Confira horários e condições nos canais dos locais.</small></form></div></dialog>
  <noscript><div class="noscript-note">Ative o JavaScript para buscar no catálogo e conversar com a PirIA. Você também pode <a href="/piria/">conhecer a proposta para empresas</a>.</div></noscript>
</body>
</html>
