import { createHash } from 'node:crypto';
import { failure, requireSuperadmin } from './policy.js';
import {normalizeOpeningCheck} from './opening-status.js';

const copy = v => v == null ? null : structuredClone(v);
const hash = v => typeof v === 'string' && /^[a-f0-9]{64}$/.test(v);
const id = v => typeof v === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(v);
const invalid = () => failure('O registro do responsável precisa de conferência.', 'PARTNER_RECORD_INVALID', 409);
const bounded = v => { if (v && Buffer.byteLength(JSON.stringify(v)) > 65536) throw invalid(); return copy(v); };
const manager = (v, key) => {
  if (!v) return null;
  if (!hash(key) || v.id !== key || !id(v.tenantId) || typeof v.active !== 'boolean' || !id(v.version) || !v.sealedPhone || typeof v.weeklyEnabled !== 'boolean') throw invalid();
  normalizeOpeningCheck(v.openingCheck);
  return bounded(v);
};
function binding(c) {
  const m=c.manager,t=c.tenant,b=c.business;
  if (!m?.active || !t || t.id !== m.tenantId || t.status !== 'active' || c.crm?.partnerStatus !== 'active'
    || t.catalogueBusinessId !== 'tenant-'+t.id || b?.id !== t.catalogueBusinessId || b.tenantId !== t.id || b.publicationStatus !== 'published')
    throw failure('Este número não tem acesso ativo a esta empresa.', 'PARTNER_ACCESS_DENIED', 403);
}
function changes(c, next, key) {
  binding(c);
  if (!next || typeof next !== 'object') throw invalid();
  if (next.manager && (manager(next.manager,key).tenantId !== c.manager.tenantId || next.manager.version !== c.manager.version || JSON.stringify(next.manager.sealedPhone)!==JSON.stringify(c.manager.sealedPhone))) throw invalid();
  if (next.state && next.state.tenantId !== c.manager.tenantId) throw invalid();
  if (next.tenant || next.business) {
    const t=next.tenant,b=next.business;
    if (!t || !b || t.id!==c.tenant.id || b.id!==c.business.id || b.tenantId!==t.id || t.businessProfile?.status!=='published' || b.profileVersion!==t.businessProfile.version) throw invalid();
    const allowed=['businessProfile','partnerContent','mediaFiles','updatedAt'];
    const unchanged = value => Object.fromEntries(Object.entries(value).filter(([k])=>!allowed.includes(k)));
    if (JSON.stringify(unchanged(t))!==JSON.stringify(unchanged(c.tenant))) throw invalid();
  }
  for(const value of [next.state,next.event,next.manager]) bounded(value);
  return next;
}
const metricKinds=['profile_view','website_click','instagram_click','whatsapp_click','map_click','checkout_click','recommendation','quote'];
function metricInput(v) {
  if(!v||!id(v.tenantId)||v.businessId!=='tenant-'+v.tenantId||!/^20\d{2}-\d{2}-\d{2}$/.test(v.day)||!metricKinds.includes(v.type)||!hash(v.eventHash)) throw invalid();
  return v;
}
const dailyId=v=>v.tenantId+'_'+v.day;
const metricBinding=(t,b,crm,v)=>t?.status==='active'&&crm?.partnerStatus==='active'&&t.catalogueBusinessId===v.businessId&&b?.tenantId===v.tenantId&&b.publicationStatus==='published';
const increment=(old,v)=>({...old,id:dailyId(v),tenantId:v.tenantId,day:v.day,counts:{...(old?.counts||{}),[v.type]:(old?.counts?.[v.type]||0)+1}});
const reportId=(phone,key)=>createHash('sha256').update(phone+'|'+key).digest('hex');

