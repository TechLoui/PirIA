import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const source = readFileSync(new URL('../public/nagabot/catalogue-triage.js', import.meta.url), 'utf8');
const settle = () => new Promise(resolve => setImmediate(resolve));
const endpoint = '/api/nagabot/admin/catalogue/triage';
const payload = (extra = {}) => ({ summary: { ready: 7, incomplete: 1200, review: 114, published: 130, archived: 0, total: 1451 }, records: [{ id: 'local-one', name: 'Local de Piri', category: 'passeios', status: 'incomplete', reasons: [{ code: 'missing_summary', label: 'Descrição a completar' }], missingFields: ['summary'] }], total: 1200, page: 1, pages: 100, ...extra });
const activeRun = (extra = {}) => ({ id: 'run-one', status: 'running', checked: 3, evidenceRequests: 2, approved: 0, ...extra });

function harness() {
  let document;
  class Node {
    constructor(tag = '') { this.tagName = tag.toUpperCase(); this.children = []; this.attributes = new Map(); this.events = new Map(); this.className = ''; this.hidden = false; this.disabled = false; this.type = ''; this._text = ''; this.parentNode = null; }
    get textContent() { return this._text + this.children.map(node => node.textContent).join(''); }
    set textContent(value) { this._text = String(value); this.children = []; }
    set innerHTML(_) { throw Error('HTML must not be interpreted'); }
    get isConnected() { return this === document.body || Boolean(this.parentNode?.isConnected); }
    get classList() { const names = () => this.className.split(/\s+/).filter(Boolean); return { contains: value => names().includes(value), toggle: (value, enabled) => { this.className = (enabled ? [...new Set([...names(), value])] : names().filter(name => name !== value)).join(' '); } }; }
    setAttribute(name, value) { this.attributes.set(name, String(value)); }
    getAttribute(name) { return this.attributes.get(name) ?? null; }
    append(...children) { for (const child of children) { child.parentNode = this; this.children.push(child); } }
    replaceChildren(...children) { for (const child of this.children) child.parentNode = null; this.children = []; this._text = ''; this.append(...children); }
    addEventListener(name, callback) { if (!this.events.has(name)) this.events.set(name, []); this.events.get(name).push(callback); }
    dispatch(name) { return Promise.all((this.events.get(name) || []).map(callback => callback({ target: this, currentTarget: this, preventDefault() {} }))); }
    all() { return this.children.flatMap(child => [child, ...child.all()]); }
    querySelectorAll(selector) { return this.all().filter(node => selector.startsWith('.') ? node.classList.contains(selector.slice(1)) : node.tagName.toLowerCase() === selector); }
    querySelector(selector) { return this.querySelectorAll(selector)[0] || null; }
    remove() { if (this.parentNode) { this.parentNode.children = this.parentNode.children.filter(child => child !== this); this.parentNode = null; } }
  }
  const listeners = new Map();
  document = { body: new Node('body'), hidden: false, createElement: tag => new Node(tag), createTextNode: value => { const node = new Node(); node.textContent = value; return node; },
    addEventListener(name, callback) { if (!listeners.has(name)) listeners.set(name, []); listeners.get(name).push(callback); },
    removeEventListener(name, callback) { listeners.set(name, (listeners.get(name) || []).filter(value => value !== callback)); } };
  const requests = [], opened = [], timers = new Map(); let applied = 0, nextTimer = 0;
  const window = {};
  vm.runInNewContext(source, { Node, document, window, URLSearchParams, Intl, Date,
    setTimeout(callback, delay) { const id = ++nextTimer; timers.set(id, { callback, delay }); return id; }, clearTimeout(id) { timers.delete(id); } });
  const request = (path, options) => new Promise((resolve, reject) => requests.push({ path, options, resolve, reject }));
  const root = window.PiriaCatalogueTriage.create({ request, onApplied() { applied++; }, onOpen(id) { opened.push(id); } });
  document.body.append(root);
  const button = label => { const found = root.querySelectorAll('button').find(node => node.textContent === label); assert.ok(found, 'button exists: ' + label); return found; };
  const card = status => { const found = root.querySelectorAll('.city-triage-card').find(node => node.getAttribute('data-triage-status') === status); assert.ok(found, 'card exists: ' + status); return found; };
  const initialize = async (value = payload()) => { requests[0].resolve(value); await settle(); };
  const fireTimer = async () => { const [id, item] = [...timers][0] || []; assert.ok(item, 'scheduled poll exists'); timers.delete(id); item.callback(); await settle(); };
  const visibility = async hidden => { document.hidden = hidden; for (const callback of listeners.get('visibilitychange') || []) callback(); await settle(); };
  return { root, requests, opened, timers, initialize, button, card, fireTimer, visibility, get applied() { return applied; } };
}

