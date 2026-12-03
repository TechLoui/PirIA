import test from 'node:test';
import assert from 'node:assert/strict';
import sharp from 'sharp';
import { createMemoryRepository, createFirestoreRepository } from '../src/nagabot/repository.js';
import { createTenantProfileService } from '../src/nagabot/profile.js';
import { createTenantPublicationService } from '../src/nagabot/tenant-publication.js';
import { createTenantMediaService } from '../src/nagabot/tenant-media.js';
import { createMemoryTenantMediaStorage } from '../src/nagabot/adapters/tenant-media-storage.js';
import { createCatalogueService } from '../src/nagabot/catalogue.js';

const at = '2026-12-03T18:00:00.000Z', now = () => Date.parse(at), clone = value => value == null ? value : structuredClone(value);
function firestore() {
  const records = new Map(); let queue = Promise.resolve();
  const snapshot = path => ({ id: path.split('/').at(-1), exists: records.has(path), data: () => clone(records.get(path)) });
  const doc = path => ({ path, id: path.split('/').at(-1), collection: name => collection(path + '/' + name), get: async () => snapshot(path), create: async value => { if (records.has(path)) throw Object.assign(Error('exists'), { code: 6 }); records.set(path, clone(value)); } });
  const collection = path => ({ doc: id => doc(path + '/' + id), limit() { return this; }, async get() { const docs = [...records.keys()].filter(key => key.startsWith(path + '/') && key.split('/').length === path.split('/').length + 1).map(snapshot); return { docs, size: docs.length }; } });
  const db = { projectId: 'unit-test-no-network', collection, runTransaction(work) { const next = queue.then(async () => { const writes = [], value = await work({ get: ref => ref.get(), set: (ref, data) => writes.push([ref.path, clone(data)]) }); writes.forEach(([path, value]) => records.set(path, value)); return value; }); queue = next.catch(() => {}); return next; } };
  return { db, repository: createFirestoreRepository(db), records };
}

async function fixture(repository = createMemoryRepository()) {
  await repository.createTenant({ id: 'a', name: 'Estabelecimento de teste', status: 'active' });
  await repository.putUser('root', { platformRole: 'superadmin', status: 'active', memberships: {} });
  await repository.putUser('owner', { platformRole: 'tenant', status: 'active', memberships: { a: 'admin' } });
  const profiles = createTenantProfileService({ repository, now });
  await profiles.save('owner', 'a', { businessName: 'Estabelecimento de teste', businessCategory: 'hospedagem', summary: 'Descrição fictícia do estabelecimento para testar a revisão.', website: 'https://example.test/pousada', mapsUrl: 'https://www.google.com/maps/place/Pirenopolis', serviceNotes: 'PRIVATE-INTERNAL-SERVICE-NOTES', reservationUrl: 'https://booking.example.test/private-channel' });
  const service = createTenantPublicationService({ repository, now });
  const version = async () => (await repository.getTenant('a')).businessProfile.version;
  const publish = async patch => service.publishAdmin('root', 'a', { confirm: true, expectedVersion: await version(), ...patch });
  return { repository, profiles, service, version, publish };
}

test('revisão prévia destaca bloqueios sem publicar nem expor orientações privadas', async () => {
  const f = await fixture(), review = await f.service.getAdmin('root', 'a');
  assert.equal(review.canPublish, false); assert.equal(review.status, 'draft'); assert.equal(review.blockers[0].code, 'profile_not_submitted');
  assert.equal(review.business.name, 'Estabelecimento de teste'); assert.ok(!JSON.stringify(review).includes('PRIVATE-INTERNAL')); assert.ok(!JSON.stringify(review).includes('private-channel')); assert.equal(await f.repository.getBusiness('tenant-a'), null);
  await f.profiles.submit('owner', 'a'); const ready = await f.service.getAdmin('root', 'a'); assert.equal(ready.canPublish, true); assert.deepEqual(ready.blockers, []);
});

