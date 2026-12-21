import { createHash } from 'node:crypto';
import { assertId, failure } from './policy.js';

const copy = value => value == null ? null : structuredClone(value);
const plain = value => value && typeof value === 'object' && !Array.isArray(value) && Object.getPrototypeOf(value) === Object.prototype;
const fail = (code = 'ambassador_invalid_record', status = 422) => failure('Não foi possível validar este registro de colaboração.', code, status);
const conflict = () => failure('Este registro mudou. Atualize a página e revise novamente.', 'ambassador_revision_conflict', 409);
const pagination = () => failure('Este volume exige paginação antes da consulta.', 'PAGINATION_REQUIRED', 503);
const iso = value => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(value) && Number.isFinite(Date.parse(value)) && new Date(value).toISOString() === value;
const day = value => typeof value === 'string' && /^20\d{2}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0,10) === value;
export const ambassadorLocalDay = at => new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(at));
const text = (value, max) => typeof value === 'string' && value.length <= max && !/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(value);
const hash = value => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
const keys = (value, allowed) => plain(value) && Object.keys(value).every(key => allowed.includes(key));
const actor = (value, uid) => { assertId(uid); if (value?.uid !== uid || value.status !== 'active' || value.platformRole !== 'superadmin') throw failure('Esta ação exige o administrador geral.', 'superadmin_required', 403); };
export const ambassadorPhoneId = phone => createHash('sha256').update('piria-ambassador:' + phone).digest('hex');

function ambassador(value, id) {
  if (!keys(value, ['id','name','phone','active','revision','createdAt','updatedAt','createdBy','updatedBy']) || !hash(id) || value.id !== id || !/^55[1-9]\d\d{8,9}$/.test(value.phone) || ambassadorPhoneId(value.phone) !== id || !text(value.name,120) || !value.name.trim() || typeof value.active !== 'boolean' || !iso(value.createdAt) || !iso(value.updatedAt)) throw fail();
  assertId(value.revision); assertId(value.createdBy); assertId(value.updatedBy); return value;
}
const contributionFields = ['id','authorId','authorName','kind','targetId','baseRevision','title','content','source','validUntil','status','version','revision','supersededBy','createdAt','updatedAt','submittedAt','reviewedAt','reviewedBy','reviewNote','history','category'];

