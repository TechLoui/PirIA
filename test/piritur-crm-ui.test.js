import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';

const source = readFileSync(new URL('../public/nagabot/crm-prospects.js', import.meta.url), 'utf8');
const crmSource = readFileSync(new URL('../public/nagabot/crm.js', import.meta.url), 'utf8');
const settle = () => new Promise(resolve => setImmediate(resolve));
function harness({ now = '2026-12-04T01:00:00.000Z' } = {}) {
  class Node {
    constructor(tag = '') { this.tagName = tag.toUpperCase(); this.children = []; this.attributes = new Map(); this.listeners = new Map(); this.className = ''; this.value = ''; this.hidden = false; this.disabled = false; this._text = ''; this.parentNode = null; }
    get textContent() { return this._text + this.children.map(child => child.textContent).join(''); }
    set textContent(value) { this.children = []; this._text = String(value); }
    set innerHTML(_) { throw new Error('Untrusted HTML is forbidden'); }
    get classList() { const values = () => this.className.split(/\s+/).filter(Boolean); return { contains: name => values().includes(name), add: (...names) => { this.className = [...new Set([...values(), ...names])].join(' '); }, toggle: (name, enabled) => { this.className = (enabled ? [...new Set([...values(), name])] : values().filter(value => value !== name)).join(' '); } }; }
    setAttribute(name, value) { this.attributes.set(name, String(value)); }
    getAttribute(name) { return this.attributes.get(name) ?? null; }
    append(...children) { for (const child of children) { child.parentNode = this; this.children.push(child); } }
    replaceChildren(...children) { for (const child of this.children) child.parentNode = null; this.children = []; this._text = ''; this.append(...children); }
    addEventListener(type, callback) { if (!this.listeners.has(type)) this.listeners.set(type, []); this.listeners.get(type).push(callback); }
    async dispatch(type) { await Promise.all((this.listeners.get(type) || []).map(callback => callback({ target: this, preventDefault() {} }))); }
    all() { return this.children.flatMap(child => [child, ...child.all()]); }
    querySelectorAll(selector) { return this.all().filter(item => selector.startsWith('.') ? item.classList.contains(selector.slice(1)) : item.tagName.toLowerCase() === selector); }
    querySelector(selector) { return this.querySelectorAll(selector)[0] || null; }
    focus() { this.focused = true; }
    setCustomValidity(value) { this.validationMessage = value; }
  }
  const document = { createElement: tag => new Node(tag), createTextNode: text => { const node = new Node(); node.textContent = text; return node; } };
  const window = {};
  class ClockDate extends Date { constructor(...args) { super(...(args.length ? args : [now])); } static now() { return Date.parse(now); } }
  const requests = [], dialogs = [], wizards = [], toasts = [];
  let active = true, closeCount = 0;
  const api = (path, options) => new Promise((resolve, reject) => requests.push({ path, options, resolve, reject }));
  const dialog = { open(title, body, eyebrow) { dialogs.push({ title, body, eyebrow }); }, close() { closeCount++; }, guidedForm(steps, label, action) { const form = new Node('form'); form.append(...steps.map(step => step.panel)); wizards.push({ steps, label, action, form }); return form; } };
  vm.runInNewContext(source, { Node, document, window, Intl, Date: ClockDate });
  vm.runInNewContext(crmSource, { Node, document, window, Intl, Date: ClockDate });
  return { window, requests, dialogs, wizards, toasts, dialog, api, isCurrent: () => active, deactivate() { active = false; }, get closeCount() { return closeCount; }, toast: (...values) => toasts.push(values), button(root, title) { const found = root.all().find(item => item.tagName === 'BUTTON' && item.textContent === title); assert.ok(found, `button ${title} exists`); return found; } };
}
const prospect = (id, values = {}) => ({ id, name: 'Contato ' + id, personType: 'not_defined', contactName: '', email: '', phone: '', stage: 'lead', nextContactAt: '', notes: '', contactHistory: [], createdAt: '2026-12-03T12:00:00.000Z', ...values });
const payload = prospects => ({ prospects, initialImport: { available: true, count: 2, names: ['Casa e Vila Zanotto', '<script>Nome literal</script>'] }, commercialPolicy: { generalAmountCents: 6000, personAmountCents: 3000 } });

