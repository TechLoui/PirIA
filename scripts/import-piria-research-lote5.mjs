import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { createHash, randomUUID } from 'node:crypto';
import { createNagabotFirebase } from '../src/nagabot/firebase.js';
import { createFirestoreRepository } from '../src/nagabot/repository.js';
import { createCatalogueService, normalizeBusiness } from '../src/nagabot/catalogue.js';
import { hasUsefulCatalogueLocation } from '../src/nagabot/catalogue-approval.js';
import { buildCatalogueResearchPatch } from '../src/nagabot/catalogue-research-patch.js';
import { planResearchRecord, seedResearchCatalogue, RESEARCH_PROJECT } from '../src/nagabot/catalogue-seed.js';
import { requireSuperadmin, resolveActor, assertId } from '../src/nagabot/policy.js';

const args = process.argv.slice(2);
const fail = code => Object.assign(new Error(code), { code });
const apply = args.length === 1 && args[0] === '--apply';
const output = new URL('../output/', import.meta.url);
const reportUrl = new URL('piria-research-lote5-' + (apply ? 'applied' : 'preview') + '.json', output);
const inputFiles = [
  { kind: 'verified', name: 'lote5-new-verified.json' },
  { kind: 'candidate', name: 'lote5-new-candidates.json' },
  { kind: 'patch', name: 'lote5-research-patches.json' },
];
const fold = value => String(value || '').normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const identity = record => record.category + '\n' + fold(record.name);
const withoutAudit = value => {
  const { createdAt, updatedAt, updatedBy, profileVersion, ...fields } = value;
  return fields;
};
const digest = value => createHash('sha256').update(value).digest('hex');
const rawFingerprint = value => digest(JSON.stringify({ record: normalizeBusiness(withoutAudit(value), value.id), owner: value.updatedBy ?? null }));
const summary = records => ({
  total: records.length, published: records.filter(row => row.publicationStatus === 'published').length,
  draft: records.filter(row => row.publicationStatus === 'draft').length,
  archived: records.filter(row => row.publicationStatus === 'archived').length,
  categories: Object.fromEntries([...new Set(records.map(row => row.category))].sort().map(category => [category, {
    total: records.filter(row => row.category === category).length,
    published: records.filter(row => row.category === category && row.publicationStatus === 'published').length,
  }])),
});
function validateVerified(raw) {
  const record = normalizeBusiness(withoutAudit(raw), raw.id);
  const host = value => new URL(value).hostname.toLowerCase().replace(/^www\./, '');
  if (record.publicationStatus !== 'published' || !record.sources.length || !record.website || !record.phone
    || !/^[+()\d .-]+$/.test(record.phone) || !/^\d{8,15}$/.test(record.phone.replace(/\D/g, ''))
    || !hasUsefulCatalogueLocation(record.address) || record.partner || record.bookingBenefit || record.tenantId
    || record.photos.some(photo => photo.reviewStatus === 'approved' || photo.displayAllowed)) throw fail('verified_record_requirements');
  if (/(?:^|\.)(?:piri\.com\.br|piriservicos\.com\.br|goias\.cc|instagram\.com|facebook\.com|google\.[a-z.]+|googleapis\.com|booking\.com|airbnb\.com(?:\.br)?|tripadvisor\.com(?:\.br)?|linktr\.ee)$/.test(host(record.website))
    || !record.sources.some(source => host(source.url) === host(record.website))) throw fail('verified_primary_source_missing');
  return record;
}
async function activeActor(repository) {
  const ids = [...new Set(String(process.env.NAGABOT_SUPERADMIN_UIDS || '').split(',').map(value => value.trim()).filter(Boolean))];
  for (const uid of ids) {
    try { const user = await resolveActor(repository, uid); requireSuperadmin(user); return user; }
    catch (error) { if (!['invalid_id', 'access_denied', 'superadmin_required'].includes(error.code)) throw error; }
  }
  throw fail('active_superadmin_required');
}
async function readRaw(db, root, records) {
  const values = new Map();
  for (let offset = 0; offset < records.length; offset += 20) {
    const group = records.slice(offset, offset + 20);
    const refs = group.flatMap(record => [root.collection('businesses').doc(record.id), root.collection('catalogueResearchMeta').doc(record.id)]);
    const snapshots = await db.getAll(...refs);
    group.forEach((record, index) => values.set(record.id, {
      previous: snapshots[index * 2].exists ? snapshots[index * 2].data() : null,
      metadata: snapshots[index * 2 + 1].exists ? snapshots[index * 2 + 1].data() : null,
    }));
  }
  return values;
}
function guardedSeedDb(db, root, expected, actorUid) {
  const protectedPaths = new Map([...expected].map(([id, value]) => [root.collection('businesses').doc(id).path, value.previous ? rawFingerprint(value.previous) : null]));
  return {
    projectId: db.projectId,
    collection: name => db.collection(name),
    getAll: (...refs) => db.getAll(...refs),
    runTransaction: work => db.runTransaction(async tx => {
      // Keep the initiating administrator and the snapshot intention inside
      // the same transaction that the existing seed writes will commit.
      const admin = await tx.get(root.collection('users').doc(actorUid));
      if (!admin.exists || admin.data().status !== 'active') throw fail('access_denied');
      requireSuperadmin(admin.data());
      return work({
        getAll: async (...refs) => {
          const snapshots = await tx.getAll(...refs);
          refs.forEach((ref, index) => {
            if (!protectedPaths.has(ref.path)) return;
            const snapshot = snapshots[index], current = snapshot.exists ? rawFingerprint(snapshot.data()) : null;
            if (current !== protectedPaths.get(ref.path)) throw fail('research_snapshot_changed');
          });
          return snapshots;
        },
        create: (...values) => tx.create(...values),
        set: (...values) => tx.set(...values),
      });
    }),
  };
}

