import test from 'node:test';
import assert from 'node:assert/strict';
import { createEngine } from '../src/reservapiri/engine.js';
import { createPms } from '../src/reservapiri/pms.js';
import { defaultSettings } from '../src/reservapiri/store.js';
import { quoteStay, todayInSaoPaulo } from '../src/reservapiri/catalog.js';

const today = Date.parse(`${todayInSaoPaulo()}T00:00:00Z`);
const date = offset => new Date(today + offset * 86400000).toISOString().slice(0, 10);
const guest = { name: 'Pessoa Teste', email: 'pessoa@example.test', phone: '11912345678' };

function fixture({ persistedMode, currentMode, paymentStatus = 'pending', provider = persistedMode === 'live' ? 'itau' : 'demo', checkoutStyle }) {
  const quote = { ...quoteStay({ roomId: 'casa-inteira', arrival: date(7), departure: date(10), adults: 2, kids: 0 }), source: 'artax', totalCents: 332800,
    quotedAt: new Date().toISOString(), expiresAt: new Date(Date.now() + 300000).toISOString() };
  const old = { id: 'RP-PERSISTED', token: 'old-persisted-checkout-token-123456789', conversationId: 'conversation-migration', quote, guest, mode: persistedMode, status: paymentStatus === 'paid' ? persistedMode === 'demo' ? 'demo_confirmed' : 'paid_pending_artax' : 'awaiting_payment',
    payment: { method: 'pix', provider, status: paymentStatus, txid: 'RP1234567890123456789012345678', amountCents: quote.totalCents, expiresAt: new Date(Date.now() + 900000).toISOString() },
    artax: { status: paymentStatus === 'paid' ? persistedMode === 'demo' ? 'simulated' : 'pending_api' : 'not_sent', bookingId: null },
    createdAt: new Date().toISOString(), expiresAt: quote.expiresAt, notification: { status: paymentStatus === 'paid' ? 'sent' : 'not_required', attempts: 0 } };
  // A JSON round trip represents an existing state.json loaded after the mode changes.
  const data = JSON.parse(JSON.stringify({ settings: { ...defaultSettings(), allowedPhones: [], priceSource: 'artax', deepseekApiKey: 'local-mock-key' }, bookings: [old], messageIds: [], conversations: [{ id: old.conversationId, source: 'whatsapp', jid: '5511912345678@s.whatsapp.net', status: 'active', messages: [], guest, draft: {}, quote, bookingId: old.id }] }));
  const calls = { createPix: 0, checkPix: 0, payCard: 0 };
  const engine = createEngine({ store: { data, save() {} }, publicUrl: 'http://localhost:8091', checkoutStyle, pms: createPms(),
    payments: { mode: currentMode, integrations: () => ({ mode: currentMode, maxInstallments: 3 }),
      async createPix() { calls.createPix++; throw new Error('An old checkout must not create any payment'); },
      async checkPix() { calls.checkPix++; throw new Error('An incompatible pending payment must not be queried'); },
      async payCard() { calls.payCard++; throw new Error('An old checkout must not charge a card'); } },
    whatsapp: { getStatus: () => ({ status: 'disconnected' }), async send() {} }, typingDelay: async () => {},
    pricing: { async getQuote(input) { return { ...structuredClone(quote), ...input, sourceType: 'api' }; }, close() {} },
    deepseek: async ({ execute }) => { await execute('quote', { ...quote, propertyId: 'casa-elizabeth' }); await execute('checkout', { ...guest, method: 'card' }); return ''; },
  });
  return { engine, data, calls, booking: data.bookings[0] };
}

test('Hostinger checkout URL uses a physical root HTML page and preserves the reservation token', async () => {
  const f = fixture({ persistedMode: 'demo', currentMode: 'demo', checkoutStyle: 'query' });
  const booking = f.engine.get(f.booking.token), url = new URL(booking.checkoutUrl);
  assert.equal(url.pathname, '/checkout.html'); assert.equal(url.searchParams.get('token'), f.booking.token);
  assert.deepEqual(f.calls, { createPix: 0, checkPix: 0, payCard: 0 });
  await f.engine.close();
});

