import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { assembleCatalogue } from '../src/nagabot/catalogue-import.js';
import { planPublicChannels } from '../src/nagabot/catalogue-public-channels.js';
import { publicBusiness } from '../src/nagabot/catalogue.js';
import { planOpenCataloguePublication } from '../src/nagabot/catalogue-open-publication.js';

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

test('new research revises an existing ID without retaining wrong raw contacts or losing reviewed media', () => {
  const photo = { url: 'https://flores.example.com/real.jpg', sourceUrl: 'https://flores.example.com/', attribution: 'Casa das Flores', reviewStatus: 'approved', displayAllowed: true };
  const original = base('geo-draft', { name: 'Nome antigo', category: 'compras', phone: 'Telefone errado', summary: '', verifiedAt: '', publicationStatus: 'draft', photos: [photo] });
  const revision = base('geo-draft', { category: 'passeios', phone: '', photos: [{ ...photo, reviewStatus: 'pending', displayAllowed: false }], sources: [{ url: 'https://flores.example.com/', title: 'Fonte revisada hoje', checkedAt: '2026-12-03' }] });
  const pending = { ...photo, reviewStatus: 'pending', displayAllowed: false };
  const input = { curated: [], candidates: [original], enrichments: [{ id: original.id, photos: [{ ...pending, url: 'https://flores.example.com/other.jpg' }] }, { id: original.id, photos: [{ ...pending, url: 'https://flores.example.com/last.jpg' }] }], revisions: [revision] };
  const result = assembleCatalogue(input);
  assert.equal(result.businesses.length, 1); assert.equal(result.report.researchedRevisions, 1);
  const record = result.businesses[0];
  assert.equal(record.category, 'passeios'); assert.equal(record.phone, ''); assert.equal(record.publicationStatus, 'published');
  assert.equal(record.photos[0].reviewStatus, 'approved'); assert.equal(record.photos[0].displayAllowed, true);
  assert.equal(record.photos.length, 3);
  assert.equal(record.sources[0].checkedAt, '2026-12-03'); assert.equal(record.sources[0].title, 'Fonte revisada hoje');
  assert.throws(() => assembleCatalogue({ ...input, revisions: [revision, revision] }), /duplicada/);
  assert.throws(() => assembleCatalogue({ ...input, enrichments: [{ id: original.id, partner: true }] }), /não permitidos/);
});

test('same-name branches with different addresses survive; repeated records match their own location', () => {
  const { businesses, report } = assembleCatalogue({ curated: [base('one', { name: 'Loja Azul', category: 'compras', address: 'Rua Aurora, 10' })], candidates: [base('two', { name: 'Loja Azul - Pirenópolis/GO', category: 'compras', address: 'Rua Aurora, 90', summary: '', verifiedAt: '', publicationStatus: 'draft' }), base('two-again', { name: 'Loja Azul', category: 'compras', address: 'R. Aurora, 90', summary: '', verifiedAt: '', publicationStatus: 'draft' })] });
  assert.equal(businesses.length, 2); assert.equal(report.possibleBranches.length, 1); assert.equal(report.mergedDuplicates, 1); assert.equal(report.duplicates[0].mergedInto, 'two');
});

test('an address-less candidate cannot select one of two branches, even if it arrives before both locations', () => {
  const candidate = (id, address) => base(id, { name: 'Loja Azul', category: 'compras', address, summary: '', verifiedAt: '', publicationStatus: 'draft' });
  const candidates = [candidate('unknown', ''), candidate('ten', 'Rua Aurora, 10'), candidate('ninety', 'Rua Aurora, 90'), candidate('ninety-duplicate', 'R. Aurora, 090')];
  const first = assembleCatalogue({ curated: [], candidates });
  assert.equal(first.businesses.length, 3);
  assert.deepEqual(first.report.duplicates, [{ candidateId: 'ninety-duplicate', mergedInto: 'ninety' }]);
  assert.ok(first.businesses.some(record => record.id === 'unknown'));
  const second = assembleCatalogue({ curated: [], candidates: [candidates[1], candidates[2], candidates[0], candidates[3]] });
  assert.equal(second.businesses.length, 3);
  assert.equal(second.report.duplicates[0].mergedInto, 'ninety');
});

