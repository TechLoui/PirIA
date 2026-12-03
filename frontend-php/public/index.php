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
    ['hospedagem', 'Onde ficar', 'Uma pausa com a sua cara.'],
    ['gastronomia', 'Onde comer', 'Sabores para descobrir.'],
    ['passeios', 'O que fazer', 'O Cerrado chama lá fora.'],
    ['compras', 'Arte & compras', 'Um pedacinho de Piri.'],
    ['servicos', 'Serviços locais', 'Para facilitar a viagem.'],
];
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
  <link rel="preload" href="/piria/assets/fonts/manrope-latin.woff2" as="font" type="font/woff2" crossorigin>
  <link rel="stylesheet" href="/piria/assets/assistant.css?v=piritur-1">
  <link rel="stylesheet" href="/assets/piritur/site.css?v=2">
  <script defer src="/piria/assets/assistant.js?v=piritur-1"></script>
  <script defer src="/assets/piritur/site.js?v=1"></script>
  <script defer src="/assets/piritur/explore.js?v=1"></script>
</head>
<body>
  <a class="skip-link" href="#explorar">Pular para a busca</a>
  <header class="travel-header" id="travel-header">
    <div class="header-inner">
      <a class="brand" href="/" aria-label="PiriTur, início"><img src="/assets/piritur/brand/piritur.webp" alt="PiriTur" width="960" height="263"></a>
      <button class="menu-toggle" id="travel-menu-toggle" type="button" aria-label="Abrir menu" aria-controls="travel-nav" aria-expanded="false"><span></span><span></span></button>
      <nav class="travel-nav" id="travel-nav" aria-label="Navegação principal">
        <a href="#explorar">Explorar Piri</a><a href="#inspiracao">Inspire-se</a><a href="#sua-companhia">Conheça a PirIA</a><a class="nav-business" href="/piria/">Seu negócio aqui</a>
      </nav>
    </div>
  </header>
  <main id="conteudo">
    <section class="travel-hero" aria-labelledby="home-title">
      <img class="hero-scene" src="/assets/piritur/photos/casario.webp" alt="Rua de pedra e casario colonial no Centro Histórico de Pirenópolis." width="1920" height="1282" fetchpriority="high" decoding="async">
      <div class="hero-shade" aria-hidden="true"></div>
      <div class="container hero-inner">
        <div class="hero-story"><p class="eyebrow light">PIRENÓPOLIS, DO SEU JEITO</p><h1 id="home-title">Viva Piri.<br><em>De perto.</em></h1><p class="hero-lead">Descubra onde ficar, o que fazer e os sabores de Pirenópolis.</p><div class="hero-actions"><a class="button button-clay" href="#explorar">Encontre sua próxima descoberta</a><button class="hero-ai" type="button" data-open-piria><img src="/piria/assets/brand/chat/piria-avatar.webp" alt="" width="40" height="40">Ou peça uma dica à PirIA</button></div></div>
        <div class="hero-location"><span class="location-dot" aria-hidden="true"></span>Centro Histórico<span>Pirenópolis · Goiás</span></div>
      </div>
      <a class="hero-credit" href="/piria/assets/credits.txt" target="_blank" rel="noopener noreferrer">Foto: Augusto Miranda / MTur</a>
    </section>

    <section class="discovery-section container" id="explorar" aria-labelledby="discover-title">
      <form class="discovery-search" id="discover-form" role="search">
        <label class="category-field" for="discover-category"><span>O QUE COMBINA COM VOCÊ?</span><select id="discover-category" name="category" aria-label="Categoria da busca"><option value="">Tudo em Piri</option><?php foreach ($categories as [$id,$name]): ?><option value="<?= html($id) ?>"><?= html($name) ?></option><?php endforeach; ?></select></label>
        <label class="query-field" for="discover-query"><span>SUA PRÓXIMA DESCOBERTA</span><input id="discover-query" name="q" aria-label="Buscar no catálogo" type="search" maxlength="160" placeholder="Um lugar, um sabor, uma vontade…" autocomplete="off"></label>
        <button class="button button-forest search-button" type="submit"><svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 4 4"/></svg><span>Buscar</span></button>
      </form>
      <div class="section-heading discovery-heading"><div><p class="eyebrow" id="discover-eyebrow">PARCEIROS DO PIRITUR</p><h2 id="discover-title">Encontros com quem faz parte.</h2></div><p>Parceiros para conhecer de perto.<br>Use a busca para explorar toda a cidade.</p></div>
      <div class="discovery-categories" role="group" aria-label="Filtrar por categoria">
        <button type="button" class="category-chip is-active" data-discover-category="" aria-pressed="true"><span>Tudo em Piri</span><small>Deixe a cidade surpreender.</small></button>
        <?php foreach ($categories as [$id,$name,$caption]): ?><button type="button" class="category-chip" data-discover-category="<?= html($id) ?>" aria-pressed="false"><span><?= html($name) ?></span><small><?= html($caption) ?></small></button><?php endforeach; ?>
      </div>
      <div id="partner-banner" hidden></div>
      <div class="discover-results-top"><p id="discover-status" role="status" aria-live="polite">Escolha uma categoria ou faça uma busca.</p><span id="discover-total"></span></div>
      <div class="discover-results" id="discover-results" aria-busy="false"></div>
      <div class="discover-more"><button class="button button-outline" id="discover-load-more" type="button" hidden>Ver mais lugares</button></div>
      <p class="catalogue-note">O catálogo reúne informações públicas. Confira horários, preços e disponibilidade diretamente com cada lugar.</p>
    </section>

    <section class="inspiration-section" id="inspiracao" aria-labelledby="inspiration-title">
      <div class="container">
        <div class="section-heading"><div><p class="eyebrow">TEM UM MUNDO AQUI</p><h2 id="inspiration-title">Dê espaço para a descoberta.</h2></div><p>Um passeio muda o dia.<br>Um encontro muda a viagem.</p></div>
        <div class="inspiration-grid">
          <article class="story-card story-nature"><img src="/assets/piritur/photos/natureza.webp" alt="Queda e paisagem natural da Cachoeira do Abade, em Pirenópolis." width="1280" height="853" loading="lazy" decoding="async"><div class="story-shade" aria-hidden="true"></div><div class="story-content"><span class="story-tag">AO AR LIVRE</span><h3>Um respiro<br>no Cerrado.</h3><p>Água doce, trilhas e novos caminhos.</p><button type="button" class="story-link" data-discover-category="passeios" data-discover-audience="all">Descobrir passeios</button></div><a class="story-credit" href="/piria/assets/credits.txt" target="_blank" rel="noopener noreferrer">Cachoeira do Abade · Tiago Caramuru · CC BY-SA 3.0</a></article>
          <article class="story-card story-city"><img src="/assets/piritur/photos/cidade.webp" alt="Fachada da Igreja Matriz Nossa Senhora do Rosário, em Pirenópolis." width="1400" height="935" loading="lazy" decoding="async"><div class="story-shade" aria-hidden="true"></div><div class="story-content"><span class="story-tag">HISTÓRIA DE PERTO</span><h3>Cada rua,<br>uma história.</h3><p>Encontre Piri nos detalhes.</p><a class="story-link" href="/?category=passeios&amp;q=Centro%20Hist%C3%B3rico#explorar">Explorar o Centro Histórico</a></div><a class="story-credit" href="/piria/assets/credits.txt" target="_blank" rel="noopener noreferrer">Matriz do Rosário · Augusto Miranda / MTur</a></article>
          <article class="story-card story-culture"><img src="/assets/piritur/photos/cultura.webp" alt="Mascarado das Cavalhadas de Pirenópolis, em traje dourado e máscara verde e amarela." width="1280" height="853" loading="lazy" decoding="async"><div class="story-shade" aria-hidden="true"></div><div class="story-content"><span class="story-tag">CULTURA QUE VIVE</span><h3>Piri também<br>é celebração.</h3><p>Tradições que atravessam gerações.</p><button type="button" class="story-link" data-open-piria>Converse sobre Piri</button></div><a class="story-credit" href="/piria/assets/credits.txt" target="_blank" rel="noopener noreferrer">Rossyni Gomes Pompêo de Pina · CC BY-SA 4.0</a></article>
        </div>
      </div>
    </section>

    <section class="companion-section container" id="sua-companhia" aria-labelledby="companion-title">
      <div class="companion-portrait"><span class="companion-orbit" aria-hidden="true"></span><img src="/piria/assets/brand/piria-mascot.webp" alt="A mascote da PirIA, inspirada nos mascarados de Pirenópolis." width="900" height="1080" loading="lazy" decoding="async"><span class="companion-label"><img src="/piria/assets/brand/piria-symbol.png" alt="" width="32" height="32">Pirenópolis na conversa.</span></div>
      <div class="companion-copy">
        <p class="eyebrow">UMA COMPANHIA PARA A VIAGEM</p>
        <h2 id="companion-title">O que você quer<br><em>viver em Piri?</em></h2>
        <p>Cachoeiras, sabores goianos e histórias pelas ruas de pedra. Conte do que você gosta: a PirIA ajuda a descobrir os lugares que combinam com seu ritmo.</p>
        <div class="conversation-preview" aria-label="Exemplo ilustrativo de conversa">
          <p class="preview-user">“Quero uma cachoeira de manhã e um almoço gostoso depois.”</p>
          <p class="preview-piria"><img src="/piria/assets/brand/piria-symbol.png" alt="" width="25" height="25">Você prefere uma trilha ou um acesso mais tranquilo até a cachoeira?</p>
          <span>Conversa ilustrativa · comece a sua</span>
        </div>
        <button class="button button-forest" type="button" data-open-piria>Conversar com a PirIA</button>
        <small>Horários, valores e reservas devem ser confirmados com cada estabelecimento.</small>
      </div>
    </section>

    <section class="business-section container" aria-labelledby="business-title"><div class="business-invite"><div><p class="eyebrow light">PARA QUEM FAZ PIRI ACONTECER</p><h2 id="business-title">Seu negócio faz parte<br>dessa história.</h2><p>Apresente sua empresa e conheça a proposta de participação no PiriTur.</p></div><a class="button button-cream" href="/piria/">Quero meu negócio no PiriTur</a></div></section>
  </main>
  <footer class="travel-footer"><div class="container footer-main"><a class="brand footer-brand" href="/" aria-label="PiriTur, início"><img src="/assets/piritur/brand/piritur.webp" alt="PiriTur" width="960" height="263"></a><p>Encontros, caminhos<br>e um pouco mais de Piri.</p><div><a href="#explorar">Explore a cidade</a><a href="/piria/">Para empresas</a><a href="https://nagabot-production.up.railway.app/" target="_blank" rel="noopener noreferrer">Acesso das empresas</a></div></div><div class="container footer-bottom"><small>© <?= date('Y') ?> PiriTur · Pirenópolis, Goiás.</small><a href="/piria/assets/credits.txt" target="_blank" rel="noopener noreferrer">Créditos das imagens</a><span>Feito para descobrir. Pensado para conectar.</span></div></footer>

  <dialog class="place-dialog" id="place-dialog" aria-label="Detalhes do lugar"><button class="place-close" id="place-close" type="button" aria-label="Fechar detalhes">×</button><div id="place-dialog-content"></div></dialog>
  <button class="assistant-launcher" id="assistant-launcher" data-assistant-base="/piria/" type="button" aria-label="Conversar com a PirIA" aria-haspopup="dialog" aria-controls="assistant-dialog" aria-expanded="false"><span class="assistant-launcher-label" aria-hidden="true">Fale com a PirIA</span><span class="assistant-launcher-portrait"><img src="/piria/assets/brand/chat/piria-avatar.webp" alt="" width="400" height="400" loading="lazy" decoding="async"><span class="assistant-launcher-spark" aria-hidden="true">✦</span></span></button>
  <dialog class="assistant-dialog" id="assistant-dialog" aria-labelledby="assistant-title" aria-describedby="assistant-description"><div class="assistant-shell"><header class="assistant-header"><img class="assistant-header-avatar" src="/piria/assets/brand/chat/piria-avatar.webp" alt="" width="400" height="400" loading="lazy" decoding="async"><div><h2 id="assistant-title">PirIA</h2><p id="assistant-description">Pirenópolis na conversa.</p></div><button class="assistant-close" id="assistant-close" type="button" aria-label="Fechar conversa">×</button></header><div class="assistant-scroll" id="assistant-scroll"><div class="assistant-messages" id="assistant-messages" role="log" aria-label="Mensagens da conversa" aria-live="polite" aria-relevant="additions" aria-atomic="false"><article class="assistant-message assistant-message-piria"><img class="assistant-message-avatar" src="/piria/assets/brand/chat/piria-avatar.webp" alt="" width="400" height="400" loading="lazy" decoding="async"><div class="assistant-message-content"><strong>PirIA</strong><p>Oi! Eu sou a PirIA. O que você quer descobrir em Pirenópolis?</p></div></article></div><div class="assistant-suggestions" id="assistant-suggestions" aria-label="Sugestões para começar"><button type="button" data-assistant-question="Quero conhecer Piri">Quero conhecer Piri</button><button type="button" data-assistant-question="Onde comer?">Onde comer?</button><button type="button" data-assistant-question="Natureza e passeios">Natureza e passeios</button></div><div class="assistant-typing" id="assistant-typing" hidden aria-hidden="true"><span></span><span></span><span></span></div></div><div class="assistant-notice" id="assistant-notice" hidden><p id="assistant-notice-text"></p><button id="assistant-retry" type="button">Tentar novamente</button></div><form class="assistant-form" id="assistant-form"><label class="assistant-visually-hidden" for="assistant-input">Sua mensagem para a PirIA</label><div class="assistant-composer"><textarea id="assistant-input" name="message" rows="1" maxlength="1000" placeholder="O que você quer descobrir em Piri?" autocomplete="off" enterkeyhint="send" disabled></textarea><button class="assistant-send" id="assistant-send" type="submit" aria-label="Enviar mensagem" disabled><svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="m5 12 7-7 7 7M12 5v14"/></svg></button></div><p class="assistant-status" id="assistant-status" role="status" aria-live="polite">A conversa será preparada quando você abrir.</p><small>Confira horários e condições nos canais dos locais.</small></form></div></dialog>
  <noscript><div class="noscript-note">Ative o JavaScript para buscar no catálogo e conversar com a PirIA. Você também pode <a href="/piria/">conhecer a proposta para empresas</a>.</div></noscript>
</body>
</html>
