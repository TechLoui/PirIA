import test from 'node:test';
import assert from 'node:assert/strict';
import { createEngine } from '../src/reservapiri/engine.js';
import { defaultSettings } from '../src/reservapiri/store.js';
import { validatePropertyStay } from '../src/reservapiri/properties.js';
import { todayInSaoPaulo } from '../src/reservapiri/catalog.js';
import { agentTools, runDeepSeek } from '../src/reservapiri/deepseek.js';

const today = Date.parse(`${todayInSaoPaulo()}T00:00:00Z`);
const day = offset => new Date(today + offset * 86400000).toISOString().slice(0, 10);
const stay = { arrival: day(8), departure: day(11), adults: 2, kids: 0, ages: [], pets: 0 };
const guest = { name: 'Pessoa Pesquisa', email: 'pesquisa@example.test', phone: '11912345678' };
const ids = ['casa-elizabeth', 'casa-jardim-piri', 'terceira-hospedagem'];
const prices = { 'casa-elizabeth': 332800, 'casa-jardim-piri': 277000, 'terceira-hospedagem': 380000 };

function fixture(t, { local = false, modelUnavailable = false, photoService } = {}) {
  const data = { version: 1, settings: { ...defaultSettings(), allowedPhones: [], deepseekApiKey: local ? '' : 'unit-model-key' }, conversations: [], bookings: [], messageIds: [] };
  const calls = { pricing: [], sent: [], models: [], active: 0, maxActive: 0 };
  let handler = async () => 'Posso ajudar com todas as hospedagens.';
  let quoteHandler = async (input, property) => ({ ...validatePropertyStay(property, input), totalCents: prices[property.id], nightlyCents: Math.round(prices[property.id] / 3),
    currency: 'BRL', source: 'artax', sourceType: 'api', artaxRoomId: String(6800 + ids.indexOf(property.id)), artaxRateplanId: 4500 + ids.indexOf(property.id),
    rateplanName: `Tarifa ${property.name}`, cancellationPolicy: `Cancelamento próprio de ${property.name}.`, prepaymentPolicy: `Condições próprias de ${property.name}.`,
    quotedAt: new Date().toISOString(), expiresAt: new Date(Date.now() + 300000).toISOString() });
  const engine = createEngine({ store: { data, save() {} }, publicUrl: 'http://localhost:8091', allowedPhones: [], typingDelay: async () => {}, photoService,
    payments: { mode: 'demo', integrations: () => ({ mode: 'demo' }), async createPix() { assert.fail('Research must not create payments'); }, async payCard() { assert.fail('Research must not charge cards'); } },
    pms: { getStatus: () => ({ status: 'pending' }), async createReservation() { assert.fail('Research must not create PMS reservations'); } },
    whatsapp: { getStatus: () => ({ status: 'disconnected' }), async send(jid, payload) { calls.sent.push({ jid, payload }); }, async setTyping() { return false; } },
    pricing: { async getQuote(input, property) {
      calls.pricing.push({ input: structuredClone(input), propertyId: property.id }); calls.active++; calls.maxActive = Math.max(calls.maxActive, calls.active);
      try { await new Promise(resolve => setImmediate(resolve)); return await quoteHandler(input, property); } finally { calls.active--; }
    }, close() {} },
    async deepseek(input) { calls.models.push(input); if (modelUnavailable) throw Object.assign(new Error('Model unavailable in unit test'), { code: 'DEEPSEEK_UNAVAILABLE' }); return handler(input); },
  });
  engine.createProperty({ id: ids[2], name: 'Terceira Hospedagem', capacity: 9, description: 'Hospedagem nova cadastrada, com informação própria.', brief: 'Informações exclusivas da terceira hospedagem.',
    priceSource: 'artax', photos: [{ url: 'https://example.test/third.jpg', caption: 'Quarto da terceira hospedagem' }], policies: { parking: 'Garagem exclusiva da terceira hospedagem.' } });
  engine.createProperty({ id: 'desativada', name: 'Não listar', enabled: false, capacity: 2, brief: 'Desativada' });
  t.after(() => engine.close());
  return { engine, data, calls, setModel(next) { handler = next; }, setQuote(next) { const previous = quoteHandler; quoteHandler = (input, property) => next(input, property, previous); },
    async send(text = 'Quero pesquisar as opções de hospedagem.', extra = {}) { return engine.receive({ source: 'simulator', text, ...extra }); } };
}
const flow = f => structuredClone({ propertyId: f.data.conversations[0].propertyId, draft: f.data.conversations[0].draft,
  quote: f.data.conversations[0].quote, bookingId: f.data.conversations[0].bookingId, leads: f.data.leads, bookings: f.data.bookings });

