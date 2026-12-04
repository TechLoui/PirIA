import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';

const source = readFileSync(new URL('../public/nagabot/catalogue.js', import.meta.url), 'utf8');
const settle = () => new Promise(resolve => setImmediate(resolve));
const cataloguePath = '/api/nagabot/admin/catalogue';
const categoryRows = (values = {}) => [
  ['hospedagem', 18], ['gastronomia', 22], ['passeios', 51], ['compras', 17], ['servicos', 22],
].map(([id, count]) => ({ id, label: id, count: values[id] ?? count }));
const business = (id, extra = {}) => ({ id, name: 'Lugar ' + id, category: 'hospedagem', summary: 'Um lugar de Pirenópolis.', publicationStatus: 'published', photos: [], sources: [], ...extra });
const result = (extra = {}) => ({ businesses: [business('one')], total: 130, page: 1, pageSize: 12, pages: 11, categories: categoryRows(), ...extra });
const coverage = { total: 1451, published: 130, draft: 1321, archived: 0, withMaps: 1000, photosPending: 110 };

function harness({ admin = true } = {}) {
  class Node {
    constructor(tag = '') {
      this.tagName = tag.toUpperCase(); this.children = []; this.attributes = new Map(); this.events = new Map();
      this.className = ''; this.value = ''; this.hidden = false; this.disabled = false; this.type = ''; this._text = ''; this.parentNode = null;
    }
    get textContent() { return this._text + this.children.map(child => child.textContent).join(''); }
    set textContent(value) { this._text = String(value); this.children = []; }
    set innerHTML(_) { throw Error('Untrusted HTML must not be interpreted'); }
    get classList() {
      const names = () => this.className.split(/\s+/).filter(Boolean);
      return { contains: value => names().includes(value), add: (...values) => { this.className = [...new Set([...names(), ...values])].join(' '); }, remove: (...values) => { this.className = names().filter(value => !values.includes(value)).join(' '); }, toggle: (value, state) => { const active = state === undefined ? !names().includes(value) : state; this.className = (active ? [...new Set([...names(), value])] : names().filter(item => item !== value)).join(' '); return active; } };
    }
    setAttribute(key, value) { this.attributes.set(key, String(value)); }
    getAttribute(key) { return this.attributes.get(key) ?? null; }
    removeAttribute(key) { this.attributes.delete(key); }
    append(...children) { for (const child of children) { child.parentNode = this; this.children.push(child); } }
    replaceChildren(...children) { for (const child of this.children) child.parentNode = null; this.children = []; this._text = ''; this.append(...children); }
    addEventListener(type, callback) { if (!this.events.has(type)) this.events.set(type, []); this.events.get(type).push(callback); }
    dispatch(type) { return Promise.all((this.events.get(type) || []).map(callback => callback({ target: this, currentTarget: this, preventDefault() {} }))); }
    all() { return this.children.flatMap(child => [child, ...child.all()]); }
    querySelectorAll(selector) {
      if (selector.includes(',')) return [...new Set(selector.split(',').flatMap(part => this.querySelectorAll(part.trim())))];
      return this.all().filter(node => {
        const attribute = selector.match(/\[([^=\]]+)(?:=["']?([^"'\]]*)["']?)?\]$/);
        const base = attribute ? selector.slice(0, attribute.index) : selector;
        const baseMatches = !base || (base.startsWith('.') ? node.classList.contains(base.slice(1)) : node.tagName.toLowerCase() === base);
        const value = attribute ? node.getAttribute(attribute[1]) ?? (attribute[1] in node ? String(node[attribute[1]]) : null) : null;
        return baseMatches && (!attribute || (attribute[2] === undefined ? value !== null : value === attribute[2]));
      });
    }
    querySelector(selector) { return this.querySelectorAll(selector)[0] || null; }
    scrollIntoView() { this.scrolledIntoView = true; }
    focus() { this.focused = true; }
    remove() { if (this.parentNode) this.parentNode.children = this.parentNode.children.filter(child => child !== this); }
    showModal() { this.open = true; }
    close() { this.open = false; this.dispatch('close'); }
    checkValidity() { return true; }
    setCustomValidity(value) { this.validationMessage = value; }
    reportValidity() { return true; }
  }
  const body = new Node('body');
  const document = { body, getElementById: () => null, querySelector: selector => body.querySelector(selector), createElement: tag => new Node(tag), createTextNode: value => { const node = new Node(); node.textContent = value; return node; } };
  const requests = [];
  const fetch = (url, options) => new Promise((resolve, reject) => requests.push({ url, options, resolve, reject }));
  const window = { PiriturPanelPaths: { base: '/painel/', api: path => '/painel' + path }, PiriturIcons: { create(name) { const icon = new Node('span'); icon.className = 'test-icon ' + name; return icon; } } };
  vm.runInNewContext(source, { Node, document, window, location: { origin: 'https://piritur.test' }, URL, URLSearchParams, AbortSignal: { timeout: () => ({}) }, fetch, Date, Intl, crypto: { randomUUID: () => 'f5bb1c28-test' } });
  const root = window.PiriaCatalogue.create({ admin });
  body.append(root);
  const query = request => new URL(request.url, 'https://piritur.test').searchParams;
  const listRequests = () => requests.filter(request => new URL(request.url, 'https://piritur.test').pathname === '/painel' + (admin ? cataloguePath : '/api/piria/catalogue'));
  const respond = (request, data, status = 200) => request.resolve({ ok: status >= 200 && status < 300, status, json: async () => data });
  const card = category => { const node = root.querySelectorAll('.city-category-card').find(node => node.getAttribute('data-category') === category); assert.ok(node, 'category card exists: ' + category); return node; };
  const button = label => { const node = root.querySelectorAll('button').find(node => node.textContent === label); assert.ok(node, 'button exists: ' + label); return node; };
  const initialize = async (data = result()) => {
    const summaries = requests.filter(request => request.url.endsWith('/catalogue/summary'));
    for (const request of summaries) respond(request, coverage);
    respond(listRequests()[0], data); await settle();
  };
  return { root, requests, query, listRequests, respond, card, button, initialize };
}