test('publica snapshot canônico, vincula cliente e preserva o conteúdo privado somente no perfil', async () => {
  const f = await fixture(); await f.profiles.submit('owner', 'a'); const version = await f.version(), result = await f.publish();
  const tenant = await f.repository.getTenant('a'), business = await f.repository.getBusiness('tenant-a');
  assert.equal(result.businessId, 'tenant-a'); assert.equal(result.profileVersion, version); assert.equal(result.status, 'published');
  assert.equal(tenant.catalogueBusinessId, business.id); assert.equal(tenant.businessProfile.status, 'published'); assert.equal(tenant.businessProfile.version, version); assert.equal(business.profileVersion, version); assert.equal(business.tenantId, 'a');
  assert.equal(business.verifiedAt, '2026-12-03'); assert.deepEqual(business.sources.map(value => value.url), ['https://example.test/pousada', 'https://www.google.com/maps/place/Pirenopolis']); assert.equal(business.partner, false); assert.equal(business.bookingBenefit, false);
  assert.equal(tenant.businessProfile.serviceNotes, 'PRIVATE-INTERNAL-SERVICE-NOTES'); assert.equal(Object.hasOwn(business, 'serviceNotes'), false); assert.ok(!JSON.stringify(result).includes('PRIVATE-INTERNAL')); assert.ok(!JSON.stringify(business).includes('PRIVATE-INTERNAL')); assert.ok(!JSON.stringify(business).includes('private-channel'));
});

test('só administrador geral persistido pode revisar/publicar; role enviada no request é ignorada', async () => {
  const f = await fixture(); await f.profiles.submit('owner', 'a');
  for (const actor of ['owner', { uid: 'owner', platformRole: 'superadmin' }]) { await assert.rejects(f.service.getAdmin(actor, 'a'), { status: 403 }); await assert.rejects(f.service.publishAdmin(actor, 'a', { confirm: true, expectedVersion: await f.version() }), { status: 403 }); }
  await f.repository.putUser('root', { platformRole: 'superadmin', status: 'inactive', memberships: {} }); await assert.rejects(f.publish(), { status: 403 }); assert.equal(await f.repository.getBusiness('tenant-a'), null);
});

test('confirmação, versão atual e envio para revisão são obrigatórios; nunca aceita campos extras', async () => {
  const f = await fixture(); await assert.rejects(f.publish(), { code: 'profile_not_submitted' }); await f.profiles.submit('owner', 'a');
  for (const patch of [{ confirm: false }, { business: { partner: true } }, { source: 'inventada' }]) await assert.rejects(f.publish(patch), { code: 'invalid_profile_publication' });
  for (const patch of [{ expectedVersion: '' }, { expectedVersion: 'old' }, { expectedVersion: 42 }]) await assert.rejects(f.publish(patch), { code: 'profile_version_conflict' });
  assert.equal(await f.repository.getBusiness('tenant-a'), null); assert.equal((await f.repository.getTenant('a')).businessProfile.status, 'submitted');
});

test('exige fonte real informada e crédito em cada foto manual antes de aprovar', async () => {
  const f = await fixture(); await f.profiles.save('owner', 'a', { website: '', mapsUrl: '', phone: '+55 62 99999-9999' }); await f.profiles.submit('owner', 'a');
  const preview = await f.service.getAdmin('root', 'a'); assert.equal(preview.business, null); assert.ok(preview.blockers.some(value => value.code === 'profile_publication_source_required')); await assert.rejects(f.publish(), { code: 'profile_publication_source_required' });
  await f.profiles.save('owner', 'a', { instagram: 'https://www.instagram.com/example', photos: [{ url: 'https://example.test/foto.webp', sourceUrl: 'https://example.test/acervo', attribution: '', caption: 'Foto de teste' }] }); await f.profiles.submit('owner', 'a'); await assert.rejects(f.publish(), { code: 'profile_photo_rights_required' });
  await f.profiles.save('owner', 'a', { photos: [{ url: 'https://example.test/foto.webp', sourceUrl: 'https://example.test/acervo', attribution: 'Acervo autorizado de teste', caption: 'Foto de teste' }] }); await f.profiles.submit('owner', 'a'); const result = await f.publish(); assert.equal(result.business.photos[0].reviewStatus, 'approved'); assert.equal(result.business.photos[0].displayAllowed, true);
});

