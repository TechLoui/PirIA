import test from 'node:test';
import assert from 'node:assert/strict';
import { createMemoryRepository } from '../src/nagabot/repository.js';
import { createCatalogueService, normalizeBusiness } from '../src/nagabot/catalogue.js';
import { createCatalogueTriageService, catalogueSourceCandidates } from '../src/nagabot/catalogue-triage.js';

const START = Date.parse('2026-12-03T21:00:00Z');
const draft = (id = 'serra', patch = {}) => ({
  id, name: 'Pousada ' + id.replaceAll('-', ' '), category: 'hospedagem', summary: '', address: '', city: 'Pirenópolis', state: 'GO',
  website: `https://${id}.com.br/`, sources: [{ url: `https://${id}.com.br/`, title: 'Site do local', checkedAt: '2026-12-02' }],
  verifiedAt: '', publicationStatus: 'draft', photos: [], partner: false, bookingBenefit: false, tenantId: null,
  ...patch,
});
const gate = () => { let resolve; const promise = new Promise(done => { resolve = done; }); return { promise, resolve }; };
const confirmation = (record, url, at, patch = {}) => ({
  url, checkedAt: new Date(at).toISOString(), kind: 'official', identityConfirmed: true, localityConfirmed: true,
  fields: { name: record.name, category: record.category, address: record.address || 'Rua dos Ipês, 100, Pirenópolis, GO', phone: '+5562999998888', website: record.website, ...patch.fields },
  summary: `${record.name} oferece hospedagem em Pirenópolis, Goiás, com informações apresentadas no canal do estabelecimento.`,
  ...patch,
});

async function fixture(records = [draft()], options = {}) {
  let clock = START;
  const repository = createMemoryRepository();
  await repository.putUser('admin', { uid: 'admin', status: 'active', platformRole: 'superadmin', memberships: {} });
  await repository.putUser('operator', { uid: 'operator', status: 'active', platformRole: null, memberships: {} });
  for (const raw of records) {
    const { updatedBy = 'piria-research-import', ...fields } = raw;
    await repository.putBusiness(raw.id, { ...normalizeBusiness(fields, raw.id), createdAt: new Date(START - 86400000).toISOString(), updatedAt: new Date(START - 86400000).toISOString(), updatedBy });
  }
  const catalogue = createCatalogueService({ repository, seed: [], now: () => clock });
  const calls = [];
  const service = createCatalogueTriageService({
    repository, catalogue, now: () => clock, loadConflictSeeds: async () => [],
    checkSource: async (record, { url }) => { calls.push({ id: record.id, url }); return confirmation(record, url, clock); },
    ...options,
  });
  return { repository, catalogue, service, calls, advance(ms) { clock += ms; }, get now() { return clock; } };
}

test('reading 127 records only classifies the snapshot, paginates, and never makes source requests', async () => {
  const rows = Array.from({ length: 127 }, (_, i) => draft('hotel-' + i, i < 10 ? { publicationStatus: 'published', summary: 'Hospedagem em Pirenópolis com informações do canal oficial.', verifiedAt: '2026-12-02' } : i < 12 ? { publicationStatus: 'archived' } : i < 15 ? { updatedBy: 'admin' } : {}));
  const h = await fixture(rows);
  const incomplete = await h.service.getAdmin('admin', { status: 'incomplete', page: '2', pageSize: '20' });
  assert.equal(incomplete.summary.total, 127); assert.equal(incomplete.summary.published, 10); assert.equal(incomplete.summary.archived, 2); assert.equal(incomplete.summary.review, 3); assert.equal(incomplete.summary.incomplete, 112);
  assert.equal(incomplete.total, 112); assert.equal(incomplete.pages, 6); assert.equal(incomplete.page, 2); assert.equal(incomplete.records.length, 20); assert.equal(incomplete.run, null);
  const review = await h.service.getAdmin('admin', { status: 'review' });
  assert.equal(review.total, 3); assert.ok(review.records.every(row => row.reasons.some(reason => reason.code === 'managed_record')));
  assert.equal((await h.service.getAdmin('admin', { status: 'ready' })).total, 0);
  assert.deepEqual(h.calls, []); assert.deepEqual(await h.repository.listCatalogueTriage(), []); assert.equal(await h.repository.getCatalogueTriageState(), null);
  await assert.rejects(h.service.getAdmin('operator'), { code: 'superadmin_required', status: 403 });
  await assert.rejects(h.service.getAdmin('admin', { status: 'published' }), { code: 'triage_invalid_filter' });
  await assert.rejects(h.service.getAdmin('admin', { page: '0' }), { code: 'triage_invalid_filter' });
});

