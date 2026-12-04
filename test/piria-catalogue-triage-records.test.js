import test from 'node:test';
import assert from 'node:assert/strict';
import { createMemoryRepository } from '../src/nagabot/repository.js';
import { normalizeBusiness } from '../src/nagabot/catalogue.js';
import { catalogueTriageFingerprint, createFirestoreCatalogueTriageRecords } from '../src/nagabot/catalogue-triage-records.js';

const at = '2026-12-03T20:00:00.000Z';
const business = (id = 'local', patch = {}) => ({ ...normalizeBusiness({ name: 'Pousada Exemplo', category: 'hospedagem', address: 'Rua Aurora, 22', phone: '6233331234', sources: [{ url: 'https://pousadaexemplo.com.br/', title: 'Canal próprio', checkedAt: '2026-12-03' }], publicationStatus: 'draft', ...patch }, id), createdAt: '2026-12-01T10:00:00.000Z', updatedAt: '2026-12-01T10:00:00.000Z', updatedBy: 'piria-research-import' });
const next = (value, patch = {}) => { const { createdAt, updatedAt, updatedBy, profileVersion, ...fields } = value; return { ...fields, summary: 'Pousada Exemplo oferece hospedagem em Pirenópolis, Goiás.', verifiedAt: '2026-12-03', publicationStatus: 'published', ...patch }; };
const save = (value, patch = {}) => ({ id: value.id, actorUid: 'root', runId: 'run-a', at, expectedFingerprint: catalogueTriageFingerprint(value), next: next(value), result: { status: 'ready', reasons: [], missingFields: [], sourceUrls: ['https://pousadaexemplo.com.br/'], suggestedSummary: 'Descrição factual.', verifiedAt: '2026-12-03' }, ...patch });
async function fixture(value = business()) {
  const repository = createMemoryRepository();
  await repository.putUser('root', { uid: 'root', status: 'active', platformRole: 'superadmin', memberships: {} });
  await repository.putUser('operator', { uid: 'operator', status: 'active', platformRole: null, memberships: {} });
  await repository.putBusiness(value.id, value);
  const begin = input => repository.beginCatalogueTriageRun({ id: 'run-a', actorUid: 'root', at, limit: 20, ...input });
  return { repository, value, begin };
}

test('only one concurrent triage run starts and expired runs cannot mutate records', async () => {
  const f = await fixture();
  const result = await Promise.allSettled([f.begin(), f.begin({ id: 'run-b' })]);
  assert.equal(result.filter(item => item.status === 'fulfilled').length, 1);
  assert.equal(result.find(item => item.status === 'rejected').reason.code, 'triage_already_running');
  const state = await f.repository.getCatalogueTriageState();
  await assert.rejects(f.repository.saveCatalogueTriage(save(f.value, { runId: state.run.id, at: '2026-12-03T20:05:00.000Z' })), { code: 'triage_run_expired' });
  await assert.rejects(f.repository.reserveCatalogueEvidenceRequest({ runId: 'wrong', actorUid: 'root', at, dailyLimit: 3 }), { code: 'triage_run_expired' });
  assert.deepEqual(await f.repository.getBusiness(f.value.id), f.value);
});

test('evidence request budget is reserved atomically and survives a new run until the next UTC day', async () => {
  const f = await fixture(); await f.begin();
  const requests = await Promise.all(Array.from({ length: 20 }, () => f.repository.reserveCatalogueEvidenceRequest({ runId: 'run-a', actorUid: 'root', at, dailyLimit: 3 })));
  assert.equal(requests.filter(Boolean).length, 3);
  assert.equal((await f.repository.getCatalogueTriageState()).budget.requests, 3);
  const finished = await f.repository.finishCatalogueTriageRun({ runId: 'run-a', actorUid: 'root', at, budgetExhausted: true });
  assert.equal(finished.run.status, 'complete'); assert.equal(finished.run.budgetExhausted, true);
  await f.begin({ id: 'run-b' });
  assert.equal(await f.repository.reserveCatalogueEvidenceRequest({ runId: 'run-b', actorUid: 'root', at, dailyLimit: 3 }), false);
  await f.repository.finishCatalogueTriageRun({ runId: 'run-b', actorUid: 'root', at });
  const tomorrow = '2026-12-04T00:00:00.000Z';
  await f.begin({ id: 'run-c', at: tomorrow });
  assert.equal(await f.repository.reserveCatalogueEvidenceRequest({ runId: 'run-c', actorUid: 'root', at: tomorrow, dailyLimit: 3 }), true);
  assert.equal((await f.repository.getCatalogueTriageState()).budget.requests, 1);
});

