import { createHash, randomUUID } from 'node:crypto';
import { normalizeBusiness } from './catalogue.js';

const fail = (code, status = 409) => Object.assign(new Error('A triagem precisa ser atualizada. Tente novamente.'), { code, status });
const fingerprint = value => {
  const { createdAt, updatedAt, updatedBy, profileVersion, ...fields } = value;
  return createHash('sha256').update(JSON.stringify(normalizeBusiness(fields, value.id))).digest('hex');
};
export { fingerprint as catalogueTriageFingerprint };
const actor = value => { if (value?.status !== 'active' || value.platformRole !== 'superadmin') throw fail('superadmin_required', 403); };
const active = (state, id, at) => { if (!state?.run || state.run.id !== id || state.run.status !== 'running' || Date.parse(state.run.expiresAt) <= Date.parse(at)) throw fail('triage_run_expired'); };
const begin = (previous, input) => {
  if (previous?.run?.status === 'running' && Date.parse(previous.run.expiresAt) > Date.parse(input.at)) throw fail('triage_already_running');
  return { ...previous, revision: randomUUID(), run: { id: input.id, actorUid: input.actorUid, status: 'running', checked: 0, approved: 0, enriched: 0, evidenceRequests: 0, limit: input.limit, createdAt: input.at, updatedAt: input.at, expiresAt: new Date(Date.parse(input.at) + 300000).toISOString() } };
};
const reserve = (previous, input) => {
  active(previous, input.runId, input.at);
  const day = input.at.slice(0,10), used = previous.budget?.day === day ? previous.budget.requests : 0;
  if (used >= input.dailyLimit) return { allowed: false, state: previous };
  return { allowed: true, state: { ...previous, budget: { day, requests: used + 1 }, run: { ...previous.run, evidenceRequests: previous.run.evidenceRequests + 1, updatedAt: input.at } } };
};
function prepareSave(previous, input) {
  if (!previous || fingerprint(previous) !== input.expectedFingerprint) throw fail('triage_record_changed');
  if (!input.next) return null;
  if (previous.publicationStatus !== 'draft' || previous.tenantId || previous.partner || previous.bookingBenefit || previous.updatedBy && !['piria-research-import', 'piria-catalogue-triage'].includes(previous.updatedBy)) throw fail('triage_preserve_managed_record');
  const { createdAt, updatedAt, updatedBy, profileVersion, ...fields } = previous;
  const before = normalizeBusiness(fields, previous.id), next = normalizeBusiness(input.next, previous.id);
  const allowed = new Set(['summary','address','phone','whatsapp','website','instagram','mapsUrl','location','sources','verifiedAt','publicationStatus']);
  for (const key of Object.keys(before)) if (!allowed.has(key) && JSON.stringify(before[key]) !== JSON.stringify(next[key])) throw fail('triage_protected_field');
  if (!['draft','published'].includes(next.publicationStatus)) throw fail('triage_invalid_publication');
  return { ...next, createdAt: previous.createdAt || input.at, updatedAt: input.at, updatedBy: 'piria-catalogue-triage' };
}
const advance = (previous, input, saved) => ({ ...previous, revision: randomUUID(), run: { ...previous.run, checked: previous.run.checked + 1, approved: previous.run.approved + (saved?.publicationStatus === 'published' ? 1 : 0), enriched: previous.run.enriched + (saved ? 1 : 0), updatedAt: input.at } });

export function createMemoryCatalogueTriageRecords({ serial, users, businesses }) {
  let state = null;
  const triage = new Map(), evidence = new Map(), copy = value => value == null ? null : structuredClone(value);
  return {
    async listCatalogueTriage() { return [...triage.values()].map(copy); },
    async getCatalogueTriageState() { return copy(state); },
    async getCatalogueEvidence(id) { return copy(evidence.get(id)); },
    async putCatalogueEvidence(id, value) { evidence.set(id, copy(value)); },
    beginCatalogueTriageRun(input) { return serial(async () => { actor(users.get(input.actorUid)); state = begin(state, input); return copy(state); }); },
    reserveCatalogueEvidenceRequest(input) { return serial(async () => { actor(users.get(input.actorUid)); const result = reserve(state, input); state = result.state; return result.allowed; }); },
    saveCatalogueTriage(input) { return serial(async () => {
      actor(users.get(input.actorUid)); active(state,input.runId,input.at);
      if(triage.get(input.id)?.lastRunId===input.runId)return{triage:copy(triage.get(input.id)),business:null,state:copy(state)};
      const previous = businesses.get(input.id), saved = prepareSave(previous,input);
      if (saved) businesses.set(input.id,saved);
      const value = { ...input.result, id: input.id, lastRunId: input.runId, sourceFingerprint: input.expectedFingerprint, resultFingerprint: saved ? fingerprint(saved) : input.expectedFingerprint, checkedAt: input.at, ...(saved?.publicationStatus === 'published' ? { appliedAt: input.at } : {}) };
      triage.set(input.id, value); state = advance(state,input,saved); return { triage: copy(value), business: copy(saved), state: copy(state) };
    }); },
    finishCatalogueTriageRun(input) { return serial(async () => { active(state,input.runId,input.at); state = { ...state, revision: randomUUID(), run: { ...state.run, status: input.failed ? 'failed' : 'complete', errorCode: input.errorCode || '', budgetExhausted: Boolean(input.budgetExhausted), updatedAt: input.at, expiresAt: input.at } }; return copy(state); }); },
  };
}

