<?php
declare(strict_types=1);
header('Cache-Control: private, no-store');
header('X-Robots-Tag: noindex, nofollow');
header('Referrer-Policy: no-referrer');
header("Content-Security-Policy: default-src 'self'; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'");
?>
<!doctype html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Avalie sua experiência · PirIA</title>
<link rel="icon" href="/piria/assets/brand/chat/piria-mascara.webp">
<link rel="stylesheet" href="/piria/assets/avaliar.css?v=1">
<script defer src="/piria/assets/avaliar.js?v=1"></script>
</head>
<body>
<main>
  <header><img src="/piria/assets/brand/chat/piria-mascara.webp" width="50" height="50" alt="">PirIA</header>
  <h1 tabindex="-1">Abrindo seu convite…</h1>
  <p id="company" hidden></p>
  <form hidden>
    <fieldset>
      <legend class="sr">Escolha sua nota de 1 a 5 estrelas</legend>
      <div id="stars">
        <?php for ($i=1; $i<=5; $i++): ?>
          <label><input type="radio" name="rating" value="<?= $i ?>" aria-label="<?= $i === 1 ? '1 estrela' : $i . ' estrelas' ?>" required><span aria-hidden="true">★</span></label>
        <?php endfor; ?>
      </div>
      <output id="score" aria-live="polite">Toque nas estrelas para avaliar</output>
    </fieldset>
    <label for="comment">Quer contar como foi? <small>Opcional</small></label>
    <textarea id="comment" rows="3" maxlength="600" placeholder="O que você mais gostou ou mudaria?"></textarea>
    <p class="private">A equipe recebe sua avaliação junto à reserva. Ela não será publicada.</p>
    <button type="submit" disabled>Enviar avaliação</button>
    <button type="button" id="decline">Prefiro não avaliar</button>
  </form>
  <p id="error" role="alert" hidden></p>
  <button type="button" id="retry" hidden>Tentar de novo</button>
  <noscript>Ative o JavaScript para abrir sua avaliação.</noscript>
</main>
</body>
</html>
