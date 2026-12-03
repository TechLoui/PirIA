import test from 'node:test';
import assert from 'node:assert/strict';
import { createHmac, randomBytes } from 'node:crypto';
import express from 'express';
import { createIpagBoletoAdapter } from '../src/nagabot/adapters/ipag-boleto.js';
import { createPlatformBoletoReconciliationService, createIpagBoletoCallbackRouter } from '../src/nagabot/boleto-reconciliation.js';
import { createMemoryRepository, createFirestoreRepository } from '../src/nagabot/repository.js';
import { createPlatformBoletoService } from '../src/nagabot/boletos.js';
import { createTenantCrmService } from '../src/nagabot/crm.js';
import { createVault } from '../src/nagabot/vault.js';

const reference = '0123456789abcdef', externalId = '12345', signatureKey = 'dummy-callback-private-key';
const config = { apiId: 'dummy-platform', apiKey: 'dummy-secret', environment: 'production' };
const input = { reference, externalId, amountCents: 6000, dueDate: '2026-12-10' };
const remoteBody = (patch = {}) => ({ resource: 'transactions', id: Number(externalId), attributes: { order_id: reference, amount: 60, method: 'boletopsp', status: { code: 8 }, captured_amount: 60, updated_at: '2026-12-03 12:00:00', boleto: { due_date: input.dueDate, link: 'https://api.ipag.com.br/boleto?t=123456789abcdef0123456789abcdef0' }, customer: { cpf_cnpj: 'PRIVATE' }, merchant: { api_key: 'PRIVATE' }, ...patch } });
const response = data => new Response(JSON.stringify(data), { headers: { 'content-type': 'application/json' } });
const callback = (ref = reference, extra = {}) => { const rawBody = Buffer.from(JSON.stringify({ resource: 'transactions', id: Number(externalId), attributes: { order_id: ref, status: { code: 8 }, customer: { cpf_cnpj: 'PRIVATE' }, ...extra } })); return { rawBody, event: 'TransactionCallback', signature: createHmac('sha256', signatureKey).update(rawBody).digest('hex') }; };
const copy = value => value == null ? value : structuredClone(value);

// A transactional Firestore contract double, not a real project or financial account.
function firestore() {
  const records = new Map(), queries = []; let queue = Promise.resolve();
  const snapshot = path => ({ id: path.split('/').at(-1), exists: records.has(path), data: () => copy(records.get(path)) });
  const doc = path => ({ path, id: path.split('/').at(-1), collection: name => collection(path + '/' + name), get: async () => snapshot(path), create: async value => { assert.equal(records.has(path), false); records.set(path, copy(value)); } });
  const collection = (path, limit = Infinity, filter) => ({ doc: id => doc(path + '/' + id), limit: n => collection(path, n, filter), where: (field, op, value) => { assert.equal(op, '=='); return collection(path, limit, { field, value }); },
    async get() { queries.push({ path, limit, filter }); const docs = [...records.keys()].filter(key => key.startsWith(path + '/') && key.split('/').length === path.split('/').length + 1 && (!filter || records.get(key)[filter.field] === filter.value)).slice(0, limit).map(snapshot); return { docs, size: docs.length }; } });
  const db = { projectId: 'unit-test-no-network', collection, runTransaction(work) { const result = queue.then(async () => { const writes = [], value = await work({ get: ref => ref.get(), set: (ref, data) => writes.push([ref.path, copy(data)]) }); writes.forEach(([path, data]) => records.set(path, data)); return value; }); queue = result.catch(() => {}); return result; } };
  return { db, records, queries, repository: createFirestoreRepository(db) };
}

