<?php
declare(strict_types=1);
header('Content-Type: text/html; charset=UTF-8');
header('Cache-Control: no-cache, must-revalidate');
header('X-Content-Type-Options: nosniff');
header('Referrer-Policy: strict-origin-when-cross-origin');
header("Content-Security-Policy: default-src 'self'; script-src 'self'; style-src 'self'; font-src 'self'; img-src 'self' data: https:; connect-src 'self'; object-src 'none'; base-uri 'self'; frame-ancestors 'none'; form-action 'self'");
function esc(string $value): string { return htmlspecialchars($value, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8'); }
$contactUrl = 'https://wa.me/556282253764?text=' . rawurlencode('Olá! Quero saber como integrar meu negócio à PirIA, no Piritur.');
$desktopCircuit = 'M1510 0v620l-145 145v600l-470 470v650l-720 720v500l210 210v885';
$mobileCircuits = [
    'M388 0v540l-18 18v520l18 18v604l-22 22v560l22 22v650l-16 16v620l16 16v600l-20 20v670l20 20V6000',
    'M12 0v800l18 18v570l-18 18v720l22 22v590l-22 22v810l18 18v650l-18 18v770l20 20v600l-20 20V6000',
];
$benefits = [
    ['descoberta', '01', 'Seu negócio no roteiro.', 'Apresente seu negócio a quem procura experiências em Piri.'],
    ['vitrine', '02', 'Imagens que convidam.', 'Fotos e localização mostram seu espaço e como você recebe.'],
    ['atendimento', '03', 'Informação que orienta.', 'Oriente o visitante sobre seus serviços e como chegar.'],
    ['reservas', '04', 'Da descoberta ao contato.', 'Reservas dependem de conexões futuras e autorizadas.'],
    ['integracoes', '05', 'Seu sistema na jornada.', 'Prepare seu sistema para se conectar à jornada do visitante.'],
    ['oportunidades', '06', 'Descobertas que se somam.', 'Hospedagem, sabores e passeios se completam no roteiro.'],
];
$conversations = [
    ['cidade', 'O PRIMEIRO ENCONTRO', 'Cheguei em Piri. Por onde começo?', 'Comece pelo Centro Histórico e pela Matriz Nossa Senhora do Rosário. Descubra o casario e a história de Piri a pé.', 'Centro Histórico · Matriz do Rosário'],
    ['natureza', 'UM CAMINHO PELO CERRADO', 'Quero conhecer uma cachoeira.', 'A Cachoeira do Abade tem trilhas e mirantes. Consulte os canais oficiais da reserva para planejar a visita.', 'Cachoeira do Abade · Pirenópolis'],
    ['cultura', 'A HISTÓRIA QUE CONTINUA', 'E as tradições de Piri?', 'As Cavalhadas e os mascarados fazem parte da Festa do Divino, uma tradição que atravessa gerações em Pirenópolis.', 'Mascarado das Cavalhadas · Pirenópolis'],
];
$creditsFile = __DIR__ . '/assets/photos/credits.json';
$imageCredits = is_file($creditsFile) ? json_decode((string) file_get_contents($creditsFile), true) : [];
if (!is_array($imageCredits)) $imageCredits = [];
$questions = [
    ['Quem pode participar?', 'Hospedagens, restaurantes, cafés, passeios, lojas, artesãos e serviços locais. O Piritur está sendo preparado para reunir essas experiências.'],
    ['Preciso de um sistema de reservas?', 'Não. Seu espaço pode reunir informações, fotos, localização e canais oficiais. Conexões para reservas serão avaliadas conforme seu segmento e sistema.'],
    ['A PirIA já conversa e faz reservas?', 'A conversa já funciona pelo balão desta página, com base no catálogo público. Ela ainda não confirma reservas. Consulte preços, disponibilidade e condições nos canais oficiais dos locais.'],
    ['Como começo a participar?', 'Fale com a equipe pelo WhatsApp. Vamos conhecer seu negócio e apresentar as condições de participação. O contato não gera contratação nem cobrança automática.'],
    ['Como envio as informações do meu negócio?', 'A proposta é reunir sua apresentação, fotos, localização e canais oficiais no Piritur. A equipe orientará o envio e as conexões possíveis.'],
];
?>
<!doctype html>
<html lang="pt-BR">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
  <meta name="theme-color" content="#063181">
  <meta name="description" content="Seu negócio na próxima descoberta em Pirenópolis. Conheça a PirIA, assistente do PiriTur, e faça parte da conversa de quem visita Piri.">
  <meta property="og:type" content="website">
  <meta property="og:title" content="Seu negócio na próxima descoberta em Piri | PirIA · PiriTur">
  <meta property="og:description" content="Apresente seu negócio, conecte sua operação e faça parte da próxima descoberta de quem visita Piri. Conheça a proposta da PirIA.">
  <meta property="og:url" content="https://piritur.com.br/piria/">
  <meta property="og:image" content="https://piritur.com.br/piria/assets/photos/hero-piri-panorama.webp">
  <meta property="og:image:alt" content="Montagem ilustrativa de Pirenópolis.">
  <meta property="og:locale" content="pt_BR">
  <link rel="canonical" href="https://piritur.com.br/piria/">
  <base href="/piria/">
  <link rel="icon" type="image/png" href="assets/brand/piria-symbol.png">
  <link rel="preload" href="assets/fonts/manrope-latin.woff2" as="font" type="font/woff2" crossorigin>
  <link rel="stylesheet" href="assets/piria.css?v=15">
  <link rel="stylesheet" href="assets/header.css?v=15">
  <link rel="stylesheet" href="assets/integrations.css?v=14">
  <link rel="stylesheet" href="assets/chat.css?v=15">
  <link rel="stylesheet" href="assets/customer-support.css?v=15">
  <link rel="stylesheet" href="assets/assistant.css?v=partner-focus-20261212">
  <link rel="stylesheet" href="assets/flow-frame.css?v=viewport-20261215">
  <link rel="stylesheet" href="assets/mobile.css?v=16">
  <link rel="stylesheet" href="assets/hero.css?v=3">
  <link rel="stylesheet" href="assets/platform.css?v=1">
  <link rel="stylesheet" href="assets/discovery.css?v=1">
  <link rel="stylesheet" href="assets/conversation-motion.css?v=1">
  <link rel="stylesheet" href="assets/participation.css?v=1">
  <link rel="stylesheet" href="assets/circuits.css?v=1">
  <link rel="stylesheet" href="/assets/piritur/place-detail.css?v=reservation-steps-2">
  <link rel="stylesheet" href="/assets/piritur/partner-gallery.css?v=gallery-20261215">
  <script defer src="/assets/piritur/partner-gallery.js?v=gallery-20261215"></script>
  <script defer src="/assets/piritur/metrics.js?v=partners-1"></script>
  <script defer src="assets/flow-frame.js?v=viewport-20261215"></script>
  <script defer src="/assets/piritur/experiences.js?v=viewport-20261215"></script>
  <script src="assets/conversation-motion.js?v=1" defer></script>
  <script src="assets/piria.js?v=gallery-20261215" defer></script>
  <script defer src="assets/inline-booking.js?v=viewport-20261215"></script>
  <script src="assets/assistant.js?v=gallery-20261215" defer></script>
  <title>Seu negócio na próxima descoberta em Piri | PirIA · PiriTur</title>
</head>
<body>
  <div class="ambient-background" aria-hidden="true">
    <div class="ambient-glow glow-one"></div><div class="ambient-glow glow-two"></div>
    <svg class="connected-circuits connected-circuits--desktop" viewBox="0 0 1600 4800" preserveAspectRatio="none" fill="none">
      <g class="circuit-underlay"><path d="<?= esc($desktopCircuit) ?>"/><path d="M1570 0v650l-145 145v600l-470 470v650l-720 720v455l210 210v895"/><path d="M0 900h175l185 185h310l160 160h350l155-155h265M0 2240h250l120 120h390l160 160h680M1600 3700h-160l-100 100H650l-160 160H0"/></g>
      <g class="circuit-flow-halo"><path pathLength="100" d="<?= esc($desktopCircuit) ?>"/></g>
      <g class="circuit-flow"><path pathLength="100" d="<?= esc($desktopCircuit) ?>"/></g>
      <g class="circuit-signal"><path pathLength="100" d="<?= esc($desktopCircuit) ?>"/></g>
      <g class="circuit-nodes"><circle cx="1365" cy="1365" r="6"/><circle cx="895" cy="2485" r="6"/><circle cx="175" cy="900" r="6"/><circle cx="920" cy="2520" r="6"/></g>
    </svg>
    <svg class="connected-circuits connected-circuits--mobile" viewBox="0 0 400 6000" preserveAspectRatio="none" fill="none">
      <g class="circuit-underlay"><?php foreach ($mobileCircuits as $path): ?><path d="<?= esc($path) ?>"/><?php endforeach; ?><path d="M398 0v540l-18 18v520l18 18v604l-22 22v560l22 22v650l-16 16v620l16 16v600l-20 20v670l20 20V6000"/></g>
      <g class="circuit-flow-halo"><?php foreach ($mobileCircuits as $path): ?><path pathLength="100" d="<?= esc($path) ?>"/><?php endforeach; ?></g>
      <g class="circuit-flow"><?php foreach ($mobileCircuits as $path): ?><path pathLength="100" d="<?= esc($path) ?>"/><?php endforeach; ?></g>
      <g class="circuit-signal"><?php foreach ($mobileCircuits as $path): ?><path pathLength="100" d="<?= esc($path) ?>"/><?php endforeach; ?></g>
      <g class="circuit-nodes"><circle cx="370" cy="558" r="3.5"/><circle cx="12" cy="1406" r="3.5"/><circle cx="388" cy="2304" r="3.5"/><circle cx="30" cy="3588" r="3.5"/><circle cx="388" cy="4916" r="3.5"/></g>
    </svg>
  </div>
  <a class="skip-link" href="#conteudo">Pular para o conteúdo</a>
  <header class="site-header"><div class="shell header-inner">
    <div class="header-brands">
      <a class="brand" href="#inicio" aria-label="PirIA, início"><img src="assets/brand/piria-logo.webp" alt="PirIA" width="180" height="62" fetchpriority="high"></a>
      <a class="brand-parent" href="/" aria-label="PiriTur, conheça a plataforma"><span>por</span><img src="assets/brand/piritur-logo.webp" alt="PiriTur" width="960" height="263" decoding="async"></a>
    </div>
    <button class="menu-toggle" type="button" aria-label="Abrir menu" aria-controls="site-nav" aria-expanded="false"><span aria-hidden="true"></span><span aria-hidden="true"></span></button>
    <nav class="site-nav" id="site-nav" aria-label="Navegação principal"><a href="#beneficios">As vantagens</a><a href="#conversa">A experiência</a><a href="#como-funciona">Como participar</a><a href="#integracoes">Conexões</a><a class="button button-blue button-small" href="<?= esc($contactUrl) ?>" target="_blank" rel="noopener noreferrer">Quero participar <span aria-hidden="true">↗</span></a></nav>
  </div></header>
  <main id="conteudo">
    <section class="business-hero" id="inicio" aria-labelledby="hero-title">
      <picture class="hero-picture"><source media="(max-width:600px)" srcset="assets/photos/hero-piri-panorama-mobile.webp" width="960" height="1440"><img class="hero-photo" src="assets/photos/hero-piri-panorama.webp" alt="Montagem ilustrativa de Pirenópolis." width="1774" height="887" fetchpriority="high" decoding="async"></picture>
      <div class="hero-photo-shade" aria-hidden="true"></div>
      <div class="hero-visual" aria-hidden="true"><img class="hero-mascot" src="assets/brand/piria-mascot.webp" alt="" width="1050" height="1260" fetchpriority="high" decoding="async"></div>
      <div class="hero-copy">
        <p class="eyebrow hero-eyebrow">A IA DE PIRENÓPOLIS</p>
        <h1 id="hero-title"><span>Seu negócio.</span><span>Na próxima</span><em>descoberta em Piri.</em></h1>
        <p class="hero-description">Apresente seu negócio a quem está planejando viver Piri.</p>
        <div class="hero-actions">
          <a class="button button-white button-primary" href="<?= esc($contactUrl) ?>" target="_blank" rel="noopener noreferrer">Quero participar</a>
          <a class="hero-secondary" href="#beneficios">Conhecer a proposta</a>
        </div>
      </div>
    </section>
    <div class="positioning-strip shell"><span>Pirenópolis na conversa.</span><p>Negócios locais. <strong>Novas conexões.</strong></p><a href="#a-piria" aria-label="Conhecer a PirIA"><span aria-hidden="true">↓</span></a></div>
    <section class="platform-section shell" id="a-piria" aria-labelledby="platform-title">
      <header class="platform-heading">
        <div><p class="eyebrow">DA CIDADE À CONVERSA</p><h2 id="platform-title">Quem vem a Piri<br><em>pode encontrar você.</em></h2></div>
        <p>O PiriTur apresenta os lugares. A PirIA ajuda cada visitante a descobrir o que combina com a viagem dele.</p>
      </header>
      <div class="platform-overview">
        <div class="platform-visual">
          <figure class="platform-portrait">
            <img src="assets/photos/cidade.webp" alt="Fachada completa da Igreja Matriz Nossa Senhora do Rosário, em Pirenópolis." width="1400" height="935" loading="lazy" decoding="async">
            <figcaption><span>Matriz do Rosário · Pirenópolis</span><a href="assets/credits.txt" target="_blank" rel="noopener noreferrer">Créditos da foto</a></figcaption>
          </figure>
          <div class="platform-signatures">
            <div class="platform-brand-pair" aria-label="PiriTur, a plataforma; PirIA, a assistente">
              <a href="/" aria-label="Conheça o PiriTur"><img class="platform-piritur" src="assets/brand/piritur-logo.webp" alt="PiriTur" width="960" height="263" loading="lazy" decoding="async"></a>
              <span class="platform-brand-join" aria-hidden="true"></span>
              <a href="#inicio" aria-label="Conheça a PirIA"><img class="platform-piria" src="assets/brand/piria-logo.webp" alt="PirIA" width="180" height="62" loading="lazy" decoding="async"></a>
            </div>
            <p>Seu negócio na IA Pirenopolina.</p>
          </div>
        </div>
        <div class="platform-journey" aria-label="Como seu negócio faz parte da descoberta">
          <article class="platform-moment">
            <div class="platform-icon"><img src="assets/brand/platform/apresentacao.webp" alt="" width="400" height="400" loading="lazy" decoding="async"></div>
            <div><h3>Apresente seu negócio.</h3><p>Fotos, localização e informações mostram o que você oferece.</p></div>
          </article>
          <article class="platform-moment">
            <div class="platform-icon"><img src="assets/brand/platform/conversa.webp" alt="" width="400" height="400" loading="lazy" decoding="async"></div>
            <div><h3>Entre na conversa.</h3><p>A PirIA apresenta opções para o que cada visitante quer viver.</p></div>
          </article>
          <article class="platform-moment">
            <div class="platform-icon"><img src="assets/brand/platform/roteiro.webp" alt="" width="400" height="400" loading="lazy" decoding="async"></div>
            <div><h3>Facilite o próximo passo.</h3><p>Seus canais oficiais ajudam quem se interessou a falar com você.</p></div>
          </article>
          <a class="platform-discover-link" href="#beneficios">Conheça as vantagens para o seu negócio</a>
        </div>
      </div>
    </section>
    <section class="benefits-section" id="beneficios" aria-labelledby="benefits-title"><div class="shell"><div class="section-label"><span>02 /</span><p>MAIS CONTEXTO. MAIS POSSIBILIDADES.</p></div><div class="section-heading"><h2 id="benefits-title">Mais motivos <br>para <em>participar.</em></h2><p>Informações que apresentam seu negócio <br>e ajudam o visitante a escolher.</p></div><div class="benefits-grid">
      <?php foreach ($benefits as [$icon, $number, $title, $description]): ?>
      <article class="benefit-card glass-panel benefit-<?= esc($icon) ?>"><span class="benefit-number"><?= esc($number) ?></span><img src="assets/brand/benefits/<?= esc($icon) ?>.webp" alt="" width="160" height="160" loading="lazy" decoding="async"><h3><?= esc($title) ?></h3><p><?= esc($description) ?></p></article>
      <?php endforeach; ?>
    </div><p class="benefits-note">Recursos liberados por etapas, conforme a plataforma e as conexões de cada negócio.</p></div></section>
    <section class="support-section shell" id="atendimento" aria-labelledby="support-title">
      <div class="support-heading">
        <div><p class="eyebrow">CADA VISITANTE, UMA NOVA CONVERSA</p><h2 id="support-title">Receber bem. <br><em>Ajudar a escolher.</em></h2></div>
      </div>
      <div class="support-grid">
        <article class="support-card support-multilingual">
          <div class="support-illustration"><span class="support-halo" aria-hidden="true"></span><img src="assets/brand/benefits/multilingue.webp" alt="" width="400" height="400" loading="lazy" decoding="async"></div>
          <div class="support-card-copy"><p class="support-kicker">ATENDIMENTO MULTILÍNGUE</p><h3>Piri em <br>várias línguas.</h3><p>A proposta é apresentar seu negócio a visitantes de diferentes países, em uma conversa acolhedora.</p></div>
        </article>
        <article class="support-card support-sales">
          <div class="support-illustration"><span class="support-halo" aria-hidden="true"></span><img src="assets/brand/benefits/apoio-vendas.webp" alt="" width="400" height="400" loading="lazy" decoding="async"></div>
          <div class="support-card-copy"><p class="support-kicker">APOIO À VENDA</p><h3>Da dúvida <br>à escolha.</h3><p>Fotos e informações ajudam na escolha. Conexões para contato e reservas dependem de implantação e autorização.</p></div>
        </article>
      </div>
      <div class="support-invitation"><p>Mais informação para escolher. <br><strong>Mais espaço para o seu negócio.</strong></p><a class="button button-blue" href="<?= esc($contactUrl) ?>" target="_blank" rel="noopener noreferrer">Quero participar <span aria-hidden="true">↗</span></a></div>
    </section>
    <section class="conversation-section shell" id="conversa" aria-labelledby="conversation-title">
      <div class="section-label"><span>03 /</span><p>UMA VONTADE VIRA CAMINHO</p></div>
      <div class="section-heading conversation-heading"><h2 id="conversation-title">Uma conversa. <br>Novas <em>descobertas.</em></h2></div>
      <div class="conversation-layout" id="conversation-story">
        <div class="conversation-steps">
          <?php foreach ($conversations as $index => [$photo, $label, $question, $answer, $caption]): ?>
          <article class="conversation-step<?= $index === 0 ? ' is-current' : '' ?>" data-conversation-step="<?= $index ?>" aria-labelledby="conversation-question-<?= $index ?>">
            <span class="conversation-index" aria-hidden="true"><?= str_pad((string) ($index + 1), 2, '0', STR_PAD_LEFT) ?></span><p class="conversation-stage-label"><?= esc($label) ?></p>
            <div class="tourist-bubble"><div class="chat-speaker chat-speaker-visitor"><span>Você</span><img class="chat-avatar" src="assets/brand/chat/visitor.webp" alt="" width="400" height="400" loading="lazy" decoding="async"></div><h3 id="conversation-question-<?= $index ?>"><?= esc($question) ?></h3></div>
            <div class="piria-bubble glass-panel"><div class="piria-bubble-brand chat-speaker"><img class="chat-avatar" src="assets/brand/chat/piria-avatar.webp" alt="" width="400" height="400" loading="lazy" decoding="async"><strong>PirIA</strong></div><div class="conversation-reply"><p><?= esc($answer) ?></p><span class="conversation-typing" aria-hidden="true"><i></i><i></i><i></i></span></div></div>
          </article>
          <?php endforeach; ?>
        </div>
        <div class="conversation-media" aria-label="Pirenópolis em cada descoberta">
          <div class="conversation-photo-frame">
            <?php foreach ($conversations as $index => [$photo, $label, $question, $answer, $caption]): ?>
            <figure class="conversation-image<?= $index === 0 ? ' is-current' : '' ?>" data-conversation-image="<?= $index ?>" aria-hidden="<?= $index === 0 ? 'false' : 'true' ?>"><img src="assets/photos/<?= esc($photo) ?>.webp" alt="<?= esc((string) ($imageCredits[$photo]['alt'] ?? $caption)) ?>" width="1200" height="800" loading="lazy" decoding="async"></figure>
            <?php endforeach; ?>
            <span class="conversation-photo-tag">PIRI DE VERDADE</span><div class="conversation-photo-progress" aria-hidden="true"><span></span></div>
          </div>
          <div class="conversation-photo-meta">
            <?php foreach ($conversations as $index => [$photo, $label, $question, $answer, $caption]): ?>
            <div data-conversation-caption="<?= $index ?>"<?= $index === 0 ? '' : ' hidden' ?>><strong><?= esc($caption) ?></strong><small>Foto: <?= esc((string) ($imageCredits[$photo]['author'] ?? '')) ?> · <a href="assets/credits.txt" target="_blank" rel="noopener noreferrer">Créditos ↗</a></small></div>
            <?php endforeach; ?>
            <span class="conversation-count" aria-hidden="true"><b data-conversation-count>01</b> / 03</span>
          </div>
        </div>
      </div>
      <div class="conversation-invitation"><p>Seu negócio pode fazer parte <br><strong>da próxima descoberta.</strong></p><a class="text-link" href="<?= esc($contactUrl) ?>" target="_blank" rel="noopener noreferrer">Quero participar <i aria-hidden="true">↗</i></a><small>Exemplo ilustrativo. Para conversar de verdade, abra o balão da PirIA.</small></div>
    </section>
    <section class="process-section shell" id="como-funciona" aria-labelledby="process-title">
      <header class="participation-heading">
        <div><p class="eyebrow">COMO PARTICIPAR</p><h2 id="process-title">Faça parte<br><em>do PiriTur.</em></h2></div>
        <p>Da primeira conversa à apresentação do seu negócio. A gente orienta cada etapa.</p>
      </header>
      <ol class="participation-grid" aria-label="Etapas para participar do PiriTur">
        <li class="process-card participation-step">
          <div class="participation-step-heading">
            <img src="assets/brand/platform/conversa.webp" alt="" width="400" height="400" loading="lazy" decoding="async">
            <div><span class="participation-step-number">Passo 1</span><h3>Converse com a equipe.</h3></div>
          </div>
          <p>Conte o que você faz. A equipe apresenta as formas e condições de participação.</p>
        </li>
        <li class="process-card participation-step">
          <div class="participation-step-heading">
            <img src="assets/brand/platform/apresentacao.webp" alt="" width="400" height="400" loading="lazy" decoding="async">
            <div><span class="participation-step-number">Passo 2</span><h3>Prepare sua apresentação.</h3></div>
          </div>
          <p>Reúna fotos, localização e canais oficiais. Conferimos as informações com você.</p>
        </li>
        <li class="process-card participation-step">
          <div class="participation-step-heading">
            <img src="assets/brand/platform/roteiro.webp" alt="" width="400" height="400" loading="lazy" decoding="async">
            <div><span class="participation-step-number">Passo 3</span><h3>Entre no PiriTur.</h3></div>
          </div>
          <p>Com o perfil aprovado e a parceria formalizada, seu negócio entra na plataforma.</p>
        </li>
      </ol>
      <div class="participation-contact">
        <div><h3>Vamos conhecer seu negócio?</h3><p>Comece pelo WhatsApp da equipe.</p></div>
        <a class="button button-white" href="<?= esc($contactUrl) ?>" target="_blank" rel="noopener noreferrer">Quero participar</a>
      </div>
    </section>
    <section class="network-section shell" id="integracoes" aria-labelledby="network-title">
      <div class="network-panel connections-panel">
        <div class="connections-copy">
          <p class="eyebrow">SEU NEGÓCIO NO PRÓXIMO ROTEIRO</p>
          <h2 id="network-title">Seu sistema. <br><em>Novas conexões.</em></h2>
          <p>Estamos preparando conexões com os sistemas que seu negócio já usa, para apoiar o próximo passo da viagem.</p>
          <a class="button button-blue connections-cta" href="<?= esc($contactUrl) ?>" target="_blank" rel="noopener noreferrer">Quero conectar meu negócio <span aria-hidden="true">↗</span></a>
          <small>Ativação sujeita ao fornecedor e à sua autorização.</small>
        </div>
        <div class="connections-visual" role="group" aria-label="Sistemas com conexões em preparação: Artax, Hsystem, Tô de Férias e Paytour">
          <svg class="connections-paths" viewBox="0 0 100 100" preserveAspectRatio="none" fill="none" aria-hidden="true"><g class="connections-traces"><path d="M27 23h10l13 27M76 25H63L50 50M26 76h11l13-26M77 77H64L50 50"/><path d="M27 26h8l15 24M76 28H65L50 50M26 73h9l15-23M77 74H66L50 50"/></g><g class="connections-nodes"><circle cx="37" cy="23" r=".8"/><circle cx="63" cy="25" r=".8"/><circle cx="37" cy="76" r=".8"/><circle cx="64" cy="77" r=".8"/></g></svg>
          <div class="connections-orbit" aria-hidden="true"></div>
          <div class="connections-hub" aria-hidden="true"><img src="assets/brand/piria-symbol.png" alt="" width="256" height="256" loading="lazy" decoding="async"></div>
          <figure class="provider-token provider-artax"><img src="assets/brand/integrations/artax-3d.webp" alt="" width="400" height="400" loading="lazy" decoding="async"><figcaption>Artax</figcaption></figure>
          <figure class="provider-token provider-hsystem"><img src="assets/brand/integrations/hsystem-3d.webp" alt="" width="400" height="400" loading="lazy" decoding="async"><figcaption>Hsystem</figcaption></figure>
          <figure class="provider-token provider-todeferias"><img src="assets/brand/integrations/todeferias-3d.webp" alt="" width="400" height="400" loading="lazy" decoding="async"><figcaption>Tô de Férias</figcaption></figure>
          <figure class="provider-token provider-paytour"><img src="assets/brand/integrations/paytour-3d.webp" alt="" width="400" height="400" loading="lazy" decoding="async"><figcaption>Paytour</figcaption></figure>
        </div>
      </div>
    </section>
    <section class="catalog-demo shell" id="explore-piri" aria-labelledby="catalog-title">
      <div class="catalog-demo-copy">
        <p class="eyebrow">VIVA PIRENÓPOLIS</p>
        <h2 id="catalog-title">Piri tem muito<br><em>para você viver.</em></h2>
        <p>Entre cachoeiras e ruas de pedra, encontre o próximo lugar da sua viagem.</p>
        <div class="discovery-actions">
          <button class="button button-blue" type="button" data-explore>Explorar Pirenópolis</button>
          <button class="discovery-ask" type="button" data-open-piria>Pedir uma sugestão</button>
        </div>
      </div>
      <div class="discovery-visual">
        <div class="discovery-gallery" aria-label="Dois caminhos para descobrir Piri">
          <button class="discovery-place" type="button" data-explore data-category="passeios" data-query="Centro Histórico" aria-label="Explorar história e cultura no Centro Histórico de Pirenópolis">
            <img src="assets/photos/cidade.webp" alt="Fachada completa da Igreja Matriz Nossa Senhora do Rosário, em Pirenópolis." width="1400" height="935" loading="lazy" decoding="async">
            <span class="discovery-place-copy"><strong>História e cultura</strong><span>Matriz do Rosário</span></span>
          </button>
          <button class="discovery-place" type="button" data-explore data-category="passeios" data-query="cachoeira" aria-label="Explorar cachoeiras e passeios em Pirenópolis">
            <img src="assets/photos/natureza.webp" alt="Queda e vegetação da Cachoeira do Abade, em Pirenópolis." width="1280" height="853" loading="lazy" decoding="async">
            <span class="discovery-place-copy"><strong>Natureza e passeios</strong><span>Cachoeira do Abade</span></span>
          </button>
        </div>
        <a class="discovery-credits" href="assets/credits.txt" target="_blank" rel="noopener noreferrer">Créditos das fotos</a>
      </div>
    </section>
    <section class="participate-section shell" id="participar" aria-labelledby="participate-title"><div class="participate-panel"><div><p class="eyebrow">A PRÓXIMA CONVERSA PODE COMEÇAR AQUI</p><h2 id="participate-title">Seu negócio <br>na IA de <em>Piri.</em></h2><p>Vamos conhecer seu negócio <br>e planejar o próximo passo.</p></div><div class="participate-actions"><a class="button button-white" href="<?= esc($contactUrl) ?>" target="_blank" rel="noopener noreferrer">Quero meu negócio na PirIA <span aria-hidden="true">↗</span></a><span>Converse com a equipe. <br><strong>+55 62 8225-3764</strong></span></div><svg class="participate-circuit" viewBox="0 0 500 230" fill="none" aria-hidden="true"><path d="M0 200h120l80-80h140l100-100h60M0 225h140l80-80h140l100-100h40"/><circle cx="340" cy="120" r="6"/><circle cx="440" cy="20" r="6"/></svg></div></section>
    <section class="faq-section shell" aria-labelledby="faq-title"><div class="faq-intro"><p class="eyebrow">PODE PERGUNTAR</p><h2 id="faq-title">Vamos tirar <br>suas <em>dúvidas.</em></h2></div><div class="faq-list"><?php foreach ($questions as [$question, $answer]): ?><details><summary><?= esc($question) ?><span aria-hidden="true"></span></summary><p><?= esc($answer) ?></p></details><?php endforeach; ?></div></section>
  </main>
  <footer class="site-footer"><div class="shell footer-inner"><div class="footer-brand"><img src="assets/brand/piria-logo.webp" alt="PirIA" width="150" height="52" loading="lazy"><a class="footer-parent" href="/" aria-label="PiriTur, conheça a plataforma"><span>Uma assistente do</span><img src="assets/brand/piritur-logo.webp" alt="PiriTur" width="960" height="263" loading="lazy" decoding="async"></a></div><p>Pirenópolis na conversa. <br><span>Negócios locais. Novas conexões.</span></p><a class="footer-business" href="/painel/" target="_blank" rel="noopener noreferrer">Acesso das empresas <span aria-hidden="true">↗</span></a></div><div class="shell footer-bottom"><small>© <?= date('Y') ?> Piritur · PirIA</small><a href="assets/credits.txt" target="_blank" rel="noopener noreferrer">Créditos das imagens ↗</a><span>Pirenópolis, Goiás, Brasil</span></div></footer>
  <dialog id="explore-dialog" class="explore-dialog" aria-labelledby="explore-title"><div class="explore-top"><div><p class="eyebrow">CATÁLOGO DO PIRITUR</p><h2 id="explore-title">O que você quer descobrir?</h2></div><button class="close-dialog" type="button" aria-label="Fechar busca">×</button></div><div class="explore-list-view" id="explore-list-view"><form id="explore-form" class="explore-form" role="search"><label for="explore-query">O que você quer descobrir em Piri?</label><div><input id="explore-query" name="q" type="search" maxlength="160" autocomplete="off" placeholder="Um café, uma cachoeira, um lugar…"><button class="button button-blue" type="submit">Buscar <span aria-hidden="true">↗</span></button></div></form><div class="category-options" role="group" aria-label="Categoria da descoberta"><button type="button" class="selected" data-filter="" aria-pressed="true">Tudo em Piri</button><button type="button" data-filter="passeios" aria-pressed="false">O que fazer</button><button type="button" data-filter="gastronomia" aria-pressed="false">Onde comer</button><button type="button" data-filter="hospedagem" aria-pressed="false">Onde ficar</button><button type="button" data-filter="compras" aria-pressed="false">Arte & compras</button><button type="button" data-filter="servicos" aria-pressed="false">Serviços</button></div><div class="result-bar"><p id="result-status" role="status" aria-live="polite">Escolha uma categoria ou faça uma busca.</p><span id="result-page"></span></div><div class="search-results" id="search-results" aria-busy="false"></div><div class="result-pagination" id="result-pagination" hidden><button id="previous-page" class="button button-outline button-small" type="button">← Anterior</button><span id="pagination-label"></span><button id="next-page" class="button button-outline button-small" type="button">Próxima →</button></div><p class="explore-note">Busca no catálogo público. Para pedir sugestões, abra o balão da PirIA.</p></div><div class="explore-detail-view" id="explore-detail-view" hidden></div></dialog>
  <button class="assistant-launcher" id="assistant-launcher" type="button" aria-label="Conversar com a PirIA" aria-haspopup="dialog" aria-controls="assistant-dialog" aria-expanded="false"><span class="assistant-launcher-label" aria-hidden="true">Fale com a PirIA</span><span class="assistant-launcher-portrait"><img src="assets/brand/chat/piria-avatar.webp" alt="" width="400" height="400" loading="lazy" decoding="async"><span class="assistant-launcher-spark" aria-hidden="true">✦</span></span></button>
  <dialog class="assistant-dialog" id="assistant-dialog" aria-labelledby="assistant-title" aria-describedby="assistant-description">
    <div class="assistant-shell">
      <header class="assistant-header"><img class="assistant-header-avatar" src="assets/brand/chat/piria-avatar.webp" alt="" width="400" height="400" loading="lazy" decoding="async"><div><h2 id="assistant-title">PirIA</h2><p id="assistant-description">Pirenópolis na conversa.</p></div><button class="assistant-close" id="assistant-close" type="button" aria-label="Fechar conversa">×</button></header>
      <div class="assistant-scroll" id="assistant-scroll">
        <div class="assistant-messages" id="assistant-messages" role="log" aria-label="Mensagens da conversa" aria-live="polite" aria-relevant="additions" aria-atomic="false"><article class="assistant-message assistant-message-piria"><img class="assistant-message-avatar" src="assets/brand/chat/piria-avatar.webp" alt="" width="400" height="400" loading="lazy" decoding="async"><div class="assistant-message-content"><strong>PirIA</strong><p>Oi! Eu sou a PirIA. O que você quer descobrir em Pirenópolis?</p></div></article></div>
        <div class="assistant-suggestions" id="assistant-suggestions" aria-label="Sugestões para começar"><button type="button" data-assistant-question="Quero conhecer Piri">Quero conhecer Piri <span aria-hidden="true">↗</span></button><button type="button" data-assistant-question="Onde comer?">Onde comer? <span aria-hidden="true">↗</span></button><button type="button" data-assistant-question="Natureza e passeios">Natureza e passeios <span aria-hidden="true">↗</span></button></div>
        <div class="assistant-typing" id="assistant-typing" hidden aria-hidden="true"><span></span><span></span><span></span></div>
      </div>
      <div class="assistant-notice" id="assistant-notice" hidden><p id="assistant-notice-text"></p><button id="assistant-retry" type="button">Tentar novamente</button></div>
      <form class="assistant-form" id="assistant-form"><label class="assistant-visually-hidden" for="assistant-input">Sua mensagem para a PirIA</label><div class="assistant-composer"><textarea id="assistant-input" name="message" rows="1" maxlength="1000" placeholder="O que você quer descobrir em Piri?" autocomplete="off" enterkeyhint="send" disabled></textarea><button class="assistant-send" id="assistant-send" type="submit" aria-label="Enviar mensagem" disabled><svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="m5 12 7-7 7 7M12 5v14"/></svg></button></div><p class="assistant-status" id="assistant-status" role="status" aria-live="polite">A conversa será preparada quando você abrir.</p><small>Confira horários e condições nos canais dos locais.</small></form>
    </div>
  </dialog>
  <noscript><div class="noscript-note">Você pode conhecer a proposta e falar com a equipe pelos links desta página. Ative o JavaScript para explorar a demonstração do catálogo.</div></noscript>
</body>
</html>
