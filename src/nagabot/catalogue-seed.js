import { createHash } from 'node:crypto';
import { normalizeBusiness } from './catalogue.js';

export const RESEARCH_ACTOR = 'piria-research-import';
export const RESEARCH_PROJECT = 'fut-ia-97aeb';
const businessFields = value => {
  const { createdAt, updatedAt, updatedBy, ...fields } = value;
  return normalizeBusiness(fields, fields.id);
};
export const researchFingerprint = value => createHash('sha256').update(JSON.stringify(businessFields(value))).digest('hex');

/** Administrative edits, including archives, always win over research updates. */
export function planResearchRecord(record, previous, metadata) {
  const desired = normalizeBusiness(record, record.id);
  if (!previous) return { action: 'create', record: desired, fingerprint: researchFingerprint(desired) };
  if (previous.updatedBy !== RESEARCH_ACTOR || !metadata || metadata.businessId !== record.id) return { action: 'preserve' };
  let current;
  try { current = researchFingerprint(previous); } catch { return { action: 'preserve' }; }
  if (metadata.fingerprint !== current) return { action: 'preserve' };
  const fingerprint = researchFingerprint(desired);
  return fingerprint === current ? { action: 'unchanged' } : { action: 'update', record: desired, fingerprint };
}

export async function seedResearchCatalogue({ db, records, importId, sourceSha256, apply = false, at = new Date().toISOString(), batchSize = 50 }) {
  if (db?.projectId !== RESEARCH_PROJECT) throw new Error('Use somente o Firebase autorizado da PirIA.');
  if (!/^[A-Za-z0-9_-]{1,128}$/.test(importId)) throw new Error('Identificador de importação inválido.');
  if (sourceSha256 !== undefined && !/^[a-f0-9]{64}$/.test(sourceSha256)) throw new Error('Hash da base inválido.');
  if (!Number.isInteger(batchSize) || batchSize < 1 || batchSize > 100) throw new Error('Lote inválido.');
  const validated = records.map(record => normalizeBusiness(record, record.id));
  if (validated.length > 10000 || new Set(validated.map(record => record.id)).size !== validated.length) throw new Error('Volume ou IDs inválidos.');
  const root = db.collection('nagabot').doc('main');
  const totals = { total: validated.length, create: 0, update: 0, unchanged: 0, preserve: 0, applied: apply, transactions: 0 };
  for (let offset = 0; offset < validated.length; offset += batchSize) {
    const group = validated.slice(offset, offset + batchSize);
    const refs = group.flatMap(record => [root.collection('businesses').doc(record.id), root.collection('catalogueResearchMeta').doc(record.id)]);
    const work = async tx => {
      const snapshots = await (tx ? tx.getAll(...refs) : db.getAll(...refs));
      const actions = group.map((record, i) => planResearchRecord(record, snapshots[i * 2].exists ? snapshots[i * 2].data() : null, snapshots[i * 2 + 1].exists ? snapshots[i * 2 + 1].data() : null));
      if (tx) actions.forEach((plan, i) => {
        if (!['create', 'update'].includes(plan.action)) return;
        const previous = snapshots[i * 2].exists ? snapshots[i * 2].data() : null;
        const next = { ...plan.record, createdAt: previous?.createdAt || at, updatedAt: at, updatedBy: RESEARCH_ACTOR };
        if (plan.action === 'create') tx.create(refs[i * 2], next); else tx.set(refs[i * 2], next);
        tx.set(refs[i * 2 + 1], { businessId: plan.record.id, fingerprint: plan.fingerprint, importId, source: 'versioned-pirenopolis-research', updatedAt: at });
      });
      if (tx && actions.some(plan => ['create', 'update'].includes(plan.action))) tx.set(root.collection('catalogueState').doc('main'), { revision: importId + '-' + offset, updatedAt: at });
      return actions;
    };
    // Firestore retries the entire transaction if an editor changes a record
    // between read and write. Count only the committed attempt.
    const actions = apply ? await db.runTransaction(work) : await work(null);
    for (const plan of actions) totals[plan.action]++;
    if (apply) totals.transactions++;
  }
  if (apply) await root.collection('catalogueImports').doc(importId).create({ ...totals, importId, ...(sourceSha256 ? { sourceSha256 } : {}), at, actor: RESEARCH_ACTOR });
  return totals;
}