async function fixture({ repository = createMemoryRepository(), environment = 'production', consult, uncertain = false } = {}) {
  let at = Date.parse('2026-12-03T12:00:00.000Z'), calls = 0, emits = 0;
  const vault = createVault({ masterKey: randomBytes(32) });
  await repository.createTenant({ id: 'company', name: 'Empresa Fictícia', status: 'active' });
  await repository.putUser('root', { uid: 'root', status: 'active', platformRole: 'superadmin', memberships: {} });
  await repository.putUser('operator', { uid: 'operator', status: 'active', platformRole: 'tenant', memberships: { company: 'admin' } });
  const crm = createTenantCrmService({ repository, vault, now: () => at });
  await crm.saveAdmin('root', 'company', { personType: 'pf', legalName: 'Pagador Fictício', document: '52998224725', email: 'ficticio@example.test', phone: '5562999999999', billingAddress: { street: 'Rua Fictícia', number: '1', district: 'Centro', city: 'Pirenópolis', state: 'GO', zipcode: '72980000', complement: '' } });
  const adapter = { configured: true, environment, issuanceAvailable: true, liveEnabled: false, configVersion: 'dummy', emit: async request => { emits++; if (uncertain) throw Error('PRIVATE'); return { ...request, externalId, status: 'pending', provider: 'ipag', environment, paymentUrl: '', digitableLine: '', barcode: '' }; }, consult: async request => { calls++; return consult ? consult(request) : { ...request, externalId, status: 'paid', statusCode: 8, capturedAmountCents: request.amountCents, providerUpdatedAt: '2026-12-03 12:00:00', provider: 'ipag', environment, paymentUrl: '', digitableLine: '', barcode: '' }; } };
  const reconciliation = createPlatformBoletoReconciliationService({ repository, adapter, signatureKey, now: () => at });
  const service = createPlatformBoletoService({ repository, vault, adapter, reconciliation, now: () => at });
  const { preview } = await service.previewAdmin('root', 'company', { period: '2026-12', amountCents: 6000, dueDate: input.dueDate, description: 'Mensalidade fictícia' });
  await service.issueAdmin('root', 'company', preview.id, { confirm: true });
  const saved = await repository.getPlatformBoleto(preview.id);
  return { repository, adapter, reconciliation, service, id: preview.id, reference: saved.reference, calls: () => calls, emits: () => emits, now: () => at, advance: ms => { at += ms; } };
}

test('consulta usa um GET documentado e identidade completa, sem emitir, capturar ou cancelar', async () => {
  let calls = 0;
  const adapter = createIpagBoletoAdapter({ ...config, liveEnabled: false, fetchImpl: async (url, options) => {
    calls++; assert.equal(url, 'https://api.ipag.com.br/service/consult?id=12345'); assert.equal(options.method, 'GET'); assert.equal(options.body, undefined);
    assert.equal(options.headers.Authorization, 'Basic ' + Buffer.from(config.apiId + ':' + config.apiKey).toString('base64')); assert.equal(options.headers['x-api-version'], '2'); assert.equal(options.redirect, 'error'); return response(remoteBody());
  } });
  assert.equal(calls, 0); const result = await adapter.consult(input);
  assert.equal(calls, 1); assert.equal(result.status, 'paid'); assert.equal(result.paymentConfirmed, true); assert.equal(result.capturedAmountCents, 6000); assert.doesNotMatch(JSON.stringify(result), /PRIVATE/);
});

test('resultado incerto consulta somente order_id e não repete o POST', async () => {
  let url;
  const adapter = createIpagBoletoAdapter({ ...config, fetchImpl: async value => { url = value; return response(remoteBody()); } });
  await adapter.consult({ ...input, externalId: '' }); assert.equal(url, 'https://api.ipag.com.br/service/consult?order_id=0123456789abcdef');
  const f = await fixture({ uncertain: true }); assert.equal((await f.repository.getPlatformBoleto(f.id)).status, 'needs_reconciliation');
  await f.reconciliation.syncAdmin('root', 'company', f.id); assert.equal(f.calls(), 1); assert.equal(f.emits(), 1); assert.equal((await f.repository.getPlatformBoleto(f.id)).status, 'paid');
});

