import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import { createPlatformDashboardService } from '../src/nagabot/platform-dashboard.js';

const now = () => Date.parse('2026-12-20T12:00:00.000Z');
const period = { from: '2026-12-01', to: '2026-12-03' };
const boleto = (patch = {}) => ({ id: 'local-1', tenantId: 'a', provider: 'ipag', environment: 'production', status: 'paid', amountCents: 6000, dueDate: '2026-12-10', updatedAt: '2026-12-15T12:00:00.000Z', result: { externalId: '10001', paymentUrl: 'PRIVATE-URL' }, sealedCustomer: 'PRIVATE-CUSTOMER', reconciliation: { paymentConfirmed: true, statusCode: 8, capturedAmountCents: 6000, firstPaymentConfirmedAt: '2026-12-03T01:00:00.000Z', at: '2026-12-15T12:00:00.000Z' }, ...patch });
function fixture({ rows = [], invoices = [] } = {}) {
  const reads = [], users = new Map([['root', { uid: 'root', status: 'active', platformRole: 'superadmin' }], ['operator', { uid: 'operator', status: 'active', memberships: { a: 'admin' } }]]);
  const clients = [{ id: 'a', name: 'Cliente A', status: 'active' }, { id: 'b', name: 'Cliente B', status: 'active' }];
  const repository = { getUser: async uid => users.get(uid), listTenants: async () => clients, getTenant: async id => clients.find(value => value.id === id), listPlatformSubscriptions: async () => [], getPlatformSubscription: async () => null, listPlatformBillingEvents: async () => invoices, listBusinesses: async () => [],
    listPlatformBoletos: async options => { reads.push(options); return structuredClone(rows); } };
  return { repository, reads, users, service: createPlatformDashboardService({ repository, now }) };
}

test('boletos têm métricas separadas e usam primeira conferência em São Paulo, não lastSync', async () => {
  const f = fixture({ rows: [boleto(), boleto({ id: 'pending', result: { externalId: '10002' }, status: 'pending', amountCents: 3000, dueDate: '2026-12-02', reconciliation: null }), boleto({ id: 'outside', result: { externalId: '10003' }, status: 'pending', dueDate: '2027-01-01', reconciliation: null })] });
  const data = await f.service.getAdmin('root', period);
  assert.deepEqual(data.boletoSummary, { available: true, issued: 2, pendingCount: 1, pendingAmountCents: 3000, confirmedCount: 1, confirmedAmountCents: 6000, observationBasis: 'first_confirmation' });
  assert.equal(data.clients[0].boletoSummary.confirmedAmountCents, 6000); assert.equal(data.clients[1].boletoSummary.confirmedAmountCents, 0);
  assert.equal(data.metrics.receivedAmount, 0); assert.equal(data.metrics.openAmount, 0); assert.equal(data.series.reduce((sum, row) => sum + row.receivedAmount, 0), 0);
  assert.ok(data.coverage.notes.some(note => note.includes('não representa a data bancária'))); assert.doesNotMatch(JSON.stringify(data), /PRIVATE/);
  assert.equal((await f.service.getAdmin('root', { from: '2026-12-02', to: '2026-12-02' })).boletoSummary.confirmedCount, 1);
  assert.equal((await f.service.getAdmin('root', { from: '2026-12-03', to: '2026-12-03' })).boletoSummary.confirmedCount, 0);
});

test('sandbox, cancelamento, disputa, captura parcial e data ausente não geram valores confirmados', async () => {
  const variants = [boleto({ environment: 'sandbox' }), boleto({ status: 'cancelled' }), boleto({ status: 'disputed' }), boleto({ status: 'requires_review' }), boleto({ amountCents: 60.5 }), boleto({ reconciliation: { paymentConfirmed: true, statusCode: 8, capturedAmountCents: 3000, firstPaymentConfirmedAt: '2026-12-02T12:00:00.000Z' } }), boleto({ reconciliation: { paymentConfirmed: false, statusCode: 8, capturedAmountCents: 6000, firstPaymentConfirmedAt: '2026-12-02T12:00:00.000Z' } }), boleto({ reconciliation: { paymentConfirmed: true, statusCode: 8, capturedAmountCents: 6000, firstPaymentConfirmedAt: '2026-02-30T12:00:00.000Z' } })];
  const rows = variants.map((value, index) => ({ ...value, id: 'b-' + index, result: { externalId: String(20000 + index) } }));
  const data = await fixture({ rows }).service.getAdmin('root', period);
  assert.equal(data.boletoSummary.confirmedAmountCents, 0); assert.equal(data.boletoSummary.pendingAmountCents, 0); assert.equal(data.boletoSummary.confirmedCount, 0);
  assert.ok(data.coverage.notes.some(note => note.includes('sem data válida da primeira conferência')));
});

