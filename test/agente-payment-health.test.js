import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import { once } from 'node:events';
import { createPaymentHealth } from '../src/reservapiri/payment-health.js';
import { createPayments } from '../src/reservapiri/payments.js';
import { createReservaPiri } from '../src/reservapiri/routes.js';
import { defaultSettings } from '../src/reservapiri/store.js';

const sensitive = 'PRIVATE_BANK_RESPONSE_4111111111111111';
const cfg = () => ({
  itau: { clientId: 'fixture-client', clientSecret: sensitive, pixKey: 'fixture-pix-key', certB64: Buffer.from('fixture-cert').toString('base64'), keyB64: Buffer.from('fixture-key').toString('base64'), oauthUrl: 'https://sts.itau.com.br/api/oauth/token', baseUrl: 'https://secure.api.itau/pix_recebimentos/v2', expiracao: 900 },
  rede: { clientId: 'fixture-pv', clientSecret: sensitive, oauthUrl: 'https://api.userede.com.br/redelabs/oauth2/token', transactionsUrl: 'https://api.userede.com.br/erede/v2/transactions', simulate: false, maxInstallments: 4 }
});
const env = { AGENTE_PAYMENTS_MODE: 'live', RAILWAY_ENVIRONMENT: 'production' };
const validateCertificate = () => {};
function noLeak(value) { assert.ok(!JSON.stringify(value).includes(sensitive)); }
function transport(calls) {
  return async (url, options) => {
    const target = new URL(url); calls.push({ method: options.method || 'GET', pathname: target.pathname });
    if (target.pathname.includes('/cob/')) return { status: 404, data: { bankBody: sensitive } };
    assert.equal(options.method, 'POST');
    assert.equal(new URLSearchParams(options.body).get('grant_type'), 'client_credentials');
    return { status: 200, data: { access_token: sensitive, expires_in: 300 } };
  };
}

test('bank configuration/status is offline and not authentication proof', () => {
  const health = createPaymentHealth({ config: cfg(), env, request: () => assert.fail('GET status made an external request') });
  for (const provider of ['itau', 'rede']) {
    const state = health.status(provider);
    assert.equal(state.credentialsPresent, true); assert.equal(state.configurationValid, true);
    assert.equal(state.status, 'configured'); assert.equal(state.verified, false);
    assert.equal(state.environment, 'production');
    assert.equal(state.verification.status, 'not_checked'); assert.equal(state.credentialSource, 'railway');
    noLeak(state);
  }
});

test('live mode with the default Rede sandbox clearly reports test access as attention', async () => {
  const config = cfg(), calls = [];
  config.rede.oauthUrl = 'https://rl7-sandbox-api.useredecloud.com.br/oauth2/token';
  config.rede.transactionsUrl = 'https://sandbox-erede.useredecloud.com.br/v2/transactions';
  const adapter = createPayments({ mode: 'live' }, { config, env, healthOptions: { request: transport(calls) } });
  const before = adapter.integrations();
  assert.equal(before.card.configured, true); assert.equal(before.card.configurationValid, true);
  assert.equal(before.card.environment, 'sandbox'); assert.equal(before.card.status, 'attention'); assert.equal(before.card.verified, false);
  const checked = await adapter.checkIntegrations('rede');
  assert.equal(checked.card.environment, 'sandbox'); assert.equal(checked.card.status, 'attention');
  assert.equal(checked.card.verification.status, 'verified', 'OAuth access is valid for the configured test environment only');
  assert.equal(checked.card.lastError.code, 'bank_sandbox_environment');
  assert.equal(checked.card.lastError.severity, 'warning'); assert.match(checked.card.lastError.message, /teste/);
  assert.equal(calls.length, 1); assert.equal(calls[0].method, 'POST'); noLeak(checked);
});

test('mixed Rede OAuth/transaction environments are rejected offline before authentication', async () => {
  for (const sandboxOauth of [true, false]) {
    const config = cfg();
    if (sandboxOauth) config.rede.oauthUrl = 'https://rl7-sandbox-api.useredecloud.com.br/oauth2/token';
    else config.rede.transactionsUrl = 'https://sandbox-erede.useredecloud.com.br/v2/transactions';
    const health = createPaymentHealth({ config, env, request: () => assert.fail('mixed environments contacted bank') });
    assert.equal(health.status('rede').configurationValid, false);
    await health.check('rede');
    const state = health.status('rede'); assert.equal(state.verified, false); assert.equal(state.status, 'failed');
    assert.equal(state.verification.code, 'bank_environment_mismatch'); assert.equal(state.lastError.severity, 'error'); noLeak(state);
  }
});

