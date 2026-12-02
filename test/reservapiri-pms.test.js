import test from 'node:test';
import assert from 'node:assert/strict';
import { createPms } from '../src/reservapiri/pms.js';

const property = { id: 'casa-elizabeth', name: 'Casa Elizabeth', enabled: true, capacity: 9 };
const quote = { propertyId: property.id, roomId: 'casa-inteira', artaxRoomId: '6819', artaxRateplanId: 4534, source: 'artax', sourceType: 'api', totalCents: 332800, arrival: '2026-12-17', departure: '2026-12-20', adults: 2, kids: 0, ages: [] };
const freshBooking = () => ({ id: 'AZ-LOCAL-TEST', propertyId: property.id, property: { ...property }, mode: 'live', quote: { ...quote }, guest: { name: 'Pessoa Exemplo', email: 'pessoa@example.test', phone: '11912345678' }, payment: { status: 'paid', amountCents: 332800, method: 'pix', txid: 'local-bank-reference' }, artax: { status: 'not_sent' } });
function fixture({ enabled = true, createError = false, refreshedQuote, saveEnabled = true, saveImpl } = {}) {
  const calls = { posts: [], reads: 0, saved: [] };
  const env = { ARTAX_ELIZABETH_API_KEY: 'private-fixture-only', ...(enabled ? { ARTAX_ELIZABETH_PMS_WRITE_ENABLED: 'true' } : {}) };
  const client = { clearCache() {}, async getQuote() { calls.reads++; return refreshedQuote || { ...quote }; }, async createBooking(payload) { calls.posts.push(payload); if (createError) throw new Error('Ambiguous result'); return { booking_id: '999001' }; } };
  const save = async booking => { calls.saved.push(structuredClone(booking)); if (saveImpl) await saveImpl(booking, calls.saved.length); };
  const pms = createPms({ propertyResolver: () => property, env, clients: { [property.id]: client }, ...(saveEnabled ? { save } : {}) });
  return { pms, calls, env, client, save };
}

test('PMS continua desativado sem opt-in, mesmo com chave válida', async () => {
  const f = fixture({ enabled: false }); const result = await f.pms.createReservation(freshBooking());
  assert.equal(result.status, 'pending_api'); assert.equal(f.calls.posts.length, 0); assert.equal(f.calls.reads, 0);
});

test('PMS nunca grava pagamento pendente ou demonstração', async () => {
  const f = fixture(); const pending = freshBooking(); pending.payment.status = 'pending';
  await assert.rejects(f.pms.createReservation(pending), /Pagamento ainda/);
  const demo = freshBooking(); demo.mode = 'demo';
  assert.equal((await f.pms.createReservation(demo)).status, 'simulated');
  assert.equal(f.calls.posts.length, 0);
});

test('PMS exige persistência, escopo da API e pagamento no valor exato', async () => {
  const noSave = fixture({ saveEnabled: false }); assert.equal((await noSave.pms.createReservation(freshBooking())).status, 'pending_api'); assert.equal(noSave.calls.posts.length, 0);
  for (const change of [b => { b.quote.propertyId = 'casa-jardim-piri'; }, b => { b.quote.sourceType = 'public'; }, b => { b.payment.amountCents = 1; }]) {
    const f = fixture(), booking = freshBooking(); change(booking); await assert.rejects(f.pms.createReservation(booking), { status: 409 }); assert.equal(f.calls.posts.length, 0);
  }
});

test('POST mock ocorre uma vez após marker durável; id confirmado é reutilizado', async () => {
  const f = fixture(), booking = freshBooking();
  const [first, second] = await Promise.all([f.pms.createReservation(booking), f.pms.createReservation(booking)]);
  assert.equal(first.bookingId, '999001'); assert.equal(second.bookingId, first.bookingId);
  assert.equal(f.calls.posts.length, 1); assert.equal(f.calls.saved[0].artax.status, 'submitting');
  assert.equal(f.calls.saved[0].artax.writeAttempted, true);
  const payload = f.calls.posts[0]; assert.equal(payload.room_units['6819'].price, '3328.00'); assert.equal(payload.rateplan_id, 4534); assert.equal(payload.guest.first_name, 'Pessoa'); assert.equal(payload.guest.last_name, 'Exemplo');
  assert.equal((await f.pms.createReservation(booking)).bookingId, '999001'); assert.equal(f.calls.posts.length, 1);
  assert.equal(first.paymentRegistration, 'not_sent');
});

test('resultado incerto nunca repete POST nem perde marker ao desativar a integração', async () => {
  const f = fixture({ createError: true }), booking = freshBooking();
  assert.equal((await f.pms.createReservation(booking)).status, 'review');
  f.env.ARTAX_ELIZABETH_PMS_WRITE_ENABLED = 'false';
  assert.equal((await f.pms.createReservation(booking)).writeAttempted, true);
  f.env.ARTAX_ELIZABETH_PMS_WRITE_ENABLED = 'true';
  const restarted = createPms({ env: f.env, clients: { [property.id]: f.client }, propertyResolver: () => property, save: f.save });
  assert.equal((await restarted.createReservation(booking)).status, 'review'); assert.equal(f.calls.posts.length, 1);
});

