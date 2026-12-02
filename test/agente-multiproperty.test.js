import test from 'node:test';
import assert from 'node:assert/strict';
import { createEngine } from '../src/reservapiri/engine.js';
import { defaultSettings } from '../src/reservapiri/store.js';
import { defaultProperties, propertySnapshot, validatePropertyStay, buildReports } from '../src/reservapiri/properties.js';
import { todayInSaoPaulo } from '../src/reservapiri/catalog.js';

const today = Date.parse(`${todayInSaoPaulo()}T00:00:00Z`);
const date = n => new Date(today + n * 86400000).toISOString().slice(0, 10);
const stay = { arrival: date(7), departure: date(10), adults: 2, kids: 0, ages: [] };
const guest = { name: 'Pessoa Teste', email: 'pessoa@example.test', phone: '11912345678' };
const jardim = { name: 'Casa Jardim Piri', capacity: 4, description: 'Descrição exclusiva de teste da segunda casa.', brief: 'Briefing exclusivo de teste Jardim. Sem dados reais inferidos.',
  priceSource: 'artax', photos: [{ url: 'https://example.com/jardim.jpg', caption: 'Somente Jardim no teste' }], policies: { parking: 'Garagem de teste Jardim.' } };

function fixture({ persisted, mode = 'demo' } = {}) {
  const data = persisted || { settings: { ...defaultSettings(), allowedPhones: [], priceSource: 'artax', deepseekApiKey: 'model-unit-key' }, conversations: [], bookings: [], messageIds: [] };
  const calls = { pricing: [], models: [], pix: [], sent: [], saved: 0, invalidated: [], pms: [] };
  let model = async () => 'Posso ajudar com a propriedade escolhida.';
  let transformQuote = quote => quote;
  const engine = createEngine({ store: { data, save() { calls.saved++; } }, payments: { mode, integrations: () => ({ mode }),
    async createPix(input) { calls.pix.push(input); return { provider: mode === 'live' ? 'itau' : 'demo', txid: 'RP0123456789012345678901234567', amountCents: input.amountCents, status: 'pending', expiresAt: new Date(Date.now() + 900000).toISOString(), copyPaste: 'TESTE-SEM-VALOR-BANCARIO', qrDataUrl: 'data:image/png;base64,VEVTVA==' }; },
    async checkPix(payment) { return payment; }, async payCard() { assert.fail('No real card processing in property tests'); } },
    whatsapp: { getStatus: () => ({ status: 'disconnected' }), async send(jid, payload) { calls.sent.push({ jid, payload }); }, async setTyping() { return false; } },
    pms: { integration: { status: 'disabled' }, async createReservation(booking) { calls.pms.push(booking.id); return { status: booking.mode === 'demo' ? 'simulated' : 'pending_api', bookingId: null }; }, invalidateProperty(id) { calls.invalidated.push(id); } },
    pricing: { async getQuote(input, property) {
      calls.pricing.push({ input, propertyId: property.id });
      return transformQuote({ ...validatePropertyStay(property, input), totalCents: property.id === 'casa-elizabeth' ? 332800 : 180000, source: 'artax', sourceType: 'api',
        artaxRoomId: property.id === 'casa-elizabeth' ? '6819' : 'unit-jardim', artaxRateplanId: 4534, rateplanName: property.name,
        cancellationPolicy: 'Política específica da tarifa de teste.', prepaymentPolicy: 'Pré-pagamento do total de teste.',
        quotedAt: new Date().toISOString(), expiresAt: new Date(Date.now() + 300000).toISOString() });
    }, invalidateProperty(id) { calls.invalidated.push(id); }, getStatus: () => ({ configured: true }), close() {} },
    publicUrl: 'http://localhost:8091', typingDelay: async () => {},
    async deepseek(input) { calls.models.push({ system: input.system, history: input.history }); return model(input); },
  });
  return { engine, data, calls, setModel(next) { model = next; }, setQuoteTransform(next) { transformQuote = next; } };
}