test('CRM prospects are lazy, tab changes preserve loaded data and list reads never import or bill', async () => {
  const h = harness();
  const shell = h.window.PiriturCRM.create({ profiles: [], api: h.api, dialog: h.dialog, toast: h.toast, isCurrent: h.isCurrent, addClient() {}, clearScope() {}, openBilling() {}, onSaved() {} });
  assert.equal(h.requests.length, 0);
  await h.button(shell, 'Prospecção').dispatch('click');
  assert.equal(h.requests.length, 1); assert.equal(h.requests[0].path, '/admin/crm/prospects');
  h.requests[0].resolve(payload([prospect('a')])); await settle();
  await h.button(shell, 'Retornos').dispatch('click');
  await h.button(shell, 'Clientes').dispatch('click');
  await h.button(shell, 'Prospecção').dispatch('click');
  assert.equal(h.requests.length, 1);
  assert.match(shell.textContent, /Contato a/); assert.match(shell.textContent, /R\$\s*60,00/); assert.match(shell.textContent, /R\$\s*30,00/);
});

test('initial list review is text only and import requires confirmation with one in-flight request', async () => {
  const h = harness(); const view = h.window.PiriturProspects.create(h); view.setMode('prospects');
  h.requests[0].resolve(payload([])); await settle();
  await h.button(view.element, 'Importar lista recebida').dispatch('click');
  assert.equal(h.requests.length, 1);
  const form = h.dialogs.at(-1).body;
  assert.match(form.textContent, /<script>Nome literal<\/script>/); assert.equal(form.querySelectorAll('script').length, 0);
  const first = form.dispatch('submit'), duplicate = form.dispatch('submit');
  assert.equal(h.requests.length, 2); assert.equal(h.requests[1].path, '/admin/crm/prospects/import-initial');
  assert.deepEqual(JSON.parse(JSON.stringify(h.requests[1].options.data)), { confirm: true });
  h.requests[1].resolve({ created: 2, existing: 0 }); await settle();
  assert.equal(h.requests.length, 3); assert.equal(h.requests[2].path, '/admin/crm/prospects');
  h.requests[2].resolve({ ...payload([prospect('a')]), initialImport: { available: false, count: 2, names: [] } });
  await Promise.all([first, duplicate]); assert.equal(h.closeCount, 1);
});

test('returns use the São Paulo day and exclude closed or unscheduled prospects', async () => {
  const h = harness(); const view = h.window.PiriturProspects.create(h); view.setMode('returns');
  h.requests[0].resolve(payload([prospect('due', { nextContactAt: '2026-12-03T18:00' }), prospect('tomorrow', { nextContactAt: '2026-12-04T09:00' }), prospect('closed', { nextContactAt: '2026-12-03T12:00', stage: 'won' }), prospect('no-date')])); await settle();
  assert.match(view.element.textContent, /Contato due/); assert.match(view.element.textContent, /Contato tomorrow/); assert.doesNotMatch(view.element.textContent, /Contato closed|Contato no-date/);
  const filter = view.element.querySelectorAll('select').find(control => control.children.some(option => option.textContent === 'Hoje e atrasados'));
  filter.value = 'due'; await filter.dispatch('change');
  assert.match(view.element.textContent, /Contato due/); assert.doesNotMatch(view.element.textContent, /Contato tomorrow/);
});

test('contact actions send only the reviewed note, outcome and local schedule; history remains literal', async () => {
  const h = harness(); const view = h.window.PiriturProspects.create(h); view.setMode('prospects');
  const record = prospect('a', { contactHistory: [{ id: 'h1', outcome: 'contacted', note: '<img src=x onerror=alert(1)>', at: '2026-12-03T12:00:00.000Z', nextContactAt: '2026-12-05T14:30' }] });
  h.requests[0].resolve(payload([record])); await settle();
  const opening = h.button(view.element, 'Detalhes').dispatch('click');
  assert.equal(h.requests[1].path, '/admin/crm/prospects/a');
  h.requests[1].resolve({ prospect: record }); await opening;
  assert.match(h.dialogs.at(-1).body.textContent, /<img src=x onerror=alert\(1\)>/); assert.equal(h.dialogs.at(-1).body.querySelectorAll('img').length, 0);
  assert.match(h.dialogs.at(-1).body.textContent, /Retorno combinado: 05\/12\/2026 às 14:30 · São Paulo/);
  await h.button(h.dialogs.at(-1).body, 'Registrar contato').dispatch('click');
  const wizard = h.wizards.at(-1), note = wizard.form.querySelector('textarea'), schedule = wizard.form.querySelector('input'), outcome = wizard.form.querySelector('select');
  note.value = 'Retornar após o almoço.'; outcome.value = 'rescheduled'; schedule.value = '2026-12-08T14:30'; await note.dispatch('input');
  const action = wizard.action(); assert.equal(h.requests.length, 3);
  assert.deepEqual(JSON.parse(JSON.stringify(h.requests[2].options.data)), { outcome: 'rescheduled', note: 'Retornar após o almoço.', nextContactAt: '2026-12-08T14:30' });
  h.deactivate(); h.requests[2].resolve({ prospect: record }); await action;
  assert.equal(h.closeCount, 1); assert.equal(h.requests.length, 3); assert.equal(h.toasts.length, 0);
});

