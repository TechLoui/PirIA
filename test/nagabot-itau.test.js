import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import tls from 'node:tls';
import { createItauAdapter } from '../src/nagabot/adapters/itau.js';

// Structurally valid PEM fixtures only; these are NOT real certificates or keys.
const pem = (type, value) => `-----BEGIN ${type}-----\n${Buffer.from(value).toString('base64')}\n-----END ${type}-----`;
const credentials = label => ({ clientId: `fake-client-${label}`, clientSecret: `fake-secret-${label}`, pixKey: `fake-${label}@example.invalid`,
  certificatePem: pem('CERTIFICATE', `fake certificate ${label}`), privateKeyPem: pem('PRIVATE KEY', `fake private key ${label}`) });
const input = (changes = {}) => ({ tenantId: 'tenant-a', kind: 'payments', provider: 'itau', environment: 'production', credentials: credentials('a'), ...changes });
const success = { verified: true, capabilities: ['authenticate', 'pix_read'], homologated: false };
const privateBody = 'FAKE_BANK_PRIVATE_BODY';
function noLeak(error) {
  const representation = `${error.message}\n${error.stack}\n${JSON.stringify(error)}`;
  for (const secret of ['fake-secret-a', 'fake-secret-b', 'fake-token-a', 'fake-token-b', privateBody, credentials('a').privateKeyPem]) assert.ok(!representation.includes(secret));
  assert.equal(error.cause, undefined); return true;
}

function fakeRequest(responses, calls = []) {
  let index = 0;
  return (url, options, callback) => {
    const definition = responses[index++] || { status: 500 };
    const request = new EventEmitter(); request.body = ''; request.destroyed = false;
    request.write = value => { request.body += value; };
    request.destroy = () => { request.destroyed = true; };
    request.end = () => {
      calls.push({ url: String(url), options, body: request.body, request });
      if (definition.error) { queueMicrotask(() => request.emit('error', definition.error)); return; }
      if (definition.stall) return;
      const deliver = () => {
        if (request.destroyed) return;
        const response = new EventEmitter(); response.statusCode = definition.status ?? 200;
        response.headers = definition.headers || { 'content-type': 'application/json' };
        response.destroyed = false; response.destroy = () => { response.destroyed = true; };
        request.response = response;
        callback(response);
        if (definition.failOnBodyRead) assert.equal(response.listenerCount('data'), 0, 'The charge body must not be read');
        if (definition.bodyStall || response.destroyed) return;
        queueMicrotask(() => {
          if (response.destroyed) return;
          for (const chunk of definition.chunks || [Buffer.from(definition.body ?? JSON.stringify({ access_token: 'fake-token-a', token_type: 'Bearer' }))]) response.emit('data', chunk);
          response.emit('end');
        });
      };
      if (definition.delay) setTimeout(deliver, definition.delay); else queueMicrotask(deliver);
    };
    return request;
  };
}
const oauth = token => ({ body: JSON.stringify({ access_token: token, token_type: 'Bearer', expires_in: 300 }) });
const flush = async () => { for (let step = 0; step < 6; step++) await Promise.resolve(); };

test('Itaú diagnostics use only OAuth POST and a random read-only Pix GET with strict tenant mTLS', async () => {
  const calls = [], config = credentials('a');
  const adapter = createItauAdapter({ requestImpl: fakeRequest([oauth('fake-token-a'), { status: 404, body: privateBody, failOnBodyRead: true }], calls) });
  assert.equal(adapter.salesReady, false); assert.deepEqual(Object.keys(adapter).sort(), ['salesReady', 'test']);
  assert.deepEqual(await adapter.test(input({ credentials: config })), success);
  assert.equal(calls.length, 2);
  assert.equal(calls[0].url, 'https://sts.itau.com.br/api/oauth/token');
  assert.equal(calls[0].options.method, 'POST');
  assert.deepEqual(Object.fromEntries(new URLSearchParams(calls[0].body)), { grant_type: 'client_credentials', client_id: config.clientId, client_secret: config.clientSecret });
  const target = new URL(calls[1].url);
  assert.equal(target.origin, 'https://secure.api.itau');
  assert.match(target.pathname, /^\/pix_recebimentos\/v2\/cob\/[A-Za-z0-9]{32}$/);
  assert.equal(target.search, ''); assert.equal(calls[1].options.method, 'GET'); assert.equal(calls[1].body, '');
  assert.equal(calls[1].options.headers.Authorization, 'Bearer fake-token-a');
  assert.equal(calls[1].options.headers['x-itau-apikey'], config.clientId);
  for (const call of calls) {
    assert.equal(call.options.cert, config.certificatePem); assert.equal(call.options.key, config.privateKeyPem);
    assert.equal(call.options.rejectUnauthorized, true); assert.equal(call.options.port, 443); assert.equal(call.options.protocol, 'https:');
    assert.equal(call.options.servername, new URL(call.url).hostname); assert.equal(call.options.agent, false);
    assert.ok(call.options.signal instanceof AbortSignal);
  }
  assert.equal(calls[1].request.response.destroyed, true);
});