test('all enabled registered properties expose useful facts; catalog research does not choose a property', async t => {
  const f = fixture(t);
  f.setModel(async ({ execute }) => {
    const before = flow(f), list = await execute('properties', {});
    assert.deepEqual(list.properties.map(property => property.id), ids);
    assert.ok(list.properties.every(property => property.capacity && property.description && property.photoCount > 0));
    const another = await execute('catalog', { propertyId: ids[1] });
    assert.equal(another.property.id, ids[1]);
    assert.ok(another.property.photos.every(photo => !JSON.stringify(another).includes('private-key')));
    const all = await execute('catalog', {}); assert.equal(all.properties.length, 3);
    assert.deepEqual(flow(f), before);
    return 'Posso apresentar as três hospedagens.';
  });
  const result = await f.send('Quero conhecer a Casa Jardim Piri e as demais opções.');
  assert.equal(result.conversation.propertyId, null);
  assert.equal(result.booking, null);
  assert.equal(f.calls.pricing.length, 0);
});

test('photos from multiple properties keep names, real photo indexes and topic selection without changing preference', async t => {
  const f = fixture(t);
  for (const id of ids.slice(0, 2)) f.engine.updateProperty(id, { photos: [
    { url: `https://example.test/${id}-pool.jpg`, caption: 'Piscina e jardim' },
    { url: `https://example.test/${id}-kitchen.jpg`, caption: 'Cozinha equipada' },
    { url: `https://example.test/${id}-room.jpg`, caption: 'Quarto com cama' },
    { url: `https://example.test/${id}-room2.jpg`, caption: 'Quarto adicional' },
  ] });
  f.setModel(async ({ execute }) => {
    const photos = await execute('photos', { propertyIds: ids.slice(0, 2), query: 'quartos', limit: 1 });
    assert.equal(photos.sent, 2); assert.equal(f.data.conversations[0].propertyId, null);
    const messages = f.data.conversations[0].messages.filter(message => message.images);
    assert.deepEqual(messages.map(message => message.propertyId), ids.slice(0, 2));
    for (const message of messages) {
      assert.equal(message.images[0].photoIndex, 2); assert.equal(message.images[0].propertyId, message.propertyId);
      assert.match(message.images[0].url, /room\.jpg$/);
      assert.ok(message.images[0].caption.includes(f.data.properties.find(property => property.id === message.propertyId).name));
      assert.equal(Buffer.isBuffer(message.images[0]), false);
    }
    const absent = await execute('photos', { propertyId: ids[2], topic: 'sauna' }); assert.equal(absent.sent, 0);
    await assert.rejects(execute('photos', { limit: 4 }), { status: 422 });
    return '';
  });
  await f.send('Quero ver os quartos das hospedagens, sem decidir ainda.');
  assert.equal(f.data.bookings.length, 0);
});

test('comparison queries every enabled property with concurrency two and does not mutate booking flow or leads', async t => {
  const f = fixture(t);
  f.setModel(async ({ execute }) => {
    const before = flow(f), args = structuredClone(stay), result = await execute('compare_quotes', args);
    assert.deepEqual(args, stay);
    assert.deepEqual(flow(f), before);
    assert.deepEqual(result.requestedPropertyIds, ids);
    assert.deepEqual(result.quotes.map(quote => quote.propertyId), ids);
    assert.equal(result.complete, true); assert.equal(result.partial, false);
    assert.equal(result.cheapestPropertyId, ids[1]);
    assert.ok(result.quotes.every(quote => Date.parse(quote.expiresAt) > Date.now() && quote.adults === 2 && quote.nights === 3));
    return 'Comparei as três hospedagens para as mesmas datas.';
  });
  const result = await f.send();
  assert.equal(f.calls.maxActive, 2); assert.equal(f.calls.pricing.length, 3);
  assert.equal(result.conversation.propertyId, null); assert.ok(!result.conversation.quote);
  assert.equal(Object.keys(result.conversation.quoteCandidates).length, 3);
});