async function book(f, propertyId, conversationId) {
  f.setModel(async ({ execute }) => { await execute('quote', stay); await execute('checkout', { ...guest, method: 'card' }); return ''; });
  return f.engine.receive({ source: 'simulator', propertyId, conversationId, text: 'Consultar datas e preparar reserva' });
}

test('registry starts with both verified houses and distinct facts, photos and dynamic tariffs', () => {
  const properties = defaultProperties();
  assert.equal(properties.length, 2);
  assert.equal(properties[0].id, 'casa-elizabeth');
  assert.equal(properties[0].capacity, 9);
  assert.equal(properties[1].id, 'casa-jardim-piri');
  assert.equal(properties[1].capacity, 9);
  assert.equal(properties[1].nightlyCents, null);
  assert.ok(properties[1].photos.length > 0);
  assert.ok(properties[1].photos.every(photo => !properties[0].photos.some(other => other.url === photo.url)));
  assert.equal(Object.hasOwn(properties[1], 'publicBookingUrl'), false);
  assert.equal(properties[1].pendingInformation, false);
  assert.match(properties[1].brief, /3 quartos/);
});

test('group briefing edits preserve both property briefings and reach the model with the selected house facts', async () => {
  const f = fixture();
  try {
    const propertiesBefore = structuredClone(f.data.properties), legacyBrief = f.data.settings.propertyBrief;
    const groupBrief = 'A recepção central deve perguntar se a pessoa precisa de orientação ou quer reservar, sem pressionar.';
    const result = f.engine.settings({ groupBrief: `  ${groupBrief}\n  ` });
    assert.equal(result.settings.groupBrief, groupBrief);
    assert.equal(f.data.settings.propertyBrief, legacyBrief);
    assert.deepEqual(f.data.properties, propertiesBefore);
    for (const selected of propertiesBefore) {
      await f.engine.receive({ source: 'simulator', propertyId: selected.id, text: 'Preciso de orientação sobre esta casa e sobre o atendimento do grupo.' });
      const prompt = f.calls.models.at(-1).system;
      assert.ok(prompt.includes(groupBrief));
      assert.ok(prompt.includes(JSON.stringify(selected.brief)));
      assert.ok(prompt.includes(`Propriedade selecionada: ${selected.name} (${selected.id})`));
    }
    assert.deepEqual(f.data.properties, propertiesBefore);
    assert.equal(f.data.settings.propertyBrief, legacyBrief);
    assert.equal(f.calls.models.length, 2);
    assert.equal(f.calls.pricing.length + f.calls.pix.length + f.calls.pms.length + f.calls.sent.length, 0);
  } finally { await f.engine.close(); }
});

test('legacy migration preserves IDs, tokens and settings while adding property snapshots and leads', async () => {
  const legacy = { version: 1, settings: { ...defaultSettings(), agentName: 'ReservaPiri', enabled: false, allowedPhones: [], deepseekApiKey: '' },
    conversations: [{ id: 'old-c', source: 'simulator', name: 'Contato antigo', guest, messages: [{ id: 'message', role: 'user', content: 'Histórico preservado', createdAt: new Date().toISOString() }], updatedAt: new Date().toISOString() }],
    bookings: [{ id: 'RP-OLD', token: 'preserved-token', quote: { ...stay, roomName: 'Casa Elizabeth', totalCents: 332800 }, guest, mode: 'demo', payment: { status: 'pending' }, artax: {} }], messageIds: ['old-message-id'] };
  const f = fixture({ persisted: legacy });
  try {
    assert.equal(f.data.bookings[0].id, 'RP-OLD');
    assert.equal(f.data.bookings[0].token, 'preserved-token');
    assert.equal(f.data.bookings[0].propertyId, 'casa-elizabeth');
    assert.equal(f.data.bookings[0].property.name, 'Casa Elizabeth');
    assert.equal(f.data.conversations[0].messages[0].content, 'Histórico preservado');
    assert.equal(f.data.settings.agentName, 'Agente Zanotto');
    assert.equal(f.data.settings.enabled, false);
    assert.equal(f.data.leads[0].conversationId, 'old-c');
    assert.deepEqual(f.data.messageIds, ['old-message-id']);
  } finally { await f.engine.close(); }
});

