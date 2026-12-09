import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';

const source = readFileSync(new URL('../public/nagabot/ambassadors.js', import.meta.url), 'utf8');
const settle = () => new Promise(resolve => setImmediate(resolve));
const ambassador = (overrides = {}) => ({ id: 'author-one', name: 'Embaixador de teste', phone: '5562999990000', active: true, revision: 1, ...overrides });
const contribution = (overrides = {}) => ({ id: 'contribution-one', authorName: 'Embaixador de teste', title: 'Informação local de teste', content: 'Conteúdo recebido para conferência.', source: 'Fonte fornecida pelo colaborador', validUntil: '2099-12-31', status: 'pending', revision: 4, submittedAt: '2026-12-09T14:00:00.000Z', ...overrides });
const state = (overrides = {}) => ({ ambassadors: [ambassador()], contributions: [contribution()], ...overrides });

function harness() {
  let document;
  class Node {
    constructor(tag = '') {
      this.tagName = tag.toUpperCase(); this.children = []; this.attributes = new Map(); this.listeners = new Map(); this.className = ''; this.value = ''; this.name = ''; this.type = ''; this.hidden = false; this.disabled = false; this.required = false; this.readOnly = false; this.maxLength = 0; this.rows = 0; this.autocomplete = ''; this.inputMode = ''; this.dataset = {}; this._text = ''; this.parentNode = null;
    }
    get textContent() { return this._text + this.children.map(child => child.textContent).join(''); }
    set textContent(value) { this.replaceChildren(); this._text = String(value); }
    set innerHTML(_) { throw Error('Server content must be rendered as text'); }
    get isConnected() { return this === document.body || Boolean(this.parentNode?.isConnected); }
    get childElementCount() { return this.children.filter(child => child.tagName).length; }
    get classList() { return { contains: name => this.className.split(/\s+/).includes(name) }; }
    setAttribute(name, value) { this.attributes.set(name, String(value)); if (name.startsWith('data-')) this.dataset[name.slice(5).replace(/-([a-z])/g, (_, char) => char.toUpperCase())] = String(value); }
    getAttribute(name) { return this.attributes.get(name) ?? null; }
    removeAttribute(name) { this.attributes.delete(name); }
    append(...children) { for (const child of children) { child.parentNode = this; this.children.push(child); } }
    replaceChildren(...children) { for (const child of this.children) child.parentNode = null; this.children = []; this._text = ''; this.append(...children); }
    addEventListener(name, callback) { const callbacks = this.listeners.get(name) || []; callbacks.push(callback); this.listeners.set(name, callbacks); }
    dispatch(name) { return Promise.all((this.listeners.get(name) || []).map(callback => callback({ currentTarget: this, target: this, preventDefault() {} }))); }
    all() { return this.children.flatMap(child => [child, ...child.all()]); }
    querySelectorAll(selector) { return this.all().filter(child => selector.startsWith('.') ? child.classList.contains(selector.slice(1)) : child.tagName.toLowerCase() === selector); }
    querySelector(selector) { return this.querySelectorAll(selector)[0] || null; }
    focus() { this.focused = true; }
    reportValidity() { return true; }
  }
  document = { createElement: tag => new Node(tag), createTextNode: value => { const node = new Node(); node.textContent = value; return node; } };
  document.body = new Node('body');
  const host = new Node('dialog'); document.body.append(host);
  const requests = [], dialogs = [], toasts = []; let active = true, closed = 0;
  const api = (path, options) => new Promise((resolve, reject) => requests.push({ path, options, resolve, reject }));
  const dialog = { open(title, body, eyebrow) { host.replaceChildren(body); dialogs.push({ title, body, eyebrow }); }, close() { closed++; host.replaceChildren(); } };
  const window = {};
  vm.runInNewContext(source, { window, document, Node, Date, Intl });
  const view = window.PiriaAmbassadors.create({ api, dialog, toast: (...values) => toasts.push(values), isCurrent: () => active }); document.body.append(view);
  const button = (root, label) => { const found = root.querySelectorAll('button').find(child => child.textContent === label); assert.ok(found, 'Button exists: ' + label); return found; };
  const control = (root, name) => { const found = root.all().find(child => child.name === name); assert.ok(found, 'Control exists: ' + name); return found; };
  return { view, host, requests, dialogs, toasts, button, control, deactivate() { active = false; }, close: () => dialog.close(), get closed() { return closed; } };
}

async function loaded(value = state()) { const h = harness(); h.requests[0].resolve(value); await settle(); return h; }
async function openReview(h) { await h.button(h.view, 'Conferir contribuição').dispatch('click'); return h.dialogs.at(-1).body; }
async function finishWrite(h, requestIndex, response, refreshed = state()) { h.requests[requestIndex].resolve(response); await settle(); assert.equal(h.requests[requestIndex + 1].path, '/admin/ambassadors'); h.requests[requestIndex + 1].resolve(refreshed); }