test('one unavailable property produces an explicitly partial comparison without a universal cheapest claim', async t => {
  const f = fixture(t);
  f.setQuote((input, property, original) => { if (property.id === ids[1]) throw Object.assign(new Error('Sem disponibilidade verificável.'), { status: 409, code: 'ARTAX_API_NO_AVAILABILITY' }); return original(input, property); });
  f.setModel(async ({ execute }) => {
    const result = await execute('compare_quotes', stay);
    assert.equal(result.partial, true); assert.equal(result.complete, false);
    assert.equal(result.cheapestPropertyId, null); assert.equal(result.quotes.length, 2);
    assert.deepEqual(result.errors.map(error => error.propertyId), [ids[1]]);
    assert.match(result.notice, /PARCIAL/);
    assert.ok(!f.data.conversations[0].quoteCandidates[ids[1]]);
    return result.notice;
  });
  await f.send();
  assert.equal(f.calls.pricing.length, 3); assert.equal(f.data.bookings.length, 0);
});

test('researching another property leaves the selected quote, draft and lead unchanged', async t => {
  const f = fixture(t);
  f.setModel(async ({ execute }) => {
    await execute('quote', stay);
    const before = flow(f), other = await execute('quote', { ...stay, propertyId: ids[1] });
    assert.equal(other.propertyId, ids[1]); assert.deepEqual(flow(f), before);
    assert.equal(f.data.conversations[0].quote.propertyId, ids[0]);
    assert.equal(f.data.leads.filter(lead => lead.propertyId === ids[1]).length, 0);
    return 'A pesquisa da outra hospedagem está identificada separadamente.';
  });
  await f.send('Quero comparar outra hospedagem.', { propertyId: ids[0] });
});

test('checkout needs an explicit preference and only promotes the corresponding candidate, preserving dates and guest', async t => {
  const f = fixture(t);
  f.setModel(async ({ execute }) => {
    await execute('guest_details', guest); await execute('compare_quotes', stay);
    await assert.rejects(execute('checkout', { ...guest, method: 'card' }), { status: 422 });
    assert.equal(f.data.bookings.length, 0);
    await execute('select_property', { propertyId: ids[1] });
    const conversation = f.data.conversations[0];
    assert.deepEqual(conversation.guest, guest); assert.equal(conversation.draft.arrival, stay.arrival);
    assert.equal(conversation.quote.propertyId, ids[1]);
    await assert.rejects(execute('checkout', { propertyId: ids[0], method: 'card' }), { status: 409 });
    const checkout = await execute('checkout', { propertyId: ids[1], method: 'card' });
    assert.equal(checkout.propertyId, ids[1]); return '';
  });
  const result = await f.send('Compare e depois vou escolher a hospedagem.');
  assert.equal(result.booking.propertyId, ids[1]); assert.equal(result.booking.quote.totalCents, prices[ids[1]]);
  assert.match(result.booking.quote.cancellationPolicy, /Casa Jardim Piri/);
  assert.equal(f.calls.pricing.filter(call => call.propertyId === ids[1]).length, 2, 'Checkout must reprice its chosen property');
});

test('changed price or conditions at checkout require a new customer turn before a booking can be created', async t => {
  const f = fixture(t); let increased = false;
  f.setQuote(async (input, property, original) => ({ ...await original(input, property), ...(increased ? { totalCents: prices[property.id] + 1000, cancellationPolicy: 'Condição atualizada da tarifa.' } : {}) }));
  f.setModel(async ({ execute }) => {
    await execute('compare_quotes', { ...stay, propertyIds: [ids[1]] }); await execute('select_property', { propertyId: ids[1] });
    increased = true;
    await assert.rejects(execute('checkout', { ...guest, method: 'card' }), { status: 409 });
    await assert.rejects(execute('checkout', { ...guest, method: 'card' }), { status: 409 });
    assert.equal(f.data.bookings.length, 0);
    return 'O preço e as condições mudaram. Confirme o novo resumo.';
  });
  const first = await f.send();
  f.setModel(async ({ execute }) => { await execute('checkout', { ...guest, method: 'card' }); return ''; });
  const confirmed = await f.send('Confirmo o valor e as novas condições.', { conversationId: first.conversation.id });
  assert.equal(confirmed.booking.quote.totalCents, prices[ids[1]] + 1000);
  assert.equal(confirmed.booking.quote.cancellationPolicy, 'Condição atualizada da tarifa.');
});

