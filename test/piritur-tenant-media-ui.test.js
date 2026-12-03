import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
const source = readFileSync(new URL('../public/nagabot/tenant-media.js', import.meta.url), 'utf8');
const settle = () => new Promise(resolve => setImmediate(resolve));
function harness() {
  class Node {
    constructor(tag = '') { this.tagName = tag.toUpperCase(); this.children = []; this.attributes = new Map(); this.events = new Map(); this.className = ''; this.text = ''; this.type = ''; this.value = ''; this.hidden = false; this.disabled = false; this.required = false; this.checked = false; this.files = []; this.isConnected = true; }
    get textContent() { return this.text + this.children.map(value => value.textContent).join(''); } set textContent(value) { this.text = String(value); this.children = []; } set innerHTML(_) { throw Error('Untrusted HTML'); }
    append(...values) { for (const value of values) { value.parentNode = this; this.children.push(value); } } replaceChildren(...values) { this.children = []; this.text = ''; this.append(...values); } setAttribute(key, value) { this.attributes.set(key, String(value)); } addEventListener(type, fn) { if (!this.events.has(type)) this.events.set(type, []); this.events.get(type).push(fn); }
    all() { return this.children.flatMap(value => [value, ...value.all()]); } querySelector(selector) { return this.all().find(value => selector.startsWith('.') ? value.className.split(/\s+/).includes(selector.slice(1)) : value.tagName.toLowerCase() === selector) || null; }
    dispatch(type) { return Promise.all((this.events.get(type) || []).map(fn => fn({ target: this, currentTarget: this, preventDefault() {} }))); } click() { return this.dispatch('click'); } showModal() { this.open = true; } close() { this.open = false; this.dispatch('close'); } remove() { if (this.parentNode) this.parentNode.children = this.parentNode.children.filter(value => value !== this); }
  }
  const requests = [], tasks = [], revoked = [], toasts = [], document = { createElement: tag => new Node(tag), createTextNode: value => { const node = new Node(); node.textContent = value; return node; } }, window = {};
  const api = (path, options) => new Promise((resolve, reject) => requests.push({ path, options, resolve, reject }));
  vm.runInNewContext(source, { Node, document, window, queueMicrotask: work => tasks.push(work), FileReader: class { readAsDataURL() { this.result = 'data:image/png;base64,aW1hZ2U='; this.onload(); } }, URL: { createObjectURL: () => 'blob:local-photo', revokeObjectURL: value => revoked.push(value) } });
  const view = window.PiriturMedia.create({ api, tenantId: 'a', profile: { version: 'v1', photos: [] }, canEdit: true, toast: (...args) => toasts.push(args) }); tasks.forEach(work => work());
  const button = label => { const found = view.all().find(value => value.tagName === 'BUTTON' && value.textContent === label); assert.ok(found, label); return found; };
  return { requests, view, button, revoked, toasts };
}
const state = { media: [], profileVersion: 'v1', photoCount: 0, storage: { configured: true, provider: 'memory', ephemeral: true }, limits: { maxPhotos: 12 } };
test('galeria carrega somente metadados e mantém upload desabilitado quando falta Storage', async () => {
  const h = harness(); assert.equal(h.requests.length, 1); assert.equal(h.requests[0].path, '/tenants/a/media'); assert.equal(h.requests[0].options, undefined);
  h.requests[0].resolve({ ...state, storage: { configured: false, message: 'Envio liberado após a configuração do armazenamento.' } }); await settle();
  assert.equal(h.button('Adicionar foto').disabled, true); assert.match(h.view.textContent, /configuração do armazenamento/); assert.equal(h.requests.length, 1); assert.equal(h.view.querySelector('dialog'), null);
});
test('upload é guiado, exige crédito/autorização, bloqueia envio duplo e preserva a seleção após falha', async () => {
  const h = harness(); h.requests[0].resolve(state); await settle(); await h.button('Adicionar foto').click(); const dialog = h.view.querySelector('dialog'), form = dialog.querySelector('form'), inputs = form.all().filter(value => value.tagName === 'INPUT');
  const file = inputs.find(value => value.type === 'file'), rights = inputs.find(value => value.type === 'checkbox'), attribution = inputs.find(value => value.required && value.type === 'text'); file.files = [{ name: 'foto.png', type: 'image/png', size: 200 }]; await file.dispatch('change'); await form.dispatch('submit');
  assert.equal(h.requests.length, 1); await form.dispatch('submit'); assert.equal(h.requests.length, 1); assert.match(form.textContent, /Informe o crédito/);
  attribution.value = 'Acervo fictício'; rights.checked = true; const pending = form.dispatch('submit'); await settle(); const duplicate = form.dispatch('submit'); await duplicate;
  assert.equal(h.requests.length, 2); assert.equal(h.requests[1].options.method, 'POST'); assert.equal(h.requests[1].options.data.rightsConfirmed, true); assert.equal(h.requests[1].options.data.expectedVersion, 'v1'); assert.equal(h.requests[1].options.data.base64, 'aW1hZ2U=');
  h.requests[1].reject(Error('Falha de conexão')); await pending; assert.equal(h.view.querySelector('dialog'), dialog); assert.equal(attribution.value, 'Acervo fictício'); assert.equal(file.files[0].name, 'foto.png');
  h.view.dispose(); assert.deepEqual(h.revoked, ['blob:local-photo']);
});
