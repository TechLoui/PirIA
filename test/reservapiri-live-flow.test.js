import test from 'node:test';
import assert from 'node:assert/strict';
import { createEngine } from '../src/reservapiri/engine.js';
import { createPayments } from '../src/reservapiri/payments.js';
import { createPms } from '../src/reservapiri/pms.js';
import { defaultSettings } from '../src/reservapiri/store.js';
import { quoteStay, todayInSaoPaulo } from '../src/reservapiri/catalog.js';

const today = Date.parse(`${todayInSaoPaulo()}T00:00:00Z`);
const date = offset => new Date(today + offset * 86400000).toISOString().slice(0, 10);
const stay = { roomId: 'casa-inteira', arrival: date(7), departure: date(10), adults: 2, kids: 0 };
const guest = { name: 'Pessoa Teste', email: 'pessoa@example.test', phone: '11912345678' };

async function fixture({ method = 'pix', cardFailure } = {}) {
  const data = { settings: { ...defaultSettings(), allowedPhones: [], priceSource: 'artax', deepseekApiKey: 'local-mock-key' }, conversations: [], bookings: [], messageIds: [] };
  const calls = { charge: [], query: [], notifications: [], pms: 0, cards: 0 };
  let paid = false, mismatch = false;
  const realAdapterWithMockBank = createPayments({ mode: 'live' }, {
    config: { itau: { clientId: 'local-test', clientSecret: 'local-test', pixKey: 'local-test', certB64: 'local-test', keyB64: 'local-test', expiracao: 900 }, rede: { simulate: false, clientId: 'local-test', clientSecret: 'local-test', maxInstallments: 4 } },
    env: { RESERVAPIRI_PAYMENTS_MODE: 'live' },
    qrToDataURL: async () => 'data:image/png;base64,VEVTVA==',
    itau: {
      async createCob(args) { calls.charge.push(args); return { txid: args.txid, pixCopiaECola: 'LOCAL-BANK-MOCK-ONLY' }; },
      async getCob(txid) { calls.query.push(txid); return { txid, valor: { original: '3328.00' }, status: paid ? 'CONCLUIDA' : 'ATIVA', pix: paid ? [{ txid, valor: mismatch ? '0.01' : '3328.00' }] : [] }; },
    },
  });
  const payments = cardFailure ? { ...realAdapterWithMockBank, async payCard() { calls.cards++; if (calls.cards === 1) throw cardFailure; return { provider: 'rede', status: 'paid', tid: 'TID-SUCCESS', amountCents: 332800 }; } } : realAdapterWithMockBank;
  const localPms = createPms();
  const engine = createEngine({ store: { data, save() {} }, payments, publicUrl: 'http://localhost:8091', typingDelay: async () => {},
    pms: { ...localPms, async createReservation(booking) { calls.pms++; return localPms.createReservation(booking); } },
    whatsapp: { getStatus: () => ({ status: 'connected' }), async send(jid, message) { calls.notifications.push({ jid, message }); } },
    pricing: { async getQuote(input) { const validated = quoteStay(input); return { ...validated, totalCents: 332800, nightlyCents: 110933, source: 'artax', sourceType: 'api', sourceUrl: 'https://artaxnet.com/pms-api/v1/rooms/availability', rateplanName: 'Casa da Matriz', quotedAt: new Date().toISOString(), expiresAt: new Date(Date.now() + 300000).toISOString() }; }, close() {} },
    deepseek: async ({ execute }) => {
      await execute('quote', stay);
      await execute('checkout', { ...guest, method });
      return 'Checkout preparado.';
    },
  });
  const result = await engine.receive({ source: 'whatsapp', propertyId: 'casa-elizabeth', jid: '5511912345678@s.whatsapp.net', id: 'live-flow-message', text: 'Consultar e preparar reserva' });
  assert.ok(result.booking, 'Mocked public Artax quote should produce a checkout');
  return { engine, data, calls, booking: result.booking, setPaid(value, invalidAmount = false) { paid = value; mismatch = invalidAmount; } };
}

