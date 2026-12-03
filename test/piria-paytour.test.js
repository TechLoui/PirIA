import test from 'node:test';
import assert from 'node:assert/strict';
import { createPaytourAdapter } from '../src/nagabot/adapters/paytour.js';
import { getProvider, validateCredentials } from '../src/nagabot/providers.js';

const context = { tenantId: 'tenant-a', kind: 'pms', provider: 'paytour', environment: 'production', credentials: { appKey: 'application-42', appSecret: 'secret-not-public', storeId: '42' } };
const session = { access_token: 'private-token-42', refresh_token: 'private-refresh-token', expires_in: 2_000_000_000, token_type: 'bearer', aplicativo: { id: '1', loja_id: '42' }, loja: { id: '42', cpf_cnpj: 'private-customer-data' } };
const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

test('Paytour connection authenticates the selected store and reads a minimal catalogue without returning secrets or selling', async () => {
  const requests = [];
  const adapter = createPaytourAdapter({ fetchImpl: async (url, options) => {
    requests.push({ url, options });
    return requests.length === 1 ? json(session) : json({ itens: [{ id: 7, loja_id: '42', nome: 'Passeio', preco_exibicao: 10 }], info: { total: 1 } });
  } });
  const result = await adapter.test(context);
  assert.deepEqual(result, { verified: true, capabilities: ['authenticate', 'catalog_read'], homologated: false });
  assert.equal(adapter.salesReady, false); assert.equal(adapter.createReservation, undefined); assert.equal(adapter.getQuote, undefined);
  assert.equal(requests.length, 2);
  assert.equal(requests[0].url, 'https://api.paytour.com.br/v2/lojas/login?grant_type=application');
  assert.equal(requests[0].options.method, 'POST');
  assert.equal(requests[0].options.headers.Authorization, 'Basic ' + Buffer.from('application-42:secret-not-public').toString('base64'));
  assert.equal(requests[1].url, 'https://api.paytour.com.br/v2/passeios?pagina=1&quantidade=1&minimalResponse=1');
  assert.equal(requests[1].options.method, 'GET'); assert.equal(requests[1].options.headers.Authorization, 'Bearer private-token-42');
  assert.ok(requests.every(request => request.options.redirect === 'error' && request.options.signal instanceof AbortSignal));
  assert.ok(!JSON.stringify(result).includes('private')); assert.ok(!JSON.stringify(result).includes('secret'));
});

test('Paytour rejects a store mismatch before catalogue access and rejects cross-store catalogue items', async () => {
  let calls = 0;
  const wrongLogin = createPaytourAdapter({ fetchImpl: async () => { calls++; return json({ ...session, loja: { id: '99' } }); } });
  await assert.rejects(() => wrongLogin.test(context), { code: 'PAYTOUR_STORE_MISMATCH' }); assert.equal(calls, 1);
  calls = 0;
  const wrongItems = createPaytourAdapter({ fetchImpl: async () => ++calls === 1 ? json(session) : json({ itens: [{ id: 1, loja_id: '99' }] }) });
  await assert.rejects(() => wrongItems.test(context), { code: 'PAYTOUR_STORE_MISMATCH' }); assert.equal(calls, 2);
});

test('Paytour validates context and transport before any network call; provider is scoped to experiences', async () => {
  let calls = 0; const adapter = createPaytourAdapter({ fetchImpl: async () => { calls++; throw Error('Network not expected'); } });
  for (const patch of [{ tenantId: '../tenant' }, { environment: 'sandbox' }, { provider: 'other' }, { kind: 'payments' }, { credentials: { ...context.credentials, storeId: 'https://evil.example/' } }, { credentials: { ...context.credentials, appKey: 'a:b' } }, { credentials: { ...context.credentials, appSecret: 'secret\r\nInjected: yes' } }]) await assert.rejects(() => adapter.test({ ...context, ...patch }), { code: 'PAYTOUR_INVALID_CONFIGURATION' });
  assert.equal(calls, 0);
  const metadata = getProvider('pms','paytour');
  assert.deepEqual(metadata.verticals, ['experiencias']); assert.deepEqual(metadata.environments, ['production']);
  assert.equal(metadata.bookingModel, 'scheduled_activity');
  assert.deepEqual(validateCredentials(metadata, context.credentials), context.credentials);
  assert.throws(() => validateCredentials(metadata, { ...context.credentials, url: 'https://evil.example/' }), { code: 'invalid_credentials' });
});

test('Paytour handles denied access, throttling, redirects and invalid payloads without exposing upstream details or retrying', async () => {
  for (const [response, code] of [[json({ message: 'echo secret-not-public' },401),'PAYTOUR_AUTH_FAILED'], [json({},403),'PAYTOUR_SCOPE_DENIED'], [json({},429),'PAYTOUR_RATE_LIMITED'], [json({},302),'PAYTOUR_CONNECTION_FAILED'], [new Response('secret-not-public',{status:200,headers:{'Content-Type':'text/html'}}),'PAYTOUR_INVALID_RESPONSE'], [json({ access_token: 'bad\r\nHeader', token_type:'bearer',loja:{id:'42'}}),'PAYTOUR_INVALID_RESPONSE'], [new Response('{}',{headers:{'Content-Type':'application/json','Content-Length':'999999'}}),'PAYTOUR_INVALID_RESPONSE'], [json({ ...session, oversized: 'x'.repeat(300000) }),'PAYTOUR_INVALID_RESPONSE']]) {
    let calls = 0; const adapter = createPaytourAdapter({ fetchImpl: async () => { calls++; return response; } });
    await assert.rejects(() => adapter.test(context), error => error.code === code && !error.message.includes('secret-not-public'));
    assert.equal(calls, 1);
  }
  const transport = createPaytourAdapter({ fetchImpl: async () => { throw Error('Bearer private-token-42 application-42 secret-not-public'); } });
  await assert.rejects(() => transport.test(context), error => error.code === 'PAYTOUR_CONNECTION_FAILED' && !error.message.includes('private-token'));
});

test('Paytour has an overall deadline and never treats login as reservation homologation', async () => {
  let calls = 0; const adapter = createPaytourAdapter({ timeoutMs: 10, fetchImpl: async () => { calls++; return new Promise(() => {}); } });
  await assert.rejects(() => adapter.test(context), { code: 'PAYTOUR_TIMEOUT' }); assert.equal(calls, 1);
  const malformedCatalogue = createPaytourAdapter({ fetchImpl: async url => url.includes('/lojas/login') ? json(session) : json({ data: [], secret: 'hidden' }) });
  await assert.rejects(() => malformedCatalogue.test(context), { code: 'PAYTOUR_INVALID_RESPONSE' });
});
