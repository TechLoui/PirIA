import test from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { createPlatformDashboardService, normalizeDashboardQuery } from '../src/nagabot/platform-dashboard.js';
import { createMemoryRepository, createFirestoreRepository } from '../src/nagabot/repository.js';
import { createVault } from '../src/nagabot/vault.js';
import { createNagabotApp } from '../src/nagabot/app.js';

const clock = () => Date.parse('2026-12-10T12:00:00Z');
test('usage repository projects only bounded UTC daily counts and never loads receipts or writes data', async () => {
  const calls = [];
  const query = Object.fromEntries(['where', 'orderBy', 'select', 'limit'].map(method => [method, (...args) => { calls.push([method, ...args]); return query; }]));
  query.get = async () => ({ docs: [{ id: '2026-12-03', data: () => ({ date: '2026-12-03', requests: 7, receipts: ['private-hash'] }) }] });
  const root = { collection: name => { if (name === 'catalogueState') return { doc: () => ({}) }; assert.equal(name, 'publicChatUsage'); return query; } };
  const repository = createFirestoreRepository({ projectId: 'test', collection: name => { assert.equal(name, 'nagabot'); return { doc: id => { assert.equal(id, 'main'); return root; } }; } });
  assert.equal(repository.publicChatUsageAvailable, true);
  const result = await repository.listPublicChatUsage({ from: '2026-12-01', to: '2026-12-03' });
  assert.deepEqual(result, [{ date: '2026-12-03', requests: 7 }]);
  assert.deepEqual(calls, [['where', 'date', '>=', '2026-12-01'], ['where', 'date', '<=', '2026-12-03'], ['orderBy', 'date'], ['select', 'date', 'requests'], ['limit', 366]]);
  await assert.rejects(() => repository.listPublicChatUsage({ from: '2026-02-30', to: '2026-12-03' }), { code: 'INVALID_RECORD' });
  await assert.rejects(() => repository.listPublicChatUsage({ from: '2025-01-01', to: '2026-12-03' }), { code: 'INVALID_RECORD' });
  assert.equal(calls.length, 5);
  query.get = async () => ({ docs: [{ id: 'different', data: () => ({ date: '2026-12-03', requests: 7 }) }] });
  await assert.rejects(() => repository.listPublicChatUsage({ from: '2026-12-01', to: '2026-12-03' }), { code: 'INVALID_RECORD' });
});

