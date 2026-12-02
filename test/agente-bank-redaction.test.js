import test from 'node:test';
import assert from 'node:assert/strict';
import https from 'node:https';
import { EventEmitter } from 'node:events';
import { randomUUID } from 'node:crypto';
import { config } from '../src/config.js';
import { logBankEvent } from '../src/bank-log.js';

const secret = 'UNIT_PRIVATE_PAYLOAD_MUST_NOT_BE_LOGGED';
const cardNumber = '4000000000000002';
const sensitive = { access_token: secret, client_secret: secret, cardNumber, securityCode: secret,
  returnMessage: secret, raw: secret, body: secret, nested: { card: { number: cardNumber, securityCode: secret }, token: secret } };

function capture(t) {
  const logs = [];
  for (const level of ['log', 'warn', 'error']) t.mock.method(console, level, (...args) => { logs.push({ level, args }); });
  return logs;
}
function assertRedacted(logs) {
  assert.ok(logs.length > 0);
  const text = JSON.stringify(logs);
  for (const value of [secret, cardNumber, 'private-tid', 'private-reference', 'private-qrcode', 'fake-oauth-access-token']) assert.ok(!text.includes(value), value);
  for (const log of logs) {
    assert.equal(log.args.length, 2);
    assert.ok(['[itau]', '[rede]'].includes(log.args[0]));
    assert.ok(Object.keys(log.args[1]).every(key => ['operation', 'http', 'status', 'code'].includes(key)));
  }
}
function configure(t) {
  const originalItau = { ...config.itau }, originalRede = { ...config.rede };
  t.after(() => { Object.assign(config.itau, originalItau); Object.assign(config.rede, originalRede); });
  Object.assign(config.itau, { clientId: 'unit-client', clientSecret: secret, certB64: Buffer.from('unit-fake-cert').toString('base64'),
    keyB64: Buffer.from('unit-fake-key').toString('base64'), caB64: '', caPath: '', oauthUrl: 'https://unit.invalid/oauth', baseUrl: 'https://unit.invalid/pix', pixKey: secret });
  Object.assign(config.rede, { simulate: false, clientId: 'unit-client', clientSecret: secret, oauthUrl: 'https://unit.invalid/oauth', transactionsUrl: 'https://unit.invalid/transactions' });
}

test('bank log uses a closed allowlist including unknown codes/statuses and nested secrets', t => {
  const logs = capture(t);
  logBankEvent('itau', 'oauth', { ...sensitive, http: 401, code: 'invalid_client', status: secret });
  logBankEvent('rede', 'card_refund', { ...sensitive, http: 500, code: secret, status: { token: secret } }, 'error');
  logBankEvent('rede', 'pix_status', { http: { secret }, code: { secret }, status: 'Approved' }, 'log');
  logBankEvent(secret, 'oauth', sensitive);
  logBankEvent('itau', secret, sensitive);
  assert.deepEqual(logs.map(log => log.args[1]), [
    { operation: 'oauth', http: 401, code: 'invalid_client' },
    { operation: 'card_refund', http: 500 },
    { operation: 'pix_status', status: 'Approved' },
  ]);
  assertRedacted(logs);
});

