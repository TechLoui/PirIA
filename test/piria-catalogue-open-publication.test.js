import test from 'node:test';
import assert from 'node:assert/strict';
import { planOpenCataloguePublication } from '../src/nagabot/catalogue-open-publication.js';
import { normalizeBusiness } from '../src/nagabot/catalogue.js';
import { catalogueTriageFingerprint } from '../src/nagabot/catalogue-triage-records.js';

const draft = (id = 'serra', patch = {}) => ({ ...normalizeBusiness({ id, name: 'Local ' + id, category: 'gastronomia', summary: '', address: '',
  phone: '', website: 'https://serra.com.br/', sources: [{ url: 'https://goias.cc/api/locais/?cidade=pirenopolis', title: 'Referência cartográfica', checkedAt: '2026-12-02' }],
  verifiedAt: '', publicationStatus: 'draft', internalNotes: 'Telefone e endereço divergentes; confirmar funcionamento.', ...patch }, id),
  createdAt: '2026-12-02T12:00:00Z', updatedAt: '2026-12-03T12:00:00Z', updatedBy: 'piria-research-import', profileVersion: 7 });
const published = (id = 'known', patch = {}) => draft(id, { summary: 'Resumo anteriormente documentado.', verifiedAt: '2026-12-02', publicationStatus: 'published', ...patch });
const evidence = [{ recordId: 'duplicate', sameAddress: 'Rua Aurora, 10', samePhone: '+5562999998888' }];

test('open publication promotes uncertain records without new dates, facts, photo approvals or benefits', () => {
  const photo = { url: 'https://serra.com.br/foto.jpg', sourceUrl: 'https://serra.com.br/', attribution: 'Operador', reviewStatus: 'pending', displayAllowed: false };
  const row = draft('uncertain', { photos: [photo] }), copy = structuredClone(row);
  const result = planOpenCataloguePublication([row]), plan = result.plans[0];
  assert.equal(plan.action, 'publish'); assert.equal(plan.record.publicationStatus, 'published'); assert.equal(plan.record.verificationStatus, 'unverified');
  assert.equal(plan.record.verifiedAt, ''); assert.equal(plan.record.sources[0].checkedAt, '2026-12-02');
  assert.match(plan.record.summary, /^Cadastro de Local uncertain no catálogo de gastronomia de Pirenópolis\. Informações a confirmar\.$/);
  assert.equal(plan.record.address, ''); assert.equal(plan.record.phone, ''); assert.deepEqual(plan.record.photos, row.photos);
  assert.equal(plan.record.partner, false); assert.equal(plan.record.bookingBenefit, false); assert.equal(plan.record.tenantId, null);
  assert.equal(plan.expectedFingerprint, catalogueTriageFingerprint(row)); assert.equal(plan.expectedOwner, row.updatedBy); assert.equal(plan.expectedUpdatedAt, row.updatedAt);
  for (const key of ['createdAt', 'updatedAt', 'updatedBy', 'profileVersion']) assert.ok(!Object.hasOwn(plan.record, key));
  assert.deepEqual(row, copy);
  assert.deepEqual(result.summary, { before: { total: 1, published: 0, draft: 1, archived: 0 }, after: { total: 1, published: 1, draft: 0, archived: 0 }, publish: 1, archive: 0, update: 0, unchanged: 0 });
});

test('explicit editorial authorization includes managed drafts while retaining identities and commercial associations', () => {
  const row = { ...draft('client', { summary: 'Resumo existente preservado.', verifiedAt: '2026-12-01', tenantId: 'tenant-a', partner: true, bookingBenefit: true }), updatedBy: 'admin' };
  const plan = planOpenCataloguePublication([row]).plans[0];
  assert.equal(plan.action, 'publish'); assert.equal(plan.record.verificationStatus, 'unverified'); assert.equal(plan.record.verifiedAt, '2026-12-01');
  for (const key of ['id', 'name', 'category', 'city', 'state', 'summary', 'tenantId', 'partner', 'bookingBenefit', 'internalNotes']) assert.deepEqual(plan.record[key], row[key]);
  assert.equal(plan.expectedOwner, 'admin');
});

test('legacy published and previously archived records remain intact and a repeated plan is idempotent', () => {
  const rows = [draft('new'), published('known'), draft('archive', { publicationStatus: 'archived' })];
  const first = planOpenCataloguePublication(rows), again = planOpenCataloguePublication(first.plans.map(plan => plan.record));
  assert.deepEqual(again.summary.after, first.summary.after); assert.equal(again.summary.unchanged, 3);
  assert.equal(again.summary.publish, 0); assert.equal(again.summary.archive, 0); assert.equal(again.summary.update, 0);
  assert.deepEqual(first.plans[1].record, normalizeBusiness(Object.fromEntries(Object.entries(rows[1]).filter(([key]) => !['createdAt','updatedAt','updatedBy','profileVersion'].includes(key))), rows[1].id));
  assert.ok(!Object.hasOwn(first.plans[1].record, 'verificationStatus'));
  assert.equal(first.plans[2].record.publicationStatus, 'archived');
});