const historyFields = ['revision','at','actor','action','status','title','content','source','validUntil','version','category'];
function contribution(value, id = value?.id) {
  if(value?.category!==undefined&&!text(value.category,60))throw fail();
  if (!keys(value, contributionFields) || value.id !== assertId(id) || !hash(value.authorId) || !text(value.authorName,120) || !value.authorName.trim() || !['information','correction'].includes(value.kind) || !['draft','pending','approved','rejected','cancelled'].includes(value.status)) throw fail();
  if (value.kind === 'correction') { assertId(value.targetId); assertId(value.baseRevision); }
  else if (value.targetId !== null || value.baseRevision !== null) throw fail();
  if (!text(value.title,180) || !text(value.content,3000) || !text(value.source,500) || value.validUntil !== '' && !day(value.validUntil) || !Number.isInteger(value.version) || value.version < 1 || value.version > 10000 || !iso(value.createdAt) || !iso(value.updatedAt) || value.submittedAt !== null && !iso(value.submittedAt) || value.reviewedAt !== null && !iso(value.reviewedAt) || !text(value.reviewNote,1000)) throw fail();
  assertId(value.revision); if (value.supersededBy !== null) assertId(value.supersededBy); if (value.reviewedBy !== null) assertId(value.reviewedBy);
  if (['pending','approved','rejected'].includes(value.status) && (!value.title.trim() || !value.content.trim() || !value.source.trim() || !day(value.validUntil) || !iso(value.submittedAt))) throw fail();
  if (['approved','rejected'].includes(value.status) && (!iso(value.reviewedAt) || value.reviewedBy === null)) throw fail();
  if (!Array.isArray(value.history) || value.history.length < 1 || value.history.length > 20) throw fail();
  for (const item of value.history) {
    if(item?.category!==undefined&&!text(item.category,60))throw fail();
    if (!keys(item,historyFields) || !iso(item.at) || !text(item.actor,180) || !text(item.action,60) || !['draft','pending','approved','rejected','cancelled'].includes(item.status) || !text(item.title,180) || !text(item.content,3000) || !text(item.source,500) || item.validUntil !== '' && !day(item.validUntil) || !Number.isInteger(item.version)) throw fail();
    assertId(item.revision);
  }
  const last=value.history.at(-1);
  if(last.category!==value.category)throw fail();
  if (last.revision !== value.revision || last.status !== value.status || ['title','content','source','validUntil','version'].some(key=>last[key]!==value[key]) || Buffer.byteLength(JSON.stringify(value))>150000) throw fail();
  return value;
}
function unchangedHistory(previous,next) {
  if (next.history.length !== previous.history.length+1 || previous.history.some((entry,index)=>JSON.stringify(entry)!==JSON.stringify(next.history[index]))) throw fail();
}
function session(value, id) {
  if (!keys(value,['id','mode','step','draftId','updatedAt','expiresAt']) || value.id !== id || !hash(id) || !['conversation','menu','contribution'].includes(value.mode) || !['','target','topic','material','edit','title','content','source','validUntil','confirm'].includes(value.step) || !iso(value.updatedAt) || !iso(value.expiresAt)) throw fail();
  if (value.draftId !== null) assertId(value.draftId);
  if (value.mode !== 'contribution' && (value.step !== '' || value.draftId !== null)) throw fail();
  return value;
}
function result(value) {
  if (!keys(value,['route','reply','role']) || !['conversation','contribution','menu'].includes(value.route) || !['visitor','ambassador'].includes(value.role) || !text(value.reply,10000)) throw fail();
  return value;
}
function eventInput(input) {
  if (!keys(input,['phoneId','eventId','at','lookupId','listOwn']) || !hash(input.phoneId) || !hash(input.eventId) || !iso(input.at) || input.listOwn!==undefined&&typeof input.listOwn!=='boolean') throw fail();
  if (input.lookupId !== null) assertId(input.lookupId); return input;
}
function persistedEvent(value,input) {
  if (!keys(value,['id','phoneId','createdAt','expiresAt','result']) || value.id!==input.eventId || value.phoneId!==input.phoneId || !iso(value.createdAt) || !iso(value.expiresAt)) throw fail();
  result(value.result);return value;
}
function eventOutput(output, context, input) {
  if (!keys(output,['result','session','contribution']) || !Object.hasOwn(output,'session') || !Object.hasOwn(output,'contribution')) throw fail();
  result(output.result);
  if (output.session!==null) session(output.session,input.phoneId);
  if (output.contribution!==null) {
    const next=contribution(output.contribution);
    if (next.authorId!==input.phoneId || !context.ambassador?.active || output.result.role!=='ambassador' || !['draft','pending','cancelled'].includes(next.status)) throw fail();
    if (context.draft?.id===next.id) {
      const prior=context.draft;
      if (prior.status!=='draft' || ['id','authorId','authorName','kind','targetId','baseRevision','createdAt','version'].some(key=>next[key]!==prior[key])) throw fail();
      unchangedHistory(prior,next);
    } else if (next.history.length!==1 || next.status!=='draft') throw fail();
    if (next.kind==='correction' && next.status!=='cancelled' && (!context.target || context.target.authorId!==input.phoneId || context.target.id!==next.targetId || context.target.status!=='approved' || context.target.supersededBy || context.target.revision!==next.baseRevision)) throw conflict();
  }
  if (!context.ambassador?.active && (output.result.role!=='visitor' || output.session!==null || output.contribution!==null)) throw fail();
  return copy(output);
}
function saveRegistry(previous,next, id) {
  ambassador(next,id);
  if (previous && (['id','phone','createdAt','createdBy'].some(key=>next[key]!==previous[key]) || next.revision===previous.revision)) throw fail();
  return next;
}
function reviewOutput(output, current, target, author, actorUid, at) {
  if (!keys(output,['contribution','target']) || !current || current.status!=='pending') throw conflict();
  const next=contribution(output.contribution,current.id);
  if(next.status==='approved'&&!author?.active)throw failure('O autor não está mais autorizado.','ambassador_author_inactive',409);
  if(next.status==='rejected'&&next.reviewNote.trim().length<3)throw fail();
  if (!['approved','rejected'].includes(next.status) || ['id','authorId','authorName','kind','targetId','baseRevision','title','content','source','validUntil','category','version','createdAt','submittedAt','supersededBy'].some(key=>next[key]!==current[key]) || next.reviewedBy!==actorUid || next.reviewedAt!==at) throw fail();
  unchangedHistory(current,next);
  if (next.status==='approved' && next.validUntil<ambassadorLocalDay(at)) throw failure('A validade terminou. Solicite uma nova contribuição.', 'ambassador_contribution_expired',409);
  if (next.status==='approved' && next.kind==='correction') {
    if (!target || target.authorId!==next.authorId || target.id!==next.targetId || target.status!=='approved' || target.supersededBy || target.revision!==next.baseRevision) throw conflict();
    const replacement=contribution(output.target,target.id);
    if (['id','authorId','authorName','kind','targetId','baseRevision','title','content','source','validUntil','category','status','version','createdAt','submittedAt','reviewedAt','reviewedBy','reviewNote'].some(key=>replacement[key]!==target[key]) || replacement.supersededBy!==next.id) throw fail();
    unchangedHistory(target,replacement);
  } else if (output.target!==null) throw fail();
  return copy(output);
}
const registryAudit=(value,actorUid)=>({id:value.revision,ambassadorId:value.id,actorUid,action:value.active?'ambassador.authorized':'ambassador.revoked',at:value.updatedAt,revision:value.revision,name:value.name,active:value.active});

