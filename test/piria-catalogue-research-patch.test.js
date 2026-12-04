import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeBusiness } from '../src/nagabot/catalogue.js';
import { researchFingerprint, RESEARCH_ACTOR } from '../src/nagabot/catalogue-seed.js';
import { buildCatalogueResearchPatch } from '../src/nagabot/catalogue-research-patch.js';

const source = (id, checkedAt = '2026-12-02') => ({ url: `https://piri.com.br/melhor-de-piri/${id}/`, title: 'Fonte ' + id, checkedAt });
const fingerprint = value => { const { profileVersion, ...fields } = value; return researchFingerprint(fields); };
function current(patch = {}) {
  const value = normalizeBusiness({ id: 'cafe-piri', name: 'Café Piri', category: 'gastronomia',
    city: 'Pirenópolis', state: 'GO', address: '', summary: '', photos: [],
    sources: [source('cafe-piri')], internalNotes: 'Anotação já existente.', publicationStatus: 'draft', ...patch }, 'cafe-piri');
  return { ...value, updatedBy: RESEARCH_ACTOR, createdAt: '2026-12-01T12:00:00Z', updatedAt: '2026-12-02T12:00:00Z', profileVersion: 3 };
}
const photo = { url: 'https://cafepiri.com.br/foto.webp', caption: 'Foto revisada', sourceUrl: 'https://cafepiri.com.br/', attribution: 'Café Piri', reviewStatus: 'approved', displayAllowed: true, provider: 'official_website' };

test('a complete normalized plan fills only empty facts and excludes audit fields without mutating inputs', () => {
  const existing = current(), proposal = { id: existing.id, name: 'Cafe Piri', category: 'gastronomia',
    summary: 'Café em Pirenópolis com informações verificadas no canal próprio.', address: 'Rua do Rosário, 12',
    phone: '+55 62 99999-8888', whatsapp: '+55 62 99999-8888', website: 'https://cafepiri.com.br', instagram: 'https://www.instagram.com/cafepiri/',
    mapsUrl: 'https://maps.app.goo.gl/Abc123', location: { latitude: -15.8525, longitude: -48.9591 },
    sources: [source('nova', '2026-12-04')], tags: ['Rua do Lazer'], updatedBy: 'ignored', profileVersion: 9 };
  const before = structuredClone({ existing, proposal }), result = buildCatalogueResearchPatch(existing, proposal);
  assert.equal(result.changed, true); assert.equal(result.preserve, false); assert.deepEqual(result.conflicts, []);
  assert.equal(result.record.name, existing.name); assert.equal(result.record.website, 'https://cafepiri.com.br/');
  assert.equal(result.record.phone, proposal.phone); assert.deepEqual(result.record.location, proposal.location);
  assert.equal(result.record.sources[0].checkedAt, '2026-12-02'); assert.equal(result.record.sources[1].checkedAt, '2026-12-04');
  assert.equal(result.record.internalNotes, existing.internalNotes); assert.equal(result.record.publicationStatus, 'draft');
  for (const field of ['createdAt', 'updatedAt', 'updatedBy', 'profileVersion']) assert.equal(Object.hasOwn(result.record, field), false);
  assert.deepEqual({ existing, proposal }, before); assert.deepEqual(normalizeBusiness(result.record, existing.id), result.record);
});

test('repeating a planned patch is a no-op with an identical research fingerprint', () => {
  const proposal = { address: 'Rua do Rosário, 12', sources: [source('nova', '2026-12-04')], tags: ['Rua do Lazer'] };
  const first = buildCatalogueResearchPatch(current(), proposal, { appendNote: 'Endereço confirmado no canal próprio.' });
  const second = buildCatalogueResearchPatch({ ...first.record, updatedBy: RESEARCH_ACTOR, updatedAt: '2026-12-04T18:00:00Z' }, proposal, { appendNote: 'Endereço confirmado no canal próprio.' });
  assert.equal(second.changed, false); assert.deepEqual(second.record, first.record);
  assert.equal(researchFingerprint(second.record), researchFingerprint(first.record));
  assert.equal(second.record.internalNotes.split('[Pesquisa complementar]').length, 2);
});

