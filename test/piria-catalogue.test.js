import test from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes, createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { createCatalogueService, normalizeBusiness, loadBundledBusinesses } from '../src/nagabot/catalogue.js';
import { researchFingerprint } from '../src/nagabot/catalogue-seed.js';
import { catalogueTriageFingerprint } from '../src/nagabot/catalogue-triage-records.js';
import { createMemoryRepository, createFirestoreRepository } from '../src/nagabot/repository.js';
import { createNagabotApp } from '../src/nagabot/app.js';
import { createNagabotAuth } from '../src/nagabot/auth.js';
import { createVault } from '../src/nagabot/vault.js';

const business = (id = 'pousada-oficial', patch = {}) => ({ id, name: 'Pousada da Serra', category: 'hospedagem', summary: 'Hospedagem em Pirenópolis com informações confirmadas no site oficial.', city: 'Pirenópolis', state: 'GO', website: 'https://pousada.example/', sources: [{ url: 'https://pousada.example/contato', title: 'Site oficial', checkedAt: '2026-12-02' }], verifiedAt: '2026-12-02', publicationStatus: 'published', ...patch });
test('the internal city snapshot equals the public paginated projection and excludes drafts and private fields',async()=>{
 const repository=createMemoryRepository();let reads=0;const list=repository.listBusinesses;repository.listBusinesses=async()=>{reads++;return list();};
 const catalogue=createCatalogueService({repository,seed:[business('a'),business('b',{publicationStatus:'draft'}),business('c')]});
 const rows=await catalogue.listPublicSnapshot(),page=await catalogue.listPublic({pageSize:'100'});
 assert.deepEqual(rows,page.businesses);assert.equal(rows.length,2);assert.equal(reads,1);assert.ok(rows.every(r=>r.publicationStatus===undefined&&r.updatedBy===undefined));
});
async function fixture({ seed = [business()], now } = {}) {
  const repository = createMemoryRepository();
  await repository.putUser('admin', { uid: 'admin', platformRole: 'superadmin', status: 'active', memberships: {} });
  await repository.putUser('operator', { uid: 'operator', status: 'active', memberships: { unrelated: 'admin' } });
  const catalogue = createCatalogueService({ repository, seed, ...(now ? { now } : {}) });
  return { catalogue, repository };
}

test('public catalogue shares approved city facts across categories and excludes drafts and private tenant data', async () => {
  const { catalogue } = await fixture({ seed: [business(), business('restaurante', { name: 'Café Pirenópolis', category: 'gastronomia', summary: 'Culinária regional para visitantes de Pirenópolis.', tenantId: 'private-tenant', internalNotes: 'Private commercial briefing', partner: true, bookingBenefit: true }), business('draft', { publicationStatus: 'draft' }), business('archived', { publicationStatus: 'archived' })] });
  const result = await catalogue.listPublic({ q: 'cafe', pageSize: '1' });
  assert.equal(result.total, 1); assert.equal(result.businesses[0].id, 'restaurante');
  assert.equal(result.businesses[0].bookingStatus, 'integration_pending');
  assert.ok(!JSON.stringify(result).includes('private-tenant')); assert.ok(!JSON.stringify(result).includes('Private commercial'));
  assert.ok(!Object.hasOwn(result.businesses[0], 'tenantId')); assert.ok(!Object.hasOwn(result.businesses[0], 'publicationStatus'));
  assert.equal((await catalogue.listPublic({})).total, 2);
  assert.equal((await catalogue.listPublic({ category: 'hospedagem' })).total, 1);
});

test('only active platform superadmins can inspect or change private catalogue records', async () => {
  const { catalogue, repository } = await fixture();
  for (const actor of ['operator', 'missing']) {
    await assert.rejects(() => catalogue.listAdmin(actor, {}), { status: 403 });
    await assert.rejects(() => catalogue.getAdmin(actor, 'pousada-oficial'), { status: 403 });
    await assert.rejects(() => catalogue.summaryAdmin(actor), { status: 403 });
    await assert.rejects(() => catalogue.save(actor, 'new', business('new')), { status: 403 });
  }
  await repository.putUser('admin', { uid: 'admin', platformRole: 'superadmin', status: 'suspended' });
  await assert.rejects(() => catalogue.save('admin', 'new', business('new')), { status: 403 });
});

