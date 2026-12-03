import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const source = readFileSync(new URL('../public/assets/piritur/site.js', import.meta.url), 'utf8');
function invitation(prompt = '') {
  const target = () => ({ listeners: {}, dataset: {}, classList: { remove() {}, toggle() {}, contains() { return false; } }, setAttribute() {}, addEventListener(name, fn) { this.listeners[name] = fn; }, querySelectorAll() { return []; } });
  const header = target(), toggle = target(), nav = target(), button = target();
  button.dataset.piriaPrompt = prompt;
  let opens = 0, composerChanges = 0, requests = 0;
  const composer = { value: 'Meu rascunho', disabled: false, focus() {}, dispatchEvent(event) { assert.equal(event.type, 'input'); assert.equal(event.bubbles, true); composerChanges++; } };
  const ids = { 'travel-header': header, 'travel-menu-toggle': toggle, 'travel-nav': nav, 'assistant-launcher': { click() { opens++; } }, 'assistant-input': composer };
  const document = { getElementById: id => ids[id] || null, querySelectorAll: selector => selector === '[data-open-piria]' ? [button] : [], querySelector: () => null, addEventListener() {} };
  vm.runInNewContext(source, { document, window: { addEventListener() {} }, scrollY: 0, matchMedia: () => ({ addEventListener() {} }), requestAnimationFrame: fn => fn(), Event, fetch: () => { requests++; throw Error('Uma sugestão não deve enviar mensagens.'); } });
  return { composer, click: () => button.listeners.click(), counters: () => ({ opens, composerChanges, requests }) };
}

test('an invitation suggestion opens the chat and prepares an editable draft without sending it', () => {
  const prompt = 'Quero conhecer uma cachoeira e um lugar para almoçar.';
  const ui = invitation(prompt); ui.click();
  assert.equal(ui.composer.value, prompt);
  assert.deepEqual(ui.counters(), { opens: 1, composerChanges: 1, requests: 0 });
});

test('the main invitation opens the existing conversation without overwriting a visitor draft', () => {
  const ui = invitation(); ui.click();
  assert.equal(ui.composer.value, 'Meu rascunho');
  assert.deepEqual(ui.counters(), { opens: 1, composerChanges: 0, requests: 0 });
});
