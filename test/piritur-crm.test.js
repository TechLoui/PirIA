import test from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { createMemoryRepository, createFirestoreRepository } from '../src/nagabot/repository.js';
import { createVault } from '../src/nagabot/vault.js';
import { createTenantCrmService, normalizeCrmBillingAddress, crmCommercialTerms } from '../src/nagabot/crm.js';
import { createNagabotApp } from '../src/nagabot/app.js';

test('commercial proposal uses PF/PJ monthly terms for twelve months without changing existing finance', async () => {
  const { crm, repository } = await fixture();
  const initial = await crm.getAdmin('root', 'a'); assert.equal(initial.commercialTerms.amountCents, 6000); assert.equal(initial.commercialTerms.reviewDate, '');
  const saved = await crm.saveAdmin('root', 'a', { personType: 'pf', commercialStartDate: '2024-02-29' });
  assert.deepEqual(saved.commercialTerms, { amountCents: 3000, interval: 'monthly', introductoryMonths: 12, startDate: '2024-02-29', reviewDate: '2025-02-28', reviewRequired: true, clickBillingEnabled: false });
  await crm.saveAdmin('root', 'a', { notes: 'Preservar início comercial' }); assert.equal((await crm.getAdmin('root', 'a')).commercialStartDate, '2024-02-29');
  assert.equal(crmCommercialTerms('pj', '2025-12-03', Date.parse('2026-12-03T01:00:00Z')).reviewRequired, false);
  assert.equal(crmCommercialTerms('pj', '2025-12-03', Date.parse('2026-12-03T04:00:00Z')).reviewRequired, true);
  for (const date of ['2026-02-30', '2026-1-01', null, 4]) await assert.rejects(crm.saveAdmin('root', 'a', { commercialStartDate: date }), { code: 'invalid_crm_profile' });
  await assert.rejects(crm.saveAdmin('root', 'a', { commercialTerms: { amountCents: 1 } }), { code: 'invalid_crm_profile' });
  assert.equal((await crm.saveAdmin('root', 'a', { commercialStartDate: '' })).commercialTerms.reviewDate, '');
  assert.equal(await repository.getPlatformSubscription('a'), null); assert.deepEqual(await repository.listPlatformBoletos(), []); assert.deepEqual(await repository.listPublicPartners(), []);
});

test('billing address is optional for CRM, normalized without external CEP lookup and excluded from public partnership data', async () => {
  const { crm, repository } = await fixture();
  const address = { street: 'Rua de teste', number: '10', district: 'Centro', city: 'Pirenópolis', state: 'go', zipcode: '72980-000', complement: '' };
  const profile = await crm.saveAdmin('root', 'a', { billingAddress: address, partnerStatus: 'active', isFeatured: true });
  assert.deepEqual(profile.billingAddress, { ...address, state: 'GO', zipcode: '72980000' });
  await crm.saveAdmin('root', 'a', { notes: 'Endereço preservado.' });
  assert.equal((await crm.getAdmin('root', 'a')).billingAddress.street, 'Rua de teste');
  assert.ok(!JSON.stringify(await repository.listPublicPartners()).includes('Rua de teste'));
  assert.throws(() => normalizeCrmBillingAddress({ ...address, zipcode: '123' }), { code: 'invalid_crm_profile' });
  assert.throws(() => normalizeCrmBillingAddress({ ...address, state: 'XX' }), { code: 'invalid_crm_profile' });
  assert.throws(() => normalizeCrmBillingAddress({ ...address, providerUrl: 'https://attacker.invalid' }), { code: 'invalid_crm_profile' });
  const cleared = await crm.saveAdmin('root', 'a', { billingAddress: null });
  assert.equal(cleared.billingAddress.street, '');
});

function firestoreFixture() {
  const records = new Map(), accesses = [];
  const snapshot = path => ({ id: path.split('/').at(-1), exists: records.has(path), data: () => structuredClone(records.get(path)) });
  const document = path => ({ path, id: path.split('/').at(-1), collection: name => collection(`${path}/${name}`),
    async get() { accesses.push({ path, type: 'get' }); return snapshot(path); },
    async create(value) { if (records.has(path)) throw Object.assign(Error('exists'), { code: 6 }); records.set(path, structuredClone(value)); },
  });
  const collection = (path, max = Infinity, projection) => ({ doc: id => document(`${path}/${id}`), limit: n => collection(path, n, projection), select: (...fields) => collection(path, max, fields),
    async get() {
      accesses.push({ path, type: 'list', projection });
      const docs = [...records.keys()].filter(key => key.startsWith(path + '/') && key.split('/').length === path.split('/').length + 1).slice(0, max).map(key => {
        const doc = snapshot(key);
        return projection ? { ...doc, data: () => Object.fromEntries(projection.filter(field => Object.hasOwn(doc.data(), field)).map(field => [field, doc.data()[field]])) } : doc;
      });
      return { docs, size: docs.length };
    },
  });
  return { records, accesses, db: { projectId: 'crm-test-only', collection, async runTransaction(work) {
    const writes = [], result = await work({ get: ref => ref.get(), set: (ref, value) => writes.push([ref.path, structuredClone(value)]) });
    for (const [path, value] of writes) records.set(path, value);
    return result;
  } } };
}

