import test from 'node:test';
import assert from 'node:assert/strict';
import { createArtaxApi, createPropertyPricing, artaxCredentialStatus } from '../src/reservapiri/artax-api.js';

const timestamp = Date.parse('2026-12-02T12:00:00Z');
const property = { id: 'casa-elizabeth', name: 'Casa Elizabeth', enabled: true, capacity: 9, publicBookingUrl: 'https://casa-elizabeth.artaxnet.com', photos: [] };
const stay = { propertyId: property.id, roomId: 'casa-inteira', arrival: '2026-12-17', departure: '2026-12-20', adults: 2, kids: 0, ages: [] };
const option = overrides => ({ room_type_id: 6819, rateplan_id: 4534, room_name: 'Casa Elizabeth', rateplan_name: 'Casa da Matriz', price: 3328, price_per_nights: 1109.33, allots: 1, capacity: { adults: 9, kids: 5 }, cancellation_policy: 'Free until 14 days before arrival; then 100%.', prepayment_policy: '100% after booking', taxes: [], ...overrides });
const available = overrides => ({ rooms: { 6819: { 4534: option(overrides) } } });
const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
let nextKey = 0;
function fixture({ response = available(), env: extra = {}, fetchImpl } = {}) {
  const env = { ARTAX_ELIZABETH_API_KEY: `private-elizabeth-fixture-${++nextKey}`, ARTAX_ELIZABETH_PUBLIC_KEY: 'public-fixture-not-sent', ...extra };
  const calls = [];
  const client = createArtaxApi({ propertyId: property.id, env, now: () => timestamp, minIntervalMs: 0,
    fetchImpl: async (url, options) => { calls.push({ url, options }); return fetchImpl ? fetchImpl(url, options) : json(response); } });
  return { client, env, calls };
}

test('API Elizabeth usa somente Bearer próprio e preserva total/IDs da tarifa', async () => {
  const f = fixture(); assert.equal(f.client.getStatus().verified, false); const quote = await f.client.getQuote(stay, property);
  assert.equal(quote.totalCents, 332800);
  assert.equal(quote.nightlyCents, 110933);
  assert.equal(quote.artaxRoomId, '6819');
  assert.equal(quote.artaxRateplanId, 4534);
  assert.equal(quote.source, 'artax'); assert.equal(quote.sourceType, 'api');
  assert.equal(quote.propertyId, property.id);
  assert.equal(f.calls[0].options.headers.Authorization, `Bearer ${f.env.ARTAX_ELIZABETH_API_KEY}`);
  assert.equal(f.calls[0].options.headers.ClientId, undefined);
  assert.equal(f.calls[0].options.headers.PublicKey, undefined);
  assert.equal(f.calls[0].options.redirect, 'error');
  assert.ok(!JSON.stringify(quote).includes(f.env.ARTAX_ELIZABETH_API_KEY));
  assert.ok(!JSON.stringify(f.client.getStatus()).includes(f.env.ARTAX_ELIZABETH_PUBLIC_KEY));
  assert.equal(f.client.getStatus().verified, true);
});

test('crianças exigem idades e a consulta envia ages indexadas sem trocar ocupação', async () => {
  const f = fixture();
  await assert.rejects(f.client.getQuote({ ...stay, kids: 1 }, property), { code: 'ARTAX_API_CHILD_AGES_REQUIRED' });
  const quote = await f.client.getQuote({ ...stay, kids: 2, ages: [7, 3] }, property);
  const url = new URL(f.calls[0].url);
  assert.equal(url.searchParams.get('ages[0]'), '7'); assert.equal(url.searchParams.get('ages[1]'), '3');
  assert.deepEqual(quote.ages, [7, 3]); assert.equal(quote.kids, 2);
});

test('requisições concorrentes de disponibilidade são deduplicadas e resultados não compartilham mutações', async () => {
  const f = fixture(); const [one, two] = await Promise.all([f.client.getQuote(stay, property), f.client.getQuote(stay, property)]);
  assert.equal(f.calls.length, 1); one.ages.push(9); assert.deepEqual(two.ages, []);
});

