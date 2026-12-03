import test from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { createMemoryRepository, createFirestoreRepository } from '../src/nagabot/repository.js';
import { createVault } from '../src/nagabot/vault.js';
import { createTenantCrmService } from '../src/nagabot/crm.js';
import { createPlatformBoletoService } from '../src/nagabot/boletos.js';
import { createNagabotApp } from '../src/nagabot/app.js';

const copy = value => value == null ? value : structuredClone(value);
const terms = { period: '2026-12', amountCents: 12345, dueDate: '2026-12-10', description: 'Mensalidade PiriTour' };
const address = { street: 'Rua Privada', number: '123', district: 'Centro', city: 'Pirenópolis', state: 'GO', zipcode: '72980000', complement: '' };
const remote = request => ({ externalId: '123456', ...request, provider: 'ipag', environment: 'sandbox', status: 'pending', paymentUrl: 'https://sandbox.ipag.com.br/boleto?t=abcdefghijklmnop', digitableLine: '1'.repeat(47), barcode: '', customer: { document: 'must-not-be-persisted' }, extra: 'must-not-be-persisted' });

function firestore() {
  const records = new Map(), paths = [];
  let queue = Promise.resolve(), failWrites = false;
  const snapshot = path => ({ id: path.split('/').at(-1), exists: records.has(path), data: () => copy(records.get(path)) });
  const document = path => ({ path, id: path.split('/').at(-1), collection: name => collection(`${path}/${name}`),
    get: async () => { paths.push(path); return snapshot(path); },
    create: async value => { if (failWrites) throw Error('private storage failure'); if (records.has(path)) throw Object.assign(Error('exists'), { code: 6 }); records.set(path, copy(value)); },
  });
  const collection = (path, max = Infinity, filter) => ({ doc: id => document(`${path}/${id}`), limit: n => collection(path, n, filter),
    where: (field, op, value) => { assert.equal(op, '=='); return collection(path, max, { field, value }); },
    async get() { paths.push(path); const docs = [...records.keys()].filter(key => key.startsWith(path + '/') && key.split('/').length === path.split('/').length + 1).filter(key => !filter || records.get(key)[filter.field] === filter.value).slice(0, max).map(snapshot); return { docs, size: docs.length }; },
  });
  const db = { projectId: 'unit-test-no-network', collection, runTransaction(work) {
    const next = queue.then(async () => { if (failWrites) throw Error('private storage failure'); const writes = [], result = await work({ get: ref => ref.get(), set: (ref, value) => writes.push([ref.path, copy(value)]) }); if (failWrites) throw Error('private storage failure'); for (const [path, value] of writes) { paths.push(path); records.set(path, value); } return result; }); queue = next.catch(() => {}); return next;
  } };
  return { records, paths, db, repository: createFirestoreRepository(db), setOutage: value => { failWrites = value; } };
}

async function fixture({ repository = createMemoryRepository(), personType = 'pf', emit = request => remote(request), adapterOptions = {} } = {}) {
  let at = Date.parse('2026-12-03T12:00:00.000Z');
  const audit = [], opens = [], requests = [], innerVault = createVault({ masterKey: randomBytes(32) });
  const vault = { seal: (...args) => innerVault.seal(...args), open: (wire, context) => { opens.push(copy(context)); return innerVault.open(wire, context); } };
  const append = repository.appendAudit.bind(repository);
  repository.appendAudit = async value => { audit.push(copy(value)); await append(value); };
  await repository.createTenant({ id: 'a', name: 'Empresa A', status: 'active' });
  await repository.createTenant({ id: 'b', name: 'Empresa B', status: 'active' });
  await repository.putUser('root', { platformRole: 'superadmin', status: 'active', memberships: {} });
  await repository.putUser('operator', { platformRole: 'tenant', status: 'active', memberships: { a: 'admin' } });
  const crm = createTenantCrmService({ repository, vault, now: () => at });
  const document = personType === 'pf' ? '52998224725' : '11222333000181';
  await crm.saveAdmin('root', 'a', { personType, legalName: 'Nome privado do pagador', document, email: 'privado@example.test', phone: '5562999999999', billingAddress: address });
  const adapter = { configured: true, environment: 'sandbox', issuanceAvailable: true, liveEnabled: false, configVersion: 'fake-test-config', ...adapterOptions, emit: async request => { requests.push(copy(request)); return emit(request); } };
  const makeService = (repo = repository, configured = adapter) => createPlatformBoletoService({ repository: repo, vault, adapter: configured, now: () => at });
  return { repository, vault, crm, adapter, service: makeService(), makeService, audit, opens, requests, document, now: () => at, setTime: value => { at = Date.parse(value); }, advance: ms => { at += ms; } };
}

