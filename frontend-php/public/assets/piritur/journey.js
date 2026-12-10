(() => {
  'use strict';
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');

  function initializeHero() {
    const hero = document.querySelector('[data-hero]');
    if (!hero) return;
    const paintings = [...hero.querySelectorAll('[data-hero-painting]')];
    if (paintings.length < 2) return;

    const pause = hero.querySelector('[data-hero-pause]');
    const pauseIcon = pause.querySelector('[data-hero-pause-icon]');
    const playIcon = pause.querySelector('[data-hero-play-icon]');
    let current = 0;
    let paused = false;
    let advancing = false;
    let outsideViewport = false;

    function prepare(image) {
      if (!image.hasAttribute('src')) image.src = image.dataset.src;
      return image.decode().then(() => true, () => false);
    }

    function sync() {
      const rotating = !paused && !reducedMotion.matches;
      hero.classList.toggle('hero-rotating', rotating);
      hero.classList.toggle('hero-offscreen', outsideViewport || document.hidden);
      pause.hidden = reducedMotion.matches;
      pauseIcon.hidden = paused;
      playIcon.hidden = !paused;
      pause.setAttribute('aria-label', paused ? 'Reproduzir animação das aquarelas' : 'Pausar animação das aquarelas');
      if (rotating && !outsideViewport && !document.hidden) prepare(paintings[(current + 1) % paintings.length]);
    }

    async function advance() {
      if (advancing) return;
      advancing = true;
      try {
        for (let offset = 1; offset < paintings.length; offset++) {
          const index = (current + offset) % paintings.length;
          if (!await prepare(paintings[index])) continue;
          if (paused || reducedMotion.matches) return;
          paintings[current].hidden = true;
          paintings[index].hidden = false;
          current = index;
          sync();
          return;
        }
        // Keep the current painting visible if every alternate image is unavailable.
        paused = true;
        sync();
      } finally {
        advancing = false;
      }
    }

    hero.addEventListener('animationend', event => {
      if (event.target === paintings[current] && event.animationName === 'hero-watercolor') advance();
    });
    pause.addEventListener('click', () => { paused = !paused; sync(); });
    reducedMotion.addEventListener('change', sync);
    document.addEventListener('visibilitychange', sync);
    if ('IntersectionObserver' in window) {
      new IntersectionObserver(([entry]) => {
        outsideViewport = !entry.isIntersecting;
        sync();
      }).observe(hero);
    }
    sync();
  }

  function initializeHeroSearch() {
    const form = document.querySelector('[data-hero-query]');
    const field = document.getElementById('hero-question');
    const dialog = document.getElementById('assistant-dialog');
    if (!form || !field || !dialog) return;
    const suggestions = [...document.querySelectorAll('[data-hero-question]')];

    function ask(message, opener) {
      dialog.dispatchEvent(new CustomEvent('piria:ask', { detail: { message, opener } }));
    }

    form.addEventListener('submit', event => {
      event.preventDefault();
      const message = field.value.trim();
      if (message) ask(message, field);
      else field.focus();
    });
    for (const suggestion of suggestions) {
      suggestion.addEventListener('click', () => ask(suggestion.dataset.heroQuestion, suggestion));
    }
    let sample = 0;
    let hintTimer;
    function updateHints() {
      clearInterval(hintTimer);
      if (reducedMotion.matches || document.hidden || suggestions.length < 2) return;
      hintTimer = setInterval(() => {
        if (document.activeElement === field || field.value || field.getBoundingClientRect().bottom < 0) return;
        sample = (sample + 1) % suggestions.length;
        field.placeholder = 'Ex.: ' + suggestions[sample].dataset.heroQuestion;
      }, 5500);
    }
    reducedMotion.addEventListener('change', updateHints);
    document.addEventListener('visibilitychange', updateHints);
    updateHints();
  }

  function initializeBrandHandoff() {
    const heroBrand = document.querySelector('[data-hero-brand]');
    const headerBrand = document.querySelector('[data-header-brand]');
    if (!heroBrand || !headerBrand) return;
    document.body.classList.add('hero-handoff');
    let docked;
    let frame;
    let flight;

    function update() {
      frame = undefined;
      const origin = heroBrand.getBoundingClientRect();
      const show = origin.top <= 46 && window.scrollY > 0;
      if (show === docked) return;
      flight?.cancel();
      document.body.classList.toggle('hero-scrolled', show);
      if (show && docked === false && origin.bottom > 0 && !reducedMotion.matches && headerBrand.animate) {
        const target = headerBrand.getBoundingClientRect();
        const scale = origin.width / target.width;
        flight = headerBrand.animate([
          { transformOrigin: '0 0', transform: `translate(${origin.left - target.left}px, ${origin.top - target.top}px) scale(${scale})` },
          { transformOrigin: '0 0', transform: 'none' },
        ], { duration: 540, easing: 'cubic-bezier(.22,.7,.25,1)' });
      }
      docked = show;
    }
    function queueUpdate() { if (frame === undefined) frame = requestAnimationFrame(update); }
    window.addEventListener('scroll', queueUpdate, { passive: true });
    window.addEventListener('resize', queueUpdate);
    window.addEventListener('pageshow', queueUpdate);
    update();
  }

  initializeHero();
  initializeHeroSearch();
  initializeBrandHandoff();

  if ('IntersectionObserver' in window && !reducedMotion.matches) {
    const reveal = new IntersectionObserver(entries => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        entry.target.classList.add('has-arrived', 'has-painted');
        reveal.unobserve(entry.target);
      }
    }, { threshold: .16 });
    document.querySelectorAll('[data-reveal], [data-paint]').forEach(element => reveal.observe(element));
    document.body.classList.add('motion-ready');
  }

  if ('IntersectionObserver' in window) {
    const links = [...document.querySelectorAll('.travel-nav a[href^="#"]')];
    const visible = new Set();
    const navigation = new IntersectionObserver(entries => {
      for (const entry of entries) {
        const id = '#' + entry.target.id;
        if (entry.isIntersecting) visible.add(id);
        else visible.delete(id);
      }
      const active = links.findLast(link => visible.has(link.hash));
      for (const link of links) {
        if (link === active) link.setAttribute('aria-current', 'location');
        else link.removeAttribute('aria-current');
      }
    }, { rootMargin: '-84px 0px -25% 0px' });
    for (const link of links) {
      const section = document.getElementById(link.hash.slice(1));
      if (section) navigation.observe(section);
    }
  }

  const rail = document.getElementById('discover-results');
  const controls = document.querySelector('[data-rail-controls]');
  if (!rail || !controls) return;

  const previous = controls.querySelector('[data-rail-prev]');
  const next = controls.querySelector('[data-rail-next]');
  const motion = controls.querySelector('[data-rail-motion]');
  const pauseIcon = motion.querySelector('[data-pause-icon]');
  const playIcon = motion.querySelector('[data-play-icon]');
  let isVisible = false;
  let userPaused = false;
  let timer;

  const end = () => Math.max(0, rail.scrollWidth - rail.clientWidth);
  const canMove = () => end() > 3 && !!rail.querySelector('.place-card');

  function step(direction, wrap = false) {
    const cards = [...rail.querySelectorAll('.place-card')];
    if (!cards.length || !canMove()) return;
    const start = cards[0].offsetLeft;
    const stops = [...new Set(cards.map(card => Math.min(end(), card.offsetLeft - start)))];
    const current = rail.scrollLeft;
    let destination;
    if (direction > 0) destination = stops.find(stop => stop > current + 3) ?? (wrap ? 0 : end());
    else destination = stops.findLast(stop => stop < current - 3) ?? 0;
    rail.scrollTo({ left: destination, behavior: reducedMotion.matches ? 'auto' : 'smooth' });
  }

  function schedule() {
    clearTimeout(timer);
    if (!canMove() || !isVisible || userPaused || reducedMotion.matches || document.hidden || rail.matches(':hover, :focus-within, [aria-busy="true"]')) return;
    timer = setTimeout(() => {
      step(1, true);
      schedule();
    }, 4800);
  }

  function syncControls() {
    const overflow = canMove();
    controls.hidden = !overflow;
    previous.disabled = rail.scrollLeft <= 3;
    next.disabled = rail.scrollLeft >= end() - 3;
    motion.hidden = reducedMotion.matches;
    motion.setAttribute('aria-label', userPaused ? 'Reproduzir carrossel' : 'Pausar carrossel');
    pauseIcon.hidden = userPaused;
    playIcon.hidden = !userPaused;
  }

  function update() { syncControls(); schedule(); }

  previous.addEventListener('click', () => { userPaused = true; step(-1); update(); });
  next.addEventListener('click', () => { userPaused = true; step(1); update(); });
  motion.addEventListener('click', () => { userPaused = !userPaused; update(); });
  rail.addEventListener('keydown', event => {
    if (event.target !== rail || !['ArrowLeft', 'ArrowRight'].includes(event.key) || !canMove()) return;
    event.preventDefault();
    userPaused = true;
    step(event.key === 'ArrowRight' ? 1 : -1);
    update();
  });
  rail.addEventListener('mouseenter', schedule);
  rail.addEventListener('mouseleave', schedule);
  rail.addEventListener('focusin', schedule);
  rail.addEventListener('focusout', () => requestAnimationFrame(schedule));
  rail.addEventListener('pointerdown', event => {
    if (event.pointerType !== 'mouse') { userPaused = true; update(); }
  });
  rail.addEventListener('scroll', syncControls, { passive: true });
  document.addEventListener('visibilitychange', schedule);
  reducedMotion.addEventListener('change', update);
  new MutationObserver(update).observe(rail, { childList: true, attributes: true, attributeFilter: ['aria-busy'] });
  if ('ResizeObserver' in window) new ResizeObserver(update).observe(rail);
  else window.addEventListener('resize', update);
  if ('IntersectionObserver' in window) {
    new IntersectionObserver(([entry]) => { isVisible = entry.intersectionRatio >= .65; schedule(); }, { threshold: .65 }).observe(rail);
  }
  update();
})();
