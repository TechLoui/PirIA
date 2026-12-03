import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
const source = readFileSync(new URL('../public/nagabot/activate.js', import.meta.url), 'utf8');
const pathsSource = readFileSync(new URL('../public/nagabot/panel-paths.js', import.meta.url), 'utf8');
const settle = () => new Promise(resolve => setImmediate(resolve));
function harness(hash = '#acesso=' + 'A'.repeat(43), panelBase = '/') {
  class Node {
    constructor(tag = '') { this.tagName = tag.toUpperCase(); this.children = []; this.listeners = {}; this.attributes = {}; this.className = ''; this.type = ''; this.name = ''; this.value = ''; this.hidden = false; this.disabled = false; this._text = ''; }
    get textContent() { return this._text + this.children.map(value => value.textContent).join(''); } set textContent(value) { this.children = []; this._text = String(value); }
    set innerHTML(_) { throw Error('HTML injection is forbidden'); }
    setAttribute(key, value) { this.attributes[key] = value; }
    append(...values) { this.children.push(...values); }
    replaceChildren(...values) { this.children = values; }
    all() { return this.children.flatMap(value => [value, ...value.all()]); }
    querySelectorAll(tag) { return this.all().filter(value => value.tagName.toLowerCase() === tag); }
    querySelector(tag) { return this.querySelectorAll(tag)[0] || null; }
    addEventListener(name, fn) { (this.listeners[name] ||= []).push(fn); }
    async dispatch(name) { await Promise.all((this.listeners[name] || []).map(fn => fn({ preventDefault() {} }))); }
    focus() {} reportValidity() { return true; }
  }
  const root = new Node('main'), requests = [];
  const document = { body: { dataset: { activationApi: '/api/piria/access-activation' } }, getElementById: id => id === 'activation-root' ? root : null, createElement: tag => new Node(tag), createTextNode: value => { const child = new Node(); child.textContent = value; return child; } };
  const fetch = (url, options) => new Promise((resolve, reject) => requests.push({ url, options, resolve, reject }));
  document.querySelector = () => ({ content: panelBase }); document.querySelectorAll = () => [];
  const context = vm.createContext({ Node, document, fetch, URL, URLSearchParams, AbortSignal, window: {}, location: { hash, origin: 'https://painel.example.test', href: 'https://painel.example.test' + panelBase + 'ativar/' } });
  vm.runInContext(pathsSource, context); vm.runInContext(source, context);
  return { root, requests, respond(index, data, status = 200) { requests[index].resolve({ ok: status >= 200 && status < 300, status, json: async () => data }); }, button(label) { const value = root.querySelectorAll('button').find(value => value.textContent === label); assert.ok(value, 'button exists: ' + label); return value; } };
}
const view = { invitation: { businessName: 'Negócio <script>literal</script>', status: 'invited', expiresAt: '2026-12-10T12:00:00Z' }, emailMasked: 'r***@example.test', loginUrl: 'https://painel.example.test/' };

test('activation under the domain subpath uses its own API and keeps the final login in the panel', async () => {
  const env = harness(undefined, '/painel/');
  assert.equal(env.requests[0].url, '/painel/api/piria/access-activation');
  env.respond(0, { ...view, invitation: { ...view.invitation, status: 'activated' }, loginUrl: 'https://painel.example.test/painel/' }); await settle();
  const link = env.root.querySelector('a');
  assert.equal(link.attributes.href, 'https://painel.example.test/painel/');
});
test('activation token stays in a dedicated header, invalid links make no calls and content is rendered as text', async () => {
  const invalid = harness('#acesso=invalid'); assert.equal(invalid.requests.length, 0);
  const env = harness(); assert.equal(env.requests[0].options.headers['X-Access-Token'], 'A'.repeat(43)); assert.equal(env.requests[0].options.credentials, 'omit'); assert.equal(env.requests[0].options.referrerPolicy, 'no-referrer'); assert.equal(env.requests[0].url.includes('A'.repeat(43)), false);
  env.respond(0, view); await settle(); assert.match(env.root.textContent, /<script>literal<\/script>/); assert.equal(env.root.querySelectorAll('script').length, 0);
});
test('password confirmation is local, double-submit performs one POST and both fields clear on success', async () => {
  const env = harness(); env.respond(0, view); await settle(); const form = env.root.querySelector('form'), inputs = form.querySelectorAll('input'); inputs[0].value = 'SenhaDeTeste2027'; inputs[1].value = 'OutraSenha2027';
  await form.dispatch('submit'); assert.equal(env.requests.length, 1);
  inputs[1].value = inputs[0].value; const first = form.dispatch('submit'), duplicate = form.dispatch('submit'); assert.equal(env.requests.length, 2);
  assert.deepEqual(JSON.parse(env.requests[1].options.body), { password: 'SenhaDeTeste2027' });
  env.respond(1, { activated: true, email: 'responsavel@example.test', loginUrl: 'https://painel.example.test/' }); await Promise.all([first, duplicate]);
  assert.equal(inputs[0].value, ''); assert.equal(inputs[1].value, ''); assert.equal(env.root.querySelector('form'), null); assert.match(env.root.textContent, /Seu acesso está pronto/);
});
test('uncertain activation clears passwords and offers a status recovery without another password POST', async () => {
  const env = harness(); env.respond(0, view); await settle(); const form = env.root.querySelector('form'), inputs = form.querySelectorAll('input'); inputs.forEach(value => { value.value = 'SenhaDeTeste2027'; });
  const submitting = form.dispatch('submit'); env.requests[1].reject(Error('offline')); await submitting;
  assert.equal(inputs[0].value, ''); assert.equal(inputs[1].value, '');
  const verifying = env.button('Verificar ativação').dispatch('click'); assert.deepEqual(JSON.parse(env.requests[2].options.body), { recover: true });
  env.respond(2, { activated: true, email: 'responsavel@example.test', loginUrl: 'javascript:alert(1)' }); await verifying;
  const link = env.root.querySelector('a'); assert.equal(link.attributes.href, '/'); assert.equal(env.requests.length, 3);
});