test('PF/PJ previews use the saved encrypted CRM, show masks, and perform no provider I/O', async () => {
  for (const personType of ['pf', 'pj']) {
    const f = await fixture({ personType });
    assert.deepEqual((await f.service.listAdmin('root')).boletos, []);
    const result = await f.service.previewAdmin('root', 'a', terms), saved = await f.repository.getPlatformBoleto(result.preview.id);
    assert.equal(result.preview.customer.documentMasked, personType === 'pf' ? '***.***.***-25' : '**.***.***/****-81');
    assert.equal(result.preview.customer.phone, '62999999999'); assert.deepEqual(result.preview.customer.address, address);
    assert.equal(f.requests.length, 0);
    assert.ok(f.opens.some(context => context.tenantId === 'a' && context.provider === 'crm-document' && context.kind === 'payments' && context.environment === 'sandbox' && context.version));
    assert.ok(!JSON.stringify(result).includes(f.document));
    for (const secret of [f.document, 'privado@example.test', 'Rua Privada', 'Nome privado']) assert.ok(!JSON.stringify(saved).includes(secret));
    const customer = f.vault.open(saved.sealedCustomer, { tenantId: 'a', kind: 'payments', provider: 'crm-boleto', environment: 'sandbox', version: saved.customerVersion });
    assert.equal(customer.document, f.document);
    assert.throws(() => f.vault.open(saved.sealedCustomer, { tenantId: 'b', kind: 'payments', provider: 'crm-boleto', environment: 'sandbox', version: saved.customerVersion }));
    assert.ok(f.audit.every(value => !JSON.stringify(value).includes(f.document) && !JSON.stringify(value).includes('privado')));
    const listed = await f.service.listAdmin('root'); assert.equal(listed.boletos.length, 1); assert.equal(listed.boletos[0].paymentConfirmed, false); assert.equal(listed.boletos[0].customer, undefined);
  }
});

test('previews reject customer overrides and invalid dates/amounts; the calendar uses São Paulo', async () => {
  const f = await fixture();
  for (const patch of [{ customer: { document: 'bad' } }, { tenantId: 'b' }, { period: '2026-13' }, { amountCents: 0 }, { amountCents: 0.01 }, { amountCents: 100_000_001 }, { dueDate: '2026-02-30' }, { dueDate: '2026-12-02' }, { dueDate: '2027-06-02' }, { description: 'x'.repeat(161) }, { description: '\u0000' }]) await assert.rejects(f.service.previewAdmin('root', 'a', { ...terms, ...patch }), { status: 422 });
  f.setTime('2026-12-04T01:00:00.000Z');
  assert.equal((await f.service.previewAdmin('root', 'a', { ...terms, dueDate: '2026-12-03' })).preview.dueDate, '2026-12-03');
  assert.equal(f.requests.length, 0);
  await f.crm.saveAdmin('root', 'a', { billingAddress: null });
  await assert.rejects(f.service.previewAdmin('root', 'a', terms), { code: 'boleto_customer_incomplete' });
  await f.crm.saveAdmin('root', 'a', { billingAddress: address, legalName: 'n'.repeat(81) });
  await assert.rejects(f.service.previewAdmin('root', 'a', terms), { code: 'boleto_customer_incomplete' });
  await f.crm.saveAdmin('root', 'a', { legalName: 'Empresa', personType: 'pj', document: '12ABC34501DE35' });
  await assert.rejects(f.service.previewAdmin('root', 'a', terms), { code: 'boleto_document_unsupported' });
});