test('canonical fingerprints ignore storage metadata and input property order, but capture catalogue facts', () => {
  const value = business();
  const reordered = Object.fromEntries(Object.entries(value).reverse());
  const initial = catalogueTriageFingerprint(value);
  assert.equal(catalogueTriageFingerprint(reordered), initial);
  assert.equal(catalogueTriageFingerprint({ ...value, updatedAt: at, createdAt: at, updatedBy: 'root', profileVersion: 'different' }), initial);
  assert.notEqual(catalogueTriageFingerprint({ ...value, phone: '62999991234' }), initial);
  assert.notEqual(catalogueTriageFingerprint({ ...value, address: 'Rua Nova, 77' }), initial);
});

test('compare-and-save publishes at most once when two workers try the same source fingerprint', async () => {
  const f = await fixture(); await f.begin();
  const result = await Promise.allSettled([f.repository.saveCatalogueTriage(save(f.value)), f.repository.saveCatalogueTriage(save(f.value))]);
  assert.equal(result.filter(item => item.status === 'fulfilled').length, 2);
  assert.equal(result.filter(item => item.value.business !== null).length, 1);
  assert.equal(result.filter(item => item.value.business === null).length, 1);
  assert.deepEqual(result[0].value.triage, result[1].value.triage);
  const record = await f.repository.getBusiness(f.value.id), triage = await f.repository.listCatalogueTriage(), state = await f.repository.getCatalogueTriageState();
  assert.equal(record.publicationStatus, 'published'); assert.equal(record.updatedBy, 'piria-catalogue-triage');
  assert.equal(record.createdAt, f.value.createdAt); assert.equal(triage.length, 1);
  assert.equal(triage[0].sourceFingerprint, catalogueTriageFingerprint(f.value));
  assert.equal(triage[0].resultFingerprint, catalogueTriageFingerprint(record));
  assert.equal(triage[0].appliedAt, at);
  assert.equal(state.run.checked, 1); assert.equal(state.run.approved, 1); assert.equal(state.run.enriched, 1);
});

test('an old fingerprint remains invalid in a different run after a previous run published the record', async () => {
  const f = await fixture(); await f.begin();
  await f.repository.saveCatalogueTriage(save(f.value));
  await f.repository.finishCatalogueTriageRun({ runId: 'run-a', actorUid: 'root', at });
  await f.begin({ id: 'run-b' });
  await assert.rejects(f.repository.saveCatalogueTriage(save(f.value, { runId: 'run-b' })), { code: 'triage_record_changed' });
  const state = await f.repository.getCatalogueTriageState();
  assert.equal(state.run.checked, 0); assert.equal(state.run.approved, 0);
});

test('manual changes during a run are preserved and a revoked admin cannot reserve or save', async () => {
  const f = await fixture(); await f.begin();
  const changed = { ...f.value, address: 'Endereço alterado pela gestão', updatedBy: 'root', updatedAt: at };
  await f.repository.putBusiness(changed.id, changed);
  await assert.rejects(f.repository.saveCatalogueTriage(save(f.value)), { code: 'triage_record_changed' });
  await assert.rejects(f.repository.saveCatalogueTriage(save(changed)), { code: 'triage_preserve_managed_record' });
  await f.repository.putUser('root', { uid: 'root', status: 'suspended', platformRole: 'superadmin', memberships: {} });
  await assert.rejects(f.repository.reserveCatalogueEvidenceRequest({ runId: 'run-a', actorUid: 'root', at, dailyLimit: 3 }), { code: 'superadmin_required', status: 403 });
  await assert.rejects(f.repository.saveCatalogueTriage(save(changed)), { code: 'superadmin_required', status: 403 });
  assert.deepEqual(await f.repository.getBusiness(changed.id), changed);
  assert.equal((await f.repository.getCatalogueTriageState()).run.checked, 0);
  assert.equal((await f.repository.listCatalogueTriage()).length, 0);
});

