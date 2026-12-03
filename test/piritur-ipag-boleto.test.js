import test from 'node:test';
import assert from 'node:assert/strict';
import { createIpagBoletoAdapter, createConfiguredIpagBoletoAdapter } from '../src/nagabot/adapters/ipag-boleto.js';

const config = { apiId: 'dummy-platform-id', apiKey: 'dummy-platform-secret', callbackUrl: 'https://portal.piritur.com.br/api/ipag/callback' };
const env = { PIRIA_IPAG_BILLING_API_ID: config.apiId, PIRIA_IPAG_BILLING_API_KEY: config.apiKey, PIRIA_IPAG_BOLETO_CALLBACK_URL: config.callbackUrl };
const input = {
  reference: 'PTD0123456789abc', amountCents: 19990, dueDate: '2026-12-18', description: 'Mensalidade PiriTour dezembro',
  customer: { name: 'Empresa Fictícia', document: '11.222.333/0001-81', email: 'pagador@example.test', phone: '+55 (62) 99999-0000',
    address: { street: 'Rua Fictícia', number: '123', district: 'Centro', city: 'Pirenópolis', state: 'GO', zipcode: '72980-000', complement: 'Sala 2' } },
};
// Fictitious boleto: valid field/general check digits and R$ 199,90 encoded in its last ten digits.
const line = '34191234546789012345767890123457417300000019990';
const payment = () => ({ id: 1234567, resource: 'transactions', uuid: 'unwanted-uuid', attributes: {
  order_id: input.reference, amount: 199.9, method: 'boletopsp', status: { code: 2, message: 'WAITING PAYMENT' },
  boleto: { due_date: input.dueDate, digitable_line: line, link: 'https://sandbox.ipag.com.br/boleto?t=123456789abcdef0123456789abcdef0', barcode: 'unverified-upstream-barcode' },
  customer: { name: 'PRIVATE-NAME', cpf_cnpj: 'PRIVATE-DOCUMENT', email: 'PRIVATE-EMAIL' }, merchant: { api_key: 'PRIVATE-SECRET' }, card: { token: 'PRIVATE-TOKEN' },
} });
const json = (data, options = {}) => new Response(JSON.stringify(data), { headers: { 'content-type': 'application/json' }, ...options });
const errorIs = (code, mayHaveSucceeded) => error => error.code === code && error.requestMayHaveSucceeded === mayHaveSucceeded && !/PRIVATE|dummy-platform|11\.222|cause/i.test(String(error));

test('iPag boleto emite POST documentado, com centavos convertidos e pagador PJ, sem checkout genérico', async () => {
  let calls = 0;
  const adapter = createIpagBoletoAdapter({ ...config, fetchImpl: async (url, init) => {
    calls++;
    assert.equal(url, 'https://sandbox.ipag.com.br/service/payment');
    assert.equal(init.method, 'POST'); assert.equal(init.redirect, 'error');
    assert.equal(init.headers.Authorization, 'Basic ' + Buffer.from(config.apiId + ':' + config.apiKey).toString('base64'));
    assert.equal(init.headers['x-api-version'], '2'); assert.equal(init.headers['Content-Type'], 'application/json');
    assert.ok(init.signal instanceof AbortSignal);
    assert.equal(Object.keys(init.headers).some(key => /idempoten/i.test(key)), false);
    const body = JSON.parse(init.body);
    assert.deepEqual(body.payment, { type: 'boleto', method: 'boleto', installments: 1, boleto: { due_date: input.dueDate } });
    assert.equal(body.amount, 199.9); assert.equal(body.order_id, input.reference); assert.equal(body.callback_url, config.callbackUrl);
    assert.equal(body.customer.cpf_cnpj, '11222333000181'); assert.equal(body.customer.phone, '62999990000');
    assert.equal(body.customer.billing_address.zipcode, '72980000'); assert.equal(body.customer.billing_address.country, 'BR');
    assert.equal(body.products[0].description, input.description);
    return json(payment());
  } });
  assert.equal(calls, 0);
  const result = await adapter.emit(input);
  assert.equal(calls, 1);
  assert.deepEqual(result, { externalId: '1234567', reference: input.reference, amountCents: input.amountCents, dueDate: input.dueDate, status: 'pending',
    paymentUrl: 'https://sandbox.ipag.com.br/boleto?t=123456789abcdef0123456789abcdef0', digitableLine: line, barcode: '', environment: 'sandbox', provider: 'ipag' });
  assert.doesNotMatch(JSON.stringify({ adapter, result }), /PRIVATE|dummy-platform/);
  assert.equal(JSON.stringify(adapter).includes('configVersion'), false);
  assert.match(adapter.configVersion, /^[a-f0-9]{64}$/);
});