test('issuance requires explicit confirmation, current persisted superadmin, fresh CRM and configuration', async () => {
  const f = await fixture(), { preview } = await f.service.previewAdmin('root', 'a', terms);
  for (const body of [{}, { confirm: false }, { confirm: 'true' }, { confirm: true, customer: {} }]) await assert.rejects(f.service.issueAdmin('root', 'a', preview.id, body), { code: 'boleto_confirmation_required' });
  for (const actor of ['operator', { uid: 'operator', platformRole: 'superadmin' }]) {
    await assert.rejects(f.service.listAdmin(actor), { status: 403 });
    await assert.rejects(f.service.previewAdmin(actor, 'a', terms), { status: 403 });
    await assert.rejects(f.service.issueAdmin(actor, 'a', preview.id, { confirm: true }), { status: 403 });
  }
  await assert.rejects(f.service.issueAdmin('root', 'b', preview.id, { confirm: true }), { code: 'boleto_preview_not_found' });
  f.advance(15 * 60_000);
  await assert.rejects(f.service.issueAdmin('root', 'a', preview.id, { confirm: true }), { code: 'boleto_preview_expired' });
  const changed = (await f.service.previewAdmin('root', 'a', terms)).preview;
  await f.crm.saveAdmin('root', 'a', { notes: 'Cadastro revisado' });
  await assert.rejects(f.service.issueAdmin('root', 'a', changed.id, { confirm: true }), { code: 'boleto_preview_changed' });
  const config = (await f.service.previewAdmin('root', 'a', terms)).preview;
  f.adapter.configVersion = 'changed-secret-or-callback';
  await assert.rejects(f.service.issueAdmin('root', 'a', config.id, { confirm: true }), { code: 'boleto_preview_changed' });
  assert.equal(f.requests.length, 0);
});

test('CRM and role changes between preflight and reservation are checked in the transaction', async () => {
  const f = await fixture(), reservation = f.repository.reservePlatformBoleto.bind(f.repository);
  const first = (await f.service.previewAdmin('root', 'a', terms)).preview;
  f.repository.reservePlatformBoleto = async (...args) => { await f.crm.saveAdmin('root', 'a', { email: 'edited@example.test' }); return reservation(...args); };
  await assert.rejects(f.service.issueAdmin('root', 'a', first.id, { confirm: true }), { code: 'boleto_preview_changed' });
  const second = (await f.service.previewAdmin('root', 'a', terms)).preview;
  f.repository.reservePlatformBoleto = async (...args) => { await f.repository.putUser('root', { platformRole: 'tenant', status: 'active' }); return reservation(...args); };
  await assert.rejects(f.service.issueAdmin('root', 'a', second.id, { confirm: true }), { status: 403 });
  assert.equal(f.requests.length, 0);
});

test('only one concurrent POST is possible for a tenant/period/environment, across service instances', async () => {
  for (const repository of [createMemoryRepository(), firestore().repository]) {
    let release;
    const pending = new Promise(resolve => { release = resolve; });
    const f = await fixture({ repository, emit: async request => { await pending; return remote(request); } });
    const a = (await f.service.previewAdmin('root', 'a', terms)).preview, b = (await f.service.previewAdmin('root', 'a', terms)).preview;
    const one = f.service.issueAdmin('root', 'a', a.id, { confirm: true });
    await new Promise(resolve => setImmediate(resolve));
    const two = await f.makeService().issueAdmin('root', 'a', b.id, { confirm: true });
    assert.equal(two.id, a.id); assert.equal(two.status, 'issuing'); assert.equal(f.requests.length, 1);
    release(); const issued = await one;
    assert.equal(issued.status, 'pending'); assert.equal(issued.paymentConfirmed, false); assert.match(issued.reference, /^[a-f0-9]{16}$/);
    assert.equal((await f.service.issueAdmin('root', 'a', a.id, { confirm: true })).id, issued.id);
    assert.equal((await f.service.issueAdmin('root', 'a', b.id, { confirm: true })).id, issued.id);
    assert.equal(f.requests.length, 1); assert.equal(f.requests[0].customer.document, f.document); assert.equal(f.requests[0].reference, issued.reference);
    assert.deepEqual(await repository.listPlatformBillingEvents(), []);
    assert.equal((await repository.getTenantCrm('a')).partnerStatus, 'inactive');
    assert.ok(!JSON.stringify(await repository.getPlatformBoleto(issued.id)).includes('must-not-be-persisted'));
    assert.equal((await f.service.listAdmin('root')).summary.paid, 0);
  }
});