async function fixture(repository = createMemoryRepository()) {
  const audit = [], append = repository.appendAudit.bind(repository);
  repository.appendAudit = async value => { audit.push(structuredClone(value)); await append(value); };
  await repository.createTenant({ id: 'a', name: 'Empresa A', status: 'active' });
  await repository.createTenant({ id: 'b', name: 'Empresa B', status: 'active' });
  await repository.putUser('root', { status: 'active', platformRole: 'superadmin', memberships: {} });
  await repository.putUser('operator', { status: 'active', platformRole: 'tenant', memberships: { a: 'admin' } });
  const vault = createVault({ masterKey: randomBytes(32) }), crm = createTenantCrmService({ repository, vault, now: () => Date.parse('2026-12-03T12:00:00.000Z') });
  return { repository, vault, crm, audit };
}

test('CRM exposes one profile for each existing tenant and preserves omitted fields atomically', async () => {
  const { repository, crm } = await fixture();
  const initial = await crm.listAdmin({ uid: 'root' });
  assert.equal(initial.profiles.length, 2); assert.equal(initial.summary.configured, 0);
  assert.equal((await crm.getAdmin('root', 'a')).legalName, 'Empresa A');
  await crm.saveAdmin('root', 'a', { legalName: 'Empresa A Ltda', email: 'comercial@example.test', paymentMethod: 'boleto' });
  await Promise.all([crm.saveAdmin('root', 'a', { notes: 'Retornar no próximo mês.' }), crm.saveAdmin('root', 'a', { stage: 'contacted' })]);
  const saved = await crm.getAdmin('root', 'a');
  assert.equal(saved.stage, 'contacted'); assert.equal(saved.email, 'comercial@example.test'); assert.equal(saved.notes, 'Retornar no próximo mês.');
  assert.equal(saved.paymentMethod, 'boleto'); assert.equal((await repository.listTenantCrm()).length, 1);
  assert.equal((await crm.getAdmin('root', 'b')).email, '');
  assert.equal((await crm.listAdmin('root')).summary.byStage.contacted, 1);
  await assert.rejects(crm.saveAdmin('root', 'does-not-exist', { legalName: 'Fake' }), { status: 404 });
  assert.equal(await repository.getTenant('does-not-exist'), null);
  assert.equal(await repository.getPlatformSubscription('a'), null);
});

test('CPF/CNPJ are checksum validated, encrypted at rest, masked in all responses, and absent from audit', async () => {
  for (const repository of [createMemoryRepository(), createFirestoreRepository(firestoreFixture().db)]) {
    const { crm, vault, audit } = await fixture(repository);
    const document = '52998224725';
    const profile = await crm.saveAdmin('root', 'a', { personType: 'pf', document: '529.982.247-25' });
    assert.equal(profile.documentMasked, '***.***.***-25'); assert.equal(profile.documentConfigured, true);
    const stored = await repository.getTenantCrm('a');
    assert.equal(JSON.stringify(stored).includes(document), false);
    assert.deepEqual(vault.open(stored.sealedDocument, { tenantId: 'a', kind: 'payments', provider: 'crm-document', environment: 'sandbox', version: stored.documentVersion }), { document });
    assert.throws(() => vault.open(stored.sealedDocument, { tenantId: 'b', kind: 'payments', provider: 'crm-document', environment: 'sandbox', version: stored.documentVersion }), { code: 'vault_integrity_failed' });
    const returned = JSON.stringify([profile, await crm.getAdmin('root', 'a'), await crm.listAdmin('root'), audit]);
    for (const secret of [document, '529.982.247-25', 'ciphertext', 'sealedDocument', 'documentVersion']) assert.equal(returned.includes(secret), false);
    assert.deepEqual(Object.keys(audit[0]).sort(), ['action', 'actorUid', 'at', 'tenantId']);
    await crm.saveAdmin('root', 'a', { contactName: 'Contato' });
    assert.deepEqual((await repository.getTenantCrm('a')).sealedDocument, stored.sealedDocument);
    await assert.rejects(crm.saveAdmin('root', 'a', { personType: 'pj' }), { code: 'invalid_crm_profile' });
    assert.equal((await crm.getAdmin('root', 'a')).personType, 'pf');
    await crm.saveAdmin('root', 'a', { personType: 'pj', document: '11.222.333/0001-81' });
    assert.equal((await crm.getAdmin('root', 'a')).documentMasked, '**.***.***/****-81');
    await crm.saveAdmin('root', 'a', { document: '12.abc.345/01de-35' });
    const alpha = await repository.getTenantCrm('a');
    assert.equal((await crm.getAdmin('root', 'a')).documentMasked, '**.***.***/****-35');
    assert.deepEqual(vault.open(alpha.sealedDocument, { tenantId: 'a', kind: 'payments', provider: 'crm-document', environment: 'sandbox', version: alpha.documentVersion }), { document: '12ABC34501DE35' });
    assert.equal(JSON.stringify([alpha, await crm.listAdmin('root'), audit]).includes('12ABC34501DE35'), false);
    await crm.saveAdmin('root', 'a', { document: '' });
    assert.equal((await crm.getAdmin('root', 'a')).documentConfigured, false);
    assert.equal((await repository.getTenantCrm('a')).sealedDocument, null);
    await assert.rejects(repository.putTenantCrm('a', { ...(await repository.getTenantCrm('a')), document }), { code: 'INVALID_RECORD' });
  }
});