test('property CRUD validates public URLs and credentials never enter the public property object', async () => {
  const f = fixture();
  try {
    assert.throws(() => f.engine.createProperty({ id: 'test', name: 'Teste', publicBookingUrl: 'http://localhost:8091' }), { status: 422 });
    assert.throws(() => f.engine.updateProperty('casa-elizabeth', { apiKey: 'never-store-on-property' }), { status: 422 });
    const updated = f.engine.updateProperty('casa-jardim-piri', jardim);
    assert.equal(updated.pendingInformation, false);
    assert.equal(updated.informationConfigured, true);
    assert.equal(updated.configured, false, 'A complete briefing does not replace the private Artax credential');
    assert.equal(updated.photos[0].url, jardim.photos[0].url);
    const added = f.engine.createProperty({ id: 'casa-teste', name: 'Casa Teste', brief: 'Somente teste', capacity: 2, priceSource: 'pending' });
    assert.equal(added.pendingInformation, false);
    assert.equal(added.configured, false);
    assert.deepEqual(f.engine.deleteProperty(added.id), { id: added.id, deleted: true });
  } finally { await f.engine.close(); }
});

test('changing properties creates separate quotes and immutable booking snapshots', async () => {
  const f = fixture();
  try {
    f.engine.updateProperty('casa-jardim-piri', jardim);
    const first = await book(f, 'casa-elizabeth');
    const originalPhoto = first.booking.property.photos[0].url;
    const second = await book(f, 'casa-jardim-piri', first.conversation.id);
    assert.notEqual(second.booking.id, first.booking.id);
    assert.equal(first.booking.propertyId, 'casa-elizabeth');
    assert.equal(first.booking.quote.totalCents, 332800);
    assert.equal(second.booking.propertyId, 'casa-jardim-piri');
    assert.equal(second.booking.quote.totalCents, 180000);
    assert.deepEqual(f.calls.pricing.map(c => c.propertyId), ['casa-elizabeth', 'casa-elizabeth', 'casa-jardim-piri', 'casa-jardim-piri']);
    f.engine.updateProperty('casa-elizabeth', { name: 'Nome administrativo novo', photos: [] });
    const old = f.engine.get(first.booking.token);
    assert.equal(old.property.name, 'Casa Elizabeth');
    assert.equal(old.property.photos[0].url, originalPhoto);
    assert.equal(old.quote.totalCents, 332800);
    assert.equal(f.engine.deleteProperty('casa-elizabeth').deleted, false);
    assert.equal(f.engine.get(first.booking.token).property.name, 'Casa Elizabeth');
  } finally { await f.engine.close(); }
});

test('Jardim Piri pending cannot quote, send Elizabeth photos or reuse an Elizabeth checkout', async () => {
  const f = fixture();
  try {
    const old = await book(f, 'casa-elizabeth');
    f.engine.updateProperty('casa-jardim-piri', { priceSource: 'pending', capacity: null, photos: [], brief: '' });
    const callsBefore = f.calls.pricing.length;
    f.setModel(async ({ execute }) => {
      const photos = await execute('photos', {});
      assert.ok(photos.error);
      await assert.rejects(execute('quote', stay), { status: 422 });
      await assert.rejects(execute('checkout', { ...guest, method: 'card' }), { status: 422 });
      return 'Vou confirmar as informações desta casa com a equipe.';
    });
    const result = await f.engine.receive({ source: 'simulator', conversationId: old.conversation.id, propertyId: 'casa-jardim-piri', text: 'Quero trocar de casa' });
    assert.equal(result.booking, null);
    assert.equal(result.conversation.quote, null);
    assert.equal(f.calls.pricing.length, callsBefore);
    assert.equal(f.data.bookings.length, 1);
    const prompt = f.calls.models.at(-1).system;
    assert.ok(prompt.includes(jardim.name));
    assert.ok(!prompt.includes('Rua Olivia de Pina'));
    assert.ok(!prompt.includes('R$ 900'));
    assert.ok(!f.calls.models.at(-1).history.some(m => m.content.includes('3328')));
  } finally { await f.engine.close(); }
});