test('numeric street formatting matches the same property while distinct streets and house numbers survive', () => {
  const candidate = (id, address) => base(id, { address, summary: '', verifiedAt: '', publicationStatus: 'draft' });
  const numbered = assembleCatalogue({ curated: [base('original', { address: 'Rua 05, número 028' })], candidates: [candidate('same', 'R. 5, 28'), candidate('other-house', 'Rua 5, 90'), candidate('other-street', 'Rua 6, 28')] });
  assert.equal(numbered.businesses.length, 3); assert.equal(numbered.report.duplicates[0].mergedInto, 'original');
  const streets = assembleCatalogue({ curated: [base('original', { address: 'Rua Prefeito Luiz Gonzaga, 10' })], candidates: [candidate('another', 'Avenida Prefeito Sizenando Jaime, 10')] });
  assert.equal(streets.businesses.length, 2);
  const unnumbered = assembleCatalogue({ curated: [base('original', { address: 'Rua Aurora' })], candidates: [candidate('another', 'Rua do Rosário')] });
  assert.equal(unnumbered.businesses.length, 2);
});

test('directory imports cannot publish candidates or inject paid privileges and tenant associations', () => {
  for (const patch of [{ publicationStatus: 'published' }, { publicationStatus: 'published', verificationStatus: 'unverified', verifiedAt: '' }, { partner: true }, { partner: true, bookingBenefit: true }, { tenantId: 'private-client' }]) {
    const candidate = base('directory-new', { name: 'Outra pousada', publicationStatus: 'draft', ...patch });
    assert.throws(() => assembleCatalogue({ curated: [base('one')], candidates: [candidate] }), /rascunhos/);
  }
});

test('an editorial open listing stays unverified through assembly and public serialization', () => {
  const listing = base('listed', { verificationStatus: 'unverified', verifiedAt: '', partner: false, bookingBenefit: false, tenantId: null });
  const { businesses } = assembleCatalogue({ curated: [listing] });
  assert.equal(businesses[0].publicationStatus, 'published'); assert.equal(businesses[0].verifiedAt, '');
  const visible = publicBusiness(businesses[0]);
  assert.equal(visible.verificationStatus, 'unverified'); assert.equal(visible.verifiedAt, ''); assert.equal(visible.bookingStatus, 'not_enabled');
  assert.ok(!Object.hasOwn(visible, 'internalNotes')); assert.ok(!Object.hasOwn(visible, 'tenantId'));
});

test('commercial registry cannot rename companies, overwrite curated facts or mutate private client associations', () => {
  for (const patch of [{ id: 'renamed' }, { summary: 'Changed facts' }, { publicationStatus: 'published' }, { tenantId: 'private-client' }, { credentials: 'secret' }]) assert.throws(() => assembleCatalogue({ curated: [base('one')], partnerships: { one: patch } }), /não permitidos/);
  const result = assembleCatalogue({ curated: [base('one')], partnerships: { one: { partner: true, bookingBenefit: true, internalNotes: 'Contrato confirmado' } } });
  assert.equal(result.businesses[0].id, 'one'); assert.equal(result.businesses[0].partner, true); assert.equal(result.businesses[0].tenantId, null);
});