test('deduplica transações e cancelamento mais recente remove o valor de uma cópia antiga', async () => {
  const older = boleto({ updatedAt: '2026-12-02T12:00:00.000Z' }), newer = boleto({ id: 'alias', updatedAt: '2026-12-03T12:00:00.000Z' });
  let data = await fixture({ rows: [older, newer] }).service.getAdmin('root', period); assert.equal(data.boletoSummary.confirmedCount, 1);
  data = await fixture({ rows: [older, { ...newer, status: 'cancelled' }] }).service.getAdmin('root', period); assert.equal(data.boletoSummary.confirmedCount, 0);
  data = await fixture({ rows: [newer, { ...newer, id: 'reversed', status: 'disputed' }] }).service.getAdmin('root', period); assert.equal(data.boletoSummary.confirmedCount, 0);
  data = await fixture({ rows: [older, { ...newer, amountCents: 7000 }] }).service.getAdmin('root', period); assert.equal(data.boletoSummary.confirmedCount, 0);
  data = await fixture({ rows: [older, { ...newer, tenantId: 'b' }] }).service.getAdmin('root', period); assert.equal(data.boletoSummary.confirmedCount, 0); assert.ok(data.coverage.notes.some(note => note.includes('mais de um cliente')));
});

test('transação já presente em assinatura não é contada outra vez como boleto', async () => {
  const invoices = [{ tenantId: 'a', provider: 'ipag', environment: 'production', externalSubscriptionId: '123', configMatched: true, observedAt: '2026-12-03T12:00:00.000Z', invoice: { number: 1, status: 'paid', amountCents: 6000, paidAmountCents: 6000, dueDate: '2026-12-02', paidAt: '2026-12-02', currency: 'BRL', transactionId: '10001' } }];
  const data = await fixture({ rows: [boleto()], invoices }).service.getAdmin('root', period);
  assert.equal(data.metrics.receivedAmount, 6000); assert.equal(data.boletoSummary.confirmedAmountCents, 0); assert.equal(data.boletoSummary.confirmedCount, 0);
  assert.ok(data.coverage.notes.some(note => note.includes('não são repetidas')));
});

test('recorte por cliente pede leitura limitada e nunca inclui boleto de outro cliente', async () => {
  const f = fixture({ rows: [boleto(), boleto({ id: 'other', tenantId: 'b', result: { externalId: '10002' }, amountCents: 3000, reconciliation: { paymentConfirmed: true, statusCode: 8, capturedAmountCents: 3000, firstPaymentConfirmedAt: '2026-12-02T12:00:00.000Z' } })] });
  const data = await f.service.getAdmin('root', { ...period, tenantId: 'a' });
  assert.deepEqual(f.reads, [{ tenantId: 'a', limit: 5000 }]); assert.equal(data.clients.length, 1); assert.equal(data.boletoSummary.confirmedAmountCents, 6000);
  for (const actor of ['operator', { uid: 'operator', platformRole: 'superadmin' }]) await assert.rejects(f.service.getAdmin(actor, period), { status: 403 });
  assert.equal(f.reads.length, 1);
});

test('falha ou volume excedido de boletos retorna indisponível sem fingir dados nem vazar erro', async () => {
  const f = fixture(); f.repository.listPlatformBoletos = async () => { throw Error('PRIVATE storage'); };
  let data = await f.service.getAdmin('root', period); assert.equal(data.boletoSummary.available, false); assert.equal(data.clients[0].boletoSummary.available, false); assert.equal(data.coverage.boletoHistory, false); assert.doesNotMatch(JSON.stringify(data), /PRIVATE/);
  f.repository.listPlatformBoletos = async () => Array(5001).fill(boleto()); data = await f.service.getAdmin('root', period); assert.equal(data.boletoSummary.available, false);
});