test('WhatsApp welcomes global research and sends identified photos without selecting a booking preference', async () => {
  const f = fixture();
  try {
    const first = await f.engine.receive({ source: 'whatsapp', jid: '5511912345678@s.whatsapp.net', text: 'Oi' });
    assert.equal(first.conversation.propertyId, null);
    assert.equal(f.calls.models.length, 0);
    assert.match(f.calls.sent[0].payload.text, /Casa Elizabeth.*Casa Jardim Piri/);
    f.engine.updateProperty('casa-jardim-piri', jardim);
    f.setModel(async ({ execute }) => { await execute('photos', { propertyId: 'casa-jardim-piri' }); return ''; });
    await f.engine.receive({ source: 'whatsapp', jid: '5511912345678@s.whatsapp.net', text: 'Quero conhecer a Casa Jardim Piri' });
    const photos = f.calls.sent.filter(sent => sent.payload.imageUrl);
    assert.equal(photos.length, 1);
    assert.equal(photos[0].payload.imageUrl, jardim.photos[0].url);
    assert.equal(f.data.conversations[0].propertyId, null);
    assert.match(photos[0].payload.caption, /Casa Jardim Piri/);
    assert.equal(f.data.conversations[0].messages.find(message => message.images)?.propertyId, 'casa-jardim-piri');
  } finally { await f.engine.close(); }
});

test('Artax credentials are write-only, empty inputs preserve them and no state or quote exposes them', async () => {
  const f = fixture();
  try {
    const secret = 'private-api-key-only-for-unit-test', publicKey = 'private-public-key-only-for-unit-test';
    const result = f.engine.updatePropertyCredentials('casa-jardim-piri', { apiKey: secret, publicKey });
    assert.deepEqual(result, { propertyId: 'casa-jardim-piri', configured: true, publicKeyConfigured: true, pmsWriteEnabled: false });
    f.engine.updatePropertyCredentials('casa-jardim-piri', { apiKey: '', publicKey: '' });
    assert.equal(f.data.propertySecrets['casa-jardim-piri'].apiKey, secret);
    for (const output of [f.engine.state(), f.engine.properties(), f.engine.reports()]) {
      assert.ok(!JSON.stringify(output).includes(secret));
      assert.ok(!JSON.stringify(output).includes(publicKey));
    }
    assert.equal(f.data.propertySecrets['casa-elizabeth'], undefined);
    assert.equal(f.engine.updatePropertyCredentials('casa-jardim-piri', { writeEnabled: true }).pmsWriteEnabled, true);
    assert.equal(f.engine.state().properties.find(p => p.id === 'casa-jardim-piri').pmsWriteEnabled, true);
    assert.equal(f.engine.updatePropertyCredentials('casa-jardim-piri', { writeEnabled: false }).pmsWriteEnabled, false);
    const emptyProperty = f.engine.createProperty({ id: 'casa-sem-chave', name: 'Casa sem chave' });
    assert.throws(() => f.engine.updatePropertyCredentials(emptyProperty.id, { writeEnabled: true }), { status: 422 });
    f.engine.updatePropertyCredentials('casa-jardim-piri', { clear: true });
    assert.deepEqual(f.data.propertySecrets['casa-jardim-piri'], {});
    assert.ok(f.calls.invalidated.includes('casa-jardim-piri'));
  } finally { await f.engine.close(); }
});

