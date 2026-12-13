import test from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { createNagabotApp } from '../src/nagabot/app.js';
import { createMemoryRepository } from '../src/nagabot/repository.js';
import { createNagabotAuth } from '../src/nagabot/auth.js';
import { createVault } from '../src/nagabot/vault.js';

async function fixture(t) {
  const repository = createMemoryRepository(), origin = 'http://localhost:8093';
  const auth = createNagabotAuth({ repository, publicUrl: origin, demo: true });
  const { app } = createNagabotApp({ repository, vault: createVault({ masterKey: randomBytes(32) }), auth, publicUrl: origin, registrationOptions: { publicUrl: 'http://localhost:8086' } });
  const server = app.listen(0, '127.0.0.1'); await new Promise(resolve => server.once('listening', resolve));
  t.after(() => new Promise(resolve => { server.closeAllConnections(); server.close(resolve); }));
  const base = `http://127.0.0.1:${server.address().port}`; let cookie = '';
  async function request(path, method = 'GET', data, extra = {}) {
    const response = await fetch(base + path, { method, headers: { Origin: origin, ...(cookie ? { Cookie: cookie } : {}), ...(data === undefined ? {} : { 'Content-Type': 'application/json' }), ...extra }, ...(data === undefined ? {} : { body: JSON.stringify(data) }) });
    if (response.headers.has('set-cookie')) cookie = response.headers.get('set-cookie').split(';')[0];
    const text = await response.text(); return { status: response.status, data: /json/i.test(response.headers.get('content-type')) ? JSON.parse(text) : text, headers: response.headers };
  }
  return { repository, request };
}

test('HTTP registration link crosses the PHP public origin without an admin session; approval is authenticated and idempotent', async t => {
  const f = await fixture(t);
  assert.equal((await f.request('/api/nagabot/admin/registration-invites')).status, 401);
  await f.request('/api/nagabot/auth/demo', 'POST', {});
  const created = await f.request('/api/nagabot/admin/registration-invites', 'POST', { businessName: 'Negócio HTTP fictício' });
  assert.equal(created.status, 201);
  const token = new URL(created.data.registrationUrl).hash.slice('#convite='.length), id = created.data.invitation.id;
  assert.equal((await f.request('/api/piria/registration')).status, 404);
  assert.equal((await f.request('/api/piria/registration?token=' + token, 'GET', undefined, { 'X-Registration-Token': token })).status, 422);
  const headers = { 'X-Registration-Token': token, Cookie: '', Origin: 'http://localhost:8086' };
  const publicInvite = await f.request('/api/piria/registration', 'GET', undefined, headers);
  assert.equal(publicInvite.status, 200); assert.equal(publicInvite.headers.get('cache-control'), 'no-store');
  assert.equal(Object.hasOwn(publicInvite.data, 'submission'), false);
  const payload = { businessName: 'Negócio HTTP fictício', personType: 'pf', legalName: 'Pessoa de teste', document: '52998224725', contactName: 'Responsável fictício', email: 'http@example.test', phone: '+55 62 99999-9999', billingAddress: { street: 'Rua teste', number: '1', district: 'Centro', city: 'Pirenópolis', state: 'GO', zipcode: '72980000', complement: '' }, businessCategory: 'servicos', summary: 'Serviço fictício apenas para teste local.', website: '', instagram: '', acceptedPrivacy: true };
  assert.equal((await f.request('/api/piria/registration', 'POST', payload, { ...headers, Origin: 'https://attacker.invalid' })).status, 403);
  const submitted = await f.request('/api/piria/registration', 'POST', payload, headers);
  assert.equal(submitted.status, 200); assert.equal(submitted.data.received, true); assert.ok(!JSON.stringify(submitted.data).includes(payload.document));
  assert.equal((await f.repository.listTenants()).length, 0);
  const reviewed = await f.request('/api/nagabot/admin/registration-invites/' + id);
  assert.equal(reviewed.data.submission.documentMasked, '***.***.***-25'); assert.equal(Object.hasOwn(reviewed.data.submission, 'document'), false);
  assert.equal((await f.request('/api/nagabot/admin/registration-invites/' + id + '/approve', 'POST', { confirm: true }, { Cookie: '' })).status, 401);
  for (let attempt = 0; attempt < 2; attempt++) assert.equal((await f.request('/api/nagabot/admin/registration-invites/' + id + '/approve', 'POST', { confirm: true })).status, 200);
  assert.equal((await f.repository.listTenants()).length, 1);
  assert.equal((await f.repository.listPlatformBoletos()).length, 0);
});

test('HTTP communication management is private and preview/queue never connects or sends in demo', async t => {
  const f = await fixture(t);
  assert.equal((await f.request('/api/nagabot/admin/communications/state')).status, 401);
  await f.request('/api/nagabot/auth/demo', 'POST', {});
  const state = await f.request('/api/nagabot/admin/communications/state');
  assert.equal(state.status, 200); assert.equal(state.data.templates.length, 4); assert.deepEqual(state.data.queue, []);
  assert.match(state.data.templates.find(row=>row.id==='piria-demonstracao').body,/15 dias/);
  assert.equal((await f.request('/api/nagabot/admin/communications/connection/connect', 'POST', { confirm: true })).status, 409);
  const callback = await f.request('/api/piria/ipag/callback', 'POST', { resource: 'transactions', id: 1 }, { Origin: 'https://not-the-site.invalid' });
  assert.notEqual(callback.status, 403); assert.notEqual(callback.status, 200);
  const page = await f.request('/cadastro/'); assert.equal(page.status, 200); assert.match(page.data, /client-registration\.js/);
});