test('catalogue category cards show counts for the publication scope, keep static labels and avoid duplicate reads', async () => {
  const h = harness();
  assert.equal(h.requests.length, 2);
  assert.equal(h.query(h.listRequests()[0]).get('publicationStatus'), 'published');
  const data = result(); data.categories[0].label = '<img src=x onerror=alert(1)>';
  await h.initialize(data);
  const expected = [['', 'Todos', '130'], ['hospedagem', 'Hospedagens', '18'], ['gastronomia', 'Gastronomia', '22'], ['passeios', 'Passeios', '51'], ['compras', 'Compras', '17'], ['servicos', 'Serviços', '22']];
  assert.equal(h.root.querySelectorAll('.city-category-card').length, expected.length);
  for (const [id, label, total] of expected) {
    const card = h.card(id);
    assert.equal(card.tagName, 'BUTTON');
    assert.equal(card.querySelector('.city-category-label').textContent, label);
    assert.equal(card.querySelector('.city-category-total').textContent, total);
    assert.equal(card.getAttribute('aria-pressed'), String(id === ''));
  }
  assert.equal(h.root.querySelectorAll('img').length, 0);
  const scope = h.root.querySelector('.city-filter-scope');
  assert.ok(scope, 'category count scope is visible');
  assert.match(scope.textContent, /publicad|publicaç|situaç/i);
  const previousReads = h.requests.length;
  await h.card('').dispatch('click');
  assert.equal(h.requests.length, previousReads, 'selected category does not trigger another request');
});

test('category filtering composes with search, publication and pagination; clearing preserves publication', async () => {
  const h = harness(); await h.initialize();
  await h.button('Próxima').dispatch('click');
  let latest = h.listRequests().at(-1);
  assert.equal(h.query(latest).get('page'), '2');
  h.respond(latest, result({ page: 2 })); await settle();
  const search = h.root.querySelector('input'); search.value = '  café local  ';
  await h.root.querySelector('.city-search').dispatch('submit');
  latest = h.listRequests().at(-1);
  assert.equal(h.query(latest).get('q'), 'café local'); assert.equal(h.query(latest).get('page'), '1');
  h.respond(latest, result({ total: 1, pages: 1, businesses: [business('cafe')] })); await settle();
  assert.equal(h.card('hospedagem').querySelector('.city-category-total').textContent, '18', 'category count is not replaced by search result count');
  assert.match(h.root.querySelector('.city-count').textContent, /1 lugar/);
  await h.card('gastronomia').dispatch('click');
  latest = h.listRequests().at(-1);
  assert.equal(h.query(latest).get('category'), 'gastronomia'); assert.equal(h.query(latest).get('q'), 'café local'); assert.equal(h.query(latest).get('publicationStatus'), 'published'); assert.equal(h.query(latest).get('page'), '1');
  h.respond(latest, result({ total: 1, pages: 1, businesses: [business('cafe', { category: 'gastronomia' })] })); await settle();
  const status = h.root.querySelector('select'); status.value = 'draft'; await status.dispatch('change');
  latest = h.listRequests().at(-1);
  assert.equal(h.query(latest).get('category'), 'gastronomia'); assert.equal(h.query(latest).get('q'), 'café local'); assert.equal(h.query(latest).get('publicationStatus'), 'draft'); assert.equal(h.query(latest).get('page'), '1');
  h.respond(latest, result({ total: 0, pages: 0, businesses: [], categories: categoryRows({ hospedagem: 100, gastronomia: 200, passeios: 300, compras: 400, servicos: 321 }) })); await settle();
  assert.equal(h.card('').querySelector('.city-category-total').textContent, '1.321');
  const clear = h.root.querySelector('.city-clear-filters'); assert.ok(clear, 'clear action exists'); assert.equal(clear.textContent, 'Limpar busca e categoria');
  await clear.dispatch('click');
  latest = h.listRequests().at(-1);
  assert.equal(h.query(latest).get('category'), ''); assert.equal(h.query(latest).get('q'), ''); assert.equal(h.query(latest).get('publicationStatus'), 'draft'); assert.equal(h.query(latest).get('page'), '1'); assert.equal(search.value, '');
  h.respond(latest, result({ total: 1321, pages: 111, categories: categoryRows({ hospedagem: 100, gastronomia: 200, passeios: 300, compras: 400, servicos: 321 }) })); await settle();
  assert.equal(h.card('').getAttribute('aria-pressed'), 'true'); assert.equal(h.card('gastronomia').getAttribute('aria-pressed'), 'false');
  assert.equal(h.requests.filter(request => request.url.endsWith('/catalogue/summary')).length, 1, 'filter changes do not re-fetch coverage');
});

