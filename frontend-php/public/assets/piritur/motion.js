(() => {
  'use strict';

  const nodes = [...document.querySelectorAll('.journey-hero, .discovery-section, .directory-preview, .chapter-ribbon, .story-fold, .pc-section, .companion-stage, .journey-faq, .partner-invite, .travel-footer')];
  if (!nodes.length || !('IntersectionObserver' in window)) return;

  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const clamp = value => Math.max(0, Math.min(1, value));
  const stagger = 180;
  const selectors = [
    '.partner-heading', '.category-loop', '.discover-results-top', '.discover-results > .place-card', '.discover-more',
    '.chapter-ribbon-caption a', '.fold-copy > *', '.fold-visual',
    '.pc-heading', '.pc-track', '.pc-footer', '.companion-art', '.companion-copy > *',
    '.faq-intro', '.faq-list > details', '.partner-invite-copy > *', '.footer-main > *',
    '.directory-preview-heading > *', '.directory-niche', '.directory-preview-links a', '.directory-preview-all',
  ].join(',');
  const scenes = nodes.map(node => ({
    node,
    entries: [...node.querySelectorAll(selectors)].map((element, index) => ({
      node: element,
      order: index,
      visual: element.matches('.fold-visual, .companion-art'),
      entered: false,
    })),
    progress: null,
    target: 0,
    nextStart: 0,
  }));
  const sceneByNode = new Map(scenes.map(scene => [scene.node, scene]));
  const entryByNode = new Map();
  for (const scene of scenes) {
    for (const item of scene.entries) entryByNode.set(item.node, { scene, item });
  }
  const visible = new Set();
  let observer;
  let entryObserver;
  let resizeObserver;
  let frame;
  let running = false;
  let dirty = true;
  let lastFrame;

  function render(timestamp) {
    frame = undefined;
    if (!running || document.hidden) return;
    const height = window.innerHeight;
    const mobile = window.innerWidth <= 600;
    const strength = mobile ? .55 : 1;
    const elapsed = lastFrame === undefined ? 16 : Math.min(64, Math.max(1, timestamp - lastFrame));
    lastFrame = timestamp;
    const smoothing = 1 - Math.exp(-elapsed / 190);
    let moving = false;

    // Only measure on layout or scroll changes; entrances run on their own clock.
    if (dirty) {
      for (const scene of visible) {
        const bounds = scene.node.getBoundingClientRect();
        scene.target = clamp((height - bounds.top) / (height + bounds.height));
        if (scene.progress === null) scene.progress = scene.target;
      }
      const distance = Math.max(1, document.documentElement.scrollHeight - height);
      document.body.style.setProperty('--journey-progress', clamp(window.scrollY / distance).toFixed(4));
      dirty = false;
    }

    for (const scene of visible) {
      const difference = scene.target - scene.progress;
      scene.progress = Math.abs(difference) < .0004 ? scene.target : scene.progress + difference * smoothing;
      if (scene.progress !== scene.target) moving = true;
      const progress = scene.progress;
      const style = scene.node.style;
      const drift = progress * 2 - 1;
      const direction = scene.node.matches('.nature-fold, .cerrado-ribbon, .companion-stage') ? -1 : 1;
      style.setProperty('--scene-bg-y', (drift * 26 * strength).toFixed(2) + 'px');
      style.setProperty('--scene-ribbon-y', (drift * 38 * strength).toFixed(2) + 'px');
      style.setProperty('--scene-photo-y', (-drift * 20 * strength).toFixed(2) + 'px');
      style.setProperty('--scene-photo-turn', (drift * 1.1 * direction * strength).toFixed(3) + 'deg');
      style.setProperty('--scene-study-y', (drift * 28 * strength).toFixed(2) + 'px');
      style.setProperty('--scene-study-x', (-drift * 12 * strength).toFixed(2) + 'px');
      style.setProperty('--edge-drift', (drift * 20 * direction * strength).toFixed(2) + 'px');
      style.setProperty('--edge-stretch', (1 + Math.sin(progress * Math.PI) * .18).toFixed(4));
      if (scene.node.matches('.journey-hero')) {
        style.setProperty('--hero-drift', (-clamp(progress * 2 - 1) * 36 * strength).toFixed(2) + 'px');
      }
    }
    if (moving) schedule();
    else lastFrame = undefined;
  }

  function schedule() {
    if (running && !document.hidden && frame === undefined) frame = requestAnimationFrame(render);
  }

  function queue() { dirty = true; schedule(); }

  function prepareEntry(scene, item) {
    item.node.classList.add('journey-entry');
    const direction = scene.node.matches('.nature-fold, .companion-stage') ? -1 : 1;
    item.node.style.setProperty('--entry-x', item.visual ? (direction * (window.innerWidth <= 600 ? 12 : 24)) + 'px' : '0px');
    item.node.style.setProperty('--entry-y', item.visual ? '34px' : '24px');
    item.node.style.setProperty('--entry-duration', item.visual ? '1650ms' : '1350ms');
  }

  function revealEntries(entries) {
    const batches = new Map();
    const now = performance.now();
    for (const entry of entries) {
      const record = entryByNode.get(entry.target);
      if (!entry.isIntersecting || !record || record.item.entered) continue;
      if (!batches.has(record.scene)) batches.set(record.scene, []);
      batches.get(record.scene).push(record.item);
    }
    for (const [scene, items] of batches) {
      // Keep each visible batch in reading order without accumulating long waits.
      scene.nextStart = Math.max(now, Math.min(scene.nextStart, now + stagger * 5));
      for (const item of items.sort((a, b) => a.order - b.order)) {
        item.entered = true;
        item.node.style.setProperty('--entry-delay', Math.round(scene.nextStart - now) + 'ms');
        item.node.classList.add('has-entered');
        entryObserver.unobserve(item.node);
        scene.nextStart += stagger;
      }
    }
  }

  function sync() {
    running = !reduced.matches;
    cancelAnimationFrame(frame);
    frame = undefined;
    lastFrame = undefined;
    dirty = true;
    observer?.disconnect();
    entryObserver?.disconnect();
    resizeObserver?.disconnect();
    visible.clear();
    document.body.classList.toggle('journey-motion-ready', running);
    for (const scene of scenes) {
      scene.node.classList.remove('is-scene-visible');
      scene.progress = null;
      scene.nextStart = 0;
      for (const item of scene.entries) {
        prepareEntry(scene, item);
      }
    }
    if (!running) return;

    observer = new IntersectionObserver(entries => {
      for (const entry of entries) {
        const scene = sceneByNode.get(entry.target);
        scene.node.classList.toggle('is-scene-visible', entry.isIntersecting);
        if (entry.isIntersecting) {
          visible.add(scene);
          scene.node.classList.add('has-scene-arrived');
        }
        else visible.delete(scene);
      }
      queue();
    }, { rootMargin: '100px 0px', threshold: 0 });
    entryObserver = new IntersectionObserver(revealEntries, { rootMargin: '0px 0px -8% 0px', threshold: .06 });

    for (const scene of scenes) {
      visible.add(scene);
      observer.observe(scene.node);
      scene.entries.filter(item => !item.entered).forEach(item => entryObserver.observe(item.node));
    }
    if ('ResizeObserver' in window) {
      resizeObserver = new ResizeObserver(queue);
      scenes.forEach(scene => resizeObserver.observe(scene.node));
    }
    queue();
  }

  // Partner results arrive asynchronously and use the same entrance sequence.
  const rail = document.getElementById('discover-results');
  const partnerScene = scenes.find(scene => scene.node.matches('.discovery-section'));
  if (rail && partnerScene && 'MutationObserver' in window) {
    new MutationObserver(() => {
      partnerScene.entries = partnerScene.entries.filter(item => {
        if (!item.node.matches('.place-card') || rail.contains(item.node)) return true;
        entryObserver?.unobserve(item.node);
        entryByNode.delete(item.node);
        return false;
      });
      for (const element of rail.querySelectorAll('.place-card')) {
        if (entryByNode.has(element)) continue;
        const item = { node: element, order: partnerScene.entries.length, visual: false, entered: false };
        partnerScene.entries.push(item);
        entryByNode.set(element, { scene: partnerScene, item });
        prepareEntry(partnerScene, item);
        if (running) entryObserver.observe(element);
      }
      queue();
    }).observe(rail, { childList: true });
  }

  document.addEventListener('focusin', event => {
    const element = event.target.closest('.journey-entry');
    const record = entryByNode.get(element);
    if (!record) return;
    record.item.entered = true;
    element.style.setProperty('--entry-delay', '0ms');
    element.classList.add('has-entered');
    entryObserver?.unobserve(element);
  });

  window.addEventListener('scroll', queue, { passive: true });
  window.addEventListener('resize', queue);
  window.addEventListener('pageshow', queue);
  document.addEventListener('load', queue, true);
  document.addEventListener('visibilitychange', queue);
  reduced.addEventListener('change', sync);
  document.fonts?.ready.then(queue);
  sync();
})();
