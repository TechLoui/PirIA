/* The illustrated conversation plays locally; it never contacts the assistant. */
(() => {
  'use strict';

  function create({ root, steps = [], reducedMotion } = {}) {
    if (!root) return { activate() {}, dispose() {} };
    const motion = reducedMotion || window.matchMedia?.('(prefers-reduced-motion: reduce)') || { matches: false };
    const rows = Array.from(steps).map(step => ({
      step, reply: step.querySelector('.conversation-reply'), bubble: step.querySelector('.piria-bubble'), seen: false,
    }));
    let active = -1, timer = 0, generation = 0, disposed = false;
    const hidden = () => document.visibilityState === 'hidden';
    const visible = row => {
      if (!row?.reply || !row.bubble || hidden()) return false;
      const height = window.innerHeight || 0;
      const rootBox = root.getBoundingClientRect(), box = row.bubble.getBoundingClientRect();
      return height > 0 && rootBox.bottom > 24 && rootBox.top < height - 24 && box.bottom > 24 && box.top < height - 24;
    };
    const clearPop = row => row.step.classList.remove('is-question-pop', 'is-answer-pop');
    function settle(withPop = false) {
      generation++;
      clearTimeout(timer); timer = 0;
      const row = rows[active];
      if (!row) return;
      if (!row.seen && !row.step.classList.contains('is-typing')) return;
      row.seen = true;
      row.step.classList.remove('is-story-pending', 'is-typing', 'is-question-pop');
      row.reply?.setAttribute('aria-busy', 'false');
      if (withPop && !motion.matches && visible(row)) row.step.classList.add('is-answer-pop');
      else row.step.classList.remove('is-answer-pop');
    }
    function revealAll() {
      settle();
      for (const row of rows) {
        row.seen = true;
        row.step.classList.remove('is-story-pending', 'is-typing');
        clearPop(row);
        row.reply?.setAttribute('aria-busy', 'false');
      }
    }
    function stopBackground() {
      if (!hidden()) return;
      settle();
      for (const row of rows) clearPop(row);
    }
    const stopPage = () => { settle(); for (const row of rows) clearPop(row); };
    const changeMotion = () => { if (motion.matches) revealAll(); };

    root.classList.add('is-story-enhanced');
    for (const row of rows) {
      if (!row.reply || !row.bubble) { row.seen = true; continue; }
      row.reply.setAttribute('aria-busy', 'false');
      if (!motion.matches) row.step.classList.add('is-story-pending');
    }
    if (motion.matches) revealAll();
    document.addEventListener('visibilitychange', stopBackground);
    window.addEventListener('pagehide', stopPage);
    motion.addEventListener?.('change', changeMotion);

    return {
      activate(index) {
        if (disposed || !Number.isInteger(index) || index < 0 || index >= rows.length) return;
        if (motion.matches) { if (timer || rows.some(row => !row.seen)) revealAll(); return; }
        const row = rows[index];
        if (index !== active) { settle(); active = index; }
        if (!visible(row)) { if (timer) settle(); return; }
        if (row.seen || timer || !row.reply || !row.bubble) return;
        row.seen = true;
        row.step.classList.add('is-question-pop', 'is-typing');
        row.reply.setAttribute('aria-busy', 'true');
        const version = ++generation;
        timer = setTimeout(() => {
          if (disposed || version !== generation || active !== index) return;
          settle(true);
        }, 800);
      },
      dispose() {
        if (disposed) return;
        revealAll(); disposed = true;
        root.classList.remove('is-story-enhanced');
        document.removeEventListener('visibilitychange', stopBackground);
        window.removeEventListener('pagehide', stopPage);
        motion.removeEventListener?.('change', changeMotion);
      },
    };
  }

  window.PiriaConversationMotion = Object.freeze({ create });
})();