test('late category responses cannot replace the selected category, counts or records', async () => {
  const h = harness(); await h.initialize();
  await h.card('hospedagem').dispatch('click'); const first = h.listRequests().at(-1);
  await h.card('passeios').dispatch('click'); const second = h.listRequests().at(-1);
  assert.notEqual(first, second);
  h.respond(second, result({ total: 51, pages: 5, businesses: [business('current', { name: 'Passeio atual', category: 'passeios' })], categories: categoryRows({ hospedagem: 19, passeios: 52 }) })); await settle();
  assert.equal(h.card('passeios').getAttribute('aria-pressed'), 'true'); assert.equal(h.card('passeios').querySelector('.city-category-total').textContent, '52'); assert.match(h.root.querySelector('.city-grid').textContent, /Passeio atual/);
  h.respond(first, result({ businesses: [business('stale', { name: 'Resposta antiga' })], categories: categoryRows({ passeios: 999 }) })); await settle();
  assert.equal(h.card('passeios').getAttribute('aria-pressed'), 'true'); assert.equal(h.card('passeios').querySelector('.city-category-total').textContent, '52'); assert.match(h.root.querySelector('.city-grid').textContent, /Passeio atual/); assert.doesNotMatch(h.root.querySelector('.city-grid').textContent, /Resposta antiga/); assert.equal(h.root.getAttribute('aria-busy'), 'false');
});

test('catalogue results and API errors stay literal instead of becoming markup', async () => {
  const h = harness();
  await h.initialize(result({ total: 1, pages: 1, businesses: [business('literal', { name: '<script>not executed</script>', summary: '<img src=x onerror=alert(1)>' })] }));
  const grid = h.root.querySelector('.city-grid');
  assert.match(grid.textContent, /<script>not executed<\/script>/); assert.match(grid.textContent, /<img src=x onerror=alert\(1\)>/); assert.equal(grid.querySelectorAll('script').length, 0); assert.equal(grid.querySelectorAll('img').length, 0);
  await h.card('servicos').dispatch('click');
  h.respond(h.listRequests().at(-1), { error: '<svg onload=alert(1)>' }, 503); await settle();
  assert.match(grid.textContent, /<svg onload=alert\(1\)>/); assert.equal(grid.querySelectorAll('svg').length, 0);
  assert.equal(h.root.getAttribute('aria-busy'), 'false');
});

test('open-directory cards and editing retain unverified status without inventing a conference date', async () => {
  const h = harness();
  const row = business('open', { verificationStatus: 'unverified', verifiedAt: '', sources: [{ url: 'https://pousadacasa.com.br/', title: 'Fonte pública', checkedAt: '2026-12-03' }] });
  await h.initialize(result({ total: 1, pages: 1, businesses: [row] }));
  assert.match(h.root.querySelector('.city-business-footer').textContent, /Informações a confirmar/);
  await h.button('Ver / editar').dispatch('click');
  const body = h.root.parentNode;
  const edit = body.querySelectorAll('button').find(node => node.textContent === 'Editar cadastro'); assert.ok(edit); await edit.dispatch('click');
  const editor = body.querySelector('.city-dialog'); assert.ok(editor);
  for (let index = 0; index < 4; index++) await editor.querySelectorAll('button').find(node => node.textContent === 'Continuar').dispatch('click');
  const selects = editor.querySelectorAll('select');
  assert.ok(selects.some(node => node.value === 'unverified'));
  const date = editor.querySelectorAll('input').find(node => node.type === 'date'); assert.ok(date); assert.equal(date.value, ''); assert.equal(date.disabled, true);
  const form = editor.querySelector('form'), pending = form.dispatch('submit');
  const put = h.requests.find(request => request.options.method === 'PUT'); assert.ok(put);
  const data = JSON.parse(put.options.body); assert.equal(data.verificationStatus, 'unverified'); assert.equal(data.verifiedAt, ''); assert.equal(data.publicationStatus, 'published');
  h.respond(put, data); await settle();
  for (const request of h.requests.filter(request => request !== put && !request.options.method).slice(2)) h.respond(request, request.url.endsWith('/summary') ? coverage : result({ total: 1, pages: 1, businesses: [data] }));
  await pending;
});