test('invalid CRM input fails without exposing document values or changing stored data', async () => {
  const { crm, repository } = await fixture();
  await crm.saveAdmin('root', 'a', { legalName: 'Valid', phone: '+55 (62) 99999-9999' });
  assert.equal((await crm.getAdmin('root', 'a')).phone, '5562999999999');
  const original = await repository.getTenantCrm('a');
  const cases = [
    { personType: 'company' }, { legalName: 'x'.repeat(161) }, { contactName: 'x'.repeat(121) }, { email: 'x'.repeat(255) },
    { email: 'invalid@' }, { phone: '6299999999' }, { phone: 'invalid62999999999' }, { stage: 'paid' },
    { partnerStatus: 'paid' }, { isFeatured: true }, { isFeatured: 'true' }, { paymentMethod: 'cash' },
    { nextContactDate: '2026-02-30' }, { notes: 'x'.repeat(2001) }, { notes: '\u0000' },
    { document: '11111111111', personType: 'pf' }, { document: '52998224726', personType: 'pf' },
    { document: '11222333000182', personType: 'pj' }, { document: '52998224725', personType: 'pj' },
    { document: '12ABC34501DE36', personType: 'pj' }, { document: '12ABC34501DE3A', personType: 'pj' }, { document: '12ABC34501DE35', personType: 'pf' },
    { tenantId: 'b' }, { id: 'b' }, { paymentConfirmed: true }, { sealedDocument: {} },
  ];
  for (const input of cases) {
    await assert.rejects(crm.saveAdmin('root', 'a', input), error => error.code === 'invalid_crm_profile' && !/5299822472|11222333000182|11111111111/.test(error.message));
    assert.deepEqual(await repository.getTenantCrm('a'), original);
  }
});

test('only persisted active superadmins can read or update CRM, regardless of actor claims', async () => {
  const { crm, repository } = await fixture();
  const spoofed = { uid: 'operator', platformRole: 'superadmin' };
  for (const work of [() => crm.listAdmin(spoofed), () => crm.getAdmin(spoofed, 'a'), () => crm.getAdmin(spoofed, 'b'), () => crm.saveAdmin(spoofed, 'a', { notes: 'no' })]) await assert.rejects(work(), { status: 403 });
  await repository.putUser('root', { status: 'active', platformRole: 'tenant' });
  await assert.rejects(crm.listAdmin({ uid: 'root', platformRole: 'superadmin' }), { status: 403 });
  await repository.putUser('root', { status: 'disabled', platformRole: 'superadmin' });
  await assert.rejects(crm.getAdmin({ uid: 'root' }, 'a'), { status: 403 });
  assert.equal((await repository.listTenantCrm()).length, 0);
});

test('public partner bridge exposes only commercial flags for matching active tenants', async () => {
  for (const repository of [createMemoryRepository(), createFirestoreRepository(firestoreFixture().db)]) {
    const { crm } = await fixture(repository);
    await crm.saveAdmin('root', 'a', { partnerStatus: 'active', isFeatured: true, notes: 'Private commercial notes', email: 'private@example.test', document: '11222333000181' });
    await crm.saveAdmin('root', 'b', { partnerStatus: 'active' });
    assert.deepEqual(await repository.listPublicPartners(), [
      { tenantId: 'a', partnerStatus: 'active', isFeatured: true },
      { tenantId: 'b', partnerStatus: 'active', isFeatured: false },
    ]);
    await repository.updateTenant('a', current => ({ ...current, status: 'suspended' }));
    assert.deepEqual(await repository.listPublicPartners(), [{ tenantId: 'b', partnerStatus: 'active', isFeatured: false }]);
    await crm.saveAdmin('root', 'b', { partnerStatus: 'inactive' });
    assert.deepEqual(await repository.listPublicPartners(), []);
  }
});