test('expired research candidates are repriced before checkout and never borrowed from another property', async t => {
  const f = fixture(t);
  f.setModel(async ({ execute }) => {
    await execute('compare_quotes', stay);
    f.data.conversations[0].quoteCandidates[ids[2]].expiresAt = new Date(Date.now() - 1000).toISOString();
    await execute('select_property', { propertyId: ids[2] });
    await execute('checkout', { ...guest, method: 'card' }); return '';
  });
  const result = await f.send();
  assert.equal(result.booking.propertyId, ids[2]); assert.ok(Date.parse(result.booking.quote.expiresAt) > Date.now());
  assert.equal(f.calls.pricing.filter(call => call.propertyId === ids[2]).length, 2);
});

test('wrong property or child ages returned by pricing fail only that comparison result', async t => {
  const f = fixture(t);
  f.setQuote(async (input, property, original) => ({ ...await original(input, property), ...(property.id === ids[1] ? { propertyId: ids[0] } : property.id === ids[2] ? { ages: [3] } : {}) }));
  f.setModel(async ({ execute }) => {
    const result = await execute('compare_quotes', { ...stay, kids: 1, ages: [7] });
    assert.deepEqual(result.quotes.map(quote => quote.propertyId), [ids[0]]);
    assert.equal(result.errors.length, 2); assert.equal(result.cheapestPropertyId, null);
    return 'Duas consultas não puderam ser validadas.';
  });
  await f.send();
});

test('comparison dialogue stays in history across preference changes and all registered properties remain discoverable', async t => {
  const f = fixture(t);
  f.setModel(async ({ execute }) => { await execute('compare_quotes', stay); return 'Comparação identificada: Elizabeth, Jardim Piri e Terceira Hospedagem.'; });
  const first = await f.send();
  f.setModel(async ({ history, system, execute }) => {
    assert.ok(history.some(message => message.propertyId === null && message.content.startsWith('Comparação identificada')));
    assert.ok(system.includes('Terceira Hospedagem')); assert.ok(system.includes('Candidatos de pesquisa'));
    assert.equal(f.data.conversations[0].draft.arrival, stay.arrival);
    await execute('checkout', { ...guest, method: 'card' }); return '';
  });
  const second = await f.send('Prefiro Casa Jardim Piri para reservar.', { conversationId: first.conversation.id });
  assert.equal(second.booking.propertyId, ids[1]);
});

for (const modelUnavailable of [false, true]) test(`local fallback compares dynamic properties without choosing or charging (model unavailable: ${modelUnavailable})`, async t => {
  const f = fixture(t, { local: !modelUnavailable, modelUnavailable });
  const result = await f.send(`Compare todas as hospedagens de ${stay.arrival} a ${stay.departure} para 2 adultos e 0 crianças.`);
  assert.equal(result.conversation.propertyId, null); assert.equal(result.booking, null);
  const reply = result.conversation.messages.filter(message => message.role === 'assistant').map(message => message.content).join('\n');
  for (const name of ['Casa Elizabeth', 'Casa Jardim Piri', 'Terceira Hospedagem']) assert.ok(reply.includes(name));
  assert.equal(f.calls.pricing.length, 3);
  const selected = await f.send('Prefiro Casa Jardim Piri.', { conversationId: result.conversation.id });
  assert.equal(selected.conversation.propertyId, ids[1]);
  assert.equal(selected.conversation.draft.arrival, stay.arrival);
  assert.equal(selected.conversation.quote.propertyId, ids[1]);
});