test('demo repository cannot present an empty in-memory list as captured production chat usage', async () => {
  const repository = createMemoryRepository();
  await repository.putUser('root', { uid: 'root', status: 'active', platformRole: 'superadmin' });
  const result = await createPlatformDashboardService({ repository, now: clock }).getAdmin('root');
  assert.equal(repository.publicChatUsageAvailable, false);
  assert.equal(result.coverage.chatUsage, false);
});
const tenant = (id = 'a', patch = {}) => ({ id, name: 'Cliente ' + id, status: 'active', mode: 'hospedagem', ...patch });
const invoice = (patch = {}) => ({ number: 1, status: 'paid', amountCents: 9900, paidAmountCents: 8900, currency: 'BRL', dueDate: '2026-12-02', paidAt: '2026-12-02', transactionId: '10001', ...patch });
const subscription = (tenantId = 'a', patch = {}) => ({ tenantId, provider: 'ipag', environment: 'production', planName: 'Plano mensal', amountCents: 9900, currency: 'BRL', interval: 'monthly', status: 'paid', externalSubscriptionId: tenantId === 'a' ? '101' : '102', externalCustomerId: '501', lastSync: { status: 'success', at: '2026-12-03T12:00:00Z' }, lastInvoice: invoice(), ...patch });
const event = (tenantId = 'a', patch = {}) => ({ id: 'event-' + tenantId, tenantId, provider: 'ipag', environment: 'production', externalSubscriptionId: tenantId === 'a' ? '101' : '102', configMatched: true, source: 'subscription_sync', firstObservedAt: '2026-12-02T12:00:00Z', observedAt: '2026-12-03T12:00:00Z', invoice: invoice(), ...patch });
function fixture({ tenants = [tenant()], subscriptions = [subscription()], events, businesses = [{ id: 'linked', publicationStatus: 'published', tenantId: 'a' }, { id: 'public-city', publicationStatus: 'published' }], now = clock, chatUsageReader } = {}) {
  let reads = 0;
  const users = new Map([['root', { uid: 'root', status: 'active', platformRole: 'superadmin' }], ['tenant-admin', { uid: 'tenant-admin', status: 'active', memberships: { a: 'admin' } }], ['suspended', { uid: 'suspended', status: 'suspended', platformRole: 'superadmin' }]]);
  const repository = { getUser: async uid => structuredClone(users.get(uid)), getTenant: async id => structuredClone(tenants.find(t => t.id === id)), listTenants: async () => { reads++; return structuredClone(tenants); },
    listPlatformSubscriptions: async () => structuredClone(subscriptions), getPlatformSubscription: async id => structuredClone(subscriptions.find(s => s.tenantId === id)), listBusinesses: async () => structuredClone(businesses),
    ...(events ? { listPlatformBillingEvents: async () => structuredClone(events) } : {}) };
  const catalogue = { listAdmin: async (_actor, { page, pageSize }) => { const published = businesses.filter(b => b.publicationStatus === 'published'); return { businesses: structuredClone(published.slice((Number(page) - 1) * Number(pageSize), Number(page) * Number(pageSize))), total: published.length, pages: Math.ceil(published.length / Number(pageSize)) }; } };
  return { service: createPlatformDashboardService({ repository, catalogue, now, chatUsageReader }), repository, users, reads: () => reads };
}

test('dashboard revalidates persisted superadmin authorization before reading financial data', async () => {
  const f = fixture();
  for (const actor of ['tenant-admin', 'suspended', 'missing', { uid: 'tenant-admin', platformRole: 'superadmin' }]) await assert.rejects(() => f.service.getAdmin(actor), { status: 403 });
  assert.equal(f.reads(), 0);
  const result = await f.service.getAdmin('root'); assert.equal(result.metrics.clientsTotal, 1);
  f.users.set('root', { uid: 'root', status: 'active' }); await assert.rejects(() => f.service.getAdmin('root'), { code: 'superadmin_required' });
});

test('date-only reports default to the current São Paulo month and reject invalid or oversized ranges', async () => {
  const localClock = () => Date.parse('2026-12-03T02:00:00Z');
  assert.deepEqual(normalizeDashboardQuery({}, localClock), { from: '2026-12-01', to: '2026-12-02', tenantId: '' });
  for (const query of [{ from: '2026-02-30' }, { to: ['2026-12-01'] }, { from: '2026-12-04', to: '2026-12-03' }, { from: '2025-01-01', to: '2026-01-02' }, { tenantId: '../other' }, { unknown: 'value' }]) assert.throws(() => normalizeDashboardQuery(query, localClock));
  const f = fixture({ now: localClock }); const result = await f.service.getAdmin('root'); assert.equal(result.series.length, 2); assert.equal(result.amountUnit, 'cents'); assert.equal(result.currency, 'BRL');
});

test('registered monthly plans and paymentConfirmed flags never become cash receipts', async () => {
  const f = fixture({ tenants: [tenant(), tenant('b', { status: 'suspended' }), tenant('c')], subscriptions: [subscription('a', { lastInvoice: null, paymentConfirmed: true, privateApiKey: 'must-not-escape' }), subscription('b', { amountCents: 5000, lastInvoice: null }), subscription('c', { environment: 'sandbox', lastInvoice: invoice() })] });
  const result = await f.service.getAdmin('root');
  assert.equal(result.metrics.clientsTotal, 3); assert.equal(result.metrics.clientsActive, 2); assert.equal(result.metrics.recurringPlanAmount, 9900); assert.equal(result.metrics.receivedAmount, 0); assert.equal(result.metrics.openAmount, 0);
  assert.equal(result.coverage.billingHistory, false); assert.equal(result.coverage.billingHistoryMode, 'last_invoice'); assert.equal(result.coverage.chatUsage, false); assert.equal(result.metrics.chatRequests, 0);
  assert.ok(!JSON.stringify(result).includes('must-not-escape')); assert.equal(result.metrics.publishedBusinesses, 2);
});