test('client-owned, partner, manually edited, published and archived records cannot be rewritten by triage', async () => {
  for (const patch of [{ tenantId: 'client-1' }, { partner: true }, { partner: true, bookingBenefit: true }, { publicationStatus: 'published', summary: 'Descrição existente do local.', verifiedAt: '2026-12-03' }, { publicationStatus: 'archived' }]) {
    const f = await fixture(business('local', patch)); await f.begin();
    await assert.rejects(f.repository.saveCatalogueTriage(save(f.value)), { code: 'triage_preserve_managed_record' });
    assert.deepEqual(await f.repository.getBusiness('local'), f.value);
  }
  const f = await fixture({ ...business(), updatedBy: 'someone-else' }); await f.begin();
  await assert.rejects(f.repository.saveCatalogueTriage(save(f.value)), { code: 'triage_preserve_managed_record' });
});

test('triage cannot promote photos, change identity or enable commercial benefits', async () => {
  const f = await fixture(); await f.begin();
  const photo = { url: 'https://pousadaexemplo.com.br/foto.jpg', sourceUrl: 'https://pousadaexemplo.com.br/', caption: 'Foto', attribution: 'Pousada Exemplo', reviewStatus: 'approved', displayAllowed: true, provider: 'official_website' };
  for (const patch of [{ name: 'Nome diferente' }, { category: 'compras' }, { photos: [photo] }, { partner: true }, { tenantId: 'client-1' }, { internalNotes: 'Apagar o alerta anterior' }]) await assert.rejects(f.repository.saveCatalogueTriage(save(f.value, { next: next(f.value, patch) })), { code: 'triage_protected_field' });
  assert.deepEqual(await f.repository.getBusiness('local'), f.value);
  assert.equal((await f.repository.getCatalogueTriageState()).run.checked, 0);
});

test('incomplete assessments are recorded without changing the business or authorizing non-admins', async () => {
  const f = await fixture();
  await assert.rejects(f.begin({ actorUid: 'operator' }), { code: 'superadmin_required', status: 403 });
  await f.begin();
  await assert.rejects(f.repository.saveCatalogueTriage(save(f.value, { actorUid: 'operator', next: null })), { code: 'superadmin_required', status: 403 });
  const result = await f.repository.saveCatalogueTriage(save(f.value, { next: null, result: { status: 'incomplete', reasons: [{ code: 'source_confirmation_missing', label: 'Falta confirmar a fonte.' }], missingFields: ['sources'] } }));
  assert.equal(result.business, null); assert.equal(result.triage.status, 'incomplete'); assert.equal(result.triage.appliedAt, undefined);
  assert.equal(result.state.run.checked, 1); assert.equal(result.state.run.approved, 0);
  const repeated = await f.repository.saveCatalogueTriage(save(f.value, { next: null, result: { status: 'review', reasons: [] } }));
  assert.deepEqual(repeated.triage, result.triage);
  assert.equal(repeated.business, null); assert.equal(repeated.state.run.checked, 1); assert.equal(repeated.state.run.approved, 0);
  assert.deepEqual(await f.repository.getBusiness('local'), f.value);
});

const clone = value => value == null ? value : structuredClone(value);
function transactionalFirestore() {
  const records = new Map(), accesses = [];
  let beforeCommit = null;
  const snapshot = path => ({ exists: records.has(path), data: () => clone(records.get(path)) });
  const document = path => ({ path, collection: name => collection(path + '/' + name), async get() { return snapshot(path); } });
  const collection = path => ({ doc: id => document(path + '/' + id) });
  const db = { async runTransaction(fn) {
    for (let attempt = 0; attempt < 3; attempt++) {
      const reads = new Map(), writes = [];
      const read = ref => {
        assert.equal(writes.length, 0, 'all Firestore reads must precede every write');
        reads.set(ref.path, JSON.stringify(records.get(ref.path))); accesses.push({ type: 'read', path: ref.path }); return snapshot(ref.path);
      };
      const value = await fn({ get: async ref => read(ref), getAll: async (...refs) => { accesses.push({ type: 'getAll', count: refs.length }); return refs.map(read); }, set: (ref, data) => { accesses.push({ type: 'write', path: ref.path }); writes.push([ref.path, clone(data)]); } });
      if (beforeCommit) { const hook = beforeCommit; beforeCommit = null; hook(); }
      if ([...reads].some(([path, expected]) => JSON.stringify(records.get(path)) !== expected)) continue;
      for (const [path, data] of writes) records.set(path, data);
      return value;
    }
    throw Error('fake Firestore transaction retry limit');
  } };
  return { db, root: document('nagabot/main'), records, accesses, beforeCommit: hook => { beforeCommit = hook; } };
}

