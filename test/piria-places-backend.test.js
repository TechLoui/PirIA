import test from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { normalizeBusiness, publicBusiness, createCatalogueService, PIRENOPOLIS_CENTER } from '../src/nagabot/catalogue.js';
import { createGooglePlacesAdapter, createConfiguredGooglePlacesAdapter, createFirestorePlacesBudget, PLACES_SEARCH_FIELD_MASK } from '../src/nagabot/places.js';
import { createMemoryRepository } from '../src/nagabot/repository.js';
import { createNagabotApp } from '../src/nagabot/app.js';
import { createNagabotAuth } from '../src/nagabot/auth.js';
import { createVault } from '../src/nagabot/vault.js';

const official = { id: 'pousada', name: 'Pousada oficial', category: 'hospedagem', publicationStatus: 'published', summary: 'Hospedagem oficial com localização e fotos conferidas.', sources: [{ url: 'https://pousada.example/', title: 'Site oficial', checkedAt: '2026-12-02' }], verifiedAt: '2026-12-02' };
const photo = patch => ({ url: 'https://pousada.example/foto.jpg', sourceUrl: 'https://pousada.example/', caption: 'Área externa da pousada', ...patch });
const payload = patch => ({ places: [{ id: 'ChIJ-verified', displayName: { text: 'Pousada oficial' }, formattedAddress: 'Centro, Pirenópolis - GO, Brasil', location: PIRENOPOLIS_CENTER, googleMapsUri: 'https://maps.google.com/?cid=123456', ...patch }] });
const json = (value, init = {}) => new Response(JSON.stringify(value), { headers: { 'content-type': 'application/json' }, ...init });
function budgetFixture() {
  const records = new Map(), paths = []; let queue = Promise.resolve();
  const document = path => ({ path, collection: name => collection(`${path}/${name}`) });
  const collection = path => ({ doc: id => document(`${path}/${id}`) });
  const db = { projectId: 'fut-ia-97aeb', collection, runTransaction(fn) {
    const result = queue.then(async () => {
      const writes = [], result = await fn({ async get(ref) { paths.push(ref.path); return { exists: records.has(ref.path), data: () => structuredClone(records.get(ref.path)) }; }, set(ref, value) { writes.push([ref.path, structuredClone(value)]); } });
      for (const [path, value] of writes) records.set(path, value); return result;
    }); queue = result.catch(() => {}); return result;
  } };
  return { db, records, paths, store: createFirestorePlacesBudget(db) };
}

test('maps links, place IDs and verified numeric coordinates are optional and bounded to the Pirenópolis region', () => {
  const record = normalizeBusiness({ ...official, mapsUrl: 'https://goo.gl/maps/AabbCC', location: PIRENOPOLIS_CENTER, googlePlaceId: 'ChIJ-verified' }, official.id);
  assert.deepEqual(record.location, PIRENOPOLIS_CENTER); assert.equal(record.mapsUrl, 'https://goo.gl/maps/AabbCC');
  for (const mapsUrl of ['https://maps.google.com/maps?cid=123456', 'https://maps.google.com/maps/place/Pirenopolis', 'https://g.page/RodasDoTempo?share']) assert.equal(normalizeBusiness({ ...official, mapsUrl }, official.id).mapsUrl, mapsUrl);
  for (const mapsUrl of ['https://example.com/maps', 'https://google.com.evil.example/maps', 'https://www.google.com/url?url=https://evil.example', 'javascript:alert(1)', 'https://goo.gl/anything']) assert.throws(() => normalizeBusiness({ ...official, mapsUrl }, official.id), { status: 422 });
  for (const location of [{ latitude: '-15.8525', longitude: -48.959 }, { latitude: 0, longitude: 0 }, { latitude: Infinity, longitude: -48 }, { latitude: -16.68, longitude: -49.25 }, { ...PIRENOPOLIS_CENTER, arbitrary: true }]) assert.throws(() => normalizeBusiness({ ...official, location }, official.id), { status: 422 });
  assert.throws(() => normalizeBusiness({ ...official, googlePlaceId: 'places/secret' }, official.id), { status: 422 });
});