test('one read loads access and review lists, preserves the mode notice and renders untrusted content as text', async () => {
  const literal = '<img src=x onerror=alert(1)>';
  const h = await loaded(state({ ambassadors: [ambassador({ name: literal })], contributions: [contribution({ title: literal, content: literal, source: literal })] }));
  assert.equal(h.requests.length, 1); assert.equal(h.requests[0].path, '/admin/ambassadors'); assert.equal(h.requests[0].options, undefined);
  assert.match(h.view.textContent, /Conversa normal não alimenta a base\. Só envios confirmados seguem à revisão\./);
  assert.ok(h.view.textContent.includes(literal)); assert.equal(h.view.querySelectorAll('img').length, 0);
  const detail = await openReview(h); assert.ok(detail.textContent.includes(literal)); assert.equal(detail.querySelectorAll('img').length, 0);
  assert.match(detail.textContent, /31\/12\/2099/); assert.doesNotMatch(detail.textContent, /30\/12\/2099/);
});

test('authorizing requires the explicit form submission and duplicate clicks make one write', async () => {
  const h = await loaded(state({ ambassadors: [], contributions: [] }));
  await h.button(h.view, 'Autorizar embaixador').dispatch('click'); const form = h.dialogs.at(-1).body;
  assert.equal(h.requests.length, 1); h.control(form, 'name').value = '  Pessoa de teste  '; h.control(form, 'phone').value = '+55 62 99999-0000';
  const saving = form.dispatch('submit'), duplicate = form.dispatch('submit');
  assert.equal(h.requests.length, 2); assert.equal(h.requests[1].options.method, 'POST');
  assert.deepEqual(JSON.parse(JSON.stringify(h.requests[1].options.data)), { name: 'Pessoa de teste', phone: '+55 62 99999-0000', active: true });
  assert.equal(h.button(form, 'Autorizar embaixador').disabled, true);
  await finishWrite(h, 1, { ambassador: ambassador() }); await Promise.all([saving, duplicate]);
  assert.equal(h.closed, 1); assert.deepEqual(h.toasts, [['Embaixador autorizado.']]);
});

test('revocation is confirmed separately and carries the unchanged identity and expected revision', async () => {
  const h = await loaded(); await h.button(h.view, 'Revogar acesso').dispatch('click');
  assert.equal(h.requests.length, 1); await h.button(h.dialogs.at(-1).body, 'Voltar').dispatch('click'); assert.equal(h.requests.length, 1);
  await h.button(h.view, 'Revogar acesso').dispatch('click'); const body = h.dialogs.at(-1).body;
  const saving = h.button(body, 'Confirmar revogação').dispatch('click'), duplicate = h.button(body, 'Confirmar revogação').dispatch('click');
  assert.equal(h.requests.length, 2); assert.deepEqual(JSON.parse(JSON.stringify(h.requests[1].options.data)), { id: 'author-one', name: 'Embaixador de teste', phone: '5562999990000', active: false, expectedRevision: 1 });
  await finishWrite(h, 1, { ambassador: ambassador({ active: false }) }, state({ ambassadors: [ambassador({ active: false, revision: 2 })] })); await Promise.all([saving, duplicate]);
  assert.match(h.view.textContent, /Revogado/); assert.ok(h.button(h.view, 'Reautorizar'));
});

test('editing retains the phone identity and string revision while failures preserve the entered name', async () => {
  const h = await loaded(state({ ambassadors: [ambassador({ revision: 'opaque-revision-a' })] })); await h.button(h.view, 'Editar').dispatch('click'); const form = h.dialogs.at(-1).body;
  assert.equal(h.control(form, 'phone').readOnly, true); h.control(form, 'name').value = 'Nome corrigido';
  const saving = form.dispatch('submit'); assert.equal(h.requests[1].options.data.expectedRevision, 'opaque-revision-a');
  h.requests[1].reject(Error('Conexão indisponível.')); await saving;
  assert.equal(h.control(form, 'name').value, 'Nome corrigido'); assert.match(form.textContent, /Conexão indisponível/); assert.equal(h.closed, 0); assert.equal(h.toasts.length, 0);
});

test('rejection requires a note and sends exactly one decision tied to the displayed revision', async () => {
  const h = await loaded(), body = await openReview(h); await h.button(body, 'Rejeitar contribuição').dispatch('click');
  assert.equal(h.requests.length, 1); assert.match(body.textContent, /Explique o motivo/); assert.equal(h.control(body, 'note').getAttribute('aria-invalid'), 'true');
  h.control(body, 'note').value = '  Confirmar a fonte e corrigir o conteúdo.  ';
  const saving = h.button(body, 'Rejeitar contribuição').dispatch('click'), duplicate = h.button(body, 'Aprovar contribuição').dispatch('click');
  assert.equal(h.requests.length, 2); assert.equal(h.requests[1].path, '/admin/ambassadors/contributions/contribution-one/review');
  assert.deepEqual(JSON.parse(JSON.stringify(h.requests[1].options.data)), { decision: 'rejected', note: 'Confirmar a fonte e corrigir o conteúdo.', expectedRevision: 4 });
  await finishWrite(h, 1, { contribution: contribution({ status: 'rejected' }) }, state({ contributions: [contribution({ status: 'rejected', revision: 5 })] })); await Promise.all([saving, duplicate]);
  assert.deepEqual(h.toasts, [['Contribuição rejeitada.']]); assert.match(h.view.textContent, /Tudo conferido por aqui/);
});

