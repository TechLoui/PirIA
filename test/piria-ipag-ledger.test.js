import test from 'node:test';
import assert from 'node:assert/strict';
import { createMemoryRepository, createFirestoreRepository } from '../src/nagabot/repository.js';
import { createPlatformBillingService } from '../src/nagabot/billing.js';
import { createIpagBillingAdapter } from '../src/nagabot/adapters/ipag-billing.js';

const copy = value => value == null ? value : structuredClone(value);
const event = { tenantId: 'a', provider: 'ipag', environment: 'production', externalSubscriptionId: '101', externalCustomerId: '501', externalPlanId: '7',
  source: 'subscription_sync', configMatched: true, observedAt: '2026-12-03T12:00:00.000Z',
  invoice: { number: 1, status: 'pending', amountCents: 10000, paidAmountCents: 0, currency: 'BRL', dueDate: '2026-12-05', paidAt: '', transactionId: '' } };
const config = { planName: 'Plano PiriTur', amountCents: 10000, currency: 'BRL', interval: 'monthly', environment: 'production', externalSubscriptionId: '101', externalCustomerId: '501', externalPlanId: '7' };
const remote = { id: 101, resource: 'subscriptions', attributes: { is_active: true, status: 'paid', amount: 100, interval: 'month', frequency: 1,
  customer: { id: 501, attributes: { cpf_cnpj: 'private-cpf', email: 'private-email' } }, plan: { id: 7 }, creditcard: { token: 'private-token' },
  last_invoice: { subscription_id: 101, number: 1, status: 'paid', due_date: '2026-12-05', amount: 100, discount: 10, description: 'private-description',
    payment: { amount: 90, paid_at: '2026-12-04', transaction_id: 10001, card: 'private-card' } } } };

function firestore() {
  const records = new Map(), paths = [], snapshot = path => ({ id: path.split('/').at(-1), exists: records.has(path), data: () => copy(records.get(path)) });
  const document = path => ({ path, id: path.split('/').at(-1), collection: name => collection(`${path}/${name}`), get: async () => { paths.push(path); return snapshot(path); } });
  const collection = (path, limit = Infinity, filter) => ({ doc: id => document(`${path}/${id}`),
    limit: n => collection(path, n, filter), where: (field, operator, value) => { assert.equal(operator, '=='); return collection(path, limit, { field, value }); },
    async get() { paths.push(path); const docs = [...records.keys()].filter(key => key.startsWith(path + '/') && key.split('/').length === path.split('/').length + 1)
      .filter(key => !filter || records.get(key)[filter.field] === filter.value).slice(0, limit).map(snapshot); return { size: docs.length, docs }; } });
  let queue = Promise.resolve();
  const db = { projectId: 'piria-unit-test', collection, runTransaction(work) {
    const next = queue.then(async () => { const writes = []; const result = await work({ get: ref => ref.get(), set: (ref, value) => writes.push([ref.path, copy(value)]) });
      for (const [path, value] of writes) { paths.push(path); records.set(path, value); } return result; }); queue = next.catch(() => {}); return next;
  } };
  return { repository: createFirestoreRepository(db), records, paths };
}

test('histórico financeiro usa chave idempotente, acompanha mudanças e mantém primeira observação', async () => {
  for (const repository of [createMemoryRepository(), firestore().repository]) {
    const first = await repository.upsertPlatformBillingEvent(event);
    const paid = { ...event, observedAt: '2026-12-04T12:00:00.000Z', invoice: { ...event.invoice, status: 'paid', paidAmountCents: 9000, paidAt: '2026-12-04', transactionId: '10001' } };
    const result = await repository.upsertPlatformBillingEvent(paid);
    assert.equal(result.id, first.id); assert.match(result.id, /^[a-f0-9]{64}$/); assert.equal(result.firstObservedAt, event.observedAt);
    assert.equal(result.invoice.paidAmountCents, 9000);
    await repository.upsertPlatformBillingEvent(event); // Older concurrent delivery cannot regress a paid invoice.
    assert.equal((await repository.listPlatformBillingEvents())[0].invoice.status, 'paid');
    await repository.upsertPlatformBillingEvent({ ...paid, invoice: { ...paid.invoice, number: 2 } });
    await repository.upsertPlatformBillingEvent({ ...paid, environment: 'sandbox' });
    await repository.upsertPlatformBillingEvent({ ...paid, tenantId: 'b', externalSubscriptionId: '102' });
    assert.equal((await repository.listPlatformBillingEvents()).length, 4);
    assert.equal((await repository.listPlatformBillingEvents({ tenantId: 'a' })).length, 3);
    assert.deepEqual(await repository.listPlatformBillingEvents({ tenantId: 'missing' }), []);
    const list = await repository.listPlatformBillingEvents(); list[0].invoice.amountCents = 1;
    assert.equal((await repository.listPlatformBillingEvents())[0].invoice.amountCents, 10000);
  }
});