test('admin coverage summary includes private backlog totals without exposing company notes or bypassing cache', async () => {
  const pending = { url: 'https://pousada.example/pending.jpg', sourceUrl: 'https://pousada.example/', caption: 'Conferir' };
  const approved = { ...pending, url: 'https://pousada.example/approved.jpg', attribution: 'Pousada oficial', reviewStatus: 'approved', displayAllowed: true };
  const seed = [
    business('published', { mapsUrl: 'https://maps.google.com/?cid=123456', location: { latitude: -15.85, longitude: -48.95 }, photos: [approved] }),
    business('draft', { category: 'gastronomia', publicationStatus: 'draft', internalNotes: 'private-backlog-note', photos: [pending, { ...approved, provider: 'google_places' }] }),
    business('archived', { publicationStatus: 'archived', photos: [{ ...approved, displayAllowed: false }] }),
  ];
  const { repository } = await fixture({ seed });
  let reads = 0; const original = repository.listBusinesses;
  repository.listBusinesses = async () => { reads++; return original(); };
  const catalogue = createCatalogueService({ repository, seed });
  const summary = await catalogue.summaryAdmin('admin');
  assert.deepEqual(Object.fromEntries(Object.entries(summary).filter(([key]) => key !== 'categories')), { total: 3, published: 1, draft: 1, archived: 1, withMaps: 1, withCoordinates: 1, photosPending: 1, photosApproved: 1 });
  assert.deepEqual(summary.categories.find(category => category.id === 'hospedagem'), { id: 'hospedagem', label: 'Pousadas e hotéis', total: 2, published: 1, draft: 0 });
  assert.deepEqual(summary.categories.find(category => category.id === 'gastronomia'), { id: 'gastronomia', label: 'Restaurantes e cafés', total: 1, published: 0, draft: 1 });
  assert.ok(!JSON.stringify(summary).includes('private-backlog-note'));
  assert.equal((await catalogue.listPublic()).total, 1); assert.equal(reads, 1);
  await repository.putUser('admin', { uid: 'admin', platformRole: 'superadmin', status: 'suspended' });
  await assert.rejects(() => catalogue.summaryAdmin('admin'), { status: 403 });
});

test('editor overrides persist separately, invalidate the shared cache and survive new service instances', async () => {
  const { catalogue, repository } = await fixture();
  assert.equal((await catalogue.listPublic()).total, 1);
  const updated = await catalogue.save('admin', 'pousada-oficial', business('pousada-oficial', { name: 'Novo nome oficial', publicationStatus: 'draft', internalNotes: 'Em revisão' }));
  assert.equal(updated.updatedBy, 'admin'); assert.equal((await repository.listBusinesses()).length, 1);
  assert.equal((await catalogue.listPublic()).total, 0);
  assert.equal((await catalogue.getAdmin('admin', 'pousada-oficial')).internalNotes, 'Em revisão');
  assert.equal((await createCatalogueService({ repository, seed: [business()] }).listPublic()).total, 0);
  assert.equal((await catalogue.listAdmin('admin', { publicationStatus: 'draft' })).total, 1);
});

test('catalogue reads coalesce and reuse cached overrides without consuming external provider requests', async () => {
  let clock = 0, reads = 0;
  const { repository } = await fixture();
  const list = repository.listBusinesses;
  repository.listBusinesses = async () => { reads++; return list(); };
  const catalogue = createCatalogueService({ repository, seed: [business()], now: () => clock });
  await Promise.all(Array.from({ length: 12 }, () => catalogue.listPublic())); assert.equal(reads, 1);
  clock = 59999; await catalogue.listPublic(); assert.equal(reads, 1);
  clock = 60000; await catalogue.listPublic(); assert.equal(reads, 2);
});

test('publishing requires provenance; unsupported fields, unsafe links, forged IDs and invalid pagination fail closed', async () => {
  const { catalogue } = await fixture();
  const patches = [{ sources: [] }, { verifiedAt: '' }, { website: 'javascript:alert(1)' }, { website: 'https://username:password@example.com' }, { website: 'https://127.0.0.1' }, { website: 'https://service.internal/' }, { photos: [{ url: 'https://cdn.example/photo.jpg' }] }, { sources: [{ url: 'https://example.com', title: 'Official', checkedAt: '2026-02-30' }] }, { partner: false, bookingBenefit: true }, { category: 'bank' }, { city: 'Goiânia' }, { apiKey: 'must-not-save' }, { id: 'wrong' }];
  for (const patch of patches) assert.throws(() => normalizeBusiness(business('safe', patch), 'safe'), { status: 422 });
  for (const query of [{ pageSize: '10000' }, { page: '0' }, { page: ['1', '2'] }, { category: 'unknown' }, { q: { nested: 'bad' } }, { publicationStatus: 'draft' }, { tenantId: 'unrelated' }]) await assert.rejects(() => catalogue.listPublic(query), { status: 422 });
  await assert.rejects(() => catalogue.save('admin', '../other', business('../other')), { status: 422 });
  await assert.rejects(() => catalogue.save('admin', 'linked', business('linked', { tenantId: 'not-existing' })), { code: 'tenant_not_found' });
});