test('deduplicates invoice snapshots, counts validated paid amounts and classifies actual open balances', async () => {
  const events = [event('a', { observedAt: '2026-12-01T12:00:00Z', invoice: invoice({ status: 'pending', paidAmountCents: 0, paidAt: '' }) }), event(),
    event('a', { invoice: invoice({ number: 2, status: 'overdue', amountCents: 5000, paidAmountCents: 1000, paidAt: '2026-12-01', dueDate: '2026-12-01', transactionId: '10002' }) }),
    event('a', { invoice: invoice({ number: 3, amountCents: 2500, paidAmountCents: 2500, paidAt: '2026-11-30', dueDate: '2026-11-30', transactionId: '10003' }) })];
  const f = fixture({ events }); const result = await f.service.getAdmin('root', { from: '2026-12-01', to: '2026-12-03' });
  assert.equal(result.metrics.receivedAmount, 9900); assert.equal(result.metrics.openAmount, 4000); assert.equal(result.metrics.overdueAmount, 4000);
  assert.equal(result.series.find(row => row.date === '2026-12-02').receivedAmount, 8900); assert.equal(result.series.find(row => row.date === '2026-12-01').receivedAmount, 1000);
  assert.equal(result.clients[0].invoicesCount, 2); assert.equal(result.clients[0].receivedInvoicesCount, 2); assert.equal(result.coverage.billingHistory, false); assert.equal(result.coverage.billingHistoryMode, 'observed_invoices');
  assert.equal(result.clients[0].publishedBusinesses, 1); assert.equal(result.metrics.publishedBusinesses, 2);
});

test('same validated transaction is not counted twice and filtered client reports cannot include other tenants', async () => {
  const f = fixture({ tenants: [tenant(), tenant('b')], subscriptions: [], events: [event('a', { invoice: invoice({ paidAmountCents: 900 }) }), event('a', { invoice: invoice({ number: 2, paidAmountCents: 900 }) }), event('b')] });
  const result = await f.service.getAdmin('root', { from: '2026-12-01', to: '2026-12-03', tenantId: 'a' });
  assert.equal(result.metrics.clientsTotal, 1); assert.equal(result.metrics.receivedAmount, 900); assert.equal(result.clients.length, 1); assert.equal(result.clients[0].id, 'a'); assert.equal(result.metrics.publishedBusinesses, 1);
  assert.equal(result.metrics.chatRequests, 0); assert.equal(result.coverage.chatUsage, false);
  await assert.rejects(() => f.service.getAdmin('root', { tenantId: 'missing' }), { status: 404 });
});

test('sandbox, mismatches, refunds and missing payment dates cannot inflate received metrics', async () => {
  const f = fixture({ subscriptions: [subscription('a', { lastSync: { status: 'failed', at: '2026-12-03T12:00:00Z' }, paymentConfirmed: true })], events: [
    event('a', { environment: 'sandbox' }), event('a', { configMatched: false }), event('a', { invoice: invoice({ number: 2, status: 'refunded' }) }),
    event('a', { invoice: invoice({ number: 3, status: 'partially_refunded' }) }), event('a', { invoice: invoice({ number: 4, paidAt: '' }) }),
    event('a', { invoice: invoice({ number: 5, paidAt: '2026-02-30' }) }), event('a', { invoice: invoice({ number: 6, paidAmountCents: 99.5 }) }),
  ] });
  const result = await f.service.getAdmin('root', { from: '2026-12-01', to: '2026-12-03' });
  assert.equal(result.metrics.receivedAmount, 0); assert.equal(result.metrics.openAmount, 0); assert.ok(result.coverage.notes.some(note => note.includes('sem data'))); assert.ok(result.coverage.notes.some(note => note.includes('estornadas')));
});