export function createMemoryPartnerManagementRecords({serial,users,tenants,businesses,tenantCrm}) {
  const managers=new Map(),states=new Map(),events=new Map(),metrics=new Map(),metricEvents=new Map(),reports=new Map();
  const context=key=>{const m=manager(managers.get(key),key);return{manager:m,state:copy(states.get(key)),tenant:copy(tenants.get(m?.tenantId)),business:copy(businesses.get('tenant-'+m?.tenantId)),crm:copy(tenantCrm.get(m?.tenantId))};};
  return {
    async getPartnerManager(key){if(!hash(key))throw invalid();return manager(managers.get(key),key);},
    async listPartnerManagers(){if(managers.size>500)throw invalid();return [...managers.values()].map(copy);},
    savePartnerManager({actorUid,id:key,tenantId,build}) { return serial(()=>{
      const u=users.get(actorUid);if(u?.status!=='active')throw invalid();requireSuperadmin(u);
      const t=tenants.get(tenantId),crm=tenantCrm.get(tenantId),old=manager(managers.get(key),key);
      if(!t||t.status!=='active'||crm?.partnerStatus!=='active'||t.catalogueBusinessId!=='tenant-'+tenantId||old?.active&&old.tenantId!==tenantId)throw invalid();
      const next=manager(build(copy(old),copy(t)),key);if(next.tenantId!==tenantId)throw invalid();managers.set(key,next);states.delete(key);return copy(next);
    });},
    partnerManagerTransaction({id:key,eventId},build){return serial(()=>{
      const c={...context(key),event:eventId?copy(events.get(eventId)):null},next=changes(c,build(copy(c)),key);
      if(Object.hasOwn(next,'state'))next.state?states.set(key,copy(next.state)):states.delete(key);
      if(next.manager)managers.set(key,copy(next.manager));
      if(next.event){if(!hash(eventId)||next.event.id!==eventId)throw invalid();events.set(eventId,copy(next.event));}
      if(next.tenant){tenants.set(c.tenant.id,copy(next.tenant));businesses.set(c.business.id,copy(next.business));}
      return copy(next.result);
    });},
    recordPartnerMetric(input){return serial(()=>{
      const v=metricInput(input);if(metricEvents.has(v.eventHash))return false;
      if(!metricBinding(tenants.get(v.tenantId),businesses.get(v.businessId),tenantCrm.get(v.tenantId),v))return false;
      metrics.set(dailyId(v),increment(metrics.get(dailyId(v)),v));metricEvents.set(v.eventHash,{day:v.day});return true;
    });},
    async readPartnerMetrics(tenantId,days){return days.map(day=>copy(metrics.get(tenantId+'_'+day))).filter(Boolean);},
    claimPartnerReport({phoneId,key,version,text,period,at}){return serial(()=>{
      const c=context(phoneId);binding(c);if(c.manager.version!==version||!c.manager.weeklyEnabled||!c.manager.verifiedAt)return{reserved:false};
      const rid=reportId(phoneId,key);if(reports.has(rid))return{reserved:false};
      const report={id:rid,phoneId,tenantId:c.tenant.id,status:'sending',period,text,at};reports.set(rid,report);return{reserved:true,report:copy(report)};
    });},
    finishPartnerReport(key,status){return serial(()=>{const r=reports.get(key);if(!r||r.status!=='sending'||!['sent','uncertain'].includes(status))throw invalid();reports.set(key,{...r,status});});},
  };
}