test('Itaú OAuth, charge, lookup and webhook logs omit raw response bodies and payment identifiers', async t => {
  configure(t); const logs = capture(t);
  const responses = [];
  t.mock.method(https, 'request', (url, _options, callback) => {
    assert.equal(url.hostname, 'unit.invalid');
    const request = new EventEmitter(); request.write = () => {};
    request.end = () => queueMicrotask(() => {
      const next = responses.shift(); assert.ok(next, 'Unexpected mock HTTPS request');
      const response = new EventEmitter(); response.statusCode = next.status; callback(response);
      response.emit('data', JSON.stringify(next.body)); response.emit('end');
    });
    return request;
  });
  const failure = await import(`../src/itau.js?redaction=${randomUUID()}`);
  responses.push({ status: 401, body: { ...sensitive, error: 'invalid_client' } });
  await assert.rejects(failure.getItauToken(), { name: 'ItauError' });
  const client = await import(`../src/itau.js?redaction=${randomUUID()}`);
  responses.push({ status: 200, body: { access_token: 'fake-oauth-access-token', expires_in: 3600 } },
    { status: 400, body: sensitive }, { status: 500, body: { ...sensitive, status: secret } },
    { status: 400, body: sensitive },
    { status: 201, body: { ...sensitive, txid: 'private-tid', status: 'ATIVA', pixCopiaECola: 'private-qrcode' } },
    { status: 200, body: { ...sensitive, txid: 'private-tid', status: 'CONCLUIDA' } });
  await assert.rejects(client.createCob({ txid: 'private-tid', amountCents: 100, solicitacaoPagador: secret }), { name: 'ItauError' });
  await assert.rejects(client.getCob('private-tid'), { name: 'ItauError' });
  await client.registerWebhook('https://unit.invalid/callback');
  await client.createCob({ txid: 'private-tid', amountCents: 100 });
  await client.getCob('private-tid');
  assert.equal(responses.length, 0);
  assertRedacted(logs);
  assert.ok(logs.some(log => log.args[1].operation === 'webhook_register' && log.args[1].http === 400));
  assert.ok(logs.some(log => log.args[1].status === 'CONCLUIDA'));
});

test('eRede failure and success logs omit OAuth, card, refund and nested transaction response data', async t => {
  configure(t); const logs = capture(t), responses = [];
  t.mock.method(globalThis, 'fetch', async url => {
    assert.equal(new URL(url).hostname, 'unit.invalid');
    const next = responses.shift(); assert.ok(next, 'Unexpected mock fetch');
    return new Response(JSON.stringify(next.body), { status: next.status });
  });
  const failed = await import(`../src/rede.js?redaction=${randomUUID()}`);
  responses.push({ status: 401, body: { ...sensitive, error: 'invalid_client', error_description: secret } });
  await assert.rejects(failed.getAccessToken(), { name: 'RedeError' });
  const client = await import(`../src/rede.js?redaction=${randomUUID()}`);
  responses.push({ status: 200, body: { access_token: 'fake-oauth-access-token', expires_in: 3600 } },
    ...Array.from({ length: 4 }, () => ({ status: 400, body: { ...sensitive, returnCode: '63' } })),
    { status: 500, body: { ...sensitive, qrCodeResponse: { ...sensitive, status: secret, returnCode: '63' } } },
    { status: 200, body: { ...sensitive, qrCodeResponse: { ...sensitive, status: 'Approved', returnCode: '00' } } });
  await assert.rejects(client.authorize({ amountCents: 100, reference: 'private-reference', card: { number: cardNumber, holderName: secret, securityCode: secret } }), { name: 'RedeError' });
  await assert.rejects(client.capture({ tid: 'private-tid', amountCents: 100 }), { name: 'RedeError' });
  await assert.rejects(client.refund('private-tid', 100), { name: 'RedeError' });
  await assert.rejects(client.createPix({ amountCents: 100, reference: 'private-reference', expiresAt: new Date() }), { name: 'RedeError' });
  await assert.rejects(client.getPixTransaction('private-tid'), { name: 'RedeError' });
  await client.getPixTransaction('private-tid');
  assert.equal(responses.length, 0);
  assertRedacted(logs);
  assert.ok(logs.some(log => log.args[1].operation === 'card_refund' && log.args[1].code === '63'));
  assert.ok(logs.some(log => log.args[1].status === 'Approved'));
});

test('eRede simulation logs contain only operation, allowed status and code', async t => {
  configure(t); const logs = capture(t); config.rede.simulate = true;
  t.mock.method(globalThis, 'fetch', () => assert.fail('Simulation must not call the network'));
  const client = await import(`../src/rede.js?redaction=${randomUUID()}`);
  await client.authorize({ amountCents: 12345, reference: 'private-reference' });
  await client.capture({ tid: 'private-tid', amountCents: 12345 });
  await client.refund('private-tid', 12345);
  await client.createPix({ amountCents: 12345, reference: 'private-reference', expiresAt: new Date() });
  assert.equal(logs.length, 4);
  assert.ok(logs.every(log => log.args[1].status === 'SIMULATED' && log.args[1].code === '00'));
  assertRedacted(logs);
});