test('consulta confere referência, ID, valor, vencimento e valor capturado antes da baixa', async () => {
  for (const patch of [{ order_id: 'different' }, { amount: 61 }, { boleto: { due_date: '2026-12-11' } }, { method: 'pix' }]) {
    const adapter = createIpagBoletoAdapter({ ...config, fetchImpl: async () => response(remoteBody(patch)) });
    await assert.rejects(adapter.consult(input), { code: 'IPAG_BOLETO_CONSULT_FAILED' });
  }
  for (const captured_amount of [0, 30, 59.99]) {
    const result = await createIpagBoletoAdapter({ ...config, fetchImpl: async () => response(remoteBody({ captured_amount })) }).consult(input);
    assert.equal(result.status, 'requires_review'); assert.equal(result.paymentConfirmed, false);
  }
  const result = await createIpagBoletoAdapter({ ...config, environment: 'sandbox', fetchImpl: async () => response(remoteBody({ boleto: { due_date: input.dueDate } })) }).consult(input);
  assert.equal(result.status, 'paid'); assert.equal(result.paymentConfirmed, false);
});

test('códigos de cancelamento, recusa e disputa são distintos e não viram recebimento', async () => {
  for (const [code, status] of [[1, 'pending'], [2, 'pending'], [3, 'cancelled'], [4, 'requires_review'], [6, 'requires_review'], [7, 'failed'], [9, 'disputed'], [10, 'disputed'], [20, 'requires_review']]) {
    const result = await createIpagBoletoAdapter({ ...config, fetchImpl: async () => response(remoteBody({ status: { code } })) }).consult(input);
    assert.equal(result.status, status); assert.equal(result.paymentConfirmed, false);
  }
});

test('erros de consulta não vazam respostas nem fazem retry; prazo inclui leitura', async () => {
  for (const status of [401, 403, 404, 429, 500]) {
    let calls = 0; const adapter = createIpagBoletoAdapter({ ...config, fetchImpl: async () => { calls++; return new Response('PRIVATE', { status }); } });
    await assert.rejects(adapter.consult(input), error => !String(error).includes('PRIVATE')); assert.equal(calls, 1);
  }
  const adapter = createIpagBoletoAdapter({ ...config, timeoutMs: 10, fetchImpl: async () => new Response(new ReadableStream({ start() {} }), { headers: { 'content-type': 'application/json' } }) });
  await assert.rejects(adapter.consult(input), { code: 'IPAG_BOLETO_CONSULT_TIMEOUT' });
});

test('assinatura HMAC do corpo exato é exigida antes de qualquer lookup ou GET', async () => {
  const f = await fixture(), valid = callback(f.reference);
  for (const patch of [{ signature: '0'.repeat(64) }, { event: 'TransactionCreated' }, { rawBody: Buffer.from(valid.rawBody.toString() + ' ') }, { rawBody: Buffer.alloc(256 * 1024 + 1) }]) await assert.rejects(f.reconciliation.callback({ ...valid, ...patch }), { code: 'ipag_callback_invalid' });
  assert.equal(f.calls(), 0); assert.equal((await f.repository.getPlatformBoleto(f.id)).status, 'pending');
});

test('callback válido consulta o estado atual e repetição idêntica não faz nova rede', async () => {
  const f = await fixture(), payload = callback(f.reference, { status: { code: 2 } });
  assert.deepEqual(await f.reconciliation.callback(payload), { accepted: true, duplicate: false });
  assert.deepEqual(await f.reconciliation.callback(payload), { accepted: true, duplicate: true });
  assert.equal(f.calls(), 1); assert.equal(f.emits(), 1);
  const value = await f.repository.getPlatformBoleto(f.id); assert.equal(value.status, 'paid'); assert.equal(value.reconciliation.paymentConfirmed, true);
  assert.ok(!JSON.stringify(value).includes('PRIVATE')); assert.equal(value.reconciliation.source, 'callback');
  const listing = await f.service.listAdmin('root'); assert.equal(listing.summary.paid, 1); assert.equal(listing.boletos[0].paymentConfirmed, true); assert.equal(listing.boletos[0].reconciliation.lastCallbackHash, undefined);
});

