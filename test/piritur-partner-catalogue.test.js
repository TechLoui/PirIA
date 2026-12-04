import test from 'node:test';
import assert from 'node:assert/strict';
import { createCatalogueService } from '../src/nagabot/catalogue.js';
const record = (id, tenantId, extra = {}) => ({ id, name: 'Lugar ' + id, category: 'hospedagem', summary: 'Um lugar publicado de Pirenópolis para conhecer.', publicationStatus: 'published', verifiedAt: '2026-12-03', sources: [{ url: 'https://piritur.com.br/', title: 'Fonte', checkedAt: '2026-12-03' }], tenantId, ...extra });
test('home partnership flags require a matching trusted CRM entry and never expose its private fields', async () => {
  const catalogue = createCatalogueService({ seed: [record('a', 'tenant-a'), record('b', 'tenant-b', { partner: true }), record('c', null, { partner: true })], repository: { listBusinesses: async () => [], listPublicPartners: async () => [{ tenantId: 'tenant-a', partnerStatus: 'active', isFeatured: true, document: 'private', notes: 'private' }] } });
  const result = await catalogue.listPublic();
  assert.deepEqual(result.businesses.map(b => [b.id, b.isPartner, b.isFeatured]), [['a', true, true], ['b', false, false], ['c', false, false]]);
  assert.ok(!JSON.stringify(result).includes('tenant-a')); assert.ok(!JSON.stringify(result).includes('private'));
});
test('partnership reads are shared and cached, while a CRM outage leaves the directory available without promotions', async () => {
  let calls = 0, now = 1000, fail = false;
  const catalogue = createCatalogueService({ now: () => now, seed: [record('a', 'tenant-a')], repository: { listBusinesses: async () => [], listPublicPartners: async () => { calls++; if (fail) throw Error('private storage details'); return [{ tenantId: 'tenant-a', partnerStatus: 'active', isFeatured: false }]; } } });
  const [one, two] = await Promise.all([catalogue.listPublic(), catalogue.listPublic({ category: 'hospedagem' })]);
  assert.equal(calls, 1); assert.equal(one.businesses[0].isPartner, true); assert.equal(two.businesses[0].isFeatured, false);
  await catalogue.listPublic({ q: 'Lugar' }); assert.equal(calls, 1);
  now += 60001; fail = true;
  const unavailable = await catalogue.listPublic(); assert.equal(calls, 2); assert.equal(unavailable.total, 1); assert.equal(unavailable.businesses[0].isPartner, false); assert.ok(!JSON.stringify(unavailable).includes('private storage'));
});

test('website lists only active partners before filtering, counting and pagination; knowledge keeps all published places', async () => {
  const catalogue = createCatalogueService({ seed: [record('a', 'tenant-a'), record('b', 'tenant-b', { name: 'Somente-B' }), record('c', null, { partner: true }), record('d', 'tenant-a', { category: 'gastronomia' }), record('e', 'tenant-a', { publicationStatus: 'draft' })], repository: { listBusinesses: async () => [], listPublicPartners: async () => [{ tenantId: 'tenant-a', partnerStatus: 'active', isFeatured: false }, { tenantId: 'tenant-b', partnerStatus: 'inactive', isFeatured: true }] } });
  const first = await catalogue.listPartners({ pageSize: 1 });
  assert.equal(first.total, 2); assert.equal(first.pages, 2); assert.equal(first.businesses[0].id, 'a'); assert.equal(first.businesses[0].isFeatured, false);
  assert.deepEqual(first.categories.filter(value => value.count).map(value => [value.id, value.count]), [['hospedagem', 1], ['gastronomia', 1]]);
  assert.equal((await catalogue.listPartners({ page: 2, pageSize: 1 })).businesses[0].id, 'd');
  assert.equal((await catalogue.listPartners({ q: 'Somente-B' })).total, 0);
  assert.equal((await catalogue.listPartners({ category: 'gastronomia' })).total, 1);
  assert.equal((await catalogue.listPublic()).total, 4);
});

test('website fails closed when partnership confirmation is unavailable', async () => {
  const catalogue = createCatalogueService({ seed: [record('a', 'tenant-a', { partner: true })], repository: { listBusinesses: async () => [], listPublicPartners: async () => { throw Error('private connection details'); } } });
  const result = await catalogue.listPartners();
  assert.equal(result.total, 0); assert.deepEqual(result.businesses, []); assert.ok(result.categories.every(value => value.count === 0));
  assert.ok(!JSON.stringify(result).includes('private'));
  assert.equal((await catalogue.listPublic()).total, 1);
});

test('partner logos come only from the trusted active tenant registry with closed fields and canonical URLs', async () => {
  const id = '01234567-89ab-4cde-8fab-0123456789ab', logo = { id, url: `https://piritur.com.br/painel/api/piria/branding/tenant-a/${id}`, width: 360, height: 110, attribution: 'Acervo oficial', displayTone: 'dark', objectPath: 'PRIVATE_PATH' };
  const catalogue = createCatalogueService({ seed: [record('a', 'tenant-a'), record('b', 'tenant-b')], repository: { listBusinesses: async () => [], listPublicPartners: async () => [{ tenantId: 'tenant-a', partnerStatus: 'active', isFeatured: false, logo }, { tenantId: 'tenant-b', partnerStatus: 'active', logo: { ...logo, url: 'https://evil.example/logo.webp' } }] } });
  const result = await catalogue.listPartners(); assert.equal(result.businesses[0].logo.url, logo.url); assert.equal(result.businesses[0].logo.displayTone, 'dark');
  assert.equal(result.businesses[1].logo, undefined); assert.ok(!JSON.stringify(result).includes('PRIVATE_PATH')); assert.ok(!JSON.stringify(result).includes('evil.example'));
});