test('Itaú GET 200 is discarded without reading a coincidentally existing charge or PII', async () => {
  const calls = [];
  const adapter = createItauAdapter({ requestImpl: fakeRequest([oauth('fake-token-a'), { status: 200, body: privateBody, failOnBodyRead: true }], calls) });
  const result = await adapter.test(input());
  assert.deepEqual(result, success); assert.equal(calls[1].request.response.destroyed, true);
  assert.ok(!JSON.stringify(result).includes(privateBody));
});

test('Itaú two-tenant checks cannot reuse another tenant token, certificate or secret', async () => {
  const calls = [];
  const adapter = createItauAdapter({ requestImpl: fakeRequest([oauth('fake-token-a'), { status: 404 }, oauth('fake-token-b'), { status: 404 }], calls) });
  await adapter.test(input());
  await adapter.test(input({ tenantId: 'tenant-b', credentials: credentials('b') }));
  assert.equal(calls.length, 4); assert.equal(calls[2].options.method, 'POST');
  assert.equal(new URLSearchParams(calls[2].body).get('client_secret'), 'fake-secret-b');
  assert.equal(calls[2].options.cert, credentials('b').certificatePem);
  assert.equal(calls[2].options.key, credentials('b').privateKeyPem);
  assert.equal(calls[3].options.headers.Authorization, 'Bearer fake-token-b');
  assert.equal(calls[3].options.headers['x-itau-apikey'], 'fake-client-b');
  assert.notEqual(calls[1].url, calls[3].url);
});

test('Itaú simultaneous tenants keep their OAuth tokens and mTLS credentials isolated', async () => {
  const calls = [];
  const adapter = createItauAdapter({ requestImpl: fakeRequest([oauth('fake-token-a'), oauth('fake-token-b'), { status: 404 }, { status: 404 }], calls) });
  const [resultA, resultB] = await Promise.all([
    adapter.test(input()), adapter.test(input({ tenantId: 'tenant-b', credentials: credentials('b') }))
  ]);
  assert.deepEqual(resultA, success); assert.deepEqual(resultB, success);
  const reads = calls.filter(call => call.options.method === 'GET');
  assert.equal(reads.length, 2);
  for (const label of ['a', 'b']) {
    const read = reads.find(call => call.options.headers['x-itau-apikey'] === `fake-client-${label}`);
    assert.equal(read.options.headers.Authorization, `Bearer fake-token-${label}`);
    assert.equal(read.options.cert, credentials(label).certificatePem);
    assert.equal(read.options.key, credentials(label).privateKeyPem);
  }
});

test('Itaú configuration changes during a check cannot replace its captured tenant credentials', async () => {
  const calls = [], config = credentials('a');
  const adapter = createItauAdapter({ requestImpl: fakeRequest([oauth('fake-token-a'), { status: 404 }], calls) });
  const pending = adapter.test(input({ credentials: config }));
  Object.assign(config, credentials('b'));
  assert.deepEqual(await pending, success);
  assert.equal(calls[1].options.headers['x-itau-apikey'], 'fake-client-a');
  assert.equal(calls[1].options.cert, credentials('a').certificatePem);
  assert.equal(calls[1].options.key, credentials('a').privateKeyPem);
});

test('Itaú extra CA retains all public root certificates on both endpoints', async () => {
  const calls = [], caPem = pem('CERTIFICATE', 'fake additional CA');
  const adapter = createItauAdapter({ requestImpl: fakeRequest([oauth('fake-token-a'), { status: 404 }], calls) });
  await adapter.test(input({ credentials: { ...credentials('a'), caPem } }));
  for (const call of calls) assert.deepEqual(call.options.ca, [...tls.rootCertificates, caPem]);
});

test('Itaú rejects invalid context, sandbox, header injection and excessive fields before I/O', async () => {
  const adapter = createItauAdapter({ requestImpl: () => assert.fail('Invalid input contacted a bank') });
  for (const changes of [{ environment: 'sandbox' }, { environment: 'https://attacker.invalid' }, { provider: 'asaas' }, { kind: 'pms' }, { tenantId: '../tenant-b' },
    { credentials: { ...credentials('a'), clientId: 'fake\r\nX-Injected: fake' } }, { credentials: { ...credentials('a'), clientSecret: 'x'.repeat(2001) } },
    { credentials: { ...credentials('a'), pixKey: '' } }]) await assert.rejects(adapter.test(input(changes)), error => error.code === 'ITAU_INVALID_CONFIGURATION' && noLeak(error));
});

test('Itaú rejects malformed or oversized PEM fields without importing legacy credentials', async () => {
  const adapter = createItauAdapter({ requestImpl: () => assert.fail('Invalid certificate contacted a bank') });
  for (const changes of [{ certificatePem: 'fake invalid certificate' }, { privateKeyPem: 'fake invalid key' }, { caPem: 'fake invalid CA' },
    { certificatePem: pem('CERTIFICATE', 'x'.repeat(20_000)) }, { privateKeyPem: pem('PRIVATE KEY', 'x'.repeat(20_000)) },
    { privateKeyPem: '-----BEGIN PRIVATE KEY-----\n%%%\n-----END PRIVATE KEY-----' }]) {
    await assert.rejects(adapter.test(input({ credentials: { ...credentials('a'), ...changes } })), error => error.code === 'ITAU_INVALID_CERTIFICATE' && noLeak(error));
  }
});