export function createFirestoreCatalogueTriageRecords({ db, root }) {
  const stateRef = () => root.collection('catalogueTriageState').doc('main');
  const userRef = uid => root.collection('users').doc(uid);
  const evidenceRef = id => { if (!/^[a-f0-9]{64}$/.test(id)) throw fail('triage_invalid_evidence',422); return root.collection('catalogueSourceEvidence').doc(id); };
  const list = async collection => {
    const records = []; let cursor;
    for (;;) {
      let query = root.collection(collection).orderBy('__name__').limit(250);
      if (cursor) query=query.startAfter(cursor);
      const page=await query.get(); records.push(...page.docs.map(doc=>doc.data()));
      if (records.length>10000) throw fail('triage_pagination_required',503);
      if(page.size<250)break; cursor=page.docs.at(-1);
    }
    return records;
  };
  return {
    listCatalogueTriage: () => list('catalogueTriage'),
    async getCatalogueTriageState() { const saved=await stateRef().get();return saved.exists?saved.data():null; },
    async getCatalogueEvidence(id) { const saved=await evidenceRef(id).get();return saved.exists?saved.data():null; },
    async putCatalogueEvidence(id,value) { await evidenceRef(id).set(value); },
    beginCatalogueTriageRun(input) { return db.runTransaction(async tx=>{
      const [admin,state]=await Promise.all([tx.get(userRef(input.actorUid)),tx.get(stateRef())]); actor(admin.exists?admin.data():null);
      const next=begin(state.exists?state.data():null,input);tx.set(stateRef(),next);return next;
    }); },
    reserveCatalogueEvidenceRequest(input) { return db.runTransaction(async tx=>{
      const [admin,state]=await Promise.all([tx.get(userRef(input.actorUid)),tx.get(stateRef())]);actor(admin.exists?admin.data():null);
      const result=reserve(state.exists?state.data():null,input);if(result.allowed)tx.set(stateRef(),result.state);return result.allowed;
    }); },
    saveCatalogueTriage(input) { return db.runTransaction(async tx=>{
      const businessRef=root.collection('businesses').doc(input.id),triageRef=root.collection('catalogueTriage').doc(input.id);
      const [admin,state,snapshot,previousTriage]=await Promise.all([tx.get(userRef(input.actorUid)),tx.get(stateRef()),tx.get(businessRef),tx.get(triageRef)]);
      actor(admin.exists?admin.data():null);const previousState=state.exists?state.data():null;active(previousState,input.runId,input.at);
      if(previousTriage.exists&&previousTriage.data().lastRunId===input.runId)return{triage:previousTriage.data(),business:null,state:previousState};
      const saved=prepareSave(snapshot.exists?snapshot.data():null,input);
      const value={...input.result,id:input.id,lastRunId:input.runId,sourceFingerprint:input.expectedFingerprint,resultFingerprint:saved?fingerprint(saved):input.expectedFingerprint,checkedAt:input.at,...(saved?.publicationStatus==='published'?{appliedAt:input.at}:{})};
      const nextState=advance(previousState,input,saved);
      if(saved){tx.set(businessRef,saved);tx.set(root.collection('catalogueState').doc('main'),{revision:input.runId+'-'+input.id,updatedAt:input.at});}
      tx.set(triageRef,value);tx.set(stateRef(),nextState);return{triage:value,business:saved,state:nextState};
    }); },
    finishCatalogueTriageRun(input) { return db.runTransaction(async tx=>{
      const previous=await tx.get(stateRef());const state=previous.exists?previous.data():null;active(state,input.runId,input.at);
      const next={...state,revision:randomUUID(),run:{...state.run,status:input.failed?'failed':'complete',errorCode:input.errorCode||'',budgetExhausted:Boolean(input.budgetExhausted),updatedAt:input.at,expiresAt:input.at}};tx.set(stateRef(),next);return next;
    }); },
  };
}