test('persistência financeira permite somente campos públicos mínimos e protege identidade e consulta', async () => {
  const f = firestore();
  for (const repository of [createMemoryRepository(), f.repository]) {
    await repository.upsertPlatformBillingEvent({ ...event, cpf: 'private-cpf', cardToken: 'private-token', invoice: { ...event.invoice, description: 'private-description', payment: { card: 'private-card' } } });
    const saved = (await repository.listPlatformBillingEvents())[0];
    assert.ok(!JSON.stringify(saved).includes('private-')); assert.equal(saved.source, 'subscription_sync');
    for (const patch of [{ tenantId: '../private' }, { provider: 'other' }, { externalSubscriptionId: 'bad/id' }, { observedAt: 'bad-date' }, { configMatched: 'true' }, { id: 'wrong' }]) await assert.rejects(repository.upsertPlatformBillingEvent({ ...event, ...patch }));
    for (const patch of [{ amountCents: 0.1 }, { paidAmountCents: -1 }, { status: 'unknown' }, { currency: 'USD' }, { paidAt: '2026-02-30' }, { number: 0 }, { transactionId: '../other' }]) await assert.rejects(repository.upsertPlatformBillingEvent({ ...event, invoice: { ...event.invoice, ...patch } }));
    await assert.rejects(repository.upsertPlatformBillingEvent({ ...event, externalCustomerId: '502' }), { code: 'IDENTITY_MISMATCH' });
    await repository.upsertPlatformBillingEvent({ ...event, invoice: { ...event.invoice, number: 2 } });
    await assert.rejects(repository.listPlatformBillingEvents({ limit: 1 }), { code: 'PAGINATION_REQUIRED' });
    await assert.rejects(repository.listPlatformBillingEvents({ limit: 0 }), { code: 'INVALID_RECORD' });
    await assert.rejects(repository.listPlatformBillingEvents({ tenantId: '../private' }), { code: 'INVALID_ID' });
  }
  assert.ok(f.paths.every(path => path.startsWith('nagabot/main/platformBillingEvents')));
  const [key, value] = [...f.records.entries()][0]; f.records.set(key, { ...value, tenantId: 'other' });
  await assert.rejects(f.repository.listPlatformBillingEvents(), { code: 'IDENTITY_MISMATCH' });
});

async function serviceFixture({ response = remote, environment = 'production' } = {}) {
  const repository = createMemoryRepository();
  const audit = [], appendAudit = repository.appendAudit;
  repository.appendAudit = async value => { audit.push(copy(value)); await appendAudit(value); };
  await repository.createTenant({ id: 'a', name: 'Empresa A', status: 'active' });
  await repository.putUser('root', { uid: 'root', status: 'active', platformRole: 'superadmin' });
  await repository.putUser('customer', { uid: 'customer', status: 'active', memberships: { a: 'admin' } });
  let at = Date.parse('2026-12-03T12:00:00Z'), calls = 0;
  const adapter = createIpagBillingAdapter({ apiId: 'example-id', apiKey: 'dummy-secret-key', environment, fetchImpl: async (url, options) => {
    calls++; assert.equal(options.method, 'GET'); assert.equal(options.body, undefined); assert.equal(options.redirect, 'error');
    assert.equal(url, `${environment === 'production' ? 'https://api.ipag.com.br' : 'https://sandbox.ipag.com.br'}/service/v2/subscriptions/101`);
    return new Response(JSON.stringify(response), { headers: { 'content-type': 'application/json' } });
  } });
  const service = createPlatformBillingService({ repository, adapter, now: () => at });
  await service.saveSubscriptionAdmin('root', 'a', { ...config, environment });
  return { repository, service, audit, calls: () => calls, advance: () => { at += 61000; } };
}