test('an explicitly unverified publication retains provenance and does not invent a verification date', async () => {
  const unverified = normalizeBusiness(business('directory-listing', {
    summary: 'Cadastro informativo de um estabelecimento no catálogo da cidade.',
    verifiedAt: '', verificationStatus: 'unverified', internalNotes: 'Informações ainda não confirmadas',
  }), 'directory-listing');
  assert.equal(unverified.publicationStatus, 'published');
  assert.equal(unverified.verificationStatus, 'unverified');
  assert.equal(unverified.verifiedAt, '');
  assert.equal(unverified.sources[0].checkedAt, '2026-12-02');
  assert.equal(unverified.partner, false); assert.equal(unverified.bookingBenefit, false); assert.equal(unverified.tenantId, null);
  const { catalogue } = await fixture({ seed: [unverified, business('documented'), business('hidden', { publicationStatus: 'draft', verifiedAt: '', verificationStatus: 'unverified' })] });
  const result = await catalogue.listPublic();
  assert.equal(result.total, 2);
  const publicListing = result.businesses.find(row => row.id === 'directory-listing');
  assert.equal(publicListing.verificationStatus, 'unverified'); assert.equal(publicListing.verifiedAt, '');
  assert.equal(result.businesses.find(row => row.id === 'documented').verificationStatus, 'documented');
  assert.ok(!Object.hasOwn(publicListing, 'internalNotes')); assert.ok(!Object.hasOwn(publicListing, 'tenantId'));
  assert.equal(publicListing.bookingStatus, 'not_enabled');
  const datedButUnverified = normalizeBusiness(business('dated', { verificationStatus: 'unverified' }), 'dated');
  assert.equal(datedButUnverified.verifiedAt, '2026-12-02');
  const datedCatalogue = (await fixture({ seed: [datedButUnverified] })).catalogue;
  assert.equal((await datedCatalogue.listPublic()).businesses[0].verificationStatus, 'unverified');
});

test('open listings do not bypass source, summary, date syntax or verification-status validation', () => {
  const listing = business('listed', { verificationStatus: 'unverified', verifiedAt: '' });
  for (const patch of [{ sources: [] }, { summary: 'Curto' }, { verifiedAt: '2026-02-30' }, { verificationStatus: null }, { verificationStatus: true }, { verificationStatus: 'verified' }, { verificationStatus: 'documented' }]) {
    assert.throws(() => normalizeBusiness({ ...listing, ...patch }, listing.id), { code: 'invalid_business', status: 422 });
  }
  assert.throws(() => normalizeBusiness(business('legacy-no-date', { verifiedAt: '' }), 'legacy-no-date'), { status: 422 });
  assert.equal(normalizeBusiness(business('documented', { verificationStatus: 'documented' }), 'documented').verificationStatus, 'documented');
});

test('optional verification status preserves the exact legacy bundle schema and persisted fingerprints', async () => {
  const bundle = JSON.parse(await readFile(new URL('../data/pirenopolis/businesses.json', import.meta.url), 'utf8'));
  const legacy = bundle.businesses.filter(row => !Object.hasOwn(row, 'verificationStatus'));
  assert.ok(legacy.length > 0);
  for (const record of legacy) {
    const expected = createHash('sha256').update(JSON.stringify(record)).digest('hex');
    assert.deepEqual(normalizeBusiness(record, record.id), record);
    assert.equal(researchFingerprint(record), expected); assert.equal(catalogueTriageFingerprint(record), expected);
  }
  const record = legacy[0];
  assert.deepEqual(normalizeBusiness({ ...record, verificationStatus: undefined }, record.id), record);
});

test('a catalogue partner cannot enable or modify tenant checkout and public results never promise live reservations', async () => {
  const { catalogue, repository } = await fixture();
  await repository.createTenant({ id: 'tenant-a', name: 'Cliente parceiro', salesEnabled: false, modules: { checkout: false } });
  await catalogue.save('admin', 'partner', business('partner', { partner: true, bookingBenefit: true, tenantId: 'tenant-a' }));
  const item = (await catalogue.listPublic()).businesses.find(record => record.id === 'partner');
  assert.equal(item.bookingStatus, 'integration_pending');
  assert.deepEqual(await repository.getTenant('tenant-a'), { id: 'tenant-a', name: 'Cliente parceiro', salesEnabled: false, modules: { checkout: false } });
});

