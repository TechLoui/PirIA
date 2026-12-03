import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { Readable } from 'node:stream';
import sharp from 'sharp';
import { createTenantMediaService, processTenantMediaImage, validateTenantMediaPhotos } from '../src/nagabot/tenant-media.js';
import { createMemoryTenantMediaStorage, createFirebaseTenantMediaStorage, createConfiguredTenantMediaStorage, createUnavailableTenantMediaStorage, tenantMediaObjectPath } from '../src/nagabot/adapters/tenant-media-storage.js';
import { createMemoryRepository, createFirestoreRepository } from '../src/nagabot/repository.js';
import { createTenantProfileService } from '../src/nagabot/profile.js';

const png = await sharp({ create: { width: 48, height: 32, channels: 3, background: '#377352' } }).png().toBuffer();
const image = { base64: png.toString('base64'), mime: 'image/png', caption: 'Jardim do estabelecimento', attribution: 'Acervo próprio fictício', rightsConfirmed: true };
const now = () => Date.parse('2026-12-03T18:00:00.000Z');
const clone = value => value == null ? value : structuredClone(value);
function firestore() {
  const records = new Map(); let queue = Promise.resolve();
  const snapshot = path => ({ id: path.split('/').at(-1), exists: records.has(path), data: () => clone(records.get(path)) });
  const doc = path => ({ path, id: path.split('/').at(-1), collection: name => collection(path + '/' + name), get: async () => snapshot(path), create: async value => { if (records.has(path)) throw Object.assign(Error('exists'), { code: 6 }); records.set(path, clone(value)); } });
  const collection = path => ({ doc: id => doc(path + '/' + id), limit() { return this; }, async get() { const docs = [...records.keys()].filter(key => key.startsWith(path + '/') && key.split('/').length === path.split('/').length + 1).map(snapshot); return { docs, size: docs.length }; } });
  const db = { projectId: 'unit-test-no-network', collection, runTransaction(work) { const next = queue.then(async () => { const writes = [], value = await work({ get: ref => ref.get(), set: (ref, data) => writes.push([ref.path, clone(data)]) }); writes.forEach(([path, value]) => records.set(path, value)); return value; }); queue = next.catch(() => {}); return next; } };
  return { db, repository: createFirestoreRepository(db), records };
}
async function fixture({ repository = createMemoryRepository(), storage = createMemoryTenantMediaStorage(), processImage } = {}) {
  await repository.createTenant({ id: 'a', name: 'Negócio A', status: 'active' }); await repository.createTenant({ id: 'b', name: 'Negócio B', status: 'active' });
  await repository.putUser('root', { platformRole: 'superadmin', status: 'active', memberships: {} }); await repository.putUser('owner', { platformRole: 'tenant', status: 'active', memberships: { a: 'admin' } }); await repository.putUser('other', { platformRole: 'tenant', status: 'active', memberships: { b: 'admin' } }); await repository.putUser('operator', { platformRole: 'tenant', status: 'active', memberships: { a: 'operator' } });
  const profiles = createTenantProfileService({ repository, now });
  await profiles.save('owner', 'a', { businessName: 'Negócio A', businessCategory: 'hospedagem', summary: 'Uma apresentação fictícia para testes.', phone: '+55 62 99999-9999' });
  await profiles.save('other', 'b', { businessName: 'Negócio B', businessCategory: 'hospedagem', summary: 'Outro estabelecimento fictício.', phone: '+55 62 98888-8888' });
  const service = createTenantMediaService({ repository, storage, now, ...(processImage ? { processImage } : {}) });
  const version = async () => (await repository.getTenant('a')).businessProfile.version;
  return { repository, storage, service, profiles, version, upload: async (patch = {}) => service.upload('owner', 'a', { ...image, expectedVersion: await version(), ...patch }) };
}

test('Sharp decodifica, gira, reduz para 1600 e remove EXIF antes do WebP', async () => {
  const source = await sharp({ create: { width: 3200, height: 1800, channels: 3, background: '#486f5a' } }).withMetadata({ orientation: 6 }).withExifMerge({ IFD0: { Artist: 'PRIVATE-METADATA' } }).jpeg().toBuffer();
  const result = await processTenantMediaImage({ base64: source.toString('base64'), mime: 'image/jpeg' }), metadata = await sharp(result.bytes).metadata();
  assert.equal(metadata.format, 'webp'); assert.equal(result.width, 900); assert.equal(result.height, 1600); assert.equal(metadata.exif, undefined); assert.equal(metadata.icc, undefined); assert.equal(metadata.orientation, undefined); assert.ok(!result.bytes.includes(Buffer.from('PRIVATE-METADATA')));
});

