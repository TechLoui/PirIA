import test from 'node:test';
import assert from 'node:assert/strict';
import { createMemoryRepository, createFirestoreRepository } from '../src/nagabot/repository.js';
import { createCrmProspectsService, validCrmContactAt } from '../src/nagabot/crm-prospects.js';
import { createNagabotApp } from '../src/nagabot/app.js';
import { createVault } from '../src/nagabot/vault.js';
import { randomBytes } from 'node:crypto';

function firestoreFixture() {
  const records = new Map(), accesses = [];
  const snapshot = path => ({ id: path.split('/').at(-1), exists: records.has(path), data: () => structuredClone(records.get(path)) });
  const document = path => ({ path, id: path.split('/').at(-1), collection: name => collection(`${path}/${name}`), async get() { accesses.push(path); return snapshot(path); }, async create(value) { if (records.has(path)) throw Object.assign(Error('exists'), { code: 6 }); records.set(path, structuredClone(value)); } });
  const collection = (path, max = Infinity, projection) => ({ path, doc: id => document(`${path}/${id}`), limit: n => collection(path, n, projection), select: (...fields) => collection(path, max, fields), async get() { accesses.push(path); const docs = [...records.keys()].filter(key => key.startsWith(path + '/') && key.split('/').length === path.split('/').length + 1).slice(0, max).map(key => { const saved = snapshot(key); return projection ? { ...saved, data: () => Object.fromEntries(projection.filter(field => Object.hasOwn(saved.data(), field)).map(field => [field, saved.data()[field]])) } : saved; }); return { docs, size: docs.length }; } });
  let queue = Promise.resolve();
  return { records, accesses, db: { projectId: 'crm-prospects-unit-only', collection, runTransaction(work) { const result = queue.then(async () => { let wrote = false; const writes = [], value = await work({ async get(ref) { assert.equal(wrote, false, 'all reads must precede writes'); return ref.get(); }, set(ref, data) { wrote = true; writes.push([ref.path, structuredClone(data)]); } }); for (const [path, data] of writes) records.set(path, data); return value; }); queue = result.catch(() => {}); return result; } } };
}
async function fixture(repository = createMemoryRepository()) {
  await repository.putUser('root', { status: 'active', platformRole: 'superadmin', memberships: {} });
  await repository.putUser('operator', { status: 'active', platformRole: 'tenant', memberships: { a: 'admin' } });
  const audit = [], append = repository.appendAudit.bind(repository);
  repository.appendAudit = async value => { audit.push(value); await append(value); };
  return { repository, audit, service: createCrmProspectsService({ repository, now: () => Date.parse('2026-12-03T12:00:00.000Z') }) };
}

test('initial list is read-only until confirmed and imports 16 private prospects idempotently without tenants or finance', async () => {
  for (const repository of [createMemoryRepository(), createFirestoreRepository(firestoreFixture().db)]) {
    const { service, audit } = await fixture(repository);
    let listing = await service.listAdmin('root');
    assert.equal(listing.prospects.length, 0); assert.equal(listing.initialImport.count, 16); assert.equal(listing.initialImport.names[0], 'Casa e Vila Zanotto');
    assert.deepEqual(listing.commercialPolicy, { currency: 'BRL', billingInterval: 'monthly', generalAmountCents: 6000, personAmountCents: 3000, introductoryMonths: 12, clickBillingEnabled: false });
    assert.equal((await repository.listCrmProspects()).length, 0);
    await assert.rejects(service.importInitialAdmin('root', { confirm: false }), { code: 'invalid_crm_prospect' });
    const results = await Promise.all([service.importInitialAdmin('root', { confirm: true }), service.importInitialAdmin('root', { confirm: true })]);
    assert.equal(results.reduce((total, row) => total + row.created, 0), 16);
    const lead = (await service.listAdmin('root')).prospects[0];
    await service.saveAdmin('root', lead.id, { notes: 'Retorno particular', contactName: 'Pessoa de contato', stage: 'proposal' });
    await service.importInitialAdmin('root', { confirm: true });
    listing = await service.listAdmin('root');
    assert.equal(listing.initialImport.available, false); assert.equal(listing.initialImport.missingCount, 0);
    assert.equal(listing.prospects.find(row => row.id === lead.id).notes, 'Retorno particular');
    assert.ok(listing.prospects.every(row => row.source === 'user_list_2026-12-03' && row.personType === 'not_defined' && row.email === '' && row.phone === ''));
    assert.equal((await repository.listTenants()).length, 0); assert.equal((await repository.listPlatformSubscriptions()).length, 0); assert.equal((await repository.listPlatformBoletos()).length, 0); assert.deepEqual(await repository.listPublicPartners(), []);
    assert.equal(JSON.stringify(audit).includes('Retorno particular'), false);
  }
});

