import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const source = readFileSync(new URL('../public/piria/assets/conversation-motion.js', import.meta.url), 'utf8');

function harness({ reduced = false } = {}) {
  class Target {
    constructor() { this.listeners = new Map(); }
    addEventListener(type, callback) { if (!this.listeners.has(type)) this.listeners.set(type, new Set()); this.listeners.get(type).add(callback); }
    removeEventListener(type, callback) { this.listeners.get(type)?.delete(callback); }
    dispatch(type) { for (const callback of this.listeners.get(type) || []) callback(); }
    listenerCount() { return [...this.listeners.values()].reduce((total, group) => total + group.size, 0); }
  }
  class Element {
    constructor() {
      this.classes = new Set(); this.attributes = new Map(); this.box = { top: 2000, bottom: 2300 };
      this.textContent = 'Resposta estática original, preservada e selecionável.';
      this.classList = { add: (...values) => values.forEach(value => this.classes.add(value)), remove: (...values) => values.forEach(value => this.classes.delete(value)), contains: value => this.classes.has(value) };
    }
    setAttribute(name, value) { this.attributes.set(name, value); }
    getAttribute(name) { return this.attributes.get(name); }
    getBoundingClientRect() { return this.box; }
  }
  const root = new Element();
  const rows = Array.from({ length: 3 }, () => {
    const step = new Element(), reply = new Element(), bubble = new Element();
    step.querySelector = selector => selector === '.conversation-reply' ? reply : selector === '.piria-bubble' ? bubble : null;
    return { step, reply, bubble };
  });
  const document = new Target(); document.visibilityState = 'visible';
  const motion = new Target(); motion.matches = reduced;
  const window = new Target(); window.innerHeight = 800;
  const timers = new Map(); let clock = 0, timerId = 0, requests = 0;
  vm.runInNewContext(source, { window, document,
    setTimeout(callback, delay) { const id = ++timerId; timers.set(id, { callback, at: clock + delay }); return id; },
    clearTimeout: id => timers.delete(id),
    fetch() { requests++; throw new Error('An illustrated conversation must never make network calls'); },
  }, { filename: 'conversation-motion.js' });
  const controller = window.PiriaConversationMotion.create({ root, steps: rows.map(row => row.step), reducedMotion: motion });
  return { root, rows, controller, document, motion, window, timers,
    requests: () => requests,
    visible(index) { root.box = { top: 50, bottom: 1900 }; rows.forEach((row, value) => { row.bubble.box = value === index ? { top: 150, bottom: 430 } : { top: 2000, bottom: 2300 }; }); },
    tick(ms) { clock += ms; for (const [id, timer] of [...timers]) if (timer.at <= clock) { timers.delete(id); timer.callback(); } },
    changeMotion(value) { motion.matches = value; motion.dispatch('change'); },
    hidden(value) { document.visibilityState = value ? 'hidden' : 'visible'; document.dispatch('visibilitychange'); },
    noop: () => window.PiriaConversationMotion.create(),
  };
}
const has = (row, value) => row.step.classList.contains(value);

test('initialization reserves the static response but never starts typing while the answer is offscreen', () => {
  const h = harness();
  h.controller.activate(0);
  assert.equal(h.timers.size, 0); assert.equal(h.requests(), 0);
  assert.ok(h.rows.every(row => has(row, 'is-story-pending')));
  assert.ok(h.rows.every(row => !has(row, 'is-typing') && row.reply.textContent.includes('estática original')));
  // The article can be near the viewport while its reply is still below it.
  h.root.box = { top: 0, bottom: 1800 }; h.rows[0].step.box = { top: 100, bottom: 1000 };
  h.controller.activate(0); assert.equal(h.timers.size, 0);
  assert.doesNotThrow(() => { h.noop().activate(0); h.noop().dispose(); });
});

