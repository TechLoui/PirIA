(() => {
  'use strict';
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');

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
