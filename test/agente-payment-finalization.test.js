import test from 'node:test';
import assert from 'node:assert/strict';
import { createEngine } from '../src/reservapiri/engine.js';
import { createPayments } from '../src/reservapiri/payments.js';
import { defaultSettings } from '../src/reservapiri/store.js';
import { defaultProperties, propertySnapshot } from '../src/reservapiri/properties.js';
import { todayInSaoPaulo } from '../src/reservapiri/catalog.js';

const txid = 'RP1234567890123456789012345678';
const timestamp = Date.parse(`${todayInSaoPaulo()}T00:00:00Z`);
const day = offset => new Date(timestamp + offset * 86400000).toISOString().slice(0, 10);
function fixture(t, { paymentStatus = 'paid', pmsStatus = 'pending_api', persisted, mode = 'live', source = 'whatsapp', allowedPhones = [] } = {}) {
  const properties = defaultProperties();
  const quote = { propertyId: 'casa-elizabeth', propertyName: properties[0].name, roomId: 'casa-inteira', roomName: 'Casa Elizabeth inteira',
    arrival: day(7), departure: day(10), adults: 2, kids: 0, ages: [], pets: 0, nights: 3, totalCents: 10000, nightlyCents: 3333,
    source: 'artax', sourceType: 'api', artaxRoomId: '6819', artaxRateplanId: 4534, quotedAt: new Date().toISOString(), expiresAt: new Date(Date.now() + 300000).toISOString() };
  const booking = { id: 'RP-UNIT-LATE', token: 'unit-checkout-token-long-enough', conversationId: 'unit-conversation', propertyId: quote.propertyId,
    property: propertySnapshot(properties[0]), source, mode, quote, guest: { name: 'Pessoa Teste', email: 'unit@example.test', phone: '11912345678' },
    payment: { method: 'pix', provider: mode === 'live' ? 'itau' : 'demo', status: paymentStatus, txid, amountCents: 10000, expiresAt: new Date(Date.now() - 1000).toISOString() },
    status: paymentStatus === 'paid' ? 'paid_pending_artax' : 'awaiting_payment', artax: { status: 'not_sent', bookingId: null }, notification: { status: 'not_required', attempts: 0 },
    createdAt: new Date().toISOString(), expiresAt: quote.expiresAt };
  const data = persisted || { version: 1, settings: { ...defaultSettings(), allowedPhones, enabled: false }, properties,
    conversations: [{ id: booking.conversationId, source, jid: source === 'whatsapp' ? '5511912345678@s.whatsapp.net' : null, propertyId: quote.propertyId,
      status: 'human', messages: [], draft: {}, guest: booking.guest, createdAt: new Date().toISOString() }], bookings: [booking], messageIds: [] };
  const current = data.bookings[0], calls = { bankReads: 0, charges: 0, pms: 0, sent: [], attempts: 0, delays: [] };
  let upstream = { txid, status: 'CONCLUIDA', valor: { original: '100.00' }, pix: [{ txid, valor: '100.00' }] };
  let pms = pmsStatus, failSend = false, failConfirmationCommit = false;
  const payments = createPayments({ mode }, { env: { AGENTE_PAYMENTS_MODE: 'live', PAYMENT_SIMULATE: 'false' },
    config: { itau: { clientId: 'unit', clientSecret: 'unit', pixKey: 'unit', certB64: 'unit', keyB64: 'unit', expiracao: 900 }, rede: { simulate: false, clientId: 'unit', clientSecret: 'unit', maxInstallments: 1 } },
    itau: { async getCob(id) { calls.bankReads++; assert.equal(id, txid); return structuredClone(upstream); }, async createCob() { calls.charges++; assert.fail('Late confirmation must never create a new charge'); } },
    rede: { async authorize() { assert.fail('No card operations in late Pix tests'); }, async capture() { assert.fail('No card capture'); }, async refund() { assert.fail('No refund'); } },
  });
  const store = { data, save() {}, async flush() {
    if (failConfirmationCommit && current.artaxNotification?.status === 'queued') { failConfirmationCommit = false; throw Object.assign(new Error('Injected durable storage failure'), { code: 'AGENTE_STORE_UNAVAILABLE', status: 503 }); }
  } };
  const engine = createEngine({ store, payments, publicUrl: 'https://agent.example.test', allowedPhones,
    whatsapp: { getStatus: () => ({ status: 'connected' }), async setTyping() { return true; }, async send(_jid, payload) { calls.attempts++; if (failSend) { failSend = false; throw new Error('Unit offline'); } calls.sent.push(payload.text); } },
    typingDelay: async ms => { calls.delays.push(ms); },
    pms: { getStatus: () => ({ status: 'configured' }), async createReservation(value) {
      assert.equal(value.payment.status, 'paid'); calls.pms++;
      if (value.mode === 'demo') return { status: 'simulated', bookingId: 'DEMO-UNIT' };
      return pms === 'confirmed' ? { status: 'confirmed', bookingId: '90001', confirmedAt: new Date().toISOString() } : { status: 'pending_api', bookingId: null };
    } }, pricing: { async getQuote() { assert.fail('No new checkout/pricing request in payment reconciliation tests'); }, close() {} },
  });
  t.after(() => engine.close());
  return { engine, data, booking: current, calls, setPms(value) { pms = value; }, setBank(value) { upstream = value; }, failNextSend() { failSend = true; }, failNextConfirmationCommit() { failConfirmationCommit = true; } };
}

