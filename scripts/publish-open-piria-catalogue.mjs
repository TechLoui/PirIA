import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {randomUUID,createHash} from 'node:crypto';
import {createNagabotFirebase} from '../src/nagabot/firebase.js';
import {createFirestoreRepository} from '../src/nagabot/repository.js';
import {normalizeBusiness} from '../src/nagabot/catalogue.js';
import {catalogueTriageFingerprint} from '../src/nagabot/catalogue-triage-records.js';
import {planOpenCataloguePublication} from '../src/nagabot/catalogue-open-publication.js';
import {requireSuperadmin,resolveActor} from '../src/nagabot/policy.js';

const apply=process.argv.includes('--apply');
if(process.argv.slice(2).some(arg=>arg!=='--apply'))throw Error('invalid_arguments');
const output=new URL('../output/',import.meta.url),at=()=>new Date().toISOString();
let firebase,repository,actorUid,runId,finished=false;
const fail=code=>Object.assign(Error(code),{code});
try{
 if(process.env.NAGABOT_FIREBASE_PROJECT_ID!=='fut-ia-97aeb')throw fail('wrong_project');
 const bytes=await readFile(new URL('../data/pirenopolis/open-publication-policy.json',import.meta.url));
 const policy=JSON.parse(bytes);if(policy.version!=='open-directory-v1')throw fail('invalid_policy');
 const sourceSha256=createHash('sha256').update(bytes).digest('hex');
 firebase=await createNagabotFirebase();repository=createFirestoreRepository(firebase.db);
 actorUid=String(process.env.NAGABOT_SUPERADMIN_UIDS||'').split(',').map(value=>value.trim()).find(Boolean);
 requireSuperadmin(await resolveActor(repository,actorUid));
 const records=await repository.listBusinesses(),byId=new Map(records.map(row=>[row.id,row]));
 for(const exclusion of policy.exclusions){
  const evidence=JSON.parse(exclusion.evidence[0]);
  for(const proof of [evidence.duplicate,evidence.canonical]){
   const current=byId.get(proof.id);if(!current)throw fail('publication_review_changed');
   for(const field of ['name','category','address','phone'])if(current[field]!==proof[field])throw fail('publication_review_changed');
  }
 }
 const planned=planOpenCataloguePublication(records,policy),changed=planned.plans.filter(row=>row.action!=='unchanged');
 const result={at:at(),mode:apply?'apply':'preview',policy:policy.version,sourceSha256,summary:planned.summary,applied:{publish:0,archive:0,update:0},skipped:[],decisions:planned.decisions,externalSources:0,artaxRequests:0,googleMapsApiRequests:0,externalAiRequests:0};
 if(apply){await mkdir(output,{recursive:true});await writeFile(new URL('open-catalogue-before-records.json',output),JSON.stringify({at:at(),records},null,2)+'\n');}
 if(apply&&changed.length){
  runId='open-'+randomUUID();await repository.beginCatalogueTriageRun({id:runId,actorUid,at:at(),limit:changed.length});
  const root=firebase.db.collection('nagabot').doc('main'),stateRef=root.collection('catalogueTriageState').doc('main');
  for(let offset=0;offset<changed.length;offset+=20){
   const rows=changed.slice(offset,offset+20),stamp=at();
   const saved=await firebase.db.runTransaction(async tx=>{
    const refs=rows.map(row=>root.collection('businesses').doc(row.id));
    const [admin,state,...snapshots]=await tx.getAll(root.collection('users').doc(actorUid),stateRef,...refs);
    if(!admin.exists||admin.data().status!=='active')throw fail('superadmin_required');requireSuperadmin(admin.data());
    const value=state.data();if(value?.run?.id!==runId||value.run.status!=='running'||Date.parse(value.run.expiresAt)<=Date.parse(stamp))throw fail('triage_run_expired');
    const committed=[],skipped=[];
    rows.forEach((row,index)=>{
     const previous=snapshots[index].exists?snapshots[index].data():null;
     if(!previous||catalogueTriageFingerprint(previous)!==row.expectedFingerprint||(previous.updatedBy??null)!==row.expectedOwner||(previous.updatedAt??null)!==row.expectedUpdatedAt){skipped.push({id:row.id,code:'record_changed'});return;}
     const {createdAt,updatedAt,updatedBy,profileVersion,...before}=previous;
     const allowed=new Set(['publicationStatus','verificationStatus','summary','website','instagram','whatsapp','sources']);
     const normalized=normalizeBusiness(before,row.id);
     for(const field of Object.keys(normalized))if(!allowed.has(field)&&JSON.stringify(normalized[field])!==JSON.stringify(row.record[field]))throw fail('protected_field_changed');
     if(row.record.verifiedAt!==normalized.verifiedAt)throw fail('verification_date_changed');
     const next={...previous,...row.record,updatedAt:stamp,updatedBy:actorUid};
     tx.set(refs[index],next);
     const decision=planned.decisions.find(item=>item.id===row.id);
     tx.set(root.collection('cataloguePublicationMeta').doc(row.id),{policy:policy.version,runId,actorUid,approvedAt:stamp,previousPublicationStatus:previous.publicationStatus,publicationStatus:next.publicationStatus,verificationStatus:next.verificationStatus||(next.verifiedAt?'documented':'unverified'),reason:decision.reason,...(decision.canonicalId?{canonicalId:decision.canonicalId}:{})});
     committed.push({id:row.id,action:row.action});
    });
    tx.set(stateRef,{...value,run:{...value.run,checked:value.run.checked+rows.length,approved:value.run.approved+committed.filter(row=>row.action==='publish').length,enriched:value.run.enriched+committed.length,updatedAt:stamp}});
    if(committed.length)tx.set(root.collection('catalogueState').doc('main'),{revision:runId+'-'+offset,updatedAt:stamp});
    return{committed,skipped};
   });
   for(const row of saved.committed)result.applied[row.action]++;
   result.skipped.push(...saved.skipped);
   console.log(JSON.stringify({phase:'apply',processed:Math.min(offset+20,changed.length),total:changed.length,applied:result.applied,skipped:result.skipped.length}));
  }
  await repository.finishCatalogueTriageRun({runId,at:at()});finished=true;
  await repository.appendAudit({action:'catalogue.publication.open',actorUid,runId,policy:policy.version,sourceSha256,applied:result.applied,skipped:result.skipped.length,externalSources:0});
 }
 const after=apply?await repository.listBusinesses():planned.plans.map(row=>row.record);
 result.after={total:after.length,published:after.filter(row=>row.publicationStatus==='published').length,draft:after.filter(row=>row.publicationStatus==='draft').length,archived:after.filter(row=>row.publicationStatus==='archived').length,unverified:after.filter(row=>row.publicationStatus==='published'&&row.verificationStatus==='unverified').length};
 result.complete=result.skipped.length===0;
 await mkdir(output,{recursive:true});const stem=new URL('open-catalogue-'+(apply?'applied':'preview')+'.json',output);
 await writeFile(stem,JSON.stringify(result,null,2)+'\n');
 if(apply)await writeFile(new URL('open-catalogue-after-records.json',output),JSON.stringify({at:at(),records:after},null,2)+'\n');
 console.log(JSON.stringify({complete:result.complete,summary:result.summary,applied:result.applied,after:result.after,skipped:result.skipped.length,externalSources:0},null,2));
 if(result.skipped.length)process.exitCode=1;
}catch(error){
 if(runId&&!finished)await repository?.finishCatalogueTriageRun({runId,at:at(),failed:true,errorCode:'open_publication_failed'}).catch(()=>{});
 console.error(JSON.stringify({failed:true,code:String(error.code||error.message||'open_publication_failed').slice(0,100)}));process.exitCode=1;
}finally{await firebase?.close();}
