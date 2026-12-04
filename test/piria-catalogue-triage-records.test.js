import test from 'node:test';
import assert from 'node:assert/strict';
import { createMemoryRepository } from '../src/nagabot/repository.js';
import { normalizeBusiness } from '../src/nagabot/catalogue.js';
import { catalogueTriageFingerprint } from '../src/nagabot/catalogue-triage-records.js';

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