test('triage starts with one read and category cards navigate without starting a batch', async () => {
  const h = harness();
  assert.equal(h.requests.length, 1); assert.equal(h.requests[0].path, endpoint + '?status=incomplete&page=1&pageSize=12');
  assert.equal(h.requests[0].options, undefined);
  await h.initialize();
  assert.equal(h.card('ready').querySelector('.city-triage-total').textContent, '7');
  assert.equal(h.card('incomplete').querySelector('.city-triage-total').textContent, '1.200');
  assert.equal(h.card('review').getAttribute('aria-label'), 'Revisão: 114 cadastros');
  assert.equal(h.card('incomplete').getAttribute('aria-pressed'), 'true');
  await h.card('incomplete').dispatch('click'); assert.equal(h.requests.length, 1);
  await h.card('ready').dispatch('click');
  assert.equal(h.requests.length, 2); assert.equal(h.requests[1].path, endpoint + '?status=ready&page=1&pageSize=12');
  h.requests[1].resolve(payload({ total: 7, pages: 1 })); await settle();
  assert.equal(h.card('ready').getAttribute('aria-pressed'), 'true');
  assert.equal(h.requests.filter(row => row.options?.method === 'POST').length, 0);
  assert.equal(h.root.getAttribute('aria-busy'), 'false');
});

test('one explicit batch request is guarded and polling refreshes the catalogue once on completion', async () => {
  const h = harness(); await h.initialize();
  const process = h.button('Processar próximo lote');
  const first = process.dispatch('click'), second = process.dispatch('click');
  assert.equal(h.requests.length, 2); assert.equal(h.requests[1].path, endpoint + '/run');
  assert.equal(h.requests[1].options.method, 'POST'); assert.deepEqual(JSON.parse(h.requests[1].options.body), { limit: 20 });
  assert.equal(process.disabled, true);
  h.requests[1].resolve(payload({ run: activeRun({ checked: 0, evidenceRequests: 0 }) })); await settle();
  assert.equal(h.requests.length, 3);
  h.requests[2].resolve(payload({ run: activeRun() })); await Promise.all([first, second]); await settle();
  assert.equal(h.applied, 0); assert.equal(h.timers.size, 1); assert.equal(process.disabled, true);
  assert.match(h.root.querySelector('.city-triage-message').textContent, /3 cadastros · 2 consultas/);
  await h.fireTimer(); assert.equal(h.requests.length, 4);
  h.requests[3].resolve(payload({ run: activeRun({ status: 'complete', checked: 20, evidenceRequests: 8, approved: 5 }) })); await settle();
  assert.equal(h.applied, 1); assert.equal(h.timers.size, 0); assert.equal(process.disabled, false);
  assert.match(h.root.querySelector('.city-triage-message').textContent, /Lote concluído · 20 cadastros · 5 aprovados · 8 consultas/);
  await h.button('Atualizar fila').dispatch('click');
  h.requests[4].resolve(payload({ run: activeRun({ status: 'complete', checked: 20 }) })); await settle();
  assert.equal(h.applied, 1, 'repeat reads never repeat the applied callback');
});

test('late queue results cannot replace a newer queue or restart an obsolete run', async () => {
  const h = harness(); await h.initialize();
  await h.card('ready').dispatch('click'); const older = h.requests.at(-1);
  await h.card('review').dispatch('click'); const current = h.requests.at(-1);
  current.resolve(payload({ summary: { ready: 9, incomplete: 10, review: 11 }, total: 11, pages: 1, records: [{ id: 'new', name: 'Revisão atual', category: 'compras', reasons: [] }] })); await settle();
  older.resolve(payload({ summary: { ready: 999, incomplete: 999, review: 999 }, records: [{ id: 'old', name: 'Registro antigo' }], run: activeRun() })); await settle();
  assert.match(h.root.querySelector('.city-triage-list').textContent, /Revisão atual/);
  assert.doesNotMatch(h.root.textContent, /Registro antigo/);
  assert.equal(h.card('review').querySelector('.city-triage-total').textContent, '11');
  assert.equal(h.card('review').getAttribute('aria-pressed'), 'true'); assert.equal(h.timers.size, 0);
});