test('existing publication, verification, photos and administrative notes are preserved', () => {
  const existing = current({ publicationStatus: 'published', summary: 'Descrição de pesquisa já publicada.', verifiedAt: '2026-12-02', photos: [photo] });
  const result = buildCatalogueResearchPatch(existing, { publicationStatus: 'draft', verifiedAt: '2026-12-04', photos: [], internalNotes: 'Apagar nota anterior',
    partner: true, bookingBenefit: true, tenantId: 'another-client', phone: '+5562999998888' });
  assert.equal(result.changed, true); assert.equal(result.record.phone, '+5562999998888');
  for (const field of ['publicationStatus', 'verifiedAt', 'photos', 'tenantId', 'partner', 'bookingBenefit', 'internalNotes']) assert.deepEqual(result.record[field], existing[field]);
  assert.ok(result.ignoredFields.includes('photos')); assert.ok(result.ignoredFields.includes('internalNotes'));
});

test('managed, triaged, archived and commercial records remain byte-equivalent after normalization', () => {
  for (const patch of [{ updatedBy: 'admin-1' }, { updatedBy: 'piria-catalogue-triage' }, { publicationStatus: 'archived' }, { tenantId: 'customer-1' }, { partner: true }, { partner: true, bookingBenefit: true }]) {
    const existing = { ...current(), ...patch }, result = buildCatalogueResearchPatch(existing, { summary: 'Fatos novos da pesquisa.', phone: '+5562999998888' }, { appendNote: 'Adicionar nota' });
    assert.equal(result.preserve, true); assert.equal(result.changed, false);
    assert.equal(fingerprint(result.record), fingerprint(existing));
    assert.deepEqual(result.conflicts, [{ field: 'record', code: 'protected_record' }]);
  }
});

test('identity divergence prevents cross-business enrichment and keeps the original identity', () => {
  for (const proposal of [{ id: 'other-id' }, { name: 'Outro Café' }, { category: 'passeios' }, { city: 'Corumbá de Goiás' }, { state: 'DF' }]) {
    const existing = current(), result = buildCatalogueResearchPatch(existing, { ...proposal, phone: '+5562999998888' });
    assert.equal(result.preserve, true); assert.equal(result.changed, false); assert.equal(result.record.phone, '');
    assert.equal(result.conflicts[0].code, 'identity_conflict'); assert.equal(fingerprint(result.record), fingerprint(existing));
  }
});

test('conflicting facts are reported without replacing existing contacts or addresses', () => {
  const existing = current({ phone: '(62) 99999-8888', whatsapp: '+5562999998888', address: 'Rua do Rosário, 12', summary: 'Resumo que deve permanecer.', website: 'https://cafepiri.com.br/' });
  const result = buildCatalogueResearchPatch(existing, { phone: '+5562999997777', whatsapp: '+5562999996666', address: 'Rua Aurora, 24', summary: 'Texto divergente.', website: 'https://outrocafe.com.br/', instagram: 'https://www.instagram.com/cafepiri/' });
  assert.deepEqual(result.conflicts.map(row => row.field).sort(), ['address', 'phone', 'summary', 'website', 'whatsapp']);
  for (const field of ['phone', 'whatsapp', 'address', 'summary', 'website']) assert.equal(result.record[field], existing[field]);
  assert.equal(result.record.instagram, 'https://www.instagram.com/cafepiri/'); assert.equal(result.changed, true);
});

test('Brazilian phone and harmless address formatting differences do not create conflicts or rewrite facts', () => {
  const existing = current({ phone: '(62) 99999-8888', whatsapp: 'https://wa.me/5562999998888', address: 'R. do Rosário, 012 - Centro' });
  const result = buildCatalogueResearchPatch(existing, { phone: '+55 62 99999-8888', whatsapp: '(62) 99999-8888', address: 'Rua do Rosario, nº 12, Centro, Pirenópolis - GO, CEP 72980-000' });
  assert.deepEqual(result.conflicts, []); assert.equal(result.changed, false); assert.equal(fingerprint(result.record), fingerprint(existing));
});

