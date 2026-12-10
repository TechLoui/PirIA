import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeBusiness } from '../src/nagabot/catalogue.js';
import { planHotelEnrichment, enrichmentFingerprint, writeHotelEnrichmentBatch, applyHotelEnrichmentBatches } from '../scripts/enrich-piria-hospedagem-lote7.mjs';

const base = patch => ({ ...normalizeBusiness({ name: 'Pousada de teste', category: 'hospedagem', summary: 'Cadastro de Pousada de teste no catálogo de hospedagem de Pirenópolis. Informações a confirmar.', publicationStatus: 'published', verificationStatus: 'unverified', sources: [{ url: 'https://guide.example.org/pousada-teste', title: 'Guia', checkedAt: '2026-12-02' }], address: 'Rua Original, 1', phone: '+55 62 99999-0000' }, 'test-hotel'), updatedBy: 'existing-administrator', createdAt: '2026-12-02T12:00:00Z', profileVersion: 8, ...patch });
const proposal = patch => ({ id: 'test-hotel', name: 'Pousada de teste', status: 'researched', website: 'https://pousada-teste.example.org/', summary: 'Hospedagem que informa suítes com cozinha e varanda, além de piscina de uso coletivo. O café da manhã é servido em fins de semana; confirme o serviço para as datas da reserva.', tags: ['cozinha', 'piscina'], sources: [{ url: 'https://pousada-teste.example.org/', title: 'Site próprio', checkedAt: '2026-12-09' }], address: 'Rua Nova, 2', phone: '+55 62 98888-0000', ...patch });

test('authorized enrichment replaces only a generated placeholder, preserving substantive populated facts and verification', () => {
  const current = base(), snapshot = structuredClone(current), result = planHotelEnrichment(current, proposal());
  assert.equal(result.action, 'update'); assert.equal(result.record.summary, proposal().summary);
  assert.equal(result.record.website, proposal().website); assert.equal(result.record.address, current.address); assert.equal(result.record.phone, current.phone);
  assert.deepEqual(result.conflicts, ['address', 'phone']);
  for (const key of ['id', 'name', 'category', 'publicationStatus', 'verificationStatus', 'verifiedAt', 'photos', 'partner', 'bookingBenefit', 'tenantId']) assert.deepEqual(result.record[key], current[key]);
  assert.deepEqual(current, snapshot);
});

test('manual substantive text, client-linked records, commercial flags, drafts and archives stay protected', () => {
  for (const patch of [{ summary: 'Descrição já revisada e escrita por uma pessoa.' }, { tenantId: 'tenant-1' }, { partner: true }, { bookingBenefit: true, partner: true }, { publicationStatus: 'draft' }, { publicationStatus: 'archived' }, { category: 'gastronomia' }]) assert.equal(planHotelEnrichment(base(patch), proposal()).action, 'preserve');
});

test('pending evidence does not create content and arbitrary sources cannot be labeled as the own channel', () => {
  assert.equal(planHotelEnrichment(base(), proposal({ status: 'pending', summary: '' })).action, 'pending');
  for (const website of ['https://booking.com/hotel/br/test', 'https://piri.com.br/melhor-de-piri/test', 'https://linktr.ee/test']) assert.throws(() => planHotelEnrichment(base(), proposal({ website })), { code: 'own_source_required' });
  assert.throws(() => planHotelEnrichment(base(), proposal({ sources: [{ url: 'https://other.example.org/', checkedAt: '2026-12-09' }] })), { code: 'own_source_required' });
});

test('a mismatching identity and incomplete or unsafe schema never plan a write', () => {
  assert.throws(() => planHotelEnrichment(base(), proposal({ name: 'Outra Pousada' })), { code: 'research_identity_mismatch' });
  assert.throws(() => planHotelEnrichment(base(), proposal({ summary: 'Texto curto' })), { code: 'substantive_original_summary_required' });
  assert.throws(() => planHotelEnrichment(base(), proposal({ website: 'http://pousada-teste.example.org/' })), { code: 'invalid_business' });
});

test('source overflow preserves the record and duplicate tags and sources stay bounded', () => {
  const many = Array.from({ length: 12 }, (_, i) => ({ url: 'https://guide.example.org/' + i, checkedAt: '2026-12-02', title: 'Fonte' }));
  assert.equal(planHotelEnrichment(base({ sources: many }), proposal()).reason, 'source_limit_requires_review');
  const result = planHotelEnrichment(base({ tags: ['cozinha'] }), proposal());
  assert.deepEqual(result.record.tags, ['cozinha', 'piscina']); assert.equal(result.record.sources.length, 2);
});

test('fingerprints cover concurrent content, ownership and version changes without depending on key order', () => {
  const current = base();
  assert.notEqual(enrichmentFingerprint(current), enrichmentFingerprint({ ...current, updatedBy: 'another-owner' }));
  assert.notEqual(enrichmentFingerprint(current), enrichmentFingerprint({ ...current, profileVersion: 9 }));
  assert.equal(enrichmentFingerprint(current), enrichmentFingerprint(Object.fromEntries(Object.entries(current).reverse())));
});

