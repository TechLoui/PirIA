import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { createHash, randomUUID } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { createNagabotFirebase } from '../src/nagabot/firebase.js';
import { createFirestoreRepository } from '../src/nagabot/repository.js';
import { createCatalogueService, normalizeBusiness } from '../src/nagabot/catalogue.js';
import { hasUsefulCatalogueLocation } from '../src/nagabot/catalogue-approval.js';
import { buildCatalogueResearchPatch } from '../src/nagabot/catalogue-research-patch.js';
import { planResearchRecord, seedResearchCatalogue, researchFingerprint, RESEARCH_ACTOR, RESEARCH_PROJECT } from '../src/nagabot/catalogue-seed.js';
import { requireSuperadmin, resolveActor, assertId } from '../src/nagabot/policy.js';

const fail = code => Object.assign(new Error(code), { code });
const fold = value => String(value || '').normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const withoutAudit = value => {
  const { createdAt, updatedAt, updatedBy, profileVersion, ...fields } = value;
  return fields;
};
const digest = value => createHash('sha256').update(value).digest('hex');
export const rawFingerprint = value => digest(JSON.stringify({ record: normalizeBusiness(withoutAudit(value), value.id), owner: value.updatedBy ?? null }));
const host = value => { try { return new URL(value).hostname.toLowerCase().replace(/^www\./, ''); } catch { return ''; } };
const sharedHost = value => /(?:^|\.)(?:piri\.com\.br|piriservicos\.com\.br|goias\.cc|instagram\.com|facebook\.com|google\.[a-z.]+|googleapis\.com|booking\.com|airbnb\.com(?:\.br)?|tripadvisor\.com(?:\.br)?|linktr\.ee|bit\.ly|wa\.me|youtube\.com)$/.test(value);
const phone = value => {
  let digits = String(value || '').replace(/\D/g, '');
  if (/^55\d{10,11}$/.test(digits)) digits = digits.slice(2);
  return digits.length >= 10 ? digits : '';
};
const individualSource = (source, record) => {
  const url = new URL(source.url);
  if (record.website && !sharedHost(host(record.website)) && host(source.url) === host(record.website)) return true;
  const path = url.pathname.replace(/\/+$/, '') || '/';
  return path !== '/' && !/^\/(?:hospedagem|gastronomia|guia-de-viagem|melhor-de-piri)$/i.test(path)
    && !/^\/(?:category|categoria|search|buscar|tags?)(?:\/|$)/i.test(path);
};
const protectedRecord = current => current.publicationStatus === 'archived' || Boolean(current.partner || current.bookingBenefit || current.tenantId) || current.updatedBy !== RESEARCH_ACTOR;
const genericSummary = value => /^Cadastro de .+ no catálogo de .+ de Pirenópolis\. Informações a confirmar\.$/.test(value);

export function validateNewRecord(raw) {
  const record = normalizeBusiness(withoutAudit(raw), raw.id);
  if (!['draft', 'published'].includes(record.publicationStatus) || !['documented', 'unverified'].includes(record.verificationStatus)
    || record.partner || record.bookingBenefit || record.tenantId || record.photos.length) throw fail('new_record_requirements');
  if (record.publicationStatus === 'published' && (record.summary.length < 60 || genericSummary(record.summary)
    || !hasUsefulCatalogueLocation(record.address) || !record.sources.some(source => individualSource(source, record)))) throw fail('new_published_evidence_missing');
  if (record.verificationStatus === 'documented' && (!record.website || sharedHost(host(record.website)) || !record.verifiedAt
    || !record.sources.some(source => host(source.url) === host(record.website)))) throw fail('new_primary_source_missing');
  if (record.publicationStatus === 'published' && record.verificationStatus === 'unverified' && !/confirm(?:ar|e)|a confirmar|confira|conferir/i.test(record.summary)) throw fail('new_confirmation_notice_missing');
  return record;
}

/** Names/IDs block a duplicate create. Host or phone alone is only a warning:
 * central booking contacts and one manager can represent distinct properties. */