test('asynchronous processing enriches and publishes one imported draft using confirmed facts, preserving photos and commercial flags', async () => {
  const photos = [{ url: 'https://serra.com.br/foto.jpg', sourceUrl: 'https://serra.com.br/', caption: 'Referência pendente', attribution: 'Pousada Serra', provider: 'official_website', reviewStatus: 'pending', displayAllowed: false }];
  const h = await fixture([draft('serra', { photos })], { networkEnabled: true });
  await h.service.startAdmin('admin', { limit: 1 });
  await h.service.waitForIdle();
  const saved = await h.repository.getBusiness('serra');
  assert.equal(saved.publicationStatus, 'published'); assert.equal(saved.updatedBy, 'piria-catalogue-triage'); assert.match(saved.summary, /oferece hospedagem/); assert.equal(saved.verifiedAt, '2026-12-03');
  assert.equal(saved.address, 'Rua dos Ipês, 100, Pirenópolis, GO'); assert.equal(saved.phone, '+5562999998888');
  assert.deepEqual(saved.photos, photos); assert.equal(saved.partner, false); assert.equal(saved.bookingBenefit, false); assert.equal(saved.tenantId, null);
  assert.equal(h.calls.length, 1); const state = await h.repository.getCatalogueTriageState();
  assert.equal(state.run.status, 'complete'); assert.equal(state.run.approved, 1); assert.equal(state.run.evidenceRequests, 1);
  const ready = await h.service.getAdmin('admin', { status: 'ready' });
  assert.equal(ready.records[0].id, 'serra'); assert.equal(ready.records[0].appliedAt, '2026-12-03T21:00:00.000Z');
  assert.equal((await h.catalogue.listPublic()).total, 1);
});

test('manual edits, tenant-linked records, partners and archives never enter the automatic writer', async () => {
  const rows = [
    draft('manual', { updatedBy: 'admin', summary: 'Texto da gestão.' }),
    draft('tenant', { tenantId: 'tenant-a' }),
    draft('partner', { partner: true, bookingBenefit: true }),
    draft('archived', { publicationStatus: 'archived' }),
  ];
  const h = await fixture(rows, { networkEnabled: true });
  const before = await h.repository.listBusinesses();
  await h.service.startAdmin('admin', { limit: 20 }); await h.service.waitForIdle();
  assert.deepEqual(await h.repository.listBusinesses(), before); assert.deepEqual(h.calls, []);
  assert.equal((await h.repository.getCatalogueTriageState()).run.checked, 0);
});

test('a contradictory source is placed in review without filling its disputed fields', async () => {
  const h = await fixture([draft()], {
    networkEnabled: true,
    checkSource: async (record, { url }) => confirmation(record, url, START, { fields: { name: record.name, category: 'gastronomia', address: 'Rua de Outro Negócio, 300, Pirenópolis, GO', phone: '+5562000001111', website: record.website } }),
  });
  const before = await h.repository.getBusiness('serra');
  await h.service.startAdmin('admin', { limit: 1 }); await h.service.waitForIdle();
  assert.deepEqual(await h.repository.getBusiness('serra'), before);
  const review = await h.service.getAdmin('admin', { status: 'review' });
  assert.equal(review.total, 1); assert.ok(review.records[0].reasons.some(reason => reason.code === 'source_category_conflict'));
  assert.equal((await h.repository.getCatalogueTriageState()).run.approved, 0);
});