test('upload só fica público após publicação atômica e sai do ar após revisão removendo a foto', async () => {
  const f = await fixture(), media = createTenantMediaService({ repository: f.repository, storage: createMemoryTenantMediaStorage(), now });
  const png = await sharp({ create: { width: 32, height: 32, channels: 3, background: '#387457' } }).png().toBuffer();
  const uploaded = await media.upload('owner', 'a', { base64: png.toString('base64'), mime: 'image/png', caption: 'Imagem sintética', attribution: 'Acervo fictício autorizado', rightsConfirmed: true, expectedVersion: await f.version() });
  await assert.rejects(media.publicContent('a', uploaded.photo.id), { status: 404 }); await f.profiles.submit('owner', 'a'); await f.publish(); assert.ok((await media.publicContent('a', uploaded.photo.id)).bytes.length > 0);
  const first = await f.repository.getBusiness('tenant-a'); await media.detach('owner', 'a', uploaded.photo.id, { confirm: true, expectedVersion: await f.version() }); assert.ok((await media.publicContent('a', uploaded.photo.id)).bytes.length > 0); assert.deepEqual(await f.repository.getBusiness('tenant-a'), first);
  await f.profiles.submit('owner', 'a'); await f.publish(); await assert.rejects(media.publicContent('a', uploaded.photo.id), { status: 404 }); assert.equal((await f.repository.getBusiness('tenant-a')).photos.length, 0);
});

test('publicação rejeita URL gerenciada de outro cliente', async () => {
  const f = await fixture();
  await f.repository.updateTenant('a', tenant => ({ ...tenant, businessProfile: { ...tenant.businessProfile, status: 'submitted', photos: [{ url: 'https://nagabot-production.up.railway.app/api/piria/media/b/8795d223-3bce-4df1-84c2-fb91c345a099', caption: '', sourceUrl: 'https://example.test/foto', attribution: 'Acervo' }] } }));
  await assert.rejects(f.publish(), { code: 'tenant_media_invalid' }); assert.equal(await f.repository.getBusiness('tenant-a'), null);
});

test('foto gerenciada exige registro de autorização válido, presente e não futuro', async () => {
  const f = await fixture(), media = createTenantMediaService({ repository: f.repository, storage: createMemoryTenantMediaStorage(), now });
  const png = await sharp({ create: { width: 8, height: 8, channels: 3, background: '#668874' } }).png().toBuffer();
  await media.upload('owner', 'a', { base64: png.toString('base64'), mime: 'image/png', caption: '', attribution: 'Acervo fictício', rightsConfirmed: true, expectedVersion: await f.version() }); await f.profiles.submit('owner', 'a');
  for (const rightsConfirmedAt of [undefined, '2026-12-03', '2026-12-04T18:00:00.000Z']) {
    await f.repository.updateTenant('a', tenant => ({ ...tenant, mediaFiles: tenant.mediaFiles.map(row => ({ ...row, rightsConfirmedAt: rightsConfirmedAt || '' })) }));
    await assert.rejects(f.publish(), { code: 'profile_photo_rights_required' }); assert.equal(await f.repository.getBusiness('tenant-a'), null);
  }
  await f.repository.updateTenant('a', tenant => ({ ...tenant, mediaFiles: tenant.mediaFiles.map(row => ({ ...row, rightsConfirmedAt: at })) })); assert.equal((await f.publish()).business.photos.length, 1);
});