test('live: cotação autenticada Artax permite Pix mas não cria registro PMS antes de pagamento', async () => {
  const f = await fixture();
  assert.equal(f.booking.mode, 'live');
  assert.equal(f.booking.quote.source, 'artax');
  assert.equal(f.booking.quote.totalCents, 332800);
  assert.equal(f.booking.payment.status, 'pending');
  assert.equal(f.booking.payment.provider, 'itau');
  assert.equal(f.calls.charge.length, 1);
  assert.equal(f.calls.charge[0].amountCents, 332800);
  assert.equal(f.calls.pms, 0);
  assert.equal(f.booking.artax.status, 'not_sent');
  await f.engine.webhook([f.booking.payment.txid]);
  assert.equal(f.calls.query.length, 1);
  assert.equal(f.engine.get(f.booking.token).payment.status, 'pending');
  assert.equal(f.calls.pms, 0);
  await f.engine.close();
});

test('live: callback só confirma após consulta autoritativa e mantém API PMS pendente sem escrita', async () => {
  const f = await fixture();
  f.setPaid(true, true);
  await assert.rejects(f.engine.webhook([f.booking.payment.txid]), { code: 'itau_receipt_mismatch' });
  assert.equal(f.engine.get(f.booking.token).payment.status, 'pending');
  assert.equal(f.calls.pms, 0);
  f.setPaid(true);
  await f.engine.webhook([f.booking.payment.txid]);
  const result = f.engine.get(f.booking.token);
  assert.equal(result.payment.status, 'paid');
  assert.equal(result.status, 'paid_pending_artax');
  assert.equal(result.artax.status, 'pending_api');
  assert.equal(result.artax.bookingId, null);
  assert.equal(result.notification.status, 'sent');
  const confirmation = f.calls.notifications.filter(({ message }) => /Pagamento confirmado/.test(message.text || ''));
  assert.equal(confirmation.length, 1);
  assert.match(confirmation[0].message.text, /Casa Elizabeth/);
  assert.ok(confirmation[0].message.text.includes(result.id));
  assert.doesNotMatch(confirmation[0].message.text, /API|PMS|Artax/);
  await f.engine.webhook([f.booking.payment.txid]);
  assert.equal(f.calls.notifications.filter(({ message }) => /Pagamento confirmado/.test(message.text || '')).length, 1);
  await f.engine.close();
});

test('live: falha ambígua do cartão persiste TID e bloqueia uma segunda cobrança', async () => {
  const failure = Object.assign(new Error('Resultado precisa ser conferido.'), { code: 'card_reconciliation_required', paymentReference: 'TID-UNCERTAIN' });
  const f = await fixture({ method: 'card', cardFailure: failure });
  await assert.rejects(f.engine.card(f.booking.token, { card: {} }), { status: 502 });
  const result = f.engine.get(f.booking.token);
  assert.equal(result.payment.status, 'review');
  assert.equal(result.payment.paymentReference || result.payment.tid, 'TID-UNCERTAIN');
  await assert.rejects(f.engine.card(f.booking.token, { card: {} }), { status: 409 });
  await assert.rejects(f.engine.pix(f.booking.token), { status: 409 });
  assert.equal(f.calls.cards, 1);
  assert.equal(f.calls.pms, 0);
  await f.engine.close();
});

test('live: cancelamento confirmado preserva referência e permite nova tentativa sem dupla captura', async () => {
  const failure = Object.assign(new Error('Autorização cancelada.'), { code: 'card_capture_canceled', paymentReference: 'TID-CANCELED', paymentCanceled: true });
  const f = await fixture({ method: 'card', cardFailure: failure });
  await assert.rejects(f.engine.card(f.booking.token, { card: {} }));
  const canceled = f.engine.get(f.booking.token);
  assert.equal(canceled.payment.status, 'canceled');
  assert.equal(canceled.payment.paymentReference || canceled.payment.tid, 'TID-CANCELED');
  assert.equal(f.calls.pms, 0);
  const result = await f.engine.card(f.booking.token, { card: {} });
  assert.equal(f.calls.cards, 2);
  assert.equal(result.payment.status, 'paid');
  assert.equal(result.status, 'paid_pending_artax');
  assert.equal(result.artax.bookingId, null);
  await f.engine.close();
});