test('callback de referência desconhecida é ignorado; ID de outro boleto não altera estado', async () => {
  const f = await fixture(); assert.deepEqual(await f.reconciliation.callback(callback()), { accepted: true, ignored: true }); assert.equal(f.calls(), 0);
  const wrong = callback(f.reference); const body = JSON.parse(wrong.rawBody); body.id = 54321; wrong.rawBody = Buffer.from(JSON.stringify(body)); wrong.signature = createHmac('sha256', signatureKey).update(wrong.rawBody).digest('hex');
  await assert.rejects(f.reconciliation.callback(wrong), { code: 'boleto_reconciliation_mismatch' }); assert.equal(f.calls(), 0);
});

test('admin persistido, vínculo ao cliente e cooldown são conferidos; sandbox nunca é receita', async () => {
  const f = await fixture({ environment: 'sandbox' });
  for (const actor of ['operator', { uid: 'operator', platformRole: 'superadmin' }]) await assert.rejects(f.reconciliation.syncAdmin(actor, 'company', f.id), { status: 403 });
  await assert.rejects(f.reconciliation.syncAdmin('root', 'other', f.id), { code: 'boleto_not_found' });
  const synced = await f.reconciliation.syncAdmin('root', 'company', f.id); assert.equal(synced.status, 'paid'); assert.equal(synced.paymentConfirmed, false);
  await assert.rejects(f.reconciliation.syncAdmin('root', 'company', f.id), { code: 'boleto_reconciliation_cooldown' }); assert.equal(f.calls(), 1); assert.equal((await f.service.listAdmin('root')).summary.paid, 0);
  await f.repository.putUser('root', { status: 'inactive', platformRole: 'superadmin', memberships: {} }); f.advance(61_000);
  await assert.rejects(f.reconciliation.syncAdmin('root', 'company', f.id), { status: 403 });
});

test('concorrência entre instâncias e reinício Firestore preservam pagamento e reserva de emissão', async () => {
  const db = firestore(); let resolve; const remote = new Promise(done => { resolve = done; });
  const f = await fixture({ repository: db.repository, consult: async request => { await remote; return { ...request, externalId, status: 'paid', statusCode: 8, capturedAmountCents: 6000, providerUpdatedAt: '2026-12-03 12:00:00', provider: 'ipag', environment: 'production' }; } });
  const first = f.reconciliation.syncAdmin('root', 'company', f.id); await new Promise(done => setImmediate(done));
  const second = createPlatformBoletoReconciliationService({ repository: createFirestoreRepository(db.db), adapter: f.adapter, signatureKey, now: f.now });
  await assert.rejects(second.syncAdmin('root', 'company', f.id), { code: 'boleto_reconciliation_in_progress' }); resolve(); await first;
  const restarted = createFirestoreRepository(db.db), saved = await restarted.getPlatformBoleto(f.id); assert.equal(saved.status, 'paid'); assert.equal(saved.reconciliation.paymentConfirmed, true); assert.equal(f.calls(), 1);
  assert.equal((await restarted.findPlatformBoletoByReference(f.reference, 'production')).id, f.id); assert.ok(db.queries.some(query => query.filter?.field === 'reference' && query.limit === 3));
  await assert.rejects(restarted.updatePlatformBoleto(f.id, current => ({ ...current, reference: 'fedcba9876543210' })), { code: 'IDENTITY_MISMATCH' });
  await assert.rejects(restarted.updatePlatformBoleto(f.id, current => ({ ...current, status: 'draft' })), { code: 'IDENTITY_MISMATCH' });
});

