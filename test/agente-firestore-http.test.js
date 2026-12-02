import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import { once } from 'node:events';
import { createReservaPiri } from '../src/reservapiri/routes.js';
import { defaultSettings } from '../src/reservapiri/store.js';
import { defaultProperties, sanitizeProperty } from '../src/reservapiri/properties.js';

const adminToken = 'agente-http-flush-test-only-token';
const adminHeaders = { Authorization: `Bearer ${adminToken}` };
const testOptions = { timeout: 15_000 };
const unavailable = () => Object.assign(new Error('Armazenamento temporariamente indisponível.'), {
  status: 503, code: 'AGENTE_STORE_UNAVAILABLE',
});

function deferred() {
  let resolve, reject;
  const promise = new Promise((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
}

/** A synchronous dirty marker with an independently controlled asynchronous commit. */
function controlledStore() {
  const data = {
    version: 1,
    settings: { ...defaultSettings(), allowedPhones: [], priceSource: 'demo' },
    properties: defaultProperties(), propertySecrets: {}, conversations: [], bookings: [], messageIds: [],
    leads: [{ id: 'lead-http-flush', propertyId: 'casa-elizabeth', source: 'whatsapp', name: 'Pessoa QA',
      phone: '11912345678', email: 'qa@example.test', status: 'new', stage: 'new', tags: [], notes: '',
      createdAt: '2026-12-01T12:00:00.000Z', updatedAt: '2026-12-01T12:00:00.000Z' }],
  };
  data.properties.push(sanitizeProperty({ id: 'casa-qa-seed', name: 'Casa QA inicial', capacity: 4,
    priceSource: 'demo', nightlyCents: 10000, brief: 'Propriedade fictícia para testes HTTP.' }));
  let committed = structuredClone(data), revision = 0, committedRevision = 0;
  let nextGate = null, inFlight = null, lastError = null;
  const gates = new Set();
  const store = {
    data, adminToken,
    save() { revision++; },
    assertHealthy() { if (lastError) throw lastError; },
    getStatus() { return { provider: 'firestore', projectId: 'grupo-zanotto', lease: 'owned', lastError: lastError?.message || null }; },
    async flush() {
      store.assertHealthy();
      if (inFlight) return inFlight;
      if (revision === committedRevision) return;
      const capturedRevision = revision, snapshot = structuredClone(data), gate = nextGate;
      nextGate = null;
      if (!gate) { committed = snapshot; committedRevision = capturedRevision; return; }
      gate.entered.resolve(snapshot);
      inFlight = (async () => {
        try {
          await gate.release.promise;
          committed = snapshot;
          committedRevision = capturedRevision;
        } catch {
          lastError = unavailable();
          throw lastError;
        } finally { inFlight = null; }
      })();
      return inFlight;
    },
    async close() {},
  };
  return {
    store,
    get committed() { return committed; },
    get isUnavailable() { return Boolean(lastError); },
    sealBaseline() { committed = structuredClone(data); committedRevision = revision; },
    gate() {
      assert.equal(nextGate, null, 'Resolve the previous commit gate before arming another.');
      const gate = { entered: deferred(), release: deferred() };
      // A test may finish at an earlier assertion; teardown can still release the request.
      gates.add(gate);
      nextGate = gate;
      return { entered: gate.entered.promise, resolve: () => gate.release.resolve(), reject: () => gate.release.reject(unavailable()) };
    },
    makeUnavailable() { lastError = unavailable(); },
    releaseAll() { for (const gate of gates) gate.release.resolve(); },
  };
}

async function fixture(t) {
  const control = controlledStore();
  const never = name => async () => { assert.fail(`Unexpected external effect: ${name}`); };
  const service = await createReservaPiri({
    publicUrl: 'http://agente-http.test', store: control.store, mode: 'demo', reconcile: false,
    whatsapp: { getStatus: () => ({ status: 'disconnected', phone: null }),
      connect: never('WhatsApp connect'), disconnect: never('WhatsApp disconnect'), send: never('WhatsApp send'), async close() {} },
    payments: { mode: 'demo', integrations: () => ({ mode: 'demo' }),
      createPix: never('Pix'), checkPix: never('bank lookup'), payCard: never('card payment') },
    engineOptions: { allowedPhones: [], typingDelay: async () => {}, deepseek: never('LLM'),
      pms: { integration: { status: 'pending_api' }, createReservation: never('PMS'), invalidateProperty() {}, async close() {} },
      pricing: { getStatus: () => ({ status: 'pending' }), quote: never('remote quote'), invalidateProperty() {}, async close() {} } },
  });
  await control.store.flush();
  control.sealBaseline();
  const responses = new Map(), arrivals = new Map(), requests = new Set();
  const app = express();
  app.use((req, res, next) => {
    const key = `${req.method} ${req.originalUrl}`;
    responses.set(key, res);
    arrivals.get(key)?.resolve(res);
    next();
  });
  app.use(service.router);
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const origin = `http://127.0.0.1:${server.address().port}`;
  t.after(async () => {
    control.releaseAll();
    for (const controller of requests) controller.abort();
    server.closeAllConnections();
    await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
    try { await service.close(); }
    catch (error) {
      // A deliberately failed store can also reject the shutdown flush.
      // Only that injected fault is expected here; shutdown is not the HTTP contract under test.
      if (!control.isUnavailable || error.code !== 'AGENTE_STORE_UNAVAILABLE') throw error;
    }
  });
  function request(path, { method = 'GET', body, authenticated = true } = {}) {
    const controller = new AbortController();
    requests.add(controller);
    let received = false;
    const response = fetch(`${origin}${path}`, {
      method, signal: controller.signal,
      headers: { ...(authenticated ? adminHeaders : {}), ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    }).then(async result => {
      received = true;
      return { status: result.status, body: await result.json() };
    }).finally(() => requests.delete(controller));
    return { response, get received() { return received; }, key: `${method} ${path}` };
  }
  return { control, data: control.store.data, request, responses,
    arrival(path, method = 'GET') {
      const key = `${method} ${path}`, waiter = deferred();
      arrivals.set(key, waiter);
      return waiter.promise;
    } };
}

async function assertHeld(f, request, gate) {
  const first = await Promise.race([
    gate.entered.then(snapshot => ({ type: 'commit', snapshot })),
    request.response.then(response => ({ type: 'response', response })),
  ]);
  assert.equal(first.type, 'commit', `HTTP ${first.response?.status} arrived before the persistence barrier.`);
  assert.equal(f.responses.get(request.key)?.headersSent, false, 'HTTP headers must wait for the durable commit.');
  assert.equal(request.received, false, 'The client must not see a successful response while persistence is blocked.');
  return first.snapshot;
}

const mutations = [
  { name: 'PATCH settings', path: '/api/agente/admin/settings', method: 'PATCH', body: { agentName: 'Nome confirmado no Firestore' }, status: 200,
    select: data => data.settings.agentName, expected: 'Nome confirmado no Firestore', response: body => body.settings.agentName },
  { name: 'PATCH lead', path: '/api/agente/admin/leads/lead-http-flush', method: 'PATCH', body: { status: 'qualified', notes: 'Acompanhamento confirmado.' }, status: 200,
    select: data => data.leads.find(l => l.id === 'lead-http-flush').notes, expected: 'Acompanhamento confirmado.', response: body => body.notes },
  { name: 'POST property', path: '/api/agente/admin/properties', method: 'POST', body: { id: 'casa-qa-created', name: 'Casa QA criada', capacity: 4, brief: 'Somente teste HTTP.', priceSource: 'demo', nightlyCents: 10000 }, status: 201,
    select: data => data.properties.find(p => p.id === 'casa-qa-created')?.name, expected: 'Casa QA criada', response: body => body.name },
  { name: 'PATCH property', path: '/api/agente/admin/properties/casa-qa-seed', method: 'PATCH', body: { name: 'Casa QA atualizada' }, status: 200,
    select: data => data.properties.find(p => p.id === 'casa-qa-seed')?.name, expected: 'Casa QA atualizada', response: body => body.name },
  { name: 'DELETE property', path: '/api/agente/admin/properties/casa-qa-seed', method: 'DELETE', status: 200,
    select: data => data.properties.some(p => p.id === 'casa-qa-seed'), expected: false, response: body => !body.deleted },
  { name: 'PATCH private property credentials', path: '/api/agente/admin/properties/casa-qa-seed/credentials', method: 'PATCH', body: { apiKey: 'qa-artax-key-not-a-real-credential', writeEnabled: false }, status: 200,
    select: data => Boolean(data.propertySecrets['casa-qa-seed']?.apiKey), expected: true, response: body => body.configured },
];

for (const mutation of mutations) {
  test(`HTTP Firestore: ${mutation.name} only succeeds after commit`, testOptions, async t => {
    const f = await fixture(t), before = mutation.select(f.control.committed), gate = f.control.gate();
    const request = f.request(mutation.path, mutation);
    const pending = await assertHeld(f, request, gate);
    assert.equal(mutation.select(pending), mutation.expected, 'The blocked commit must contain the requested change.');
    assert.equal(mutation.select(f.control.committed), before, 'Committed data must remain unchanged until release.');
    gate.resolve();
    const result = await request.response;
    assert.equal(result.status, mutation.status);
    assert.equal(mutation.response(result.body), mutation.expected);
    assert.equal(mutation.select(f.control.committed), mutation.expected);
    if (mutation.body?.apiKey) assert.ok(!JSON.stringify(result.body).includes(mutation.body.apiKey), 'Private credentials must remain write-only.');
  });
}

test('HTTP Firestore: failed commit returns 503 and state never exposes the unconfirmed value', testOptions, async t => {
  const f = await fixture(t), oldName = f.control.committed.settings.agentName, gate = f.control.gate();
  const sentinel = 'ALTERACAO_QUE_NAO_FOI_CONFIRMADA';
  const patch = f.request('/api/agente/admin/settings', { method: 'PATCH', body: { agentName: sentinel } });
  await assertHeld(f, patch, gate);
  assert.equal(f.data.settings.agentName, sentinel, 'The fixture deliberately retains dirty memory to exercise the read barrier.');
  const statePath = '/api/agente/admin/state', arrived = f.arrival(statePath);
  const reading = f.request(statePath);
  const response = await arrived;
  assert.equal(response.headersSent, false, 'GET state must also wait while an unconfirmed commit exists.');
  gate.reject();
  for (const request of [patch, reading]) {
    const result = await request.response;
    assert.equal(result.status, 503);
    assert.equal(result.body.code, 'AGENTE_STORE_UNAVAILABLE');
    assert.ok(!('settings' in result.body));
    assert.ok(!JSON.stringify(result.body).includes(sentinel));
  }
  assert.equal(f.control.committed.settings.agentName, oldName);
  const later = await f.request(statePath).response;
  assert.equal(later.status, 503);
  assert.equal(later.body.code, 'AGENTE_STORE_UNAVAILABLE');
  assert.ok(!JSON.stringify(later.body).includes(sentinel));
});

test('HTTP Firestore: authentication rejects before touching an unavailable store', testOptions, async t => {
  const f = await fixture(t), before = structuredClone(f.control.committed);
  f.control.makeUnavailable();
  const response = await f.request('/api/agente/admin/settings', {
    method: 'PATCH', authenticated: false, body: { enabled: false },
  }).response;
  assert.equal(response.status, 401, 'Authentication must run before the persistence barrier.');
  assert.equal(f.data.settings.enabled, true);
  assert.deepEqual(f.control.committed, before);
  assert.ok(!('code' in response.body), 'The unauthorized response must not reveal storage details.');
});