async function batchFixture(kind, values = [business('first'), business('second')]) {
  const admin = { uid: 'root', status: 'active', platformRole: 'superadmin', memberships: {} };
  let repository, businessAt, triageAt, putBusiness, putUser, firestore;
  if (kind === 'memory') {
    repository = createMemoryRepository(); await repository.putUser('root', admin);
    for (const value of values) await repository.putBusiness(value.id, value);
    businessAt = id => repository.getBusiness(id); triageAt = async id => (await repository.listCatalogueTriage()).find(row => row.id === id) || null;
    putBusiness = value => repository.putBusiness(value.id, value); putUser = value => repository.putUser('root', value);
  } else {
    firestore = transactionalFirestore(); repository = createFirestoreCatalogueTriageRecords(firestore);
    const path = (collection, id) => 'nagabot/main/' + collection + '/' + id;
    firestore.records.set(path('users', 'root'), clone(admin));
    for (const value of values) firestore.records.set(path('businesses', value.id), clone(value));
    businessAt = async id => clone(firestore.records.get(path('businesses', id))); triageAt = async id => clone(firestore.records.get(path('catalogueTriage', id))) || null;
    putBusiness = async value => firestore.records.set(path('businesses', value.id), clone(value)); putUser = async value => firestore.records.set(path('users', 'root'), clone(value));
  }
  await repository.beginCatalogueTriageRun({ id: 'run-a', actorUid: 'root', at, limit: 10000 });
  if (firestore) firestore.accesses.length = 0;
  const batch = rows => repository.saveCatalogueTriageBatch({ actorUid: 'root', runId: 'run-a', at, rows });
  const row = (value, patch = {}) => { const { id, expectedFingerprint, next, result } = save(value, patch); return { id, expectedFingerprint, next, result }; };
  return { repository, values, batch, row, businessAt, triageAt, putBusiness, putUser, firestore };
}