test('timeouts, transport errors and malformed responses persist uncertainty and never retry', async () => {
  for (const emit of [() => { throw Object.assign(Error('private CPF/provider body'), { code: 'IPAG_BOLETO_TIMEOUT', requestMayHaveSucceeded: true }); }, () => { throw Error('private transport error'); }, request => ({ ...remote(request), amountCents: 1 }), request => ({ ...remote(request), paymentUrl: 'https://evil.test/?cpf=52998224725' })]) {
    const f = await fixture({ emit }), preview = (await f.service.previewAdmin('root', 'a', terms)).preview;
    const result = await f.service.issueAdmin('root', 'a', preview.id, { confirm: true });
    assert.equal(result.status, 'needs_reconciliation'); assert.equal(result.lastErrorCode, 'boleto_reconciliation_required'); assert.equal(result.paymentUrl, '');
    const newPreview = (await f.service.previewAdmin('root', 'a', terms)).preview;
    assert.equal((await f.makeService().issueAdmin('root', 'a', newPreview.id, { confirm: true })).id, preview.id);
    assert.equal(f.requests.length, 1); assert.deepEqual(await f.repository.listPlatformBillingEvents(), []);
    assert.ok(!JSON.stringify(await f.service.listAdmin('root')).includes('private'));
  }
});

test('unconfigured issuance and definite provider rejections leave safe drafts without leaking errors', async () => {
  const f = await fixture({ adapterOptions: { issuanceAvailable: false, issuanceBlockedReason: 'callback_not_configured' } });
  const preview = (await f.service.previewAdmin('root', 'a', terms)).preview;
  await assert.rejects(f.service.issueAdmin('root', 'a', preview.id, { confirm: true }), { code: 'boleto_provider_unavailable', status: 422 });
  assert.equal(f.requests.length, 0); assert.equal((await f.repository.getPlatformBoleto(preview.id)).status, 'draft');
  assert.match((await f.service.listAdmin('root')).provider.disabledReason, /callback/);
  const rejected = await fixture({ emit: () => { throw Object.assign(Error('secret provider body'), { code: 'IPAG_BOLETO_REJECTED', requestMayHaveSucceeded: false }); } });
  const draft = (await rejected.service.previewAdmin('root', 'a', terms)).preview;
  await assert.rejects(rejected.service.issueAdmin('root', 'a', draft.id, { confirm: true }), error => error.code === 'boleto_issue_rejected' && error.status === 422 && !error.message.includes('secret'));
  assert.equal((await rejected.repository.getPlatformBoleto(draft.id)).status, 'draft');
  rejected.adapter.emit = async request => { rejected.requests.push(copy(request)); return remote(request); };
  assert.equal((await rejected.service.issueAdmin('root', 'a', draft.id, { confirm: true })).status, 'pending');
  assert.equal(rejected.requests.length, 2); assert.equal(rejected.requests[0].reference, rejected.requests[1].reference);
});

