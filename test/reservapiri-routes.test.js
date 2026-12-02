import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import { once } from 'node:events';
import { randomBytes } from 'node:crypto';
import { createReservaPiri } from '../src/reservapiri/routes.js';
import { defaultSettings } from '../src/reservapiri/store.js';

const adminToken = 'reservapiri-http-test-secret-token';
const adminHeaders = { Authorization: `Bearer ${adminToken}` };

async function fixture(t, { connected = false } = {}) {
  const calls = { connected: 0, disconnected: 0, closed: 0, saved: 0, checked: 0, created: 0, pms: 0, sent: [] };
  const data = { settings: { ...defaultSettings(), allowedPhones: [], priceSource: 'demo' }, conversations: [], bookings: [], messageIds: [] };
  const store = { data, adminToken, save() { calls.saved++; }, close() { calls.closed++; } };
  let whatsappStatus = { status: connected ? 'connected' : 'disconnected', qrDataUrl: null, phone: connected ? '5511912345678' : null, lastError: null };
  const whatsapp = {
    getStatus: () => ({ ...whatsappStatus }),
    async connect() { calls.connected++; whatsappStatus = { ...whatsappStatus, status: 'qr', qrDataUrl: 'data:image/png;base64,REVNTw==' }; },
    async disconnect() { calls.disconnected++; whatsappStatus = { ...whatsappStatus, status: 'disconnected', qrDataUrl: null }; },
    async close() {},
    async send(jid, message) { if (!connected) assert.fail('HTTP test must not send WhatsApp messages'); calls.sent.push({ jid, message }); },
  };
  const payments = {
    mode: 'demo',
    integrations: () => ({ mode: 'demo', pix: { provider: 'demo', configured: true }, card: { provider: 'demo', configured: true }, liveEnabled: false }),
    async createPix({ amountCents }) {
      calls.created++;
      return { provider: 'demo', txid: 'DEMO12345678901234567890123456', copyPaste: 'RESERVAPIRI DEMONSTRACAO SEM VALOR BANCARIO', qrDataUrl: 'data:image/png;base64,REVNTw==', expiresAt: new Date(Date.now() + 600000).toISOString(), status: 'pending', amountCents };
    },
    async checkPix(payment) { calls.checked++; return { ...payment }; },
    async payCard() { assert.fail('Demo HTTP test must not charge a card'); },
  };
  const pms = {
    integration: { status: 'pending_api' },
    async createReservation() { calls.pms++; return { status: 'simulated', bookingId: `DEMO-HTTP-${calls.pms}` }; },
  };
  const service = createReservaPiri({ publicUrl: 'http://reservapiri.test', store, payments, whatsapp, mode: 'demo', reconcile: false,
    engineOptions: { pms, typingDelay: async () => {}, deepseek: async () => { throw new Error('No external model calls in HTTP tests'); } } });
  const app = express();
  app.use(service.router);
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const origin = `http://127.0.0.1:${server.address().port}`;
  t.after(async () => {
    await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
    await service.close();
  });
  const request = (url, { method = 'GET', headers = {}, body } = {}) => fetch(`${origin}${url}`, { method, headers: { ...headers, ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
  function booking() {
    const id = `RP-HTTP-${data.bookings.length + 1}`;
    const token = randomBytes(24).toString('hex');
    const conversationId = `conversation-${id}`;
    data.conversations.push({ id: conversationId, source: 'simulator', name: 'Teste HTTP', status: 'active', messages: [], guest: {}, draft: {}, updatedAt: new Date().toISOString() });
    const b = { id, token, conversationId, quote: { roomId: 'casa-inteira', roomName: 'Casa Elizabeth inteira', arrival: '2026-12-10', departure: '2026-12-12', nights: 2, adults: 2, kids: 0, totalCents: 180000 },
      guest: { name: 'Pessoa Teste', email: 'pessoa@example.test', phone: '11912345678' }, status: 'awaiting_payment', payment: { method: 'pix', status: 'not_created' }, artax: { status: 'not_sent', bookingId: null }, mode: 'demo',
      createdAt: new Date().toISOString(), expiresAt: new Date(Date.now() + 1800000).toISOString(), notification: { status: 'not_required', attempts: 0 } };
    data.bookings.push(b);
    return b;
  }
  return { data, calls, service, request, booking, origin };
}

test('HTTP painel exige Bearer e não aceita token na URL', async t => {
  const f = await fixture(t);
  for (const headers of [{}, { Authorization: 'Bearer token-invalido' }]) {
    const response = await f.request('/api/reservapiri/admin/state', { headers });
    assert.equal(response.status, 401);
    assert.match((await response.json()).error, /token/i);
  }
  const queryToken = await f.request(`/api/reservapiri/admin/state?token=${adminToken}`);
  assert.equal(queryToken.status, 401);
  const authorized = await f.request('/api/reservapiri/admin/state', { headers: adminHeaders });
  assert.equal(authorized.status, 200);
  assert.equal(authorized.headers.get('cache-control'), 'no-store');
  const state = await authorized.json();
  assert.equal(state.settings.agentName, 'Agente Zanotto');
  assert.equal(state.whatsapp.status, 'disconnected');
  assert.ok(!JSON.stringify(state).includes(adminToken));
  assert.equal(f.calls.connected, 0, 'Read-only state must not connect WhatsApp');
});

test('HTTP CSRF rejeita mutações de outra origem e aceita origem do próprio serviço', async t => {
  const f = await fixture(t);
  const rejected = await f.request('/api/reservapiri/admin/settings', { method: 'PATCH', headers: { ...adminHeaders, Origin: 'https://attacker.example' }, body: { enabled: false } });
  assert.equal(rejected.status, 403);
  assert.equal(f.data.settings.enabled, true);
  const accepted = await f.request('/api/reservapiri/admin/settings', { method: 'PATCH', headers: { ...adminHeaders, Origin: f.origin }, body: { enabled: false } });
  assert.equal(accepted.status, 200);
  assert.equal((await accepted.json()).settings.enabled, false);
  const canonicalOrigin = await f.request('/api/reservapiri/admin/settings', { method: 'PATCH', headers: { ...adminHeaders, Origin: 'http://reservapiri.test' }, body: { enabled: true } });
  assert.equal(canonicalOrigin.status, 200);
  assert.equal(f.data.settings.enabled, true);
});

test('HTTP conectar e desconectar WhatsApp são ações autenticadas explícitas', async t => {
  const f = await fixture(t);
  const blocked = await f.request('/api/reservapiri/admin/whatsapp/connect', { method: 'POST', body: {} });
  assert.equal(blocked.status, 401);
  assert.equal(f.calls.connected, 0);
  const connect = await f.request('/api/reservapiri/admin/whatsapp/connect', { method: 'POST', headers: adminHeaders, body: {} });
  assert.equal(connect.status, 200);
  assert.equal((await connect.json()).status, 'qr');
  const disconnect = await f.request('/api/reservapiri/admin/whatsapp/disconnect', { method: 'POST', headers: adminHeaders, body: {} });
  assert.equal(disconnect.status, 200);
  assert.equal((await disconnect.json()).status, 'disconnected');
  assert.deepEqual([f.calls.connected, f.calls.disconnected], [1, 1]);
});

test('HTTP pausa e reativa respostas mantendo a sessão conectada sem reconectar nem fazer logout', async t => {
  const f = await fixture(t, { connected: true });
  const initialSession = f.service.engine.state().whatsapp;
  const paused = await f.request('/api/reservapiri/admin/settings', { method: 'PATCH', headers: adminHeaders, body: { enabled: false } });
  assert.equal(paused.status, 200);
  assert.equal((await paused.json()).settings.enabled, false);
  const incoming = { source: 'whatsapp', jid: '5511999990000@s.whatsapp.net', name: 'Amigo Teste' };
  const quiet = await f.service.engine.receive({ ...incoming, id: 'paused-message', text: 'Olá, gostaria de reservar.' });
  assert.equal(quiet.paused, true);
  assert.equal(f.calls.sent.length, 0);
  assert.deepEqual(f.service.engine.state().whatsapp, initialSession);
  const resumed = await f.request('/api/reservapiri/admin/settings', { method: 'PATCH', headers: adminHeaders, body: { enabled: true } });
  assert.equal(resumed.status, 200);
  const active = await resumed.json();
  assert.equal(active.settings.enabled, true);
  assert.deepEqual(active.whatsapp, initialSession);
  await f.service.engine.receive({ ...incoming, id: 'resumed-message', text: 'Gostaria de reservar a casa.' });
  assert.equal(f.calls.sent.length, 1);
  assert.equal(f.calls.sent[0].jid, incoming.jid);
  assert.deepEqual(f.service.engine.state().whatsapp, initialSession);
  assert.equal(f.calls.connected, 0);
  assert.equal(f.calls.disconnected, 0);
  assert.equal(f.calls.closed, 0);
});

test('HTTP checkout exige token aleatório da reserva e devolve só a reserva correspondente', async t => {
  const f = await fixture(t);
  const first = f.booking(), second = f.booking();
  second.guest.name = 'Outro Hospede Exclusivo';
  const missing = await f.request('/api/reservapiri/checkout/token-inexistente');
  assert.equal(missing.status, 404);
  const publicBooking = await f.request(`/api/reservapiri/checkout/${first.token}`);
  assert.equal(publicBooking.status, 200);
  assert.equal(publicBooking.headers.get('cache-control'), 'no-store');
  assert.equal(publicBooking.headers.get('referrer-policy'), 'no-referrer');
  const body = await publicBooking.json();
  assert.equal(body.id, first.id);
  assert.equal(body.guest.name, first.guest.name);
  assert.ok(!JSON.stringify(body).includes(second.token));
  assert.ok(!JSON.stringify(body).includes(second.guest.name));
  const guessedById = await f.request(`/api/reservapiri/checkout/${first.id}`);
  assert.equal(guessedById.status, 404);
});

test('HTTP hóspede não altera preço/status e mutação pública também aplica anti-CSRF', async t => {
  const f = await fixture(t), b = f.booking();
  const blocked = await f.request(`/api/reservapiri/checkout/${b.token}/guest`, { method: 'PATCH', headers: { Origin: 'https://attacker.example' }, body: { name: 'Alterado' } });
  assert.equal(blocked.status, 403);
  assert.equal(b.guest.name, 'Pessoa Teste');
  const response = await f.request(`/api/reservapiri/checkout/${b.token}/guest`, { method: 'PATCH', headers: { Origin: f.origin }, body: { name: 'Nome atualizado', totalCents: 1, quote: { totalCents: 1 }, payment: { status: 'paid' }, status: 'confirmed' } });
  assert.equal(response.status, 200);
  const updated = await response.json();
  assert.equal(updated.guest.name, 'Nome atualizado');
  assert.equal(updated.quote.totalCents, 180000);
  assert.equal(updated.status, 'awaiting_payment');
  assert.equal(updated.payment.status, 'not_created');
});

test('HTTP Pix usa valor interno e callback forjado não confirma pagamento demo', async t => {
  const f = await fixture(t), b = f.booking();
  const created = await f.request(`/api/reservapiri/checkout/${b.token}/pix`, { method: 'POST', body: { amountCents: 1, status: 'paid' } });
  assert.equal(created.status, 201);
  const awaiting = await created.json();
  assert.equal(awaiting.payment.amountCents, 180000);
  assert.equal(awaiting.payment.status, 'pending');
  const repeated = await f.request(`/api/reservapiri/checkout/${b.token}/pix`, { method: 'POST', body: {} });
  assert.equal(repeated.status, 201);
  assert.equal(f.calls.created, 1);
  const forged = await f.request('/api/reservapiri/webhooks/itau/pix', { method: 'POST', body: { status: 'CONCLUIDA', pix: [{ txid: b.payment.txid, valor: '1800.00', status: 'paid' }] } });
  assert.equal(forged.status, 200);
  assert.deepEqual(await forged.json(), { received: true });
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(b.payment.status, 'pending');
  assert.equal(f.calls.checked, 0, 'Webhook must not consult/confirm demo transactions');
  assert.equal(f.calls.pms, 0);
  const status = await f.request(`/api/reservapiri/checkout/${b.token}/status`);
  assert.equal(status.status, 200);
  assert.equal((await status.json()).payment.status, 'pending');
  assert.equal(f.calls.checked, 1);
});

test('HTTP confirmação demonstrativa exige administrador e é idempotente', async t => {
  const f = await fixture(t), b = f.booking();
  const blocked = await f.request(`/api/reservapiri/admin/bookings/${b.id}/confirm-demo`, { method: 'POST', body: {} });
  assert.equal(blocked.status, 401);
  assert.equal(b.payment.status, 'not_created');
  for (let i = 0; i < 2; i++) {
    const confirmed = await f.request(`/api/reservapiri/admin/bookings/${b.id}/confirm-demo`, { method: 'POST', headers: adminHeaders, body: {} });
    assert.equal(confirmed.status, 200);
    const result = await confirmed.json();
    assert.equal(result.payment.status, 'paid');
    assert.equal(result.payment.simulated, true);
    assert.equal(result.artax.status, 'simulated');
  }
  assert.equal(f.calls.pms, 1);
  assert.equal(f.data.conversations[0].messages.filter(m => m.notification).length, 1);
});

test('HTTP cartão no modo demonstração não chama a adquirente', async t => {
  const f = await fixture(t), b = f.booking();
  const result = await f.request(`/api/reservapiri/checkout/${b.token}/card`, { method: 'POST', body: { id: 'forged', amountCents: 1, card: {} } });
  assert.equal(result.status, 409);
  assert.match((await result.json()).error, /demonstra[cç][aã]o/i);
  assert.equal(b.payment.status, 'not_created');
});

test('HTTP configurações não expõem chave DeepSeek e erros não vazam conteúdo interno', async t => {
  const f = await fixture(t);
  const secret = 'unit-test-deepseek-secret-123';
  const response = await f.request('/api/reservapiri/admin/settings', { method: 'PATCH', headers: adminHeaders, body: { deepseekApiKey: secret } });
  assert.equal(response.status, 200);
  const text = await response.text();
  assert.ok(!text.includes(secret));
  assert.equal(JSON.parse(text).settings.deepseekConfigured, true);
  const unknown = await f.request('/api/reservapiri/missing-route');
  assert.equal(unknown.status, 404);
  assert.deepEqual(await unknown.json(), { error: 'Rota não encontrada.' });
  const malformed = await fetch(`${f.origin}/api/reservapiri/admin/settings`, { method: 'PATCH', headers: { ...adminHeaders, 'Content-Type': 'application/json' }, body: '{invalid json' });
  assert.equal(malformed.status, 400);
});

test('HTTP arquivos estáticos e checkout externo são servidos com proteção contra referência e travessia', async t => {
  const f = await fixture(t);
  const index = await f.request('/reservapiri/');
  assert.equal(index.status, 200);
  assert.match(index.headers.get('content-type'), /text\/html/);
  assert.match(await index.text(), /Agente Zanotto/i);
  assert.equal(index.headers.get('referrer-policy'), 'no-referrer');
  assert.equal(index.headers.get('x-content-type-options'), 'nosniff');
  for (const filename of ['app.js', 'styles.css']) {
    const response = await f.request(`/reservapiri/${filename}`);
    assert.equal(response.status, 200, `Static ${filename} must load`);
  }
  const checkout = await f.request('/reservapiri/checkout/any-unguessed-token');
  assert.equal(checkout.status, 200);
  assert.equal(checkout.headers.get('cache-control'), 'no-store');
  assert.match(await checkout.text(), /Agente Zanotto/i);
  for (const url of ['/reservapiri/.env', '/reservapiri/%2e%2e%2f%2e%2e%2fsrc/config.js', '/reservapiri/%2e%2e%2f%2e%2e%2f.reservapiri/state.json']) {
    const response = await f.request(url);
    assert.equal(response.status, 404, 'Private server files must never be static');
  }
});

test('HTTP Agente canonical paths preserve authorization and legacy aliases', async t => {
  const f = await fixture(t);
  const root = await fetch(`${f.origin}/`, { redirect: 'manual' });
  assert.equal(root.status, 302);
  assert.equal(root.headers.get('location'), '/agente/');
  const page = await f.request('/agente/');
  assert.equal(page.status, 200);
  const blocked = await f.request('/api/agente/admin/state');
  assert.equal(blocked.status, 401);
  const response = await f.request('/api/agente/admin/state', { headers: adminHeaders });
  assert.equal(response.status, 200);
  const state = await response.json();
  assert.equal(state.settings.agentName, 'Agente Zanotto');
  assert.equal(state.properties.length, 2);
  assert.equal(state.properties.find(p => p.id === 'casa-jardim-piri').pendingInformation, false);
  assert.equal(state.properties.find(p => p.id === 'casa-jardim-piri').capacity, 9);
  assert.ok(Array.isArray(state.leads));
  assert.equal(state.reports.metrics.revenueCents, 0);
  const unknown = await f.request('/api/agente/missing');
  assert.equal(unknown.status, 404);
  const csrf = await f.request('/api/agente/admin/properties', { method: 'POST', headers: { ...adminHeaders, Origin: 'https://attacker.example' }, body: { id: 'bad', name: 'Não autorizado' } });
  assert.equal(csrf.status, 403);
});

test('HTTP properties CRUD and write-only Artax credentials return sanitized flags', async t => {
  const f = await fixture(t);
  const created = await f.request('/api/agente/admin/properties', { method: 'POST', headers: adminHeaders, body: { id: 'casa-http-teste', name: 'Casa HTTP Teste', priceSource: 'pending' } });
  assert.equal(created.status, 201);
  assert.equal((await created.json()).pendingInformation, true);
  const patched = await f.request('/api/agente/admin/properties/casa-http-teste', { method: 'PATCH', headers: adminHeaders, body: { description: 'Descrição administrativa', capacity: 4, brief: 'Briefing administrativo de teste.', priceSource: 'demo', nightlyCents: 120000, photos: [] } });
  assert.equal(patched.status, 200);
  assert.equal((await patched.json()).configured, true);
  const privateKey = 'private-key-http-test-only';
  const unauthorized = await f.request('/api/agente/admin/properties/casa-http-teste/credentials', { method: 'PATCH', body: { apiKey: privateKey } });
  assert.equal(unauthorized.status, 401);
  const credentials = await f.request('/api/agente/admin/properties/casa-http-teste/credentials', { method: 'PATCH', headers: adminHeaders, body: { apiKey: privateKey, publicKey: 'public-key-http-test-only' } });
  assert.equal(credentials.status, 200);
  assert.deepEqual(await credentials.json(), { propertyId: 'casa-http-teste', configured: true, publicKeyConfigured: true, pmsWriteEnabled: false });
  const stateResponse = await f.request('/api/agente/admin/state', { headers: adminHeaders });
  const stateText = await stateResponse.text();
  assert.ok(!stateText.includes(privateKey));
  assert.ok(!stateText.includes('public-key-http-test-only'));
  const properties = await f.request('/api/reservapiri/admin/properties', { headers: adminHeaders });
  assert.ok((await properties.json()).some(p => p.id === 'casa-http-teste' && p.apiConfigured));
  const removed = await f.request('/api/agente/admin/properties/casa-http-teste', { method: 'DELETE', headers: adminHeaders });
  assert.equal(removed.status, 200);
  assert.equal((await removed.json()).deleted, true);
  assert.equal(f.data.propertySecrets['casa-http-teste'], undefined);
});

test('HTTP laboratory property routing, separate leads, human handoff and filtered reports are functional', async t => {
  const f = await fixture(t);
  const simulation = await f.request('/api/agente/admin/simulate', { method: 'POST', headers: adminHeaders, body: { propertyId: 'casa-jardim-piri', text: 'Quero saber sobre esta casa', name: 'Pessoa Laboratório' } });
  assert.equal(simulation.status, 200);
  const result = await simulation.json();
  assert.equal(result.conversation.propertyId, 'casa-jardim-piri');
  assert.equal(result.booking, null);
  const leadResponse = await f.request('/api/agente/admin/leads?propertyId=casa-jardim-piri&source=simulator', { headers: adminHeaders });
  const leads = await leadResponse.json();
  assert.equal(leads.length, 1);
  assert.notEqual(leads[0].id, result.conversation.id);
  const changed = await f.request(`/api/agente/admin/leads/${leads[0].id}`, { method: 'PATCH', headers: adminHeaders, body: { status: 'qualified', tags: ['retornar'], notes: 'Solicitou informações da casa.' } });
  assert.equal(changed.status, 200);
  assert.equal((await changed.json()).status, 'qualified');
  const human = await f.request(`/api/agente/admin/conversations/${result.conversation.id}/human`, { method: 'POST', headers: adminHeaders, body: {} });
  assert.equal((await human.json()).status, 'human');
  const resumed = await f.request(`/api/agente/admin/conversations/${result.conversation.id}/resume`, { method: 'POST', headers: adminHeaders, body: {} });
  assert.equal((await resumed.json()).status, 'active');
  const waOnly = await f.request('/api/agente/admin/conversations?source=whatsapp', { headers: adminHeaders });
  assert.deepEqual(await waOnly.json(), []);
  const reports = await f.request('/api/agente/admin/reports?propertyId=casa-jardim-piri&source=all', { headers: adminHeaders });
  const report = await reports.json();
  assert.equal(report.metrics.conversations, 1);
  assert.equal(report.metrics.leads, 1);
  assert.equal(report.metrics.revenueCents, 0);
  const realOnly = await f.request('/api/agente/admin/reports', { headers: adminHeaders });
  assert.equal((await realOnly.json()).metrics.conversations, 0);
  const invalid = await f.request('/api/agente/admin/reports?to=invalid', { headers: adminHeaders });
  assert.equal(invalid.status, 422);
  const archived = await f.request('/api/agente/admin/properties/casa-jardim-piri', { method: 'DELETE', headers: adminHeaders });
  const item = await archived.json();
  assert.equal(item.deleted, false);
  assert.equal(item.enabled, false);
});