test('a generic city, district or rural label can be completed without replacing a useful street address', () => {
  const proposal = { address: 'Estrada dos Pireneus, km 5, Pirenópolis - GO' };
  for (const address of ['Pirenópolis', 'Centro', 'Zona Rural', '72980-000']) {
    const result = buildCatalogueResearchPatch(current({ address }), proposal);
    assert.equal(result.changed, true); assert.equal(result.record.address, proposal.address); assert.deepEqual(result.conflicts, []);
  }
  const useful = current({ address: 'Rua Aurora, 12' }), kept = buildCatalogueResearchPatch(useful, proposal);
  assert.equal(kept.changed, false); assert.equal(kept.record.address, useful.address);
  assert.deepEqual(kept.conflicts, [{ field: 'address', code: 'fact_conflict' }]);
  const noInformation = buildCatalogueResearchPatch(current(), { address: 'Pirenópolis' });
  assert.equal(noInformation.changed, false); assert.equal(noInformation.record.address, '');
});

test('source and tag unions preserve existing entries, dates and capacity limits', () => {
  const existing = current({ sources: Array.from({ length: 11 }, (_, i) => source('existing-' + i)), tags: Array.from({ length: 15 }, (_, i) => 'Característica ' + i) });
  const result = buildCatalogueResearchPatch(existing, { sources: [source('existing-0', '2026-12-04'), source('new-1', '2026-12-04'), source('new-2', '2026-12-04')], tags: ['caracteristica 0', 'Nova', 'Outra'] });
  assert.equal(result.record.sources.length, 12); assert.deepEqual(result.record.sources.slice(0, 11), existing.sources); assert.equal(result.record.sources.at(-1).url, source('new-1').url);
  assert.equal(result.record.tags.length, 16); assert.deepEqual(result.record.tags.slice(0, 15), existing.tags); assert.equal(result.record.tags.at(-1), 'Nova');
  assert.deepEqual(result.conflicts, [{ field: 'sources', code: 'source_limit_reached' }, { field: 'tags', code: 'tag_limit_reached' }]);
});

test('research notes append only explicitly and never truncate an existing note', () => {
  const existing = current({ internalNotes: 'x'.repeat(2385) });
  const result = buildCatalogueResearchPatch(existing, { internalNotes: 'Proposta não deve trocar notas.' }, { appendNote: 'Texto novo que excederia o limite.' });
  assert.equal(result.record.internalNotes, existing.internalNotes); assert.equal(result.changed, false);
  assert.deepEqual(result.conflicts, [{ field: 'internalNotes', code: 'note_limit_reached' }]);
});

test('a new record is always a draft without client benefits or approved photographs', () => {
  const proposal = { id: 'new-cafe', name: 'Novo Café', category: 'gastronomia', summary: 'Descrição factual proposta para nova pesquisa.',
    sources: [source('new-cafe', '2026-12-04')], publicationStatus: 'published', verifiedAt: '2026-12-04', partner: true, bookingBenefit: true, tenantId: 'customer-1', photos: [photo] };
  const before = structuredClone(proposal), result = buildCatalogueResearchPatch(null, proposal);
  assert.equal(result.record.publicationStatus, 'draft'); assert.equal(result.record.verifiedAt, '');
  assert.equal(result.record.partner, false); assert.equal(result.record.bookingBenefit, false); assert.equal(result.record.tenantId, null);
  assert.equal(result.record.photos[0].reviewStatus, 'pending'); assert.equal(result.record.photos[0].displayAllowed, false);
  assert.equal(result.changed, true); assert.equal(result.preserve, false); assert.deepEqual(result.conflicts, []); assert.deepEqual(proposal, before);
});

test('invalid source dates, unsafe URLs, unknown fields and malformed facts fail through the schema', () => {
  const existing = current();
  for (const proposal of [{ website: 'http://cafepiri.com.br/' }, { sources: [{ ...source('x'), checkedAt: '2026-02-31' }] }, { sources: 'invalid' }, { tags: 'invalid' }, { phone: 62999998888 }, { extra: 'unknown' }, { location: { latitude: 0, longitude: 0 } }]) {
    assert.throws(() => buildCatalogueResearchPatch(existing, proposal));
  }
  assert.throws(() => buildCatalogueResearchPatch(null, { id: 'x', name: 'Novo Café', category: 'invalid' }));
  assert.throws(() => buildCatalogueResearchPatch(existing, {} , { appendNote: 123 }));
});