test('an operator hub needs the linked individual listing, without accepting a generic directory or just a hub', () => {
  const p = proposal({ website: 'https://linktr.ee/test-hotel', sources: [{ url: 'https://linktr.ee/test-hotel', title: 'Operador', checkedAt: '2026-12-09' }, { url: 'https://www.airbnb.com/rooms/12345678', title: 'Acomodação vinculada pelo operador', checkedAt: '2026-12-09' }] });
  assert.equal(planHotelEnrichment(base(), p).action, 'update');
  assert.throws(() => planHotelEnrichment(base(), { ...p, sources: p.sources.slice(0, 1) }), { code: 'own_source_required' });
});

test('transaction rechecks the administrator and entire intended snapshot before the first write', async () => {
  const current = base(), plan = planHotelEnrichment(current, proposal());
  const batch = [{ current, next: plan.record, expected: enrichmentFingerprint(current) }];
  const root = { collection(name) { return { doc(id) { return { path: name + '/' + id }; } }; } };
  const fixture = (user, observed) => {
    const writes = []; let wrote = false;
    const db = { runTransaction: async work => work({
      get: async () => { assert.equal(wrote, false); return { exists: true, data: () => user }; },
      getAll: async () => { assert.equal(wrote, false); return [{ exists: true, data: () => observed }]; },
      set(ref, data) { wrote = true; writes.push({ path: ref.path, data }); },
    }) };
    return { db, writes };
  };
  const options = { root, batch, actorUid: 'admin', at: '2026-12-09T20:00:00Z', importId: 'test-import', sourceSha256: 'a'.repeat(64) };
  const revoked = fixture({ status: 'inactive', platformRole: 'superadmin' }, current);
  await assert.rejects(() => writeHotelEnrichmentBatch({ ...options, db: revoked.db }), { code: 'active_superadmin_required' }); assert.equal(revoked.writes.length, 0);
  const changed = fixture({ status: 'active', platformRole: 'superadmin' }, { ...current, updatedBy: 'new-owner' });
  await assert.rejects(() => writeHotelEnrichmentBatch({ ...options, db: changed.db }), { code: 'enrichment_snapshot_changed' }); assert.equal(changed.writes.length, 0);
  const valid = fixture({ status: 'active', platformRole: 'superadmin' }, current);
  await writeHotelEnrichmentBatch({ ...options, db: valid.db });
  assert.equal(valid.writes.length, 3); const saved = valid.writes.find(row => row.path === 'businesses/test-hotel').data;
  assert.equal(saved.updatedBy, current.updatedBy); assert.equal(saved.createdAt, current.createdAt); assert.equal(saved.profileVersion, 9); assert.equal(saved.summary, proposal().summary);
});

test('failure in the second batch retains confirmed progress and the uncertain batch without retrying writes', async () => {
  const approved = Array.from({ length: 31 }, (_, index) => ({ current: { id: 'hotel-' + index } }));
  const checkpoints = [], calls = [];
  const options = { approved, actorUid: 'admin', at: '2026-12-09T20:00:00Z', importId: 'partial-import', sourceSha256: 'a'.repeat(64),
    checkpoint: async value => { checkpoints.push(structuredClone(value)); },
    writeBatch: async ({ batch }) => {
      assert.ok(checkpoints.length > 0, 'checkpoint must precede all database writes');
      assert.deepEqual(checkpoints.at(-1).inFlightIds, batch.map(row => row.current.id));
      calls.push(batch.map(row => row.current.id));
      if (calls.length === 2) throw Object.assign(Error('simulated'), { code: 'second_batch_failed' });
    } };
  let caught;
  try { await applyHotelEnrichmentBatches(options); } catch (error) { caught = error; }
  assert.equal(caught.code, 'second_batch_failed'); assert.equal(calls.length, 2, 'no application-level retry or third batch');
  const progress = caught.enrichmentProgress;
  assert.equal(progress.complete, false); assert.equal(progress.partial, true); assert.equal(progress.possibleCommittedBatches, true);
  assert.equal(progress.importId, 'partial-import'); assert.equal(progress.plannedIds.length, 31);
  assert.deepEqual(progress.confirmedIds, calls[0]); assert.equal(progress.confirmedBusinessWrites, 15); assert.equal(progress.confirmedBatches, 1);
  assert.deepEqual(progress.inFlightIds, calls[1]); assert.deepEqual(checkpoints.at(-1), progress);
});

test('a missing initial checkpoint stops before writing and acknowledged batches are checkpointed once', async () => {
  const approved = [{ current: { id: 'hotel-one' } }]; let writes = 0;
  await assert.rejects(() => applyHotelEnrichmentBatches({ approved, importId: 'checkpoint-failed', checkpoint: async () => { throw Object.assign(Error('disk'), { code: 'checkpoint_failed' }); }, writeBatch: async () => { writes++; } }), { code: 'checkpoint_failed' });
  assert.equal(writes, 0);
  const checkpoints = [];
  const result = await applyHotelEnrichmentBatches({ approved, importId: 'acknowledged', at: '2026-12-09T20:00:00Z', checkpoint: async value => { checkpoints.push(structuredClone(value)); }, writeBatch: async () => { writes++; } });
  assert.equal(writes, 1); assert.equal(result.confirmedBusinessWrites, 1); assert.equal(result.inFlightIds.length, 0);
  assert.equal(checkpoints[0].confirmedBusinessWrites, 0); assert.deepEqual(checkpoints.at(-1).confirmedIds, ['hotel-one']);
  assert.equal(result.complete, false, 'general audit and final snapshots still need to complete in the CLI');
});