test('photo provenance is preserved for review; public API never exposes unapproved or unsupported Google media', async () => {
  const record = normalizeBusiness({ ...official, photos: [photo({}), photo({ url: 'https://pousada.example/approved.jpg', attribution: 'Pousada oficial', reviewStatus: 'approved', displayAllowed: true }), photo({ url: 'https://pousada.example/hidden.jpg', attribution: 'Pousada oficial', reviewStatus: 'approved', displayAllowed: false }), photo({ url: 'https://lh3.googleusercontent.com/temporary', attribution: 'Autor da foto', reviewStatus: 'approved', displayAllowed: true, provider: 'google_places' })] }, official.id);
  assert.equal(record.photos[0].reviewStatus, 'pending'); assert.equal(record.photos[0].displayAllowed, false); assert.equal(record.photos[0].provider, 'official_website');
  const visible = publicBusiness(record).photos;
  assert.equal(visible.length, 1); assert.equal(visible[0].attribution, 'Pousada oficial'); assert.ok(!JSON.stringify(visible).includes('temporary'));
  for (const patch of [{ reviewStatus: 'fake' }, { reviewStatus: 'pending', displayAllowed: true, attribution: 'Pousada oficial' }, { reviewStatus: 'approved', displayAllowed: true }, { provider: 'scraped_maps' }]) assert.throws(() => normalizeBusiness({ ...official, photos: [photo(patch)] }, official.id), { status: 422 });
  const repository = createMemoryRepository(); await repository.putUser('admin', { uid: 'admin', platformRole: 'superadmin', status: 'active' });
  const catalogue = createCatalogueService({ repository, seed: [] }); await catalogue.save('admin', official.id, { ...official, photos: record.photos, mapsUrl: 'https://maps.google.com/?cid=123456', location: PIRENOPOLIS_CENTER });
  assert.equal((await catalogue.getAdmin('admin', official.id)).photos.length, 4);
  assert.equal((await catalogue.listPublic()).businesses[0].photos.length, 1);
});

test('missing key or durable budget never invokes Google or consumes a request', async () => {
  let calls = 0;
  const fetchImpl = async () => { calls++; return json(payload()); };
  const disabled = createGooglePlacesAdapter({ fetchImpl });
  assert.equal(disabled.status().status, 'missing_api_key'); assert.equal(disabled.status().ready, false);
  await assert.rejects(() => disabled.search({ q: 'pousadas' }), { code: 'PLACES_NOT_CONFIGURED' });
  const noBudget = createGooglePlacesAdapter({ apiKey: 'private-test-key', fetchImpl });
  assert.equal(noBudget.status().status, 'missing_daily_budget');
  await assert.rejects(() => noBudget.search({ q: 'pousadas' }), { code: 'PLACES_BUDGET_UNAVAILABLE' });
  assert.equal(calls, 0); assert.ok(!JSON.stringify(noBudget.status()).includes('private-test-key'));
});

test('runtime configuration keeps demo disabled even with production secrets and rejects missing durable production budget', async () => {
  let calls = 0; const fetchImpl = async () => { calls++; return json(payload()); }, budget = budgetFixture();
  const demo = createConfiguredGooglePlacesAdapter({ env: { NAGABOT_GOOGLE_PLACES_API_KEY: 'private-test-key', NAGABOT_GOOGLE_PLACES_DAILY_LIMIT: 'invalid' }, demo: true, db: budget.db, fetchImpl });
  assert.equal(demo.status().configured, false); assert.equal(demo.status().ready, false);
  await assert.rejects(() => demo.search({ q: 'pousadas' }), { code: 'PLACES_NOT_CONFIGURED' });
  assert.equal(budget.paths.length, 0); assert.equal(budget.records.size, 0);
  const withoutDb = createConfiguredGooglePlacesAdapter({ env: { NAGABOT_GOOGLE_PLACES_API_KEY: 'private-test-key' }, fetchImpl });
  assert.equal(withoutDb.status().configured, true); assert.equal(withoutDb.status().ready, false); assert.equal(withoutDb.status().status, 'missing_daily_budget');
  await assert.rejects(() => withoutDb.search({ q: 'pousadas' }), { code: 'PLACES_BUDGET_UNAVAILABLE' });
  assert.equal(calls, 0);
});

