import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { createHash, randomUUID } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { createNagabotFirebase } from '../src/nagabot/firebase.js';
import { createFirestoreRepository } from '../src/nagabot/repository.js';
import { normalizeBusiness } from '../src/nagabot/catalogue.js';
import { activeActor } from './import-piria-research-lote6.mjs';
import { requireSuperadmin } from '../src/nagabot/policy.js';

const fail = code => Object.assign(Error(code), { code });
const fold = value => String(value || '').normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
export const isGenericHotel = row => row?.category === 'hospedagem' && row.publicationStatus === 'published'
  && /^Cadastro de .+ no catálogo de .+ de Pirenópolis\. Informações a confirmar\.$/.test(row.summary || '');
const strip = raw => { const { createdAt, updatedAt, updatedBy, profileVersion, ...fields } = raw; return fields; };
const canonical = value => value === null || typeof value !== 'object' ? JSON.stringify(value)
  : Array.isArray(value) ? '[' + value.map(canonical).join(',') + ']'
    : '{' + Object.keys(value).sort().map(key => JSON.stringify(key) + ':' + canonical(value[key])).join(',') + '}';
export const enrichmentFingerprint = row => createHash('sha256').update(canonical(row)).digest('hex');
const host = value => { try { return new URL(value).hostname.toLowerCase().replace(/^www\./, ''); } catch { return ''; } };
const aggregator = value => /(?:^|\.)(?:google\.[a-z.]+|googleapis\.com|goias\.cc|overturemaps\.org|openstreetmap\.org|booking\.com(?:\.br)?|airbnb\.com(?:\.br)?|tripadvisor\.com(?:\.br)?|piri\.com\.br|piriservicos\.com\.br|facebook\.com|instagram\.com|linktr\.ee|wa\.me|youtube\.com)$/.test(value)
  || ['pirenopolis.tur.br', 'pirenopolis.com.br', 'pirenopolis.org'].includes(value);
const channelChain = proposal => {
  // A researched operator hub can identify its own individual accommodation
  // listing. A generic portal, social mention or Linktree alone never suffices.
  try {
    const hub = new URL(proposal.website);
    return hub.hostname === 'linktr.ee' && /^\/[A-Za-z0-9_.-]+\/?$/.test(hub.pathname)
      && proposal.sources.some(source => source.url === proposal.website)
      && proposal.sources.some(source => { const url = new URL(source.url); return /(?:^|\.)(?:airbnb\.com(?:\.br)?|booking\.com)$/.test(url.hostname) && /^\/(?:rooms\/\d+|hotel\/[^/]+\/[^/]+)/.test(url.pathname); });
  } catch { return false; }
};

/** Explicit user-authorized enrichment of generated placeholders, including
 * ones published by an administrator in a previous bulk release. Ownership
 * does not erase that authorization, but never permits editing real profiles. */
export function planHotelEnrichment(current, proposal) {
  if (!current || !isGenericHotel(current) || current.tenantId || current.partner || current.bookingBenefit) return { action: 'preserve', reason: 'not_an_unmanaged_generated_placeholder' };
  if (proposal?.id !== current.id || fold(proposal.name) !== fold(current.name)) throw fail('research_identity_mismatch');
  if (proposal.status !== 'researched') return { action: 'pending', reason: 'insufficient_evidence' };
  if (typeof proposal.summary !== 'string' || proposal.summary.length < 80 || proposal.summary.length > 1000 || /^Cadastro de /.test(proposal.summary)) throw fail('substantive_original_summary_required');
  if (!proposal.website || !Array.isArray(proposal.sources) || aggregator(host(proposal.website)) && !channelChain(proposal)
    || !proposal.sources.some(source => host(source.url) === host(proposal.website))) throw fail('own_source_required');
  const base = normalizeBusiness(strip(current), current.id);
  const candidate = normalizeBusiness({ ...base, summary: proposal.summary, website: proposal.website,
    address: proposal.address || '', phone: proposal.phone || '', whatsapp: proposal.whatsapp || '', instagram: proposal.instagram || '',
    sources: proposal.sources, tags: proposal.tags || [] }, current.id);
  const sources = new Map(base.sources.map(source => [source.url, source]));
  for (const source of candidate.sources) if (!sources.has(source.url)) sources.set(source.url, source);
  if (sources.size > 12) return { action: 'preserve', reason: 'source_limit_requires_review' };
  const next = { ...base, summary: candidate.summary, sources: [...sources.values()],
    tags: [...new Set([...base.tags, ...candidate.tags])].slice(0, 16) };
  const conflicts = [];
  for (const key of ['website', 'address', 'phone', 'whatsapp', 'instagram']) {
    if (!base[key] && candidate[key]) next[key] = candidate[key];
    else if (base[key] && candidate[key] && base[key] !== candidate[key]) conflicts.push(key);
  }
  // Dates and verification statuses are deliberately retained. This confirms
  // described facts in a source, without certifying the whole business.
  return { action: 'update', record: normalizeBusiness(next, current.id), conflicts };
}

