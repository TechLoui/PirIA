import test from 'node:test';
import assert from 'node:assert/strict';
import { checkDeepSeekAccess, getDeepSeekStatus, runDeepSeek } from '../src/reservapiri/deepseek.js';
import { createArtaxApi, createPropertyPricing } from '../src/reservapiri/artax-api.js';

const timestamp = Date.parse('2026-12-02T12:00:00Z');
const now = () => timestamp;
const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
let sequence = 0;
const settings = () => ({ model: 'deepseek-flash', deepseekApiKey: `unit-only-deepseek-health-${++sequence}`, temperature: 0.3 });
const models = () => json({ object: 'list', data: [{ id: 'deepseek-flash', object: 'model' }, { id: 'deepseek-v4-pro', object: 'model' }] });
const completion = () => json({ choices: [{ message: { content: 'Resposta de teste.' } }] });

test('DeepSeek starts pending without key, and configured access is not advertised as verified', async () => {
  const missing = { settings: { model: 'deepseek-flash' }, env: {} };
  assert.deepEqual(getDeepSeekStatus(missing), { provider: 'deepseek', configured: false, status: 'pending', verified: false, lastCheckedAt: null, lastError: null });
  await checkDeepSeekAccess({ ...missing, fetchImpl: () => assert.fail('No request without key') });
  const configured = getDeepSeekStatus({ settings: settings(), env: {} });
  assert.equal(configured.configured, true); assert.equal(configured.status, 'not_checked'); assert.equal(configured.lastCheckedAt, null);
});

test('DeepSeek manual check makes one official GET with no completion body and resets for key/model changes', async () => {
  const config = settings(), calls = [];
  const result = await checkDeepSeekAccess({ settings: config, env: {}, now, fetchImpl: async (url, options) => {
    calls.push({ url, options }); return models();
  } });
  assert.equal(calls.length, 1); assert.equal(calls[0].url, 'https://api.deepseek.com/models');
  assert.equal(calls[0].options.method, 'GET'); assert.equal(calls[0].options.body, undefined);
  assert.equal(calls[0].options.redirect, 'error'); assert.equal(calls[0].options.headers.Authorization, `Bearer ${config.deepseekApiKey}`);
  assert.equal(result.status, 'verified'); assert.equal(result.lastCheckedAt, new Date(timestamp).toISOString());
  assert.equal(result.lastError, null); assert.ok(!JSON.stringify(result).includes(config.deepseekApiKey));
  result.status = 'failed'; assert.equal(getDeepSeekStatus({ settings: config, env: {} }).status, 'verified');
  assert.equal(getDeepSeekStatus({ settings: { ...config, model: 'deepseek-v4-pro' }, env: {} }).status, 'not_checked');
  assert.equal(getDeepSeekStatus({ settings: { ...config, deepseekApiKey: 'unit-only-rotated-key' }, env: {} }).status, 'not_checked');
});

test('DeepSeek coalesces concurrent checks and enforces a cooldown after completion', async () => {
  const config = settings(); let calls = 0, clock = timestamp, release;
  const gate = new Promise(resolve => { release = resolve; });
  const fetchImpl = async () => { calls++; await gate; return models(); };
  const options = { settings: config, env: {}, now: () => clock, fetchImpl };
  const first = checkDeepSeekAccess(options), second = checkDeepSeekAccess(options); release();
  const statuses = await Promise.all([first, second]); assert.equal(calls, 1); assert.deepEqual(statuses[0], statuses[1]);
  await checkDeepSeekAccess(options); assert.equal(calls, 1);
  clock += 60001; await checkDeepSeekAccess(options); assert.equal(calls, 2);
});

