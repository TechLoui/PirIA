import test from 'node:test';
import assert from 'node:assert/strict';
import { createCityRoutes, createConfiguredCityRoutes, createFirestoreRoutesBudget } from '../src/nagabot/city-routes.js';
const origin = { latitude: -15.86, longitude: -48.97 }, destination = { latitude: -15.852, longitude: -48.959 };
const response = data => new Response(JSON.stringify(data), { headers: { 'Content-Type': 'application/json' } });
test('road routing is disabled until its own key and durable quota are configured; no status check performs I/O', async () => {
  let calls = 0;
  for (const config of [{}, { enabled: true, apiKey: 'dedicated-key' }, { enabled: true, apiKey: 'dedicated-key', budget: { reserve() {} } }]) {
    const service = createCityRoutes({ ...config, fetchImpl: async () => { calls++; } }); assert.equal(service.status().configured, false); await assert.rejects(service.compute({ origin, destination }));
  }
  assert.equal(createConfiguredCityRoutes({ demo: true, env: { PIRIA_GOOGLE_ROUTES_ENABLED: 'true', PIRIA_GOOGLE_ROUTES_API_KEY: 'dedicated-key' } }).status().configured, false); assert.equal(calls, 0);
});
test('reserve before Google I/O, fixed field mask, coordinates only and no traffic claim', async () => {
  const reservations = []; let outbound;
  const service = createCityRoutes({ enabled: true, apiKey: 'dedicated-routes-key', dailyLimit: 3, budget: { durable: true, async reserve(value) { reservations.push(value); } }, fetchImpl: async (url, options) => { assert.equal(reservations.length, 1); outbound = { url, ...options }; return response({ routes: [{ distanceMeters: 1234, duration: '123.5s' }] }); } });
  const value = await service.compute({ origin, destination, mode: 'walking' });
  assert.equal(value.distanceMeters, 1234); assert.equal(value.durationSeconds, 123.5); assert.equal(value.trafficAware, false);
  assert.equal(outbound.url, 'https://routes.googleapis.com/directions/v2:computeRoutes'); assert.equal(outbound.redirect, 'error'); assert.equal(outbound.headers['X-Goog-FieldMask'], 'routes.distanceMeters,routes.duration');
  const body = JSON.parse(outbound.body); assert.deepEqual(body.origin.location.latLng, origin); assert.equal(body.travelMode, 'WALK'); assert.ok(!Object.hasOwn(body, 'routingPreference')); assert.ok(!JSON.stringify(service.status()).includes('key')); assert.deepEqual(Object.keys(reservations[0]).sort(), ['day', 'limit']);
});
test('quota, invalid input, timeout, oversized and malformed provider replies never produce a distance', async () => {
  const budget = { durable: true, async reserve() {} }; let calls = 0;
  const denied = createCityRoutes({ enabled: true, apiKey: 'dedicated-key', budget: { durable: true, async reserve() { throw Error('limit'); } }, fetchImpl: async () => { calls++; } });
  await assert.rejects(denied.compute({ origin, destination })); assert.equal(calls, 0);
  for (const data of [{ routes: [] }, { routes: [{ distanceMeters: -1, duration: '10s' }] }, { routes: [{ distanceMeters: 12, duration: 'tomorrow' }] }, { routes: [{ distanceMeters: 12, duration: '99999999s' }] }]) {
    const service = createCityRoutes({ enabled: true, apiKey: 'dedicated-key', budget, fetchImpl: async () => response(data) }); await assert.rejects(service.compute({ origin, destination }), { code: 'CITY_ROUTE_UNAVAILABLE' });
  }
  const timeout = createCityRoutes({ enabled: true, apiKey: 'dedicated-key', budget, timeoutMs: 15, fetchImpl: () => new Promise(() => {}) }); await assert.rejects(timeout.compute({ origin, destination }), { code: 'CITY_ROUTE_UNAVAILABLE' });
  await assert.rejects(timeout.compute({ origin: { latitude: 'bad', longitude: 0 }, destination }));
});
test('the production quota persists counts without location or identity data and refuses a foreign project', async () => {
  const rows = new Map();
  const db = { projectId: 'fut-ia-97aeb', collection: () => ({ doc: () => ({ collection: () => ({ doc: id => id }) }) }), async runTransaction(work) { return work({ get: async id => ({ exists: rows.has(id), data: () => rows.get(id) }), set: (id, data) => rows.set(id, data) }); } };
  const budget = createFirestoreRoutesBudget(db); await budget.reserve({ day: '2026-12-10', limit: 1 }); await assert.rejects(budget.reserve({ day: '2026-12-10', limit: 1 }));
  assert.deepEqual(rows.get('google_routes_2026-12-10'), { day: '2026-12-10', count: 1 }); assert.throws(() => createFirestoreRoutesBudget({ ...db, projectId: 'grupo-zanotto' }));
});