test('pagador PF e telefone fixo nacional são aceitos sem converter CPF para CNPJ', async () => {
  let observed;
  const adapter = createIpagBoletoAdapter({ ...config, fetchImpl: async (_url, init) => { observed = JSON.parse(init.body); return json(payment()); } });
  await adapter.emit({ ...input, customer: { ...input.customer, document: '529.982.247-25', phone: '(62) 3333-0000' } });
  assert.equal(observed.customer.cpf_cnpj, '52998224725'); assert.equal(observed.customer.phone, '6233330000');
});

test('produção exige true literal e callback válido; construção e leitura de estado nunca emitem', async () => {
  let calls = 0; const fetchImpl = async () => { calls++; return json(payment()); };
  for (const value of [undefined, 'false', '1', 'TRUE', true]) {
    const adapter = createConfiguredIpagBoletoAdapter({ env: { ...env, PIRIA_IPAG_BILLING_ENVIRONMENT: 'production', PIRIA_IPAG_BOLETO_LIVE_ENABLED: value }, fetchImpl });
    assert.equal(adapter.configured, true); assert.equal(adapter.liveEnabled, false); assert.equal(adapter.issuanceAvailable, false); assert.equal(adapter.issuanceBlockedReason, 'production_disabled');
    await assert.rejects(adapter.emit(input), errorIs('IPAG_BOLETO_PRODUCTION_DISABLED', false));
  }
  const adapter = createConfiguredIpagBoletoAdapter({ env: { ...env, PIRIA_IPAG_BILLING_ENVIRONMENT: 'production', PIRIA_IPAG_BOLETO_LIVE_ENABLED: 'true' }, fetchImpl: async (url) => {
    calls++; assert.equal(url, 'https://api.ipag.com.br/service/payment'); const data = payment(); data.attributes.boleto.link = 'https://api.ipag.com.br/boleto?t=123456789abcdef0123456789abcdef0'; return json(data);
  } });
  assert.equal(adapter.issuanceAvailable, true); assert.equal(adapter.liveEnabled, true); assert.equal(calls, 0);
  assert.equal((await adapter.emit(input)).environment, 'production'); assert.equal(calls, 1);
});

test('callback ausente, privado ou com segredo bloqueia emissão antes de qualquer rede', async () => {
  let calls = 0;
  for (const callbackUrl of [undefined, '', 'http://portal.piritur.com.br/callback', 'https://localhost/callback', 'https://127.0.0.1/callback', 'https://10.0.0.1/callback', 'https://[::1]/callback', 'https://service.internal/callback', 'https://user:PRIVATE@portal.piritur.com.br/callback', 'https://portal.piritur.com.br/callback?key=PRIVATE', 'https://portal.piritur.com.br/callback#secret', 'https://portal.piritur.com.br:8443/callback']) {
    const adapter = createIpagBoletoAdapter({ ...config, callbackUrl, fetchImpl: async () => { calls++; return json(payment()); } });
    assert.equal(adapter.configured, true); assert.equal(adapter.issuanceAvailable, false); assert.equal(adapter.issuanceBlockedReason, 'callback_not_configured');
    assert.deepEqual(adapter.requiredConfiguration, ['PIRIA_IPAG_BOLETO_CALLBACK_URL']);
    await assert.rejects(adapter.emit(input), errorIs('IPAG_BOLETO_CALLBACK_NOT_CONFIGURED', false));
  }
  assert.equal(calls, 0);
});