test('DeepSeek maps credential/rate/balance/model/token failures to fixed safe messages', async () => {
  const privateMarker = 'NEVER-ECHO-PRIVATE-UPSTREAM';
  for (const [http, body, code] of [
    [401, { error: { message: privateMarker } }, 'DEEPSEEK_AUTH_FAILED'],
    [429, { error: { message: privateMarker } }, 'DEEPSEEK_RATE_LIMITED'],
    [402, { error: { message: privateMarker } }, 'DEEPSEEK_BALANCE_REQUIRED'],
    [400, { error: { code: 'model_not_found', message: privateMarker } }, 'DEEPSEEK_MODEL_UNAVAILABLE'],
    [422, { error: { code: 'context_length_exceeded', message: privateMarker } }, 'DEEPSEEK_TOKEN_LIMIT'],
    [500, { error: { code: privateMarker, message: privateMarker } }, 'DEEPSEEK_UNAVAILABLE']
  ]) {
    const config = settings();
    const status = await checkDeepSeekAccess({ settings: config, env: {}, now, fetchImpl: async () => json(body, http) });
    assert.equal(status.status, 'failed'); assert.equal(status.verified, false); assert.equal(status.lastError.code, code);
    assert.deepEqual(Object.keys(status.lastError).sort(), ['at', 'code', 'message']);
    assert.equal(status.lastError.at, status.lastCheckedAt);
    assert.ok(!JSON.stringify(status).includes(privateMarker)); assert.ok(!JSON.stringify(status).includes(config.deepseekApiKey));
  }
});

test('DeepSeek validates the configured model and bounds streamed response bytes and total time', async () => {
  const missingModel = await checkDeepSeekAccess({ settings: settings(), env: {}, now, fetchImpl: async () => json({ object: 'list', data: [{ id: 'different-model' }] }) });
  assert.equal(missingModel.lastError.code, 'DEEPSEEK_MODEL_UNAVAILABLE');
  let canceled = false;
  const tooLarge = new ReadableStream({ start(controller) { controller.enqueue(new Uint8Array(300000)); }, cancel() { canceled = true; } });
  const oversized = await checkDeepSeekAccess({ settings: settings(), env: {}, now, fetchImpl: async () => new Response(tooLarge) });
  assert.equal(oversized.lastError.code, 'DEEPSEEK_RESPONSE_INVALID'); assert.equal(canceled, true);
  let signal;
  const timedOut = await checkDeepSeekAccess({ settings: settings(), env: {}, now, timeoutMs: 100, fetchImpl: async (_url, options) => { signal = options.signal; return new Promise(() => {}); } });
  assert.equal(timedOut.lastError.code, 'DEEPSEEK_TIMEOUT'); assert.equal(signal.aborted, true);
});

test('real DeepSeek operations update health but retain the existing unavailable fallback code', async () => {
  const config = settings(), options = { settings: config, env: {}, now, history: [], system: 'Unit test', execute: async () => ({}) };
  assert.equal(await runDeepSeek({ ...options, fetchImpl: async () => completion() }), 'Resposta de teste.');
  assert.equal(getDeepSeekStatus(options).status, 'verified');
  await assert.rejects(runDeepSeek({ ...options, fetchImpl: async () => json({ error: { message: 'secret-not-returned' } }, 429) }), { code: 'DEEPSEEK_UNAVAILABLE' });
  const status = getDeepSeekStatus(options); assert.equal(status.status, 'failed'); assert.equal(status.lastError.code, 'DEEPSEEK_RATE_LIMITED');
  assert.ok(!JSON.stringify(status).includes('secret-not-returned'));
  await runDeepSeek({ ...options, fetchImpl: async () => completion() });
  assert.equal(getDeepSeekStatus(options).status, 'verified'); assert.equal(getDeepSeekStatus(options).lastError, null);
});

test('a tool storage failure does not misclassify successful DeepSeek access as a provider outage', async () => {
  const config = settings();
  await assert.rejects(runDeepSeek({ settings: config, env: {}, now, history: [], system: 'Unit test',
    fetchImpl: async () => json({ choices: [{ message: { tool_calls: [{ id: 'unit-call', function: { name: 'catalog', arguments: '{}' } }] } }] }),
    execute: async () => { throw Object.assign(new Error('Unit storage failure'), { code: 'AGENTE_STORE_UNAVAILABLE' }); } }), { code: 'AGENTE_STORE_UNAVAILABLE' });
  assert.equal(getDeepSeekStatus({ settings: config, env: {} }).status, 'verified');
});

test('editing DeepSeek settings during a request cannot attach old credentials health to the new configuration', async () => {
  const config = settings(), original = { ...config }; let release;
  const response = new Promise(resolve => { release = resolve; });
  const request = runDeepSeek({ settings: config, env: {}, now, history: [], system: 'Unit test', execute: async () => ({}), fetchImpl: async () => response });
  config.model = 'deepseek-v4-pro'; release(json({ error: { message: 'private-old-request' } }, 401));
  await assert.rejects(request, { code: 'DEEPSEEK_UNAVAILABLE' });
  assert.equal(getDeepSeekStatus({ settings: config, env: {} }).status, 'not_checked');
  assert.equal(getDeepSeekStatus({ settings: original, env: {} }).lastError.code, 'DEEPSEEK_AUTH_FAILED');
});

