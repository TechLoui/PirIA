<?php
declare(strict_types=1);
header('Content-Type: text/html; charset=UTF-8');
header('X-Content-Type-Options: nosniff');
header('Referrer-Policy: strict-origin-when-cross-origin');
header("Content-Security-Policy: default-src 'self'; script-src 'self'; style-src 'self'; font-src 'self'; img-src 'self' https:; connect-src 'self'; object-src 'none'; base-uri 'self'; frame-ancestors 'none'; form-action 'self'");
function esc(string $value): string { return htmlspecialchars($value, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8'); }
$contactUrl = 'https://wa.me/556282253764?text=' . rawurlencode('Olá! Quero saber como integrar meu negócio à PirIA, no Piritur.');
$benefits = [
    ['descoberta', '01', 'Seu negócio no roteiro de Piri.', 'Para quem procura pousada, gastronomia ou passeio, apresente o que torna sua empresa especial.'],
    ['vitrine', '02', 'A experiência começa nas imagens.', 'Fotos, Instagram e localização para apresentar seu espaço, seus sabores e seu jeito de receber.'],
    ['atendimento', '03', 'Do que fazer ao como chegar.', 'Suas informações como base para orientar o visitante, do Centro Histórico aos caminhos do Cerrado.'],
    ['reservas', '04', 'Da vontade de viajar ao próximo passo.', 'Reservas e agendamentos conforme as conexões disponíveis e autorizadas para hospedagens, passeios e experiências.'],
    ['integracoes', '05', 'Sua operação conectada à viagem.', 'Prepare a conexão entre os sistemas da sua empresa e a jornada de quem visita a cidade.'],
    ['oportunidades', '06', 'Uma descoberta leva a outra.', 'Uma pousada, um restaurante e um passeio podem se complementar no mesmo roteiro.'],
];
$conversations = [
    ['cidade', 'O PRIMEIRO ENCONTRO', 'Cheguei em Piri. Por onde começo?', 'Que tal começar pelo Centro Histórico e pela Matriz Nossa Senhora do Rosário? Um passeio para descobrir o casario e a história da cidade.', 'Centro Histórico · Matriz do Rosário'],
    ['natureza', 'UM CAMINHO PELO CERRADO', 'Quero uma cachoeira no meu roteiro.', 'Conheça a Cachoeira do Abade, com trilhas e mirantes em Pirenópolis. Os canais oficiais da reserva ajudam você a planejar a visita.', 'Cachoeira do Abade · Pirenópolis'],
    ['cultura', 'A HISTÓRIA QUE CONTINUA', 'E as tradições de Piri?', 'As Cavalhadas e os mascarados fazem parte da Festa do Divino de Pirenópolis. Cores e personagens que contam uma história passada entre gerações.', 'Mascarado das Cavalhadas · Pirenópolis'],
];
$creditsFile = __DIR__ . '/assets/photos/credits.json';
$imageCredits = is_file($creditsFile) ? json_decode((string) file_get_contents($creditsFile), true) : [];
if (!is_array($imageCredits)) $imageCredits = [];
$questions = [
    ['Que tipos de negócio podem participar?', 'Hospedagens, restaurantes, cafés, passeios, experiências, lojas, artesãos e serviços locais. O Piritur está sendo preparado para conectar diferentes formas de viver Pirenópolis.'],
    ['O meu negócio precisa ter um sistema de reservas?', 'Não. A apresentação do negócio pode reunir suas informações, fotos, localização e canais oficiais. As conexões de reservas e agendamentos serão avaliadas conforme o segmento e o sistema utilizado.'],
    ['A PirIA já está atendendo e confirmando reservas?', 'Você já pode conversar com a PirIA pelo balão desta página, com respostas baseadas no catálogo público de Pirenópolis. Reservas, preços e disponibilidade dependem dos canais oficiais e das integrações autorizadas; a conversa ainda não confirma reservas.'],
    ['Como eu começo a participar?', 'Fale com a equipe pelo WhatsApp desta página. Queremos conhecer o seu negócio, entender sua operação e apresentar as condições de participação. Esse primeiro contato não gera contratação ou cobrança automática.'],
    ['Como as informações da minha empresa entram na PirIA?', 'A proposta é que cada estabelecimento tenha seu espaço no Piritur para apresentar um briefing, fotos, localização e canais oficiais. A equipe orientará a preparação das informações e das conexões adequadas ao seu negócio.'],
];
?>
<!doctype html>
<html lang="pt-BR">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
  <meta name="theme-color" content="#063181">
  <meta name="description" content="Tenha seu negócio na IA de Pirenópolis. Conheça a PirIA, assistente do Piritur, e participe de uma nova forma de conectar empresas e turistas.">
  <meta property="og:type" content="website">
  <meta property="og:title" content="Seu negócio na IA de Pirenópolis | PirIA · Piritur">
  <meta property="og:description" content="Apresente seu negócio, conecte sua operação e faça parte da próxima descoberta de quem visita Piri. Conheça a proposta da PirIA.">
  <meta property="og:url" content="https://piritur.com.br/piria/">
  <meta property="og:image" content="https://piritur.com.br/piria/assets/photos/hero-piri-panorama.webp">
  <meta property="og:image:alt" content="Montagem ilustrativa de Pirenópolis.">
  <meta property="og:locale" content="pt_BR">
  <link rel="canonical" href="https://piritur.com.br/piria/">
  <base href="/piria/">
  <link rel="icon" type="image/png" href="assets/brand/piria-symbol.png">
  <link rel="preload" href="assets/fonts/manrope-latin.woff2" as="font" type="font/woff2" crossorigin>
  <link rel="stylesheet" href="assets/piria.css?v=14">
  <link rel="stylesheet" href="assets/header.css?v=14">
  <link rel="stylesheet" href="assets/integrations.css?v=14">
  <link rel="stylesheet" href="assets/chat.css?v=14">
  <link rel="stylesheet" href="assets/customer-support.css?v=14">
  <link rel="stylesheet" href="assets/assistant.css?v=14">
  <script src="assets/piria.js?v=14" defer></script>
  <script src="assets/assistant.js?v=14" defer></script>
  <title>Seu negócio na IA de Pirenópolis | PirIA · Piritur</title>
</head>
<body>
  <div class="ambient-background" aria-hidden="true"><div class="ambient-glow glow-one"></div><div class="ambient-glow glow-two"></div><svg class="connected-circuits" viewBox="0 0 1600 4800" preserveAspectRatio="none" fill="none"><g class="circuit-underlay"><path d="M1510 0v620l-145 145v600l-470 470v650l-720 720v500l210 210v885"/><path d="M1570 0v650l-145 145v600l-470 470v650l-720 720v455l210 210v895"/><path d="M0 900h175l185 185h310l160 160h350l155-155h265M0 2240h250l120 120h390l160 160h680M1600 3700h-160l-100 100H650l-160 160H0"/></g><g class="circuit-flow"><path pathLength="100" d="M1510 0v620l-145 145v600l-470 470v650l-720 720v500l210 210v885"/></g><g class="circuit-nodes"><circle cx="1365" cy="1365" r="8"/><circle cx="895" cy="2485" r="8"/><circle cx="175" cy="900" r="8"/><circle cx="920" cy="2520" r="8"/></g></svg></div>
  <a class="skip-link" href="#conteudo">Pular para o conteúdo</a>
  <header class="site-header"><div class="shell header-inner">
    <a class="brand" href="#inicio" aria-label="PirIA, uma assistente do Piritur — início"><img src="assets/brand/piria-logo.webp" alt="PirIA" width="180" height="62" fetchpriority="high"><span class="brand-parent">por <strong>Piritur</strong></span></a>
    <button class="menu-toggle" type="button" aria-label="Abrir menu" aria-controls="site-nav" aria-expanded="false"><span aria-hidden="true"></span><span aria-hidden="true"></span></button>
    <nav class="site-nav" id="site-nav" aria-label="Navegação principal"><a href="#beneficios">As vantagens</a><a href="#conversa">A experiência</a><a href="#como-funciona">Como participar</a><a href="#integracoes">Conexões</a><a class="button button-blue button-small" href="<?= esc($contactUrl) ?>" target="_blank" rel="noopener noreferrer">Quero participar <span aria-hidden="true">↗</span></a></nav>
  </div></header>
  <main id="conteudo">
    <section class="business-hero" id="inicio" aria-labelledby="hero-title">
      <picture class="hero-picture"><source media="(max-width:600px)" srcset="assets/photos/hero-piri-panorama-mobile.webp" width="960" height="1440"><img class="hero-photo" src="assets/photos/hero-piri-panorama.webp" alt="Montagem ilustrativa de Pirenópolis." width="1774" height="887" fetchpriority="high" decoding="async"></picture>
      <div class="hero-photo-shade" aria-hidden="true"></div>
      <div class="hero-visual" aria-hidden="true"><img class="hero-mascot" src="assets/brand/piria-mascot.webp" alt="" width="1050" height="1260" fetchpriority="high" decoding="async"></div>
      <div class="hero-copy"><p class="eyebrow hero-eyebrow"><span></span> PARA QUEM FAZ PIRI ACONTECER</p><h1 id="hero-title" aria-label="Seu negócio na IA de Pirenópolis."><span>Seu negócio</span> <span>na IA de</span> <em>Pirenópolis.</em></h1><p class="hero-description">Aproxime o que você oferece de quem quer viver Piri.</p><div class="hero-actions"><a class="button button-white button-primary" href="<?= esc($contactUrl) ?>" target="_blank" rel="noopener noreferrer">Quero meu negócio na PirIA <span aria-hidden="true">↗</span></a><a class="hero-secondary" href="#beneficios">Conheça as vantagens <span aria-hidden="true">↓</span></a></div></div>
      <a class="hero-photo-credit" href="assets/credits.txt" target="_blank" rel="noopener noreferrer">Montagem ilustrativa de Pirenópolis · Créditos ↗</a>
    </section>
    <div class="positioning-strip shell"><span>Pirenópolis na conversa.</span><p>Negócios locais. <strong>Novas conexões.</strong></p><a href="#a-piria" aria-label="Conhecer a PirIA"><span aria-hidden="true">↓</span></a></div>
    <section class="platform-section shell" id="a-piria" aria-labelledby="platform-title"><div class="section-label"><span>01 /</span><p>UMA IDEIA COM A CARA DE PIRI</p></div><div class="platform-grid"><div class="platform-title"><h2 id="platform-title">A cidade tem<br>muito a oferecer.<br><em>Você faz parte disso.</em></h2></div><div class="platform-copy glass-panel"><p class="lead">Uma assistente que aproxima quem visita de quem faz Pirenópolis acontecer.</p><p>O <strong>Piritur</strong> é a plataforma que estamos construindo para reunir empresas, lugares e experiências da cidade. A <strong>PirIA</strong> é a sua assistente, pensada para transformar essas informações em descobertas que fazem sentido para cada visitante.</p><div class="brand-relationship"><span class="platform-name">Piri<span>tur</span></span><i aria-hidden="true"></i><img src="assets/brand/piria-logo.webp" alt="PirIA" width="130" height="45" loading="lazy"></div><p class="relationship-caption">Sua empresa na plataforma.<br>Sua história no contexto da conversa.</p></div></div></section>
    <section class="benefits-section" id="beneficios" aria-labelledby="benefits-title"><div class="shell"><div class="section-label"><span>02 /</span><p>MAIS CONTEXTO. MAIS POSSIBILIDADES.</p></div><div class="section-heading"><h2 id="benefits-title">O que muda quando<br>seu negócio <em>faz parte.</em></h2><p>Uma presença que vai além de um nome.<br>Informação que ajuda a escolher.</p></div><div class="benefits-grid">
      <?php foreach ($benefits as [$icon, $number, $title, $description]): ?>
      <article class="benefit-card glass-panel benefit-<?= esc($icon) ?>"><span class="benefit-number"><?= esc($number) ?></span><img src="assets/brand/benefits/<?= esc($icon) ?>.webp" alt="" width="160" height="160" loading="lazy" decoding="async"><h3><?= esc($title) ?></h3><p><?= esc($description) ?></p></article>
      <?php endforeach; ?>
    </div><p class="benefits-note">Os recursos serão liberados conforme a implantação da plataforma e as conexões de cada estabelecimento.</p></div></section>
    <section class="support-section shell" id="atendimento" aria-labelledby="support-title">
      <div class="support-heading">
        <div><p class="eyebrow">CADA VISITANTE, UMA NOVA CONVERSA</p><h2 id="support-title">Receber bem.<br><em>Ajudar a escolher.</em></h2></div>
        <div class="support-intro"><span class="support-status"><i aria-hidden="true"></i> Em preparação</span><p>Estamos preparando a PirIA para aproximar quem visita Piri do que seu negócio tem de especial.</p></div>
      </div>
      <div class="support-grid">
        <article class="support-card support-multilingual">
          <div class="support-illustration"><span class="support-halo" aria-hidden="true"></span><img src="assets/brand/benefits/multilingue.webp" alt="" width="400" height="400" loading="lazy" decoding="async"></div>
          <div class="support-card-copy"><p class="support-kicker">ATENDIMENTO MULTILÍNGUE</p><h3>Piri na língua<br>de quem chega.</h3><p>Uma conversa acolhedora para visitantes de diferentes países. A proposta é ajudar a entender o que sua empresa oferece e descobrir como viver essa experiência em Pirenópolis.</p></div>
        </article>
        <article class="support-card support-sales">
          <div class="support-illustration"><span class="support-halo" aria-hidden="true"></span><img src="assets/brand/benefits/apoio-vendas.webp" alt="" width="400" height="400" loading="lazy" decoding="async"></div>
          <div class="support-card-copy"><p class="support-kicker">APOIO À VENDA</p><h3>Da dúvida<br>ao próximo passo.</h3><p>Fotos, opções e informações do seu negócio para ajudar na escolha. Da primeira pergunta ao contato ou à reserva, conforme as conexões disponíveis e autorizadas.</p></div>
        </article>
      </div>
      <div class="support-invitation"><p>Mais contexto para o turista.<br><strong>Mais espaço para a sua história.</strong></p><a class="button button-blue" href="<?= esc($contactUrl) ?>" target="_blank" rel="noopener noreferrer">Quero meu negócio nessa conversa <span aria-hidden="true">↗</span></a></div>
    </section>
    <section class="conversation-section shell" id="conversa" aria-labelledby="conversation-title">
      <div class="section-label"><span>03 /</span><p>UMA VONTADE VIRA CAMINHO</p></div>
      <div class="section-heading conversation-heading"><h2 id="conversation-title">Menos procura.<br>Mais <em>encontros.</em></h2><div><p>Do Centro Histórico ao Cerrado,<br>uma conversa pode conectar a próxima descoberta.</p><span class="illustrative-label"><i aria-hidden="true"></i> Conversa ilustrativa</span></div></div>
      <div class="conversation-layout" id="conversation-story">
        <div class="conversation-steps">
          <?php foreach ($conversations as $index => [$photo, $label, $question, $answer, $caption]): ?>
          <article class="conversation-step<?= $index === 0 ? ' is-current' : '' ?>" data-conversation-step="<?= $index ?>" aria-labelledby="conversation-question-<?= $index ?>">
            <span class="conversation-index" aria-hidden="true"><?= str_pad((string) ($index + 1), 2, '0', STR_PAD_LEFT) ?></span><p class="conversation-stage-label"><?= esc($label) ?></p>
            <div class="tourist-bubble"><div class="chat-speaker chat-speaker-visitor"><span>Você</span><img class="chat-avatar" src="assets/brand/chat/visitor.webp" alt="" width="400" height="400" loading="lazy" decoding="async"></div><h3 id="conversation-question-<?= $index ?>"><?= esc($question) ?></h3></div>
            <div class="piria-bubble glass-panel"><div class="piria-bubble-brand chat-speaker"><img class="chat-avatar" src="assets/brand/chat/piria-avatar.webp" alt="" width="400" height="400" loading="lazy" decoding="async"><strong>PirIA</strong></div><p><?= esc($answer) ?></p></div>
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
      <div class="conversation-invitation"><p>Da primeira pergunta à próxima descoberta,<br><strong>seu negócio pode fazer parte dessa conversa.</strong></p><a class="text-link" href="<?= esc($contactUrl) ?>" target="_blank" rel="noopener noreferrer">Quero meu negócio nessa conversa <i aria-hidden="true">↗</i></a><small>Uma amostra da experiência proposta. Converse com a PirIA pelo balão desta página.</small></div>
    </section>
    <section class="process-section shell" id="como-funciona" aria-labelledby="process-title"><div class="section-label"><span>04 /</span><p>DO SEU NEGÓCIO À PRÓXIMA DESCOBERTA</p></div><div class="section-heading"><h2 id="process-title">Como seu negócio<br>entra nessa <em>conversa.</em></h2><p>Conhecer sua operação é o primeiro passo.<br>O resto, construímos em conjunto.</p></div><div class="process-grid"><article class="process-card"><span>01</span><h3>Apresente<br>seu negócio.</h3><p>Conte sua história. Reúna briefing, fotos, localização, canais oficiais e os detalhes que fazem diferença para quem vai visitar.</p><a class="text-link" href="<?= esc($contactUrl) ?>" target="_blank" rel="noopener noreferrer">Vamos conversar <i aria-hidden="true">↗</i></a></article><article class="process-card"><span>02</span><h3>Prepare<br>as conexões.</h3><p>Entendemos os serviços que você oferece, as informações da operação e os sistemas que poderão ser integrados com sua autorização.</p></article><article class="process-card"><span>03</span><h3>Faça parte<br>do Piritur.</h3><p>Construa com a gente uma presença que conecta o que sua empresa oferece ao que cada turista está procurando em Piri.</p></article></div></section>
    <section class="network-section shell" id="integracoes" aria-labelledby="network-title">
      <div class="network-panel connections-panel">
        <div class="connections-copy">
          <p class="eyebrow">SEU NEGÓCIO NO PRÓXIMO ROTEIRO</p>
          <h2 id="network-title">Seu sistema.<br><em>Novas conexões.</em></h2>
          <p>Da vontade de conhecer Piri ao próximo passo da viagem. Estamos preparando a PirIA para conectar a descoberta aos sistemas que seu negócio já usa.</p>
          <div class="connections-status"><i aria-hidden="true"></i><span>Conexões em preparação</span></div>
          <a class="button button-blue connections-cta" href="<?= esc($contactUrl) ?>" target="_blank" rel="noopener noreferrer">Quero conectar meu negócio <span aria-hidden="true">↗</span></a>
          <small>A ativação depende de cada fornecedor e da autorização do estabelecimento.</small>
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
    <section class="catalog-demo shell" aria-labelledby="catalog-title"><div class="catalog-demo-copy"><p class="eyebrow">A CIDADE É O NOSSO PONTO DE PARTIDA</p><h2 id="catalog-title">Tem um mundo de Piri<br>para <em>conectar.</em></h2><p>O catálogo já reúne opções da cidade. Veja uma amostra do conteúdo que está sendo organizado para aproximar negócios e visitantes.</p><button class="button button-outline" type="button" data-explore>Ver demonstração do catálogo <span aria-hidden="true">↗</span></button><small>Explore o catálogo ou converse com a PirIA pelo balão desta página.</small></div><div class="catalog-photo-composition"><figure class="catalog-city"><img src="assets/photos/cidade.webp" alt="Igreja Matriz Nossa Senhora do Rosário, em Pirenópolis, com a fachada completa." width="1200" height="800" loading="lazy" decoding="async"></figure><figure class="catalog-nature"><img src="assets/photos/natureza.webp" alt="Cachoeira do Abade, em Pirenópolis, com sua queda e vegetação naturais." width="1200" height="800" loading="lazy" decoding="async"></figure><span>Pirenópolis, Goiás.<br><strong>Uma cidade de possibilidades.</strong></span><a href="assets/credits.txt" target="_blank" rel="noopener noreferrer">Créditos das fotos ↗</a></div></section>
    <section class="participate-section shell" id="participar" aria-labelledby="participate-title"><div class="participate-panel"><div><p class="eyebrow">A PRÓXIMA CONVERSA PODE COMEÇAR AQUI</p><h2 id="participate-title">Tenha seu negócio<br>na IA de <em>Pirenópolis.</em></h2><p>Vamos conhecer o que você faz<br>e pensar no próximo passo juntos.</p></div><div class="participate-actions"><a class="button button-white" href="<?= esc($contactUrl) ?>" target="_blank" rel="noopener noreferrer">Quero meu negócio na PirIA <span aria-hidden="true">↗</span></a><span>Converse com a equipe.<br><strong>+55 62 8225-3764</strong></span></div><svg class="participate-circuit" viewBox="0 0 500 230" fill="none" aria-hidden="true"><path d="M0 200h120l80-80h140l100-100h60M0 225h140l80-80h140l100-100h40"/><circle cx="340" cy="120" r="6"/><circle cx="440" cy="20" r="6"/></svg></div></section>
    <section class="faq-section shell" aria-labelledby="faq-title"><div class="faq-intro"><p class="eyebrow">PODE PERGUNTAR</p><h2 id="faq-title">Uma boa parceria<br>começa com <em>clareza.</em></h2></div><div class="faq-list"><?php foreach ($questions as [$question, $answer]): ?><details><summary><?= esc($question) ?><span aria-hidden="true"></span></summary><p><?= esc($answer) ?></p></details><?php endforeach; ?></div></section>
  </main>
  <footer class="site-footer"><div class="shell footer-inner"><div class="footer-brand"><img src="assets/brand/piria-logo.webp" alt="PirIA" width="150" height="52" loading="lazy"><p>Uma assistente do <strong>Piritur</strong>.</p></div><p>Pirenópolis na conversa.<br><span>Negócios locais. Novas conexões.</span></p><a class="footer-business" href="https://nagabot-production.up.railway.app/" target="_blank" rel="noopener noreferrer">Acesso das empresas <span aria-hidden="true">↗</span></a></div><div class="shell footer-bottom"><small>© <?= date('Y') ?> Piritur · PirIA</small><a href="assets/credits.txt" target="_blank" rel="noopener noreferrer">Créditos das imagens ↗</a><span>Pirenópolis, Goiás, Brasil</span></div></footer>
  <dialog id="explore-dialog" class="explore-dialog" aria-labelledby="explore-title"><div class="explore-top"><div><p class="eyebrow">BUSCA NO CATÁLOGO DO PIRITOUR</p><h2 id="explore-title">Encontre sua próxima descoberta.</h2></div><button class="close-dialog" type="button" aria-label="Fechar busca">×</button></div><div class="explore-list-view" id="explore-list-view"><form id="explore-form" class="explore-form" role="search"><label for="explore-query">O que você quer descobrir em Piri?</label><div><input id="explore-query" name="q" type="search" maxlength="160" autocomplete="off" placeholder="Um café, uma cachoeira, um lugar…"><button class="button button-blue" type="submit">Buscar <span aria-hidden="true">↗</span></button></div></form><div class="category-options" role="group" aria-label="Categoria da descoberta"><button type="button" class="selected" data-filter="" aria-pressed="true">Tudo em Piri</button><button type="button" data-filter="passeios" aria-pressed="false">O que fazer</button><button type="button" data-filter="gastronomia" aria-pressed="false">Onde comer</button><button type="button" data-filter="hospedagem" aria-pressed="false">Onde ficar</button><button type="button" data-filter="compras" aria-pressed="false">Arte & compras</button><button type="button" data-filter="servicos" aria-pressed="false">Serviços</button></div><div class="result-bar"><p id="result-status" role="status" aria-live="polite">Escolha uma categoria ou faça uma busca.</p><span id="result-page"></span></div><div class="search-results" id="search-results" aria-busy="false"></div><div class="result-pagination" id="result-pagination" hidden><button id="previous-page" class="button button-outline button-small" type="button">← Anterior</button><span id="pagination-label"></span><button id="next-page" class="button button-outline button-small" type="button">Próxima →</button></div><p class="explore-note">Esta busca consulta o catálogo público. Para pedir sugestões em uma conversa, use o balão da PirIA.</p></div><div class="explore-detail-view" id="explore-detail-view" hidden></div></dialog>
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