test('curation by persisted ID overrides a source name, category and address without promoting raw fields', () => {
  const curated = base('geo-reviewed', { name: 'Empresa confirmada', category: 'servicos', address: 'Rua do Bonfim, 10', website: 'https://official.example/', partner: true, bookingBenefit: true, internalNotes: 'Confirmação interna' });
  const candidate = base('geo-reviewed', { name: 'Nome antigo e categoria errada', category: 'compras', address: 'Avenida antiga, 999', website: 'https://unverified.example/', mapsUrl: 'https://maps.app.goo.gl/Unverified123', summary: '', verifiedAt: '', publicationStatus: 'draft', phone: '+55 62 99999-9999' });
  const { businesses, report } = assembleCatalogue({ curated: [curated], candidates: [candidate] });
  assert.equal(businesses.length, 1); assert.equal(report.mergedDuplicates, 1);
  const reviewed = businesses[0];
  assert.equal(reviewed.id, curated.id); assert.equal(reviewed.name, curated.name); assert.equal(reviewed.category, curated.category); assert.equal(reviewed.address, curated.address); assert.equal(reviewed.website, curated.website);
  assert.equal(reviewed.phone, ''); assert.equal(reviewed.mapsUrl, ''); assert.equal(reviewed.publicationStatus, 'published'); assert.equal(reviewed.partner, true); assert.equal(reviewed.bookingBenefit, true); assert.equal(reviewed.internalNotes, curated.internalNotes);
  // Only curated IDs have this precedence; repeated source rows cannot mutate
  // an earlier candidate with the same ID through a mismatched identity.
  assert.throws(() => assembleCatalogue({ curated: [], candidates: [candidate, { ...candidate, name: 'Outro lugar' }] }), /Identificador repetido/);
});

test('alias registry ignores inherited object properties and preserves only explicit reviewed links', () => {
  const candidate = base('constructor', { name: 'Empresa diferente', summary: '', verifiedAt: '', publicationStatus: 'draft' });
  const result = assembleCatalogue({ curated: [base('one')], candidates: [candidate], aliases: {} });
  assert.equal(result.businesses.length, 2); assert.equal(result.report.mergedDuplicates, 0);
});

test('large draft imports are deterministic and reviewed aliases preserve published facts and commercial flags', () => {
  const curated = [base('partner', { partner: true, bookingBenefit: true, internalNotes: 'Private approved commercial contract' })];
  const candidates = Array.from({ length: 1500 }, (_, index) => base(`candidate-${index}`, { name: `Comércio de teste ${index}`, category: 'compras', address: `Rua das Palmeiras, ${index + 1}`, summary: '', verifiedAt: '', publicationStatus: 'draft', internalNotes: `Private source point ${index}` }));
  candidates.push(base('wrong-category', { name: 'Casa das Flores Hotel Boutique', category: 'compras', address: 'Endereço divergente, 99', summary: '', verifiedAt: '', publicationStatus: 'draft', phone: '+55 62 99999-9999', internalNotes: 'Unverified raw website and point' }));
  const input = { curated, candidates, aliases: { 'wrong-category': 'partner' } };
  const previousFetch = globalThis.fetch; let remoteCalls = 0;
  globalThis.fetch = () => { remoteCalls++; throw new Error('No network authorized in importer'); };
  try {
    const first = assembleCatalogue(input), second = assembleCatalogue(input);
    assert.deepEqual(first, second); assert.equal(first.businesses.length, 1501); assert.equal(first.report.published, 1); assert.equal(first.report.draft, 1500);
    const partner = first.businesses.find(record => record.id === 'partner');
    assert.equal(partner.category, 'hospedagem'); assert.equal(partner.address, 'Rua da Fonte, 10'); assert.equal(partner.partner, true); assert.equal(partner.bookingBenefit, true); assert.equal(partner.phone, '');
    const publicRecords = first.businesses.filter(record => record.publicationStatus === 'published').map(publicBusiness);
    assert.equal(publicRecords.length, 1); assert.ok(!JSON.stringify(publicRecords).includes('Private')); assert.ok(!JSON.stringify(publicRecords).includes('Unverified')); assert.equal(publicRecords[0].bookingStatus, 'integration_pending');
    assert.equal(remoteCalls, 0);
  } finally { globalThis.fetch = previousFetch; }
});