/** Dedicated private stores: no conversation text is accepted or persisted here. */
export function createMemoryAmbassadorRecords({serial,users}) {
  const ambassadors=new Map(), sessions=new Map(), contributions=new Map(), events=new Map(), audits=new Map();
  return {
    async getAmbassadorRecord(id) { if(!hash(id))throw fail();const saved=copy(ambassadors.get(id));return saved?ambassador(saved,id):null; },
    async getAmbassadorSession(id) { if(!hash(id))throw fail();const saved=copy(sessions.get(id));return saved?session(saved,id):null; },
    listAmbassadorRecords({actorUid}) { return serial(()=>{actor(users.get(actorUid),actorUid); if(ambassadors.size>500||contributions.size>1000)throw pagination();return copy({ambassadors:[...ambassadors.values()].map(v=>ambassador(v,v.id)),contributions:[...contributions.values()].map(v=>contribution(v))});}); },
    saveAmbassadorRecord({actorUid,id,build}) { return serial(()=>{
      actor(users.get(actorUid),actorUid);if(!hash(id)||typeof build!=='function')throw fail();
      const previous=copy(ambassadors.get(id));if(previous)ambassador(previous,id);
      const next=saveRegistry(previous,copy(build(previous)),id);if(!previous&&ambassadors.size>=500)throw pagination();
      ambassadors.set(id,next);sessions.delete(id);audits.set(next.revision,registryAudit(next,actorUid));return copy(next);
    }); },
    receiveAmbassadorEvent(input,build) { const frozen=copy(eventInput(input));return serial(()=>{
      const registration=copy(ambassadors.get(frozen.phoneId));if(registration)ambassador(registration,frozen.phoneId);
      const seen=copy(events.get(frozen.eventId));
      if(seen){persistedEvent(seen,frozen);return{...(!registration?.active?{route:'conversation',reply:'',role:'visitor'}:seen.result),duplicate:true};}
      const currentSession=copy(sessions.get(frozen.phoneId));if(currentSession)session(currentSession,frozen.phoneId);
      const draft=currentSession?.draftId?copy(contributions.get(currentSession.draftId)):null;
      if(draft)contribution(draft);
      if(draft&&draft.authorId!==frozen.phoneId)throw fail();
      const targetId=draft?.targetId||frozen.lookupId;const target=targetId?copy(contributions.get(targetId)):null;if(target)contribution(target);
      const own=frozen.listOwn&&registration?.active?[...contributions.values()].filter(v=>v.authorId===frozen.phoneId):[];
      const context={ambassador:registration,session:currentSession,draft,target:target?.authorId===frozen.phoneId?target:null,own};
      const output=eventOutput(build(copy(context)),context,frozen);
      if(output.contribution){if(!contributions.has(output.contribution.id)&&contributions.size>=1000)throw pagination();contributions.set(output.contribution.id,output.contribution);}
      if(output.session)sessions.set(frozen.phoneId,output.session);else sessions.delete(frozen.phoneId);
      events.set(frozen.eventId,{id:frozen.eventId,phoneId:frozen.phoneId,createdAt:frozen.at,expiresAt:new Date(Date.parse(frozen.at)+604800000).toISOString(),result:output.result});
      return copy(output.result);
    }); },
    reviewAmbassadorContribution({actorUid,id,at,build}) { return serial(()=>{
      actor(users.get(actorUid),actorUid);assertId(id);if(!iso(at)||typeof build!=='function')throw fail();
      const current=copy(contributions.get(id));if(!current)throw failure('Contribuição não encontrada.','ambassador_contribution_not_found',404);contribution(current);
      const target=current.targetId?copy(contributions.get(current.targetId)):null;if(target)contribution(target);
      const author=copy(ambassadors.get(current.authorId));if(author)ambassador(author,author.id);
      const output=reviewOutput(build(copy({current,target,author})),current,target,author,actorUid,at);
      contributions.set(id,output.contribution);if(output.target)contributions.set(output.target.id,output.target);return copy(output.contribution);
    }); },
    async listAmbassadorKnowledge({at}) { if(!iso(at))throw fail();if(contributions.size>1000)throw pagination();return[...contributions.values()].map(v=>contribution(copy(v))).filter(v=>v.status==='approved'&&!v.supersededBy&&v.validUntil>=ambassadorLocalDay(at)); },
  };
}