test('prospect registration is guided, commercial read-only fields never enter its payload', async () => {
  const h = harness(); const view = h.window.PiriturProspects.create(h); view.setMode('prospects');
  h.requests[0].resolve(payload([])); await settle();
  await h.button(view.element, 'Novo contato').dispatch('click');
  const wizard = h.wizards.at(-1); assert.equal(wizard.steps.length, 3);
  const input = wizard.form.querySelector('input'); input.value = 'Novo contato'; await input.dispatch('input');
  assert.match(wizard.steps[2].panel.textContent, /Novo contato/);
  const action = wizard.action();
  const keys = Object.keys(h.requests[1].options.data).sort();
  assert.deepEqual(keys, ['contactName', 'email', 'name', 'nextContactAt', 'notes', 'personType', 'phone', 'stage'].sort());
  assert.equal(h.requests[1].path, '/admin/crm/prospects'); assert.equal(h.requests[1].options.method, 'POST');
  h.requests[1].resolve({ prospect: prospect('new') }); await settle(); h.requests[2].resolve(payload([prospect('new')])); await action;
});

test('full history loads only on a guarded explicit click and stale responses cannot open a dialog', async () => {
  const h = harness(); const view = h.window.PiriturProspects.create(h); view.setMode('prospects');
  h.requests[0].resolve(payload([prospect('a', { nextContactAt: '2026-12-08T14:30', contactHistoryCount: 100 })])); await settle();
  assert.equal(h.requests.length, 1);
  const details = h.button(view.element, 'Detalhes');
  const opening = details.dispatch('click'), duplicate = details.dispatch('click');
  assert.equal(h.requests.length, 2); assert.equal(details.disabled, true);
  view.setMode('returns');
  h.requests[1].resolve({ prospect: prospect('a') }); await Promise.all([opening, duplicate]);
  assert.equal(h.dialogs.length, 0); assert.equal(details.disabled, false);
});

test('client cards keep the summary compact while contact details and combined filters remain functional', async () => {
  const h = harness(), profiles = [
    { tenantId: 'a', tenantName: 'Pousada Aurora', legalName: 'Aurora Hotelaria', personType: 'pj', contactName: 'Ana', email: 'ana@example.test', phone: '5562999990000', stage: 'active', partnerStatus: 'active', nextContactDate: '2026-12-02', paymentMethod: 'pix', commercialTerms: { amountCents: 6000, reviewDate: '2027-12-01' } },
    { tenantId: 'b', tenantName: 'Guia do Cerrado', personType: 'pf', stage: 'lead', partnerStatus: 'inactive' },
  ];
  const shell = h.window.PiriturCRM.create({ profiles, api: h.api, dialog: h.dialog, toast: h.toast, isCurrent: h.isCurrent, addClient() {}, clearScope() {}, openBilling() {}, onSaved() {} });
  assert.equal(h.requests.length, 0);
  const details = shell.querySelector('.crm-client-details');
  assert.equal(details.attributes.has('open'), false);
  assert.match(details.textContent, /ana@example.test/); assert.match(details.textContent, /Pix/); assert.match(details.textContent, /2027/);
  assert.match(shell.querySelector('.crm-contact-brief').textContent, /Ana/);
  const filter = shell.querySelectorAll('select').find(node => node.children.some(option => option.value === 'pf'));
  filter.value = 'pf'; await filter.dispatch('change');
  assert.equal(shell.querySelectorAll('.crm-client-card').length, 1); assert.match(shell.querySelector('.crm-client-card').textContent, /Guia do Cerrado/);
  assert.match(shell.querySelector('.crm-extra-filters').textContent, /1 ativo/);
  await h.button(shell, 'Limpar filtros').dispatch('click');
  assert.equal(shell.querySelectorAll('.crm-client-card').length, 2); assert.match(shell.querySelector('.crm-extra-filters').querySelector('summary').textContent, /^Mais filtros$/);
  assert.equal(h.requests.length, 0);
});