test('manual check performs fresh OAuth and only a random nonexistent Pix GET', async () => {
  const calls = [], health = createPaymentHealth({ config: cfg(), env, validateCertificate, request: transport(calls) });
  await health.check('all');
  assert.equal(calls.length, 3);
  assert.deepEqual(calls.filter(c => c.method === 'POST').map(c => c.pathname).sort(), ['/api/oauth/token', '/redelabs/oauth2/token']);
  assert.match(calls.find(c => c.method === 'GET').pathname, /^\/pix_recebimentos\/v2\/cob\/RPTST[a-f0-9]{24}$/);
  for (const provider of ['itau', 'rede']) {
    const state = health.status(provider);
    assert.equal(state.verified, true); assert.equal(state.status, 'verified'); assert.ok(state.lastCheckedAt);
    assert.match(state.notice, /não homologa cobrança/); noLeak(state);
  }
  assert.deepEqual(health.status('itau').verification.http, { oauth: 200, lookup: 404 });
  assert.equal(health.status('rede').verification.scope, 'authentication');
});

test('configured does not imply access: OAuth failure and malformed token are sanitized', async () => {
  let response = { status: 401, data: { error_description: sensitive } };
  let time = 1_000;
  const health = createPaymentHealth({ config: cfg(), env, now: () => time, validateCertificate, request: async () => response });
  await health.check('itau');
  let state = health.status('itau');
  assert.equal(state.status, 'failed'); assert.equal(state.verified, false);
  assert.equal(state.lastError.code, 'bank_authentication_failed'); assert.equal(state.verification.http.oauth, 401); noLeak(state);
  time += 60_000; response = { status: 200, data: { access_token: { unsafe: sensitive } } };
  await health.check('itau');
  state = health.status('itau'); assert.equal(state.verification.code, 'bank_response_invalid'); noLeak(state);
});

test('OAuth alone cannot verify Itaú lookup access, unexpected 200 never exposes charge data', async () => {
  const health = createPaymentHealth({ config: cfg(), env, validateCertificate, request: async url => url.includes('/cob/') ? { status: 200, data: { txid: sensitive } } : { status: 200, data: { access_token: sensitive } } });
  await health.check('itau');
  const state = health.status('itau');
  assert.equal(state.verified, false); assert.equal(state.verification.code, 'bank_lookup_unconfirmed'); noLeak(state);
});

test('missing credentials, invalid HTTPS and invalid certificate fail before network', async () => {
  for (const kind of ['missing', 'url', 'certificate']) {
    const config = cfg();
    if (kind === 'missing') config.itau.clientSecret = '';
    if (kind === 'url') config.itau.oauthUrl = 'http://example.test/oauth';
    const health = createPaymentHealth({ config, env, request: () => assert.fail('invalid config reached network') });
    await health.check('itau');
    const state = health.status('itau');
    assert.equal(state.verified, false);
    assert.equal(state.verification.code, kind === 'missing' ? 'bank_not_configured' : kind === 'url' ? 'bank_configuration_invalid' : 'bank_certificate_invalid');
  }
});

test('concurrent clicks share one probe and cooldown blocks repeated OAuth without changing result', async () => {
  let release, calls = 0, time = 1_000;
  const wait = new Promise(resolve => { release = resolve; });
  const health = createPaymentHealth({ config: cfg(), env, now: () => time, request: async () => { calls++; await wait; return { status: 200, data: { access_token: sensitive } }; } });
  const a = health.check('rede'), b = health.check('rede');
  assert.equal(health.status('rede').status, 'checking'); assert.equal(calls, 1);
  release(); await Promise.all([a, b]); assert.equal(calls, 1);
  assert.throws(() => health.check('rede'), { code: 'payment_check_cooldown', status: 429 });
  assert.equal(health.status('rede').verified, true);
  time += 60_000; await health.check('rede'); assert.equal(calls, 2);
});

test('diagnostic deadline aborts a hung request and records a safe timeout', async () => {
  let signal;
  const health = createPaymentHealth({ config: cfg(), env, deadlineMs: 10, request: async (_url, options) => { signal = options.signal; await new Promise(() => {}); } });
  await health.check('rede');
  assert.equal(signal.aborted, true); assert.equal(health.status('rede').verification.code, 'bank_timeout');
  assert.equal(health.status('rede').verified, false);
});