export function createFirestoreAmbassadorRecords({db,root}) {
  const collection=name=>root.collection(name), registration=id=>collection('piriaAmbassadors').doc(id), state=id=>collection('piriaAmbassadorSessions').doc(id), draft=id=>collection('piriaContributions').doc(assertId(id)), message=id=>collection('piriaAmbassadorEvents').doc(id), user=uid=>root.collection('users').doc(assertId(uid));
  const read=(snapshot,validate,id)=>snapshot.exists?validate(snapshot.data(),id):null;
  return {
    async getAmbassadorRecord(id) { if(!hash(id))throw fail();return read(await registration(id).get(),ambassador,id); },
    async getAmbassadorSession(id) { if(!hash(id))throw fail();return read(await state(id).get(),session,id); },
    listAmbassadorRecords({actorUid}) { return db.runTransaction(async tx=>{
      const [admin,a,c]=await Promise.all([tx.get(user(actorUid)),tx.get(collection('piriaAmbassadors').limit(501)),tx.get(collection('piriaContributions').limit(1001))]);
      actor(admin.exists?admin.data():null,actorUid);if(a.size>500||c.size>1000)throw pagination();
      return{ambassadors:a.docs.map(v=>ambassador(v.data(),v.id)),contributions:c.docs.map(v=>contribution(v.data(),v.id))};
    }); },
    saveAmbassadorRecord({actorUid,id,build}) { if(!hash(id)||typeof build!=='function')throw fail();return db.runTransaction(async tx=>{
      const [admin,saved,all]=await Promise.all([tx.get(user(actorUid)),tx.get(registration(id)),tx.get(collection('piriaAmbassadors').limit(501))]);actor(admin.exists?admin.data():null,actorUid);
      const previous=read(saved,ambassador,id),next=saveRegistry(previous,copy(build(copy(previous))),id);
      if(!previous&&all.size>=500)throw pagination();tx.set(registration(id),next);tx.delete(state(id));tx.set(collection('piriaAmbassadorAudit').doc(next.revision),registryAudit(next,actorUid));return next;
    }); },
    receiveAmbassadorEvent(input,build) { const frozen=copy(eventInput(input));return db.runTransaction(async tx=>{
      const [a,s,e]=await Promise.all([tx.get(registration(frozen.phoneId)),tx.get(state(frozen.phoneId)),tx.get(message(frozen.eventId))]);
      const registrationValue=read(a,ambassador,frozen.phoneId);
      if(e.exists){const seen=persistedEvent(e.data(),frozen);return{...(!registrationValue?.active?{route:'conversation',reply:'',role:'visitor'}:seen.result),duplicate:true};}
      const currentSession=read(s,session,frozen.phoneId);
      const draftValue=currentSession?.draftId?read(await tx.get(draft(currentSession.draftId)),contribution,currentSession.draftId):null;
      if(draftValue&&draftValue.authorId!==frozen.phoneId)throw fail();
      const targetId=draftValue?.targetId||frozen.lookupId;
      const target=targetId?read(await tx.get(draft(targetId)),contribution,targetId):null;
      const page=frozen.listOwn&&registrationValue?.active?await tx.get(collection('piriaContributions').where('authorId','==',frozen.phoneId).limit(1001)):null;
      const own=page?page.docs.map(row=>contribution(row.data(),row.id)).filter(v=>v.authorId===frozen.phoneId):[];
      const context={ambassador:registrationValue,session:currentSession,draft:draftValue,target:target?.authorId===frozen.phoneId?target:null,own};
      const output=eventOutput(build(copy(context)),context,frozen);
      if(output.contribution&&output.contribution.id!==draftValue?.id) {
        const [existing,all]=await Promise.all([tx.get(draft(output.contribution.id)),tx.get(collection('piriaContributions').limit(1001))]);
        if(existing.exists)throw conflict();if(all.size>=1000)throw pagination();
      }
      // All reads precede writes. Reserving the event and changing the draft are atomic.
      if(output.contribution)tx.set(draft(output.contribution.id),output.contribution);
      if(output.session)tx.set(state(frozen.phoneId),output.session);else if(s.exists)tx.delete(state(frozen.phoneId));
      tx.set(message(frozen.eventId),{id:frozen.eventId,phoneId:frozen.phoneId,createdAt:frozen.at,expiresAt:new Date(Date.parse(frozen.at)+604800000).toISOString(),result:output.result});return output.result;
    }); },
    reviewAmbassadorContribution({actorUid,id,at,build}) { assertId(id);if(!iso(at)||typeof build!=='function')throw fail();return db.runTransaction(async tx=>{
      const [admin,saved]=await Promise.all([tx.get(user(actorUid)),tx.get(draft(id))]);actor(admin.exists?admin.data():null,actorUid);
      const current=read(saved,contribution,id);if(!current)throw failure('Contribuição não encontrada.','ambassador_contribution_not_found',404);
      const [targetSnapshot,authorSnapshot]=await Promise.all([current.targetId?tx.get(draft(current.targetId)):Promise.resolve(null),tx.get(registration(current.authorId))]);
      const target=targetSnapshot?read(targetSnapshot,contribution,current.targetId):null,author=read(authorSnapshot,ambassador,current.authorId);
      const output=reviewOutput(build(copy({current,target,author})),current,target,author,actorUid,at);
      tx.set(draft(id),output.contribution);if(output.target)tx.set(draft(output.target.id),output.target);return output.contribution;
    }); },
    async listAmbassadorKnowledge({at}) {
      if(!iso(at))throw fail();const page=await collection('piriaContributions').where('status','==','approved').limit(1001).get();if(page.size>1000)throw pagination();
      return page.docs.map(v=>contribution(v.data(),v.id)).filter(v=>!v.supersededBy&&v.validUntil>=ambassadorLocalDay(at));
    },
  };
}
