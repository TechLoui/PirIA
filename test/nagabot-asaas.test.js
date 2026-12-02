import test from 'node:test';
import assert from 'node:assert/strict';
import { createAsaasAdapter } from '../src/nagabot/adapters/asaas.js';

const secret = 'fake-private-asaas-test-key';
const input = overrides => ({ tenantId: 'tenant-a', kind: 'payments', provider: 'asaas', environment: 'sandbox', credentials: { apiKey: secret }, ...overrides });
const json = value => new Response(JSON.stringify(value), { status: 200, headers: { 'content-type': 'application/json; charset=utf-8' } });
const noLeak = error => {
  for (const value of [error.message, error.stack, JSON.stringify(error)]) {
    assert.ok(!value.includes(secret));
    assert.ok(!value.includes('FAKE_UPSTREAM_PRIVATE_BODY'));
  }
  assert.equal(error.cause, undefined);
  return true;
};

test('Asaas verifies only authentication through a fixed sandbox GET and never returns balance or PII', async () => {
  const calls = [];
  const adapter = createAsaasAdapter({ fetchImpl: async (url, options) => {
    calls.push({ url, options });
    return json({ balance: 123.45, ownerName: 'FAKE_UPSTREAM_PRIVATE_BODY' });
  } });
  const result = await adapter.test(input({ baseUrl: 'https://attacker.invalid', credentials: { apiKey: secret, url: 'https://attacker.invalid' } }));
  assert.deepEqual(result, { verified: true, capabilities: ['authenticate'], homologated: false });
  assert.equal(adapter.salesReady, false);
  assert.deepEqual(Object.keys(adapter).sort(), ['salesReady', 'test']);
  assert.equal(calls.length, 1);
  const { url, options } = calls[0];
  assert.equal(url, 'https://api-sandbox.asaas.com/v3/finance/balance');
  assert.equal(options.method, 'GET');
  assert.equal(options.body, undefined);
  assert.equal(options.headers.access_token, secret);
  assert.equal(options.headers['User-Agent'], 'Nagabot/1.0');
  assert.equal(options.headers.Accept, 'application/json');
  assert.equal(options.redirect, 'error');
  assert.ok(options.signal instanceof AbortSignal);
  assert.ok(!JSON.stringify(result).includes('123.45'));
});

test('Asaas production uses only the official production origin', async () => {
  let target;
  const adapter = createAsaasAdapter({ fetchImpl: async url => { target = url; return json({ balance: 0 }); } });
  await adapter.test(input({ environment: 'production' }));
  assert.equal(target, 'https://api.asaas.com/v3/finance/balance');
});

test('Asaas rejects an unknown environment, invalid context or header-injected key before any request', async () => {
  const adapter = createAsaasAdapter({ fetchImpl: () => assert.fail('Invalid configuration contacted a provider') });
  for (const changes of [
    { environment: 'https://attacker.invalid' }, { environment: 'live' }, { environment: undefined },
    { environment: '__proto__' }, { kind: 'pms' }, { provider: 'itau' }, { tenantId: '../tenant-b' },
    { credentials: {} }, { credentials: { apiKey: secret + '\r\nX-Leak: fake' } }, { credentials: { apiKey: 'short' } }
  ]) await assert.rejects(adapter.test(input(changes)), error => error.code === 'ASAAS_INVALID_CONFIGURATION' && noLeak(error));
});

test('Asaas rejects unauthorized responses without exposing or reading the bank body', async () => {
  for (const status of [401, 403]) {
    const adapter = createAsaasAdapter({ fetchImpl: async () => ({ status, body: { getReader: () => assert.fail('Private error response was read') } }) });
    await assert.rejects(adapter.test(input()), error => error.code === 'ASAAS_AUTH_FAILED' && error.status === 422 && noLeak(error));
  }
});

test('Asaas redacts a transport error containing credentials and rejects redirects', async () => {
  const adapter = createAsaasAdapter({ fetchImpl: async (_url, options) => {
    assert.equal(options.redirect, 'error');
    throw new TypeError(`${secret} FAKE_UPSTREAM_PRIVATE_BODY https://attacker.invalid`);
  } });
  await assert.rejects(adapter.test(input()), error => error.code === 'ASAAS_CONNECTION_FAILED' && noLeak(error));
  for (const response of [new Response(null, { status: 302 }), { status: 200, redirected: true }]) {
    const redirect = createAsaasAdapter({ fetchImpl: async () => response });
    await assert.rejects(redirect.test(input()), error => error.code === 'ASAAS_CONNECTION_FAILED' && noLeak(error));
  }
});

test('Asaas refuses HTML, malformed JSON and successful responses with an unexpected schema', async () => {
  for (const makeResponse of [
    () => new Response('<html>FAKE_UPSTREAM_PRIVATE_BODY</html>', { status: 200 }),
    () => new Response('{not json', { status: 200, headers: { 'content-type': 'application/json' } }),
    () => json({ balance: '123.45', private: secret }),
    () => json({ access_token: secret })
  ]) {
    const adapter = createAsaasAdapter({ fetchImpl: async () => makeResponse() });
    await assert.rejects(adapter.test(input()), error => error.code === 'ASAAS_INVALID_RESPONSE' && noLeak(error));
  }
});

test('Asaas limits declared and streamed response bodies before returning verification', async () => {
  const declared = createAsaasAdapter({ fetchImpl: async () => new Response('{}', { headers: { 'content-type': 'application/json', 'content-length': '65537' } }) });
  await assert.rejects(declared.test(input()), error => error.code === 'ASAAS_INVALID_RESPONSE' && noLeak(error));
  const streamed = createAsaasAdapter({ fetchImpl: async () => new Response(new ReadableStream({ start(controller) {
    controller.enqueue(new Uint8Array(32 * 1024));
    controller.enqueue(new Uint8Array(32 * 1024 + 1));
    controller.close();
  } }), { headers: { 'content-type': 'application/json' } }) });
  await assert.rejects(streamed.test(input()), error => error.code === 'ASAAS_INVALID_RESPONSE' && noLeak(error));
});

test('Asaas timeout covers transport and aborts at fifteen seconds without exposing the original error', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  let signal;
  const adapter = createAsaasAdapter({ fetchImpl: (_url, options) => { signal = options.signal; return new Promise(() => {}); } });
  const pending = adapter.test(input());
  const check = assert.rejects(pending, error => error.code === 'ASAAS_TIMEOUT' && error.status === 504 && noLeak(error));
  t.mock.timers.tick(14_999);
  assert.equal(signal.aborted, false);
  t.mock.timers.tick(1);
  await check;
  assert.equal(signal.aborted, true);
});

test('Asaas deadline also covers a response body stalled after HTTP 200', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const adapter = createAsaasAdapter({ fetchImpl: async () => new Response(new ReadableStream({ start() {} }), { headers: { 'content-type': 'application/json' } }) });
  const pending = adapter.test(input());
  const check = assert.rejects(pending, error => error.code === 'ASAAS_TIMEOUT' && noLeak(error));
  await Promise.resolve();
  t.mock.timers.tick(15_000);
  await check;
});

test('Asaas maps upstream abort errors to a sanitized timeout', async () => {
  const adapter = createAsaasAdapter({ fetchImpl: async () => { throw new DOMException(`${secret} FAKE_UPSTREAM_PRIVATE_BODY`, 'AbortError'); } });
  await assert.rejects(adapter.test(input()), error => error.code === 'ASAAS_TIMEOUT' && noLeak(error));
});