test('researched base grows with sourced drafts while public catalogue contains only reviewed businesses', async () => {
  const records = await loadBundledBusinesses();
  assert.ok(records.length >= 19);
  assert.equal(new Set(records.map(record => record.id)).size, records.length);
  assert.ok(records.filter(record => record.category === 'hospedagem').length >= 8);
  assert.ok(records.filter(record => record.category === 'gastronomia').length >= 8);
  assert.ok(records.filter(record => record.category === 'passeios').length >= 3);
  for (const record of records) {
    assert.equal(record.city, 'Pirenópolis'); assert.equal(record.state, 'GO'); assert.ok(record.sources.length > 0);
    if (record.publicationStatus === 'published') { if(record.verificationStatus!=='unverified')assert.ok(record.verifiedAt); assert.ok(record.summary.length >= 10); }
    for (const source of record.sources) { assert.equal(new URL(source.url).protocol, 'https:'); assert.match(source.checkedAt, /^\d{4}-\d{2}-\d{2}$/); }
    assert.equal(record.tenantId, null);
  }
  assert.deepEqual(records.filter(record => record.partner || record.bookingBenefit).map(record => record.id), ['pousada-casa-zanotto']);
  const { repository } = await fixture();
  const catalogue = createCatalogueService({ repository });
  const result = await catalogue.listPublic({ pageSize: 100 });
  assert.equal(result.total, records.filter(record => record.publicationStatus === 'published').length);
  assert.equal(result.businesses.length, Math.min(result.total, 100));
  const zanotto = (await catalogue.listPublic({q:'Casa Zanotto'})).businesses.find(record => record.id === 'pousada-casa-zanotto');
  assert.equal(zanotto.partner, true); assert.equal(zanotto.bookingBenefit, true); assert.equal(zanotto.bookingStatus, 'integration_pending');
  assert.ok(!JSON.stringify(result).includes('internalNotes')); assert.ok(!JSON.stringify(result).includes('tenantId'));
  assert.ok(!JSON.stringify(result).includes('Vínculo com cliente'));
  assert.deepEqual(await loadBundledBusinesses(new URL('./fixtures/nonexistent-catalogue.json', import.meta.url)), []);
});

test('invalid persisted overrides cannot inject unknown fields into public catalogue or change stored identity', async () => {
  const { repository } = await fixture();
  await repository.putBusiness('injected', { ...business('injected'), sealedCredentials: 'secret-never-public' });
  const catalogue = createCatalogueService({ repository, seed: [business()] });
  await assert.rejects(() => catalogue.listPublic(), error => error.code === 'invalid_business' && !error.message.includes('secret-never-public'));
  await assert.rejects(() => repository.putBusiness('injected', business('different')), { code: 'IDENTITY_MISMATCH' });
});

test('Firestore catalogue reads use bounded pages under the preserved namespace and do not touch tenant credentials', async () => {
  const records = new Map(Array.from({ length: 515 }, (_, i) => [`nagabot/main/businesses/item-${String(i).padStart(4, '0')}`, { id: `item-${String(i).padStart(4, '0')}` }]));
  records.set('nagabot/main/catalogueState/main', { revision: 'initial' });
  const paths = [], pageSizes = [];
  const doc = path => ({ path, id: path.split('/').at(-1), collection: key => collection(`${path}/${key}`), async get() { paths.push(path); return snap(path); } });
  const snap = path => ({ id: path.split('/').at(-1), exists: records.has(path), data: () => structuredClone(records.get(path)) });
  const collection = (path, limit = Infinity, after = '') => ({
    doc: id => doc(`${path}/${id}`), orderBy: key => { assert.equal(key, '__name__'); return collection(path, limit, after); },
    limit: max => { pageSizes.push(max); return collection(path, max, after); }, startAfter: cursor => collection(path, limit, cursor.id),
    async get() { paths.push(path); const keys = [...records.keys()].filter(key => key.startsWith(path + '/') && key.split('/').at(-1) > after).sort().slice(0, limit); return { size: keys.length, docs: keys.map(snap) }; },
  });
  const db = { projectId: 'fut-ia-97aeb', collection, async runTransaction(fn) { return fn({ get: ref => ref.get(), set: (ref, value) => { paths.push(ref.path); records.set(ref.path, structuredClone(value)); } }); } };
  const repository = createFirestoreRepository(db);
  assert.equal((await repository.listBusinesses()).length, 515); assert.deepEqual(pageSizes, [250, 250, 250]);
  const copied = await repository.listBusinesses(); copied.pop();
  assert.equal((await repository.listBusinesses()).length, 515);
  assert.deepEqual(pageSizes, [250, 250, 250]);
  // A write from another instance invalidates the shared revision.
  await createFirestoreRepository(db).putBusiness('saved', { id: 'saved', name: 'Empresa editada' });
  assert.equal((await repository.getBusiness('saved')).name, 'Empresa editada');
  assert.equal((await repository.listBusinesses()).length, 516);
  assert.deepEqual(pageSizes, [250, 250, 250, 250, 250, 250]);
  await assert.rejects(() => repository.putBusiness('saved', { id: 'another' }), { code: 'IDENTITY_MISMATCH' });
  assert.ok(paths.every(path => path.startsWith('nagabot/main/businesses') || path === 'nagabot/main/catalogueState/main'));
});

