import test from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { createNagabotApp } from '../src/nagabot/app.js';
import { createMemoryRepository } from '../src/nagabot/repository.js';
import { createVault } from '../src/nagabot/vault.js';
import { createMemoryPublicChatBudget } from '../src/nagabot/public-chat-budget.js';

test('authenticated admin routes, trusted WhatsApp drafts and grounded public chat work together', async t => {
  const repository = createMemoryRepository();
  await repository.putUser('root', { status: 'active', platformRole: 'superadmin', memberships: {} });
  await repository.putUser('operator', { status: 'active', platformRole: 'tenant', memberships: {} });
  const prompts = [], publicUrl = 'http://localhost:8096';
  // Header identity is a private unit-test fixture, never an application auth path.
  const auth = { demo: true, verify: req => repository.getUser(req.get('x-unit-user') || 'anonymous') };
  const { app, ambassadors } = createNagabotApp({ repository, auth, vault: createVault({ masterKey: randomBytes(32) }), publicUrl,
    publicChatOptions: { demo: true, budget: createMemoryPublicChatBudget({ demo: true }), env: { PIRIA_DEEPSEEK_API_KEY: 'test-provider-never-real' }, fetchImpl: async (_url, options) => { prompts.push(JSON.parse(options.body).messages[0].content); return Response.json({ choices: [{ message: { content: 'Conforme a fonte pública, consulte os detalhes da atividade.' } }] }); } } });
  const server = app.listen(0, '127.0.0.1'); await new Promise(resolve => server.once('listening', resolve));
  t.after(() => { server.closeAllConnections(); server.close(); });
  const base = `http://127.0.0.1:${server.address().port}`;
  const request = async (path, { user = 'root', method = 'GET', data, origin = publicUrl } = {}) => {
    const response = await fetch(base + path, { method, headers: { ...(user ? { 'x-unit-user': user } : {}), Origin: origin, 'Content-Type': 'application/json' }, ...(data ? { body: JSON.stringify(data) } : {}) });
    return { status: response.status, data: await response.json() };
  };
  const admin = '/api/nagabot/admin/ambassadors';
  assert.equal((await request(admin, { user: null })).status, 401);
  assert.equal((await request(admin, { user: 'operator' })).status, 403);
  const raw = { name: 'Colaborador fictício', phone: '+55 (62) 99999-0011', active: true };
  assert.equal((await request(admin, { method: 'POST', data: raw, origin: 'https://evil.example' })).status, 403);
  const saved = await request(admin, { method: 'POST', data: raw }); assert.equal(saved.status, 200);
  assert.equal((await request(admin + '/receive', { method: 'POST', data: { phone: raw.phone, text: '/contribuir', authenticated: true } })).status, 404);
  const until = new Date(Date.now() + 86400000).toISOString().slice(0, 10);
  let counter = 0;
  for (const text of ['/contribuir', 'Atividade cultural experimental', 'Informação pública de uma atividade cultural fictícia.', 'https://pirenopolis.go.leg.br/atividade-ficticia-de-teste/', until, '/enviar']) await ambassadors.receiveTrusted({ phone: saved.data.ambassador.phone, id: 'http-event-' + counter++, text, authenticated: true });
  const pending = (await request(admin)).data.contributions.find(row => row.status === 'pending'); assert.ok(pending);
  const chat = () => request('/api/piria/chat', { user: null, method: 'POST', data: { message: 'Atividade cultural experimental' } });
  assert.equal((await chat()).status, 200); assert.ok(!prompts.at(-1).includes('Informação pública de uma atividade'));
  const review = `${admin}/contributions/${pending.id}/review`;
  assert.equal((await request(review, { method: 'POST', user: 'operator', data: { decision: 'approved', expectedRevision: pending.revision } })).status, 403);
  const approved = await request(review, { method: 'POST', data: { decision: 'approved', note: 'Fonte conferida no teste isolado.', expectedRevision: pending.revision } });
  assert.equal(approved.status, 200);
  const publicReply = await chat(); assert.equal(publicReply.status, 200); assert.ok(prompts.at(-1).includes('Informação pública de uma atividade'));
  assert.equal(publicReply.data.knowledgeSources[0].id, pending.id);
  assert.ok(!JSON.stringify(publicReply.data).includes(saved.data.ambassador.phone));
  assert.equal((await request(review, { method: 'POST', data: { decision: 'approved', expectedRevision: pending.revision } })).status, 409);
  await request(admin, { method: 'POST', data: { ...raw, active: false, expectedRevision: saved.data.ambassador.revision } });
  const revoked = await ambassadors.receiveTrusted({ phone: raw.phone, id: 'revoked-http-event', text: '/contribuir', authenticated: true });
  assert.equal(revoked.role, 'visitor');
  await repository.putUser('root', { status: 'inactive', platformRole: 'superadmin', memberships: {} });
  assert.equal((await request(admin)).status, 403);
});