for (const paymentStatus of ['expired', 'canceled']) test(`known ${paymentStatus} Pix is authoritatively rechecked by webhook and settles without recreating a charge`, async t => {
  const f = fixture(t, { paymentStatus, pmsStatus: 'confirmed' });
  await f.engine.status(f.booking.token); await f.engine.reconcile(); assert.equal(f.calls.bankReads, 0);
  await f.engine.webhook(['unknown-reference']); assert.equal(f.calls.bankReads, 0);
  await f.engine.webhook([txid]);
  assert.equal(f.calls.bankReads, 1); assert.equal(f.calls.charges, 0);
  assert.equal(f.booking.payment.status, 'paid'); assert.equal(f.booking.status, 'confirmed');
  assert.equal(f.calls.pms, 1); assert.equal(f.calls.sent.length, 1);
  assert.equal(f.booking.artaxNotification.status, 'sent'); assert.equal(f.booking.artaxNotification.via, 'payment_notification');
  await Promise.all([f.engine.webhook([txid]), f.engine.webhook([txid]), f.engine.reconcile()]);
  assert.equal(f.calls.bankReads, 1); assert.equal(f.calls.pms, 1); assert.equal(f.calls.sent.length, 1);
});

for (const mismatch of ['txid', 'amount', 'receipt']) test(`late Pix with mismatched ${mismatch} cannot be marked paid or create a PMS reservation`, async t => {
  const f = fixture(t, { paymentStatus: 'expired', pmsStatus: 'confirmed' });
  f.setBank({ txid: mismatch === 'txid' ? 'WRONG-BANK-ID' : txid, status: 'CONCLUIDA', valor: { original: mismatch === 'amount' ? '100.01' : '100.00' }, pix: [{ txid, valor: mismatch === 'receipt' ? '99.99' : '100.00' }] });
  await assert.rejects(f.engine.webhook([txid]), { status: 409 });
  assert.equal(f.booking.payment.status, 'expired'); assert.equal(f.calls.pms, 0); assert.equal(f.calls.sent.length, 0); assert.equal(f.calls.charges, 0);
});

test('late webhook does not trust callback or assume a bank charge still active was paid', async t => {
  const f = fixture(t, { paymentStatus: 'expired', pmsStatus: 'confirmed' });
  f.setBank({ txid, status: 'ATIVA', valor: { original: '100.00' }, pix: [] });
  await f.engine.webhook([txid]);
  assert.equal(f.booking.payment.status, 'expired'); assert.equal(f.calls.bankReads, 1); assert.equal(f.calls.charges, 0); assert.equal(f.calls.pms, 0);
});