test('Firestore CRM stays in its namespace, enforces identity, caps reads, and uses public projections', async () => {
  const wire = firestoreFixture(), repository = createFirestoreRepository(wire.db), { crm } = await fixture(repository);
  wire.records.set('otherApp/main/private/personal', { untouched: true });
  await crm.saveAdmin('root', 'a', { partnerStatus: 'active' });
  assert.ok(wire.records.has('nagabot/main/tenantCrm/a'));
  const stored = await repository.getTenantCrm('a');
  await assert.rejects(repository.putTenantCrm('b', { ...stored, tenantId: 'b' }), { code: 'IDENTITY_MISMATCH' });
  await assert.rejects(repository.updateTenantCrm('a', current => ({ ...current, id: 'b' })), { code: 'IDENTITY_MISMATCH' });
  await assert.rejects(repository.putTenantCrm('absent', { ...stored, id: 'absent', tenantId: 'absent' }), { status: 404 });
  await repository.listPublicPartners();
  assert.deepEqual(wire.accesses.filter(item => item.projection).map(item => item.projection), [['id', 'tenantId', 'partnerStatus', 'isFeatured', 'commercialPaidUntil', 'trialStartedAt', 'trialEndsAt'], ['id', 'status', 'branding.version', 'branding.logo.id', 'branding.logo.tenantId', 'branding.logo.version', 'branding.logo.status', 'branding.logo.width', 'branding.logo.height', 'branding.logo.attribution', 'branding.logo.displayTone']]);
  assert.ok(wire.accesses.every(item => item.path.startsWith('nagabot/main/')));
  assert.deepEqual(wire.records.get('otherApp/main/private/personal'), { untouched: true });
  wire.records.set('nagabot/main/tenantCrm/a', { ...stored, tenantId: 'b' });
  await assert.rejects(repository.getTenantCrm('a'), { code: 'IDENTITY_MISMATCH' });
  await assert.rejects(repository.listPublicPartners(), { code: 'IDENTITY_MISMATCH' });
  wire.records.set('nagabot/main/tenantCrm/a', stored);
  for (let index = 0; index < 500; index++) wire.records.set(`nagabot/main/tenantCrm/t${index}`, { ...stored, id: `t${index}`, tenantId: `t${index}` });
  await assert.rejects(repository.listTenantCrm(), { code: 'PAGINATION_REQUIRED' });
  await assert.rejects(repository.listPublicPartners(), { code: 'PAGINATION_REQUIRED' });
});

test('HTTP CRM requires authentication and origin, returns masked profiles, and invokes no financial actions', async t => {
  const { repository, vault } = await fixture();
  let financialCalls = 0;
  const auth = { demo: true, verify: async req => req.get('x-test-actor') ? { uid: req.get('x-test-actor'), platformRole: 'superadmin' } : null };
  const { app } = createNagabotApp({ repository, vault, auth, publicUrl: 'http://localhost:8093', catalogueOptions: { seed: [] }, billingAdapter: { configured: false, getSubscription: async () => { financialCalls++; } } });
  const server = app.listen(0, '127.0.0.1'); await new Promise(resolve => server.once('listening', resolve));
  t.after(() => new Promise(resolve => server.close(resolve)));
  const base = `http://127.0.0.1:${server.address().port}/api/nagabot`;
  const request = async (path, actor, body, origin = 'http://localhost:8093') => fetch(base + path, { method: body === undefined ? 'GET' : 'PUT', headers: { ...(actor ? { 'x-test-actor': actor } : {}), ...(body === undefined ? {} : { origin, 'content-type': 'application/json' }) }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
  assert.equal((await request('/admin/crm')).status, 401);
  assert.equal((await request('/admin/crm', 'operator')).status, 403);
  assert.equal((await request('/admin/tenants/a/crm', 'operator', { notes: 'no' })).status, 403);
  assert.equal((await request('/admin/tenants/a/crm', 'root', { notes: 'no' }, 'https://other.test')).status, 403);
  const response = await request('/admin/tenants/a/crm', 'root', { personType: 'pf', document: '52998224725', paymentMethod: 'boleto', partnerStatus: 'active' });
  assert.equal(response.status, 200); const saved = await response.json(); assert.equal(saved.profile.documentConfigured, true);
  const listing = await request('/admin/crm', 'root'); assert.equal(listing.status, 200); assert.match(listing.headers.get('cache-control'), /no-store/);
  assert.equal((await listing.text()).includes('52998224725'), false);
  await repository.putUser('root', { platformRole: 'tenant', status: 'active' });
  assert.equal((await request('/admin/tenants/a/crm', 'root')).status, 403);
  assert.equal(financialCalls, 0); assert.equal(await repository.getPlatformSubscription('a'), null);
});
