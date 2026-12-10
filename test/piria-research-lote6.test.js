import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeBusiness } from '../src/nagabot/catalogue.js';
import { researchFingerprint, RESEARCH_ACTOR } from '../src/nagabot/catalogue-seed.js';
import { validateNewRecord, duplicateReasons, planExistingPatch, guardedSeedDb, activeActor } from '../scripts/import-piria-research-lote6.mjs';

const originalSummary = 'Cadastro de Teste Cultural no catálogo de serviços de Pirenópolis. Informações a confirmar.';
const substantive = 'Espaço cultural de Pirenópolis dedicado a atividades artísticas, encontros e oficinas. Confira no canal oficial a programação disponível e os procedimentos para participar.';
const source = { url: 'https://example.com/programacao', title: 'Canal próprio do estabelecimento', checkedAt: '2026-12-09' };
const business = patch => normalizeBusiness({ id: 'teste-cultural', name: 'Teste Cultural', category: 'servicos', summary: substantive,
  address: 'Rua do Bonfim, 15, Centro Histórico, Pirenópolis - GO', website: 'https://example.com/', phone: '+55 62 99999-0000',
  publicationStatus: 'published', verificationStatus: 'documented', verifiedAt: '2026-12-09', sources: [source], ...patch }, patch?.id || 'teste-cultural');
const current = patch => ({ ...business({ summary: originalSummary }), createdAt: '2026-12-01T00:00:00.000Z', updatedAt: '2026-12-01T00:00:00.000Z', updatedBy: RESEARCH_ACTOR, ...patch });
const metadata = record => {
  const { createdAt, updatedAt, updatedBy, ...fields } = record;
  return { businessId: record.id, fingerprint: researchFingerprint(fields) };
};
const proposal = { id: 'teste-cultural', summary: substantive, sources: [{ url: 'https://example.com/sobre', title: 'Sobre o espaço', checkedAt: '2026-12-09' }] };

test('new publication needs useful location, substantive text, individual source and primary evidence for documented status', () => {
  assert.equal(validateNewRecord(business()).publicationStatus, 'published');
  assert.throws(() => validateNewRecord(business({ address: 'Pirenópolis' })), { code: 'new_published_evidence_missing' });
  assert.throws(() => validateNewRecord(business({ summary: originalSummary })), { code: 'new_published_evidence_missing' });
  assert.throws(() => validateNewRecord(business({ website: 'https://piri.com.br/melhor-de-piri/local/' })), { code: 'new_primary_source_missing' });
  assert.throws(() => validateNewRecord(business({ partner: true })), { code: 'new_record_requirements' });
});

test('unverified publication accepts individual directory records or articles but demands an explicit confirmation notice', () => {
  for (const url of ['https://piri.com.br/melhor-de-piri/teste-cultural/', 'https://piri.com.br/gastronomia/teste-cultural/']) {
    const record = business({ verificationStatus: 'unverified', verifiedAt: '', website: '', sources: [{ ...source, url }] });
    assert.equal(validateNewRecord(record).verificationStatus, 'unverified');
  }
  for (const url of ['https://piri.com.br/melhor-de-piri/', 'https://piri.com.br/gastronomia/', 'https://piri.com.br/category/restaurantes/']) {
    assert.throws(() => validateNewRecord(business({ verificationStatus: 'unverified', verifiedAt: '', website: '', sources: [{ ...source, url }] })), { code: 'new_published_evidence_missing' });
  }
  assert.throws(() => validateNewRecord(business({ verificationStatus: 'unverified', verifiedAt: '', summary: 'Espaço cultural dedicado a atividades e experiências artísticas em Pirenópolis.' })), { code: 'new_confirmation_notice_missing' });
});

