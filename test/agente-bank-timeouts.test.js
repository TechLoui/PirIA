import test from 'node:test';
import assert from 'node:assert/strict';
import https from 'node:https';
import { EventEmitter } from 'node:events';
import { randomUUID } from 'node:crypto';
import { config } from '../src/config.js';
import { createPaymentHealth } from '../src/reservapiri/payment-health.js';

function fixture(t) {
  const itau = { ...config.itau }, rede = { ...config.rede };
  t.after(() => { Object.assign(config.itau, itau); Object.assign(config.rede, rede); });
  Object.assign(config.itau, { clientId: 'fixture-client', clientSecret: 'fixture-secret', certB64: Buffer.from('fake-cert').toString('base64'), keyB64: Buffer.from('fake-key').toString('base64'), caB64: '', caPath: '', oauthUrl: 'https://bank.invalid/oauth', baseUrl: 'https://bank.invalid/pix', pixKey: 'fixture-key' });
  Object.assign(config.rede, { simulate: false, clientId: 'fixture-pv', clientSecret: 'fixture-secret', oauthUrl: 'https://bank.invalid/oauth', transactionsUrl: 'https://bank.invalid/transactions' });
  const controllers = [], deadlines = [];
  t.mock.method(AbortSignal, 'timeout', ms => { deadlines.push(ms); const controller = new AbortController(); controllers.push(controller); return controller.signal; });
  for (const level of ['log', 'warn', 'error']) t.mock.method(console, level, () => {});
  return { controllers, deadlines };
}

test('every Itaú OAuth/charge/lookup/webhook HTTP request has a 25-second absolute abort signal', async t => {
  const f = fixture(t), calls = [];
  t.mock.method(https, 'request', (url, options, callback) => {
    assert.ok(options.signal instanceof AbortSignal);
    calls.push({ path: url.pathname, method: options.method, signal: options.signal });
    const req = new EventEmitter(); req.write = () => {};
    req.end = () => queueMicrotask(() => {
      const res = new EventEmitter(); res.statusCode = 200; callback(res);
      const data = url.pathname === '/oauth' ? { access_token: 'fixture-token', expires_in: 300 } : { txid: 'fixture-txid', pixCopiaECola: 'fixture-copy-paste', status: 'ATIVA' };
      res.emit('data', JSON.stringify(data)); res.emit('end');
    }); return req;
  });
  const client = await import(`../src/itau.js?timeouts=${randomUUID()}`);
  await client.getItauToken();
  await client.createCob({ txid: 'fixture-txid', amountCents: 10000 });
  await client.getCob('fixture-txid');
  await client.registerWebhook('https://fixture.invalid/webhook');
  assert.deepEqual(calls.map(c => c.method), ['POST', 'PUT', 'GET', 'PUT']);
  assert.deepEqual(f.deadlines, [25_000, 25_000, 25_000, 25_000]);
  assert.equal(new Set(calls.map(c => c.signal)).size, 4);
});

test('Itaú response body error/abort rejects the request safely instead of an unhandled event', async t => {
  const f = fixture(t);
  t.mock.method(https, 'request', (_url, options, callback) => {
    const req = new EventEmitter(); req.write = () => {};
    req.end = () => queueMicrotask(() => {
      const res = new EventEmitter(); res.statusCode = 200; callback(res);
      res.emit('data', '{"access_token":');
      options.signal.addEventListener('abort', () => res.emit('error', options.signal.reason), { once: true });
      f.controllers.at(-1).abort(new DOMException('fixture-private-upstream', 'TimeoutError'));
    }); return req;
  });
  const client = await import(`../src/itau.js?timeouts=${randomUUID()}`);
  await assert.rejects(() => client.getItauToken(), { name: 'TimeoutError' });
  assert.deepEqual(f.deadlines, [25_000]);
});

test('all six Rede request types have independent deadlines and reject redirects', async t => {
  const f = fixture(t), calls = [];
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.ok(options.signal instanceof AbortSignal); assert.equal(options.redirect, 'error');
    calls.push({ path: new URL(url).pathname, method: options.method, signal: options.signal });
    return new Response(JSON.stringify(new URL(url).pathname === '/oauth' ? { access_token: 'fixture-token', expires_in: 300 } : { returnCode: '00', tid: 'fixture-tid', status: 'Pending', qrCodeResponse: { qrCodeData: 'fixture-pix' } }), { status: 200 });
  });
  const client = await import(`../src/rede.js?timeouts=${randomUUID()}`);
  await client.getAccessToken();
  await client.authorize({ amountCents: 10000, reference: 'fixture-booking', card: {} });
  await client.capture({ tid: 'fixture-tid', amountCents: 10000 });
  await client.refund('fixture-tid', 10000);
  await client.createPix({ amountCents: 10000, reference: 'fixture-booking', expiresAt: new Date('2030-01-01') });
  await client.getPixTransaction('fixture-tid');
  assert.deepEqual(calls.map(c => c.method), ['POST', 'POST', 'PUT', 'POST', 'POST', 'GET']);
  assert.deepEqual(f.deadlines, Array(6).fill(25_000));
  assert.equal(new Set(calls.map(c => c.signal)).size, 6);
});

test('Rede deadline includes response-body consumption and TimeoutError maps to a redacted bank timeout', async t => {
  const f = fixture(t);
  t.mock.method(globalThis, 'fetch', async (_url, options) => ({ ok: true, status: 200, text: () => new Promise((_resolve, reject) => {
    options.signal.addEventListener('abort', () => reject(options.signal.reason), { once: true });
    f.controllers.at(-1).abort(new DOMException('fixture-private-upstream-token', 'TimeoutError'));
  }) }));
  const client = await import(`../src/rede.js?timeouts=${randomUUID()}`);
  let caught;
  await assert.rejects(() => client.getAccessToken(), error => { caught = error; return error.name === 'TimeoutError'; });
  const health = createPaymentHealth({ config });
  const error = health.failure('rede', caught, { operation: 'card_authorize', mutation: true });
  assert.equal(error.code, 'bank_timeout'); assert.equal(error.status, 504); assert.equal(error.outcomeUnknown, true);
  assert.ok(!error.message.includes('fixture-private-upstream-token'));
  assert.equal(health.status('rede').lastError.code, 'bank_timeout');
});