test('leads are separate from conversations and manual stages, tags and notes survive messages', async () => {
  const f = fixture();
  try {
    const result = await f.engine.receive({ source: 'simulator', propertyId: 'casa-elizabeth', text: 'Tenho uma dúvida sobre a casa' });
    const lead = f.engine.leads()[0];
    assert.notEqual(lead.id, result.conversation.id);
    assert.equal(lead.conversationId, result.conversation.id);
    assert.equal(lead.source, 'simulator');
    f.engine.updateLead(lead.id, { ...guest, status: 'lost', tags: ['grupo', 'grupo', 'retornar'], notes: 'Retornar no próximo mês.' });
    await f.engine.receive({ source: 'simulator', conversationId: result.conversation.id, text: 'Outra dúvida sobre a casa' });
    const updated = f.engine.leads({ propertyId: 'casa-elizabeth' })[0];
    assert.equal(updated.status, 'lost');
    assert.equal(updated.notes, 'Retornar no próximo mês.');
    assert.deepEqual(updated.tags, ['grupo', 'retornar']);
    assert.equal(f.engine.leads({ source: 'whatsapp' }).length, 0);
    assert.throws(() => f.engine.updateLead(lead.id, { status: 'fabricated' }), { status: 422 });
    assert.equal(f.engine.human(result.conversation.id).status, 'human');
    const previousModels = f.calls.models.length;
    assert.equal((await f.engine.receive({ source: 'simulator', conversationId: result.conversation.id, text: 'Aguardando equipe' })).paused, true);
    assert.equal(f.calls.models.length, previousModels);
    assert.equal(f.engine.resume(result.conversation.id).status, 'active');
  } finally { await f.engine.close(); }
});

test('reports use São Paulo payment dates, real amounts and separate demo and simulator records', () => {
  const data = { properties: defaultProperties(),
    conversations: [{ id: 'wa', source: 'whatsapp', propertyId: 'casa-elizabeth', createdAt: '2026-12-01T14:00:00Z', status: 'human' }, { id: 'sim', source: 'simulator', propertyId: 'casa-jardim-piri', createdAt: '2026-12-01T15:00:00Z' }],
    leads: [{ source: 'whatsapp', propertyId: 'casa-elizabeth', status: 'won', createdAt: '2026-12-01T14:00:00Z' }, { source: 'simulator', propertyId: 'casa-jardim-piri', status: 'qualified', createdAt: '2026-12-01T15:00:00Z' }],
    bookings: [
      { propertyId: 'casa-elizabeth', conversationId: 'wa', mode: 'live', createdAt: '2026-11-29T14:00:00Z', payment: { status: 'paid', amountCents: 332800, confirmedAt: '2026-12-02T01:30:00Z' } },
      { propertyId: 'casa-elizabeth', conversationId: 'wa', mode: 'demo', createdAt: '2026-12-01T15:00:00Z', quote: { totalCents: 90000 }, payment: { status: 'paid', simulated: true, paidAt: '2026-12-01T16:00:00Z' } },
      { propertyId: 'casa-jardim-piri', conversationId: 'sim', mode: 'live', createdAt: '2026-12-01T15:00:00Z', payment: { status: 'paid', amountCents: 999999, confirmedAt: '2026-12-01T16:00:00Z' } },
    ] };
  const report = buildReports(data, { from: '2026-12-01', to: '2026-12-01' });
  assert.equal(report.metrics.conversations, 1);
  assert.equal(report.metrics.leads, 1);
  assert.equal(report.metrics.bookings, 1);
  assert.equal(report.metrics.revenueCents, 332800);
  assert.equal(report.metrics.paidBookings, 1);
  assert.equal(report.metrics.demoRevenueCents, 90000);
  assert.equal(report.metrics.conversionRate, 100);
  assert.equal(report.revenueByDay[0].amountCents, 332800);
  assert.equal(report.propertyBreakdown.find(p => p.propertyId === 'casa-jardim-piri').revenueCents, 0);
  const all = buildReports(data, { from: '2026-12-01', to: '2026-12-01', source: 'all', propertyId: 'casa-jardim-piri' });
  assert.equal(all.metrics.conversations, 1);
  assert.equal(all.metrics.revenueCents, 999999);
  assert.equal(all.propertyBreakdown.length, 1);
  const empty = buildReports(data, { from: '2026-12-03', to: '2026-12-03' });
  assert.equal(empty.metrics.revenueCents, 0);
  for (const filters of [{ to: 'invalid' }, { from: '2026-02-30', to: '2026-03-01' }, { from: '2026-12-02', to: '2026-12-01' }]) assert.throws(() => buildReports(data, filters), { status: 422 });
});