test('only the exact generated summary is replaced when research owner and metadata agree', () => {
  const record = current(), result = planExistingPatch(record, metadata(record), { proposal, replaceGenericSummary: true, appendNote: 'Pesquisa pública individual.' });
  assert.equal(result.record.summary, substantive); assert.equal(result.changed, true);
  for (const field of ['id', 'name', 'publicationStatus', 'verifiedAt', 'verificationStatus', 'photos', 'partner', 'bookingBenefit', 'tenantId']) assert.deepEqual(result.record[field], record[field]);
  assert.ok(!result.conflicts.some(row => row.field === 'summary' && row.code === 'fact_conflict'));
});

test('substantive, administrative, commercial or stale-fingerprint records do not have their summary replaced', () => {
  for (const patch of [{ summary: 'Texto editorial preenchido e revisado por uma pessoa responsável.' }, { updatedBy: 'admin-existing' }, { partner: true }, { tenantId: 'tenant-a' }, { publicationStatus: 'archived' }]) {
    const record = current(patch), result = planExistingPatch(record, metadata(record), { proposal, replaceGenericSummary: true });
    assert.equal(result.record.summary, record.summary);
  }
  const record = current(), result = planExistingPatch(record, { businessId: record.id, fingerprint: 'stale' }, { proposal, replaceGenericSummary: true });
  assert.equal(result.record.summary, originalSummary);
  assert.ok(result.conflicts.some(row => row.code === 'generic_summary_replacement_protected'));
});

test('ID, canonical name and registered aliases block creates; shared booking domain or phone alone is a review warning', () => {
  const record = business(), peer = business({ id: 'other-local', name: 'Outra Unidade' });
  assert.ok(duplicateReasons(record, [record]).some(row => row.code === 'duplicate_id' && row.severity === 'block'));
  assert.ok(duplicateReasons(record, [{ ...peer, name: 'TÉSTE cultural' }]).some(row => row.code === 'duplicate_name' && row.severity === 'block'));
  assert.ok(duplicateReasons(record, [peer], { 'teste-cultural': 'other-local' }).some(row => row.code === 'duplicate_alias' && row.severity === 'block'));
  const warnings = duplicateReasons(record, [peer]);
  assert.ok(warnings.some(row => row.code === 'shared_official_domain'));
  assert.ok(warnings.some(row => row.code === 'shared_phone'));
  assert.ok(warnings.every(row => row.severity === 'review'));
});

test('snapshot changes stop the transaction before any business write', async () => {
  const record = current(), changed = current({ summary: 'Mudança concorrente no conteúdo.' }); let writes = 0;
  const document = path => ({ path, collection: name => collection(path + '/' + name) });
  const collection = path => ({ doc: id => document(path + '/' + id) });
  const root = document('nagabot/main');
  const db = { projectId: 'fut-ia-97aeb', collection, getAll() {}, async runTransaction(work) { return work({
    async get() { return { exists: true, data: () => ({ status: 'active', platformRole: 'superadmin' }) }; },
    async getAll() { return [{ exists: true, data: () => changed }]; },
    set() { writes++; }, create() { writes++; }
  }); } };
  const guarded = guardedSeedDb(db, root, new Map([[record.id, { previous: record }]]), 'admin-existing');
  await assert.rejects(() => guarded.runTransaction(async tx => {
    await tx.getAll(root.collection('businesses').doc(record.id)); tx.set(root.collection('businesses').doc(record.id), record);
  }), { code: 'research_snapshot_changed' });
  assert.equal(writes, 0);
});

test('expired bootstrap UID can resolve only the known, already-active administrative account, never an arbitrary admin', async () => {
  const users = [{ uid: 'replacement-admin', email: 'naga@nagasistemas.com', status: 'active', platformRole: 'superadmin' }];
  const repository = { async getUser(uid) { return users.find(user => user.uid === uid) || null; }, async listUsers() { return users; } };
  assert.equal((await activeActor(repository, { NAGABOT_SUPERADMIN_UIDS: 'expired-admin' })).uid, 'replacement-admin');
  users[0].email = 'other@example.test';
  await assert.rejects(() => activeActor(repository, { NAGABOT_SUPERADMIN_UIDS: 'expired-admin' }), { code: 'active_superadmin_required' });
});