test('network disabled does not fetch or publish, and automatic scheduling remains paused', async () => {
  const h = await fixture([draft()], { networkEnabled: false });
  const before = await h.repository.getBusiness('serra');
  await h.service.runDue('admin'); await h.service.waitForIdle();
  assert.deepEqual(h.calls, []); assert.deepEqual(await h.repository.getBusiness('serra'), before);
  assert.equal(await h.repository.getCatalogueTriageState(), null);
  await assert.rejects(h.service.startAdmin('admin', { limit: 1 }), { code: 'triage_network_disabled', status: 503 });
});

test('request budget is durable, max twenty source checks per run, and the scheduler pauses at the daily limit', async () => {
  const rows = Array.from({ length: 20 }, (_, i) => draft('hotel-' + i, { sources: [1, 2, 3].map(index => ({ url: `https://hotel-${i}.com.br/fonte-${index}`, title: 'Fonte', checkedAt: '2026-12-02' })) }));
  let checks = 0;
  const h = await fixture(rows, { networkEnabled: true, dailyLimit: 100, checkSource: async (_record, source) => { checks++; return { url: source.url, checkedAt: new Date(START).toISOString(), kind: 'unqualified', identityConfirmed: false, localityConfirmed: false, fields: {} }; } });
  await h.service.startAdmin('admin', { limit: 20 }); await h.service.waitForIdle();
  assert.equal(checks, 20); assert.equal((await h.repository.getCatalogueTriageState()).run.evidenceRequests, 20); assert.equal((await h.catalogue.listPublic()).total, 0);
  await assert.rejects(h.service.startAdmin('admin', { limit: 21 }), { code: 'triage_invalid_limit' });
  const daily = await fixture([draft('first'), draft('second')], { networkEnabled: true, dailyLimit: 1 });
  await daily.service.startAdmin('admin', { limit: 20 }); await daily.service.waitForIdle();
  const before = await daily.repository.getCatalogueTriageState();
  assert.equal(daily.calls.length, 1); assert.equal(before.budget.requests, 1); assert.equal(before.run.budgetExhausted, true); assert.equal(before.run.approved, 1);
  await daily.service.runDue('admin'); await daily.service.waitForIdle();
  assert.equal(daily.calls.length, 1); assert.equal((await daily.repository.getCatalogueTriageState()).run.id, before.run.id);
});

test('fresh source evidence is reused on a later incomplete pass without another request', async () => {
  let calls = 0;
  const h = await fixture([draft()], { networkEnabled: true, checkSource: async (record, { url }) => {
    calls++;
    return confirmation(record, url, START, { fields: { name: record.name, category: record.category, website: record.website } });
  } });
  await h.service.startAdmin('admin', { limit: 1 }); await h.service.waitForIdle();
  assert.equal(calls, 1); assert.equal((await h.repository.getBusiness('serra')).publicationStatus, 'draft');
  await h.service.startAdmin('admin', { limit: 1 }); await h.service.waitForIdle();
  assert.equal(calls, 1); assert.equal((await h.repository.getCatalogueTriageState()).run.checked, 0);
  h.advance(2 * 86400000);
  await h.service.startAdmin('admin', { limit: 1 }); await h.service.waitForIdle();
  assert.equal(calls, 1); assert.equal((await h.repository.getCatalogueTriageState()).run.evidenceRequests, 0); assert.equal((await h.repository.getCatalogueTriageState()).run.checked, 1);
});