test('late Artax confirmation sends its own persisted notice once after an earlier payment notice, even with AI paused', async t => {
  const f = fixture(t);
  await f.engine.reconcile();
  assert.equal(f.booking.status, 'paid_pending_artax'); assert.equal(f.booking.notification.status, 'sent'); assert.equal(f.calls.sent.length, 1);
  assert.ok(!f.calls.sent[0].includes('90001'));
  f.setPms('confirmed');
  await Promise.all([f.engine.reconcile(), f.engine.retryNotification(f.booking.id), f.engine.status(f.booking.token)]);
  assert.equal(f.booking.status, 'confirmed'); assert.equal(f.calls.pms, 2);
  assert.equal(f.calls.sent.length, 2); assert.match(f.calls.sent[1], /Sua reserva está confirmada/); assert.match(f.calls.sent[1], /Código da reserva: 90001/);
  assert.equal(f.booking.artaxNotification.status, 'sent'); assert.equal(f.booking.artaxNotification.bookingId, '90001');
  assert.ok(f.calls.delays.every(ms => ms >= 3000 && ms <= 5000));
  await f.engine.reconcile(); await f.engine.retryNotification(f.booking.id); assert.equal(f.calls.sent.length, 2);
  const restarted = fixture(t, { persisted: structuredClone(f.data), pmsStatus: 'confirmed' });
  await restarted.engine.reconcile(); await restarted.engine.retryNotification(restarted.booking.id);
  assert.equal(restarted.calls.sent.length, 0); assert.equal(restarted.calls.pms, 0);
});

test('late confirmation retries a failed send without repeating the payment notification', async t => {
  const f = fixture(t); await f.engine.reconcile();
  f.setPms('confirmed'); f.failNextSend(); await f.engine.reconcile();
  assert.equal(f.booking.artaxNotification.status, 'failed'); assert.equal(f.calls.sent.length, 1);
  await f.engine.retryNotification(f.booking.id);
  assert.equal(f.booking.artaxNotification.status, 'sent'); assert.equal(f.calls.sent.length, 2);
  assert.equal(f.calls.sent.filter(text => text.includes('Pagamento confirmado')).length, 1);
  assert.equal(f.calls.sent.filter(text => text.includes('Código da reserva: 90001')).length, 1);
});

test('late confirmation never sends before its queued marker is durably committed', async t => {
  const f = fixture(t); await f.engine.reconcile(); f.setPms('confirmed'); f.failNextConfirmationCommit();
  await assert.rejects(f.engine.retryNotification(f.booking.id), { code: 'AGENTE_STORE_UNAVAILABLE' });
  assert.equal(f.calls.sent.length, 1); assert.equal(f.booking.artaxNotification.status, 'queued');
  await f.engine.retryNotification(f.booking.id); assert.equal(f.calls.sent.length, 2); assert.equal(f.booking.artaxNotification.status, 'sent');
});

test('late reservation notices keep the contact allowlist and demo boundary', async t => {
  const blocked = fixture(t, { pmsStatus: 'confirmed', allowedPhones: ['556282253764'] });
  await blocked.engine.reconcile(); assert.equal(blocked.calls.sent.length, 0); assert.equal(blocked.booking.notification.status, 'blocked_contact');
  const demo = fixture(t, { mode: 'demo', source: 'simulator' }); await demo.engine.reconcile();
  assert.equal(demo.booking.artax.status, 'simulated'); assert.equal(demo.calls.sent.length, 0); assert.equal(demo.calls.bankReads, 0); assert.equal(demo.booking.artaxNotification, undefined);
});

test('legacy payment notices already containing the exact Artax ID are upgraded without duplicate sends', async t => {
  const f = fixture(t, { pmsStatus: 'confirmed' });
  f.booking.artax = { status: 'confirmed', bookingId: '90001' }; f.booking.status = 'confirmed'; f.booking.notification = { status: 'sent', sentAt: new Date().toISOString() };
  f.data.conversations[0].messages.push({ id: 'legacy-notice', role: 'assistant', propertyId: f.booking.propertyId, notification: true, content: '✅ Pagamento confirmado! Reserva 90001: Casa Elizabeth', createdAt: new Date().toISOString() });
  await f.engine.reconcile();
  assert.equal(f.calls.sent.length, 0); assert.equal(f.booking.artaxNotification.status, 'sent');
});