test('timestamp payment dates use São Paulo while missing dates never fall back to lastSync', async () => {
  const f = fixture({ subscriptions: [subscription('a', { lastInvoice: invoice({ paidAt: '2026-12-03T01:00:00Z' }) })] });
  assert.equal((await f.service.getAdmin('root', { from: '2026-12-02', to: '2026-12-02' })).metrics.receivedAmount, 8900);
  assert.equal((await f.service.getAdmin('root', { from: '2026-12-03', to: '2026-12-03' })).metrics.receivedAmount, 0);
});

test('usage metrics require real counters and can never be attributed to a tenant from public traffic', async () => {
  let calls = 0;
  const f = fixture({ chatUsageReader: async ({ from, to }) => { calls++; assert.equal(from, '2026-12-01'); assert.equal(to, '2026-12-03'); return [{ date: '2026-12-01', requests: 2 }, { date: '2026-12-02', requests: 3 }]; } });
  const result = await f.service.getAdmin('root', { from: '2026-12-01', to: '2026-12-03' }); assert.equal(result.metrics.chatRequests, 5); assert.equal(result.coverage.chatUsage, true); assert.equal(result.series[0].chatRequests, 2);
  const scoped = await f.service.getAdmin('root', { from: '2026-12-01', to: '2026-12-03', tenantId: 'a' }); assert.equal(calls, 1); assert.equal(scoped.metrics.chatRequests, 0); assert.equal(scoped.clients[0].chatRequests, null); assert.equal(scoped.coverage.chatUsage, false);
});

test('bounded reads fail explicitly rather than silently truncating clients or pretending complete billing history', async () => {
  const f = fixture({ tenants: Array.from({ length: 501 }, (_, i) => tenant('client-' + i)), subscriptions: [] });
  await assert.rejects(() => f.service.getAdmin('root'), { code: 'dashboard_client_limit' });
  const scoped = await f.service.getAdmin('root', { tenantId: 'client-500' }); assert.equal(scoped.metrics.clientsTotal, 1);
  const partial = fixture({ events: [] }); partial.repository.listPlatformBillingEvents = async () => { throw Error('private provider failure'); };
  const result = await partial.service.getAdmin('root'); assert.equal(result.coverage.billingHistory, false); assert.equal(result.coverage.billingHistoryMode, 'last_invoice'); assert.ok(!JSON.stringify(result).includes('private provider failure'));
});

test('private HTTP dashboard rejects anonymous and tenant administrators and allows persisted superadmin', async t => {
  const repository = createMemoryRepository();
  await repository.putUser('root', { uid: 'root', status: 'active', platformRole: 'superadmin' }); await repository.putUser('tenant-admin', { uid: 'tenant-admin', status: 'active', memberships: { a: 'admin' } });
  const auth = { demo: true, verify: async req => req.get('x-test-actor') ? { uid: req.get('x-test-actor') } : null };
  const { app } = createNagabotApp({ repository, auth, vault: createVault({ masterKey: randomBytes(32) }), publicUrl: 'http://localhost:8093', catalogueOptions: { seed: [] } });
  const server = app.listen(0, '127.0.0.1'); await new Promise(resolve => server.once('listening', resolve)); t.after(() => new Promise(resolve => server.close(resolve)));
  const base = 'http://127.0.0.1:' + server.address().port + '/api/nagabot/admin/dashboard?from=2026-12-01&to=2026-12-03';
  assert.equal((await fetch(base)).status, 401); assert.equal((await fetch(base, { headers: { 'x-test-actor': 'tenant-admin' } })).status, 403);
  const response = await fetch(base, { headers: { 'x-test-actor': 'root' } }); assert.equal(response.status, 200); assert.equal(response.headers.get('cache-control'), 'no-store'); const data = await response.json(); assert.equal(data.metrics.clientsTotal, 0); assert.equal(data.metrics.receivedAmount, 0); assert.equal(data.amountUnit, 'cents');
});