test('DeepSeek receives comparison tools and labelled global/property history without real API calls', async () => {
  const definitions = Object.fromEntries(agentTools.map(tool => [tool.function.name, tool.function]));
  assert.ok(definitions.compare_quotes.parameters.properties.propertyIds);
  assert.equal(definitions.photos.parameters.properties.limit.maximum, 3);
  let request;
  await runDeepSeek({ settings: { ...defaultSettings(), deepseekApiKey: 'fake-unit-key' }, system: 'Fatos verificados e identificados.', history: [
    { role: 'assistant', propertyId: null, content: 'Resultado da comparação geral.' }, { role: 'user', propertyId: ids[1], content: 'Escolho esta hospedagem.' },
  ], execute: async () => assert.fail('No tools needed in this fake model response'), fetchImpl: async (_url, options) => {
    request = JSON.parse(options.body); return { ok: true, json: async () => ({ choices: [{ message: { content: 'Preferência entendida.' } }] }) };
  } });
  assert.match(request.messages[1].content, /pesquisa geral do grupo/);
  assert.ok(request.messages[2].content.includes(ids[1]));
  assert.ok(request.tools.some(tool => tool.function.name === 'compare_quotes'));
});

test('local group shortcuts provide facts/photos and collect comparison dates and occupancy without choosing a property', async t => {
  const f = fixture(t, { local: true });
  const facts = await f.send('Conhecer as casas');
  assert.equal(facts.conversation.propertyId, null);
  assert.ok(facts.conversation.messages.filter(message => message.role === 'assistant').some(message => message.content.includes('Terceira Hospedagem')));
  assert.equal(facts.conversation.messages.filter(message => message.images).length, 0);
  const photos = await f.send('Ver fotos', { conversationId: facts.conversation.id });
  assert.deepEqual(photos.conversation.messages.filter(message => message.images).map(message => message.propertyId), ids);
  const askDates = await f.send('Comparar opções', { conversationId: facts.conversation.id });
  assert.match(askDates.conversation.messages.at(-1).content, /datas de entrada e saída/);
  const askGuests = await f.send(`${stay.arrival} a ${stay.departure}`, { conversationId: facts.conversation.id });
  assert.match(askGuests.conversation.messages.at(-1).content, /adultos e crianças/);
  const compared = await f.send('2 adultos e 0 crianças', { conversationId: facts.conversation.id });
  assert.equal(compared.conversation.propertyId, null); assert.equal(compared.booking, null);
  assert.equal(f.calls.pricing.length, 3);
});

for (const allFailed of [false, true]) test(`photo tools report actual WhatsApp delivery counts after media failures (all failed: ${allFailed})`, async t => {
  let loaded = 0;
  const f = fixture(t, { photoService: { async load() { if (++loaded === 1 || allFailed) throw new Error('Unit media failure'); return { buffer: Buffer.from('unit-test-image'), contentType: 'image/jpeg' }; } } });
  let result;
  f.setModel(async ({ execute }) => { result = await execute('photos', { propertyId: ids[0] }); return ''; });
  await f.send('Mostre fotos da Casa Elizabeth sem escolher uma reserva.', { source: 'whatsapp', jid: '5511912345678@s.whatsapp.net' });
  assert.equal(result.sent, allFailed ? 0 : 2);
  assert.equal(result.partial, true);
  assert.equal(result.groups[0].delivery, allFailed ? 'failed' : 'partial');
  assert.equal(f.calls.sent.length, allFailed ? 0 : 2);
  assert.equal(f.data.conversations[0].propertyId, null);
  assert.ok(f.data.conversations[0].messages.filter(message => message.images).every(message => message.images.every(image => typeof image.url === 'string' && !image.buffer)));
  if (allFailed) assert.ok(result.error);
});

