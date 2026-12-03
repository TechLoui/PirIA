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