test('only a proven explicit exclusion archives a record and keeps the canonical reference without deleting or merging', () => {
  const rows = [published('canonical'), draft('duplicate'), draft('soft-conflict')];
  const result = planOpenCataloguePublication(rows, { exclusions: [{ id: 'duplicate', canonicalId: 'canonical', reason: 'Duplicidade comprovada por endereço e contato.', evidence }] });
  assert.equal(result.plans.length, 3); assert.equal(result.plans.find(row => row.id === 'duplicate').action, 'archive');
  assert.equal(result.plans.find(row => row.id === 'duplicate').record.publicationStatus, 'archived');
  assert.equal(result.plans.find(row => row.id === 'canonical').action, 'unchanged');
  assert.equal(result.plans.find(row => row.id === 'soft-conflict').action, 'publish');
  assert.equal(result.decisions.find(row => row.id === 'duplicate').canonicalId, 'canonical');
});

test('invalid or unproven exclusions fail before yielding a plan', () => {
  const rows = [draft('one'), published('two')];
  for (const entry of [
    { id: 'one', reason: '', evidence }, { id: 'one', reason: 'Conflito', evidence: [] },
    { id: 'one', reason: 'Conflito', evidence: [{}] }, { id: 'missing', reason: 'Conflito', evidence },
    { id: 'one', canonicalId: 'missing', reason: 'Conflito', evidence }, { id: 'one', canonicalId: 'one', reason: 'Conflito', evidence },
    { id: '../one', reason: 'Conflito', evidence }, { id: 'one', reason: 'Conflito', evidence, delete: true },
  ]) assert.throws(() => planOpenCataloguePublication(rows, { exclusions: [entry] }));
  assert.throws(() => planOpenCataloguePublication(rows, { exclusions: [{ id: 'one', reason: 'Conflito', evidence }, { id: 'one', reason: 'Outra', evidence }] }));
});

test('unsafe links clean only the exact current value and never archive the business', () => {
  const row = published('safe-business', { website: 'https://comprometido.com.br/', instagram: 'https://www.instagram.com/negocio/', whatsapp: 'https://wa.me/5562999998888',
    sources: [{ url: 'https://comprometido.com.br/', checkedAt: '2026-12-02' }, { url: 'https://institucional.gov.br/negocio', checkedAt: '2026-12-02' }] });
  const result = planOpenCataloguePublication([row], { unsafeLinks: [
    { id: row.id, field: 'website', value: row.website, reason: 'Domínio comprometido.' },
    { id: row.id, field: 'source', value: row.sources[0].url, reason: 'Fonte comprometida.' },
    { id: row.id, field: 'instagram', value: 'https://www.instagram.com/outro/', reason: 'Não é o valor atual.' },
    { id: row.id, field: 'whatsapp', value: row.whatsapp, reason: 'Canal errado confirmado.' },
  ] });
  const plan = result.plans[0]; assert.equal(plan.action, 'update'); assert.equal(plan.record.publicationStatus, 'published');
  assert.equal(plan.record.website, ''); assert.equal(plan.record.whatsapp, ''); assert.equal(plan.record.instagram, row.instagram);
  assert.deepEqual(plan.record.sources, [row.sources[1]]); assert.equal(plan.record.verifiedAt, row.verifiedAt);
  assert.equal(result.summary.archive, 0); assert.equal(result.summary.update, 1);
});

test('repeated source sanitization does not remove a different later source', () => {
  const row = published('source-business', { sources: [{ url: 'https://bad.com.br/', checkedAt: '2026-12-02' }, { url: 'https://good.com.br/', checkedAt: '2026-12-02' }] });
  const links = [{ id: row.id, field: 'source', value: 'https://bad.com.br/', reason: 'Fonte comprometida.' }, { id: row.id, field: 'source', value: 'https://bad.com.br/', reason: 'Mesma fonte.' }];
  const result = planOpenCataloguePublication([row], { unsafeLinks: links });
  assert.deepEqual(result.plans[0].record.sources, [row.sources[1]]);
});

test('unsafe links do not revive or edit already archived records and malformed link plans fail', () => {
  const archived = draft('archived', { publicationStatus: 'archived' });
  const result = planOpenCataloguePublication([archived], { unsafeLinks: [{ id: archived.id, field: 'website', value: archived.website, reason: 'Histórico.' }] });
  assert.equal(result.plans[0].action, 'unchanged'); assert.equal(result.plans[0].record.website, archived.website);
  for (const entry of [{ id: 'missing', field: 'website', value: 'https://bad.com.br/', reason: 'Erro' },
    { id: archived.id, field: 'phone', value: '1234', reason: 'Erro' }, { id: archived.id, field: 'website', value: '', reason: 'Erro' },
    { id: archived.id, field: 'website', value: archived.website, reason: '' }]) assert.throws(() => planOpenCataloguePublication([archived], { unsafeLinks: [entry] }));
});

test('removing the only source requires real replacement provenance rather than inventing a source or excluding the entity', () => {
  const row = draft('single-source');
  assert.throws(() => planOpenCataloguePublication([row], { unsafeLinks: [{ id: row.id, field: 'source', value: row.sources[0].url, reason: 'Fonte comprometida.' }] }), { code: 'open_catalogue_sources_required' });
});

test('empty input is valid while unknown records, duplicate IDs and unknown options are not silently classified', () => {
  const result = planOpenCataloguePublication([]); assert.equal(result.plans.length, 0); assert.equal(result.summary.after.total, 0);
  assert.throws(() => planOpenCataloguePublication([draft('same'), draft('same')]));
  assert.throws(() => planOpenCataloguePublication([null])); assert.throws(() => planOpenCataloguePublication({}, {}));
});