test('Firestore reservations survive repository restart; write outages fail closed before and after POST', async () => {
  const wire = firestore(), f = await fixture({ repository: wire.repository });
  const preview = (await f.service.previewAdmin('root', 'a', terms)).preview;
  wire.setOutage(true);
  await assert.rejects(f.service.issueAdmin('root', 'a', preview.id, { confirm: true }), { code: 'boleto_storage_unavailable' }); assert.equal(f.requests.length, 0);
  wire.setOutage(false);
  f.adapter.emit = async request => { f.requests.push(copy(request)); wire.setOutage(true); return remote(request); };
  await assert.rejects(f.service.issueAdmin('root', 'a', preview.id, { confirm: true }), { code: 'boleto_reconciliation_required' });
  wire.setOutage(false);
  const restartedRepository = createFirestoreRepository(wire.db), restarted = f.makeService(restartedRepository);
  assert.equal((await restarted.listAdmin('root')).boletos[0].status, 'issuing');
  assert.equal((await restarted.issueAdmin('root', 'a', preview.id, { confirm: true })).status, 'issuing');
  const duplicate = (await restarted.previewAdmin('root', 'a', terms)).preview;
  assert.equal((await restarted.issueAdmin('root', 'a', duplicate.id, { confirm: true })).id, preview.id); assert.equal(f.requests.length, 1);
  assert.ok(wire.paths.every(path => path.startsWith('nagabot/main/')));
  assert.ok([...wire.records.keys()].some(path => path.startsWith('nagabot/main/platformBoletoBindings/')));
  assert.ok(wire.records.has(`nagabot/main/platformBoletos/${preview.id}`));
  assert.deepEqual(await restartedRepository.listPlatformBillingEvents(), []);
  const current = await restartedRepository.getPlatformBoleto(preview.id);
  for (const patch of [{ tenantId: 'b' }, { period: '2027-01' }, { amountCents: 1 }, { reference: '0'.repeat(16) }]) await assert.rejects(restartedRepository.finishPlatformBoleto(preview.id, previous => ({ ...previous, ...patch, status: 'pending' })), { code: 'IDENTITY_MISMATCH' });
  assert.deepEqual(await restartedRepository.getPlatformBoleto(preview.id), current);
});

test('HTTP boleto routes enforce authentication, stored role and origin; startup/list/preview never emit', async t => {
  const f = await fixture(), auth = { demo: true, verify: async req => req.get('x-test-actor') ? { uid: req.get('x-test-actor'), platformRole: 'superadmin' } : null };
  const { app } = createNagabotApp({ repository: f.repository, vault: f.vault, auth, boletoAdapter: f.adapter, boletoOptions: { now: f.now }, publicUrl: 'http://localhost:8093', catalogueOptions: { seed: [] } });
  assert.equal(f.requests.length, 0);
  const server = app.listen(0, '127.0.0.1'); await new Promise(resolve => server.once('listening', resolve));
  t.after(() => new Promise(resolve => server.close(resolve)));
  const base = `http://127.0.0.1:${server.address().port}/api/nagabot`, request = (path, actor, body, origin = 'http://localhost:8093') => fetch(base + path, { method: body === undefined ? 'GET' : 'POST', headers: { ...(actor ? { 'x-test-actor': actor } : {}), ...(body === undefined ? {} : { origin, 'content-type': 'application/json' }) }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
  assert.equal((await request('/admin/boletos')).status, 401);
  assert.equal((await request('/admin/boletos', 'operator')).status, 403);
  assert.equal((await request('/admin/tenants/a/boletos/preview', 'operator', terms)).status, 403);
  assert.equal((await request('/admin/tenants/a/boletos/preview', 'root', terms, 'https://evil.test')).status, 403);
  const previewResponse = await request('/admin/tenants/a/boletos/preview', 'root', terms); assert.equal(previewResponse.status, 200); const { preview } = await previewResponse.json();
  const listing = await request('/admin/boletos', 'root'); assert.equal(listing.status, 200); assert.match(listing.headers.get('cache-control'), /no-store/); assert.ok(!(await listing.text()).includes(f.document));
  assert.equal(f.requests.length, 0);
  const path = `/admin/tenants/a/boletos/${preview.id}/issue`;
  assert.equal((await request(path, 'operator', { confirm: true })).status, 403);
  assert.equal((await request(path, 'root', { confirm: false })).status, 422);
  const issued = await request(path, 'root', { confirm: true }); assert.equal(issued.status, 200); assert.equal((await issued.json()).boleto.status, 'pending');
  assert.equal(f.requests.length, 1); assert.deepEqual(await f.repository.listPlatformBillingEvents(), []);
});
