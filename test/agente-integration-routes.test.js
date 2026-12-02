import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import express from 'express';
import { createReservaPiri } from '../src/reservapiri/routes.js';
import { defaultSettings } from '../src/reservapiri/store.js';

async function fixture(t) {
  const key = `unit-private-deepseek-${randomUUID()}`, token = 'unit-integration-admin-token-only', requests = [];
  const store = { adminToken: token, data: { version: 1, settings: { ...defaultSettings(), deepseekApiKey: key }, conversations: [], bookings: [], messageIds: [] }, save() {}, close() {} };
  const service = createReservaPiri({ store, publicUrl: 'https://agent.example.test', authEnv: {}, reconcile: false,
    whatsapp: { getStatus: () => ({ status: 'disconnected' }), close() {} },
    payments: { mode: 'demo', integrations: () => ({ mode: 'demo' }) },
    integrationFetch: async (url, options) => {
      requests.push({ url, method: options.method });
      assert.equal(options.headers.Authorization, `Bearer ${key}`);
      assert.equal(options.body, undefined);
      return new Response(JSON.stringify({ object: 'list', data: [{ id: store.data.settings.model }] }));
    } });
  const app = express(); app.use(service.router); const server = app.listen(0, '127.0.0.1'); await once(server, 'listening');
  t.after(async () => { await new Promise(resolve => server.close(resolve)); await service.close(); });
  const base = `http://127.0.0.1:${server.address().port}/api/agente`;
  const request = (path, { body, headers = {}, authenticated = true } = {}) => fetch(base + path, {
    method: body ? 'POST' : 'GET', headers: { ...(authenticated ? { Authorization: `Bearer ${token}` } : {}), ...(body ? { 'Content-Type': 'application/json', Origin: 'https://agent.example.test' } : {}), ...headers }, ...(body ? { body: JSON.stringify(body) } : {}) });
  return { requests, request, key };
}

test('manual AI verification requires admin/origin, accepts only the fixed provider and never performs a completion', async t => {
  const f = await fixture(t), path = '/admin/integrations/check';
  assert.equal((await f.request(path, { body: { provider: 'deepseek' }, authenticated: false })).status, 401);
  assert.equal((await f.request(path, { body: { provider: 'deepseek' }, headers: { Origin: 'https://attacker.example' } })).status, 403);
  for (const body of [{ provider: 'other' }, { provider: 'deepseek', url: 'https://attacker.example' }, { provider: 'deepseek', apiKey: 'client-key' }]) assert.equal((await f.request(path, { body })).status, 422);
  assert.equal(f.requests.length, 0);
  const response = await f.request(path, { body: { provider: 'deepseek' } }); assert.equal(response.status, 200);
  const result = await response.json(); assert.equal(result.deepseek.verified, true); assert.ok(result.deepseek.lastCheckedAt);
  assert.deepEqual(f.requests, [{ url: 'https://api.deepseek.com/models', method: 'GET' }]);
  await f.request(path, { body: { provider: 'deepseek' } });
  assert.equal(f.requests.length, 1, 'Repeated checks reuse the cooldown result');
  const state = await (await f.request('/admin/state')).json();
  assert.equal(state.integrations.deepseek.status, 'verified'); assert.equal(state.integrations.auth.verified, false);
  assert.ok(!JSON.stringify({ result, state }).includes(f.key));
});