test('Jardim sem chave própria nunca recebe credenciais globais ou Elizabeth', async () => {
  let calls = 0;
  const env = { ARTAX_ELIZABETH_API_KEY: 'elizabeth-only', ARTAX_API_KEY: 'global-other-property', ARTAX_CLIENT_ID: 'legacy-other', ARTAX_CLIENT_SECRET: 'legacy-other-secret' };
  const client = createArtaxApi({ propertyId: 'casa-jardim-piri', env, now: () => timestamp, fetchImpl: async () => { calls++; return json(available()); } });
  assert.equal(client.getStatus().configured, false);
  await assert.rejects(client.getQuote({ ...stay, propertyId: 'casa-jardim-piri' }, { ...property, id: 'casa-jardim-piri', name: 'Casa Jardim Piri' }), { code: 'ARTAX_API_NOT_CONFIGURED' });
  assert.equal(calls, 0);
});

test('cliente rejeita propriedade divergente antes de consultar', async () => {
  const f = fixture();
  await assert.rejects(f.client.getQuote({ ...stay, propertyId: 'casa-jardim-piri' }, property), { code: 'ARTAX_API_PROPERTY_MISMATCH' });
  await assert.rejects(f.client.checkAvailability(stay, { ...property, id: 'casa-jardim-piri' }), { code: 'ARTAX_API_PROPERTY_MISMATCH' });
  assert.equal(f.calls.length, 0);
});

test('opções de outra propriedade, sem allot ou preço inexato não viram cotação', async () => {
  for (const overrides of [{ room_name: 'Pousada Casa Zanotto' }, { allots: 0 }, { price: '1.005' }, { rateplan_id: 9999 }]) {
    const f = fixture({ response: available(overrides) });
    await assert.rejects(f.client.getQuote(stay, property), { code: 'ARTAX_API_NO_AVAILABILITY' });
  }
  const tax = fixture({ response: available({ taxes: [{ name: 'Taxa extra', amount: 50 }] }) });
  await assert.rejects(tax.client.getQuote(stay, property), { code: 'ARTAX_API_TAX_REVIEW_REQUIRED' });
});

test('erro do upstream é redigido e 401 bloqueia tempestade de novas chamadas', async () => {
  const f = fixture({ fetchImpl: async () => json({ error: 'private-elizabeth-fixture upstream echo secret' }, 401) });
  await assert.rejects(f.client.getQuote(stay, property), error => { assert.equal(error.code, 'ARTAX_API_AUTH_FAILED'); assert.ok(!error.message.includes('upstream echo')); return true; });
  await assert.rejects(f.client.getQuote(stay, property), { code: 'ARTAX_API_BUSY' });
  assert.equal(f.calls.length, 1);
});

test('createBooking fica desativado por padrão e não faz POST', async () => {
  const f = fixture(); await assert.rejects(f.client.createBooking({ arbitrary: true }), { code: 'ARTAX_PMS_WRITE_DISABLED' });
  assert.equal(f.calls.length, 0);
});

test('roteador prioriza API configurada e não usa fallback público quando a API falha', async () => {
  let apiCalls = 0, publicCalls = 0;
  const env = { ARTAX_ELIZABETH_API_KEY: 'configured-key' };
  const pricing = createPropertyPricing({ env, propertyResolver: () => property,
    clientFactory: () => ({ async getQuote() { apiCalls++; throw new Error('API unavailable'); } }),
    publicPricing: { async getQuote() { publicCalls++; return { totalCents: 1 }; } } });
  await assert.rejects(pricing.getQuote(stay), /API unavailable/);
  assert.equal(apiCalls, 1); assert.equal(publicCalls, 0);
});

test('roteador não utiliza fonte Elizabeth para Jardim pendente', async () => {
  let calls = 0;
  const pricing = createPropertyPricing({ env: {}, propertyResolver: () => ({ id: 'casa-jardim-piri', name: 'Casa Jardim Piri', enabled: true }), publicPricing: { async getQuote() { calls++; } } });
  await assert.rejects(pricing.getQuote({ ...stay, propertyId: 'casa-jardim-piri' }), { code: 'ARTAX_API_NOT_CONFIGURED' });
  assert.equal(calls, 0);
  assert.equal(artaxCredentialStatus('casa-jardim-piri', {}).configured, false);
});

test('missing private API never uses a legacy public booking URL or public pricing adapter', async () => {
  let requests = 0, publicCalls = 0;
  const pricing = createPropertyPricing({ env: {}, propertyResolver: () => property,
    fetchImpl: async () => { requests++; throw new Error('No network expected'); },
    publicPricing: { async getQuote() { publicCalls++; return { totalCents: 332800, source: 'artax', sourceType: 'public' }; } } });
  await assert.rejects(pricing.getQuote(stay), { code: 'ARTAX_API_NOT_CONFIGURED' });
  assert.equal(requests, 0); assert.equal(publicCalls, 0);
  assert.equal(pricing.getStatus(property.id).configured, false);
  await pricing.close();
});