test('failed batch confirmation requires a read before another process attempt and errors render as text', async () => {
  const h = harness(); await h.initialize();
  const process = h.button('Processar próximo lote'); const action = process.dispatch('click');
  h.requests[1].reject(Error('<script>not executed</script>')); await action; await settle();
  assert.equal(process.disabled, true); assert.equal(h.requests.length, 2);
  assert.match(h.root.querySelector('.city-triage-error').textContent, /Não foi possível confirmar o lote/);
  await process.dispatch('click'); assert.equal(h.requests.length, 2);
  await h.button('Atualizar fila').dispatch('click');
  h.requests[2].reject(Error('<svg onload=alert(1)>')); await settle();
  const error = h.root.querySelector('.city-triage-error'); assert.match(error.textContent, /<svg onload=alert\(1\)>/); assert.equal(error.querySelectorAll('svg').length, 0);
  assert.equal(h.root.getAttribute('aria-busy'), 'false');
  await h.button('Atualizar fila').dispatch('click'); h.requests[3].resolve(payload()); await settle();
  assert.equal(process.disabled, false); assert.equal(error.hidden, true);
});

test('polling pauses while hidden, resumes when visible and stops after the component is removed', async () => {
  const h = harness(); await h.initialize(payload({ run: activeRun() }));
  assert.equal(h.timers.size, 1);
  await h.visibility(true); assert.equal(h.timers.size, 0); const reads = h.requests.length;
  await h.visibility(false); assert.equal(h.requests.length, reads + 1);
  h.requests.at(-1).resolve(payload({ run: activeRun() })); await settle(); assert.equal(h.timers.size, 1);
  h.root.remove(); const before = h.requests.length; await h.fireTimer();
  assert.equal(h.requests.length, before); assert.equal(h.timers.size, 0);
});

test('queue pagination preserves the selected status, and names, reasons and open actions stay literal', async () => {
  const h = harness(); await h.initialize(payload({ pages: 2, total: 15, records: [{ id: 'literal', name: '<img src=x onerror=alert(1)>', category: 'passeios', reasons: [{ code: 'literal', label: '<script>name</script>' }] }] }));
  const list = h.root.querySelector('.city-triage-list');
  assert.match(list.textContent, /<img src=x onerror=alert\(1\)>/); assert.match(list.textContent, /<script>name<\/script>/);
  assert.equal(list.querySelectorAll('img').length, 0); assert.equal(list.querySelectorAll('script').length, 0);
  await h.button('Ver cadastro').dispatch('click'); assert.deepEqual(h.opened, ['literal']);
  await h.button('Próxima').dispatch('click'); assert.equal(h.requests.at(-1).path, endpoint + '?status=incomplete&page=2&pageSize=12');
  h.requests.at(-1).resolve(payload({ page: 2, pages: 2, total: 15 })); await settle();
  await h.card('review').dispatch('click'); assert.equal(h.requests.at(-1).path, endpoint + '?status=review&page=1&pageSize=12');
});

test('source checks stay disabled until network checks are enabled while reads remain available', async () => {
  const h = harness(); await h.initialize(payload({ summary: { ready: 7, incomplete: 1200, review: 114, published: 137, networkEnabled: false } }));
  const process = h.button('Processar próximo lote');
  assert.equal(process.disabled, true);
  const availability = h.root.querySelector('.city-triage-availability');
  assert.equal(availability.hidden, false); assert.match(availability.textContent, /checagem das fontes aguarda ativação/);
  await process.dispatch('click'); assert.equal(h.requests.length, 1, 'disabled network checks cannot create a batch');
  await h.card('review').dispatch('click'); assert.equal(h.requests.length, 2, 'review queues still load');
  h.requests[1].resolve(payload({ summary: { ready: 7, incomplete: 1200, review: 114, published: 137, networkEnabled: true } })); await settle();
  assert.equal(process.disabled, false); assert.equal(availability.hidden, true);
});

test('ready counts are not subtracted from published totals and applied records have a publication flag', async () => {
  const h = harness(); await h.initialize(payload({ summary: { ready: 7, incomplete: 1200, review: 114, published: 137 }, records: [{ id: 'automatic', name: 'Local aprovado', category: 'passeios', appliedAt: '2026-12-03T23:00:00.000Z', reasons: [] }] }));
  assert.equal(h.card('ready').querySelector('.city-triage-total').textContent, '7');
  assert.equal(h.card('ready').querySelector('.city-triage-card-note').textContent, 'Aprovados para o guia');
  assert.equal(h.root.querySelector('.city-triage-published').textContent, 'Publicado automaticamente');
  assert.doesNotMatch(h.root.textContent, /130 publicados/);
});
