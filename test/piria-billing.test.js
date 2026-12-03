import test from 'node:test';
import assert from 'node:assert/strict';
import { createPlatformBillingService } from '../src/nagabot/billing.js';

const clone = value => value == null ? value : structuredClone(value);
const config = { planName: 'Plano PirIA', amountCents: 9900, currency: 'BRL', interval: 'monthly', environment: 'production', externalSubscriptionId: '101', externalCustomerId: '501', externalPlanId: '7' };
const remote = { externalSubscriptionId: '101', externalCustomerId: '501', externalPlanId: '7', amountCents: 9900, currency: 'BRL', monthly: true, isActive: true, status: 'paid', paymentUrl: 'https://api.ipag.com.br/vpos?billing=example', nextDueDate: '', lastInvoice: { number: 1, status: 'paid', dueDate: '2026-12-03', amountCents: 9900, paidAmountCents: 9900, paidAt: '2026-12-03', transactionId: '10001' } };
function fixture({ adapter: supplied, clock } = {}) {
  const users = new Map([
    ['root', { uid: 'root', status: 'active', platformRole: 'superadmin' }],
    ['a', { uid: 'a', status: 'active', memberships: { a: 'admin' } }],
    ['operator', { uid: 'operator', status: 'active', memberships: { a: 'operator' } }],
  ]);
  const tenants = new Map([['a', { id: 'a', name: 'Empresa A', status: 'active' }], ['b', { id: 'b', name: 'Empresa B', status: 'active' }]]);
  const subscriptions = new Map(), audit = []; let queue = Promise.resolve(), time = Date.parse('2026-12-03T12:00:00Z'), calls = 0;
  const repository = { getUser: async id => clone(users.get(id)), getTenant: async id => clone(tenants.get(id)), listTenants: async () => [...tenants.values()].map(clone),
    getPlatformSubscription: async id => clone(subscriptions.get(id)), listPlatformSubscriptions: async () => [...subscriptions.values()].map(clone),
    updatePlatformSubscription(id, fn) { const next = queue.then(async () => { const result = await fn(clone(subscriptions.get(id))); subscriptions.set(id, clone(result)); return clone(result); }); queue = next.catch(() => {}); return next; },
    appendAudit: async event => audit.push(clone(event)),
  };
  const adapter = supplied || { configured: true, environment: 'production', async getSubscription() { calls++; return clone(remote); } };
  const service = createPlatformBillingService({ repository, adapter, now: clock || (() => time) });
  return { service, repository, subscriptions, tenants, audit, advance: () => { time += 61000; }, calls: () => calls };
}
test('mensalidade separa permissões da plataforma e permite apenas leitura própria do admin suspenso', async () => {
  const f = fixture();
  await assert.rejects(f.service.listAdmin('a'), { code: 'superadmin_required' });
  await assert.rejects(f.service.saveSubscriptionAdmin('a', 'a', config), { code: 'superadmin_required' });
  await assert.rejects(f.service.getTenant('a', 'b'), { code: 'tenant_access_denied' });
  await assert.rejects(f.service.getTenant('operator', 'a'), { code: 'tenant_access_denied' });
  f.tenants.get('a').status = 'suspended';
  assert.equal((await f.service.getTenant('a', 'a')).status, 'not_configured');
  assert.equal((await f.service.listAdmin('root')).subscriptions.length, 2);
});
test('formulário não pode forjar pagamento, URL, credenciais, moeda ou centavos', async () => {
  const f = fixture();
  for (const patch of [{ status: 'paid' }, { paymentUrl: 'https://bad.example/' }, { apiKey: 'not-allowed' }, { currency: 'USD' }, { amountCents: 0.99 }]) await assert.rejects(f.service.saveSubscriptionAdmin('root', 'a', { ...config, ...patch }));
  await assert.rejects(f.service.saveSubscriptionAdmin('root', 'a', { ...config, externalCustomerId: '' }), { code: 'billing_customer_required' });
  const saved = await f.service.saveSubscriptionAdmin('root', 'a', config);
  assert.equal(saved.status, 'pending'); assert.equal(saved.paymentConfirmed, false); assert.equal(saved.paymentUrl, '');
  assert.ok(!Object.hasOwn(saved, 'configVersion')); assert.ok(!Object.hasOwn(saved, 'updatedBy'));
});
test('sincronização autenticada evita consultas paralelas e só confirma mensalidade real em produção', async () => {
  const f = fixture(); await f.service.saveSubscriptionAdmin('root', 'a', config);
  const results = await Promise.allSettled([f.service.syncAdmin('root', 'a'), f.service.syncAdmin('root', 'a')]);
  assert.equal(results.filter(result => result.status === 'fulfilled').length, 1); assert.equal(f.calls(), 1);
  const saved = await f.service.getTenant('a', 'a');
  assert.equal(saved.status, 'paid'); assert.equal(saved.paymentConfirmed, true); assert.equal(saved.lastInvoice.number, 1);
  assert.equal((await f.service.listAdmin('root')).summary.paid, 1);
  await assert.rejects(f.service.syncAdmin('root', 'a'), { code: 'billing_sync_cooldown' });
  assert.equal(f.calls(), 1);
});
test('assinatura de outro cliente não expõe sua fatura ou link e não confirma pagamento', async () => {
  const f = fixture({ adapter: { configured: true, environment: 'production', async getSubscription() { return { ...remote, externalCustomerId: 'other', paymentUrl: 'secret-other-customer-url' }; } } });
  await f.service.saveSubscriptionAdmin('root', 'a', config);
  const result = await f.service.syncAdmin('root', 'a');
  assert.equal(result.status, 'requires_review'); assert.equal(result.paymentConfirmed, false); assert.equal(result.paymentUrl, ''); assert.equal(result.lastInvoice, null);
  assert.ok(!JSON.stringify(result).includes('secret-other')); assert.equal(result.lastSync.code, 'billing_customer_mismatch');
});
test('resultado de consulta em voo não reverte plano alterado pela administração', async () => {
  let release, start; const started = new Promise(resolve => { start = resolve; });
  const f = fixture({ adapter: { configured: true, environment: 'production', async getSubscription() { start(); return new Promise(resolve => { release = resolve; }); } } });
  await f.service.saveSubscriptionAdmin('root', 'a', config);
  const request = f.service.syncAdmin('root', 'a'); await started;
  await f.service.saveSubscriptionAdmin('root', 'a', { ...config, planName: 'Plano novo', amountCents: 19900 });
  release(clone(remote)); await assert.rejects(request, { code: 'billing_configuration_changed' });
  const current = await f.service.getTenant('a', 'a'); assert.equal(current.planName, 'Plano novo'); assert.equal(current.status, 'pending'); assert.equal(current.paymentConfirmed, false);
});
test('sandbox, divergência de plano e falha do provedor não viram receita confirmada', async () => {
  const sandbox = fixture({ adapter: { configured: true, environment: 'sandbox', async getSubscription() { return clone(remote); } } });
  await sandbox.service.saveSubscriptionAdmin('root', 'a', { ...config, environment: 'sandbox' });
  assert.equal((await sandbox.service.syncAdmin('root', 'a')).paymentConfirmed, false); assert.equal((await sandbox.service.listAdmin('root')).summary.paid, 0);
  for (const patch of [{ monthly: false }, { amountCents: 9901 }, { externalPlanId: '8' }]) {
    const mismatch = fixture({ adapter: { configured: true, environment: 'production', async getSubscription() { return { ...remote, ...patch }; } } });
    await mismatch.service.saveSubscriptionAdmin('root', 'a', config);
    const result = await mismatch.service.syncAdmin('root', 'a');
    assert.equal(result.status, 'requires_review'); assert.equal(result.paymentConfirmed, false); assert.equal(result.paymentUrl, '');
  }
  const failed = fixture({ adapter: { configured: true, environment: 'production', async getSubscription() { throw Object.assign(Error('upstream-api-key-secret'), { code: 'secret-code' }); } } });
  await failed.service.saveSubscriptionAdmin('root', 'a', config);
  const result = await failed.service.syncAdmin('root', 'a'); assert.equal(result.status, 'pending'); assert.equal(result.lastSync.status, 'failed'); assert.ok(!JSON.stringify({ result, audit: failed.audit }).includes('secret'));
});
