import test from 'node:test';
import assert from 'node:assert/strict';
import { createEngine } from '../src/reservapiri/engine.js';
import { defaultSettings } from '../src/reservapiri/store.js';
import { defaultProperties, propertySnapshot } from '../src/reservapiri/properties.js';

const clone = value => JSON.parse(JSON.stringify(value));
function fixture(t) {
  const arrival = new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10);
  const departure = new Date(Date.now() + 9 * 86400000).toISOString().slice(0, 10);
  const properties = defaultProperties();
  const booking = { id: 'RP-DURABILITY', token: 'durability-checkout-token', source: 'whatsapp', conversationId: 'conversation-durable',
    propertyId: 'casa-elizabeth', property: propertySnapshot(properties[0]), mode: 'live', status: 'awaiting_payment',
    guest: { name: 'Pessoa Teste', email: 'pessoa@example.test', phone: '5511912345678' },
    quote: { propertyId: 'casa-elizabeth', propertyName: 'Casa Elizabeth', roomName: 'Casa Elizabeth inteira', roomId: 'casa-inteira',
      artaxRoomId: '6819', artaxRateplanId: 4534, arrival, departure, nights: 2, adults: 2, kids: 0, ages: [], totalCents: 10000, source: 'artax', sourceType: 'api' },
    payment: { method: 'card', status: 'not_created' }, artax: { status: 'not_sent', bookingId: null },
    notification: { status: 'not_required', attempts: 0 }, createdAt: new Date().toISOString(), expiresAt: new Date(Date.now() + 300000).toISOString() };
  const conversation = { id: booking.conversationId, source: 'whatsapp', jid: '5511912345678@s.whatsapp.net', senderPhone: '5511912345678',
    propertyId: 'casa-elizabeth', name: 'Pessoa Teste', status: 'active', guest: clone(booking.guest), draft: {}, messages: [], bookingId: booking.id };
  const data = { version: 1, settings: { ...defaultSettings(), allowedPhones: [] }, properties, conversations: [conversation], bookings: [booking], leads: [], messageIds: [], propertySecrets: {} };
  let persisted = clone(data), failure = () => false;
  const calls = { bank: 0, pms: 0, whatsapp: 0 };
  const store = { data, save() {}, async flush() {
    if (failure(data)) throw Object.assign(new Error('Não foi possível confirmar a persistência.'), { code: 'AGENTE_STORE_UNAVAILABLE', status: 503 });
    persisted = clone(data);
  } };
  const engine = createEngine({ store, publicUrl: 'https://agente.example.test', typingDelay: async () => {},
    pricing: { close() {} },
    payments: { mode: 'live', integrations: () => ({ mode: 'live' }), async payCard() {
      assert.equal(persisted.bookings[0].payment.status, 'processing', 'The bank must receive a request only after its intent is durable');
      calls.bank++; return { provider: 'rede', status: 'paid', tid: 'MOCK-CAPTURE-1', amountCents: 10000 };
    } },
    whatsapp: { getStatus: () => ({ status: 'connected' }), async send() {
      assert.equal(persisted.bookings[0].notification.status, 'queued', 'Notification intent must be durable before WhatsApp send');
      calls.whatsapp++;
    } },
    pms: { integration: { status: 'configured' }, async createReservation() {
      assert.equal(persisted.bookings[0].payment.status, 'paid', 'PMS must not run before the paid state is durable');
      calls.pms++; return { status: 'confirmed', bookingId: 'MOCK-PMS-1' };
    } },
  });
  t.after(async () => { failure = () => false; await engine.close(); });
  return { engine, booking, calls, failWhen(fn) { failure = fn; }, persisted: () => persisted };
}

test('pagamento e confirmação externa aguardam a persistência de seus estados', async t => {
  const f = fixture(t);
  const result = await f.engine.card(f.booking.token, { card: { number: 'local-test-only' }, installments: 1 });
  assert.equal(result.status, 'confirmed');
  assert.deepEqual(f.calls, { bank: 1, pms: 1, whatsapp: 1 });
  assert.equal(f.persisted().bookings[0].notification.status, 'sent');
});

test('falha de persistência antes da cobrança impede banco, PMS e mensagens', async t => {
  const f = fixture(t);
  f.failWhen(data => data.bookings[0].payment.status === 'processing');
  await assert.rejects(() => f.engine.card(f.booking.token, { card: {} }), { code: 'AGENTE_STORE_UNAVAILABLE' });
  assert.deepEqual(f.calls, { bank: 0, pms: 0, whatsapp: 0 });
  assert.equal(f.persisted().bookings[0].payment.status, 'not_created');
});

test('falha após captura preserva paid e referência; recuperação não cobra novamente', async t => {
  const f = fixture(t);
  f.failWhen(data => data.bookings[0].payment.status === 'paid');
  await assert.rejects(() => f.engine.card(f.booking.token, { card: {} }), { code: 'AGENTE_STORE_UNAVAILABLE' });
  assert.equal(f.booking.payment.status, 'paid');
  assert.equal(f.booking.payment.tid, 'MOCK-CAPTURE-1');
  assert.deepEqual(f.calls, { bank: 1, pms: 0, whatsapp: 0 });
  f.failWhen(() => false);
  const result = await f.engine.retryNotification(f.booking.id);
  assert.equal(result.status, 'confirmed');
  assert.deepEqual(f.calls, { bank: 1, pms: 1, whatsapp: 1 });
});

test('reinício preserva contatos e datas de leads já existentes sem gravar todos novamente', async () => {
  const timestamp = '2026-01-01T12:00:00.000Z';
  const data = { version: 1, settings: { ...defaultSettings(), allowedPhones: [] }, properties: defaultProperties(),
    conversations: [{ id: 'historical-conversation', propertyId: 'casa-elizabeth', source: 'simulator', guest: { name: 'Nome antigo' }, messages: [], draft: {}, createdAt: timestamp }],
    leads: [{ id: 'existing-lead', conversationId: 'historical-conversation', propertyId: 'casa-elizabeth', name: 'Nome editado pela equipe', updatedAt: timestamp, createdAt: timestamp, status: 'new' }], bookings: [], messageIds: [] };
  const engine = createEngine({ store: { data, save() {} }, publicUrl: 'https://agente.example.test',
    payments: { mode: 'demo', integrations: () => ({ mode: 'demo' }) }, whatsapp: { getStatus: () => ({ status: 'disconnected' }) },
    pms: { integration: { status: 'pending' } }, pricing: { getStatus: () => ({ status: 'configured' }), close() {} } });
  try { assert.equal(data.leads[0].name, 'Nome editado pela equipe'); assert.equal(data.leads[0].updatedAt, timestamp); }
  finally { await engine.close(); }
});