test('laboratory stays demo with live bank configuration and works while WhatsApp replies are paused', async () => {
  const f = fixture({ mode: 'live' });
  try {
    f.engine.settings({ enabled: false });
    f.setModel(async ({ execute }) => { await execute('quote', stay); await execute('checkout', { ...guest, method: 'pix' }); return ''; });
    const result = await f.engine.receive({ source: 'simulator', propertyId: 'casa-elizabeth', text: 'Consultar cotação e Pix de laboratório' });
    assert.ok(result.booking);
    assert.equal(result.booking.mode, 'demo');
    assert.equal(result.booking.quote.source, 'artax');
    assert.equal(result.booking.payment.provider, 'demo');
    assert.equal(result.booking.payment.simulated, true);
    assert.ok(!result.booking.payment.copyPaste.startsWith('000201'));
    assert.equal(f.calls.pix.length, 0, 'The live adapter must never be called by the laboratory');
    assert.equal(f.calls.sent.length, 0);
    const reopened = await f.engine.pix(result.booking.token);
    assert.equal(reopened.mode, 'demo');
    assert.equal(f.calls.pix.length, 0);
    await assert.rejects(f.engine.card(result.booking.token, { card: {} }), { status: 409 });
    const confirmed = await f.engine.confirmDemo(result.booking.id);
    assert.equal(confirmed.artax.status, 'simulated');
    assert.equal(confirmed.status, 'demo_confirmed');
    const blocked = await f.engine.receive({ source: 'whatsapp', jid: '5511912345678@s.whatsapp.net', propertyId: 'casa-elizabeth', text: 'Consultar reserva real' });
    assert.equal(blocked.paused, true);
    assert.equal(f.calls.sent.length, 0);
  } finally { await f.engine.close(); }
});

test('checkout reuse requires matching child ages, room and rate plan IDs, policies, fees and source type', async () => {
  for (const change of [
    { name: 'child age', stay: { ...stay, kids: 1, ages: [3] } },
    { name: 'room ID', quote: { artaxRoomId: '9999' } },
    { name: 'rate plan ID', quote: { artaxRateplanId: 9999 } },
    { name: 'cancellation', quote: { cancellationPolicy: 'Outra política específica.' } },
    { name: 'prepayment', quote: { prepaymentPolicy: 'Outras condições de pré-pagamento.' } },
    { name: 'fees', quote: { taxes: [{ name: 'Taxa de teste', amountCents: 5000 }] } },
    { name: 'source type', quote: { sourceType: 'public' } },
  ]) {
    const f = fixture();
    try {
      let currentStay = { ...stay, kids: 1, ages: [7] };
      f.setModel(async ({ execute }) => { await execute('quote', currentStay); await execute('checkout', { ...guest, method: 'card' }); return ''; });
      const first = await f.engine.receive({ source: 'simulator', propertyId: 'casa-elizabeth', text: 'Reservar para dois adultos e uma criança de 7 anos' });
      assert.ok(first.booking);
      currentStay = change.stay || currentStay;
      if (change.quote) f.setQuoteTransform(quote => ({ ...quote, ...change.quote }));
      const second = await f.engine.receive({ source: 'simulator', conversationId: first.conversation.id, text: 'Confirmar a nova cotação informada' });
      assert.ok(second.booking);
      if (change.quote?.sourceType === 'public') {
        assert.equal(f.data.bookings.length, 1, 'A public quote cannot create another checkout');
        assert.equal(second.booking.id, first.booking.id);
        assert.equal(second.booking.quote.sourceType, 'api');
        assert.equal(f.calls.pix.length, 0);
        continue;
      }
      assert.equal(first.booking.quote.totalCents, second.booking.quote.totalCents, 'Reproduction keeps the same total');
      assert.notEqual(second.booking.id, first.booking.id, `Changed ${change.name} must create a new reservation snapshot`);
      assert.notEqual(second.booking.token, first.booking.token);
      assert.deepEqual(f.engine.get(first.booking.token).quote.ages, [7], 'The old checkout retains its original age');
      if (change.stay) assert.deepEqual(second.booking.quote.ages, [3]);
      assert.equal(f.calls.pix.length, 0);
    } finally { await f.engine.close(); }
  }
});