for (const [persistedMode, currentMode] of [['demo', 'live'], ['live', 'demo']]) {
  test(`modo ${persistedMode} persistido → ${currentMode}: checkout antigo não cria Pix/cartão e não consulta banco`, async () => {
    const f = fixture({ persistedMode, currentMode });
    await assert.rejects(f.engine.pix(f.booking.token), { status: 409 });
    await assert.rejects(f.engine.card(f.booking.token, { card: {} }), { status: 409 });
    const state = await f.engine.status(f.booking.token);
    assert.equal(state.mode, persistedMode);
    assert.equal(state.payment.status, 'pending');
    await f.engine.webhook([f.booking.payment.txid]);
    await f.engine.reconcile();
    assert.deepEqual(f.calls, { createPix: 0, checkPix: 0, payCard: 0 });
    assert.equal(f.booking.lastBankCheckAt, undefined);
    await f.engine.close();
  });

  test(`modo ${persistedMode} persistido → ${currentMode}: novo checkout tem novo ID/token e modo correto`, async () => {
    const f = fixture({ persistedMode, currentMode });
    const result = await f.engine.receive({ source: 'whatsapp', jid: '5511912345678@s.whatsapp.net', conversationId: f.booking.conversationId, text: 'Preparar um novo checkout' });
    assert.ok(result.booking);
    assert.notEqual(result.booking.id, f.booking.id);
    assert.notEqual(result.booking.token, f.booking.token);
    assert.equal(result.booking.mode, currentMode);
    assert.equal(result.booking.maxInstallments, 3);
    assert.equal(result.booking.quote.sourceType, 'api');
    assert.equal(f.data.bookings.length, 2);
    assert.equal(f.data.bookings[0].mode, persistedMode);
    assert.equal(f.data.bookings[0].payment.status, 'pending');
    assert.deepEqual(f.calls, { createPix: 0, checkPix: 0, payCard: 0 });
    await f.engine.close();
  });

  test(`modo ${persistedMode} pago → ${currentMode}: pedidos de pagamento retornam histórico sem cobrança`, async () => {
    const f = fixture({ persistedMode, currentMode, paymentStatus: 'paid' });
    for (const result of [await f.engine.pix(f.booking.token), await f.engine.card(f.booking.token, { card: {} })]) {
      assert.equal(result.id, f.booking.id);
      assert.equal(result.mode, persistedMode);
      assert.equal(result.payment.status, 'paid');
    }
    assert.deepEqual(f.calls, { createPix: 0, checkPix: 0, payCard: 0 });
    await f.engine.close();
  });
}

test('demonstração antiga ainda permite confirmação manual após ativação live sem consultar banco', async () => {
  const f = fixture({ persistedMode: 'demo', currentMode: 'live' });
  const result = await f.engine.confirmDemo(f.booking.id);
  assert.equal(result.mode, 'demo');
  assert.equal(result.payment.provider, 'demo');
  assert.equal(result.payment.status, 'paid');
  assert.equal(result.payment.simulated, true);
  assert.equal(result.artax.status, 'simulated');
  assert.equal(result.status, 'demo_confirmed');
  assert.deepEqual(f.calls, { createPix: 0, checkPix: 0, payCard: 0 });
  await f.engine.close();
});

test('status ignora provedor Pix incompatível mesmo se o modo persistido coincide com o adapter', async () => {
  for (const [mode, provider] of [['live', 'demo'], ['demo', 'itau']]) {
    const f = fixture({ persistedMode: mode, currentMode: mode, provider });
    const result = await f.engine.status(f.booking.token);
    await f.engine.reconcile();
    assert.equal(result.payment.status, 'pending');
    assert.equal(result.payment.provider, provider);
    assert.equal(f.calls.checkPix, 0);
    await f.engine.close();
  }
});