export async function writeHotelEnrichmentBatch({ db, root, batch, actorUid, at, importId, sourceSha256, offset = 0 }) {
  if (!Array.isArray(batch) || !batch.length || batch.length > 15) throw fail('invalid_enrichment_batch');
  return db.runTransaction(async tx => {
    const admin = await tx.get(root.collection('users').doc(actorUid));
    if (!admin.exists || admin.data().status !== 'active') throw fail('active_superadmin_required');
    requireSuperadmin(admin.data());
    const snapshots = await tx.getAll(...batch.map(row => root.collection('businesses').doc(row.current.id)));
    for (let i = 0; i < batch.length; i++) if (!snapshots[i].exists || enrichmentFingerprint(snapshots[i].data()) !== batch[i].expected) throw fail('enrichment_snapshot_changed');
    for (const row of batch) {
      const next = { ...row.current, ...row.next, updatedAt: at };
      if (Number.isSafeInteger(row.current.profileVersion)) next.profileVersion = row.current.profileVersion + 1;
      tx.set(root.collection('businesses').doc(row.current.id), next);
      tx.set(root.collection('catalogueEnrichmentAudit').doc(importId + '-' + row.current.id), {
        importId, businessId: row.current.id, actorUid, action: 'generated_hotel_summary.enriched', at, sourceSha256,
        expectedFingerprint: row.expected, resultFingerprint: enrichmentFingerprint(next), sourceUrls: row.next.sources.map(source => source.url),
        previousSummary: row.current.summary, nextSummary: row.next.summary,
      });
    }
    tx.set(root.collection('catalogueState').doc('main'), { revision: importId + '-' + offset, updatedAt: at });
  });
}

/** Track only acknowledged commits. An in-flight batch remains explicitly
 * uncertain if the database call fails; never retry it from this orchestrator. */
export async function applyHotelEnrichmentBatches({ db, root, approved, actorUid, at, importId, sourceSha256,
  checkpoint, writeBatch = writeHotelEnrichmentBatch }) {
  const progress = { at, updatedAt: at, complete: false, applied: true, importId, sourceSha256,
    plannedIds: approved.map(row => row.current.id), confirmedIds: [], inFlightIds: [], confirmedBusinessWrites: 0,
    confirmedBatches: 0, possibleCommittedBatches: false, partial: false };
  const save = async () => { progress.updatedAt = new Date().toISOString(); await checkpoint(structuredClone(progress)); };
  try {
    // A durable local checkpoint must exist before the first database write.
    await save();
    for (let offset = 0; offset < approved.length; offset += 15) {
      const batch = approved.slice(offset, offset + 15);
      progress.inFlightIds = batch.map(row => row.current.id);
      await save();
      await writeBatch({ db, root, batch, actorUid, at, importId, sourceSha256, offset });
      progress.confirmedIds.push(...progress.inFlightIds);
      progress.confirmedBusinessWrites = progress.confirmedIds.length;
      progress.confirmedBatches++;
      progress.inFlightIds = [];
      await save();
    }
    return progress;
  } catch (error) {
    progress.code = typeof error.code === 'string' ? error.code : 'hotel_enrichment_failed';
    progress.possibleCommittedBatches = progress.inFlightIds.length > 0;
    progress.partial = progress.confirmedBusinessWrites > 0 || progress.possibleCommittedBatches;
    await save().catch(() => {});
    error.enrichmentProgress = structuredClone(progress);
    throw error;
  }
}