test('reinício com estado submitting interrompe envio automático para conferir no PMS', async () => {
  const f = fixture(), booking = freshBooking(); booking.artax = { status: 'submitting', propertyId: property.id, bookingId: null, writeAttempted: true };
  const result = await f.pms.createReservation(booking); assert.equal(result.status, 'review'); assert.equal(result.manualReview, true); assert.equal(f.calls.posts.length, 0);
});

test('mudança de preço após pagamento exige revisão sem enviar reserva', async () => {
  const f = fixture({ refreshedQuote: { ...quote, totalCents: 400000 } }), booking = freshBooking();
  const result = await f.pms.createReservation(booking); assert.equal(result.status, 'review'); assert.equal(result.manualReview, true); assert.equal(f.calls.posts.length, 0);
});

test('falha ao salvar retorno não apaga ID conhecido nem permite novo POST', async () => {
  const f = fixture({ saveImpl: async (_booking, index) => { if (index === 2) throw new Error('Disk temporarily unavailable'); } }), booking = freshBooking();
  const result = await f.pms.createReservation(booking); assert.equal(result.bookingId, '999001'); assert.equal(result.persistenceWarning, true);
  await f.pms.createReservation(booking); assert.equal(f.calls.posts.length, 1);
});

test('credencial do painel permite leitura mas não habilita gravação sem opção explícita', async () => {
  const pms = createPms({ env: {}, credentialResolver: () => ({ apiKey: 'panel-private-fixture' }), propertyResolver: () => property, save() {} });
  const result = await pms.createReservation(freshBooking());
  assert.equal(result.status, 'pending_api'); assert.equal(pms.getStatus(property.id).properties[0].configured, true);
  assert.equal(pms.getStatus(property.id).properties[0].writeEnabled, false);
  assert.ok(!JSON.stringify(pms.integration).includes('panel-private-fixture'));
});

test('credencial e writeEnabled próprios do painel são usados somente na propriedade selecionada', async () => {
  const calls = [];
  const pms = createPms({ env: {}, credentialResolver: id => id === property.id ? { apiKey: 'panel-write-fixture', writeEnabled: true } : {}, propertyResolver: () => property, save() {},
    clientFactory: args => { calls.push(args); return { clearCache() {}, getQuote: async () => ({ ...quote }), createBooking: async () => ({ booking_id: '999002' }) }; } });
  assert.equal((await pms.createReservation(freshBooking())).bookingId, '999002');
  assert.equal(calls.length, 1); assert.equal(calls[0].propertyId, property.id); assert.equal(calls[0].credentials.apiKey, 'panel-write-fixture');
  assert.equal(pms.getStatus('casa-jardim-piri').properties[0].configured, false);
});

test('alteração das condições de cancelamento após pagamento exige revisão humana', async () => {
  const f = fixture({ refreshedQuote: { ...quote, cancellationPolicy: 'New restrictive policy' } });
  assert.equal((await f.pms.createReservation(freshBooking())).status, 'review'); assert.equal(f.calls.posts.length, 0);
});

test('PMS Jardim monta somente sua categoria 7296 e tarifa 4730 após confirmar escopo e total', async () => {
  const garden = { ...property, id: 'casa-jardim-piri', name: 'Casa Jardim Piri' };
  const gardenQuote = { ...quote, propertyId: garden.id, artaxRoomId: '7296', artaxRateplanId: 4730, totalCents: 277000 };
  const booking = freshBooking(); Object.assign(booking, { propertyId: garden.id, property: garden, quote: gardenQuote }); booking.payment.amountCents = 277000;
  const posts = [], saved = [];
  const pms = createPms({ env: { ARTAX_JARDIM_PIRI_API_KEY: 'garden-private-fixture', ARTAX_JARDIM_PIRI_PMS_WRITE_ENABLED: 'true' }, propertyResolver: id => { assert.equal(id, garden.id); return garden; },
    save: b => saved.push(structuredClone(b)), clients: { [garden.id]: { clearCache() {}, getQuote: async () => ({ ...gardenQuote }), createBooking: async payload => { posts.push(payload); return { booking_id: '999003' }; } } } });
  const result = await pms.createReservation(booking);
  assert.equal(result.propertyId, garden.id); assert.equal(result.bookingId, '999003'); assert.equal(posts.length, 1);
  assert.deepEqual(Object.keys(posts[0].room_units), ['7296']); assert.equal(posts[0].rateplan_id, 4730); assert.equal(posts[0].room_units['7296'].price, '2770.00');
  assert.equal(saved[0].artax.propertyId, garden.id); assert.equal(saved[0].artax.status, 'submitting');
});
