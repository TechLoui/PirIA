(() => {
  'use strict';

  const rail = document.getElementById('discover-results');
  const meter = document.querySelector('[data-rail-meter]');
  const hint = document.getElementById('partner-rail-hint');
  if (!rail || !meter || !hint) return;

  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  let frame;
  let drag;
  let suppressClick = false;

  const end = () => Math.max(0, rail.scrollWidth - rail.clientWidth);
  const cards = () => [...rail.querySelectorAll('.place-card')];
  function stops() {
    const items = cards();
    const first = items[0]?.offsetLeft ?? 0;
    const limit = end();
    return [0, ...items.map(card => Math.min(limit, card.offsetLeft - first)), limit];
  }

  function renderDepth() {
    frame = undefined;
    const items = cards();
    const windowWidth = rail.clientWidth;
    const scrollEnd = end();
    const overflow = items.length > 0 && scrollEnd > 3;
    rail.classList.toggle('is-pannable', overflow);
    meter.hidden = !overflow;
    hint.hidden = !overflow;
    if (overflow) {
      const size = Math.max(12, (windowWidth / rail.scrollWidth) * 100);
      const offset = Math.max(0, Math.min(1, rail.scrollLeft / scrollEnd)) * (100 - size);
      meter.style.setProperty('--rail-size', size + '%');
      meter.style.setProperty('--rail-offset', offset + '%');
    }
    const center = rail.scrollLeft + windowWidth / 2;
    for (const card of items) {
      const distance = (card.offsetLeft + card.offsetWidth / 2 - center) / (windowWidth / 2);
      const shift = overflow && !reducedMotion.matches ? Math.max(-1, Math.min(1, distance)) : 0;
      const depth = Math.abs(shift);
      card.style.setProperty('--card-tilt', (-9 * shift).toFixed(2) + 'deg');
      card.style.setProperty('--card-depth', (-24 * depth).toFixed(2) + 'px');
      card.style.setProperty('--card-drop', (9 * depth).toFixed(2) + 'px');
    }
  }

  function scheduleRender() {
    if (frame === undefined) frame = requestAnimationFrame(renderDepth);
  }

  function goTo(left) {
    rail.scrollTo({ left, behavior: reducedMotion.matches ? 'auto' : 'smooth' });
  }

  rail.addEventListener('keydown', event => {
    if (event.target !== rail || end() <= 3 || event.altKey || event.ctrlKey || event.metaKey) return;
    const current = rail.scrollLeft;
    const edges = stops();
    const destinations = {
      Home: 0,
      End: end(),
      ArrowLeft: edges.findLast(value => value < current - 3) ?? 0,
      ArrowRight: edges.find(value => value > current + 3) ?? end(),
    };
    if (!Object.hasOwn(destinations, event.key)) return;
    event.preventDefault();
    goTo(destinations[event.key]);
  });

  rail.addEventListener('pointerdown', event => {
    suppressClick = false;
    if (event.pointerType !== 'mouse' || event.button !== 0 || end() <= 3) return;
    drag = { id: event.pointerId, x: event.clientX, left: rail.scrollLeft, moved: false };
  });
  rail.addEventListener('dragstart', event => {
    if (drag) event.preventDefault();
  });
  window.addEventListener('pointermove', event => {
    if (!drag || event.pointerId !== drag.id) return;
    const movement = event.clientX - drag.x;
    if (!drag.moved && Math.abs(movement) < 6) return;
    if (!drag.moved) {
      drag.moved = true;
      rail.classList.add('is-dragging');
      rail.setPointerCapture(event.pointerId);
    }
    event.preventDefault();
    rail.scrollLeft = drag.left - movement;
  });

  function finishDrag(event) {
    if (!drag || event.pointerId !== drag.id) return;
    const moved = drag.moved;
    drag = undefined;
    if (!moved) return;
    const current = rail.scrollLeft;
    const nearby = stops().reduce((best, value) => Math.abs(value - current) < Math.abs(best - current) ? value : best);
    if (rail.hasPointerCapture(event.pointerId)) rail.releasePointerCapture(event.pointerId);
    rail.classList.remove('is-dragging');
    suppressClick = true;
    goTo(nearby);
  }

  window.addEventListener('pointerup', finishDrag);
  window.addEventListener('pointercancel', finishDrag);
  rail.addEventListener('lostpointercapture', finishDrag);
  rail.addEventListener('click', event => {
    if (!suppressClick || !event.detail) return;
    suppressClick = false;
    event.preventDefault();
    event.stopImmediatePropagation();
  }, true);
  rail.addEventListener('scroll', scheduleRender, { passive: true });
  reducedMotion.addEventListener('change', scheduleRender);
  new MutationObserver(scheduleRender).observe(rail, { childList: true });
  if ('ResizeObserver' in window) new ResizeObserver(scheduleRender).observe(rail);
  else window.addEventListener('resize', scheduleRender);
  renderDepth();
})();
