(() => {
  'use strict';
  const viewport = document.querySelector('[data-category-loop]');
  const track = viewport?.querySelector('.category-loop-track');
  const original = viewport?.querySelector('[data-category-original]');
  if (!viewport || !track || !original) return;

  const buttons = [...original.querySelectorAll('button')];
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const copies = [];
  let cycle = 0;
  let frame;
  let lastTime;
  let visible = true;
  let hovered = false;
  let pointerHeld = false;
  let drag;
  let suppressClick = false;
  let resumeTimer;
  let resting = false;

  function copyGroup() {
    const group = original.cloneNode(true);
    group.removeAttribute('data-category-original');
    group.setAttribute('data-category-copy', '');
    group.setAttribute('aria-hidden', 'true');
    const repeatedButtons = [...group.querySelectorAll('button')];
    repeatedButtons.forEach((button, index) => {
      button.tabIndex = -1;
      button.addEventListener('pointerdown', event => {
        if (event.pointerType === 'mouse') event.preventDefault();
      });
      button.addEventListener('click', () => buttons[index].click());
    });
    copies.push({ group, buttons: repeatedButtons });
    return group;
  }
  track.prepend(copyGroup(), copyGroup());
  track.append(copyGroup(), copyGroup());

  function synchronizeSelection() {
    for (const copy of copies) {
      copy.buttons.forEach((button, index) => {
        const pressed = buttons[index].getAttribute('aria-pressed') === 'true';
        button.setAttribute('aria-pressed', String(pressed));
        button.classList.toggle('is-active', pressed);
      });
    }
  }
  new MutationObserver(synchronizeSelection).observe(original, {
    subtree: true, attributes: true, attributeFilter: ['aria-pressed'],
  });
  synchronizeSelection();

  function focused() { return viewport.contains(document.activeElement); }
  function wrap() {
    const keyboardFocused = focused() && document.activeElement.matches(':focus-visible');
    if (reduced.matches || keyboardFocused && !pointerHeld || cycle <= 0) return;
    const start = original.offsetLeft;
    const position = viewport.scrollLeft;
    if (position < start || position >= start + cycle) {
      viewport.scrollLeft = start + ((position - start) % cycle + cycle) % cycle;
    }
  }
  function shouldRun() {
    return cycle > 0 && visible && !reduced.matches && !document.hidden
      && !hovered && !pointerHeld && !resting && !focused();
  }
  function tick(time) {
    frame = undefined;
    if (!shouldRun()) { lastTime = undefined; return; }
    if (lastTime !== undefined) {
      viewport.scrollLeft += Math.min(time - lastTime, 50) * .024;
      wrap();
    }
    lastTime = time;
    frame = requestAnimationFrame(tick);
  }
  function schedule() {
    if (!shouldRun()) {
      if (frame !== undefined) cancelAnimationFrame(frame);
      frame = undefined;
      lastTime = undefined;
    } else if (frame === undefined) frame = requestAnimationFrame(tick);
  }
  function rest() {
    resting = true;
    clearTimeout(resumeTimer);
    resumeTimer = setTimeout(() => { resting = false; schedule(); }, 1600);
    schedule();
  }
  function measure() {
    for (const copy of copies) copy.group.hidden = reduced.matches;
    const neighbor = original.nextElementSibling;
    cycle = reduced.matches ? 0 : neighbor.offsetLeft - original.offsetLeft;
    viewport.classList.toggle('is-running', !reduced.matches);
    if (!focused()) viewport.scrollLeft = original.offsetLeft;
    schedule();
  }
  viewport.addEventListener('scroll', wrap, { passive: true });
  viewport.addEventListener('mouseenter', () => {
    hovered = matchMedia('(hover: hover)').matches;
    schedule();
  });
  viewport.addEventListener('mouseleave', () => { hovered = false; schedule(); });
  viewport.addEventListener('focusin', schedule);
  viewport.addEventListener('focusout', () => requestAnimationFrame(() => { wrap(); schedule(); }));
  viewport.addEventListener('wheel', rest, { passive: true });
  viewport.addEventListener('pointerdown', event => {
    suppressClick = false;
    pointerHeld = true;
    schedule();
    if (event.pointerType === 'mouse' && event.button === 0) {
      drag = { id: event.pointerId, lastX: event.clientX, moved: false };
    }
  });
  viewport.addEventListener('dragstart', event => { if (drag) event.preventDefault(); });
  window.addEventListener('pointermove', event => {
    if (!drag || event.pointerId !== drag.id) return;
    const distance = event.clientX - drag.lastX;
    if (!drag.moved && Math.abs(distance) < 5) return;
    if (!drag.moved) {
      drag.moved = true;
      viewport.classList.add('is-dragging');
      viewport.setPointerCapture(event.pointerId);
    }
    viewport.scrollLeft -= distance;
    drag.lastX = event.clientX;
    wrap();
    event.preventDefault();
  });
  function release(event) {
    if (!pointerHeld || drag && event.pointerId !== drag.id) return;
    pointerHeld = false;
    const moved = drag?.moved;
    drag = undefined;
    if (viewport.hasPointerCapture(event.pointerId)) viewport.releasePointerCapture(event.pointerId);
    viewport.classList.remove('is-dragging');
    if (moved) suppressClick = true;
    rest();
  }
  window.addEventListener('pointerup', release);
  window.addEventListener('pointercancel', release);
  viewport.addEventListener('lostpointercapture', release);
  viewport.addEventListener('click', event => {
    if (!suppressClick || event.detail === 0) return;
    suppressClick = false;
    event.preventDefault();
    event.stopImmediatePropagation();
  }, true);
  document.addEventListener('visibilitychange', schedule);
  reduced.addEventListener('change', measure);
  if ('IntersectionObserver' in window) {
    new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; schedule(); }).observe(viewport);
  }
  if ('ResizeObserver' in window) new ResizeObserver(measure).observe(viewport);
  else window.addEventListener('resize', measure);
  document.fonts?.ready.then(measure);
  measure();
})();
