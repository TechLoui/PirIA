import test from 'node:test';
import assert from 'node:assert/strict';
import { planResearchRecord, researchFingerprint, RESEARCH_ACTOR, seedResearchCatalogue } from '../src/nagabot/catalogue-seed.js';
const sample = { id: 'example', name: 'Exemplo', category: 'passeios', summary: 'Descrição de pesquisa.', sources: [{ url: 'https://example.org/atrativo', checkedAt: '2026-12-03' }], verifiedAt: '2026-12-03', publicationStatus: 'published' };
test('pesquisa preserva edição administrativa e arquivamento, mesmo quando o conteúdo coincide', () => {
  const next = planResearchRecord(sample, null, null);
  const previous = { ...next.record, updatedBy: 'admin' };
  const metadata = { businessId: sample.id, fingerprint: next.fingerprint };
  assert.equal(planResearchRecord(sample, previous, metadata).action, 'preserve');
  assert.equal(planResearchRecord(sample, { ...previous, publicationStatus: 'archived' }, metadata).action, 'preserve');
});
test('importação idempotente atualiza somente pesquisas que ninguém modificou', () => {
  const initial = planResearchRecord(sample, null, null);
  const previous = { ...initial.record, updatedBy: RESEARCH_ACTOR };
  const metadata = { businessId: sample.id, fingerprint: initial.fingerprint };
  assert.equal(planResearchRecord(sample, previous, metadata).action, 'unchanged');
  assert.equal(planResearchRecord({ ...sample, summary: 'Informação nova e confirmada.' }, previous, metadata).action, 'update');
  assert.equal(planResearchRecord(sample, { ...previous, address: 'Edição manual' }, metadata).action, 'preserve');
  assert.equal(planResearchRecord(sample, previous, { ...metadata, businessId: 'other' }).action, 'preserve');
  assert.equal(researchFingerprint(previous), initial.fingerprint);
});
const fakeDb = () => {
  const data = new Map(), writes = [];
  const ref = path => ({ path, collection: name => ref(path + '/' + name), doc: id => ref(path + '/' + id) });
  const getAll = async (...refs) => refs.map(r => ({ exists: data.has(r.path), data: () => data.get(r.path) }));
  const write = (kind, r, value) => { if (kind === 'create' && data.has(r.path)) throw new Error('Exists'); data.set(r.path, value); writes.push({ kind, path: r.path }); };
  const db = { projectId: 'fut-ia-97aeb', collection: name => ref(name), getAll,
    async runTransaction(work) { return work({ getAll, create: (r,v) => write('create',r,v), set: (r,v) => write('set',r,v) }); } };
  const rootCollection = db.collection;
  db.collection = name => { const r = rootCollection(name); const doc = r.doc; r.doc = id => { const root = doc(id); const collection = root.collection; root.collection = name => { const c = collection(name); const d = c.doc; c.doc = id => ({ ...d(id), create: async v => write('create',d(id),v) }); return c; }; return root; }; return r; };
  return { db, data, writes };
};
test('prévia não grava e aplicação usa apenas catálogo, metadados e manifesto', async () => {
  const fake = fakeDb();
  const preview = await seedResearchCatalogue({ db: fake.db, records: [sample], importId: 'preview' });
  assert.equal(preview.create, 1); assert.equal(fake.writes.length, 0);
  const result = await seedResearchCatalogue({ db: fake.db, records: [sample], importId: 'first', apply: true });
  assert.equal(result.create, 1); assert.equal(fake.writes.length, 4);
  assert.ok(fake.writes.every(w => /^nagabot\/main\/(businesses|catalogueResearchMeta|catalogueImports|catalogueState)\//.test(w.path)));
  const repeated = await seedResearchCatalogue({ db: fake.db, records: [sample], importId: 'second', apply: true });
  assert.equal(repeated.unchanged, 1); assert.equal(fake.writes.filter(w => w.path.includes('/businesses/')).length, 1);
});
test('projeto incorreto e base duplicada falham antes de qualquer escrita', async () => {
  const fake = fakeDb();
  await assert.rejects(seedResearchCatalogue({ db: { ...fake.db, projectId: 'cutroom-9104a' }, records: [sample], importId: 'wrong', apply: true }));
  await assert.rejects(seedResearchCatalogue({ db: fake.db, records: [sample, sample], importId: 'duplicate', apply: true }));
  assert.equal(fake.writes.length, 0);
});