test('credencial do painel tem precedência sobre env e a chave pública nunca é enviada', async () => {
  const calls = [];
  const client = createArtaxApi({ propertyId: property.id, env: { ARTAX_ELIZABETH_API_KEY: 'older-env-key' }, credentials: { apiKey: 'new-panel-key', publicKey: 'panel-public-not-auth' }, now: () => timestamp, minIntervalMs: 0,
    fetchImpl: async (_url, options) => { calls.push(options); return json(available()); } });
  await client.getQuote(stay, property);
  assert.equal(calls[0].headers.Authorization, 'Bearer new-panel-key');
  assert.ok(!JSON.stringify(calls[0]).includes('older-env-key'));
  assert.ok(!JSON.stringify(calls[0]).includes('panel-public-not-auth'));
  assert.ok(!JSON.stringify(client.getStatus()).includes('new-panel-key'));
});

test('rotação de chave do painel recria cliente sem manter credencial anterior', async () => {
  let credentials = { apiKey: 'rotation-fixture-first' };
  const received = [];
  const pricing = createPropertyPricing({ env: {}, propertyResolver: () => property, credentialResolver: () => credentials, clientFactory: args => {
    received.push(args.credentials.apiKey); return { getQuote: async () => ({ propertyId: property.id }), getStatus: () => ({ status: 'configured' }) };
  } });
  await pricing.getQuote(stay); credentials = { apiKey: 'rotation-fixture-second' }; await pricing.getQuote(stay);
  assert.deepEqual(received, ['rotation-fixture-first', 'rotation-fixture-second']);
  assert.ok(!JSON.stringify(pricing.getStatus()).includes('rotation-fixture'));
  pricing.invalidateProperty(property.id); await pricing.getQuote(stay); assert.equal(received.length, 3);
});

test('propriedade nova pode usar credencial própria do painel, mantendo verificação de nome e escopo', async () => {
  const custom = { id: 'casa-das-flores', name: 'Casa das Flores', capacity: 6, enabled: true };
  let requests = 0;
  const client = createArtaxApi({ propertyId: custom.id, env: {}, credentials: { apiKey: 'custom-scope-key' }, minIntervalMs: 0, now: () => timestamp, fetchImpl: async () => { requests++; return json({ rooms: { 7001: { 8001: { ...option({ room_type_id: 7001, rateplan_id: 8001, room_name: custom.name }), capacity: { adults: 6, kids: 3 } } } } }); } });
  const result = await client.getQuote({ ...stay, propertyId: custom.id }, custom);
  assert.equal(result.propertyId, custom.id); assert.equal(result.artaxRoomId, '7001'); assert.equal(requests, 1);
  assert.equal(client.getStatus().writeEnabled, false);
});

test('API Jardim usa chave própria e mapeamento validado 7296/4730 sem herdar Elizabeth', async () => {
  const garden = { ...property, id: 'casa-jardim-piri', name: 'Casa Jardim Piri', publicBookingUrl: 'https://casa-jardim-piri.artaxnet.com' };
  const calls = [];
  const client = createArtaxApi({ propertyId: garden.id, env: { ARTAX_JARDIM_PIRI_API_KEY: 'private-garden-fixture', ARTAX_ELIZABETH_API_KEY: 'must-not-use-elizabeth-key' }, now: () => timestamp, minIntervalMs: 0,
    fetchImpl: async (_url, options) => { calls.push(options); return json({ rooms: { 7296: { 4730: option({ room_type_id: 7296, rateplan_id: 4730, room_name: garden.name, rateplan_name: 'Padrão', price: 2770 }) } } }); } });
  const result = await client.getQuote({ ...stay, propertyId: garden.id }, garden);
  assert.equal(result.totalCents, 277000); assert.equal(result.artaxRoomId, '7296'); assert.equal(result.artaxRateplanId, 4730); assert.equal(result.rateplanName, 'Padrão');
  assert.equal(result.propertyId, garden.id); assert.equal(result.sourceType, 'api');
  assert.equal(calls[0].headers.Authorization, 'Bearer private-garden-fixture');
  assert.ok(!JSON.stringify(calls).includes('must-not-use-elizabeth-key'));
});
