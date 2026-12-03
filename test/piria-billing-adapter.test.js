import test from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { createIpagBillingAdapter, createConfiguredIpagBillingAdapter, verifyIpagCallbackSignature } from '../src/nagabot/adapters/ipag-billing.js';
const config = { apiId: 'example-id', apiKey: 'dummy-secret-key', environment: 'production' };
const body = { id: 101, resource: 'subscriptions', attributes: { is_active: true, status: 'paid', amount: 99, interval: 'month', frequency: 1, customer: { id: 501, attributes: { cpf_cnpj: 'sensitive-document', email: 'private@example.test' } }, plan: { id: 7 }, creditcard: { token: 'private-card-token' }, last_invoice: { number: 1, status: 'paid', due_date: '2026-12-03', amount: 99, payment: { amount: 99, paid_at: '2026-12-03', transaction_id: 10001 } }, links: { payment: 'https://api.ipag.com.br/vpos?billing=public-checkout-reference' } } };
const json = data => new Response(JSON.stringify(data), { headers: { 'content-type': 'application/json' } });
test('periodicidade mensal aceita o contrato atual iPag e o legado sem aceitar semanal ou intervalo maior', async () => {
  for (const [frequency, interval, monthly] of [['monthly', 1, true], ['monthly', '1', true], [1, 'month', true], ['weekly', 1, false], ['daily', 1, false], ['monthly', 2, false], ['monthly', 0, false], [2, 'month', false], ['monthly', true, false], [true, 'month', false]]) {
    const adapter = createIpagBillingAdapter({ ...config, fetchImpl: async () => json({ ...body, attributes: { ...body.attributes, frequency, interval } }) });
    assert.equal((await adapter.getSubscription({ subscriptionId: '101' })).monthly, monthly);
  }
});
test('adaptador usa GET v2 em origem fixa, Basic da plataforma e descarta dados de cliente/cartão', async () => {
  let calls = 0;
  const adapter = createIpagBillingAdapter({ ...config, fetchImpl: async (url, init) => {
    calls++; assert.equal(url, 'https://api.ipag.com.br/service/v2/subscriptions/101'); assert.equal(init.method, 'GET'); assert.equal(init.redirect, 'error');
    assert.equal(init.headers.Authorization, 'Basic ' + Buffer.from('example-id:dummy-secret-key').toString('base64'));
    assert.equal(init.headers['x-api-version'], '2'); assert.equal(init.body, undefined); return json(body);
  } });
  const result = await adapter.getSubscription({ subscriptionId: '101' });
  assert.equal(calls, 1); assert.equal(result.amountCents, 9900); assert.equal(result.externalCustomerId, '501'); assert.equal(result.lastInvoice.paidAmountCents, 9900); assert.equal(result.nextDueDate, '');
  assert.ok(!JSON.stringify({ adapter, result }).includes('private-')); assert.ok(!JSON.stringify(result).includes('sensitive-document'));
});
test('IDs inválidos, outro ID de assinatura e links de terceiros são rejeitados', async () => {
  let calls = 0; const adapter = createIpagBillingAdapter({ ...config, fetchImpl: async () => { calls++; return json(body); } });
  await assert.rejects(adapter.getSubscription({ subscriptionId: '../101' }), { code: 'IPAG_BILLING_INVALID_ID' }); assert.equal(calls, 0);
  for (const response of [{ ...body, id: 102 }, { ...body, attributes: { ...body.attributes, links: { payment: 'https://payments.evil.example/vpos' } } }, { ...body, attributes: { ...body.attributes, links: { payment: 'https://api.ipag.com.br@evil.example/vpos' } } }]) {
    const malformed = createIpagBillingAdapter({ ...config, fetchImpl: async () => json(response) });
    await assert.rejects(malformed.getSubscription({ subscriptionId: '101' }), { code: 'IPAG_BILLING_INVALID_RESPONSE' });
  }
});
test('respostas de erro e transporte não expõem corpos, credenciais ou erros brutos', async () => {
  for (const [status, code] of [[401, 'IPAG_BILLING_AUTH_FAILED'], [403, 'IPAG_BILLING_AUTH_FAILED'], [429, 'IPAG_BILLING_RATE_LIMITED'], [404, 'IPAG_BILLING_NOT_FOUND'], [500, 'IPAG_BILLING_CONNECTION_FAILED']]) {
    const adapter = createIpagBillingAdapter({ ...config, fetchImpl: async () => new Response('upstream-private-body', { status }) });
    await assert.rejects(adapter.getSubscription({ subscriptionId: '101' }), error => error.code === code && !String(error).includes('private'));
  }
  const spoofed = createIpagBillingAdapter({ ...config, fetchImpl: async () => { throw Object.assign(Error('raw-secret-cause'), { code: 'IPAG_BILLING_AUTH_FAILED' }); } });
  await assert.rejects(spoofed.getSubscription({ subscriptionId: '101' }), error => error.code === 'IPAG_BILLING_CONNECTION_FAILED' && !String(error).includes('raw-secret'));
});
test('timeout e tamanho de resposta são limitados sem repetir a consulta', async () => {
  let calls = 0;
  const timeout = createIpagBillingAdapter({ ...config, timeoutMs: 10, fetchImpl: async () => { calls++; return new Promise(() => {}); } });
  await assert.rejects(timeout.getSubscription({ subscriptionId: '101' }), { code: 'IPAG_BILLING_TIMEOUT' }); assert.equal(calls, 1);
  const oversized = createIpagBillingAdapter({ ...config, fetchImpl: async () => new Response('x'.repeat(300 * 1024), { headers: { 'content-type': 'application/json' } }) });
  await assert.rejects(oversized.getSubscription({ subscriptionId: '101' }), { code: 'IPAG_BILLING_INVALID_RESPONSE' });
});
test('demonstração e configuração inválida nunca consultam a conta da plataforma', async () => {
  const env = { PIRIA_IPAG_BILLING_ENVIRONMENT: 'production', PIRIA_IPAG_BILLING_API_ID: config.apiId, PIRIA_IPAG_BILLING_API_KEY: config.apiKey }; let calls = 0;
  const fetchImpl = async () => { calls++; throw Error('Must not run'); };
  for (const options of [{ env, demo: true }, { env: {} }, { env: { ...env, PIRIA_IPAG_BILLING_ENVIRONMENT: 'custom' } }]) {
    const adapter = createConfiguredIpagBillingAdapter({ ...options, fetchImpl }); assert.equal(adapter.configured, false);
    await assert.rejects(adapter.getSubscription({ subscriptionId: '101' }), { code: 'IPAG_BILLING_NOT_CONFIGURED' });
  }
  assert.equal(calls, 0);
});
test('assinatura HMAC compara bytes originais e não aceita adulteração nem segredo errado', () => {
  const rawBody = Buffer.from('{"id":101,"resource":"transactions"}'), signatureKey = 'dummy-signature-key';
  const signature = createHmac('sha256', signatureKey).update(rawBody).digest('hex');
  assert.equal(verifyIpagCallbackSignature({ rawBody, signatureKey, signature }), true);
  assert.equal(verifyIpagCallbackSignature({ rawBody: Buffer.from('{ "id":101,"resource":"transactions" }'), signatureKey, signature }), false);
  assert.equal(verifyIpagCallbackSignature({ rawBody, signatureKey: 'another-dummy-key', signature }), false);
  assert.equal(verifyIpagCallbackSignature({ rawBody, signatureKey, signature: 'x'.repeat(64) }), false);
});