for (const kind of ['memory', 'firestore']) {
  test(kind + ' batch publishes and records metadata in one lease, and a repeated batch is a no-op', async () => {
    const h = await batchFixture(kind), [first, second] = h.values;
    const rows = [h.row(first), h.row(second, { next: null, result: { status: 'incomplete', reasons: [], missingFields: ['address'] } })];
    const result = await h.batch(rows);
    assert.equal(result.saved.length, 2); assert.deepEqual(result.skipped, []);
    assert.equal(result.saved[0].business.publicationStatus, 'published'); assert.equal(result.saved[1].business, null);
    assert.equal(result.saved[0].triage.appliedAt, at); assert.equal(result.saved[1].triage.appliedAt, undefined);
    assert.equal(result.state.run.checked, 2); assert.equal(result.state.run.approved, 1); assert.equal(result.state.run.enriched, 1); assert.equal(result.state.run.evidenceRequests, 0);
    assert.deepEqual(await h.businessAt(second.id), second);
    const repeated = await h.batch(rows);
    assert.deepEqual(repeated.saved.map(entry => entry.triage), result.saved.map(entry => entry.triage));
    assert.ok(repeated.saved.every(entry => entry.business === null)); assert.deepEqual(repeated.state, result.state); assert.deepEqual(repeated.skipped, []);
    if (h.firestore) {
      const calls = h.firestore.accesses.filter(entry => entry.type === 'getAll'); assert.equal(calls.length, 2); assert.ok(calls.every(entry => entry.count === 6));
      assert.equal(h.firestore.accesses.filter(entry => entry.type === 'write' && entry.path.endsWith('/catalogueState/main')).length, 1);
      assert.equal(h.firestore.accesses.filter(entry => entry.type === 'write' && entry.path.endsWith('/catalogueTriageState/main')).length, 1);
    }
  });

  test(kind + ' batch skips CAS conflicts and managed or protected rows while preserving valid rows', async () => {
    const values = [business('changed'), { ...business('managed'), updatedBy: 'root' }, business('protected'), business('valid'), business('missing')];
    const h = await batchFixture(kind, values.slice(0, 4));
    const changed = { ...values[0], phone: '62999991234', updatedBy: 'root' }; await h.putBusiness(changed);
    const result = await h.batch(values.map(value => h.row(value, value.id === 'protected' ? { next: next(value, { partner: true }) } : {})));
    assert.deepEqual(result.skipped, [{ id: 'changed', code: 'triage_record_changed' }, { id: 'managed', code: 'triage_preserve_managed_record' }, { id: 'protected', code: 'triage_protected_field' }, { id: 'missing', code: 'triage_record_changed' }]);
    assert.equal(result.saved.length, 1); assert.equal(result.saved[0].triage.id, 'valid'); assert.equal(result.state.run.checked, 1);
    assert.deepEqual(await h.businessAt('changed'), changed); assert.deepEqual(await h.businessAt('managed'), values[1]); assert.deepEqual(await h.businessAt('protected'), values[2]);
    for (const id of ['changed', 'managed', 'protected', 'missing']) assert.equal(await h.triageAt(id), null);
  });

  test(kind + ' batch rejects duplicates, unsafe IDs, malformed rows and batches outside 1–20 before writes', async () => {
    const values = Array.from({ length: 21 }, (_, index) => business('local-' + index)), h = await batchFixture(kind, values);
    const row = h.row(values[0]), invalid = [[], [row, row], [{ ...row, id: '../outside' }], [{ ...row, id: '' }], [{ ...row, expectedFingerprint: 'old' }], [{ ...row, next: undefined }], [{ ...row, result: [] }], values.map(value => h.row(value))];
    for (const rows of invalid) await assert.rejects(h.batch(rows), { code: 'triage_invalid_batch', status: 422 });
    assert.equal((await h.repository.getCatalogueTriageState()).run.checked, 0); assert.deepEqual(await h.businessAt(values[0].id), values[0]);
    if (h.firestore) assert.equal(h.firestore.accesses.length, 0);
    const accepted = await h.batch(values.slice(0, 20).map(value => h.row(value, { next: null })));
    assert.equal(accepted.saved.length, 20); assert.equal(accepted.state.run.checked, 20);
    if (h.firestore) assert.deepEqual(h.firestore.accesses.find(entry => entry.type === 'getAll'), { type: 'getAll', count: 42 });
  });

  test(kind + ' a revoked actor or expired lease aborts the entire batch without advancing state', async () => {
    const h = await batchFixture(kind), rows = h.values.map(value => h.row(value));
    await h.putUser({ uid: 'root', status: 'suspended', platformRole: 'superadmin' });
    await assert.rejects(h.batch(rows), { code: 'superadmin_required', status: 403 });
    await h.putUser({ uid: 'root', status: 'active', platformRole: 'superadmin' });
    await assert.rejects(h.repository.saveCatalogueTriageBatch({ actorUid: 'root', runId: 'run-a', at: '2026-12-03T20:05:00.000Z', rows }), { code: 'triage_run_expired' });
    for (const value of h.values) { assert.deepEqual(await h.businessAt(value.id), value); assert.equal(await h.triageAt(value.id), null); }
    assert.equal((await h.repository.getCatalogueTriageState()).run.checked, 0);
    if (h.firestore) assert.equal(h.firestore.accesses.filter(entry => entry.type === 'write').length, 0);
  });

  test(kind + ' invalid normalized business data fails atomically even after an otherwise valid row', async () => {
    const h = await batchFixture(kind), [first, second] = h.values;
    await assert.rejects(h.batch([h.row(first), h.row(second, { next: next(second, { category: 'invalid' }) })]), { code: 'invalid_business' });
    for (const value of h.values) { assert.deepEqual(await h.businessAt(value.id), value); assert.equal(await h.triageAt(value.id), null); }
    assert.equal((await h.repository.getCatalogueTriageState()).run.checked, 0);
    if (h.firestore) assert.equal(h.firestore.accesses.filter(entry => entry.type === 'write').length, 0);
  });
}

test('Firestore batch reads the actor transactionally so revocation before commit causes retry and no publication', async () => {
  const h = await batchFixture('firestore');
  h.firestore.beforeCommit(() => h.firestore.records.set('nagabot/main/users/root', { uid: 'root', status: 'suspended', platformRole: 'superadmin' }));
  await assert.rejects(h.batch(h.values.map(value => h.row(value))), { code: 'superadmin_required', status: 403 });
  for (const value of h.values) { assert.deepEqual(await h.businessAt(value.id), value); assert.equal(await h.triageAt(value.id), null); }
  assert.equal((await h.repository.getCatalogueTriageState()).run.checked, 0);
  assert.equal(h.firestore.accesses.filter(entry => entry.type === 'getAll').length, 2);
});