export async function runHotelEnrichment(args = process.argv.slice(2)) {
  const apply = args.length === 1 && args[0] === '--apply';
  if (args.length > 1 || args.length === 1 && !apply) throw fail('invalid_arguments');
  if (process.env.NAGABOT_FIREBASE_PROJECT_ID !== 'fut-ia-97aeb') throw fail('wrong_project');
  const read = async relative => JSON.parse(await readFile(new URL(relative, import.meta.url), 'utf8'));
  const sourceFiles = [1, 2, 3].map(n => '../data/pirenopolis/lote7-group-' + n + '-research.json');
  sourceFiles.push('../data/pirenopolis/lote7-additional-research.json');
  const research = (await Promise.all(sourceFiles.map(read))).flat();
  const before = await read('../output/piria-lote7-before.json');
  const proposals = new Map();
  for (const row of research) {
    if (proposals.has(row.id)) throw fail('duplicate_research_target');
    proposals.set(row.id, row);
  }
  const sourceSha256 = createHash('sha256').update(JSON.stringify(research)).digest('hex');
  const at = new Date().toISOString(), importId = 'hotel-enrichment-lote7-' + randomUUID();
  let firebase, repository, progress;
  const progressUrl = new URL('../output/piria-lote7-progress.json', import.meta.url);
  const checkpoint = async value => {
    await mkdir(new URL('../output/', import.meta.url), { recursive: true });
    await writeFile(progressUrl, JSON.stringify(value, null, 2) + '\n');
  };
  try {
    firebase = await createNagabotFirebase();
    if (firebase.db.projectId !== 'fut-ia-97aeb') throw fail('wrong_project');
    repository = createFirestoreRepository(firebase.db);
    const actor = await activeActor(repository);
    const root = firebase.db.collection('nagabot').doc('main');
    const currentRows = await repository.listBusinesses(), byId = new Map(currentRows.map(row => [row.id, row]));
    const approved = [], actions = [];
    for (const proposal of research) {
      const expected = before.businesses.find(row => row.id === proposal.id), current = byId.get(proposal.id);
      if (!expected || !current || enrichmentFingerprint(expected) !== enrichmentFingerprint(current)) {
        actions.push({ id: proposal.id, name: proposal.name, action: 'preserve', reason: 'changed_after_snapshot' }); continue;
      }
      const plan = planHotelEnrichment(current, proposal);
      actions.push({ id: proposal.id, name: proposal.name, action: plan.action, ...(plan.reason ? { reason: plan.reason } : {}), conflicts: plan.conflicts || [] });
      if (plan.action === 'update') approved.push({ current, next: plan.record, expected: enrichmentFingerprint(current) });
    }
    let writes = 0;
    if (apply) {
      progress = await applyHotelEnrichmentBatches({ db: firebase.db, root, approved, actorUid: actor.uid, at, importId, sourceSha256, checkpoint });
      writes = progress.confirmedBusinessWrites;
    }
    if (apply) await repository.appendAudit({ action: 'catalogue.hospedagem.lote7.enriched', actorUid: actor.uid, importId, at, sourceSha256, writes, modelRequests: 0 });
    const afterRows = apply ? await repository.listBusinesses() : currentRows;
    const report = { at, complete: true, applied: apply, importId, sourceSha256, examined: research.length,
      researched: research.filter(row => row.status === 'researched').length, eligibleUpdates: approved.length,
      businessWrites: writes, beforeTotal: currentRows.length, afterTotal: afterRows.length,
      genericHotelsBefore: currentRows.filter(isGenericHotel).length, genericHotelsAfter: afterRows.filter(isGenericHotel).length,
      actions, realModelRequests: 0, whatsappMessages: 0 };
    await mkdir(new URL('../output/', import.meta.url), { recursive: true });
    await writeFile(new URL('../output/piria-lote7-' + (apply ? 'applied' : 'preview') + '.json', import.meta.url), JSON.stringify(report, null, 2) + '\n');
    if (apply) await writeFile(new URL('../output/piria-lote7-after.json', import.meta.url), JSON.stringify({ at, businesses: afterRows }, null, 2) + '\n');
    if (apply) {
      progress.complete = true; progress.partial = false; progress.possibleCommittedBatches = false;
      progress.updatedAt = new Date().toISOString(); progress.afterSnapshot = 'output/piria-lote7-after.json';
      await checkpoint(progress);
    }
    console.log(JSON.stringify({ ...report, actions: undefined }, null, 2));
  } catch (error) {
    if (apply) {
      progress = error.enrichmentProgress || progress || { at, complete: false, applied: true, importId, sourceSha256,
        plannedIds: [], confirmedIds: [], inFlightIds: [], confirmedBusinessWrites: 0, confirmedBatches: 0 };
      progress.complete = false;
      progress.code = typeof error.code === 'string' ? error.code : 'hotel_enrichment_failed';
      progress.partial = progress.confirmedBusinessWrites > 0 || progress.inFlightIds.length > 0;
      progress.possibleCommittedBatches = progress.inFlightIds.length > 0;
      progress.updatedAt = new Date().toISOString();
      if (repository) {
        try {
          const businesses = await repository.listBusinesses();
          await writeFile(new URL('../output/piria-lote7-after-failure.json', import.meta.url), JSON.stringify({ at: new Date().toISOString(), importId, businesses }, null, 2) + '\n');
          progress.afterFailureSnapshot = 'output/piria-lote7-after-failure.json';
        } catch { progress.afterFailureSnapshot = 'unavailable'; }
      }
      await checkpoint(progress).catch(() => {});
      error.enrichmentProgress = progress;
    }
    throw error;
  } finally { await firebase?.close(); }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  runHotelEnrichment().catch(error => {
    const progress = error.enrichmentProgress;
    console.error(JSON.stringify({ failed: true, code: error.code || 'hotel_enrichment_failed', ...(progress ? {
      importId: progress.importId, confirmedBusinessWrites: progress.confirmedBusinessWrites, partial: progress.partial,
      possibleCommittedBatches: progress.possibleCommittedBatches, inFlightIds: progress.inFlightIds,
      progressFile: 'output/piria-lote7-progress.json', afterFailureSnapshot: progress.afterFailureSnapshot || null,
    } : {}) }));
    process.exitCode = 1;
  });
}
