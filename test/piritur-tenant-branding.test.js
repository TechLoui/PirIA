import test from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import sharp from 'sharp';
import { createTenantBrandingService } from '../src/nagabot/tenant-branding.js';
import { createMemoryTenantMediaStorage } from '../src/nagabot/adapters/tenant-media-storage.js';
import { createMemoryRepository, createFirestoreRepository } from '../src/nagabot/repository.js';
import { createTenantCrmService } from '../src/nagabot/crm.js';
import { createNagabotService } from '../src/nagabot/service.js';
import { createCatalogueService } from '../src/nagabot/catalogue.js';
import { createNagabotApp } from '../src/nagabot/app.js';
import { createVault } from '../src/nagabot/vault.js';

const png = await sharp({ create: { width: 360, height: 110, channels: 4, background: { r: 220, g: 180, b: 100, alpha: .4 } } }).png().toBuffer();
const payload = { base64: png.toString('base64'), mime: 'image/png', attribution: 'Acervo oficial da empresa', rightsConfirmed: true, expectedVersion: '' };
const logoOnlyBusiness = tenantId => ({ id: 'tenant-' + tenantId, tenantId, name: 'Cliente ' + tenantId, category: 'hospedagem', summary: 'Estabelecimento em Pirenópolis com apresentação documentada.', verifiedAt: '2026-12-04', sources: [{ url: 'https://example.test/' + tenantId, checkedAt: '2026-12-04' }], publicationStatus: 'published' });
const settle = () => new Promise(resolve => setImmediate(resolve));
function firestore() {
  const records = new Map(), accesses = []; let queue = Promise.resolve();
  const snap = (path, fields) => ({ id: path.split('/').at(-1), exists: records.has(path), data: () => {
    const value = structuredClone(records.get(path)); if (!value || !fields) return value;
    const projected = {}; for (const field of fields) { const parts = field.split('.'); let source = value; for (const part of parts) source = source?.[part]; if (source === undefined) continue; let target = projected; for (const part of parts.slice(0, -1)) target = target[part] ||= {}; target[parts.at(-1)] = source; } return projected;
  } });
  const doc = path => ({ path, id: path.split('/').at(-1), collection: name => collection(path + '/' + name), get: async () => { accesses.push({ path }); return snap(path); }, create: async value => { if (records.has(path)) throw Object.assign(Error('exists'), { code: 6 }); records.set(path, structuredClone(value)); } });
  const collection = (path, limit = Infinity, fields) => ({ path, doc: id => doc(path + '/' + id), orderBy: () => collection(path, limit, fields), limit: n => collection(path, n, fields), select: (...mask) => collection(path, limit, mask), get: async () => { accesses.push({ path, fields }); const docs = [...records.keys()].filter(key => key.startsWith(path + '/') && key.split('/').length === path.split('/').length + 1).slice(0, limit).map(key => snap(key, fields)); return { docs, size: docs.length }; } });
  return { records, accesses, db: { projectId: 'fut-ia-97aeb', collection, runTransaction(work) { const run = queue.then(async () => { const writes = []; let written = false; const result = await work({ get: async ref => { assert.equal(written, false); return ref.get(); }, set(ref, value) { written = true; writes.push([ref.path, structuredClone(value)]); } }); for (const [path, value] of writes) records.set(path, value); return result; }); queue = run.catch(() => {}); return run; } } };
}
async function fixture({ repository = createMemoryRepository(), storage = createMemoryTenantMediaStorage() } = {}) {
  const vault = createVault({ masterKey: randomBytes(32) });
  for (const id of ['a', 'b']) await repository.createTenant({ id, name: 'Cliente ' + id, status: 'active', mode: 'hospedagem', modules: { ia: true }, businessProfile: { version: 'profile-' + id, photos: [{ url: 'https://example.test/' + id + '/gallery.webp', caption: 'Foto existente' }] }, mediaFiles: [{ id: 'existing-gallery-' + id }], paymentProvider: null, salesEnabled: false });
  for (const [uid, platformRole, memberships] of [['root', 'superadmin', {}], ['owner', null, { a: 'admin' }], ['operator', null, { a: 'operator' }], ['other', null, { b: 'admin' }]]) await repository.putUser(uid, { status: 'active', email: uid + '@example.test', platformRole, memberships });
  const crm = createTenantCrmService({ repository, vault }); await crm.saveAdmin('root', 'a', { partnerStatus: 'active' });
  const options = { repository, storage, publicUrl: 'https://piritur.com.br/painel/' }, branding = createTenantBrandingService(options);
  return { repository, vault, storage, branding, options, crm, upload: extra => branding.upload('owner', 'a', { ...payload, ...extra }) };
}

