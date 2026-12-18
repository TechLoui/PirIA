import {assertId, failure} from './policy.js';

const copy = value => value == null ? null : structuredClone(value);
const pagination = () => failure('Use a próxima página para continuar.', 'DAY_WORK_PAGE_LIMIT', 422);
function options(raw = {}) {
  const {tenantId, workerId, open = false, cursor = '', limit = 30} = raw;
  if (tenantId) assertId(tenantId);
  if (workerId) assertId(workerId);
  if (cursor) assertId(cursor);
  if (tenantId && workerId || !Number.isInteger(limit) || limit < 1 || limit > 100) throw pagination();
  return {tenantId, workerId, open, cursor, limit};
}
function changes(result, input) {
  if (!result || Object.keys(result).some(key => !['job','profile','session','result'].includes(key))) throw failure('Registro de diária inválido.', 'DAY_WORK_INVALID');
  for (const [key, id] of [['job',input.jobId],['profile',input.workerId],['session',input.workerId]]) {
    if (result[key] && (!id || result[key].id !== id || Buffer.byteLength(JSON.stringify(result[key])) > (key==='job'?750000:250000))) throw failure('Registro de diária inválido.', 'DAY_WORK_INVALID');
  }
  return result;
}
function page(rows, raw) {
  const o = options(raw);
  const all = rows.filter(row => (!o.tenantId || row.tenantId === o.tenantId) && (!o.workerId || row.applicantIds?.includes(o.workerId)) && (!o.open || row.status === 'open') && (!o.cursor || row.id > o.cursor)).sort((a,b) => a.id.localeCompare(b.id));
  return {jobs:copy(all.slice(0,o.limit)), nextCursor:all.length > o.limit ? all[o.limit-1].id : null};
}

export function createMemoryDayWorkRecords({serial, users, tenants, tenantCrm, subscriptions, getManager}) {
  const jobs = new Map(), profiles = new Map(), sessions = new Map();
  return {
    async listDayWorkJobs(raw) { return page([...jobs.values()],raw); },
    async getDayWorkProfile(id) { return copy(profiles.get(assertId(id))); },
    async listDayWorkProfiles(raw={}) {const {cursor,limit}=options(raw);const rows=[...profiles.values()].filter(p=>!cursor||p.id>cursor).sort((a,b)=>a.id.localeCompare(b.id));return {profiles:copy(rows.slice(0,limit)),nextCursor:rows.length>limit?rows[limit-1].id:null};},
    async getDayWorkSession(id) { return copy(sessions.get(assertId(id))); },
    dayWorkTransaction(input, build) { return serial(async () => {
      for (const value of Object.values(input)) if (value) assertId(value);
      const job = copy(jobs.get(input.jobId)), tid = input.tenantId || job?.tenantId;
      const context = {job, profile:copy(profiles.get(input.workerId)), session:copy(sessions.get(input.workerId)), user:copy(users.get(input.actorUid)), manager:input.managerId ? await getManager(input.managerId) : null, tenant:copy(tenants.get(tid)), crm:copy(tenantCrm.get(tid)), subscription:copy(subscriptions.get(tid))};
      const next = changes(build(context),input);
      if (next.job) jobs.set(input.jobId,copy(next.job));
      if (next.profile) profiles.set(input.workerId,copy(next.profile));
      if (next.session) sessions.set(input.workerId,copy(next.session));
      return copy(next.result);
    }); },
  };
}

export function createFirestoreDayWorkRecords({db, root}) {
  const ref = (kind,id) => root.collection(kind).doc(assertId(id));
  const value = snap => snap?.exists ? snap.data() : null;
  return {
    async listDayWorkJobs(raw) {
      const o = options(raw); let query = root.collection('dayWorkJobs');
      if (o.tenantId) query = query.where('tenantId','==',o.tenantId);
      if (o.workerId) query = query.where('applicantIds','array-contains',o.workerId);
      if (o.open) query = query.where('status','==','open');
      query = query.orderBy('__name__'); if (o.cursor) query = query.startAfter(o.cursor);
      const snap = await query.limit(o.limit+1).get();
      return {jobs:snap.docs.slice(0,o.limit).map(doc=>doc.data()),nextCursor:snap.size>o.limit?snap.docs[o.limit-1].id:null};
    },
    async getDayWorkProfile(id) { return value(await ref('dayWorkProfiles',id).get()); },
    async listDayWorkProfiles(raw={}) {const {cursor,limit}=options(raw);let query=root.collection('dayWorkProfiles').orderBy('__name__');if(cursor)query=query.startAfter(cursor);const snap=await query.limit(limit+1).get();return {profiles:snap.docs.slice(0,limit).map(d=>d.data()),nextCursor:snap.size>limit?snap.docs[limit-1].id:null};},
    async getDayWorkSession(id) { return value(await ref('dayWorkSessions',id).get()); },
    dayWorkTransaction(input, build) { return db.runTransaction(async tx => {
      for (const item of Object.values(input)) if (item) assertId(item);
      const [j,p,s,u,m] = await Promise.all([
        input.jobId?tx.get(ref('dayWorkJobs',input.jobId)):null,
        input.workerId?tx.get(ref('dayWorkProfiles',input.workerId)):null,
        input.workerId?tx.get(ref('dayWorkSessions',input.workerId)):null,
        input.actorUid?tx.get(ref('users',input.actorUid)):null,
        input.managerId?tx.get(ref('partnerManagers',input.managerId)):null,
      ]);
      const job = value(j), tid = input.tenantId || job?.tenantId;
      const [t,c,b] = tid ? await Promise.all([tx.get(ref('tenants',tid)),tx.get(ref('tenantCrm',tid)),tx.get(ref('platformSubscriptions',tid))]) : [];
      const next = changes(build({job,profile:value(p),session:value(s),user:value(u),manager:value(m),tenant:value(t),crm:value(c),subscription:value(b)}),input);
      if (next.job) tx.set(ref('dayWorkJobs',input.jobId),next.job);
      if (next.profile) tx.set(ref('dayWorkProfiles',input.workerId),next.profile);
      if (next.session) tx.set(ref('dayWorkSessions',input.workerId),next.session);
      return copy(next.result);
    }); },
  };
}