test('runtime environment bounds quotas and enables only the explicit admin search without startup or status I/O', async () => {
  const budget = budgetFixture(); let calls = 0;
  const env = { NAGABOT_GOOGLE_PLACES_API_KEY: 'private-test-key', NAGABOT_GOOGLE_PLACES_DAILY_LIMIT: '2', NAGABOT_GOOGLE_PLACES_MIN_INTERVAL_MS: '30000' };
  const adapter = createConfiguredGooglePlacesAdapter({ env, db: budget.db, fetchImpl: async () => { calls++; return json(payload()); } });
  assert.equal(adapter.status().ready, true); assert.equal(adapter.status().dailyRequestLimit, 2); assert.equal(adapter.status().minimumIntervalMs, 30000);
  assert.equal(calls, 0); assert.equal(budget.paths.length, 0); assert.equal(budget.records.size, 0);
  await adapter.search({ q: 'pousadas' }); assert.equal(calls, 1); assert.equal(budget.records.size, 1);
  for (const patch of [{ NAGABOT_GOOGLE_PLACES_DAILY_LIMIT: '101' }, { NAGABOT_GOOGLE_PLACES_DAILY_LIMIT: '0' }, { NAGABOT_GOOGLE_PLACES_DAILY_LIMIT: '1.5' }, { NAGABOT_GOOGLE_PLACES_DAILY_LIMIT: '-1' }, { NAGABOT_GOOGLE_PLACES_MIN_INTERVAL_MS: '999' }, { NAGABOT_GOOGLE_PLACES_MIN_INTERVAL_MS: '3600001' }, { NAGABOT_GOOGLE_PLACES_MIN_INTERVAL_MS: '1000ms' }]) assert.throws(() => createConfiguredGooglePlacesAdapter({ env: { ...env, ...patch }, db: budget.db }), { code: 'PLACES_INVALID_CONFIGURATION' });
  const unconfigured = createConfiguredGooglePlacesAdapter({ env: { NAGABOT_GOOGLE_PLACES_API_KEY: '' } });
  assert.equal(unconfigured.status().configured, false); assert.equal(unconfigured.status().dailyRequestLimit, 10); assert.equal(unconfigured.status().minimumIntervalMs, 15000);
});

test('explicit Places search uses one fixed endpoint, minimal fieldmask, geographical restriction and at most five results', async () => {
  const budget = budgetFixture(), requests = [];
  const adapter = createGooglePlacesAdapter({ apiKey: 'private-test-key', budgetStore: budget.store, fetchImpl: async (url, init) => { requests.push({ url, init }); return json(payload()); } });
  const result = await adapter.search({ q: 'pousadas', pageSize: 3 });
  assert.equal(requests.length, 1); assert.equal(requests[0].url, 'https://places.googleapis.com/v1/places:searchText');
  const init = requests[0].init, body = JSON.parse(init.body);
  assert.equal(init.method, 'POST'); assert.equal(init.redirect, 'error'); assert.equal(init.headers['X-Goog-FieldMask'], PLACES_SEARCH_FIELD_MASK);
  assert.equal(init.headers['X-Goog-Api-Key'], 'private-test-key'); assert.equal(body.pageSize, 3); assert.equal(body.regionCode, 'BR'); assert.ok(body.locationRestriction.rectangle); assert.match(body.textQuery, /Pirenópolis/);
  assert.ok(!init.headers['X-Goog-FieldMask'].includes('*')); assert.ok(!init.headers['X-Goog-FieldMask'].includes('photos')); assert.ok(!init.headers['X-Goog-FieldMask'].includes('reviews'));
  assert.equal(result.transient, true); assert.equal(result.attribution, 'Google Maps'); assert.equal(result.results[0].googlePlaceId, 'ChIJ-verified');
  assert.ok(!JSON.stringify(result).includes('private-test-key')); assert.equal(result.budget.used, 1);
  assert.ok(budget.paths.every(path => path.startsWith('nagabot/main/usage/google_places_')));
});

test('durable daily cap survives adapter recreation, counts failed requests and atomically blocks concurrent excess', async () => {
  const budget = budgetFixture(); let clock = Date.parse('2026-12-02T12:00:00Z'), calls = 0;
  const options = { apiKey: 'private-test-key', budgetStore: budget.store, dailyRequestLimit: 1, now: () => clock, fetchImpl: async () => { calls++; throw new Error('upstream private-test-key must not escape'); } };
  await assert.rejects(() => createGooglePlacesAdapter(options).search({ q: 'pousadas' }), error => error.code === 'PLACES_REQUEST_FAILED' && !error.message.includes('private-test-key'));
  clock += 60000;
  await assert.rejects(() => createGooglePlacesAdapter(options).search({ q: 'pousadas' }), { code: 'PLACES_DAILY_BUDGET_REACHED' }); assert.equal(calls, 1);
  clock += 86400000;
  const concurrent = await Promise.allSettled([createGooglePlacesAdapter(options).search({ q: 'pousadas' }), createGooglePlacesAdapter(options).search({ q: 'restaurantes' })]);
  assert.equal(calls, 2); assert.equal(concurrent.filter(result => result.status === 'rejected' && result.reason.code === 'PLACES_DAILY_BUDGET_REACHED').length, 1);
});