export function duplicateReasons(record, existing, aliases = {}) {
  const reasons = [];
  const officialHost = record.website && !sharedHost(host(record.website)) ? host(record.website) : '';
  const numbers = new Set([phone(record.phone), phone(record.whatsapp)].filter(Boolean));
  for (const peer of existing) {
    if (peer.id === record.id) { reasons.push({ code: 'duplicate_id', otherId: peer.id, severity: 'block' }); continue; }
    if (aliases[record.id] === peer.id || aliases[peer.id] === record.id) reasons.push({ code: 'duplicate_alias', otherId: peer.id, severity: 'block' });
    if (fold(peer.name) === fold(record.name)) reasons.push({ code: 'duplicate_name', otherId: peer.id, severity: 'block' });
    if (officialHost && officialHost === host(peer.website)) reasons.push({ code: 'shared_official_domain', otherId: peer.id, severity: 'review' });
    if ([phone(peer.phone), phone(peer.whatsapp)].filter(Boolean).some(value => numbers.has(value))) reasons.push({ code: 'shared_phone', otherId: peer.id, severity: 'review' });
  }
  return reasons;
}

/** Only the exact generated placeholder may be replaced. Ownership and the
 * persisted metadata fingerprint must already agree; the seed rechecks both. */
export function planExistingPatch(current, metadata, input) {
  const result = buildCatalogueResearchPatch(current, input.proposal, { appendNote: input.appendNote || '' });
  if (!input.replaceGenericSummary || result.preserve) return result;
  if (protectedRecord(current) || !genericSummary(current.summary) || metadata?.businessId !== current.id || metadata.fingerprint !== researchFingerprint(withoutAudit(current))) {
    result.conflicts.push({ field: 'summary', code: 'generic_summary_replacement_protected' });
    return result;
  }
  const proposed = normalizeBusiness({ ...result.record, summary: input.proposal.summary }, current.id);
  if (proposed.summary.length < 60 || genericSummary(proposed.summary)) throw fail('summary_evidence_missing');
  result.record = proposed;
  result.changed = researchFingerprint(proposed) !== researchFingerprint(withoutAudit(current));
  result.conflicts = result.conflicts.filter(row => !(row.field === 'summary' && row.code === 'fact_conflict'));
  return result;
}

export async function activeActor(repository, env = process.env) {
  const ids = [...new Set(String(env.NAGABOT_SUPERADMIN_UIDS || '').split(',').map(value => value.trim()).filter(Boolean))];
  for (const uid of ids) {
    try { const user = await resolveActor(repository, uid); requireSuperadmin(user); return user; }
    catch (error) { if (!['invalid_id', 'access_denied', 'superadmin_required'].includes(error.code)) throw error; }
  }
  // An existing replacement of the known platform administrative identity was
  // verified in the persisted control plane. Never select an arbitrary admin.
  const active = (await repository.listUsers()).filter(user => user.status === 'active' && user.platformRole === 'superadmin'
    && typeof user.email === 'string' && user.email.toLowerCase() === 'naga@nagasistemas.com');
  if (active.length === 1) { const user = await resolveActor(repository, active[0].uid); requireSuperadmin(user); return user; }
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

/** Every intended record is compared again inside its write transaction. */
export function guardedSeedDb(db, root, expected, actorUid) {
  const protectedPaths = new Map([...expected].map(([id, value]) => [root.collection('businesses').doc(id).path, value.previous ? rawFingerprint(value.previous) : null]));
  return {
    projectId: db.projectId, collection: name => db.collection(name), getAll: (...refs) => db.getAll(...refs),
    runTransaction: work => db.runTransaction(async tx => {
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
        create: (...values) => tx.create(...values), set: (...values) => tx.set(...values),
      });
    }),
  };
}

const summary = records => ({ total: records.length, published: records.filter(row => row.publicationStatus === 'published').length,
  draft: records.filter(row => row.publicationStatus === 'draft').length, archived: records.filter(row => row.publicationStatus === 'archived').length });