test('expired, missing and invalid dates or missing sources cannot be approved even after forced activation', async () => {
  for (const overrides of [{ validUntil: '2000-01-01' }, { validUntil: '' }, { validUntil: '2099-02-31' }, { validUntil: '2000-01-01T12:00:00.000Z' }, { source: '' }]) {
    const h = await loaded(state({ contributions: [contribution(overrides)] })), body = await openReview(h), approve = h.button(body, 'Aprovar contribuição');
    assert.equal(approve.disabled, true); approve.disabled = false; await approve.dispatch('click'); assert.equal(h.requests.length, 1); assert.equal(h.toasts.length, 0);
  }
});

test('future ISO validity and opaque revisions are accepted, and a conflict prevents resubmitting stale approval', async () => {
  const h = await loaded(state({ contributions: [contribution({ validUntil: '2099-12-31T23:59:59.000Z', revision: 'revision-v1' })] })), body = await openReview(h);
  assert.equal(h.button(body, 'Aprovar contribuição').disabled, false); const saving = h.button(body, 'Aprovar contribuição').dispatch('click');
  assert.equal(h.requests[1].options.data.expectedRevision, 'revision-v1'); h.requests[1].reject(Object.assign(Error('Conflito'), { status: 409 })); await saving;
  assert.match(body.textContent, /mudou em outra sessão/); assert.equal(h.closed, 0); assert.equal(h.toasts.length, 0);
  await h.button(body, 'Aprovar contribuição').dispatch('click'); assert.equal(h.requests.length, 2);
});

test('a contribution remains valid through its stated calendar day in Sao Paulo', async () => {
  const parts = new Intl.DateTimeFormat('en-US', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date());
  const part = type => parts.find(value => value.type === type).value;
  const today = part('year') + '-' + part('month') + '-' + part('day');
  const h = await loaded(state({ contributions: [contribution({ validUntil: today, revision: 'same-day-revision' })] })), body = await openReview(h);
  assert.equal(h.button(body, 'Aprovar contribuição').disabled, false); assert.equal(h.requests.length, 1);
});

test('history shows full decision as text and has no approval or rejection controls', async () => {
  const h = await loaded(state({ contributions: [contribution({ status: 'approved', reviewNote: '<script>literal</script>', reviewedBy: 'admin-one', reviewedAt: '2026-12-09T15:00:00.000Z' })] }));
  await h.button(h.view, 'Histórico1').dispatch('click'); await h.button(h.view, 'Ver decisão').dispatch('click'); const body = h.dialogs.at(-1).body;
  assert.match(body.textContent, /admin-one/); assert.match(body.textContent, /<script>literal<\/script>/); assert.equal(body.querySelectorAll('script').length, 0);
  assert.equal(body.querySelectorAll('button').length, 1); assert.equal(h.requests.length, 1);
});

test('leaving the page, closing the dialog or disposing ignores late writes without changing another view', async () => {
  for (const action of ['navigate', 'close', 'dispose']) {
    const h = await loaded(), body = await openReview(h), saving = h.button(body, 'Aprovar contribuição').dispatch('click');
    if (action === 'navigate') h.deactivate(); if (action === 'close') h.close(); if (action === 'dispose') h.view.dispose();
    const closed = h.closed, before = h.view.textContent; h.requests[1].resolve({ contribution: contribution({ status: 'approved' }) }); await saving;
    assert.equal(h.closed, closed); assert.equal(h.toasts.length, 0); assert.equal(h.requests.length, 2); assert.equal(h.view.textContent, before);
    await h.button(body, 'Aprovar contribuição').dispatch('click'); assert.equal(h.requests.length, 2);
  }
});

test('load failures have an explicit retry, and disposal ignores late initial reads', async () => {
  const h = harness(); h.requests[0].reject(Error('Falha de leitura.')); await settle();
  assert.match(h.view.textContent, /Falha de leitura/); assert.match(h.view.textContent, /Lista indisponível/); assert.doesNotMatch(h.view.textContent, /Carregando/);
  const retry = h.button(h.view, 'Tentar novamente').dispatch('click'); h.requests[1].resolve(state()); await retry; assert.ok(h.button(h.view, 'Conferir contribuição'));
  const late = harness(), before = late.view.textContent; late.view.dispose(); late.requests[0].resolve(state()); await settle(); assert.equal(late.view.textContent, before);
});