test('Itaú maps OAuth and Pix authorization/scope/rate failures without leaking bank bodies', async () => {
  for (const stage of ['oauth', 'pix']) for (const [status, code] of [[401, 'ITAU_AUTH_FAILED'], [403, 'ITAU_SCOPE_DENIED'], [429, 'ITAU_RATE_LIMITED']]) {
    const rejected = { status, body: privateBody, failOnBodyRead: true };
    const adapter = createItauAdapter({ requestImpl: fakeRequest(stage === 'oauth' ? [rejected] : [oauth('fake-token-a'), rejected]) });
    await assert.rejects(adapter.test(input()), error => error.code === code && noLeak(error));
  }
});

test('Itaú rejects redirects and unexpected HTTP codes without following Location or retrying', async () => {
  for (const stage of ['oauth', 'pix']) for (const status of [301, 302, 307, 402, 500]) {
    const calls = [], redirect = { status, headers: { location: 'https://attacker.invalid/?key=fake-secret-a' }, body: privateBody, failOnBodyRead: true };
    const adapter = createItauAdapter({ requestImpl: fakeRequest(stage === 'oauth' ? [redirect] : [oauth('fake-token-a'), redirect], calls) });
    await assert.rejects(adapter.test(input()), error => error.code === 'ITAU_CONNECTION_FAILED' && noLeak(error));
    assert.equal(calls.length, stage === 'oauth' ? 1 : 2);
  }
});

test('Itaú validates OAuth JSON and Bearer token before using any value in headers', async () => {
  for (const definition of [
    { headers: { 'content-type': 'text/html' }, body: privateBody }, { body: '{bad json' }, { body: JSON.stringify({ error: privateBody }) },
    { body: JSON.stringify({ access_token: 'fake-token-a\r\nFake: header' }) }, { body: JSON.stringify({ access_token: 'fake-token-a', token_type: 'Basic' }) }
  ]) {
    const calls = [], adapter = createItauAdapter({ requestImpl: fakeRequest([definition], calls) });
    await assert.rejects(adapter.test(input()), error => error.code === 'ITAU_INVALID_RESPONSE' && noLeak(error));
    assert.equal(calls.length, 1);
  }
});

test('Itaú bounds OAuth response length declared and received to 64 KiB', async () => {
  for (const definition of [
    { headers: { 'content-type': 'application/json', 'content-length': '65537' } },
    { chunks: [Buffer.alloc(32 * 1024), Buffer.alloc(32 * 1024 + 1)] }
  ]) {
    const adapter = createItauAdapter({ requestImpl: fakeRequest([definition]) });
    await assert.rejects(adapter.test(input()), error => error.code === 'ITAU_INVALID_RESPONSE' && noLeak(error));
  }
});

test('Itaú combined deadline does not reset after OAuth and aborts active Pix request', async t => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  const calls = [], adapter = createItauAdapter({ requestImpl: fakeRequest([{ ...oauth('fake-token-a'), delay: 10_000 }, { stall: true }], calls), now: () => Date.now() });
  const pending = adapter.test(input());
  const check = assert.rejects(pending, error => error.code === 'ITAU_TIMEOUT' && error.status === 504 && noLeak(error));
  t.mock.timers.tick(10_000); await flush(); assert.equal(calls.length, 2);
  t.mock.timers.tick(4_999); assert.equal(calls[1].options.signal.aborted, false);
  t.mock.timers.tick(1); await check;
  assert.equal(calls[1].options.signal.aborted, true); assert.equal(calls[1].request.destroyed, true);
});

test('Itaú deadline includes a stalled OAuth response body', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const adapter = createItauAdapter({ requestImpl: fakeRequest([{ bodyStall: true }]) });
  const pending = adapter.test(input()); const check = assert.rejects(pending, error => error.code === 'ITAU_TIMEOUT' && noLeak(error));
  await flush(); t.mock.timers.tick(15_000); await check;
});

test('Itaú redacts transport errors, including certificate failures and synchronous throws', async () => {
  for (const [requestImpl, expected] of [
    [fakeRequest([{ error: Object.assign(new Error(`fake-secret-a ${privateBody}`), { code: 'ECONNRESET' }) }]), 'ITAU_CONNECTION_FAILED'],
    [() => { throw Object.assign(new Error(`fake-secret-a ${privateBody}`), { code: 'ERR_OSSL_PEM_NO_START_LINE' }); }, 'ITAU_INVALID_CERTIFICATE']
  ]) {
    const adapter = createItauAdapter({ requestImpl });
    await assert.rejects(adapter.test(input()), error => error.code === expected && noLeak(error));
  }
});
