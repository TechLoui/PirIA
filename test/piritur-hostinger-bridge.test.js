import test from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import express from 'express';
import rateLimit from 'express-rate-limit';
import { createNagabotApp } from '../src/nagabot/app.js';
import { createMemoryRepository } from '../src/nagabot/repository.js';
import { createVault } from '../src/nagabot/vault.js';
import { createHostingerBridge } from '../src/nagabot/hostinger-bridge.js';
import { panelApiPath, panelApiUrl, panelPublicBase } from '../src/nagabot/panel-address.js';

const publicUrl = 'https://piritur.com.br/painel/', key = 'unit-bridge-' + 'x'.repeat(40);
async function listen(t, app) {
  const server = app.listen(0, '127.0.0.1'); await new Promise(resolve => server.once('listening', resolve));
  t.after(() => new Promise(resolve => { server.closeAllConnections(); server.close(resolve); }));
  return `http://127.0.0.1:${server.address().port}`;
}
async function fixture(t, bridgeRequired = true) {
  const repository = createMemoryRepository();
  const auth = { demo: false, verify: async () => null, accessIdentity: { configured: false } };
  const { app } = createNagabotApp({ repository, auth, vault: createVault({ masterKey: randomBytes(32) }), publicUrl, bridgeKey: key, bridgeRequired, healthCacheMs: 0 });
  return { base: await listen(t, app), repository };
}

test('worker pages redirect to the configured panel and private APIs reject missing or forged bridge credentials', async t => {
  const { base } = await fixture(t);
  for (const path of ['/', '/index.html', '/styles.css']) {
    const response = await fetch(base + path, { redirect: 'manual' });
    assert.equal(response.status, 302); assert.equal(response.headers.get('location'), publicUrl);
    assert.equal(response.headers.get('cache-control'), 'no-store');
  }
  const activation = await fetch(base + '/ativar/', { redirect: 'manual' });
  assert.equal(activation.headers.get('location'), publicUrl + 'ativar/');
  for (const headers of [{}, { 'X-Piritur-Bridge': 'forged', 'X-Piritur-Client-IP': '198.51.100.80' }]) {
    const response = await fetch(base + '/api/nagabot/session', { headers, redirect: 'manual' });
    assert.equal(response.status, 404); assert.equal(response.headers.has('location'), false);
    assert.deepEqual(await response.json(), { error: 'Página não encontrada.', code: 'NOT_FOUND' });
  }
});

test('an authenticated transport still requires a user session and enforces the public site origin', async t => {
  const { base } = await fixture(t), headers = { 'X-Piritur-Bridge': key };
  const session = await fetch(base + '/api/nagabot/session', { headers });
  assert.equal(session.status, 200); assert.equal((await session.json()).authenticated, false);
  const protectedResponse = await fetch(base + '/api/nagabot/admin/tenants', { headers });
  assert.equal(protectedResponse.status, 401);
  const crossSite = await fetch(base + '/api/nagabot/auth/login', { method: 'POST', headers: { ...headers, Origin: 'https://attacker.example', 'Content-Type': 'application/json' }, body: '{}' });
  assert.equal(crossSite.status, 403); assert.equal((await crossSite.json()).code, 'ORIGIN_REJECTED');
});

test('staged rollout redirects the worker UI while legacy site APIs remain usable until the PHP upload is verified', async t => {
  const { base } = await fixture(t, false);
  for (const method of ['GET', 'HEAD']) {
    const page = await fetch(base + '/', { method, redirect: 'manual' });
    assert.equal(page.status, 302); assert.equal(page.headers.get('location'), publicUrl);
  }
  const activation = await fetch(base + '/ativar/', { redirect: 'manual' });
  assert.equal(activation.headers.get('location'), publicUrl + 'ativar/');
  const session = await fetch(base + '/api/nagabot/session', { redirect: 'manual' });
  assert.equal(session.status, 200); assert.equal(session.headers.has('location'), false);
  assert.equal((await session.json()).authenticated, false);
  const protectedResponse = await fetch(base + '/api/nagabot/admin/tenants');
  assert.equal(protectedResponse.status, 401);
  const status = await fetch(base + '/api/piria/chat');
  assert.equal(status.status, 200); assert.equal(typeof (await status.json()).available, 'boolean');
});

test('public worker health checks report only availability, including a sanitized persistence failure', async t => {
  const { base, repository } = await fixture(t);
  const ready = await fetch(base + '/api/health'); assert.equal(ready.status, 200); assert.deepEqual(await ready.json(), { ok: true });
  const internal = await fetch(base + '/api/health', { headers: { 'X-Piritur-Bridge': key } });
  assert.equal((await internal.json()).namespace, 'nagabot/main');
  repository.checkHealth = async () => { throw Error('private storage configuration'); };
  const failed = await fetch(base + '/api/health'); assert.equal(failed.status, 503); assert.deepEqual(await failed.json(), { ok: false });
});

test('only an authenticated PHP bridge can supply a visitor address to request limiting', async t => {
  const app = express(); app.use(createHostingerBridge({ key, required: false, publicUrl }).middleware);
  app.get('/api/ip', (req, res) => res.json({ ip: req.ip }));
  app.get('/api/limited', rateLimit({ windowMs: 60000, limit: 2, standardHeaders: 'draft-7', legacyHeaders: false }), (_req, res) => res.json({ ok: true }));
  const base = await listen(t, app);
  const forged = await fetch(base + '/api/ip', { headers: { 'X-Piritur-Client-IP': '198.51.100.80' } });
  assert.notEqual((await forged.json()).ip, '198.51.100.80');
  const invalid = await fetch(base + '/api/ip', { headers: { 'X-Piritur-Bridge': key, 'X-Piritur-Client-IP': '198.51.100.80,127.0.0.1' } });
  assert.notEqual((await invalid.json()).ip, '198.51.100.80,127.0.0.1');
  const ipv6 = await fetch(base + '/api/ip', { headers: { 'X-Piritur-Bridge': key, 'X-Piritur-Client-IP': '2001:db8::123' } });
  assert.equal((await ipv6.json()).ip, '2001:db8::123');
  const visitor = address => ({ 'X-Piritur-Bridge': key, 'X-Piritur-Client-IP': address });
  assert.equal((await fetch(base + '/api/limited', { headers: visitor('198.51.100.80') })).status, 200);
  assert.equal((await fetch(base + '/api/limited', { headers: visitor('198.51.100.80') })).status, 200);
  assert.equal((await fetch(base + '/api/limited', { headers: visitor('198.51.100.80') })).status, 429);
  assert.equal((await fetch(base + '/api/limited', { headers: visitor('198.51.100.81') })).status, 200);
});

test('a required bridge fails closed without a valid key and public addresses retain the panel path', () => {
  assert.throws(() => createHostingerBridge({ required: true, publicUrl }), /chave privada/);
  assert.throws(() => createHostingerBridge({ required: true, key: 'short', publicUrl }), /chave privada/);
  assert.equal(panelPublicBase('https://piritur.com.br/painel').href, publicUrl);
  assert.equal(panelApiPath(publicUrl, '/api/nagabot/session'), '/painel/api/nagabot/session');
  assert.equal(panelApiUrl(publicUrl, '/api/piria/media/a/id'), 'https://piritur.com.br/painel/api/piria/media/a/id');
  for (const value of ['https://user:secret@piritur.com.br/painel/', 'https://piritur.com.br/painel/?key=secret', 'https://piritur.com.br/painel/#secret', 'http://piritur.com.br/painel/']) assert.throws(() => panelPublicBase(value));
});