test('payment errors redact arbitrary upstream bodies/codes while preserving internal reconciliation metadata', async () => {
  const original = Object.assign(new Error(sensitive), { code: sensitive, status: 400, payload: { card: sensitive }, paymentReference: 'TID-PRIVATE-REFERENCE', paymentCanceled: false, outcomeUnknown: true });
  const adapter = createPayments({ mode: 'live' }, { config: cfg(), env, rede: { authorize: async () => { throw original; } } });
  const card = { number: '5448280000000007', holderName: 'TESTE', expirationMonth: 12, expirationYear: 2040, securityCode: '123' };
  await assert.rejects(() => adapter.payCard({ id: 'fixture-booking', amountCents: 10000, card }), error => {
    assert.equal(error.code, 'bank_operation_failed'); assert.equal(error.paymentReference, 'TID-PRIVATE-REFERENCE');
    assert.equal(error.paymentCanceled, false); assert.equal(error.outcomeUnknown, true);
    assert.equal(error.payload, undefined); assert.ok(!error.message.includes(sensitive)); return true;
  });
  const state = adapter.integrations();
  assert.equal(state.card.status, 'failed'); assert.equal(state.card.lastError.code, 'bank_operation_failed');
  noLeak(state); assert.ok(!JSON.stringify(state).includes('TID-PRIVATE-REFERENCE'));
});

test('failed Pix lookup is safe and later valid lookup clears error without inventing verification', async () => {
  let fail = true;
  const adapter = createPayments({ mode: 'live' }, { config: cfg(), env, itau: { getCob: async () => {
    if (fail) throw Object.assign(new Error(sensitive), { code: 'ETIMEDOUT' });
    return { txid: 'RPfixture', valor: { original: '100.00' }, status: 'ATIVA' };
  } } });
  const payment = { provider: 'itau', txid: 'RPfixture', amountCents: 10000, expiresAt: new Date(Date.now() + 10000).toISOString() };
  await assert.rejects(() => adapter.checkPix(payment), { code: 'bank_timeout', status: 504 });
  assert.equal(adapter.integrations().pix.status, 'failed'); noLeak(adapter.integrations());
  fail = false; assert.equal((await adapter.checkPix(payment)).status, 'pending');
  assert.equal(adapter.integrations().pix.lastError, null); assert.equal(adapter.integrations().pix.verified, false);
});

test('a commercial card decline needs attention but does not erase verified OAuth access', async () => {
  const config = cfg(); config.rede.maxInstallments = 8;
  const adapter = createPayments({ mode: 'live' }, { config, env, healthOptions: { request: transport([]) }, rede: {
    async authorize() { throw Object.assign(new Error(sensitive), { name: 'RedeError', returnCode: '51', payload: { private: sensitive } }); },
    capture() { assert.fail('declined card must not be captured'); },
    refund() { assert.fail('decline must not invent a refund'); },
  } });
  await adapter.checkIntegrations('rede');
  const card = { number: '5448280000000007', holderName: 'TESTE', expirationMonth: 12, expirationYear: 2040, securityCode: '123' };
  await assert.rejects(() => adapter.payCard({ id: 'fixture-booking', amountCents: 10000, card }), { code: 'card_authorization_failed' });
  const state = adapter.integrations();
  assert.equal(state.maxInstallments, 8); assert.equal(state.card.status, 'attention');
  assert.equal(state.card.verified, true); assert.equal(state.card.verification.status, 'verified');
  assert.equal(state.card.lastError.kind, 'payment'); assert.equal(state.card.lastError.severity, 'warning'); noLeak(state);
});

test('Pix value mismatch is a transaction warning while TLS error invalidates access health', async () => {
  const health = createPaymentHealth({ config: cfg(), env, validateCertificate, request: transport([]) });
  await health.check('itau');
  health.failure('itau', Object.assign(new Error(sensitive), { code: 'itau_payment_mismatch', status: 409 }));
  assert.equal(health.status('itau').status, 'attention'); assert.equal(health.status('itau').verified, true);
  health.failure('itau', Object.assign(new Error(sensitive), { code: 'CERT_HAS_EXPIRED' }));
  assert.equal(health.status('itau').status, 'failed'); assert.equal(health.status('itau').verified, false);
  assert.equal(health.status('itau').lastError.kind, 'integration');
  assert.equal(health.status('itau').verification.status, 'verified', 'the historic explicit probe is retained separately');
  noLeak(health.status('itau'));
});

