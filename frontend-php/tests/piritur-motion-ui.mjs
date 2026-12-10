import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const source = readFileSync(new URL('../public/assets/piritur/motion.js', import.meta.url), 'utf8');

function page({ reducedMotion = false, partners = false } = {}) {
  const frames = new Map(), events = new Map(), observers = [];
  let nextFrame = 0, geometryReads = 0, now = 0;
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
      return { top: top - win.scrollY, height };
    },
  });
  const entries = [element(680, 80), element(760, 80), element(840, 80)], scene = element(550, 600);
  scene.querySelectorAll = () => entries;
  scene.matches = selector => partners && selector === '.discovery-section';
  let railCards = [], mutate;
  const rail = { contains: node => railCards.includes(node), querySelectorAll: () => railCards };
  const media = { matches: reducedMotion, addEventListener: (_name, fn) => { media.change = fn; } };
  const document = { body, hidden: false, documentElement: { scrollHeight: 3000 }, getElementById: id => partners && id === 'discover-results' ? rail : null, querySelectorAll: () => [scene], addEventListener: (name, fn) => events.set(name, fn) };
  class Observer {
    constructor(callback, options) { this.callback = callback; this.options = options; this.targets = new Set(); observers.push(this); }
    observe(node) { this.targets.add(node); }
    unobserve(node) { this.targets.delete(node); }
    disconnect() { this.targets.clear(); }
    visibility(isIntersecting) { this.callback([{ target: scene, isIntersecting }]); }
  }
  class MutationObserver { constructor(callback) { mutate = callback; } observe() {} }
  win.IntersectionObserver = Observer;
  win.MutationObserver = MutationObserver;
  vm.runInNewContext(source, {
    window: win, document, matchMedia: () => media,
    performance: { now: () => now },
    IntersectionObserver: Observer, MutationObserver, requestAnimationFrame: fn => { frames.set(++nextFrame, fn); return nextFrame; },
    cancelAnimationFrame: id => frames.delete(id),
  });
  return {
    body, scene, entries, frames, media, observers,
    flush() { now += 16; const callbacks = [...frames.values()]; frames.clear(); callbacks.forEach(fn => fn(now)); },
    settle() { for (let count = 0; frames.size && count < 200; count++) this.flush(); assert.equal(frames.size, 0); },
    enter(indices) { observers.findLast(observer => observer.options.rootMargin.includes('-8%')).callback(indices.map(index => ({ target: entries[index], isIntersecting: true }))); },
    focus(index) { events.get('focusin')({ target: { closest: () => entries[index] } }); },
    replaceCards(count) {
      railCards = Array.from({ length: count }, () => {
        const card = element(900, 250);
        card.matches = selector => selector === '.place-card';
        return card;
      });
      mutate();
      return railCards;
    },
    scroll(y) { win.scrollY = y; events.get('scroll')(); },
    resize() { events.get('resize')(); },
    geometryReads: () => geometryReads,
    state: () => Object.fromEntries(scene.style.values),
  };
}

test('entrances wait for visibility and stagger in reading order even when callbacks arrive out of order', () => {
  const ui = page();
  ui.flush();
  assert.ok(ui.entries.every(entry => !entry.classList.contains('has-entered')));
  ui.enter([2, 0, 1]);
  assert.deepEqual(ui.entries.map(entry => entry.style.values.get('--entry-delay')), ['0ms', '180ms', '360ms']);
  assert.ok(ui.entries.every(entry => entry.classList.contains('has-entered')));
  const delays = ui.entries.map(entry => entry.style.values.get('--entry-delay'));
  ui.scroll(400); ui.settle(); ui.scroll(0); ui.settle(); ui.enter([0, 1, 2]);
  assert.deepEqual(ui.entries.map(entry => entry.style.values.get('--entry-delay')), delays, 'scrolling must not restart or rewind entrances');
});

test('camera motion eases after scrolling, measures once, and stops scheduling when settled', () => {
  const ui = page(); ui.flush();
  const first = parseFloat(ui.state()['--scene-bg-y']);
  ui.scroll(600); ui.scroll(600); ui.scroll(600);
  assert.equal(ui.frames.size, 1, 'scroll events share one rendering frame');
  ui.flush();
  const afterOneFrame = parseFloat(ui.state()['--scene-bg-y']);
  const reads = ui.geometryReads();
  ui.settle();
  assert.ok(afterOneFrame > first);
  assert.ok(parseFloat(ui.state()['--scene-bg-y']) > afterOneFrame, 'movement continues gently after the scroll event ends');
  assert.equal(ui.geometryReads(), reads, 'settling must not keep reading layout');
  const settled = ui.state();
  ui.resize(); ui.settle();
  assert.deepEqual(ui.state(), settled, 'stationary updates must not introduce drift');
});

test('offscreen chapters stop measuring until they enter the viewport again', () => {
  const ui = page(); ui.flush();
  const camera = ui.observers.find(observer => observer.options.rootMargin === '100px 0px');
  camera.visibility(false); ui.flush();
  const reads = ui.geometryReads();
  ui.scroll(1000); ui.flush();
  assert.equal(ui.geometryReads(), reads);
  camera.visibility(true); ui.flush();
  assert.ok(ui.geometryReads() > reads);
});

test('keyboard focus makes its element visible immediately instead of waiting in the sequence', () => {
  const ui = page(); ui.flush();
  ui.focus(1);
  assert.equal(ui.entries[1].classList.contains('has-entered'), true);
  assert.equal(ui.entries[1].style.values.get('--entry-delay'), '0ms');
  ui.enter([1]);
  assert.equal(ui.entries[1].style.values.get('--entry-delay'), '0ms');
});

test('new partner cards join the sequence and filtered-out cards stop being observed', () => {
  const ui = page({ partners: true }); ui.flush();
  const oldCards = ui.replaceCards(3);
  const observer = ui.observers.findLast(item => item.options.rootMargin.includes('-8%'));
  assert.ok(oldCards.every(card => observer.targets.has(card) && card.classList.contains('journey-entry')));
  const newCards = ui.replaceCards(2);
  assert.ok(oldCards.every(card => !observer.targets.has(card)));
  observer.callback(newCards.map(card => ({ target: card, isIntersecting: true })));
  assert.deepEqual(newCards.map(card => card.style.values.get('--entry-delay')), ['0ms', '180ms']);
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