test('cooldown and invalid search parameters prevent network calls; foreign-city results and redirect failures are rejected', async () => {
  const budget = budgetFixture(); let calls = 0;
  const adapter = createGooglePlacesAdapter({ apiKey: 'private-test-key', budgetStore: budget.store, now: () => Date.parse('2026-12-02T12:00:00Z'), fetchImpl: async () => { calls++; return json(payload({ formattedAddress: 'Anápolis, GO' })); } });
  for (const query of [{ q: 'a' }, { q: 'pousadas', pageSize: 6 }, { q: 'pousadas', fieldMask: '*' }, { q: 'pousadas', pageToken: 'auto-next' }]) await assert.rejects(() => adapter.search(query), { code: 'PLACES_INVALID_SEARCH' });
  assert.equal(calls, 0); assert.deepEqual((await adapter.search({ q: 'pousadas' })).results, []);
  await assert.rejects(() => adapter.search({ q: 'pousadas' }), { code: 'PLACES_COOLDOWN' }); assert.equal(calls, 1);
  const redirect = createGooglePlacesAdapter({ apiKey: 'private-test-key', budgetStore: budgetFixture().store, fetchImpl: async () => new Response('', { status: 302, headers: { location: 'https://attacker.example' } }) });
  await assert.rejects(() => redirect.search({ q: 'pousadas' }), { code: 'PLACES_REQUEST_FAILED' });
});

test('Places network/body timeout, malformed and oversized responses are bounded and sanitized', async () => {
  for (const fetchImpl of [async () => json({ places: 'bad' }), async () => new Response('private-test-key', { headers: { 'content-type': 'text/html' } }), async () => new Response('x'.repeat(300000), { headers: { 'content-type': 'application/json' } })]) {
    const adapter = createGooglePlacesAdapter({ apiKey: 'private-test-key', budgetStore: budgetFixture().store, fetchImpl });
    await assert.rejects(() => adapter.search({ q: 'pousadas' }), error => error.code === 'PLACES_INVALID_RESPONSE' && !error.message.includes('private-test-key'));
  }
  let signal;
  const stalled = createGooglePlacesAdapter({ apiKey: 'private-test-key', budgetStore: budgetFixture().store, timeoutMs: 10, fetchImpl: async (_url, init) => { signal = init.signal; return new Response(new ReadableStream({ start() {} }), { headers: { 'content-type': 'application/json' } }); } });
  await assert.rejects(() => stalled.search({ q: 'pousadas' }), { code: 'PLACES_TIMEOUT' }); assert.equal(signal.aborted, true);
});

test('provider endpoints require administrator authentication and public catalogue never invokes paid search', async t => {
  const repository = createMemoryRepository(), publicUrl = 'http://localhost:8093';
  const auth = createNagabotAuth({ repository, publicUrl, demo: true }); let paidSearchCalls = 0;
  const placesAdapter = { status: () => ({ id: 'google_places', configured: false, ready: false, status: 'missing_api_key' }), search: async () => { paidSearchCalls++; return { results: [] }; } };
  const { app } = createNagabotApp({ repository, auth, placesAdapter, vault: createVault({ masterKey: randomBytes(32) }), publicUrl, catalogueOptions: { seed: [official] } });
  const server = app.listen(0, '127.0.0.1'); await new Promise(resolve => server.once('listening', resolve));
  t.after(() => new Promise(resolve => { server.closeAllConnections(); server.close(resolve); }));
  const origin = `http://127.0.0.1:${server.address().port}`, path = '/api/nagabot/admin/catalogue/providers/google-places';
  assert.equal((await fetch(origin + path)).status, 401);
  await fetch(origin + '/api/piria/catalogue'); assert.equal(paidSearchCalls, 0);
  const login = await fetch(origin + '/api/nagabot/auth/demo', { method: 'POST', headers: { Origin: publicUrl, 'Content-Type': 'application/json' }, body: '{}' });
  const loginData = await login.json(), cookie = login.headers.get('set-cookie').split(';')[0], headers = { Cookie: cookie, Origin: publicUrl, 'Content-Type': 'application/json' };
  assert.equal((await (await fetch(origin + path, { headers })).json()).provider.status, 'missing_api_key'); assert.equal(paidSearchCalls, 0);
  assert.equal((await fetch(origin + path + '/search', { method: 'POST', headers: { ...headers, Origin: 'https://attacker.example' }, body: '{"q":"pousadas"}' })).status, 403);
  const user = await repository.getUser(loginData.user.uid); await repository.putUser(user.uid, { ...user, platformRole: null });
  assert.equal((await fetch(origin + path, { headers })).status, 403); assert.equal(paidSearchCalls, 0);
});