test('a concurrent administrative edit wins over a source check already in flight', async () => {
  const entered = gate(), release = gate();
  const h = await fixture([draft()], { networkEnabled: true, checkSource: async (record, { url }) => { entered.resolve(); await release.promise; return confirmation(record, url, START); } });
  await h.service.startAdmin('admin', { limit: 1 }); await entered.promise;
  const current = await h.repository.getBusiness('serra');
  const manual = { ...current, summary: 'Texto revisado pela administração durante a pesquisa.', updatedBy: 'admin', updatedAt: '2026-12-03T21:00:01.000Z' };
  await h.repository.putBusiness('serra', manual); release.resolve(); await h.service.waitForIdle();
  assert.deepEqual(await h.repository.getBusiness('serra'), manual); assert.equal((await h.repository.getCatalogueTriageState()).run.approved, 0);
});

test('revoking the initiating actor stops the pending publication', async () => {
  const entered = gate(), release = gate();
  const h = await fixture([draft()], { networkEnabled: true, checkSource: async (record, { url }) => { entered.resolve(); await release.promise; return confirmation(record, url, START); } });
  await h.service.startAdmin('admin', { limit: 1 }); await entered.promise;
  await h.repository.putUser('admin', { uid: 'admin', status: 'suspended', platformRole: null, memberships: {} });
  release.resolve(); await h.service.waitForIdle();
  const saved = await h.repository.getBusiness('serra');
  assert.equal(saved.publicationStatus, 'draft'); assert.equal(saved.updatedBy, 'piria-research-import'); assert.equal(saved.summary, '');
  assert.equal((await h.repository.getCatalogueTriageState()).run.status, 'failed');
});

test('administrative ownership changed without changing content is still protected', async () => {
  const entered = gate(), release = gate();
  const h = await fixture([draft()], { networkEnabled: true, checkSource: async (record, { url }) => { entered.resolve(); await release.promise; return confirmation(record, url, START); } });
  await h.service.startAdmin('admin', { limit: 1 }); await entered.promise;
  const current = await h.repository.getBusiness('serra');
  const claimed = { ...current, updatedBy: 'admin', updatedAt: '2026-12-03T21:00:01.000Z' };
  await h.repository.putBusiness('serra', claimed); release.resolve(); await h.service.waitForIdle();
  assert.deepEqual(await h.repository.getBusiness('serra'), claimed); assert.equal((await h.repository.getCatalogueTriageState()).run.approved, 0);
});

test('changed research content invalidates the cached source evidence fingerprint', async () => {
  let checks = 0;
  const h = await fixture([draft()], { networkEnabled: true, checkSource: async (record, { url }) => {
    checks++;
    return confirmation(record, url, START, { fields: { name: record.name, category: record.category, website: record.website } });
  } });
  await h.service.startAdmin('admin', { limit: 1 }); await h.service.waitForIdle();
  assert.equal(checks, 1);
  const current = await h.repository.getBusiness('serra');
  await h.repository.putBusiness('serra', { ...current, name: 'Pousada Serra Renovada', updatedBy: 'piria-research-import' });
  h.catalogue.invalidate();
  await h.service.startAdmin('admin', { limit: 1 }); await h.service.waitForIdle();
  assert.equal(checks, 2); assert.equal((await h.repository.getCatalogueTriageState()).run.evidenceRequests, 1);
});

test('source candidates skip map/metadata/download links and cap the inspection list', () => {
  const urls = catalogueSourceCandidates(draft('serra', { sources: [
    { url: 'https://goias.cc/lugar/serra' }, { url: 'https://docs.overturemaps.org/' }, { url: 'https://openstreetmap.org/node/123' }, { url: 'https://maps.app.goo.gl/token' }, { url: 'https://serra.com.br/foto.jpg' },
    ...[1, 2, 3, 4, 5].map(i => ({ url: `https://serra.com.br/pagina-${i}` })),
  ] }));
  assert.equal(urls.length, 4); assert.deepEqual(urls, ['https://serra.com.br/', 'https://serra.com.br/pagina-1', 'https://serra.com.br/pagina-2', 'https://serra.com.br/pagina-3']);
});