test('servidor rejeita MIME falso, SVG, base64 inválido, imagem acima de 8 MB/24 MP e animação', async () => {
  for (const raw of [{ base64: image.base64, mime: 'image/jpeg' }, { base64: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>').toString('base64'), mime: 'image/png' }, { base64: 'data:image/png;base64,' + image.base64, mime: 'image/png' }, { base64: 'not-base64', mime: 'image/png' }, { base64: 'A'.repeat(Math.ceil((8 * 1024 * 1024 + 3) / 3) * 4), mime: 'image/png' }]) await assert.rejects(processTenantMediaImage(raw), { code: 'tenant_media_invalid' });
  const large = await sharp({ create: { width: 6001, height: 4000, channels: 3, background: '#ffffff' } }).png({ compressionLevel: 1 }).toBuffer();
  await assert.rejects(processTenantMediaImage({ base64: large.toString('base64'), mime: 'image/png' }), { code: 'tenant_media_invalid' });
  const pixels = Buffer.alloc(16 * 32 * 3); for (let index = 0; index < 16 * 32; index++) pixels[index * 3 + (index < 16 * 16 ? 0 : 2)] = 255;
  const animated = await sharp(pixels, { raw: { width: 16, height: 32, channels: 3, pageHeight: 16 } }).webp({ loop: 0, delay: [100, 100] }).toBuffer();
  assert.equal((await sharp(animated).metadata()).pages, 2); await assert.rejects(processTenantMediaImage({ base64: animated.toString('base64'), mime: 'image/webp' }), { code: 'tenant_media_invalid' });
});

test('upload em memória anexa foto privada e retorna metadados sem caminho/token do storage', async () => {
  const f = await fixture(), before = await f.version(), result = await f.upload();
  assert.notEqual(result.profileVersion, before); assert.equal(result.photoCount, 1); assert.equal(result.photo.attached, true); assert.equal(result.photo.status, 'ready'); assert.equal(result.profile.status, 'draft'); assert.equal(result.profile.photos[0].url, result.photo.url);
  assert.match(result.photo.url, /^https:\/\/piritur\.com\.br\/painel\/api\/piria\/media\/a\//);
  assert.equal(result.photo.previewUrl, `/painel/api/nagabot/tenants/a/media/${result.photo.id}/content`);
  assert.ok(!JSON.stringify(result).includes('piritur/tenants/')); assert.ok(!JSON.stringify(result).includes('generation')); assert.ok(!JSON.stringify(result).includes('firebaseStorageDownloadTokens'));
  const content = await f.service.content('owner', 'a', result.photo.id); assert.equal((await sharp(content.bytes).metadata()).format, 'webp'); assert.equal(content.bytes.length, result.photo.sizeBytes); assert.equal(content.contentType, 'image/webp');
  await assert.rejects(f.service.publicContent('a', result.photo.id), { status: 404 });
});

test('autorização e pertencimento são conferidos antes de gravar ou mostrar conteúdo', async () => {
  let puts = 0; const memory = createMemoryTenantMediaStorage(), storage = { ...memory, put: async value => { puts++; return memory.put(value); } }, f = await fixture({ storage });
  for (const actor of ['other', 'operator', { uid: 'other', platformRole: 'superadmin' }]) await assert.rejects(f.service.upload(actor, 'a', { ...image, expectedVersion: await f.version() }), { status: 403 });
  assert.equal(puts, 0); const result = await f.upload();
  await assert.rejects(f.service.content('other', 'a', result.photo.id), { status: 403 }); await assert.rejects(f.service.content('other', 'b', result.photo.id), { status: 404 });
  assert.equal((await f.service.list('operator', 'a')).media.length, 1);
  await f.repository.putUser('owner', { platformRole: 'tenant', status: 'inactive', memberships: { a: 'admin' } }); await assert.rejects(f.service.list('owner', 'a'), { status: 403 });
});

test('versão obsoleta e autorização de uso ausente não gravam objetos', async () => {
  let puts = 0; const memory = createMemoryTenantMediaStorage(), f = await fixture({ storage: { ...memory, put: async value => { puts++; return memory.put(value); } } });
  for (const patch of [{ expectedVersion: 'old-version' }, { rightsConfirmed: false }, { attribution: '' }, { objectPath: 'other-tenant' }]) await assert.rejects(f.upload(patch));
  assert.equal(puts, 0); assert.equal((await f.service.list('owner', 'a')).media.length, 0);
});

test('perfil preserva fotos anexadas ao salvar outros dados e rejeita URLs gerenciadas alheias', async () => {
  const f = await fixture(), uploaded = await f.upload();
  const updated = await f.profiles.save('owner', 'a', { summary: 'Resumo editado preservando a imagem existente.', expectedVersion: uploaded.profileVersion }); assert.equal(updated.photos[0].url, uploaded.photo.url);
  await assert.rejects(f.profiles.save('owner', 'a', { summary: 'Conflito', expectedVersion: uploaded.profileVersion }), { code: 'profile_version_changed' });
  const b = await f.repository.getTenant('b');
  for (const url of [uploaded.photo.url.replace('/media/a/', '/media/b/'), uploaded.photo.url.replace('piritur.com.br', 'evil.example'), uploaded.photo.url.replace(uploaded.photo.id, randomUUID()), uploaded.photo.url + '?token=bad', new URL(uploaded.photo.previewUrl, 'https://piritur.com.br').href]) await assert.rejects(f.profiles.save('other', 'b', { photos: [{ url, sourceUrl: 'https://example.test/fonte', caption: '', attribution: 'Acervo' }], expectedVersion: b.businessProfile.version }), { code: 'tenant_media_invalid' });
  assert.doesNotThrow(() => validateTenantMediaPhotos('a', [{ url: 'https://example.test/foto.jpg' }], []));
});

test('12 fotos incluem URLs manuais e reservas simultâneas, sem exceder a quota', async () => {
  const processed = await processTenantMediaImage(image), memory = createMemoryTenantMediaStorage(); let release, puts = 0; const wait = new Promise(resolve => { release = resolve; });
  const f = await fixture({ processImage: async () => processed, storage: { ...memory, put: async value => { puts++; await wait; return memory.put(value); } } });
  await f.profiles.save('owner', 'a', { photos: Array.from({ length: 11 }, (_, index) => ({ url: `https://example.test/${index}.jpg`, sourceUrl: 'https://example.test', caption: '', attribution: 'Acervo' })) });
  const raw = { ...image, expectedVersion: await f.version() }, first = f.service.upload('owner', 'a', raw); await new Promise(resolve => setImmediate(resolve));
  await assert.rejects(f.service.upload('owner', 'a', raw), { code: 'tenant_media_invalid' }); assert.equal(puts, 1); release(); await first;
  assert.equal((await f.service.list('owner', 'a')).photoCount, 12); await assert.rejects(f.upload(), { code: 'tenant_media_invalid' });
});

test('concorrência de versões em Firestore descarta só a reserva perdedora e preserva o anexo confirmado', async () => {
  const db = firestore(), memory = createMemoryTenantMediaStorage(), processed = await processTenantMediaImage(image); let puts = 0, removes = 0, release; const gate = new Promise(resolve => { release = resolve; });
  const storage = { ...memory, put: async value => { puts++; if (puts === 2) release(); await gate; return memory.put(value); }, remove: async value => { removes++; return memory.remove(value); } };
  const f = await fixture({ repository: db.repository, storage, processImage: async () => processed }), raw = { ...image, expectedVersion: await f.version() };
  const other = createTenantMediaService({ repository: createFirestoreRepository(db.db), storage, now, processImage: async () => processed });
  const results = await Promise.allSettled([f.service.upload('owner', 'a', raw), other.upload('owner', 'a', raw)]); assert.equal(results.filter(value => value.status === 'fulfilled').length, 1); assert.equal(removes, 1);
  const winner = results.find(value => value.status === 'fulfilled').value.photo, restarted = createTenantMediaService({ repository: createFirestoreRepository(db.db), storage, now });
  assert.equal((await restarted.list('owner', 'a')).photoCount, 1); assert.ok((await restarted.content('owner', 'a', winner.id)).bytes.length > 0);
});

test('remoção/restauração exige versão e confirmação; publicação anterior só muda após revisão', async () => {
  const f = await fixture(), uploaded = await f.upload(), id = uploaded.photo.id;
  await f.repository.updateTenant('a', current => ({ ...current, catalogueBusinessId: 'tenant-a' }));
  await f.repository.putBusiness('tenant-a', { id: 'tenant-a', tenantId: 'a', publicationStatus: 'published', photos: [{ url: uploaded.photo.url, reviewStatus: 'approved', displayAllowed: true, provider: 'official_website' }] });
  assert.ok((await f.service.publicContent('a', id)).bytes.length);
  await assert.rejects(f.service.detach('owner', 'a', id, { expectedVersion: await f.version() }), { code: 'tenant_media_invalid' });
  const detached = await f.service.detach('owner', 'a', id, { confirm: true, expectedVersion: await f.version() }); assert.equal(detached.photoCount, 0); assert.equal(detached.media[0].attached, false);
  assert.ok((await f.service.publicContent('a', id)).bytes.length); // Existing approved catalogue snapshot is preserved.
  await f.repository.putBusiness('tenant-a', { id: 'tenant-a', tenantId: 'a', publicationStatus: 'published', photos: [] }); await assert.rejects(f.service.publicContent('a', id), { status: 404 });
  const restored = await f.service.attach('owner', 'a', id, { confirm: true, expectedVersion: detached.profileVersion }); assert.equal(restored.photoCount, 1); assert.equal(restored.profile.status, 'draft');
  await assert.rejects(f.service.detach('owner', 'a', id, { confirm: true, expectedVersion: detached.profileVersion }), { code: 'tenant_media_version_changed' });
});

test('proxy público exige catálogo publicado, proprietário correto e foto aprovada/exibível', async () => {
  const f = await fixture(), uploaded = await f.upload(); await f.repository.updateTenant('a', current => ({ ...current, catalogueBusinessId: 'tenant-a' }));
  for (const patch of [{ publicationStatus: 'draft' }, { tenantId: 'b' }, { photos: [{ url: uploaded.photo.url, reviewStatus: 'pending', displayAllowed: true }] }, { photos: [{ url: uploaded.photo.url, reviewStatus: 'approved', displayAllowed: false }] }]) {
    await f.repository.putBusiness('tenant-a', { id: 'tenant-a', tenantId: 'a', publicationStatus: 'published', photos: [{ url: uploaded.photo.url, reviewStatus: 'approved', displayAllowed: true }], ...patch }); await assert.rejects(f.service.publicContent('a', uploaded.photo.id), { status: 404 });
  }
});

test('falha de storage ou revogação durante upload não anexa nem torna o blob público', async () => {
  for (const revoke of [false, true]) {
    const memory = createMemoryTenantMediaStorage(); let f;
    f = await fixture({ storage: { ...memory, async put(value) { if (!revoke) throw Error('PRIVATE storage'); const result = await memory.put(value); await f.repository.putUser('owner', { platformRole: 'tenant', status: 'inactive', memberships: { a: 'admin' } }); return result; } } });
    await assert.rejects(f.upload(), error => !String(error).includes('PRIVATE')); const tenant = await f.repository.getTenant('a'); assert.equal(tenant.businessProfile.photos.length, 0); assert.equal(tenant.mediaFiles[0].status, 'failed');
  }
});

test('falha de confirmação após commit não apaga o blob que já foi anexado', async () => {
  const f = await fixture(), original = f.repository.updateTenant.bind(f.repository); let failed = false;
  f.repository.updateTenant = async (id, build) => { const result = await original(id, build); if (!failed && result.mediaFiles?.some(row => row.status === 'ready')) { failed = true; throw Error('PRIVATE lost acknowledgement'); } return result; };
  await assert.rejects(f.upload(), error => error.code === 'tenant_media_storage_unavailable' && !String(error).includes('PRIVATE'));
  const state = await f.service.list('owner', 'a'); assert.equal(state.photoCount, 1); assert.equal(state.media.length, 1); assert.ok((await f.service.content('owner', 'a', state.media[0].id)).bytes.length);
});

test('bucket inexistente ou público deixa upload desabilitado sem criar bucket ou alterar IAM', async () => {
  let files = 0;
  const absent = await createFirebaseTenantMediaStorage({ bucket: { getMetadata: async () => { throw Object.assign(Error('private'), { code: 404 }); }, file() { files++; } } }); assert.equal(absent.reason, 'bucket_not_found');
  const exposed = await createFirebaseTenantMediaStorage({ bucket: { getMetadata: async () => [{ iamConfiguration: { uniformBucketLevelAccess: { enabled: true } } }], iam: { getPolicy: async () => [{ bindings: [{ members: ['allUsers'] }] }] }, file() { files++; } } }); assert.equal(exposed.reason, 'private_bucket_required'); assert.equal(files, 0);
  const f = await fixture({ storage: createUnavailableTenantMediaStorage('bucket_not_configured') }); assert.equal((await f.service.list('owner', 'a')).storage.configured, false); await assert.rejects(f.upload(), { code: 'tenant_media_storage_unavailable' }); assert.equal((await f.repository.getTenant('a')).mediaFiles, undefined);
  let probes = 0; const unconfigured = await createConfiguredTenantMediaStorage({ env: {}, bucket: { getMetadata() { probes++; } } }); assert.equal(unconfigured.configured, false); assert.equal(probes, 0);
});

test('adapter Firebase usa objetos privados imutáveis e leitura limitada, sem URLs ou tokens públicos', async () => {
  const bytes = (await processTenantMediaImage(image)).bytes, path = tenantMediaObjectPath('a', randomUUID()); let saved, deletion;
  const bucket = { getMetadata: async () => [{ iamConfiguration: { uniformBucketLevelAccess: { enabled: true }, publicAccessPrevention: 'enforced' } }], file(name) { assert.equal(name, path); return { async save(buffer, options) { assert.deepEqual(buffer, bytes); saved = options; }, async getMetadata() { return [{ contentType: 'image/webp', size: bytes.length, generation: '123' }]; }, createReadStream() { return Readable.from([bytes]); }, async delete(options) { deletion = options; } }; } };
  const storage = await createFirebaseTenantMediaStorage({ bucket }); assert.equal(storage.configured, true); assert.deepEqual(await storage.put({ objectPath: path, bytes }), { generation: '123' }); assert.equal(saved.preconditionOpts.ifGenerationMatch, 0); assert.equal(saved.metadata.cacheControl, 'private, no-store'); assert.equal(saved.predefinedAcl, undefined); assert.equal(JSON.stringify(saved).includes('firebaseStorageDownloadTokens'), false);
  assert.deepEqual(await storage.get({ objectPath: path, generation: '123' }), bytes); await storage.remove({ objectPath: path, generation: '123' }); assert.equal(deletion.ifGenerationMatch, '123'); await assert.rejects(storage.get({ objectPath: '../private' }));
});

test('bucket sem UBLA aceita IAM privado verificável e aplica ACL private só nos novos objetos', async () => {
  const bytes = (await processTenantMediaImage(image)).bytes, path = tenantMediaObjectPath('a', randomUUID()); let saved, iamChecks = 0, fileCalls = 0;
  const bucket = {
    getMetadata: async () => [{ iamConfiguration: { uniformBucketLevelAccess: { enabled: false }, publicAccessPrevention: 'inherited' } }],
    iam: { async getPolicy() { iamChecks++; return [{ bindings: [{ role: 'roles/storage.admin', members: ['serviceAccount:test@example.test'] }] }]; } },
    file(name) { fileCalls++; assert.equal(name, path); return { async save(buffer, options) { assert.deepEqual(buffer, bytes); saved = options; }, async getMetadata() { return [{ contentType: 'image/webp', size: bytes.length, generation: '456' }]; } }; },
  };
  const adapter = await createFirebaseTenantMediaStorage({ bucket }); assert.equal(adapter.configured, true); assert.equal(iamChecks, 1); assert.equal(fileCalls, 0);
  await adapter.put({ objectPath: path, bytes }); assert.equal(saved.predefinedAcl, 'private'); assert.equal(saved.preconditionOpts.ifGenerationMatch, 0); assert.equal(saved.metadata.cacheControl, 'private, no-store'); assert.equal(saved.metadata.contentType, 'image/webp'); assert.ok(!JSON.stringify(saved).includes('firebaseStorageDownloadTokens')); assert.equal(fileCalls, 1);
});

test('IAM público, ilegível ou malformado impede uploads em bucket sem UBLA', async () => {
  let files = 0;
  for (const policy of [{ bindings: [{ members: ['allUsers'] }] }, { bindings: [{ members: ['allAuthenticatedUsers'] }] }, { bindings: [{ members: 'not-an-array' }] }, {}, null, new Error('unavailable')]) {
    const bucket = { getMetadata: async () => [{ iamConfiguration: { uniformBucketLevelAccess: { enabled: false }, publicAccessPrevention: 'inherited' } }], iam: { getPolicy: async () => { if (policy instanceof Error) throw policy; return [policy]; } }, file() { files++; } };
    const adapter = await createFirebaseTenantMediaStorage({ bucket }); assert.equal(adapter.configured, false); assert.equal(adapter.reason, 'private_bucket_required');
  }
  assert.equal(files, 0);
});