test('falha de rede mantém estado, libera lock e mantém cooldown sem emitir novamente', async () => {
  const f = await fixture({ consult: async () => { throw Error('PRIVATE'); } });
  await assert.rejects(f.reconciliation.syncAdmin('root', 'company', f.id), error => error.code === 'boleto_reconciliation_failed' && !String(error).includes('PRIVATE'));
  const saved = await f.repository.getPlatformBoleto(f.id); assert.equal(saved.status, 'pending'); assert.equal(saved.reconciliationAttempt.token, '');
  await assert.rejects(f.reconciliation.syncAdmin('root', 'company', f.id), { code: 'boleto_reconciliation_cooldown' }); assert.equal(f.calls(), 1); assert.equal(f.emits(), 1);
});

test('revogação do administrador durante o GET impede aplicar o resultado', async () => {
  let release; const barrier = new Promise(resolve => { release = resolve; });
  const f = await fixture({ consult: async request => { await barrier; return { ...request, externalId, status: 'paid', statusCode: 8, capturedAmountCents: 6000, providerUpdatedAt: '2026-12-03 12:00:00', provider: 'ipag', environment: 'production' }; } });
  const pending = f.reconciliation.syncAdmin('root', 'company', f.id); await new Promise(resolve => setImmediate(resolve));
  await f.repository.putUser('root', { status: 'inactive', platformRole: 'superadmin', memberships: {} }); release();
  await assert.rejects(pending, { code: 'access_denied' });
  const value = await f.repository.getPlatformBoleto(f.id); assert.equal(value.status, 'pending'); assert.equal(value.reconciliationAttempt.token, '');
});

test('data da primeira confirmação é estável; observações atrasadas não desfazem pagamento', async () => {
  let status = 'paid', statusCode = 8, providerUpdatedAt = '2026-12-03 12:00:00';
  const f = await fixture({ consult: request => ({ ...request, externalId, status, statusCode, capturedAmountCents: status === 'paid' ? 6000 : 0, providerUpdatedAt, provider: 'ipag', environment: 'production' }) });
  const first = await f.reconciliation.syncAdmin('root', 'company', f.id); const firstAt = first.reconciliation.firstPaymentConfirmedAt;
  f.advance(61_000); await f.reconciliation.syncAdmin('root', 'company', f.id);
  assert.equal((await f.repository.getPlatformBoleto(f.id)).reconciliation.firstPaymentConfirmedAt, firstAt);
  f.advance(61_000); status = 'pending'; statusCode = 2; providerUpdatedAt = '2026-12-03 11:00:00'; await f.reconciliation.syncAdmin('root', 'company', f.id);
  assert.equal((await f.repository.getPlatformBoleto(f.id)).status, 'paid');
  f.advance(61_000); status = 'disputed'; statusCode = 9; providerUpdatedAt = '2026-12-03 13:00:00'; await f.reconciliation.syncAdmin('root', 'company', f.id);
  const saved = await f.repository.getPlatformBoleto(f.id); assert.equal(saved.status, 'disputed'); assert.equal(saved.reconciliation.paymentConfirmed, false); assert.equal(saved.reconciliation.firstPaymentConfirmedAt, firstAt);
});

test('rota de callback valida raw JSON sem sessão/Origin e retorna 200 só após persistir', async t => {
  const f = await fixture(), app = express(); app.use('/callback', createIpagBoletoCallbackRouter({ service: f.reconciliation }));
  app.use((error, _req, res, _next) => res.status(error.status || 500).json({ code: error.code || 'FAILED' }));
  const server = app.listen(0, '127.0.0.1'); await new Promise(resolve => server.once('listening', resolve)); t.after(() => new Promise(resolve => server.close(resolve)));
  const url = `http://127.0.0.1:${server.address().port}/callback`, payload = callback(f.reference);
  const rejected = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json', 'x-ipag-event': payload.event }, body: payload.rawBody }); assert.equal(rejected.status, 400); await rejected.text();
  const accepted = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json', 'x-ipag-event': payload.event, 'x-ipag-signature': payload.signature }, body: payload.rawBody });
  assert.equal(accepted.status, 200); assert.deepEqual(await accepted.json(), { accepted: true, duplicate: false }); assert.equal((await f.repository.getPlatformBoleto(f.id)).status, 'paid'); assert.equal(f.calls(), 1);
});
