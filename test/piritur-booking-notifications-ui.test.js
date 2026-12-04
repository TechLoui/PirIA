import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';

const source = readFileSync(new URL('../public/nagabot/booking-notifications.js', import.meta.url), 'utf8');
const settle = () => new Promise(resolve => setImmediate(resolve));
const template = 'Olá, {nome}! Sua reserva na {pousada} está confirmada.\n\nReserva: {codigo_reserva}\nEntrada: {entrada}\nSaída: {saida}\nAcomodação: {acomodacao}\n\nEsperamos você!';
const state = (overrides = {}) => ({ settings: { enabled: false, template, version: 'version-a' }, readiness: { sourceConfigured: false, whatsappConnected: true, reason: 'Contrato externo pendente.' }, notifications: [], ...overrides });

function harness({ canEdit = true } = {}) {
  class Node {
    constructor(tag = '') { this.tagName = tag.toUpperCase(); this.children = []; this.listeners = new Map(); this.attributes = new Map(); this.className = ''; this.value = ''; this.checked = false; this.disabled = false; this.hidden = false; this.maxLength = 0; this.isConnected = true; this._text = ''; this.parentNode = null; }
    get textContent() { return this._text + this.children.map(child => child.textContent).join(''); }
    set textContent(value) { this.children = []; this._text = String(value); }
    set innerHTML(_) { throw Error('Untrusted HTML is forbidden'); }
    get classList() { return { contains: name => this.className.split(/\s+/).includes(name) }; }
    setAttribute(name, value) { this.attributes.set(name, String(value)); }
    getAttribute(name) { return this.attributes.get(name); }
    append(...children) { for (const child of children) { child.parentNode = this; this.children.push(child); } }
    replaceChildren(...children) { this.children = []; this._text = ''; this.append(...children); }
    addEventListener(name, fn, options = {}) { const listeners = this.listeners.get(name) || []; listeners.push({ fn, once: options.once }); this.listeners.set(name, listeners); }
    async dispatch(name) { const entries = this.listeners.get(name) || []; this.listeners.set(name, entries.filter(row => !row.once)); await Promise.all(entries.map(row => row.fn({ currentTarget: this, target: this, preventDefault() {} }))); }
    all() { return this.children.flatMap(child => [child, ...child.all()]); }
    querySelectorAll(selector) { return this.all().filter(child => selector.startsWith('.') ? child.classList.contains(selector.slice(1)) : child.tagName.toLowerCase() === selector); }
    querySelector(selector) { return this.querySelectorAll(selector)[0] || null; }
    focus() { this.focused = true; }
    setSelectionRange(start, end) { this.selectionStart = start; this.selectionEnd = end; }
  }
  const host = new Node('dialog'), dialogs = [], requests = [], toasts = [];
  let active = true, closed = 0;
  const document = { createElement: tag => new Node(tag), createTextNode: text => { const node = new Node(); node.textContent = text; return node; }, getElementById: id => id === 'editor-dialog' ? host : null };
  const api = (path, options) => new Promise((resolve, reject) => requests.push({ path, options, resolve, reject }));
  const dialog = { open(title, body, eyebrow) { dialogs.push({ title, body, eyebrow }); }, close() { closed++; const body = dialogs.at(-1)?.body; if (body) body.isConnected = false; host.dispatch('close'); } };
  const window = {};
  vm.runInNewContext(source, { Node, document, window, Date, Intl });
  const tenant = { id: 'tenant-a', name: 'Empresa de teste' };
  const view = window.PiriturBookingNotifications.create({ api, tenant, canEdit, isCurrent: () => active, dialog, toast: (...values) => toasts.push(values) });
  function button(root, label) { const result = root.querySelectorAll('button').find(row => row.textContent === label); assert.ok(result, 'button exists: ' + label); return result; }
  return { view, tenant, host, dialogs, requests, toasts, button, deactivate() { active = false; }, close() { dialog.close(); }, get closed() { return closed; } };
}

async function loaded(options, value = state()) { const h = harness(options); h.requests[0].resolve(value); await settle(); return h; }
async function editor(h) { await h.button(h.view, 'Personalizar mensagem').dispatch('click'); return h.dialogs.at(-1).body; }