test('local request for Jardim bedrooms uses official bedroom captions without selecting a property or sending pool photos', async t => {
  const f = fixture(t, { local: true });
  const initial = await f.send('Conhecer as casas');
  const result = await f.send('Mostre fotos dos quartos da Casa Jardim Piri', { conversationId: initial.conversation.id });
  const messages = result.conversation.messages.filter(message => message.images);
  assert.equal(result.conversation.propertyId, null); assert.equal(result.booking, null);
  assert.equal(messages.length, 1); assert.equal(messages[0].propertyId, ids[1]);
  assert.deepEqual(messages[0].images.map(image => image.photoIndex), [13, 14, 15]);
  assert.ok(messages[0].images.every(image => /suíte|quarto/i.test(image.caption) && !/piscina|lazer/i.test(image.caption)));
  const noMatch = await f.send('Mostre fotos da sauna da Casa Jardim Piri', { conversationId: result.conversation.id });
  assert.equal(noMatch.conversation.messages.filter(message => message.images).length, 1, 'An unavailable topic must not send unrelated generic photos');
  assert.match(noMatch.conversation.messages.at(-1).content, /Não há fotos identificadas desse ambiente/);
  assert.equal(noMatch.conversation.propertyId, null); assert.equal(f.calls.pricing.length, 0);
});

test('photo pagination exposes the next three original indexes without repeats or a preference change', async t => {
  const f = fixture(t);
  f.setModel(async ({ execute }) => {
    const first = await execute('photos', { propertyId: ids[1], limit: 3 });
    assert.equal(first.groups[0].nextOffset, 3); assert.equal(first.groups[0].hasMore, true);
    const second = await execute('photos', { propertyId: ids[1], limit: 3, offset: first.groups[0].nextOffset });
    assert.equal(second.groups[0].nextOffset, 6); assert.equal(second.groups[0].hasMore, true);
    const pages = f.data.conversations[0].messages.filter(message => message.images);
    assert.deepEqual(pages.map(message => message.images.map(image => image.photoIndex)), [[0, 1, 2], [3, 4, 5]]);
    assert.equal(new Set(pages.flatMap(message => message.images.map(image => image.url))).size, 6);
    assert.equal(f.data.conversations[0].propertyId, null);
    await assert.rejects(execute('photos', { propertyId: ids[1], offset: 30 }), { status: 422 });
    return '';
  });
  await f.send('Envie mais fotos sem escolher uma hospedagem para reservar.');
});

test('local public links stay identified by property, preserve missing information and do not select a booking preference', async t => {
  const f = fixture(t, { local: true });
  Object.assign(f.data.properties.find(property => property.id === ids[0]), { websiteUrl: 'https://elizabeth.example.test', instagramUrl: 'https://www.instagram.com/unit-elizabeth/' });
  Object.assign(f.data.properties.find(property => property.id === ids[1]), { websiteUrl: 'https://jardim.example.test', instagramUrl: '' });
  const first = await f.send('Qual o site e Instagram da Casa Jardim Piri?');
  const reply = first.conversation.messages.at(-1).content;
  assert.ok(reply.includes('Site oficial: https://jardim.example.test'));
  assert.ok(reply.includes('Instagram: ainda não cadastrado.'));
  assert.ok(!reply.includes('Motor de reservas:')); assert.ok(!reply.includes('artaxnet.com'));
  assert.ok(!reply.includes('unit-elizabeth')); assert.equal(first.conversation.propertyId, null);
  const all = await f.send('Quais são os links e redes sociais de todas as hospedagens?', { conversationId: first.conversation.id });
  const content = all.conversation.messages.filter(message => message.role === 'assistant').slice(-3).map(message => message.content).join('\n');
  assert.ok(content.includes('https://www.instagram.com/unit-elizabeth/'));
  assert.ok(content.includes('Terceira Hospedagem')); assert.equal(all.conversation.propertyId, null);
  assert.equal(f.calls.pricing.length, 0); assert.equal(f.data.bookings.length, 0);
});

test('local request for a card payment link follows checkout instead of returning institutional links', async t => {
  const f = fixture(t, { local: true });
  const first = await f.send(`Quero reservar de ${stay.arrival} a ${stay.departure} para 2 adultos e 0 crianças.`, { propertyId: ids[0] });
  await f.send('Meu nome é Pessoa Pesquisa', { conversationId: first.conversation.id });
  const result = await f.send('Quero o link de pagamento com cartão.', { conversationId: first.conversation.id });
  assert.ok(result.booking);
  assert.ok(result.conversation.messages.filter(message => message.role === 'assistant').some(message => message.content.includes('/agente/checkout/')));
  assert.ok(!result.conversation.messages.at(-1).content.includes('Instagram:'));
});