test('prospect updates preserve omitted fields and contacts append atomically with São Paulo return appointments', async () => {
  for (const repository of [createMemoryRepository(), createFirestoreRepository(firestoreFixture().db)]) {
    const { service } = await fixture(repository);
    const lead = await service.createAdmin('root', { name: 'Negócio de teste', phone: '+55 (62) 99999-9999', personType: 'pj', nextContactAt: '2026-12-04T14:30' });
    assert.equal(lead.phone, '5562999999999');
    await Promise.all([service.saveAdmin('root', lead.id, { notes: 'Contexto interno' }), service.saveAdmin('root', lead.id, { email: 'qa@example.test' })]);
    await Promise.all([
      service.registerContactAdmin('root', lead.id, { note: 'Pediu retorno amanhã', outcome: 'rescheduled', nextContactAt: '2026-12-05T10:00' }),
      service.registerContactAdmin('root', lead.id, { note: 'Contato concluído com interesse', outcome: 'contacted', nextContactAt: '2026-12-06T11:00' }),
    ]);
    let saved = (await service.listAdmin('root')).prospects[0];
    assert.equal(saved.notes, 'Contexto interno'); assert.equal(saved.email, 'qa@example.test'); assert.equal(saved.contactHistory.length, 1); assert.equal(saved.contactHistoryCount, 2); assert.equal(saved.contactHistoryComplete, false); assert.equal(saved.stage, 'contacted'); assert.equal(saved.nextContactAt, '2026-12-06T11:00');
    const details = await service.getAdmin('root', lead.id); assert.equal(details.contactHistoryComplete, true); assert.equal(details.contactHistory.length, 2);
    assert.deepEqual(details.contactHistory.map(entry => entry.nextContactAt), ['2026-12-05T10:00', '2026-12-06T11:00']);
    await service.registerContactAdmin('root', lead.id, { note: 'Não deseja prosseguir', outcome: 'declined', nextContactAt: '' });
    saved = (await service.listAdmin('root')).prospects[0]; assert.equal(saved.stage, 'lost'); assert.equal(saved.nextContactAt, ''); assert.equal(saved.contactHistory.length, 1); assert.equal(saved.contactHistoryCount, 3);
    const finalDetails = await service.getAdmin('root', lead.id); assert.deepEqual(finalDetails.contactHistory.map(entry => entry.nextContactAt), ['2026-12-05T10:00', '2026-12-06T11:00', '']);
    await assert.rejects(repository.updateCrmProspect(lead.id, previous => ({ ...previous, contactHistory: [...previous.contactHistory, { id: 'invalid-date', note: 'Registro inválido', outcome: 'rescheduled', nextContactAt: '2026-02-30T10:00', at: '2026-12-03T12:00:00.000Z', actorUid: 'root' }] }), { actorUid: 'root' }), { code: 'INVALID_RECORD' });
    await assert.rejects(repository.updateCrmProspect(lead.id, previous => ({ ...previous, contactHistory: [] }), { actorUid: 'root' }), { code: 'IDENTITY_MISMATCH' });
  }
});

test('invalid fields, dates, contact notes and forged roles fail before creating or mutating a prospect', async () => {
  const { service, repository } = await fixture();
  for (const value of ['2026-02-30T10:00', '2026-12-03T24:00', '2026-12-03T11:60', '2026-12-03T11:00Z', '2026-12-03T11:00-03:00', null, 0]) assert.equal(validCrmContactAt(value), false);
  assert.equal(validCrmContactAt('2028-02-29T00:00'), true);
  for (const raw of [{ name: '' }, { name: 'Test', tenantId: 'fake' }, { name: 'Test', stage: 'active' }, { name: 'Test', phone: 'bad' }, { name: 'Test', email: 'bad' }, { name: 'Test', nextContactAt: '2026-02-30T10:00' }, { name: 'Test', contactHistory: [] }]) await assert.rejects(service.createAdmin('root', raw), { code: 'invalid_crm_prospect' });
  assert.equal((await repository.listCrmProspects()).length, 0);
  const lead = await service.createAdmin('root', { name: 'Test' });
  for (const raw of [{ note: 'oi', outcome: 'contacted', nextContactAt: '' }, { note: 'Contato feito', outcome: 'rescheduled', nextContactAt: '' }, { note: 'Contato feito', outcome: 'contacted' }, { note: 'Contato feito', outcome: 'paid', nextContactAt: '' }, { note: 'Contato feito', outcome: 'contacted', nextContactAt: '', actorUid: 'fake' }]) await assert.rejects(service.registerContactAdmin('root', lead.id, raw), { code: 'invalid_crm_prospect' });
  for (const call of [() => service.listAdmin({ uid: 'operator', platformRole: 'superadmin' }), () => service.getAdmin('operator', lead.id), () => service.createAdmin('operator', { name: 'Test' }), () => service.saveAdmin('operator', lead.id, { notes: 'bad' }), () => service.importInitialAdmin('operator', { confirm: true }), () => service.registerContactAdmin('operator', lead.id, { note: 'Contato feito', outcome: 'contacted', nextContactAt: '' })]) await assert.rejects(call(), { status: 403 });
  assert.equal((await service.listAdmin('root')).prospects[0].contactHistory.length, 0);
  await repository.putUser('root', { status: 'suspended', platformRole: 'superadmin', memberships: {} });
  await assert.rejects(service.listAdmin('root'), { status: 403 });
});