test('HTTP serves sanitized public catalogue without login, with protected editor and origin checks', async t => {
  const repository = createMemoryRepository(), publicUrl = 'http://localhost:8093';
  const auth = createNagabotAuth({ repository, publicUrl, demo: true });
  const { app } = createNagabotApp({ repository, auth, vault: createVault({ masterKey: randomBytes(32) }), publicUrl, catalogueOptions: { seed: [business()] } });
  const server = app.listen(0, '127.0.0.1'); await new Promise(resolve => server.once('listening', resolve));
  t.after(() => new Promise(resolve => { server.closeAllConnections(); server.close(resolve); }));
  const origin = `http://127.0.0.1:${server.address().port}`;
  const publicResult = await fetch(origin + '/api/piria/catalogue'); assert.equal(publicResult.status, 200); assert.equal((await publicResult.json()).total, 0);
  const directoryResult = await fetch(origin + '/api/piria/directory'); assert.equal(directoryResult.status, 200);
  const directory = await directoryResult.json(); assert.equal(directory.total, 0,'Published companies without a trial or payment stay private');
  assert.ok(!JSON.stringify(directory).includes('tenantId')); assert.ok(!JSON.stringify(directory).includes('internalNotes'));
  assert.equal((await fetch(origin + '/api/piria/directory?publicationStatus=draft')).status, 422);
  const explore = await fetch(origin + '/explorar'); assert.equal(explore.status, 200); assert.ok(explore.headers.get('content-type').includes('text/html'));
  const exploreMarkup = await explore.text(); assert.match(exploreMarkup, /id="public-catalogue"/); assert.match(exploreMarkup, /catalogue\.js/); assert.match(exploreMarkup, /PirIA/);
  assert.equal((await fetch(origin + '/api/nagabot/admin/catalogue')).status, 401);
  assert.equal((await fetch(origin + '/api/nagabot/admin/catalogue/summary')).status, 401);
  const login = await fetch(origin + '/api/nagabot/auth/demo', { method: 'POST', headers: { Origin: publicUrl, 'Content-Type': 'application/json' }, body: '{}' });
  const cookie = login.headers.get('set-cookie').split(';')[0];
  const headers = { Cookie: cookie, Origin: publicUrl, 'Content-Type': 'application/json' };
  const editor = await fetch(origin + '/api/nagabot/admin/catalogue', { headers }); assert.equal(editor.status, 200);
  const summary = await fetch(origin + '/api/nagabot/admin/catalogue/summary', { headers }); assert.equal(summary.status, 200); assert.equal((await summary.json()).total, 1);
  const denied = await fetch(origin + '/api/nagabot/admin/catalogue/added', { method: 'PUT', headers: { ...headers, Origin: 'https://attacker.example' }, body: JSON.stringify(business('added')) }); assert.equal(denied.status, 403);
  const saved = await fetch(origin + '/api/nagabot/admin/catalogue/added', { method: 'PUT', headers, body: JSON.stringify(business('added')) }); assert.equal(saved.status, 200);
  assert.equal((await (await fetch(origin + '/api/piria/catalogue')).json()).total, 0);
  assert.equal((await (await fetch(origin + '/api/nagabot/admin/catalogue', { headers })).json()).total, 2);
  const health = await (await fetch(origin + '/api/health')).json(); assert.equal(health.service, 'PirIA'); assert.equal(health.runtime.catalogue, true); assert.equal(health.runtime.whatsapp, false);
});