test('painel mostra boletos separados e exporta os campos com a base de conferência explícita', async () => {
  class Node {
    constructor(tag = '') { this.tagName = tag.toUpperCase(); this.children = []; this.attributes = new Map(); this.events = new Map(); this.isConnected = true; this.disabled = false; this.className = ''; this.value = ''; this.text = ''; }
    set textContent(value) { this.text = String(value); this.children = []; } get textContent() { return this.text + this.children.map(value => value.textContent).join(''); }
    set innerHTML(_) { throw Error('Untrusted HTML'); } setAttribute(key, value) { this.attributes.set(key, String(value)); } append(...values) { this.children.push(...values); } replaceChildren(...values) { this.children = values; this.text = ''; } addEventListener(type, fn) { this.events.set(type, fn); } all() { return this.children.flatMap(value => [value, ...value.all()]); } querySelector(selector) { return this.all().find(value => selector.startsWith('.') ? value.className.split(/\s+/).includes(selector.slice(1)) : value.tagName.toLowerCase() === selector) || null; } click() { return this.events.get('click')?.({ preventDefault() {} }); } remove() {}
  }
  const data = await fixture({ rows: [boleto()] }).service.getAdmin('root', period), tasks = [], blobs = [], requests = [], selected = [], window = { matchMedia: () => ({ matches: false }) }, document = { body: new Node('body'), createElement: tag => new Node(tag), createTextNode: value => { const node = new Node(); node.textContent = value; return node; } };
  vm.runInNewContext(readFileSync(new URL('../public/nagabot/platform-admin.js', import.meta.url), 'utf8'), { Node, document, window, Intl, Date, URLSearchParams, queueMicrotask: work => tasks.push(work), Blob: class { constructor(parts) { blobs.push(parts.join('')); } }, URL: { createObjectURL: () => 'blob:test', revokeObjectURL() {} }, setTimeout: work => { work(); } });
  const root = window.PiriturAdmin.create({ page: 'relatorios', tenants: [{ id: 'a', name: 'Cliente A' }], actions: { viewClient: id => selected.push(id) }, api: async path => { requests.push(path); return data; } });
  assert.equal(root.querySelector('.pa-header-export').disabled, true, 'Export waits for the selected report');
  assert.equal(root.querySelector('.pa-filter-panel').attributes.has('open'), false, 'Mobile starts with a compact scope selector');
  tasks.forEach(work => work()); await new Promise(resolve => setImmediate(resolve));
  const card = root.querySelector('.pa-boletos-card'); assert.ok(card); assert.match(card.textContent, /Boletos conferidos/); assert.match(card.textContent, /60,00/); assert.match(card.textContent, /não a data bancária/);
  assert.equal(requests.length, 1); assert.equal(root.all().filter(value => value.tagName === 'SCRIPT').length, 0);
  assert.equal(root.querySelector('.pa-header-export').disabled, false);
  const clientCell = root.querySelector('.pa-cell-identity'); assert.equal(clientCell.attributes.get('data-label'), 'Cliente');
  clientCell.querySelector('button').click(); assert.deepEqual(selected, ['a']);
  root.all().find(value => value.tagName === 'BUTTON' && value.textContent === 'Exportar CSV').click(); assert.equal(blobs.length, 1); assert.match(blobs[0], /Boletos confirmados BRL \(primeira conferência\)/); assert.match(blobs[0], /"60,00"/); assert.match(blobs[0], /Recebido em faturas BRL/);
  const current = new URLSearchParams(requests[0].split('?')[1]), start = new Date(current.get('from') + 'T12:00:00Z'), last = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth(), 0, 12)).toISOString().slice(0, 10);
  root.all().find(value => value.tagName === 'BUTTON' && value.textContent === 'Mês anterior').click(); await new Promise(resolve => setImmediate(resolve));
  const previous = new URLSearchParams(requests[1].split('?')[1]); assert.equal(previous.get('from'), last.slice(0, 7) + '-01'); assert.equal(previous.get('to'), last);
});