test('demonstração e configuração inválida não usam credenciais nem fazem requisições', async () => {
  let calls = 0; const fetchImpl = async () => { calls++; throw Error('PRIVATE'); };
  for (const options of [{ env, demo: true }, { env: {} }, { env: { ...env, PIRIA_IPAG_BILLING_ENVIRONMENT: 'https://PRIVATE.example' } }, { env: { ...env, PIRIA_IPAG_BILLING_API_KEY: 'short' } }]) {
    const adapter = createConfiguredIpagBoletoAdapter({ ...options, fetchImpl });
    assert.equal(adapter.configured, false); assert.equal(adapter.issuanceAvailable, false);
    await assert.rejects(adapter.emit(input), errorIs('IPAG_BOLETO_NOT_CONFIGURED', false));
    assert.doesNotMatch(JSON.stringify(adapter), /dummy-platform|PRIVATE/);
  }
  assert.equal(calls, 0);
});

test('CPF/CNPJ inválidos ou alfanuméricos e demais dados incorretos falham antes do POST', async () => {
  let calls = 0; const adapter = createIpagBoletoAdapter({ ...config, fetchImpl: async () => { calls++; return json(payment()); } });
  for (const document of ['52998224724', '11222333000182', '11111111111', '00000000000000', '123', '529$98224725', 52998224725]) {
    await assert.rejects(adapter.emit({ ...input, customer: { ...input.customer, document } }), errorIs('IPAG_BOLETO_INVALID_INPUT', false));
  }
  await assert.rejects(adapter.emit({ ...input, customer: { ...input.customer, document: '12.ABC.345/01DE-35' } }), errorIs('IPAG_BOLETO_ALPHANUMERIC_DOCUMENT_UNSUPPORTED', false));
  for (const change of [{ reference: 'x'.repeat(17) }, { reference: '../request' }, { amountCents: 0 }, { amountCents: 19.9 }, { amountCents: 100_000_001 }, { dueDate: '2026-02-30' }, { dueDate: '18/12/2026' }, { description: 'x'.repeat(256) }]) {
    await assert.rejects(adapter.emit({ ...input, ...change }), errorIs('IPAG_BOLETO_INVALID_INPUT', false));
  }
  for (const change of [{ name: 'x'.repeat(81) }, { email: 'invalid' }, { phone: '+1 123' }, { address: { ...input.customer.address, state: 'XX' } }, { address: { ...input.customer.address, zipcode: '123' } }, { address: { ...input.customer.address, number: 'x'.repeat(11) } }, { address: { ...input.customer.address, complement: 'x'.repeat(51) } }]) {
    await assert.rejects(adapter.emit({ ...input, customer: { ...input.customer, ...change } }), errorIs('IPAG_BOLETO_INVALID_INPUT', false));
  }
  assert.equal(calls, 0);
});

test('resposta tem de corresponder à referência, valor e vencimento enviados', async () => {
  const mutations = [data => { data.id = 0; }, data => { data.resource = 'subscriptions'; }, data => { data.attributes.order_id = 'different'; }, data => { data.attributes.amount = 199.91; }, data => { data.attributes.amount = '199.9'; }, data => { data.attributes.method = 'pix'; }, data => { data.attributes.boleto.due_date = '2026-12-19'; }, data => { data.attributes.boleto = null; }, data => { data.attributes.boleto.digitable_line = '123'; }];
  for (const mutate of mutations) {
    let calls = 0; const data = payment(); mutate(data);
    const adapter = createIpagBoletoAdapter({ ...config, fetchImpl: async () => { calls++; return json(data); } });
    await assert.rejects(adapter.emit(input), errorIs('IPAG_BOLETO_INVALID_RESPONSE', true)); assert.equal(calls, 1);
  }
});

