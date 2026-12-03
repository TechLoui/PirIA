import test from 'node:test';
import assert from 'node:assert/strict';
import { assembleCatalogue } from '../src/nagabot/catalogue-import.js';

const base = (id, patch = {}) => ({ id, name: 'Casa das Flores', category: 'hospedagem', summary: 'Hospedagem com informações conferidas na fonte oficial.', address: 'Rua da Fonte, 10', city: 'Pirenópolis', state: 'GO', website: 'https://flores.example.com/', sources: [{ url: 'https://flores.example.com/', title: 'Site oficial', checkedAt: '2026-12-02' }], verifiedAt: '2026-12-02', publicationStatus: 'published', photos: [], ...patch });
test('directory duplicates enrich sources without replacing curated facts or granting benefits', () => {
  const candidate = base('directory-flores', { name: 'HOTEL POUSADA CASA DAS FLORES', summary: '', website: '', address: 'Endereço antigo', publicationStatus: 'draft', verifiedAt: '', mapsUrl: 'https://maps.app.goo.gl/flores123', sources: [{ url: 'https://pirenopolis.go.gov.br/hospedagem/', title: 'Prefeitura', checkedAt: '2026-12-02' }] });
  const { businesses, report } = assembleCatalogue({ curated: [base('flores')], candidates: [candidate] });
  assert.equal(businesses.length, 1); assert.equal(businesses[0].address, 'Rua da Fonte, 10'); assert.equal(businesses[0].publicationStatus, 'published'); assert.equal(businesses[0].sources.length, 2); assert.equal(businesses[0].partner, false); assert.equal(report.mergedDuplicates, 1); assert.match(businesses[0].mapsUrl, /flores123/);
});
test('directory-only records stay drafts and aliases need existing destinations', () => {
  const candidate = base('draft', { name: 'Outro lugar', summary: '', verifiedAt: '', publicationStatus: 'draft' });
  const result = assembleCatalogue({ curated: [base('flores')], candidates: [candidate] });
  assert.equal(result.report.draft, 1); assert.equal(result.report.published, 1);
  assert.throws(() => assembleCatalogue({ curated: [], candidates: [candidate], aliases: { draft: 'missing' } }), /Alias sem destino/);
});
test('reviewed enrichments replace automatic candidates and reject hidden permission changes', () => {
  const photo = { url: 'https://flores.example.com/room.jpg', sourceUrl: 'https://flores.example.com/', caption: 'Quarto', attribution: 'Casa das Flores', reviewStatus: 'pending', displayAllowed: false };
  const result = assembleCatalogue({ curated: [base('flores')], enrichments: [{ id: 'flores', photos: [photo] }, { id: 'flores', photos: [] }] });
  assert.equal(result.report.photos, 0);
  assert.throws(() => assembleCatalogue({ curated: [base('flores')], enrichments: [{ id: 'flores', partner: true }] }), /não permitidos/);
  assert.throws(() => assembleCatalogue({ curated: [base('flores')], enrichments: [{ id: 'missing', photos: [] }] }), /sem ficha/);
});
test('duplicate curated businesses and absent commercial partners stop generation', () => {
  assert.throws(() => assembleCatalogue({ curated: [base('one'), base('two')] }), /duplicada/);
  assert.throws(() => assembleCatalogue({ curated: [base('one')], partnerships: { missing: { partner: true } } }), /sem empresa/);
});

test('directory imports cannot publish candidates or inject paid privileges and tenant associations', () => {
  for (const patch of [{ publicationStatus: 'published' }, { partner: true }, { partner: true, bookingBenefit: true }, { tenantId: 'private-client' }]) {
    const candidate = base('directory-new', { name: 'Outra pousada', publicationStatus: 'draft', ...patch });
    assert.throws(() => assembleCatalogue({ curated: [base('one')], candidates: [candidate] }), /rascunhos/);
  }
});

test('commercial registry cannot rename companies, overwrite curated facts or mutate private client associations', () => {
  for (const patch of [{ id: 'renamed' }, { summary: 'Changed facts' }, { publicationStatus: 'published' }, { tenantId: 'private-client' }, { credentials: 'secret' }]) assert.throws(() => assembleCatalogue({ curated: [base('one')], partnerships: { one: patch } }), /não permitidos/);
  const result = assembleCatalogue({ curated: [base('one')], partnerships: { one: { partner: true, bookingBenefit: true, internalNotes: 'Contrato confirmado' } } });
  assert.equal(result.businesses[0].id, 'one'); assert.equal(result.businesses[0].partner, true); assert.equal(result.businesses[0].tenantId, null);
});

test('alias registry ignores inherited object properties and preserves only explicit reviewed links', () => {
  const candidate = base('constructor', { name: 'Empresa diferente', summary: '', verifiedAt: '', publicationStatus: 'draft' });
  const result = assembleCatalogue({ curated: [base('one')], candidates: [candidate], aliases: {} });
  assert.equal(result.businesses.length, 2); assert.equal(result.report.mergedDuplicates, 0);
});
