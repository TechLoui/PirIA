import test from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { createNagabotAuth } from '../src/nagabot/auth.js';
import { createNagabotApp } from '../src/nagabot/app.js';
import { createMemoryRepository } from '../src/nagabot/repository.js';
import { createVault } from '../src/nagabot/vault.js';

async function fixture(t) {
  const repository = createMemoryRepository(), publicUrl = 'http://localhost:8093';
  const auth = createNagabotAuth({ repository, publicUrl, demo: true });
  const { app } = createNagabotApp({ repository, vault: createVault({ masterKey: randomBytes(32) }), auth, publicUrl });
  const server = app.listen(0, '127.0.0.1'); await new Promise(resolve => server.once('listening', resolve));
  t.after(() => new Promise(resolve => { server.closeAllConnections(); server.close(resolve); }));
  const base = `http://127.0.0.1:${server.address().port}/api/nagabot`; let cookie = '';
  const request = async (path, method = 'GET', data, origin = publicUrl) => {
    const response = await fetch(base + path, { method, headers: { Origin: origin, ...(cookie ? { Cookie: cookie } : {}), ...(data !== undefined ? { 'Content-Type': 'application/json' } : {}) }, ...(data !== undefined ? { body: JSON.stringify(data) } : {}) });
    if (response.headers.has('set-cookie')) cookie = response.headers.get('set-cookie').split(';')[0];
    return { status: response.status, data: await response.json() };
  };
  return { repository, request, base };
}

test('HTTP tenant provisioning requires authentication and an authorized origin', async t => {
  const f = await fixture(t);
  assert.equal((await f.request('/admin/tenants')).status, 401);
  assert.equal((await f.request('/auth/demo', 'POST', {}, 'https://attacker.example')).status, 403);
  assert.equal((await f.request('/session')).data.demo, true);
  assert.equal((await f.request('/auth/demo', 'POST', {})).status, 200);
  const created = await f.request('/admin/tenants', 'POST', { name: 'Atendimento A', mode: 'atendimento' });
  assert.equal(created.status, 201); assert.equal(created.data.tenant.modules.checkout, false); assert.equal(created.data.tenant.modules.propriedades, false);
  const tenants = await f.request('/admin/tenants'); assert.equal(tenants.data.tenants.length, 1);
  const blocked = await f.request(`/tenants/${created.data.tenant.id}/integrations/payments/asaas`, 'PUT', { environment: 'sandbox', credentials: { apiKey: 'unit-key' } });
  assert.equal(blocked.status, 403); assert.equal(blocked.data.code, 'provider_not_allowed');
});

test('HTTP forged permissions, secrets and payment enablement remain server-controlled', async t => {
  const f = await fixture(t); await f.request('/auth/demo', 'POST', {});
  const rejected = await f.request('/admin/tenants', 'POST', { name: 'Fake approval', salesEnabled: true }); assert.equal(rejected.status, 422);
  const created = await f.request('/admin/tenants', 'POST', { name: 'Checkout B', mode: 'atendimento', modules: { checkout: true }, paymentProviders: ['asaas'] });
  const id = created.data.tenant.id;
  const selected = await f.request(`/tenants/${id}/payments/provider`, 'POST', { provider: 'asaas', accountType: 'existing' });
  assert.equal(selected.status, 200); assert.equal(selected.data.tenant.paymentProvider, 'asaas');
  const saved = await f.request(`/tenants/${id}/integrations/payments/asaas`, 'PUT', { environment: 'sandbox', credentials: { apiKey: 'private-unit-key' } });
  assert.equal(saved.status, 200); assert.ok(!JSON.stringify(saved.data).includes('private-unit-key')); assert.ok(!JSON.stringify(saved.data).includes('sealedCredentials'));
  const checked = await f.request(`/tenants/${id}/integrations/payments/asaas/test`, 'POST', {}); assert.equal(checked.data.integration.status, 'failed');
  assert.equal((await f.request(`/tenants/${id}/sales/enable`, 'POST', {})).status, 409);
  await f.request('/auth/logout', 'POST', {}); assert.equal((await f.request('/admin/tenants')).status, 401);
});

test('HTTP suspended users lose existing sessions and old single-tenant routes are not mounted', async t => {
  const f = await fixture(t); const login = await f.request('/auth/demo', 'POST', {});
  for (const path of ['/api/agente/admin/state', '/api/reservapiri/admin/state', '/agente/', '/reservapiri/']) assert.equal((await fetch(new URL(path, f.base))).status, 404);
  const user = await f.repository.getUser(login.data.user.uid);
  await f.repository.putUser(user.uid, { ...user, status: 'suspended' });
  assert.equal((await f.request('/admin/tenants')).status, 403);
});

test('health checks actual persistence and reports a sanitized outage without leaking credentials', async t => {
  const f = await fixture(t);
  f.repository.checkHealth = async () => { throw new Error('private credential must never leave health endpoint'); };
  const response = await fetch(new URL('/api/health', f.base));
  assert.equal(response.status, 503);
  const health = await response.json();
  assert.equal(health.ok, false); assert.equal(health.namespace, 'nagabot/main');
  assert.ok(!JSON.stringify(health).includes('private credential'));
});

test('HTTP payment onboarding exposes released options and enforces one selected provider', async t => {
  const f = await fixture(t);
  assert.equal((await f.request('/providers')).status, 401);
  await f.request('/auth/demo', 'POST', {});
  const catalog = (await f.request('/providers')).data.providers;
  assert.deepEqual(catalog.payments.filter(p => p.released).map(p => p.id).sort(), ['asaas', 'itau']);
  const created = await f.request('/admin/tenants', 'POST', { name: 'One active provider', modules: { checkout: true }, paymentProviders: ['asaas', 'itau'] });
  const id = created.data.tenant.id;
  const before = await f.request(`/tenants/${id}/payments/onboarding`); assert.equal(before.status, 200); assert.equal(before.data.provider, null);
  const noChoice = await f.request(`/tenants/${id}/integrations/payments/asaas`, 'PUT', { environment: 'sandbox', credentials: { apiKey: 'unit-key' } });
  assert.equal(noChoice.status, 409);
  const selected = await f.request(`/tenants/${id}/payments/provider`, 'POST', { provider: 'asaas', accountType: 'new' });
  assert.equal(selected.status, 200); assert.equal(selected.data.tenant.paymentProvider, 'asaas');
  const onboarding = selected.data.paymentOnboarding;
  assert.equal(onboarding.accountCreationMode, 'external'); assert.equal(new URL(onboarding.signupUrl).protocol, 'https:');
  assert.ok(!JSON.stringify(onboarding).includes('account_created'));
  const unconfirmed = await f.request(`/tenants/${id}/payments/provider`, 'POST', { provider: 'itau', accountType: 'existing' });
  assert.equal(unconfirmed.status, 409);
  const forbiddenBank = await f.request(`/tenants/${id}/integrations/payments/itau`, 'PUT', { environment: 'production', credentials: {} });
  assert.equal(forbiddenBank.status, 409);
  const confirmed = await f.request(`/tenants/${id}/payments/provider`, 'POST', { provider: 'itau', accountType: 'existing', confirmChange: true });
  assert.equal(confirmed.status, 200); assert.equal(confirmed.data.tenant.paymentProvider, 'itau'); assert.equal(confirmed.data.tenant.salesEnabled, false);
  const forgedMultiple = await f.request(`/tenants/${id}/payments/provider`, 'POST', { provider: ['itau', 'asaas'], accountType: 'existing' });
  assert.equal(forgedMultiple.status, 422);
});