test('cached cartography is private draft provenance and rebuilding current inputs never promotes its proposed websites or points', async () => {
  const read = async name => JSON.parse(await readFile(new URL(`../data/pirenopolis/${name}.json`, import.meta.url), 'utf8'));
  const cartography = await read('cartografia-candidates'), origins = await read('cartografia-origens');
  assert.ok(cartography.length >= 1000); assert.equal(origins.records.length, cartography.length);
  for (const record of cartography) {
    assert.equal(record.publicationStatus, 'draft'); assert.equal(record.verifiedAt, ''); assert.equal(record.partner, false); assert.equal(record.bookingBenefit, false);
    assert.equal(record.website, ''); assert.equal(record.mapsUrl, ''); assert.equal(record.location, null); assert.deepEqual(record.photos, []);
  }
  assert.ok(origins.records.every(record => record.sourceRecordId && record.license && record.attribution));
  const curated = (await Promise.all(['hospedagem', 'gastronomia-passeios', 'hospedagem-lote2', 'comercio-gastronomia-lote2', 'compras-lote3', 'servicos-lote3', 'passeios-cultura-lote3'].map(read))).flat();
  const candidates = (await Promise.all(['directory-candidates', 'guide-candidates', 'cartografia-candidates', 'piriservicos-candidates'].map(read))).flat();
  const enrichments = (await Promise.all(['enrichment-lote1', 'enrichment-hospedagem'].map(read))).flat();
  const input = { curated, candidates, enrichments, aliases: await read('aliases'), partnerships: await read('partnerships') };
  const first = assembleCatalogue(input), second = assembleCatalogue(input);
  assert.deepEqual(first, second); assert.ok(first.businesses.length >= 1000);
  assert.equal(first.report.published, curated.filter(record => record.publicationStatus === 'published').length);
  assert.ok(first.businesses.filter(record => record.id.startsWith('geo-')).every(record => record.publicationStatus === 'draft' && !record.partner && !record.bookingBenefit && !record.website && !record.mapsUrl && record.location === null && !record.photos.length));
  assert.ok(first.businesses.filter(record => record.partner).every(record => record.id === 'pousada-casa-zanotto'));
  const published = first.businesses.filter(record => record.publicationStatus === 'published').map(publicBusiness);
  assert.ok(published.every(record => !Object.hasOwn(record, 'internalNotes') && !Object.hasOwn(record, 'tenantId')));
});

test('versioned input manifest rebuilds the complete research without exposing drafts, pending photos or private links', async () => {
  const read = async name => JSON.parse(await readFile(new URL('../data/pirenopolis/' + name, import.meta.url), 'utf8'));
  const manifest = await read('catalogue-inputs.json');
  const groups = Object.fromEntries(await Promise.all(['curated', 'candidates', 'enrichments', 'revisions'].map(async key => [key, (await Promise.all(manifest[key].map(read))).flat()])));
  const input = { ...groups, aliases: await read('aliases.json'), partnerships: await read('partnerships.json') };
  const rebuilt = assembleCatalogue(input), bundle = await read('businesses.json');
  let finalRecords = manifest.publicationPolicy ? planOpenCataloguePublication(rebuilt.businesses, await read(manifest.publicationPolicy)).plans.map(row => row.record) : rebuilt.businesses;
  const channels = new Map((await Promise.all((manifest.publicChannels || []).map(read))).flat().map(row => [row.id, row]));
  finalRecords = finalRecords.map(record => {
    const proposal = channels.get(record.id);
    if (!proposal || proposal.name !== record.name) return record;
    const plan = planPublicChannels(record, proposal);
    return plan.action === 'update' ? plan.record : record;
  });
  const digest = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');
  assert.equal(digest(finalRecords), digest(bundle.businesses), 'Regere a base distribuída após alterar fontes ou regras de importação.');
  assert.ok(rebuilt.report.total > 1300); assert.ok(rebuilt.report.published > 100); assert.ok(groups.revisions.length > 200);
  const publicRecords = finalRecords.filter(record => record.publicationStatus === 'published').map(publicBusiness);
  assert.ok(publicRecords.every(record => !Object.hasOwn(record, 'internalNotes') && !Object.hasOwn(record, 'tenantId')));
  assert.ok(publicRecords.flatMap(record => record.photos).every(photo => photo.reviewStatus === 'approved' && photo.displayAllowed));
  assert.deepEqual(rebuilt.businesses.filter(record => record.partner).map(record => record.id), ['pousada-casa-zanotto']);
});