test('template opens from one cached GET, previews fictitious data locally and writes only on explicit second step', async () => {
  const h = await loaded();
  assert.equal(h.requests[0].path, '/tenants/tenant-a/workspace/booking-notifications');
  assert.match(h.view.textContent, /Origem Artax pendente/);
  assert.doesNotMatch(h.view.textContent, /Envio automático habilitado/);
  assert.equal(h.view.querySelectorAll('ul').length, 0);
  const form = await editor(h);
  assert.equal(h.requests.length, 1);
  assert.match(form.querySelector('.bn-progress').textContent, /1Mensagem2Prévia/);
  assert.equal(form.querySelector('.bn-template').maxLength, 1800);
  await form.dispatch('submit');
  assert.equal(h.requests.length, 1);
  assert.equal(form.querySelector('.bn-preview-step').hidden, false);
  assert.match(form.querySelector('.bn-preview').textContent, /EXEMPLO.*Não enviada.*Marina.*EXEMPLO-123/s);
  assert.match(form.querySelector('.bn-preview').textContent, /Empresa de teste/);
  assert.doesNotMatch(form.querySelector('.bn-preview').textContent, /Pousada do Cerrado/);
  const enabled = form.querySelector('input');
  assert.equal(enabled.disabled, true);
  enabled.checked = true; // Even a forced DOM change cannot bypass readiness.
  const saving = form.dispatch('submit'), duplicate = form.dispatch('submit');
  assert.equal(h.requests.length, 2);
  assert.equal(h.requests[1].options.method, 'PUT');
  assert.deepEqual(JSON.parse(JSON.stringify(h.requests[1].options.data)), { template, expectedVersion: 'version-a', enabled: false });
  h.requests[1].resolve(state({ settings: { enabled: false, template, version: 'version-b' } }));
  await Promise.all([saving, duplicate]);
  assert.equal(h.closed, 1);
  assert.match(h.toasts[0][0], /ativação aguarda/);
  assert.equal(h.requests.length, 2);
  h.view.dispose();
});

test('chips replace the caret selection and validation keeps missing, unknown and oversized placeholders local', async () => {
  const h = await loaded(), form = await editor(h), field = form.querySelector('textarea');
  field.value = 'Olá NOME. {codigo_reserva} / {entrada} / {saida}'; field.setSelectionRange(4, 8);
  await h.button(form, 'Nome do hóspede').dispatch('click');
  assert.equal(field.value, 'Olá {nome}. {codigo_reserva} / {entrada} / {saida}');
  assert.equal(field.selectionStart, 10);
  field.value = 'Mensagem sem reserva'; await form.dispatch('submit');
  assert.match(form.querySelector('.bn-error').textContent, /campos obrigatórios/);
  field.value = template + '\n{telefone}'; await form.dispatch('submit');
  assert.match(form.querySelector('.bn-error').textContent, /campos disponíveis/);
  field.value = template + '{nome'; await form.dispatch('submit');
  assert.match(form.querySelector('.bn-error').textContent, /campos disponíveis/);
  field.value = template + 'x'.repeat(1800); await form.dispatch('submit');
  assert.match(form.querySelector('.bn-error').textContent, /1.800/);
  assert.equal(h.requests.length, 1);
  h.view.dispose();
});

test('switching steps resets the scroll area so the preview example and message heading open at the top', async () => {
  const h = await loaded(), form = await editor(h), scroll = form.querySelector('.bn-scroll');
  scroll.scrollTop = 310;
  await form.dispatch('submit');
  assert.equal(form.querySelector('.bn-preview-step').hidden, false);
  assert.equal(scroll.scrollTop, 0);
  assert.match(form.querySelector('.bn-preview').textContent, /EXEMPLO.*Não enviada/);
  scroll.scrollTop = 240;
  await h.button(form, 'Voltar').dispatch('click');
  assert.equal(form.querySelector('.bn-message-step').hidden, false);
  assert.equal(scroll.scrollTop, 0);
  assert.equal(h.requests.length, 1);
  h.view.dispose();
});

test('failed saves and CAS conflicts preserve the draft and baseline without refetching or mutation elsewhere', async () => {
  const h = await loaded(), originalTenant = JSON.stringify(h.tenant), form = await editor(h), field = form.querySelector('textarea');
  field.value = template + '\nUma boa viagem!'; await field.dispatch('input'); await form.dispatch('submit');
  const saving = form.dispatch('submit'); h.requests[1].reject(Error('Conexão indisponível.')); await saving;
  assert.equal(field.value, template + '\nUma boa viagem!');
  assert.match(form.querySelector('.bn-error').textContent, /Conexão indisponível/);
  assert.equal(h.closed, 0); assert.equal(h.toasts.length, 0); assert.equal(form.querySelector('button').disabled, false);
  const retry = form.dispatch('submit');
  assert.equal(h.requests[2].options.data.expectedVersion, 'version-a');
  h.requests[2].reject(Object.assign(Error('Conflict'), { status: 409 })); await retry;
  assert.match(form.querySelector('.bn-error').textContent, /mudou em outra sessão/);
  assert.equal(field.value, template + '\nUma boa viagem!');
  assert.equal(h.requests.filter(row => !row.options).length, 1);
  assert.equal(JSON.stringify(h.tenant), originalTenant);
  assert.ok(h.requests.every(row => row.path === '/tenants/tenant-a/workspace/booking-notifications'));
  h.view.dispose();
});