test('capture and cancellation timeout retains uncertain payment outcome and reports a connection failure', async () => {
  const adapter = createPayments({ mode: 'live' }, { config: cfg(), env, rede: {
    async authorize() { return { ok: true, tid: 'TID-UNCERTAIN' }; },
    async capture() { throw Object.assign(new Error(sensitive), { code: 'ETIMEDOUT' }); },
    async refund() { throw Object.assign(new Error(sensitive), { code: 'ETIMEDOUT' }); },
  } });
  const card = { number: '5448280000000007', holderName: 'TESTE', expirationMonth: 12, expirationYear: 2040, securityCode: '123' };
  await assert.rejects(() => adapter.payCard({ id: 'fixture-booking', amountCents: 10000, card }), error => {
    assert.equal(error.code, 'card_reconciliation_required'); assert.equal(error.paymentReference, 'TID-UNCERTAIN');
    assert.equal(error.outcomeUnknown, true); assert.notEqual(error.paymentCanceled, true); noLeak(error); return true;
  });
  const state = adapter.integrations();
  assert.equal(state.card.status, 'failed'); assert.equal(state.card.lastError.code, 'bank_timeout');
  assert.equal(state.card.lastError.kind, 'integration'); noLeak(state);
});

test('demo and disabled live adapters never run a banking diagnostic', async () => {
  for (const [mode, settings] of [['demo', env], ['live', {}], ['live', { ...env, PAYMENT_SIMULATE: 'true' }]]) {
    const adapter = createPayments({ mode }, { config: cfg(), env: settings, healthOptions: { request: () => assert.fail('disabled adapter made a network request') } });
    await assert.rejects(() => adapter.checkIntegrations('all'));
  }
});

test('manual diagnostic HTTP routes require authentication and same origin; GET never probes', async t => {
  const calls = [], token = 'fixture-private-admin-token';
  const payments = createPayments({ mode: 'live' }, { config: cfg(), env,
    itau: { createCob: () => assert.fail('diagnostic created Pix'), getCob: () => assert.fail('diagnostic consulted existing charge') },
    rede: { authorize: () => assert.fail('diagnostic authorized card'), capture: () => assert.fail('diagnostic captured card'), refund: () => assert.fail('diagnostic refunded card') },
    healthOptions: { validateCertificate, request: transport(calls) } });
  const store = { adminToken: token, data: { settings: { ...defaultSettings(), allowedPhones: [] }, conversations: [], bookings: [], messageIds: [] }, save() {}, async close() {} };
  const whatsapp = { getStatus: () => ({ status: 'disconnected' }), async send() { assert.fail('diagnostic sent WhatsApp'); }, async close() {} };
  const service = createReservaPiri({ publicUrl: 'http://fixture.test', mode: 'live', store, payments, whatsapp, reconcile: false,
    authEnv: { NODE_ENV: 'test' }, engineOptions: { deepseek: () => assert.fail('diagnostic called model') } });
  const app = express(); app.use(service.router); const server = app.listen(0, '127.0.0.1'); await once(server, 'listening');
  t.after(async () => { await new Promise(resolve => server.close(resolve)); await service.close(); });
  const base = `http://127.0.0.1:${server.address().port}/api/agente/admin/integrations/payments`;
  const headers = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', Origin: 'http://fixture.test' };
  assert.equal((await fetch(base)).status, 401);
  const read = await fetch(base, { headers }); assert.equal(read.status, 200); assert.equal((await read.json()).pix.verified, false); assert.equal(calls.length, 0);
  assert.equal((await fetch(`${base}/check`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' })).status, 401);
  assert.equal((await fetch(`${base}/check`, { method: 'POST', headers: { ...headers, Origin: 'https://attacker.test' }, body: '{}' })).status, 403);
  assert.equal((await fetch(`${base}/check`, { method: 'POST', headers, body: JSON.stringify({ provider: 'itau', url: 'https://attacker.test' }) })).status, 422);
  assert.equal(calls.length, 0);
  const checked = await fetch(`${base}/check`, { method: 'POST', headers, body: JSON.stringify({ provider: 'all' }) });
  assert.equal(checked.status, 200); const body = await checked.json(); assert.equal(body.pix.verified, true); assert.equal(body.card.verified, true); noLeak(body);
  assert.equal(calls.length, 3);
  assert.equal((await fetch(`${base}/check`, { method: 'POST', headers, body: JSON.stringify({ provider: 'all' }) })).status, 429);
  assert.equal(calls.length, 3);
});
