import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { load } from 'cheerio';

const deployment = fs.readFileSync(new URL('../public/reservapiri/deployment.js', import.meta.url), 'utf8');
const checkout = fs.readFileSync(new URL('../public/reservapiri/checkout.js', import.meta.url), 'utf8');
const html = fs.readFileSync(new URL('../public/reservapiri/checkout.html', import.meta.url), 'utf8');
const origin = 'https://qa.example.test';
function helper(hosting = '', address = '/checkout.html?token=qa_token') {
  const window = {}, location = new URL(address, origin), document = { querySelector: () => hosting ? { getAttribute: () => hosting } : null };
  const context = vm.createContext({ window, document, location, URL });
  vm.runInContext(deployment, context);
  return window.agenteDeployment;
}

test('apiUrl conserva Node e codifica a API inteira no único parâmetro do gateway Hostinger', () => {
  const path = '/admin/properties/casa-a/photos/0?variant=thumbnail&v=abc';
  assert.equal(helper().apiUrl(path), '/api/agente' + path);
  assert.equal(helper('other').apiUrl(path), '/api/agente' + path);
  const url = new URL(helper('hostinger-root').apiUrl(path), origin);
  assert.equal(url.pathname, '/proxy.php');
  assert.deepEqual([...url.searchParams], [['path', '/api/agente' + path]]);
  for (const input of ['https://evil.example/', '//evil.example/', '/../../outside', '/admin/../state', '/admin/%2e%2e/state', '/admin\\state', '/admin/state#fragment', '/admin/state\n']) {
    assert.throws(() => helper('hostinger-root').apiUrl(input), error => error.name === 'TypeError');
  }
});

test('checkout usa query antes do legado, converte apenas links próprios e rejeita tokens inseguros', () => {
  const flat = helper('hostinger-root', '/agente/checkout/path-token?token=query-token');
  assert.equal(flat.checkoutToken(), 'query-token');
  assert.equal(flat.checkoutUrl(origin + '/agente/checkout/path-token'), origin + '/checkout.html?token=path-token');
  assert.equal(helper().checkoutUrl(origin + '/checkout.html?token=query-token'), origin + '/agente/checkout/query-token');
  assert.equal(flat.checkoutUrl('https://external.example/checkout.html?token=foreign'), '');
  assert.equal(flat.checkoutUrl('javascript:alert(1)'), '');
  assert.equal(flat.checkoutUrl('', '../unsafe'), '');
  for (const address of ['/checkout.html', '/checkout.html?token=../admin', '/agente/checkout/path-token?token=bad%2Ftoken', '/not-checkout?token=valid']) {
    assert.equal(helper('hostinger-root', address).checkoutToken(), '');
  }
  assert.equal(helper('', '/reservapiri/checkout/legacy-token').checkoutToken(), 'legacy-token');
});

async function checkoutFixture(address, hostinger = false, withHelper = true) {
  const dom = load(html), wrapped = new WeakMap(), requests = [];
  if (hostinger) dom('head').append('<meta name="agente-hosting" content="hostinger-root">');
  function wrap(node) {
    if (!node) return null;
    if (wrapped.has(node)) return wrapped.get(node);
    const el = dom(node), value = {
      addEventListener() {}, setAttribute(name, input) { el.attr(name, String(input)); }, getAttribute(name) { return el.attr(name); }, removeAttribute(name) { el.removeAttr(name); },
      get textContent() { return el.text(); }, set textContent(input) { el.text(input); },
      get hidden() { return el.attr('hidden') !== undefined; }, set hidden(input) { if (input) el.attr('hidden', ''); else el.removeAttr('hidden'); },
      get dataset() { return Object.fromEntries(Object.entries(node.attribs || {}).filter(([name]) => name.startsWith('data-')).map(([name, input]) => [name.slice(5).replace(/-([a-z])/g, (_match, c) => c.toUpperCase()), input])); },
      classList: { toggle(name, active) { if (active) el.addClass(name); else el.removeClass(name); } },
    };
    wrapped.set(node, value); return value;
  }
  const document = { querySelector: selector => wrap(dom(selector).get(0)), querySelectorAll: selector => dom(selector).toArray().map(wrap), getElementById: id => wrap(dom(`#${id}`).get(0)), hidden: false };
  const context = vm.createContext({ document, window: { scrollTo() {} }, location: new URL(address, origin), URL, Intl, Date,
    setInterval() {}, setTimeout() {}, clearTimeout() {}, fetch: async (url, options) => { requests.push({ url, options }); return { ok: false, status: 404, json: async () => ({ error: 'Reserva de teste não encontrada.' }) }; },
  });
  if (withHelper) vm.runInContext(deployment, context);
  vm.runInContext(checkout, context);
  for (let tick = 0; tick < 8; tick++) await Promise.resolve();
  return { requests, document, run: expression => vm.runInContext(expression, context) };
}

test('checkout Hostinger executa o JavaScript real usando query token e gateway com cookies same-origin', async () => {
  const f = await checkoutFixture('/checkout.html?token=query-token', true);
  assert.equal(f.requests.length, 1);
  assert.equal(new URL(f.requests[0].url, origin).searchParams.get('path'), '/api/agente/checkout/query-token');
  assert.equal(f.requests[0].options.credentials, 'same-origin');
  await assert.rejects(f.run("request('/status')"), /Reserva de teste/);
  assert.equal(new URL(f.requests.at(-1).url, origin).searchParams.get('path'), '/api/agente/checkout/query-token/status');
  assert.equal(f.document.getElementById('checkout-error').hidden, false);
  assert.ok(f.requests.every(request => !request.options.method || request.options.method === 'GET'));
});

test('checkout Node continua válido sem helper e link inseguro não faz requisição', async () => {
  for (const address of ['/checkout.html?token=query-token', '/agente/checkout/legacy-token']) {
    const f = await checkoutFixture(address, false, false);
    assert.match(f.requests[0].url, /^\/api\/agente\/checkout\/(query-token|legacy-token)$/);
  }
  const invalid = await checkoutFixture('/checkout.html?token=bad%2Ftoken', true);
  assert.equal(invalid.requests.length, 0);
  assert.match(invalid.document.getElementById('checkout-error-message').textContent, /Link de pagamento inválido/);
});