test('a visible answer gets local typing then a pop once, preserving its original text', () => {
  const h = harness(); h.visible(0); const row = h.rows[0], original = row.reply.textContent;
  h.controller.activate(0);
  assert.equal(h.timers.size, 1); assert.ok(has(row, 'is-typing')); assert.ok(has(row, 'is-question-pop'));
  assert.equal(row.reply.getAttribute('aria-busy'), 'true');
  h.tick(799); assert.ok(has(row, 'is-typing'));
  h.tick(1); assert.ok(!has(row, 'is-typing')); assert.ok(!has(row, 'is-story-pending')); assert.ok(has(row, 'is-answer-pop'));
  assert.equal(row.reply.getAttribute('aria-busy'), 'false'); assert.equal(row.reply.textContent, original);
  h.controller.activate(0); assert.equal(h.timers.size, 0); assert.ok(!has(row, 'is-question-pop'));
  assert.equal(h.requests(), 0);
});

test('fast scrolling cancels the old turn and a late callback cannot reveal or animate a different answer', () => {
  const h = harness(); h.visible(0); h.controller.activate(0);
  const late = [...h.timers.values()][0].callback;
  h.visible(1); h.controller.activate(1);
  assert.ok(!has(h.rows[0], 'is-typing')); assert.ok(!has(h.rows[0], 'is-story-pending')); assert.ok(!has(h.rows[0], 'is-answer-pop'));
  assert.equal(h.timers.size, 1); late(); assert.ok(has(h.rows[1], 'is-typing'));
  h.tick(800); assert.ok(has(h.rows[1], 'is-answer-pop')); assert.ok(!has(h.rows[0], 'is-answer-pop'));
  h.visible(0); h.controller.activate(0); assert.equal(h.timers.size, 0);
});

test('an unseen turn skipped offscreen can still animate when visited, but leaving a running turn reveals it', () => {
  const h = harness(); h.controller.activate(0);
  h.visible(2); h.controller.activate(2); h.tick(800);
  h.visible(0); h.controller.activate(0); assert.equal(h.timers.size, 1);
  h.rows[0].bubble.box = { top: -500, bottom: -100 }; h.controller.activate(0);
  assert.equal(h.timers.size, 0); assert.ok(!has(h.rows[0], 'is-typing')); assert.ok(!has(h.rows[0], 'is-story-pending'));
  h.visible(0); h.controller.activate(0); assert.equal(h.timers.size, 0);
});

test('reduced motion is immediate initially and changing it during typing reveals every response', () => {
  const immediate = harness({ reduced: true }); immediate.visible(0); immediate.controller.activate(0);
  assert.equal(immediate.timers.size, 0); assert.ok(immediate.rows.every(row => !has(row, 'is-story-pending')));
  const h = harness(); h.visible(0); h.controller.activate(0); h.changeMotion(true);
  assert.equal(h.timers.size, 0); assert.ok(h.rows.every(row => !has(row, 'is-typing') && !has(row, 'is-story-pending')));
  h.tick(5000); assert.ok(h.rows.every(row => !has(row, 'is-answer-pop')));
});

test('a hidden page stops its timer and returning does not replay completed turns', () => {
  const h = harness(); h.visible(0); h.controller.activate(0); h.hidden(true);
  assert.equal(h.timers.size, 0); assert.ok(!has(h.rows[0], 'is-typing')); assert.ok(!has(h.rows[0], 'is-answer-pop'));
  h.visible(1); h.controller.activate(1); assert.equal(h.timers.size, 0);
  h.hidden(false); h.controller.activate(1); assert.equal(h.timers.size, 1);
  h.window.dispatch('pagehide'); assert.equal(h.timers.size, 0); assert.ok(!has(h.rows[1], 'is-story-pending'));
  h.tick(1000); assert.ok(!has(h.rows[1], 'is-answer-pop')); assert.equal(h.requests(), 0);
});

test('disposal restores static content, cancels pending work and removes owned listeners', () => {
  const h = harness(); h.visible(0); h.controller.activate(0);
  h.controller.dispose(); h.controller.dispose();
  assert.equal(h.timers.size, 0); assert.equal(h.document.listenerCount(), 0); assert.equal(h.motion.listenerCount(), 0); assert.equal(h.window.listenerCount(), 0);
  assert.ok(!h.root.classList.contains('is-story-enhanced'));
  assert.ok(h.rows.every(row => !has(row, 'is-story-pending') && !has(row, 'is-typing')));
  h.controller.activate(1); assert.equal(h.timers.size, 0);
});