export async function runImport(args = process.argv.slice(2)) {
  const apply = args.length === 1 && args[0] === '--apply';
  const output = new URL('../output/', import.meta.url), reportUrl = new URL('piria-research-lote6-' + (apply ? 'applied' : 'preview') + '.json', output);
  const inputFiles = [{ kind: 'new', name: 'lote6-new-records.json' }, { kind: 'patch', name: 'lote6-existing-patches.json' }];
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
        if (file.kind === 'patch' && (!raw || typeof raw !== 'object' || Array.isArray(raw) || Object.keys(raw).some(key => !['proposal', 'appendNote', 'replaceGenericSummary'].includes(key)) || raw.replaceGenericSummary !== undefined && typeof raw.replaceGenericSummary !== 'boolean')) throw fail('invalid_patch_entry');
        const proposal = file.kind === 'patch' ? raw.proposal : raw;
        assertId(proposal?.id, 'Empresa');
        return { kind: file.kind, proposal, appendNote: file.kind === 'patch' ? raw.appendNote ?? '' : '', replaceGenericSummary: raw.replaceGenericSummary === true };
      }));
    }
    if (new Set(inputs.map(row => row.proposal.id)).size !== inputs.length) throw fail('duplicate_input_id');
    const sourceSha256 = hash.digest('hex'), importId = 'research-lote6-' + randomUUID(), at = new Date().toISOString();
    firebase = await createNagabotFirebase();
    if (firebase.db.projectId !== RESEARCH_PROJECT) throw fail('wrong_project');
    const repository = createFirestoreRepository(firebase.db), actor = await activeActor(repository);
    const root = firebase.db.collection('nagabot').doc('main');
    const [known, existing] = await Promise.all([createCatalogueService({ repository }).recordsAdmin(actor.uid), repository.listBusinesses()]);
    const aliases = JSON.parse(await readFile(new URL('../data/pirenopolis/aliases.json', import.meta.url), 'utf8'));
    const byId = new Map(existing.map(record => [record.id, record]));
    const raw = await readRaw(firebase.db, root, inputs.map(row => row.proposal));
    const inputIds = new Set(inputs.map(row => row.proposal.id));
    // A fallback bundled row with this same new ID is not yet a Firestore doc.
    const actions = [], proposedRecords = [], acceptedNames = known.filter(row => byId.has(row.id) || !inputIds.has(row.id));
    report = { at, mode: apply ? 'apply' : 'preview', projectId: RESEARCH_PROJECT, namespace: 'nagabot/main/businesses', importId, sourceSha256,
      inputFiles: inputFiles.map(file => file.name), inputs: inputs.length, sourceRequests: 0, before: summary(existing), after: summary(existing), actions, conflicts: [], counts: {}, businessWrites: 0 };
    for (const input of inputs) {
      const current = byId.get(input.proposal.id), snapshot = raw.get(input.proposal.id);
      const action = { id: input.proposal.id, name: current?.name || input.proposal.name || '', input: input.kind, beforeStatus: current?.publicationStatus || null, action: 'unchanged', conflicts: [], ignoredFields: [] };
      actions.push(action);
      if (input.kind === 'new' && current) { action.action = 'duplicate'; action.conflicts.push({ code: 'duplicate_id', otherId: current.id }); continue; }
      if (!current && input.kind === 'patch') { action.action = 'missing_target'; action.conflicts.push({ field: 'id', code: 'missing_target' }); continue; }
      if (Boolean(snapshot.previous) !== Boolean(current) || snapshot.previous && current && rawFingerprint(snapshot.previous) !== rawFingerprint(current)) {
        action.action = 'preserve'; action.conflicts.push({ field: 'record', code: 'research_snapshot_changed' }); continue;
      }
      const result = current ? planExistingPatch(current, snapshot.metadata, input)
        : { record: validateNewRecord(input.proposal), changed: true, preserve: false, conflicts: [], ignoredFields: [] };
      action.conflicts = result.conflicts; action.ignoredFields = result.ignoredFields; action.afterStatus = result.record.publicationStatus;
      if (result.preserve) { action.action = 'preserve'; continue; }
      if (result.conflicts.some(row => row.code === 'source_limit_reached')) {
        action.action = 'preserve'; action.conflicts.push({ field: 'sources', code: 'source_provenance_incomplete' }); continue;
      }
      if (!result.changed) continue;
      if (!current) {
        const duplicates = duplicateReasons(result.record, acceptedNames, aliases);
        action.conflicts.push(...duplicates);
        if (duplicates.some(row => row.severity === 'block')) { action.action = 'duplicate'; continue; }
        acceptedNames.push(result.record);
      }
      const plan = planResearchRecord(result.record, snapshot.previous, snapshot.metadata);
      action.seedPlan = plan.action;
      if (!['create', 'update'].includes(plan.action)) { action.action = plan.action; continue; }
      proposedRecords.push(result.record); action.action = current ? 'update' : 'create';
    }
    const projected = new Map(byId); proposedRecords.forEach(record => projected.set(record.id, record));
    report.projectedAfter = summary([...projected.values()]);
    if (apply) requireSuperadmin(await resolveActor(repository, actor.uid));
    const seedResult = await seedResearchCatalogue({ db: apply ? guardedSeedDb(firebase.db, root, raw, actor.uid) : firebase.db,
      records: proposedRecords, importId, sourceSha256, apply, at, batchSize: 20 });
    report.seed = seedResult; report.businessWrites = apply ? seedResult.create + seedResult.update : 0;
    if (apply) {
      const observed = await readRaw(firebase.db, root, proposedRecords);
      for (const record of proposedRecords) {
        const action = actions.find(row => row.id === record.id), value = observed.get(record.id);
        action.observedAction = value.metadata?.importId === importId ? value.previous && rawFingerprint(value.previous) === rawFingerprint({ ...record, updatedBy: RESEARCH_ACTOR }) ? action.seedPlan : 'changed_after_commit' : 'preserve';
        action.plannedAction = action.action; action.action = action.observedAction;
      }
      report.after = summary(await repository.listBusinesses());
      await repository.appendAudit({ action: 'catalogue.research.lote6.import', actorUid: actor.uid, importId, sourceSha256,
        sourceRequests: 0, created: seedResult.create, updated: seedResult.update, preserved: seedResult.preserve, unchanged: seedResult.unchanged, before: report.before, after: report.after });
    }
    report.counts = Object.fromEntries([...new Set(actions.map(row => row.action))].map(action => [action, actions.filter(row => row.action === action).length]));
    report.conflicts = actions.filter(row => row.conflicts.length).map(row => ({ id: row.id, name: row.name, conflicts: row.conflicts }));
    report.complete = true;
    await mkdir(output, { recursive: true }); await writeFile(reportUrl, JSON.stringify(report, null, 2) + '\n');
    console.log(JSON.stringify({ complete: true, mode: report.mode, sourceSha256, sourceRequests: 0, counts: report.counts, seed: seedResult, businessWrites: report.businessWrites,
      before: report.before, after: report.after, projectedAfter: report.projectedAfter, conflicts: report.conflicts.length }, null, 2));
    return report;
  } catch (error) {
    const code = /^[a-zA-Z0-9_-]{1,100}$/.test(String(error.code || '')) ? String(error.code) : 'research_lote6_failed';
    if (report) {
      report.complete = false; report.errorCode = code; report.possibleCommittedBatches = apply;
      await mkdir(output, { recursive: true }).then(() => writeFile(reportUrl, JSON.stringify(report, null, 2) + '\n')).catch(() => {});
    }
    console.error(JSON.stringify({ failed: true, code, possibleCommittedBatches: Boolean(apply && report), sourceRequests: 0 }));
    process.exitCode = 1;
    return null;
  } finally { await firebase?.close(); }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await runImport();