const property = { id: 'casa-elizabeth', name: 'Casa Elizabeth', enabled: true, capacity: 9, photos: [] };
const stay = { propertyId: property.id, arrival: '2026-12-17', departure: '2026-12-20', adults: 2, kids: 0, ages: [] };
const availability = () => ({ rooms: { 6819: { 4534: { room_type_id: 6819, rateplan_id: 4534, room_name: 'Casa Elizabeth', rateplan_name: 'Casa da Matriz', allots: 1, price: 3328, taxes: [] } } } });
const artax = fetchImpl => createArtaxApi({ propertyId: property.id, env: { ARTAX_ELIZABETH_API_KEY: `unit-only-artax-health-${++sequence}` }, fetchImpl, now, minIntervalMs: 0 });

test('Artax configured access starts not_checked and an ordinary sold-out stay remains verified', async () => {
  const missing = createArtaxApi({ propertyId: property.id, env: {}, now });
  assert.equal(missing.getStatus().status, 'pending'); assert.equal(missing.getStatus().lastError, null);
  const client = artax(async () => json({ rooms: {} }));
  assert.equal(client.getStatus().status, 'not_checked'); assert.equal(client.getStatus().providerStatus, 'configured');
  await assert.rejects(client.getQuote(stay, property), { code: 'ARTAX_API_NO_AVAILABILITY' });
  const status = client.getStatus(); assert.equal(status.status, 'verified'); assert.equal(status.verified, true);
  assert.equal(status.lastError, null); assert.equal(status.verificationScope, 'read_access'); assert.equal(status.bookingCreationVerified, false);
});

test('Artax status rejects malformed availability and never echoes upstream credentials/errors', async () => {
  const client = artax(async () => json({ error: { message: 'private-upstream-marker' } }, 401));
  await assert.rejects(client.getQuote(stay, property), { code: 'ARTAX_API_AUTH_FAILED' });
  const status = client.getStatus(); assert.equal(status.status, 'failed'); assert.equal(status.lastError.code, 'ARTAX_API_AUTH_FAILED');
  assert.ok(!JSON.stringify(status).includes('private-upstream-marker'));
  status.lastError.message = 'mutated'; assert.notEqual(client.getStatus().lastError.message, 'mutated');
  const malformed = artax(async () => json({ rooms: null }));
  await assert.rejects(malformed.getQuote(stay, property), { code: 'ARTAX_API_INVALID_RESPONSE' });
  assert.equal(malformed.getStatus().status, 'failed'); assert.equal(malformed.getStatus().lastError.code, 'ARTAX_API_INVALID_RESPONSE');
});

test('Artax wrapper resets verification after credential rotation or removal', async () => {
  let credentials = { apiKey: `unit-only-rotation-${++sequence}` };
  const pricing = createPropertyPricing({ env: {}, propertyResolver: () => property, credentialResolver: () => credentials, now,
    clientFactory: options => createArtaxApi({ ...options, minIntervalMs: 0 }), fetchImpl: async () => json(availability()) });
  assert.equal(pricing.getStatus(property.id).status, 'not_checked');
  await pricing.getQuote(stay); assert.equal(pricing.getStatus(property.id).status, 'verified');
  credentials = { apiKey: `unit-only-rotation-${++sequence}` };
  assert.equal(pricing.getStatus(property.id).status, 'not_checked'); assert.equal(pricing.getStatus(property.id).lastCheckedAt, null);
  credentials = { apiKey: '' };
  assert.equal(pricing.getStatus(property.id).status, 'pending'); assert.equal(pricing.getStatus(property.id).verified, false);
  await pricing.close();
});

test('a mocked Artax POST alone never claims verified read access or homologated booking creation', async () => {
  const client = createArtaxApi({ propertyId: property.id, credentials: { apiKey: `unit-only-write-${++sequence}`, writeEnabled: true }, env: {}, now, minIntervalMs: 0,
    fetchImpl: async (_url, options) => { assert.equal(options.method, 'POST'); return json({ booking_id: 1234 }); } });
  await client.createBooking({});
  assert.equal(client.getStatus().status, 'not_checked'); assert.equal(client.getStatus().bookingCreationVerified, false);
});