test('legacy paid live simulator records are quarantined without bank lookup, PMS call or notification', async () => {
  const property = propertySnapshot(defaultProperties()[0]);
  const quote = { ...stay, propertyId: property.id, propertyName: property.name, roomId: 'casa-inteira', roomName: 'Casa Elizabeth inteira', nights: 3,
    totalCents: 332800, source: 'artax', sourceType: 'api', artaxRoomId: '6819', artaxRateplanId: 4534 };
  const persisted = { settings: { ...defaultSettings(), allowedPhones: [], deepseekApiKey: '' }, messageIds: [],
    conversations: [{ id: 'legacy-sim', source: 'simulator', propertyId: property.id, guest, messages: [], draft: {}, status: 'active', bookingId: 'RP-LEGACY-LIVE' }],
    bookings: [{ id: 'RP-LEGACY-LIVE', token: 'legacy-live-token', conversationId: 'legacy-sim', propertyId: property.id, property, guest, quote, mode: 'live',
      payment: { method: 'pix', provider: 'itau', txid: 'RP0123456789012345678901234567', status: 'paid', amountCents: 332800, confirmedAt: new Date().toISOString() },
      artax: { status: 'not_sent', bookingId: null }, notification: { status: 'queued', attempts: 0 }, createdAt: new Date().toISOString(), expiresAt: new Date(Date.now() + 300000).toISOString() }] };
  const f = fixture({ persisted, mode: 'live' });
  try {
    await f.engine.status('legacy-live-token');
    await f.engine.webhook(['RP0123456789012345678901234567']);
    await f.engine.reconcile();
    await f.engine.retryNotification('RP-LEGACY-LIVE');
    const result = f.engine.get('legacy-live-token');
    assert.equal(result.mode, 'live', 'Do not rewrite the historical payment mode');
    assert.equal(result.payment.status, 'paid', 'Do not pretend an already paid transaction was canceled or simulated');
    assert.equal(result.payment.amountCents, 332800);
    assert.equal(result.status, 'simulation_quarantined');
    assert.equal(result.quarantine.reason, 'legacy_simulator_live');
    assert.equal(result.notification.status, 'blocked_simulation');
    assert.equal(result.artax.status, 'not_sent');
    assert.equal(f.calls.pms.length, 0);
    assert.equal(f.calls.pricing.length, 0);
    assert.equal(f.calls.pix.length, 0);
    assert.equal(f.calls.sent.length, 0);
    assert.equal(f.data.conversations[0].messages.length, 0);
  } finally { await f.engine.close(); }
});

test('first greeting uses the configured name and explicitly identifies the virtual assistant role', async () => {
  const f = fixture();
  try {
    f.engine.settings({ agentName: 'Concierge de teste' });
    const general = await f.engine.receive({ source: 'whatsapp', jid: '5511912345678@s.whatsapp.net', text: 'Olá' });
    assert.match(general.conversation.messages.at(-1).content, /Concierge de teste, assistente virtual do Grupo Zanotto/);
    const selected = await f.engine.receive({ source: 'simulator', propertyId: 'casa-jardim-piri', text: 'Oi' });
    assert.match(selected.conversation.messages.at(-1).content, /Concierge de teste, assistente virtual da Casa Jardim Piri/);
    assert.equal(f.calls.models.length, 0);
  } finally { await f.engine.close(); }
});