test('links genéricos, ambiente incorreto, terceiros e parâmetros secretos não são expostos', async () => {
  for (const link of ['https://sandbox.ipag.com.br/vpos?billing=123456789abcdef0', 'https://api.ipag.com.br/boleto?t=123456789abcdef0', 'http://sandbox.ipag.com.br/boleto?t=123456789abcdef0', 'https://sandbox.ipag.com.br@evil.example/boleto?t=123456789abcdef0', 'https://evil.example/boleto?t=123456789abcdef0', 'https://PRIVATE@sandbox.ipag.com.br/boleto?t=123456789abcdef0', 'https://sandbox.ipag.com.br/boleto?t=123456789abcdef0&api_key=PRIVATE', 'https://sandbox.ipag.com.br/boleto?t=123456789abcdef0#PRIVATE', 'https://sandbox.ipag.com.br/boleto?t=123456789abcdef0&t=duplicate']) {
    const data = payment(); data.attributes.boleto.link = link;
    await assert.rejects(createIpagBoletoAdapter({ ...config, fetchImpl: async () => json(data) }).emit(input), errorIs('IPAG_BOLETO_INVALID_RESPONSE', true));
  }
});

test('linha digitável confere moeda, três DVs de campo, DV geral e valor da cobrança', async () => {
  const invalidLines = [
    '34191234546789012345767890123457117300000019991', // All DVs valid, but R$ 199,91.
    '34181234556789012345767890123457217300000019990', // All DVs valid, but currency is not BRL.
    line.slice(0, 9) + '0' + line.slice(10),
    line.slice(0, 20) + '0' + line.slice(21),
    line.slice(0, 31) + '0' + line.slice(32),
    line.slice(0, 32) + '0' + line.slice(33),
  ];
  for (const invalidLine of invalidLines) {
    const data = payment(); data.attributes.boleto.digitable_line = invalidLine;
    await assert.rejects(createIpagBoletoAdapter({ ...config, fetchImpl: async () => json(data) }).emit(input), errorIs('IPAG_BOLETO_INVALID_RESPONSE', true));
  }
  // Published Banco do Brasil example, Anexos V–VI of Doc5175Bloqueto.pdf, value R$ 1,00.
  const official = payment(); official.attributes.amount = 1; official.attributes.boleto.digitable_line = '00190.50095 40144.816069 06809.350314 3 37370000000100';
  const result = await createIpagBoletoAdapter({ ...config, fetchImpl: async () => json(official) }).emit({ ...input, amountCents: 100 });
  assert.equal(result.status, 'pending'); assert.equal(result.digitableLine, '00190500954014481606906809350314337370000000100');
});

test('campos opcionais ausentes e estado desconhecido exigem revisão e nunca implicam pagamento', async () => {
  for (const statusCode of [1, 3, 7, 8, 999, '2', undefined]) {
    const data = payment(); data.attributes.status.code = statusCode;
    const result = await createIpagBoletoAdapter({ ...config, fetchImpl: async () => json(data) }).emit(input);
    assert.equal(result.status, 'requires_review');
  }
  const noArtifacts = payment(); noArtifacts.attributes.boleto.link = ''; noArtifacts.attributes.boleto.digitable_line = null;
  const result = await createIpagBoletoAdapter({ ...config, fetchImpl: async () => json(noArtifacts) }).emit(input);
  assert.equal(result.status, 'requires_review'); assert.equal(result.paymentUrl, ''); assert.equal(result.digitableLine, '');
  const onlyLine = payment(); onlyLine.attributes.boleto.link = null;
  assert.equal((await createIpagBoletoAdapter({ ...config, fetchImpl: async () => json(onlyLine) }).emit(input)).status, 'pending');
});

