import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const source = readFileSync(new URL('../public/piria/assets/piria.js', import.meta.url), 'utf8');
function harness({ reduced = false, height = 800, pageHeight = 4000 } = {}) {
  const frames = [], windowEvents = new Map(), writes = [], activations = [];
  let requests = 0;
  class Target {
    constructor() {
      this.events = new Map(); this.attributes = new Map(); this.values = new Map(); this.classes = new Set();
      this.classList = { add: name => this.classes.add(name), remove: name => this.classes.delete(name), toggle: (name, enabled) => { enabled ??= !this.classes.has(name); enabled ? this.classes.add(name) : this.classes.delete(name); return enabled; } };
      this.style = { setProperty: (name, value) => { this.values.set(name, value); writes.push(name); }, removeProperty: name => this.values.delete(name) };
    }
    addEventListener(type, callback, options) { if (!this.events.has(type)) this.events.set(type, []); this.events.get(type).push({ callback, options }); }
    dispatch(type) { for (const { callback } of this.events.get(type) || []) callback({ type }); }
    setAttribute(name, value) { this.attributes.set(name, value); }
    getAttribute(name) { return this.attributes.get(name); }
    querySelectorAll() { return []; }
  }
  const root = new Target(), header = new Target(), menu = new Target(), menuButton = new Target(), dialog = new Target(), close = new Target(), reveal = new Target(), count = new Target();
  root.scrollHeight = pageHeight; dialog.querySelector = () => close;
  const motion = new Target(); motion.matches = reduced;
  const wide = new Target(); wide.matches = false;
  const window = { scrollY: 0, innerHeight: height, innerWidth: 390, PiriaConversationMotion: { create: () => ({ activate: index => activations.push(index) }) } };
  const box = (top, size) => { const node = new Target(); node.getBoundingClientRect = () => ({ top: top - window.scrollY, height: size, bottom: top + size - window.scrollY }); return node; };
  const catalogue = box(1100, 500), conversation = box(1000, 2400), steps = [box(1100, 400), box(2200, 400)], photos = [new Target(), new Target()], captions = [new Target(), new Target()];
  const ids = new Map([['explore-dialog', dialog], ['site-nav', menu], ['conversation-story', conversation]]);
  const document = {
    documentElement: root,
    getElementById(id) { if (!ids.has(id)) ids.set(id, new Target()); return ids.get(id); },
    querySelector(selector) { return ({ '.menu-toggle': menuButton, '.site-header': header, '.catalog-photo-composition': catalogue, '[data-conversation-count]': count })[selector] || null; },
    querySelectorAll(selector) { return ({ '[data-conversation-step]': steps, '[data-conversation-image]': photos, '[data-conversation-caption]': captions, '.reveal': [reveal] })[selector] || []; },
    addEventListener() {},
  };
  vm.runInNewContext(source, {
    window, document, URL, Map,
    matchMedia: query => query.includes('prefers-reduced-motion') ? motion : wide,
    addEventListener: (type, callback, options) => { if (!windowEvents.has(type)) windowEvents.set(type, []); windowEvents.get(type).push({ callback, options }); },
    requestAnimationFrame: callback => { frames.push(callback); return frames.length; },
    fetch() { requests++; throw Error('Scrolling must not load catalogue or AI data.'); },
  });
  return {
    root, header, window, motion, reveal, catalogue, count, activations, windowEvents,
    value: name => root.values.get(name), progress: () => Number(root.values.get('--circuit-progress')),
    scroll(value) { window.scrollY = value; for (const { callback } of windowEvents.get('scroll') || []) callback(); },
    resize(viewportHeight, contentHeight = root.scrollHeight) { window.innerHeight = viewportHeight; root.scrollHeight = contentHeight; for (const { callback } of windowEvents.get('resize') || []) callback(); },
    flush() { assert.equal(frames.length, 1, 'Only one frame should be pending.'); frames.shift()(); },
    pending: () => frames.length, requests: () => requests, circuitWrites: () => writes.filter(name => name === '--circuit-progress').length,
  };
}

test('the circuit follows the latest reading position in one passive, shared animation frame', () => {
  const h = harness();
  assert.ok(h.progress() > 0 && h.progress() < .2, 'The initial trace reaches into the first viewport.');
  assert.equal(h.value('--page-progress'), '0');
  const initialWrites = h.circuitWrites();
  for (const y of [100, 400, 1000, 1500]) h.scroll(y);
  assert.equal(h.pending(), 1); assert.equal(h.circuitWrites(), initialWrites);
  h.flush();
  assert.ok(h.progress() > .45 && h.progress() < .55, 'The last scroll position, not an earlier event, is rendered.');
  assert.equal(h.value('--hero-shift'), '20px');
  assert.equal(h.header.classes.has('is-scrolled'), true);
  assert.equal(h.count.textContent, '02');
  assert.equal(h.windowEvents.get('scroll').length, 1); assert.equal(h.windowEvents.get('resize').length, 1);
  assert.equal(h.windowEvents.get('scroll')[0].options.passive, true);
  assert.equal(h.requests(), 0);
});

test('overscroll is bounded and the trace completes at the bottom or when the page has no scroll range', () => {
  const h = harness(), first = h.progress();
  h.scroll(-300); h.flush(); assert.equal(h.progress(), first);
  h.scroll(3200); h.flush(); assert.equal(h.progress(), 1);
  h.scroll(9000); h.flush(); assert.equal(h.progress(), 1);
  const short = harness({ height: 900, pageHeight: 700 });
  assert.equal(short.progress(), 1); assert.equal(short.requests(), 0);
});

test('viewport resizing and later content growth recalculate the visible reading point', () => {
  const h = harness(); h.scroll(1000); h.flush(); const initial = h.progress();
  h.resize(1000); h.flush(); assert.ok(h.progress() > initial);
  h.root.scrollHeight = 8000; h.scroll(1000); h.flush(); assert.ok(h.progress() < .25);
  h.resize(1000, 2000); h.flush(); assert.equal(h.progress(), 1);
  assert.equal(h.requests(), 0);
});

test('reduced motion removes the circuit override immediately and never redraws it until reenabled', () => {
  const initial = harness({ reduced: true });
  assert.equal(initial.value('--circuit-progress'), undefined);
  initial.scroll(1000); initial.flush(); assert.equal(initial.value('--circuit-progress'), undefined);
  assert.equal(initial.circuitWrites(), 0);
  const h = harness(); h.scroll(800); h.flush();
  h.motion.matches = true; h.motion.dispatch('change');
  assert.equal(h.value('--circuit-progress'), undefined); assert.equal(h.value('--hero-shift'), undefined);
  assert.equal(h.reveal.classes.has('is-visible'), true);
  const writes = h.circuitWrites(); h.scroll(1800); h.resize(900); h.flush();
  assert.equal(h.circuitWrites(), writes); assert.equal(h.value('--circuit-progress'), undefined);
  h.motion.matches = false; h.motion.dispatch('change'); h.flush();
  assert.ok(h.progress() > .5 && h.progress() < 1);
  assert.equal(h.requests(), 0);
});