test('cliente suspenso não pode ter perfil publicado, mesmo com revisão enviada', async () => {
  const f = await fixture(); await f.profiles.submit('owner', 'a'); await f.repository.updateTenant('a', tenant => ({ ...tenant, status: 'suspended' }));
  assert.ok((await f.service.getAdmin('root', 'a')).blockers.some(value => value.code === 'tenant_suspended')); await assert.rejects(f.publish(), { code: 'profile_version_conflict' }); assert.equal(await f.repository.getBusiness('tenant-a'), null);
});

for (const provider of ['memory', 'firestore']) test(`${provider}: duas publicações da mesma versão são idempotentes e alterações posteriores não sobrescrevem snapshot`, async () => {
  const db = provider === 'firestore' ? firestore() : null, f = await fixture(db?.repository); await f.profiles.submit('owner', 'a'); const version = await f.version(), raw = { confirm: true, expectedVersion: version };
  const results = await Promise.all([f.service.publishAdmin('root', 'a', raw), f.service.publishAdmin('root', 'a', raw)]); assert.equal(results[0].publishedAt, results[1].publishedAt);
  const before = await f.repository.getBusiness('tenant-a'), restarted = createTenantPublicationService({ repository: db ? createFirestoreRepository(db.db) : f.repository, now: () => now() + 3600000 });
  await restarted.publishAdmin('root', 'a', raw); assert.deepEqual(await f.repository.getBusiness('tenant-a'), before);
  await f.profiles.save('owner', 'a', { summary: 'Nova descrição ainda em revisão.' }); await f.profiles.submit('owner', 'a'); await assert.rejects(restarted.publishAdmin('root', 'a', raw), { code: 'profile_version_conflict' }); assert.deepEqual(await f.repository.getBusiness('tenant-a'), before);
  await f.publish(); assert.equal((await f.repository.getBusiness('tenant-a')).summary, 'Nova descrição ainda em revisão.'); assert.equal((await f.repository.getBusiness('tenant-a')).createdAt, before.createdAt);
});

for (const provider of ['memory', 'firestore']) test(`${provider}: transação revalida administrador e versão imediatamente antes de publicar`, async () => {
  const db = provider === 'firestore' ? firestore() : null, f = await fixture(db?.repository); await f.profiles.submit('owner', 'a'); const original = f.repository.publishTenantProfile.bind(f.repository); let action;
  const guarded = createTenantPublicationService({ repository: { ...f.repository, publishTenantProfile: async (...args) => { await action(); return original(...args); } }, now });
  action = () => f.repository.putUser('root', { platformRole: 'tenant', status: 'active', memberships: {} }); await assert.rejects(guarded.publishAdmin('root', 'a', { confirm: true, expectedVersion: await f.version() }), { status: 403 }); assert.equal(await f.repository.getBusiness('tenant-a'), null);
  await f.repository.putUser('root', { platformRole: 'superadmin', status: 'active', memberships: {} }); action = () => f.profiles.save('owner', 'a', { summary: 'Atualização que chegou durante a revisão.' });
  await assert.rejects(guarded.publishAdmin('root', 'a', { confirm: true, expectedVersion: await f.version() }), { code: 'profile_version_conflict' }); assert.equal(await f.repository.getBusiness('tenant-a'), null); assert.equal((await f.repository.getTenant('a')).businessProfile.status, 'draft');
});

test('catálogo público lê o snapshot publicado com a revisão confiável sem divulgar metadados privados', async () => {
  const f = await fixture(); await f.profiles.submit('owner', 'a'); await f.publish();
  const catalogue = createCatalogueService({ repository: f.repository, seed: [], now }), result = await catalogue.listPublic({});
  assert.equal(result.total, 1); assert.equal(result.businesses[0].id, 'tenant-a'); assert.equal(Object.hasOwn(result.businesses[0], 'profileVersion'), false); assert.equal(Object.hasOwn(result.businesses[0], 'internalNotes'), false);
});