test('somente sync validado registra fatura real: valor BRL vira centavos, desconto não vira receita', async () => {
  const f = await serviceFixture();
  assert.deepEqual(await f.repository.listPlatformBillingEvents(), []);
  await assert.rejects(f.service.syncAdmin('customer', 'a'), { code: 'superadmin_required' }); assert.equal(f.calls(), 0);
  await f.service.syncAdmin('root', 'a'); f.advance(); await f.service.syncAdmin('root', 'a');
  assert.equal(f.calls(), 2);
  const events = await f.repository.listPlatformBillingEvents(); assert.equal(events.length, 1);
  assert.deepEqual(events[0].invoice, { number: 1, status: 'paid', amountCents: 10000, paidAmountCents: 9000, currency: 'BRL', dueDate: '2026-12-05', paidAt: '2026-12-04', transactionId: '10001' });
  assert.equal(events[0].configMatched, true); assert.ok(!JSON.stringify(events).includes('private-'));
  assert.deepEqual(f.audit.map(value => value.action), ['platform_billing.configured', 'platform_billing.synced', 'platform_billing.synced']);
  assert.ok(f.audit.every(value => value.actorUid === 'root' && value.tenantId === 'a'));
  assert.ok(!JSON.stringify(f.audit).includes('private-')); assert.ok(!JSON.stringify(f.audit).includes('paidAmountCents'));
  await f.service.saveSubscriptionAdmin('root', 'a', { ...config, externalSubscriptionId: '102', externalCustomerId: '502' });
  assert.equal((await f.repository.listPlatformBillingEvents())[0].externalSubscriptionId, '101'); // A new link does not delete old history.
});

test('sandbox, revisão e identidade divergente não são confundidos com recebimentos reais', async () => {
  const sandbox = await serviceFixture({ environment: 'sandbox' }); await sandbox.service.syncAdmin('root', 'a');
  assert.equal((await sandbox.repository.listPlatformBillingEvents())[0].environment, 'sandbox');
  const mismatch = await serviceFixture({ response: { ...remote, attributes: { ...remote.attributes, amount: 101 } } });
  await mismatch.service.syncAdmin('root', 'a'); assert.equal((await mismatch.repository.listPlatformBillingEvents())[0].configMatched, false);
  const otherCustomer = await serviceFixture({ response: { ...remote, attributes: { ...remote.attributes, customer: { id: 502 } } } });
  await otherCustomer.service.syncAdmin('root', 'a'); assert.deepEqual(await otherCustomer.repository.listPlatformBillingEvents(), []);
  const otherInvoice = await serviceFixture({ response: { ...remote, attributes: { ...remote.attributes, last_invoice: { ...remote.attributes.last_invoice, subscription_id: 102 } } } });
  await otherInvoice.service.syncAdmin('root', 'a'); assert.deepEqual(await otherInvoice.repository.listPlatformBillingEvents(), []);
});

test('estados desconhecidos e estornados preservam evidência sem inferir pagamento pela quantia', async () => {
  for (const [status, expected] of [['unrecognized', 'requires_review'], ['refunded', 'refunded'], ['partially_refunded', 'partially_refunded'], ['cancelled', 'cancelled'], ['failed', 'failed']]) {
    const f = await serviceFixture({ response: { ...remote, attributes: { ...remote.attributes, last_invoice: { ...remote.attributes.last_invoice, status } } } });
    await f.service.syncAdmin('root', 'a'); assert.equal((await f.repository.listPlatformBillingEvents())[0].invoice.status, expected);
  }
});