test('unconfirmed responses cannot close the editor or claim that a template was saved', async () => {
  const h = await loaded(), form = await editor(h);
  await form.dispatch('submit'); const saving = form.dispatch('submit');
  h.requests[1].resolve(state()); await saving;
  assert.match(form.querySelector('.bn-error').textContent, /confirmar o salvamento/);
  assert.equal(h.closed, 0); assert.equal(h.toasts.length, 0);
  h.view.dispose();
});

test('view-only users see compact masked history and have no write action, with server content rendered as text', async () => {
  const h = await loaded({ canEdit: false }, state({ settings: { enabled: true, template, version: '' }, notifications: [{ id: 'a', bookingCode: '<script>literal</script>', status: 'sent', phoneMasked: '+55 •• •••••-1234', createdAt: '2026-12-04T15:00:00Z' }, { id: 'b', bookingCode: 'B', status: 'failed', phoneMasked: '+5562999999999', lastError: 'secret-token' }] }));
  assert.match(h.view.textContent, /Origem Artax pendente/); assert.doesNotMatch(h.view.textContent, /Envio automático habilitado/);
  assert.match(h.view.textContent, /<script>literal<\/script>/); assert.equal(h.view.querySelectorAll('script').length, 0);
  assert.match(h.view.textContent, /•••••-1234/); assert.doesNotMatch(h.view.textContent, /5562999999999|secret-token/);
  assert.equal(h.view.querySelectorAll('button').length, 0);
  h.view.open(); assert.equal(h.dialogs.length, 0); assert.equal(h.requests.length, 1);
  h.view.dispose();
});

test('tenant changes, closed dialogs and disposal ignore late async work without closing another dialog or showing a toast', async () => {
  for (const stale of ['tenant', 'closed', 'disposed']) {
    const h = await loaded(), form = await editor(h); await form.dispatch('submit'); const saving = form.dispatch('submit');
    const textBefore = h.view.textContent;
    if (stale === 'tenant') { h.tenant.id = 'tenant-b'; h.deactivate(); }
    if (stale === 'closed') h.close();
    if (stale === 'disposed') h.view.dispose();
    const closedBefore = h.closed;
    h.requests[1].resolve(state({ settings: { enabled: false, template: template + ' alterada', version: 'version-b' } })); await saving;
    assert.equal(h.view.textContent, textBefore); assert.equal(h.closed, closedBefore); assert.equal(h.toasts.length, 0);
    assert.equal(h.requests[1].path, '/tenants/tenant-a/workspace/booking-notifications');
    await form.dispatch('submit'); assert.equal(h.requests.length, 2); h.view.dispose();
  }
  const h = harness(); const initial = h.view.textContent; h.view.dispose(); h.requests[0].resolve(state()); await settle();
  assert.equal(h.view.textContent, initial); assert.equal(h.toasts.length, 0);
});

test('cancelling and reopening uses cached data, while explicit refresh can recover a load failure', async () => {
  const h = harness(); h.requests[0].reject(Error('Falha na leitura.')); await settle();
  assert.match(h.view.textContent, /Falha na leitura/);
  const retry = h.button(h.view, 'Tentar novamente').dispatch('click'); h.requests[1].resolve(state()); await retry;
  const form = await editor(h); form.querySelector('textarea').value = 'rascunho'; await h.button(form, 'Cancelar').dispatch('click');
  const reopened = await editor(h); assert.equal(reopened.querySelector('textarea').value, template); assert.equal(h.requests.length, 2);
  h.view.dispose();
});

test('configured source allows an explicit activation update with the same version contract', async () => {
  const readiness = { sourceConfigured: true, whatsappConnected: true };
  const h = await loaded({}, state({ readiness })), form = await editor(h);
  await form.dispatch('submit'); const enabled = form.querySelector('input'); assert.equal(enabled.disabled, false); enabled.checked = true;
  const saving = form.dispatch('submit'); assert.equal(h.requests[1].options.data.enabled, true);
  h.requests[1].resolve(state({ readiness, settings: { template, enabled: true, version: 'version-b' } })); await saving;
  assert.match(h.view.textContent, /Envio automático habilitado/); assert.equal(h.closed, 1); h.view.dispose();
});