test('persisted authorization is checked again in the write transaction and Firestore restart retains private history', async () => {
  const wire = firestoreFixture(), repository = createFirestoreRepository(wire.db), { service } = await fixture(repository);
  const lead = await service.createAdmin('root', { name: 'Privado' });
  await service.registerContactAdmin('root', lead.id, { note: 'Conversa interna particular', outcome: 'contacted', nextContactAt: '2027-01-01T09:00' });
  const restarted = createCrmProspectsService({ repository: createFirestoreRepository(wire.db) });
  assert.equal((await restarted.listAdmin('root')).prospects[0].contactHistory[0].note, 'Conversa interna particular');
  assert.ok(wire.accesses.every(path => path.startsWith('nagabot/main/')));
  const original = repository.updateCrmProspect.bind(repository);
  repository.updateCrmProspect = async (...args) => { await repository.putUser('root', { status: 'suspended', platformRole: 'superadmin', memberships: {} }); return original(...args); };
  await assert.rejects(service.saveAdmin('root', lead.id, { name: 'Não permitido' }), { status: 403 });
  assert.equal((await repository.getCrmProspect(lead.id)).name, 'Privado');
});

test('history and read caps fail closed without truncating commercial records', async () => {
  const { service, repository } = await fixture();
  const lead = await service.createAdmin('root', { name: 'Volume' });
  for (let index = 0; index < 100; index++) await service.registerContactAdmin('root', lead.id, { note: 'Contato número ' + index, outcome: 'no_answer', nextContactAt: '' });
  await assert.rejects(service.registerContactAdmin('root', lead.id, { note: 'Além do limite', outcome: 'no_answer', nextContactAt: '' }), { code: 'CRM_CONTACT_HISTORY_LIMIT' });
  assert.equal((await repository.getCrmProspect(lead.id)).contactHistory.length, 100);
  const wire = firestoreFixture(), persisted = createFirestoreRepository(wire.db); await fixture(persisted);
  const row = await repository.getCrmProspect(lead.id);
  for (let index = 0; index < 501; index++) wire.records.set(`nagabot/main/crmProspects/p${index}`, { ...row, id: `p${index}` });
  await assert.rejects(persisted.listCrmProspects(), { code: 'PAGINATION_REQUIRED' });
});

test('HTTP CRM prospect routes require authenticated stored superadmin and same-origin JSON, with no financial I/O', async t => {
  const { repository } = await fixture();
  const auth = { demo: false, verify: async req => req.get('x-test-uid') ? { uid: req.get('x-test-uid'), platformRole: 'superadmin' } : null };
  const { app } = createNagabotApp({ repository, vault: createVault({ masterKey: randomBytes(32) }), auth, publicUrl: 'https://crm.example.test', billingAdapter: { sync: () => assert.fail('financial I/O') }, boletoAdapter: { emit: () => assert.fail('financial I/O') }, catalogueOptions: { bundledRecords: [] } });
  const server = app.listen(0, '127.0.0.1'); t.after(() => server.close()); await new Promise(resolve => server.once('listening', resolve));
  const request = (path, uid, method = 'GET', data, origin = 'https://crm.example.test') => fetch(`http://127.0.0.1:${server.address().port}/api/nagabot${path}`, { method, headers: { ...(uid ? { 'x-test-uid': uid } : {}), ...(data ? { Origin: origin, 'Content-Type': 'application/json' } : {}) }, ...(data ? { body: JSON.stringify(data) } : {}) });
  assert.equal((await request('/admin/crm/prospects')).status, 401); assert.equal((await request('/admin/crm/prospects', 'operator')).status, 403);
  assert.equal((await request('/admin/crm/prospects', 'root', 'POST', { name: 'Blocked' }, 'https://other.test')).status, 403);
  const response = await request('/admin/crm/prospects', 'root', 'POST', { name: 'QA', nextContactAt: '2026-12-05T15:00' }); assert.equal(response.status, 201); const { prospect } = await response.json();
  assert.equal((await request('/admin/crm/prospects/' + prospect.id, 'operator')).status, 403); assert.equal((await request('/admin/crm/prospects/' + prospect.id)).status, 401);
  assert.equal((await request('/admin/crm/prospects/' + prospect.id, 'root', 'PUT', { stage: 'proposal' })).status, 200);
  assert.equal((await request('/admin/crm/prospects/' + prospect.id + '/contacts', 'root', 'POST', { note: 'Voltar no mês que vem', outcome: 'rescheduled', nextContactAt: '2027-01-05T15:00' })).status, 200);
  const listing = await request('/admin/crm/prospects', 'root'); assert.equal(listing.status, 200); assert.match(listing.headers.get('cache-control'), /no-store/); assert.equal((await listing.json()).prospects[0].contactHistory.length, 1);
  const detail = await request('/admin/crm/prospects/' + prospect.id, 'root'); assert.equal(detail.status, 200); assert.equal((await detail.json()).prospect.contactHistoryComplete, true);
  assert.equal((await request('/admin/crm/prospects/import-initial', 'root', 'POST', { confirm: true })).status, 200);
  assert.equal((await repository.listTenants()).length, 0); assert.equal((await repository.listPlatformSubscriptions()).length, 0);
});
