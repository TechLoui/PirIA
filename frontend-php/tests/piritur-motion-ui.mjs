import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const source = readFileSync(new URL('../public/assets/piritur/motion.js', import.meta.url), 'utf8');

function page({ reducedMotion = false } = {}) {
  const frames = new Map(), events = new Map(), observers = [];
  let nextFrame = 0, geometryReads = 0;
  const style = () => {
    const values = new Map();
    return { values, setProperty: (name, value) => values.set(name, value), removeProperty: name => values.delete(name) };
  };
  const classes = () => {
    const values = new Set();
    return { add: name => values.add(name), remove: name => values.delete(name), contains: name => values.has(name), toggle(name, on) { if (on) values.add(name); else values.delete(name); } };
  };
  const win = { innerHeight: 800, innerWidth: 1200, scrollY: 0, addEventListener: (name, fn) => events.set(name, fn) };
  const body = { classList: classes(), style: style() };
  const element = (top, height) => ({
    style: style(), classList: classes(), matches: () => false,
    getBoundingClientRect() {
      geometryReads++;
      const displacement = body.classList.contains('journey-motion-ready') ? parseFloat(this.style.values.get('--entry-y') || '0') : 0;
      return { top: top - win.scrollY + displacement, height };
    },
  });
  const entry = element(680, 80), scene = element(550, 600);
  scene.querySelectorAll = () => [entry];
  const media = { matches: reducedMotion, addEventListener: (_name, fn) => { media.change = fn; } };
  const document = { body, hidden: false, documentElement: { scrollHeight: 3000 }, querySelectorAll: () => [scene], addEventListener: (name, fn) => events.set(name, fn) };
  class Observer {
    constructor(callback) { this.callback = callback; observers.push(this); }
    observe() {}
    disconnect() {}
    visibility(isIntersecting) { this.callback([{ target: scene, isIntersecting }]); }
  }
  win.IntersectionObserver = Observer;
  vm.runInNewContext(source, {
    window: win, document, matchMedia: () => media,
    IntersectionObserver: Observer, requestAnimationFrame: fn => { frames.set(++nextFrame, fn); return nextFrame; },
    cancelAnimationFrame: id => frames.delete(id),
  });
  return {
    body, scene, entry, frames, media, observers,
    flush() { const callbacks = [...frames.values()]; frames.clear(); callbacks.forEach(fn => fn()); },
    scroll(y) { win.scrollY = y; events.get('scroll')(); },
    resize() { events.get('resize')(); },
    geometryReads: () => geometryReads,
    state: () => Object.fromEntries(entry.style.values),
  };
}

test('scroll reveals content and repeated stationary updates do not make it drift', () => {
  const ui = page();
  ui.flush();
  const first = Number(ui.state()['--entry-opacity']);
  ui.scroll(400); ui.scroll(400); ui.scroll(400);
  assert.equal(ui.frames.size, 1, 'scroll events share one rendering frame');
  ui.flush();
  assert.ok(Number(ui.state()['--entry-opacity']) > first);
  const position = ui.state();
  for (let index = 0; index < 10; index++) { ui.resize(); ui.flush(); }
  assert.deepEqual(ui.state(), position, 'transforms must not feed back into layout measurements');
  assert.equal(ui.frames.size, 0, 'the controller stays idle after rendering');
});

test('offscreen chapters stop measuring until they enter the viewport again', () => {
  const ui = page(); ui.flush();
  ui.observers.at(-1).visibility(false); ui.flush();
  const reads = ui.geometryReads();
  ui.scroll(1000); ui.flush();
  assert.equal(ui.geometryReads(), reads);
  ui.observers.at(-1).visibility(true); ui.flush();
  assert.ok(ui.geometryReads() > reads);
});

test('reduced motion starts static and cancels pending motion when changed', () => {
  const ui = page({ reducedMotion: true });
  assert.equal(ui.body.classList.contains('journey-motion-ready'), false);
  assert.equal(ui.frames.size, 0);
  ui.media.matches = false; ui.media.change(); ui.flush();
  assert.equal(ui.body.classList.contains('journey-motion-ready'), true);
  ui.scroll(400);
  assert.equal(ui.frames.size, 1);
  ui.media.matches = true; ui.media.change();
  assert.equal(ui.body.classList.contains('journey-motion-ready'), false);
  assert.equal(ui.frames.size, 0);
});