test('an original transparent logo stays separate from the gallery and returns only safe same-domain metadata', async () => {
  const f = await fixture(), before = await f.repository.getTenant('a'), result = await f.upload({ displayTone: 'dark' });
  assert.equal(result.branding.logo.width, 360); assert.equal(result.branding.logo.height, 110); assert.equal(result.branding.logo.displayTone, 'dark'); assert.equal(result.branding.version, result.expectedVersion);
  assert.match(result.branding.logo.url, /^https:\/\/piritur\.com\.br\/painel\/api\/piria\/branding\/a\//); assert.match(result.branding.logo.previewUrl, /^\/painel\/api\/nagabot\/tenants\/a\/branding\//);
  assert.ok(!/objectPath|generation|sha256|uploadedBy|history|owner/.test(JSON.stringify(result)));
  const current = await f.repository.getTenant('a'); assert.deepEqual(current.businessProfile, before.businessProfile); assert.deepEqual(current.mediaFiles, before.mediaFiles); assert.equal(current.salesEnabled, false);
  const image = await f.branding.content('operator', 'a', result.branding.logo.id); assert.equal((await sharp(image.bytes).metadata()).hasAlpha, true);
  assert.deepEqual(await sharp(image.bytes).raw().toBuffer(), await sharp(png).raw().toBuffer(), 'Logo pixels and transparency remain unchanged at their original size');
  assert.deepEqual((await f.branding.publicContent('a', result.branding.logo.id)).bytes, image.bytes);
  const service = createNagabotService({ repository: f.repository, vault: f.vault });
  for (const safe of [await service.session('owner'), await service.listTenants('root'), await service.tenantState('operator', 'a')]) {
    const wire = JSON.stringify(safe); assert.ok(wire.includes(result.branding.logo.id)); assert.ok(!/objectPath|generation|rightsConfirmedAt|sha256|history/.test(wire));
  }
});

test('only admins upload, members read their own logo, and forged metadata/URLs/tones fail before storage writes', async () => {
  const f = await fixture();
  for (const [actor, tid] of [['other', 'a'], ['operator', 'a'], ['owner', 'b']]) await assert.rejects(f.branding.upload(actor, tid, payload), { status: 403 });
  for (const patch of [{ rightsConfirmed: false }, { attribution: '' }, { url: 'https://evil.example/logo.webp' }, { objectPath: 'someone-else' }, { displayTone: 'gradient' }, { palette: '#f00' }]) await assert.rejects(f.upload(patch), { code: 'tenant_branding_invalid' });
  assert.equal((await f.branding.get('owner', 'a')).branding.logo, null);
  const { branding } = await f.upload();
  await assert.rejects(f.branding.content('other', 'a', branding.logo.id), { status: 403 });
  await assert.rejects(f.branding.content('other', 'b', branding.logo.id), { status: 404 });
  await assert.rejects(f.branding.content('owner', 'a', 'not-a-logo-id'), { code: 'tenant_branding_not_found' });
});

test('replacement uses branding CAS, retires only the old descriptor and preserves unrelated profile/config versions', async () => {
  const f = await fixture(), first = await f.upload();
  await assert.rejects(f.upload(), { code: 'tenant_branding_version_changed' });
  const second = await f.upload({ expectedVersion: first.expectedVersion }); assert.notEqual(second.expectedVersion, first.expectedVersion); assert.notEqual(second.branding.logo.id, first.branding.logo.id);
  await assert.rejects(f.branding.content('owner', 'a', first.branding.logo.id), { status: 404 }); await assert.rejects(f.branding.publicContent('a', first.branding.logo.id), { status: 404 });
  const saved = await f.repository.getTenant('a'); assert.equal(saved.branding.history.length, 2); assert.equal(saved.businessProfile.version, 'profile-a'); assert.equal(saved.paymentProvider, null);
});

test('public logo bytes require an active matching tenant, active commercial partnership and complete owned receipt', async () => {
  const f = await fixture(), { branding } = await f.upload(), id = branding.logo.id;
  await f.crm.saveAdmin('root', 'a', { partnerStatus: 'inactive' }); await assert.rejects(f.branding.publicContent('a', id), { status: 404 });
  await f.crm.saveAdmin('root', 'a', { partnerStatus: 'active' }); await f.repository.updateTenant('a', value => ({ ...value, status: 'suspended' })); await assert.rejects(f.branding.publicContent('a', id), { status: 404 });
  await f.repository.updateTenant('a', value => ({ ...value, status: 'active', branding: { ...value.branding, logo: { ...value.branding.logo, objectPath: value.branding.logo.objectPath.replace(/\/[^/]+\.webp$/, '/ffffffff-ffff-ffff-ffff-ffffffffffff.webp') } } }));
  await assert.rejects(f.branding.publicContent('a', id), { status: 404 }); assert.equal((await f.branding.get('owner', 'a')).branding.logo, null);
});

test('uncertain storage failure keeps the old logo and never deletes any current or orphaned private object', async () => {
  const storage = createMemoryTenantMediaStorage(); let fail = false, removes = 0;
  const f = await fixture({ storage: { ...storage, put: async input => { const result = await storage.put(input); if (fail) throw Error('PRIVATE transport detail'); return result; }, remove: async () => { removes++; } } });
  const first = await f.upload(); fail = true;
  await assert.rejects(f.upload({ expectedVersion: first.expectedVersion }), error => error.code === 'tenant_branding_storage_unavailable' && !error.message.includes('PRIVATE'));
  const current = await f.branding.get('owner', 'a'); assert.equal(current.expectedVersion, first.expectedVersion); assert.equal(current.branding.logo.id, first.branding.logo.id); assert.equal(removes, 0);
  assert.equal((await f.repository.getTenant('a')).branding.history[1].status, 'failed'); await f.branding.content('owner', 'a', first.branding.logo.id);
});

test('a lost final acknowledgement recovers the committed logo without deleting or duplicating it', async () => {
  const f = await fixture(), original = f.repository.updateTenantBranding; let writes = 0;
  f.repository.updateTenantBranding = async (...args) => { const saved = await original(...args); if (++writes === 2) throw Error('lost acknowledgement'); return saved; };
  const result = await f.upload(); assert.ok(result.branding.logo); assert.equal((await f.repository.getTenant('a')).branding.history.length, 1); await f.branding.content('owner', 'a', result.branding.logo.id);
});

test('only one upload can reserve a version and authorization is rechecked atomically after storage returns', async () => {
  const storage = createMemoryTenantMediaStorage(); let resume, puts = 0;
  const pending = new Promise(resolve => { resume = resolve; }), f = await fixture({ storage: { ...storage, put: async value => { puts++; await pending; return storage.put(value); } } });
  const first = f.upload(); while (!puts) await settle();
  await assert.rejects(f.upload(), { code: 'tenant_branding_upload_pending' }); assert.equal(puts, 1);
  await f.repository.putUser('owner', { status: 'suspended', platformRole: null, memberships: { a: 'admin' } }); resume(); await assert.rejects(first, { status: 403 });
  assert.equal((await f.repository.getTenant('a')).branding.logo, null);
});

test('logos use a bounded durable history and corrupted blob contents never reach either content endpoint', async () => {
  const f = await fixture(); await f.repository.updateTenant('a', value => ({ ...value, branding: { history: Array.from({ length: 20 }, (_, index) => ({ id: String(index), status: 'failed' })) } }));
  await assert.rejects(f.upload(), { code: 'tenant_branding_history_limit' });
  const other = await fixture(), result = await other.upload(), corrupted = createTenantBrandingService({ ...other.options, storage: { ...other.storage, get: async () => Buffer.from('not-the-logo') } });
  await assert.rejects(corrupted.content('owner', 'a', result.branding.logo.id), { code: 'tenant_branding_storage_unavailable' });
  await assert.rejects(corrupted.publicContent('a', result.branding.logo.id), { code: 'tenant_branding_storage_unavailable' });
});

test('Firestore branding survives restart; partner logo projection joins two bounded queries without storage metadata', async () => {
  const wire = firestore(), f = await fixture({ repository: createFirestoreRepository(wire.db) }), result = await f.upload({ displayTone: 'dark' });
  const restarted = createTenantBrandingService({ ...f.options, repository: createFirestoreRepository(wire.db) }); await restarted.content('operator', 'a', result.branding.logo.id);
  wire.accesses.length = 0; const partners = await f.repository.listPublicPartners();
  assert.equal(wire.accesses.length, 2); assert.equal(partners[0].logo.url, result.branding.logo.url); assert.equal(partners[0].logo.displayTone, 'dark');
  assert.ok(!/objectPath|generation|sha256|uploadedBy|history|owner|rightsConfirmedAt/.test(JSON.stringify(partners)));
  const projected = wire.accesses.flatMap(value => value.fields || []); assert.ok(projected.includes('branding.logo.id')); assert.ok(!projected.some(key => /objectPath|history|generation/.test(key)));
  const catalogue = createCatalogueService({ repository: f.repository, seed: [logoOnlyBusiness('a'), logoOnlyBusiness('b')] });
  const publicResult = await catalogue.listPartners(); assert.equal(publicResult.total, 1); assert.equal(publicResult.businesses[0].logo.url, result.branding.logo.url);
});

test('HTTP branding authorizes before large JSON decoding and serves bounded WebP on private/public routes', async t => {
  const f = await fixture(), auth = { demo: true, verify: req => req.get('x-user') ? f.repository.getUser(req.get('x-user')) : null };
  const { app } = createNagabotApp({ repository: f.repository, vault: f.vault, auth, tenantMediaStorage: f.storage, publicUrl: 'https://piritur.com.br/painel/', catalogueOptions: { seed: [] } });
  const server = app.listen(0, '127.0.0.1'); await new Promise(resolve => server.once('listening', resolve)); t.after(() => new Promise(resolve => { server.closeAllConnections(); server.close(resolve); }));
  const base = `http://127.0.0.1:${server.address().port}`, path = '/api/nagabot/tenants/a/branding';
  const request = (suffix = '', { method = 'GET', user = 'owner', origin = 'https://piritur.com.br', body, type = 'application/json' } = {}) => fetch(base + path + suffix, { method, headers: { ...(user ? { 'X-User': user } : {}), Origin: origin, ...(method !== 'GET' ? { 'Content-Type': type } : {}) }, ...(body !== undefined ? { body: typeof body === 'string' ? body : JSON.stringify(body) } : {}) });
  assert.equal((await request('', { method: 'POST', user: '', body: 'broken' })).status, 401); assert.equal((await request('', { method: 'POST', user: 'operator', body: 'broken' })).status, 403);
  assert.equal((await request('', { method: 'POST', origin: 'https://evil.example', body: payload })).status, 403); assert.equal((await request('', { method: 'POST', body: payload, type: 'text/plain' })).status, 415);
  const uploaded = await request('', { method: 'POST', body: payload }); assert.equal(uploaded.status, 201); const { branding } = await uploaded.json();
  const own = await request('/' + branding.logo.id + '/content', { user: 'operator' }); assert.equal(own.status, 200); assert.match(own.headers.get('content-type'), /image\/webp/); assert.equal(own.headers.get('cache-control'), 'private, no-store');
  const publicLogo = await fetch(base + '/api/piria/branding/a/' + branding.logo.id); assert.equal(publicLogo.status, 200); assert.match(publicLogo.headers.get('cache-control'), /max-age=60/);
  assert.equal((await request('/' + branding.logo.id + '/content', { user: 'other' })).status, 403);
});
