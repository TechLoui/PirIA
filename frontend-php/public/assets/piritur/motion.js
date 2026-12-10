(() => {
  'use strict';

  const nodes = [...document.querySelectorAll('.journey-hero, .discovery-section, .chapter-ribbon, .story-fold, .pc-section, .companion-stage, .journey-faq, .partner-invite, .travel-footer')];
  if (!nodes.length || !('IntersectionObserver' in window)) return;

  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const clamp = value => Math.max(0, Math.min(1, value));
  const ease = value => 1 - (1 - clamp(value)) ** 3;
  const selectors = [
    '.partner-heading', '.category-loop', '.discover-results-top', '.partner-rail-stage', '.discover-more',
    '.chapter-ribbon-caption a', '.fold-copy > *', '.fold-visual',
    '.pc-heading', '.pc-track', '.pc-footer', '.companion-art', '.companion-copy > *',
    '.faq-intro', '.faq-list > details', '.partner-invite-copy > *', '.footer-main > *', '.footer-bottom',
  ].join(',');
  const scenes = nodes.map(node => ({
    node,
    entries: [...node.querySelectorAll(selectors)].map((element, index) => ({
      node: element,
      lag: (index % 4) * 16,
      visual: element.matches('.fold-visual, .companion-art'),
      y: 0,
    })),
  }));
  const sceneByNode = new Map(scenes.map(scene => [scene.node, scene]));
  const visible = new Set();
  let observer;
  let resizeObserver;
  let frame;
  let running = false;

  function render() {
    frame = undefined;
    if (!running || document.hidden) return;
    const height = window.innerHeight;
    const mobile = window.innerWidth <= 600;
    const strength = mobile ? .55 : 1;

    // Read geometry before writing styles. No perpetual animation frame loop.
    const measurements = [...visible].map(scene => {
      const bounds = scene.node.getBoundingClientRect();
      return {
        scene,
        bounds,
        progress: clamp((height - bounds.top) / (height + bounds.height)),
        arrival: ease((height - bounds.top) / Math.min(height * .72, Math.max(250, bounds.height * .8))),
        entries: scene.entries.map(item => {
          const rect = item.node.getBoundingClientRect();
          const naturalTop = rect.top - item.y;
          const progress = ease((height * .96 - naturalTop - item.lag) / Math.min(320, height * .32));
          return { item, progress };
        }),
      };
    });
    const distance = Math.max(1, document.documentElement.scrollHeight - height);
    document.body.style.setProperty('--journey-progress', clamp(window.scrollY / distance).toFixed(4));

    for (const { scene, bounds, progress, arrival, entries } of measurements) {
      const style = scene.node.style;
      const drift = progress * 2 - 1;
      const direction = scene.node.matches('.nature-fold, .cerrado-ribbon, .companion-stage') ? -1 : 1;
      style.setProperty('--scene-bg-y', (drift * 38 * strength).toFixed(2) + 'px');
      style.setProperty('--scene-ribbon-y', (drift * 55 * strength).toFixed(2) + 'px');
      style.setProperty('--scene-photo-y', (-drift * 30 * strength).toFixed(2) + 'px');
      style.setProperty('--scene-photo-turn', (drift * 1.9 * direction * strength).toFixed(3) + 'deg');
      style.setProperty('--scene-study-y', (drift * 42 * strength).toFixed(2) + 'px');
      style.setProperty('--scene-study-x', (-drift * 18 * strength).toFixed(2) + 'px');
      style.setProperty('--scene-pigment', (12 + arrival * 118).toFixed(2) + '%');
      style.setProperty('--edge-drift', (drift * 30 * direction * strength).toFixed(2) + 'px');
      style.setProperty('--edge-stretch', (1 + Math.sin(progress * Math.PI) * .3).toFixed(4));
      if (scene.node.matches('.journey-hero')) {
        style.setProperty('--hero-drift', (-clamp(-bounds.top / height) * 46 * strength).toFixed(2) + 'px');
      }
      for (const { item, progress: entry } of entries) {
        item.y = (1 - entry) * (item.visual ? 66 : 40) * strength;
        item.node.style.setProperty('--entry-y', item.y.toFixed(2) + 'px');
        item.node.style.setProperty('--entry-x', ((1 - entry) * (item.visual ? 60 : 0) * direction * strength).toFixed(2) + 'px');
        item.node.style.setProperty('--entry-opacity', (.12 + entry * .88).toFixed(4));
        item.node.style.setProperty('--entry-progress', entry.toFixed(4));
      }
    }
  }

  function queue() {
    if (running && !document.hidden && frame === undefined) frame = requestAnimationFrame(render);
  }

  function sync() {
    running = !reduced.matches;
    cancelAnimationFrame(frame);
    frame = undefined;
    observer?.disconnect();
    resizeObserver?.disconnect();
    visible.clear();
    document.body.classList.toggle('journey-motion-ready', running);
    for (const scene of scenes) {
      scene.node.classList.remove('is-scene-visible');
      for (const item of scene.entries) {
        item.node.classList.add('journey-entry');
        item.y = 0;
        item.node.style.removeProperty('--entry-y');
      }
    }
    if (!running) return;

    observer = new IntersectionObserver(entries => {
      for (const entry of entries) {
        const scene = sceneByNode.get(entry.target);
        scene.node.classList.toggle('is-scene-visible', entry.isIntersecting);
        if (entry.isIntersecting) visible.add(scene);
        else visible.delete(scene);
      }
      queue();
    }, { rootMargin: '140px 0px', threshold: 0 });

    for (const scene of scenes) {
      visible.add(scene);
      observer.observe(scene.node);
    }
    if ('ResizeObserver' in window) {
      resizeObserver = new ResizeObserver(queue);
      scenes.forEach(scene => resizeObserver.observe(scene.node));
    }
    queue();
  }

  window.addEventListener('scroll', queue, { passive: true });
  window.addEventListener('resize', queue);
  window.addEventListener('pageshow', queue);
  document.addEventListener('load', queue, true);
  document.addEventListener('visibilitychange', queue);
  reduced.addEventListener('change', sync);
  document.fonts?.ready.then(queue);
  sync();
})();