export function createFirestorePartnerManagementRecords({db,root}) {
  const collection=name=>root.collection(name),ref=(name,key)=>collection(name).doc(key);
  const reg=key=>{if(!hash(key))throw invalid();return ref('partnerManagers',key);};
  const value=s=>s.exists?s.data():null;
  const context=async(tx,key,eventId)=>{
    const [m,s,e]=await Promise.all([tx.get(reg(key)),tx.get(ref('partnerManagerStates',key)),eventId?tx.get(ref('partnerManagerEvents',eventId)):null]);
    const managerValue=manager(value(m),key),tid=managerValue?.tenantId;
    const [t,b,c]=tid?await Promise.all([tx.get(ref('tenants',tid)),tx.get(ref('businesses','tenant-'+tid)),tx.get(ref('tenantCrm',tid))]):[];
    return{manager:managerValue,state:value(s),event:e?value(e):null,tenant:t?value(t):null,business:b?value(b):null,crm:c?value(c):null};
  };
  return {
    async getPartnerManager(key){return manager(value(await reg(key).get()),key);},
    async listPartnerManagers(){const s=await collection('partnerManagers').limit(501).get();if(s.size>500)throw invalid();return s.docs.map(d=>manager(d.data(),d.id));},
    savePartnerManager({actorUid,id:key,tenantId,build}){return db.runTransaction(async tx=>{
      const [u,m,t,c]=await Promise.all([tx.get(ref('users',actorUid)),tx.get(reg(key)),tx.get(ref('tenants',tenantId)),tx.get(ref('tenantCrm',tenantId))]);
      if(!u.exists||u.data().status!=='active')throw invalid();requireSuperadmin(u.data());
      const old=manager(value(m),key),tenant=value(t);
      if(!tenant||tenant.status!=='active'||value(c)?.partnerStatus!=='active'||tenant.catalogueBusinessId!=='tenant-'+tenantId||old?.active&&old.tenantId!==tenantId)throw invalid();
      const next=manager(build(copy(old),copy(tenant)),key);if(next.tenantId!==tenantId)throw invalid();tx.set(reg(key),next);tx.delete(ref('partnerManagerStates',key));return next;
    });},
    partnerManagerTransaction({id:key,eventId},build){if(eventId&&!hash(eventId))throw invalid();return db.runTransaction(async tx=>{
      const c=await context(tx,key,eventId),next=changes(c,build(copy(c)),key);
      if(Object.hasOwn(next,'state'))next.state?tx.set(ref('partnerManagerStates',key),next.state):tx.delete(ref('partnerManagerStates',key));
      if(next.manager)tx.set(reg(key),next.manager);
      if(next.event){if(next.event.id!==eventId)throw invalid();tx.set(ref('partnerManagerEvents',eventId),next.event);}
      if(next.tenant){tx.set(ref('tenants',c.tenant.id),next.tenant);tx.set(ref('businesses',c.business.id),next.business);}
      return copy(next.result);
    });},
    recordPartnerMetric(input){const v=metricInput(input);return db.runTransaction(async tx=>{
      const [t,b,c,e,d]=await Promise.all([tx.get(ref('tenants',v.tenantId)),tx.get(ref('businesses',v.businessId)),tx.get(ref('tenantCrm',v.tenantId)),tx.get(ref('partnerMetricEvents',v.eventHash)),tx.get(ref('partnerDailyMetrics',dailyId(v)))]);
      if(e.exists||!metricBinding(value(t),value(b),value(c),v))return false;
      tx.set(ref('partnerMetricEvents',v.eventHash),{id:v.eventHash,tenantId:v.tenantId,day:v.day});tx.set(ref('partnerDailyMetrics',dailyId(v)),increment(value(d),v));return true;
    });},
    async readPartnerMetrics(tenantId,days){if(!id(tenantId)||!Array.isArray(days)||days.length>90||days.some(d=>!/^20\d{2}-\d{2}-\d{2}$/.test(d)))throw invalid();const rows=await db.getAll(...days.map(day=>ref('partnerDailyMetrics',tenantId+'_'+day)));return rows.map(value).filter(Boolean);},
    claimPartnerReport({phoneId,key,version,text,period,at}){return db.runTransaction(async tx=>{
      const c=await context(tx,phoneId);binding(c);const rid=reportId(phoneId,key),saved=await tx.get(ref('partnerWeeklyReports',rid));
      if(saved.exists||c.manager.version!==version||!c.manager.weeklyEnabled||!c.manager.verifiedAt)return{reserved:false};
      const report={id:rid,phoneId,tenantId:c.tenant.id,status:'sending',period,text,at};tx.set(ref('partnerWeeklyReports',rid),report);return{reserved:true,report};
    });},
    finishPartnerReport(key,status){if(!hash(key)||!['sent','uncertain'].includes(status))throw invalid();return db.runTransaction(async tx=>{const r=await tx.get(ref('partnerWeeklyReports',key));if(!r.exists||r.data().status!=='sending')throw invalid();tx.set(r.ref,{...r.data(),status});});},
  };
}
