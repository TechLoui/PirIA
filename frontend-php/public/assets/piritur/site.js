(() => {
  'use strict';
  const header = document.getElementById('travel-header');
  const toggle = document.getElementById('travel-menu-toggle');
  const nav = document.getElementById('travel-nav');
  if (!header || !toggle || !nav) return;
  const closeMenu = (restore = false) => {
    nav.classList.remove('is-open');
    toggle.setAttribute('aria-expanded', 'false');
    toggle.setAttribute('aria-label', 'Abrir menu');
    if (restore) toggle.focus({ preventScroll: true });
  };
  toggle.addEventListener('click', () => {
    const open = nav.classList.toggle('is-open');
    toggle.setAttribute('aria-expanded', String(open));
    toggle.setAttribute('aria-label', open ? 'Fechar menu' : 'Abrir menu');
  });
  nav.querySelectorAll('a').forEach(link => link.addEventListener('click', () => closeMenu()));
  document.addEventListener('keydown', event => { if (event.key === 'Escape' && nav.classList.contains('is-open')) closeMenu(true); });
  document.addEventListener('click', event => { if (!header.contains(event.target)) closeMenu(); });
  const wide = matchMedia('(min-width:851px)');
  wide.addEventListener('change', event => { if (event.matches) closeMenu(); });
  let pending = false;
  const syncHeader = () => { pending = false; header.classList.toggle('is-scrolled', scrollY > 28); };
  window.addEventListener('scroll', () => { if (!pending) { pending = true; requestAnimationFrame(syncHeader); } }, { passive: true });
  syncHeader();
  document.querySelectorAll('[data-open-piria]').forEach(button => button.addEventListener('click', () => {
    closeMenu();
    document.getElementById('assistant-launcher')?.click();
    const prompt = button.dataset.piriaPrompt;
    const composer = document.getElementById('assistant-input');
    if (prompt && composer) {
      composer.value = prompt;
      composer.dispatchEvent(new Event('input', { bubbles: true }));
      if (!composer.disabled) composer.focus({ preventScroll: true });
    }
  }));
  document.getElementById('discover-form')?.addEventListener('submit', () => {
    const reduced = matchMedia('(prefers-reduced-motion:reduce)').matches;
    document.querySelector('.discover-results-top')?.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'nearest' });
  });
})();
