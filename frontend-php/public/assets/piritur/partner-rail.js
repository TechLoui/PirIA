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
  let autoFrame;
  let lastTick;
  let visible = false;
  let hovered = false;
  let pointerHeld = false;
  let restUntil = 0;
  let looping = false;
  let knownCards = new Set();
  let sourceOrder = [];

  const end = () => Math.max(0, rail.scrollWidth - rail.clientWidth);
  const cards = () => [...rail.querySelectorAll('.place-card')];
  function stride() {
    const items = cards();
    return items.length > 1 ? items[1].offsetLeft - items[0].offsetLeft : 0;
  }
  function arrangeAround(anchor, position = 0) {
    const items = cards(), index = items.indexOf(anchor);
    if (index < 0) return;
    const start = (index - 2 + items.length) % items.length;
    const ordered = [...items.slice(start), ...items.slice(0, start)];
    rail.replaceChildren(...ordered);
    rail.scrollLeft = ordered[2].offsetLeft - ordered[0].offsetLeft - position;
  }
  function normalize() {
    if (!looping) return;
    const width = stride();
    if (width <= 0) return;
    for (let guard = 0; guard < knownCards.size && rail.scrollLeft > width * 3; guard++) {
      rail.append(rail.firstElementChild);
      rail.scrollLeft -= width;
    }
    for (let guard = 0; guard < knownCards.size && rail.scrollLeft < width; guard++) {
      rail.insertBefore(rail.lastElementChild, rail.firstElementChild);
      rail.scrollLeft += width;
    }
  }
  function scheduleAuto() {
    if (autoFrame === undefined && looping && visible && !reducedMotion.matches && !document.hidden) autoFrame = requestAnimationFrame(tick);
  }
  function tick(timestamp) {
    autoFrame = undefined;
    if (!looping || !visible || reducedMotion.matches || document.hidden || hovered || pointerHeld || rail.contains(document.activeElement) || document.querySelector('dialog[open]')) {
      lastTick = undefined;
      return;
    }
    if (timestamp >= restUntil) {
      const elapsed = lastTick === undefined ? 0 : Math.min(40, timestamp - lastTick);
      rail.scrollLeft += elapsed * .022;
      normalize();
      scheduleRender();
      lastTick = timestamp;
    } else lastTick = undefined;
    scheduleAuto();
  }
  function refresh() {
    const items = cards();
    const changed = items.length !== knownCards.size || items.some(item => !knownCards.has(item));
    const first = items[0];
    const anchor = items.find(item => item.offsetLeft + item.offsetWidth > rail.scrollLeft + (first?.offsetLeft || 0)) || first;
    const position = anchor ? anchor.offsetLeft - rail.scrollLeft - first.offsetLeft : 0;
    const wasLooping = looping;
    sourceOrder = sourceOrder.filter(item => items.includes(item));
    sourceOrder.push(...items.filter(item => !sourceOrder.includes(item)));
    knownCards = new Set(items);
    looping = !reducedMotion.matches && items.length >= 5 && end() > stride() * 2;
    rail.classList.toggle('is-looping', looping);
    if (looping && (changed || !wasLooping)) {
      arrangeAround(anchor, position);
      restUntil = performance.now() + 1800;
    } else if (!looping && wasLooping && items.length) {
      rail.replaceChildren(...sourceOrder);
      rail.scrollLeft = 0;
    }
    renderDepth();
    scheduleAuto();
  }
  function stops() {
    const items = cards();
    const first = items[0]?.offsetLeft ?? 0;
    const limit = end();
    return [0, ...items.map(card => Math.min(limit, card.offsetLeft - first)), limit];
  }

  function renderDepth() {
    frame = undefined;
    normalize();
    const items = cards();
    const windowWidth = rail.clientWidth;
    const scrollEnd = end();
    const overflow = items.length > 0 && scrollEnd > 3;
    rail.classList.toggle('is-pannable', overflow);
    meter.hidden = !overflow || looping;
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
    rail.scrollTo({ left, behavior: reducedMotion.matches || looping ? 'auto' : 'smooth' });
    restUntil = performance.now() + 2200;
    scheduleRender();
  }

  rail.addEventListener('keydown', event => {
    if (event.target !== rail || end() <= 3 || event.altKey || event.ctrlKey || event.metaKey) return;
    if (looping && ['Home', 'End', 'ArrowLeft', 'ArrowRight'].includes(event.key)) {
      event.preventDefault();
      if (event.key === 'Home' || event.key === 'End') arrangeAround(sourceOrder[event.key === 'Home' ? 0 : sourceOrder.length - 1]);
      else goTo(rail.scrollLeft + (event.key === 'ArrowRight' ? 1 : -1) * stride());
      scheduleRender();
      return;
    }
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
    pointerHeld = true;
    restUntil = performance.now() + 2200;
    if(event.target.closest('.pg-gallery'))return;
    if (event.pointerType !== 'mouse' || event.button !== 0 || end() <= 3) return;
    drag = { id: event.pointerId, x: event.clientX, moved: false };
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
    rail.scrollLeft -= movement;
    drag.x = event.clientX;
    normalize();
    scheduleRender();
  });

  function finishDrag(event) {
    pointerHeld = false;
    restUntil = performance.now() + 1800;
    scheduleAuto();
    if (!drag || event.pointerId !== drag.id) return;
    const moved = drag.moved;
    drag = undefined;
    if (!moved) return;
    const current = rail.scrollLeft;
    const nearby = stops().reduce((best, value) => Math.abs(value - current) < Math.abs(best - current) ? value : best);
    if (rail.hasPointerCapture(event.pointerId)) rail.releasePointerCapture(event.pointerId);
    rail.classList.remove('is-dragging');
    suppressClick = true;
    if (!looping) goTo(nearby);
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
  rail.addEventListener('pointerenter', event => { if (event.pointerType === 'mouse') hovered = true; });
  rail.addEventListener('pointerleave', () => { hovered = false; scheduleAuto(); });
  rail.addEventListener('wheel', () => { restUntil = performance.now() + 2200; }, { passive: true });
  document.addEventListener('focusin', scheduleAuto);
  document.addEventListener('focusout', scheduleAuto);
  document.addEventListener('close', scheduleAuto, true);
  document.addEventListener('visibilitychange', scheduleAuto);
  reducedMotion.addEventListener('change', refresh);
  new MutationObserver(refresh).observe(rail, { childList: true });
  if ('IntersectionObserver' in window) new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; scheduleAuto(); }).observe(rail);
  if ('ResizeObserver' in window) new ResizeObserver(refresh).observe(rail);
  else window.addEventListener('resize', refresh);
  refresh();
})();
