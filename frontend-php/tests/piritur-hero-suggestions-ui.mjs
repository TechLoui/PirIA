import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const source = readFileSync(new URL('../public/assets/piritur/journey.js', import.meta.url), 'utf8');
const pool = Array.from({ length: 18 }, (_, index) => ['Ideia ' + index, 'Pergunta sobre Piri ' + index]);

function page({ rows = pool, reducedMotion = false } = {}) {
  const element = () => ({ listeners: {}, dataset: {}, hidden: true, textContent: '', addEventListener(name, fn) { this.listeners[name] = fn; } });
  const form = element(), more = element(), group = element(), status = element();
  group.dataset.heroSuggestions = typeof rows === 'string' ? rows : JSON.stringify(rows);
  let animations = 0, focusCalls = 0;
  const suggestions = pool.slice(0, 3).map(([label, question]) => {
    const button = element(); button.textContent = label; button.dataset.heroQuestion = question;
    button.animate = () => { animations++; };
    return button;
  });
  const field = { value: '', placeholder: 'Ex.: ' + pool[0][1], getBoundingClientRect: () => ({ bottom: 100 }), focus() { focusCalls++; } };
  const asks = [], intervals = new Map();
  let nextTimer = 0;
  const dialog = { dispatchEvent: event => asks.push(event) };
  const document = {
    hidden: false, activeElement: null, addEventListener() {},
    querySelector: selector => ({ '[data-hero-query]': form, '[data-hero-suggestions]': group, '[data-hero-more]': more, '[data-hero-suggestion-status]': status })[selector] || null,
    getElementById: id => ({ 'hero-question': field, 'assistant-dialog': dialog })[id] || null,
    querySelectorAll: selector => selector === '[data-hero-question]' ? suggestions : [],
  };
  const random = Object.create(Math); random.random = () => .37;
  vm.runInNewContext(source, {
    document, window: {}, Math: random, matchMedia: () => ({ matches: reducedMotion, addEventListener() {} }),
    CustomEvent: class { constructor(type, options) { this.type = type; this.detail = options.detail; } },
    setInterval: callback => { intervals.set(++nextTimer, callback); return nextTimer; }, clearInterval: id => intervals.delete(id),
  });
  return {
    more, suggestions, field, asks, status, document, intervals,
    questions: () => suggestions.map(button => button.dataset.heroQuestion),
    clickMore() { document.activeElement = more; more.listeners.click(); },
    clickSuggestion(index) { document.activeElement = suggestions[index]; suggestions[index].listeners.click(); },
    submit() { form.listeners.submit({ preventDefault() {} }); },
    counters: () => ({ animations, focusCalls }),
  };
}

test('new trios are unique, avoid the previous trio, and cover the pool before recycling', () => {
  const ui = page();
  assert.equal(ui.more.hidden, false);
  const seen = new Set(ui.questions());
  for (let batch = 0; batch < 5; batch++) {
    const previous = ui.questions(); ui.clickMore();
    assert.equal(new Set(ui.questions()).size, 3);
    assert.ok(ui.questions().every(question => !previous.includes(question)));
    ui.questions().forEach(question => seen.add(question));
  }
  assert.equal(seen.size, pool.length);
  const previous = ui.questions(); ui.clickMore();
  assert.ok(ui.questions().every(question => !previous.includes(question)));
});

test('other ideas keeps the draft and keyboard focus, announces labels, and never opens the chat', () => {
  const ui = page(); ui.field.value = 'Meu roteiro em família'; ui.clickMore();
  assert.equal(ui.field.value, 'Meu roteiro em família');
  assert.equal(ui.asks.length, 0);
  assert.equal(ui.document.activeElement, ui.more);
  assert.ok(ui.suggestions.every(button => ui.status.textContent.includes(button.textContent)));
});

test('a refreshed shortcut dispatches its current question and its own focus-return target', () => {
  const ui = page(); ui.clickMore();
  const question = ui.questions()[1]; ui.clickSuggestion(1);
  assert.equal(ui.asks.length, 1);
  assert.equal(ui.asks[0].type, 'piria:ask');
  assert.equal(ui.asks[0].detail.message, question);
  assert.equal(ui.asks[0].detail.opener, ui.suggestions[1]);
});

test('the hint follows the refreshed trio and leaves a typed draft alone', () => {
  const ui = page(); ui.clickMore();
  [...ui.intervals.values()][0]();
  assert.equal(ui.field.placeholder, 'Ex.: ' + ui.questions()[1]);
  const placeholder = ui.field.placeholder;
  ui.field.value = 'Meu passeio'; [...ui.intervals.values()][0]();
  assert.equal(ui.field.placeholder, placeholder);
});

test('search submission still sends the typed question and an empty search keeps focus', () => {
  const ui = page(); ui.field.value = '  Meu roteiro  '; ui.submit();
  assert.equal(ui.asks[0].detail.message, 'Meu roteiro');
  ui.field.value = ' '; ui.submit();
  assert.equal(ui.asks.length, 1);
  assert.equal(ui.counters().focusCalls, 1);
});

test('an invalid or missing pool leaves the original shortcuts working', () => {
  for (const rows of ['broken JSON', []]) {
    const ui = page({ rows });
    assert.equal(ui.more.hidden, true);
    ui.clickSuggestion(0);
    assert.equal(ui.asks[0].detail.message, pool[0][1]);
  }
});

test('reduced motion keeps rerolling available without animations or rotating hints', () => {
  const ui = page({ reducedMotion: true }); const original = ui.questions(); ui.clickMore();
  assert.notDeepEqual(ui.questions(), original);
  assert.equal(ui.counters().animations, 0);
  assert.equal(ui.intervals.size, 0);
});
