<?php
declare(strict_types=1);
header('Content-Type: text/html; charset=UTF-8');
header('Cache-Control: no-cache, must-revalidate');
header('X-Content-Type-Options: nosniff');
header('Referrer-Policy: strict-origin-when-cross-origin');
header("Content-Security-Policy: default-src 'self'; script-src 'self'; style-src 'self'; font-src 'self'; img-src 'self' data: https:; connect-src 'self'; object-src 'none'; base-uri 'self'; frame-ancestors 'none'; form-action 'self'");
function esc(string $value): string { return htmlspecialchars($value, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8'); }
$chapters = [
  [
    'name' => 'Roteiros', 'lead' => 'Cada viagem tem', 'accent' => 'seu ritmo.',
    'copy' => 'Me conte com quem você vem e quanto tempo tem. Eu junto os lugares que combinam com você e sugiro uma ordem para o passeio.',
    'photo' => 'natureza', 'caption' => 'Cachoeira do Abade', 'credit' => 'Tiago Caramuru · CC BY-SA 3.0',
    'question' => 'Quero uma manhã na natureza. Alguma ideia?',
    'reply' => 'Que tal a Cachoeira do Abade? Dá pra combinar a queda d’água com uma parada nos mirantes.',
    'action' => 'Montar meu roteiro', 'prompt' => 'Pode me ajudar a montar um roteiro em Piri?'
  ],
  [
    'name' => 'Cultura', 'lead' => 'Por trás de', 'accent' => 'cada máscara.',
    'copy' => 'A minha cara vem dos Mascarados de Pirenópolis. Também posso te contar as histórias das festas, das igrejas e das ruas de pedra daqui.',
    'photo' => 'cultura', 'caption' => 'Mascarado das Cavalhadas', 'credit' => 'Rossyni Gomes Pompêo de Pina · CC BY-SA 4.0',
    'question' => 'Por que eles usam máscaras?',
    'reply' => 'Parte da brincadeira é ninguém descobrir quem está ali. Até a voz muda pra despistar os amigos!',
    'action' => 'Conhecer as tradições', 'prompt' => 'Me conta a história dos Mascarados de Pirenópolis.'
  ],
  [
    'name' => 'Hospedagem', 'lead' => 'Um cantinho', 'accent' => 'pra ficar.',
    'copy' => 'Eu mostro fotos e informações das pousadas. Quando o parceiro tem reservas conectadas, a gente consulta as datas e os valores aqui mesmo.',
    'photo' => 'carousel/ponte-carmo', 'caption' => 'Ponte do Carmo', 'credit' => 'Fronteira · CC BY-SA 4.0',
    'question' => 'Quero ficar perto do Centro. Vamos em dois.',
    'reply' => 'Assim vocês podem sair a pé pra jantar. Quais são as datas de entrada e saída?',
    'action' => 'Encontrar uma pousada', 'prompt' => 'Quero encontrar uma pousada em Pirenópolis.'
  ],
];
$questions = [
  ['Como peço uma indicação?', 'Escreva do seu jeito. Vale dizer se está com crianças, se prefere andar a pé ou quanto quer gastar. Você também pode tocar nas sugestões do chat.'],
  ['Posso reservar pela PirIA?', 'Depende do lugar. Quando há integração, você consulta as opções em etapas aqui no chat. Alguns parceiros pedem que você finalize no próprio sistema. Só conte com a reserva depois da confirmação.'],
  ['De onde vêm as informações?', 'Uso o catálogo do PiriTur, as informações que os parceiros compartilham e referências públicas. Se um detalhe ainda precisa de confirmação, eu te aviso.'],
  ['Como cadastro minha empresa?', 'Toque em “Apresentar meu negócio” e me conte o que você oferece. Eu explico a parceria e os próximos passos. A conversa não gera cobrança.'],
];
function glyph(string $name): string {
  $paths = [
    'compass' => '<circle cx="12" cy="12" r="9.5"/><path d="m16.5 7.5-3 6-6 3 3-6z"/>',
    'pin' => '<path d="M20 10c0 5-8 12-8 12S4 15 4 10a8 8 0 1 1 16 0Z"/><circle cx="12" cy="10" r="2.8"/>',
    'arrow' => '<path d="M4 12h16m-6-6 6 6-6 6"/>',
    'down' => '<path d="M12 4v16m-6-6 6 6 6-6"/>',
    'chat' => '<path d="M20.8 11.7c0 5-4 8.7-8.9 8.7-1.4 0-2.7-.2-4-.8L3 21l1.4-4.7A8.7 8.7 0 0 1 3 11.7a8.9 8.9 0 0 1 17.8 0Z"/><path stroke-width="2.6" d="M8 12h.01M12 12h.01M16 12h.01"/>',
    'send' => '<path d="m4 11 16-7-6 17-3-7-7-3ZM11 14l9-10"/>',
    'expand' => '<path d="M14 4h6v6m-6 0 6-6M4 14v6h6m-6 0 6-6"/>',
    'bed' => '<path d="M2 6v14m20 0v-7a3 3 0 0 0-3-3h-7v6m-10 0h20"/><circle cx="7" cy="11" r="2"/>',
    'meal' => '<path d="M3 3v5a4 4 0 0 0 8 0V3M7 3v18M20 3c-3 0-5 4-5 9h5m0-9v18"/>',
    'sun' => '<circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1 1m12 12 1 1m0-14-1 1M6 18l-1 1"/>',
  ];
  return '<svg class="g-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' . $paths[$name] . '</svg>';
}
function mark(): string {
  return '<img class="g-mark" width="64" height="64" alt="" src="assets/brand/chat/piria-mascara.webp">';
}
?>
<!doctype html>
<html lang="pt-BR">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
  <meta name="theme-color" content="#080f83">
  <title>PirIA · Pirenópolis na conversa | PiriTur</title>
  <meta name="description" content="Converse com a PirIA, sua guia de Pirenópolis. Descubra cachoeiras, histórias, pousadas e sabores de Piri.">
  <meta property="og:type" content="website">
  <meta property="og:title" content="PirIA · Pirenópolis na conversa">
  <meta property="og:description" content="Peça indicações, planeje passeios e encontre seu lugar em Piri.">
  <meta property="og:url" content="https://piritur.com.br/piria/">
  <meta property="og:image" content="https://piritur.com.br/assets/piritur/photos/casario.webp">
  <meta property="og:image:alt" content="Centro Histórico de Pirenópolis, por Augusto Miranda / MTur">
  <meta property="og:locale" content="pt_BR">
  <link rel="canonical" href="https://piritur.com.br/piria/">
  <base href="/piria/">
  <link rel="icon" type="image/webp" href="assets/brand/chat/piria-mascara.webp">
  <link rel="preload" href="assets/fonts/manrope-latin.woff2" as="font" type="font/woff2" crossorigin>
  <link rel="preload" href="/assets/piritur/photos/casario.webp" as="image">
  <link rel="stylesheet" href="assets/piria.css?v=15">
  <link rel="stylesheet" href="assets/assistant.css?v=partner-focus-20261212">
  <link rel="stylesheet" href="assets/flow-frame.css?v=viewport-20261215">
  <link rel="stylesheet" href="/assets/piritur/place-detail.css?v=reservation-steps-2">
  <link rel="stylesheet" href="/assets/piritur/partner-gallery.css?v=gallery-20261215">
  <link rel="stylesheet" href="assets/guia.css?v=1">
  <script defer src="/assets/piritur/partner-gallery.js?v=gallery-20261215"></script>
  <script defer src="/assets/piritur/metrics.js?v=partners-1"></script>
  <script defer src="assets/flow-frame.js?v=viewport-20261215"></script>
  <script defer src="/assets/piritur/experiences.js?v=viewport-20261215"></script>
  <script defer src="assets/piria.js?v=guia-1"></script>
  <script defer src="assets/inline-booking.js?v=guia-1"></script>
  <script defer src="assets/chat-motion.js?v=1"></script>
  <script defer src="assets/assistant.js?v=projeto-1"></script>
  <script defer src="assets/guia.js?v=1"></script>
  <link rel="stylesheet" href="assets/dialogue.css?v=1">
</head>
<body class="guide">
  <a class="skip-link" href="#inicio">Ir para o conteúdo</a>
  <header class="guide-header">
    <div class="g-wrap g-nav">
      <a href="#inicio" class="g-brand" aria-label="PirIA · início"><?= mark() ?>PirIA</a>
      <nav id="site-nav" class="g-links" aria-label="Navegação principal">
        <a href="#a-piria">A PirIA</a><a href="#como-funciona">Como funciona</a><a href="#participar">Para empresas</a><a href="#duvidas">Dúvidas</a>
      </nav>
      <button class="g-explore" type="button" data-explore><?= glyph('compass') ?>Explorar Piri</button>
      <button class="menu-toggle" type="button" aria-label="Abrir menu" aria-controls="site-nav" aria-expanded="false"><span></span><span></span></button>
    </div>
  </header>
  <main id="inicio">
    <section class="g-hero" id="a-piria" aria-labelledby="g-title">
      <img class="g-cover" fetchpriority="high" src="/assets/piritur/photos/casario.webp" width="1920" height="1282" alt="">
      <div class="g-wrap g-split">
        <div class="g-welcome">
          <p class="g-kicker"><?= glyph('pin') ?> Pirenópolis, Goiás</p>
          <h1 id="g-title">Pirenópolis<br><em>na conversa.</em></h1>
          <p class="g-intro">Oi, eu sou a PirIA! Te ajudo a escolher onde ficar, o que fazer e onde comer em Piri.</p>
          <button class="g-btn" type="button" data-open-piria><?= glyph('chat') ?>Conversar com a PirIA</button>
        </div>
        <div class="g-preview" id="conversa" role="group" aria-label="Exemplo de conversa com a PirIA">
          <div class="g-preview-head"><?= mark() ?><div><strong>PirIA</strong><small>Guia de Pirenópolis</small></div>
            <button type="button" data-open-piria aria-label="Abrir o chat da PirIA"><?= glyph('expand') ?></button>
          </div>
          <div class="g-scene g-demo">
            <p class="g-ask">Minha primeira vez em Piri. Por onde começo?</p>
            <div class="g-answer">
              <p>Que tal começar pela Matriz? Depois, siga pelas ruas de pedra até a Ponte do Carmo.</p>
              <button type="button" class="g-postcard" data-ask="Quero fazer um passeio a pé pela Matriz e pela Ponte do Carmo. Pode montar o roteiro?">
                <img src="/assets/piritur/photos/cidade.webp" width="1400" height="935" alt="Igreja Matriz do Rosário">
                <span><?= glyph('pin') ?>Centro Histórico <?= glyph('arrow') ?></span>
              </button>
            </div>
          </div>
          <div class="g-start">
            <div class="g-prompts">
              <button type="button" data-ask="Que cachoeiras posso conhecer em Piri?"><?= glyph('sun') ?>Cachoeiras</button>
              <button type="button" data-ask="Onde ficar em Pirenópolis?"><?= glyph('bed') ?>Onde ficar</button>
              <button type="button" data-ask="Onde comer em Piri?"><?= glyph('meal') ?>Onde comer</button>
            </div>
            <form id="g-send"><input aria-label="Sua pergunta para a PirIA" maxlength="1000" placeholder="Pergunte à PirIA…" autocomplete="off"><button type="submit" aria-label="Conversar com a PirIA"><?= glyph('send') ?></button></form>
          </div>
        </div>
      </div>
      <div class="g-wrap g-bottom"><a href="#como-funciona"><?= glyph('down') ?> Conheça a PirIA</a><span><?= glyph('pin') ?> Centro Histórico <span>·</span> Augusto Miranda / MTur</span></div>
    </section>
    <section class="g-story g-wrap" id="como-funciona" aria-label="Como funciona a PirIA">
      <div class="g-line" aria-hidden="true"></div>
      <?php foreach ($chapters as $i => $topic): ?>
        <article class="g-chapter" id="<?= ['beneficios','atendimento','explore-piri'][$i] ?>">
          <div class="g-description">
            <p class="g-kicker"><?= esc($topic['name']) ?></p>
            <h2><?= esc($topic['lead']) ?><br><em><?= esc($topic['accent']) ?></em></h2>
            <p><?= esc($topic['copy']) ?></p>
            <button class="g-text" type="button" data-ask="<?= esc($topic['prompt']) ?>"><?= esc($topic['action']) ?> <?= glyph('arrow') ?></button>
          </div>
          <figure class="g-picture">
            <img src="/assets/piritur/photos/<?= esc($topic['photo']) ?>.webp" alt="<?= esc($topic['caption']) ?>" loading="lazy" decoding="async">
            <div class="g-scene">
              <p class="g-ask"><?= esc($topic['question']) ?></p>
              <div class="g-answer"><?= mark() ?><p><?= esc($topic['reply']) ?></p></div>
            </div>
            <figcaption><?= esc($topic['caption']) ?> · <?= esc($topic['credit']) ?></figcaption>
          </figure>
        </article>
      <?php endforeach; ?>
    </section>
    <section class="g-business" id="participar">
      <img class="g-cover" loading="lazy" src="/assets/piritur/photos/carousel/parque-pireneus.webp" width="1600" height="899" alt="">
      <div class="g-wrap" id="integracoes">
        <p class="g-kicker">Para empresas</p>
        <h2>Seu negócio no<br><em>roteiro de Piri.</em></h2>
        <p class="g-intro">Tem uma pousada, um restaurante ou um passeio? Me conte como você recebe os visitantes. Eu te mostro como entrar no PiriTur e conectar suas reservas.</p>
        <button type="button" class="g-btn" data-ask="Como cadastro minha empresa no PiriTur?">Apresentar meu negócio <?= glyph('arrow') ?></button>
      </div>
    </section>
    <section id="duvidas" class="g-faq g-wrap" aria-labelledby="faq-title">
      <div><p class="g-kicker">Dúvidas</p><h2 id="faq-title">Pode <em>perguntar.</em></h2><button type="button" data-open-piria class="g-text">Falar com a PirIA <?= glyph('chat') ?></button></div>
      <div><?php foreach ($questions as [$question,$answer]): ?>
        <details><summary><?= esc($question) ?></summary><p><?= esc($answer) ?></p></details>
      <?php endforeach; ?></div>
    </section>
  </main>
  <footer class="g-footer"><div class="g-wrap">
    <a href="#inicio" class="g-brand"><?= mark() ?>PirIA</a><a href="/">PiriTur</a>
    <a href="/painel/">Acesso das empresas</a><a href="assets/credits.txt">Créditos das imagens</a>
    <small>© <?= date('Y') ?> PiriTur · Pirenópolis, GO</small>
  </div></footer>
  <dialog id="explore-dialog" class="explore-dialog" aria-labelledby="explore-title"><div class="explore-top"><div><p class="eyebrow">CATÁLOGO DO PIRITUR</p><h2 id="explore-title">O que você quer descobrir?</h2></div><button class="close-dialog" type="button" aria-label="Fechar busca">×</button></div><div class="explore-list-view" id="explore-list-view"><form id="explore-form" class="explore-form" role="search"><label for="explore-query">O que você quer descobrir em Piri?</label><div><input id="explore-query" name="q" type="search" maxlength="160" autocomplete="off" placeholder="Um café, uma cachoeira, um lugar…"><button class="button button-blue" type="submit">Buscar <span aria-hidden="true">↗</span></button></div></form><div class="category-options" role="group" aria-label="Categoria da descoberta"><button type="button" class="selected" data-filter="" aria-pressed="true">Tudo em Piri</button><button type="button" data-filter="passeios" aria-pressed="false">O que fazer</button><button type="button" data-filter="gastronomia" aria-pressed="false">Onde comer</button><button type="button" data-filter="hospedagem" aria-pressed="false">Onde ficar</button><button type="button" data-filter="compras" aria-pressed="false">Arte & compras</button><button type="button" data-filter="servicos" aria-pressed="false">Serviços</button></div><div class="result-bar"><p id="result-status" role="status" aria-live="polite">Escolha uma categoria ou faça uma busca.</p><span id="result-page"></span></div><div class="search-results" id="search-results" aria-busy="false"></div><div class="result-pagination" id="result-pagination" hidden><button id="previous-page" class="button button-outline button-small" type="button">← Anterior</button><span id="pagination-label"></span><button id="next-page" class="button button-outline button-small" type="button">Próxima →</button></div><p class="explore-note">Busca no catálogo público. Para pedir sugestões, abra o balão da PirIA.</p></div><div class="explore-detail-view" id="explore-detail-view" hidden></div></dialog>
  <button class="assistant-launcher" id="assistant-launcher" type="button" aria-label="Conversar com a PirIA" aria-haspopup="dialog" aria-controls="assistant-dialog" aria-expanded="false"><span class="assistant-launcher-label" aria-hidden="true">Fale com a PirIA</span><span class="assistant-launcher-portrait"><img src="assets/brand/chat/piria-mascara.webp" alt="" width="400" height="400" loading="lazy" decoding="async"><span class="assistant-launcher-spark" aria-hidden="true">✦</span></span></button>
  <dialog class="assistant-dialog" id="assistant-dialog" aria-labelledby="assistant-title" aria-describedby="assistant-description">
    <div class="assistant-shell">
      <header class="assistant-header"><img class="assistant-header-avatar" src="assets/brand/chat/piria-mascara.webp" alt="" width="400" height="400" loading="lazy" decoding="async"><div><h2 id="assistant-title">PirIA</h2><p id="assistant-description">Guia de Pirenópolis</p></div><button class="assistant-close" id="assistant-close" type="button" aria-label="Fechar conversa">×</button></header>
      <div class="assistant-scroll" id="assistant-scroll">
        <div class="assistant-messages" id="assistant-messages" role="log" aria-label="Mensagens da conversa" aria-live="polite" aria-relevant="additions" aria-atomic="false"><article class="assistant-message assistant-message-piria"><img class="assistant-message-avatar" src="assets/brand/chat/piria-mascara.webp" alt="" width="400" height="400" loading="lazy" decoding="async"><div class="assistant-message-content"><strong>PirIA</strong><p>Oi, sou a PirIA, do PiriTur! Posso te ajudar a explorar Pirenópolis ou apresentar seu negócio a quem visita a cidade. Por onde começamos?</p></div></article></div>

        <div class="assistant-typing" id="assistant-typing" hidden aria-hidden="true"><span></span><span></span><span></span></div>
      </div>
      <div class="assistant-notice" id="assistant-notice" hidden><p id="assistant-notice-text"></p><button id="assistant-retry" type="button">Tentar novamente</button></div>
      <form class="assistant-form" id="assistant-form">
        <div class="assistant-suggestions" id="assistant-suggestions" role="group" aria-label="Sugestões de mensagem"></div><label class="assistant-visually-hidden" for="assistant-input">Sua mensagem para a PirIA</label><div class="assistant-composer"><textarea id="assistant-input" name="message" rows="1" maxlength="1000" placeholder="Pergunte à PirIA…" autocomplete="off" enterkeyhint="send" disabled></textarea><button class="assistant-send" id="assistant-send" type="submit" aria-label="Enviar mensagem" disabled><svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="m5 12 7-7 7 7M12 5v14"/></svg></button></div><p class="assistant-status" id="assistant-status" role="status" aria-live="polite">A conversa será preparada quando você abrir.</p><small>Horários e valores podem mudar.</small></form>
    </div>
  </dialog>
  <noscript>Ative o JavaScript para conversar com a PirIA e ver o catálogo.</noscript>
</body>
</html>