let firebase, report;
try {
  if (args.length > 1 || args.length === 1 && !apply) throw fail('invalid_arguments');
  if (process.env.NAGABOT_FIREBASE_PROJECT_ID !== RESEARCH_PROJECT) throw fail('wrong_project');
  const hash = createHash('sha256'), inputs = [];
  for (const file of inputFiles) {
    const bytes = await readFile(new URL('../data/pirenopolis/' + file.name, import.meta.url));
    if (bytes.length > 8 * 1024 * 1024) throw fail('input_too_large');
    const rows = JSON.parse(bytes.toString('utf8'));
    if (!Array.isArray(rows) || rows.length > 5000) throw fail('invalid_input_array');
    hash.update(file.name + '\0').update(bytes).update('\0');
    inputs.push(...rows.map(raw => {
      if (file.kind === 'patch' && (!raw || typeof raw !== 'object' || Array.isArray(raw) || Object.keys(raw).some(key => !['proposal', 'appendNote'].includes(key)))) throw fail('invalid_patch_entry');
      const proposal = file.kind === 'patch' ? raw.proposal : raw;
      assertId(proposal?.id, 'Empresa');
      return { kind: file.kind, proposal, appendNote: file.kind === 'patch' ? raw.appendNote ?? '' : '' };
    }));
  }
  if (new Set(inputs.map(row => row.proposal.id)).size !== inputs.length) throw fail('duplicate_input_id');
  const sourceSha256 = hash.digest('hex'), importId = 'research-lote5-' + randomUUID(), at = new Date().toISOString();
  firebase = await createNagabotFirebase();
  if (firebase.db.projectId !== RESEARCH_PROJECT) throw fail('wrong_project');
  const repository = createFirestoreRepository(firebase.db), actor = await activeActor(repository);
  const root = firebase.db.collection('nagabot').doc('main');
  const [known, existing] = await Promise.all([
    createCatalogueService({ repository }).recordsAdmin(actor.uid),
    repository.listBusinesses(),
  ]);
  // The bundle may already contain this new research release. Its fallback
  // rows are useful for collision detection but are not Firestore documents.
  const byId = new Map(existing.map(record => [record.id, record]));
  const names = new Map();
  for (const record of known) names.set(identity(record), [...(names.get(identity(record)) || []), record.id]);
  const actions = [], proposedRecords = [];
  report = { at, mode: apply ? 'apply' : 'preview', projectId: RESEARCH_PROJECT, importId, sourceSha256,
    inputFiles: inputFiles.map(file => file.name), inputs: inputs.length, sourceRequests: 0,
    before: summary(existing), after: summary(existing), actions, conflicts: [], counts: {}, businessWrites: 0 };
  for (const input of inputs) {
    const current = byId.get(input.proposal.id);
    const action = { id: input.proposal.id, name: current?.name || input.proposal.name || '', input: input.kind,
      beforeStatus: current?.publicationStatus || null, action: 'unchanged', conflicts: [], ignoredFields: [] };
    actions.push(action);
    if (!current && input.kind === 'patch') { action.action = 'missing_target'; action.conflicts.push({ field: 'id', code: 'missing_target' }); continue; }
    const result = current ? buildCatalogueResearchPatch(current, input.proposal, { appendNote: input.appendNote })
      : input.kind === 'verified' ? { record: validateVerified(input.proposal), changed: true, preserve: false, conflicts: [], ignoredFields: [] }
        : buildCatalogueResearchPatch(null, input.proposal);
    action.conflicts = result.conflicts; action.ignoredFields = result.ignoredFields; action.afterStatus = result.record.publicationStatus;
    if (result.preserve) { action.action = 'preserve'; continue; }
    if (result.conflicts.some(row => row.code === 'source_limit_reached')) {
      // A sparse proposal does not map each fact to a particular retained
      // source. Keep the whole proposal private rather than save facts whose
      // supporting source may have fallen beyond the twelve-source limit.
      action.action = 'preserve'; action.afterStatus = current?.publicationStatus || null;
      action.conflicts.push({ field: 'sources', code: 'source_provenance_incomplete' }); continue;
    }
    if (!result.changed) continue;
    if (!current) {
      const duplicates = names.get(identity(result.record)) || [];
      if (duplicates.some(id => id !== result.record.id)) { action.action = 'duplicate'; action.conflicts.push({ field: 'name', code: 'duplicate_name', otherIds: duplicates }); continue; }
      names.set(identity(result.record), [...duplicates, result.record.id]);
    }
    proposedRecords.push(result.record); action.action = current ? 'update' : 'create';
  }
  const raw = await readRaw(firebase.db, root, proposedRecords), seedRecords = [];
  for (const record of proposedRecords) {
    const action = actions.find(row => row.id === record.id), snapshot = raw.get(record.id), original = byId.get(record.id);
    if (Boolean(snapshot.previous) !== Boolean(original)
      || snapshot.previous && original && rawFingerprint(snapshot.previous) !== rawFingerprint(original)) {
      action.action = 'preserve'; action.conflicts.push({ field: 'record', code: 'research_snapshot_changed' }); continue;
    }
    const plan = planResearchRecord(record, snapshot.previous, snapshot.metadata);
    action.seedPlan = plan.action;
    if (!['create', 'update'].includes(plan.action)) { action.action = plan.action; continue; }
    seedRecords.push(record);
  }
  const projected = new Map(byId);
  seedRecords.forEach(record => projected.set(record.id, record));
  report.projectedAfter = summary([...projected.values()]);
  // The seed still performs its metadata/ownership checks and every write is
  // confined to research catalogue collections. No source URL is fetched.
  if (apply) requireSuperadmin(await resolveActor(repository, actor.uid));
  const seedResult = await seedResearchCatalogue({ db: apply ? guardedSeedDb(firebase.db, root, raw, actor.uid) : firebase.db,
    records: seedRecords, importId, sourceSha256, apply, at, batchSize: 20 });
  report.seed = seedResult;
  report.businessWrites = apply ? seedResult.create + seedResult.update : 0;
  if (apply) {
    const observed = await readRaw(firebase.db, root, seedRecords);
    for (const record of seedRecords) {
      const action = actions.find(row => row.id === record.id), value = observed.get(record.id);
      action.observedAction = value.metadata?.importId === importId ? value.previous && rawFingerprint(value.previous) === rawFingerprint({ ...record, updatedBy: 'piria-research-import' }) ? action.seedPlan : 'changed_after_commit' : 'preserve';
      action.plannedAction = action.action; action.action = action.observedAction;
    }
    report.after = summary(await repository.listBusinesses());
    await repository.appendAudit({ action: 'catalogue.research.lote5.import', actorUid: actor.uid, importId,
      sourceSha256, sourceRequests: 0, created: seedResult.create, updated: seedResult.update,
      preserved: seedResult.preserve, unchanged: seedResult.unchanged, before: report.before, after: report.after });
  }
  report.counts = Object.fromEntries([...new Set(actions.map(row => row.action))].map(action => [action, actions.filter(row => row.action === action).length]));
  report.conflicts = actions.filter(row => row.conflicts.length).map(row => ({ id: row.id, name: row.name, conflicts: row.conflicts }));
  report.complete = true;
  await mkdir(output, { recursive: true });
  await writeFile(reportUrl, JSON.stringify(report, null, 2) + '\n');
  console.log(JSON.stringify({ complete: true, mode: report.mode, sourceSha256, sourceRequests: 0,
    counts: report.counts, seed: seedResult, businessWrites: report.businessWrites,
    before: report.before, after: report.after, projectedAfter: report.projectedAfter, conflicts: report.conflicts.length }, null, 2));
} catch (error) {
  const code = /^[a-zA-Z0-9_-]{1,100}$/.test(String(error.code || '')) ? String(error.code) : 'research_lote5_failed';
  if (report) {
    report.complete = false; report.errorCode = code; report.possibleCommittedBatches = apply;
    await mkdir(output, { recursive: true }).then(() => writeFile(reportUrl, JSON.stringify(report, null, 2) + '\n')).catch(() => {});
  }
  console.error(JSON.stringify({ failed: true, code, possibleCommittedBatches: Boolean(apply && report), sourceRequests: 0 }));
  process.exitCode = 1;
} finally { await firebase?.close(); }