test('erros HTTP e transporte são sanitizados, classificados e nunca repetem o POST', async () => {
  for (const [status, code, mayHaveSucceeded] of [[401, 'IPAG_BOLETO_AUTH_FAILED', false], [403, 'IPAG_BOLETO_AUTH_FAILED', false], [406, 'IPAG_BOLETO_REJECTED', false], [429, 'IPAG_BOLETO_CONNECTION_FAILED', true], [500, 'IPAG_BOLETO_CONNECTION_FAILED', true], [302, 'IPAG_BOLETO_CONNECTION_FAILED', true]]) {
    let calls = 0; const adapter = createIpagBoletoAdapter({ ...config, fetchImpl: async () => { calls++; return new Response('PRIVATE upstream body', { status }); } });
    await assert.rejects(adapter.emit(input), errorIs(code, mayHaveSucceeded)); assert.equal(calls, 1);
  }
  let calls = 0;
  const adapter = createIpagBoletoAdapter({ ...config, fetchImpl: async () => { calls++; throw Object.assign(Error('PRIVATE cause'), { code: 'IPAG_BOLETO_REJECTED', requestMayHaveSucceeded: false }); } });
  await assert.rejects(adapter.emit(input), errorIs('IPAG_BOLETO_CONNECTION_FAILED', true)); assert.equal(calls, 1);
  const redirected = { ...json(payment()), status: 200, redirected: true };
  await assert.rejects(createIpagBoletoAdapter({ ...config, fetchImpl: async () => redirected }).emit(input), errorIs('IPAG_BOLETO_INVALID_RESPONSE', true));
});

test('timeout global cobre fetch pendente e leitura de corpo pendente sem repetição', async () => {
  for (const stalled of [async () => new Promise(() => {}), async () => new Response(new ReadableStream({ start() {} }), { headers: { 'content-type': 'application/json' } })]) {
    let calls = 0; const adapter = createIpagBoletoAdapter({ ...config, timeoutMs: 15, fetchImpl: async () => { calls++; return stalled(); } });
    const start = Date.now(); await assert.rejects(adapter.emit(input), errorIs('IPAG_BOLETO_TIMEOUT', true));
    assert.equal(calls, 1); assert.ok(Date.now() - start < 2000);
  }
});

test('corpo inválido e limite de 256 KiB deixam o resultado incerto sem expor conteúdo', async () => {
  const responses = [new Response('PRIVATE', { headers: { 'content-type': 'text/html' } }), new Response('PRIVATE', { headers: { 'content-type': 'application/json' } }), json(payment(), { headers: { 'content-type': 'application/json', 'content-length': String(256 * 1024 + 1) } }), new Response('x'.repeat(256 * 1024 + 1), { headers: { 'content-type': 'application/json' } })];
  for (const response of responses) {
    await assert.rejects(createIpagBoletoAdapter({ ...config, fetchImpl: async () => response }).emit(input), errorIs('IPAG_BOLETO_INVALID_RESPONSE', true));
  }
});

test('versão privada muda com credenciais, callback ou ambiente e não revela valores', () => {
  const original = createConfiguredIpagBoletoAdapter({ env });
  assert.equal(original.configVersion, createConfiguredIpagBoletoAdapter({ env }).configVersion);
  for (const changed of [{ ...env, PIRIA_IPAG_BILLING_API_KEY: 'other-dummy-secret' }, { ...env, PIRIA_IPAG_BOLETO_CALLBACK_URL: 'https://portal.piritur.com.br/another' }, { ...env, PIRIA_IPAG_BILLING_ENVIRONMENT: 'production' }, { ...env, PIRIA_IPAG_BOLETO_LIVE_ENABLED: 'true' }]) {
    assert.notEqual(original.configVersion, createConfiguredIpagBoletoAdapter({ env: changed }).configVersion);
  }
  assert.doesNotMatch(JSON.stringify(original), /dummy-platform|configVersion/);
});
