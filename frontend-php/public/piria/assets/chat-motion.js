(() => {
  'use strict';
  const preference = window.matchMedia('(prefers-reduced-motion: reduce)');
  // Work on text nodes, preserving bold segments, accents, emoji and the final DOM.
  const segmenter = typeof Intl.Segmenter === 'function' ? new Intl.Segmenter('pt', {granularity:'grapheme'}) : null;
  window.PiriaText = function reveal(element, {step, signal, speed = 18, limit = 3200} = {}) {
    if (!element || signal?.aborted || preference.matches || document.hidden) return Promise.resolve();
    const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
    const runs = [];
    let length = 0;
    for (let child; (child = walker.nextNode());) {
      const chars = segmenter ? Array.from(segmenter.segment(child.data), part => part.segment) : Array.from(child.data);
      if (chars.length) runs.push({child, chars, start:length});
      length += chars.length;
    }
    if (!length) return Promise.resolve();
    const duration = Math.min(limit, speed * length);
    const start = performance.now();
    let frame, count = -1, index = 0;
    for (const {child} of runs) child.data = '';
    return new Promise(resolve => {
      const paint = until => {
        if (until === count) return;
        count = until;
        while (index < runs.length) {
          const run = runs[index], visible = until - run.start;
          if (visible <= 0) break;
          run.child.data = run.chars.slice(0,visible).join('');
          if (visible < run.chars.length) break;
          index++;
        }
        step?.();
      };
      const finish = () => {
        cancelAnimationFrame(frame);
        signal?.removeEventListener('abort',finish);
        document.removeEventListener('visibilitychange',finish);
        preference.removeEventListener('change',finish);
        paint(length);
        resolve();
      };
      const draw = now => {
        const progress = (now - start) / duration;
        if (progress >= 1) return finish();
        paint(Math.max(1,Math.ceil(progress * length)));
        frame = requestAnimationFrame(draw);
      };
      signal?.addEventListener('abort',finish,{once:true});
      preference.addEventListener('change',finish);
      document.addEventListener('visibilitychange',finish);
      draw(start);
    });
  };
})();
