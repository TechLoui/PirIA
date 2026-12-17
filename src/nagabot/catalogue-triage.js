import { createHash, randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { evaluateCatalogueApproval, createCatalogueConflictIndex, CATALOGUE_APPROVAL_POLICY_VERSION, CATALOGUE_EVIDENCE_MAX_AGE_DAYS, hasUsefulCatalogueLocation } from './catalogue-approval.js';
import { checkCatalogueSource, officialCatalogueUrl, qualifyCatalogueEvidence as qualifyCachedEvidence } from './catalogue-evidence.js';
import { catalogueTriageFingerprint } from './catalogue-triage-records.js';
import { normalizeBusiness } from './catalogue.js';
import { requireSuperadmin, resolveActor, failure } from './policy.js';
import { loadCatalogueWebsiteHints } from './catalogue-website-hints.js';

const POLICY_VERSION = CATALOGUE_APPROVAL_POLICY_VERSION;
const dayMs = 86400000;
const plain = value => value && typeof value === 'object' && !Array.isArray(value);
const hash = value => createHash('sha256').update(value).digest('hex');
const publicRun = (run,time) => {
  if (!run) return null;
  const { actorUid, ...safe } = run;
  return safe.status === 'running' && Date.parse(safe.expiresAt) <= time ? { ...safe, status: 'failed', errorCode: 'triage_interrupted' } : safe;
};
const fieldReason = (code,label) => ({code,label});
export function catalogueSourceCandidates(record,{websites=[],officialOnly=false}={}) {
  const values = [record.website, ...(record.sources || []).map(source=>source.url), ...websites, record.instagram];
  return [...new Set(values.filter(Boolean))].filter(value=>{
    try {
      if(officialOnly&&!officialCatalogueUrl(value,record))return false;
      const url=new URL(value),host=url.hostname.replace(/^www\./,'');
      if(url.protocol!=='https:'||url.username||url.password||url.hash)return false;
      if(['docs.overturemaps.org','overturemaps.org','openstreetmap.org','goias.cc','google.com','maps.google.com','maps.app.goo.gl','goo.gl'].includes(host))return false;
      if(/\.(?:pdf|zip|jpg|jpeg|png|webp)(?:$|\?)/i.test(url.pathname))return false;
      return true;
    }catch{return false;}
  }).slice(0,4);
}
const managed = record => Boolean(record.tenantId || record.partner || record.bookingBenefit || record.updatedBy && !['piria-research-import','piria-catalogue-triage'].includes(record.updatedBy));
const warningReasons = evidence => evidence.flatMap(item=>(item.warnings||[]).filter(code=>['closed_or_paused','spam_detected','locality_conflict'].includes(code)).map(code=>fieldReason(code,({closed_or_paused:'A fonte indica fechamento ou pausa.',spam_detected:'A fonte apresenta conteúdo incompatível com o local.',locality_conflict:'A localização encontrada diverge de Pirenópolis.'})[code])));
function enrichedRecord(record,evidence,now) {
  const {createdAt,updatedAt,updatedBy,profileVersion,...fields}=record;
  const next=normalizeBusiness(fields,record.id);
  for(const item of evidence.filter(item=>{
    const checkedAt=Date.parse(item?.checkedAt);
    return Number.isFinite(checkedAt)&&checkedAt<=now+300000&&now-checkedAt<=CATALOGUE_EVIDENCE_MAX_AGE_DAYS*dayMs&&!item.errorCode&&!item.error&&!(item.warnings||[]).length&&item.identityConfirmed===true&&item.localityConfirmed===true&&(['official','institutional'].includes(item.kind)||qualifyCachedEvidence(item)?.trustedIndividual===true);
  })){
    for(const key of ['address','phone','whatsapp','website','instagram','mapsUrl','location']) {
      if(key==='address'){if(!hasUsefulCatalogueLocation(next.address)&&hasUsefulCatalogueLocation(item.fields?.address))next.address=item.fields.address;}
      else if(!next[key]&&item.fields?.[key])next[key]=structuredClone(item.fields[key]);
    }
  }
  return normalizeBusiness(next,record.id);
}

export function assessCatalogueTriageRecord(record,{evidence=[],conflicts=[],now=Date.now()}={}) {
  const timestamp=typeof now==='function'?Number(now()):Number(now);
  const warnings=warningReasons(evidence);
  let candidate=record;
  try{candidate=enrichedRecord(record,evidence,timestamp);}catch{warnings.push(fieldReason('source_fields_invalid','Os dados encontrados precisam de conferência.'));}
  let decision=evaluateCatalogueApproval(candidate,{evidence,conflicts:[...conflicts,...warnings],now:timestamp});
  if(record.publicationStatus==='draft'&&managed(record))decision={...decision,status:'review',reasons:[fieldReason('managed_record','Cadastro vinculado a cliente ou editado pela gestão; preserve a revisão administrativa.')],missingFields:[]};
  return{candidate,decision};
}

export function buildCatalogueTriageUpdate(record,assessment,evidence=[]) {
  const {candidate,decision}=assessment;
  if(record.publicationStatus!=='draft'||managed(record)||decision.status==='review')return null;
  const next=structuredClone(candidate);
  if(decision.status==='ready'){
    next.summary=decision.suggestedSummary;next.verifiedAt=decision.verifiedAt;next.publicationStatus='published';
    const accepted=evidence.filter(value=>decision.sourceUrls.includes(value.url));
    next.sources=[...new Map([...accepted.map(value=>({url:value.url,title:'Fonte consultada pela triagem automática',checkedAt:value.checkedAt.slice(0,10)})),...next.sources].map(value=>[value.url,value])).values()].slice(0,12);
  }
  return catalogueTriageFingerprint(next)===catalogueTriageFingerprint(record)?null:next;
}

export function createCatalogueTriageService({repository,catalogue,checkSource=checkCatalogueSource,now=Date.now,networkEnabled=false,dailyLimit=100,loadWebsiteHints=loadCatalogueWebsiteHints,loadConflictSeeds=async()=>{
  try{return JSON.parse(await readFile(new URL('../../data/pirenopolis/import-report.json',import.meta.url),'utf8')).possibleBranches||[];}catch{return[];}
}}){
  if(!Number.isInteger(dailyLimit)||dailyLimit<1||dailyLimit>1000)throw Error('Limite de consultas de triagem inválido.');
  let metadataCache,metadataFlight,metadataLoadedAt=0,conflictSeeds,hintsPromise,task,closing=false;
  const at=()=>new Date(now()).toISOString();
  const admin=async actor=>{const user=await resolveActor(repository,actor);requireSuperadmin(user);return user;};
  const storage=()=>{if(typeof repository.listCatalogueTriage!=='function')throw failure('A triagem ainda não está disponível.','triage_not_configured',503);};
  const metadata=async()=>{
    if(metadataCache&&(task||now()-metadataLoadedAt<60000))return metadataCache;
    metadataFlight??=repository.listCatalogueTriage().then(rows=>{metadataLoadedAt=now();return metadataCache=new Map(rows.map(row=>[row.id,row]));}).finally(()=>{metadataFlight=null;});
    return metadataFlight;
  };
  const snapshot=async actor=>{
    const [records,meta,seeds]=await Promise.all([catalogue.recordsAdmin(actor),metadata(),conflictSeeds??=Promise.resolve(loadConflictSeeds())]);
    const conflicts=createCatalogueConflictIndex(records,{possibleBranches:seeds});
    const decisions=records.map(record=>{
      const fingerprint=catalogueTriageFingerprint(record),saved=meta.get(record.id);
      if(saved?.policyVersion===POLICY_VERSION&&[saved.sourceFingerprint,saved.resultFingerprint].includes(fingerprint))return{record,decision:saved,fingerprint};
      let decision=evaluateCatalogueApproval(record,{conflicts:conflicts.get(record.id)||[],now:now()});
      if(record.publicationStatus==='draft'&&managed(record))decision={...decision,status:'review',reasons:[fieldReason('managed_record','Cadastro vinculado a cliente ou editado pela gestão; preserve a revisão administrativa.')],missingFields:[]};
      return{record,decision,fingerprint};
    });
    return{records,meta,decisions,conflicts};
  };
  const summarize=(values,state)=>{
    const summary={ready:0,incomplete:0,review:0,published:0,archived:0,total:values.length,checkedAt:at()};
    for(const {record,decision}of values){if(Object.hasOwn(summary,decision.status))summary[decision.status]++;if(record.publicationStatus==='published'&&decision.status==='ready')summary.published++;}
    return{...summary,dailyRequestLimit:dailyLimit,requestsToday:state?.budget?.day===at().slice(0,10)?state.budget.requests:0,networkEnabled};
  };
  async function getAdmin(actor,query={}){
    await admin(actor);storage();
    if(!plain(query)||Object.keys(query).some(key=>!['status','page','pageSize'].includes(key)))throw failure('Filtro de triagem inválido.','triage_invalid_filter');
    const status=query.status||'incomplete';if(!['ready','incomplete','review'].includes(status))throw failure('Situação de triagem inválida.','triage_invalid_filter');
    const integer=(value,fallback,max)=>{if(value===undefined)return fallback;if(!/^[1-9]\d{0,4}$/.test(String(value))||Number(value)>max)throw failure('Página inválida.','triage_invalid_filter');return Number(value);};
    const page=integer(query.page,1,10000),pageSize=integer(query.pageSize,12,100);
    const [saved,state]=await Promise.all([snapshot(actor),repository.getCatalogueTriageState()]);
    const rows=saved.decisions.filter(value=>value.decision.status===status);
    return{summary:summarize(saved.decisions,state),run:publicRun(state?.run,now()),status,total:rows.length,page,pages:Math.ceil(rows.length/pageSize),records:rows.slice((page-1)*pageSize,page*pageSize).map(({record,decision})=>({id:record.id,name:record.name,category:record.category,status:decision.status,reasons:decision.reasons||[],missingFields:decision.missingFields||[],checkedAt:decision.checkedAt||'',appliedAt:decision.appliedAt||''}))};
  }
  async function process(actorUid,runId,limit,officialOnly){
    let budgetExhausted=false,attempts=0;
    try{
      const saved=await snapshot(actorUid);
      const hints=officialOnly?new Map():await(hintsPromise??=Promise.resolve(loadWebsiteHints()));
      const candidatesFor=record=>catalogueSourceCandidates(record,{officialOnly,websites:hints.get(record.id)||[]});
      const selected=saved.decisions.filter(({record,decision,fingerprint})=>record.publicationStatus==='draft'&&!managed(record)&&decision.status==='incomplete'&&!(saved.meta.get(record.id)?.policyVersion===POLICY_VERSION&&saved.meta.get(record.id)?.sourceChecksComplete!==false&&saved.meta.get(record.id)?.resultFingerprint===fingerprint&&now()-Date.parse(saved.meta.get(record.id).checkedAt)<dayMs))
        .sort((a,b)=>(Number(Boolean(b.record.summary))*4+Number(Boolean(b.record.website))*3+Number(Boolean(b.record.phone||b.record.whatsapp))*2+Number(candidatesFor(b.record).length>0))-(Number(Boolean(a.record.summary))*4+Number(Boolean(a.record.website))*3+Number(Boolean(a.record.phone||a.record.whatsapp))*2+Number(candidatesFor(a.record).length>0))).slice(0,limit);
      let cursor=0;
      let workerFailure;
      const worker=async()=>{
        while(!closing&&!budgetExhausted&&!workerFailure){
          const selectedRecord=selected[cursor++];if(!selectedRecord)return;
          const {record,fingerprint}=selectedRecord,evidence=[],candidates=candidatesFor(record);
          let inspected=0;
          for(const url of candidates){
            if(closing||budgetExhausted)break;
            const key=hash(record.id+'\n'+url),cached=await repository.getCatalogueEvidence(key);
            if(cached?.recordFingerprint===fingerprint&&(!officialOnly||['official','institutional'].includes(cached.evidence?.kind)&&officialCatalogueUrl(cached.evidence.url,record))&&now()-Date.parse(cached.checkedAt)<(cached.evidence?.identityConfirmed?7*dayMs:dayMs)){evidence.push(qualifyCachedEvidence(cached.evidence));inspected++;continue;}
            if(!networkEnabled||attempts>=20)break;
            attempts++;
            const allowed=await repository.reserveCatalogueEvidenceRequest({actorUid,runId,dailyLimit,at:at()});
            if(!allowed){budgetExhausted=true;break;}
            const candidateWebsite=(hints.get(record.id)||[]).includes(url)&&url!==record.website;
            const lookupRecord=candidateWebsite?{...record,website:url}:record;
            const checked=qualifyCachedEvidence(await checkSource(lookupRecord,{url,candidateWebsite,...(officialOnly?{officialOnly:true}:{})},{now}));evidence.push(checked);inspected++;
            await repository.putCatalogueEvidence(key,{recordId:record.id,recordFingerprint:fingerprint,checkedAt:at(),evidence:checked});
            const interim=compatibleDecision(record,evidence,saved.conflicts.get(record.id)||[]);
            if(['ready','review'].includes(interim.decision.status))break;
          }
          if((budgetExhausted||attempts>=20)&&!evidence.length&&candidates.length)continue;
          const assessment=compatibleDecision(record,evidence,saved.conflicts.get(record.id)||[]),{decision}=assessment;
          const next=buildCatalogueTriageUpdate(record,assessment,evidence);
          try{
            const result=await repository.saveCatalogueTriage({actorUid,runId,id:record.id,expectedFingerprint:fingerprint,at:at(),next,result:{policyVersion:POLICY_VERSION,status:decision.status,reasons:decision.reasons,missingFields:decision.missingFields,sourceUrls:decision.sourceUrls,sourceChecksComplete:decision.status!=='incomplete'||inspected>=candidates.length}});
            saved.meta.set(record.id,result.triage);
          }catch(error){if(!['triage_record_changed','triage_preserve_managed_record'].includes(error.code))throw error;}
        }
      };
      const guarded=async()=>{try{await worker();}catch(error){workerFailure??=error;}};
      await Promise.all([guarded(),guarded()]);
      if(workerFailure)throw workerFailure;
      const final=await repository.finishCatalogueTriageRun({runId,at:at(),budgetExhausted});
      catalogue.invalidate();
      await repository.appendAudit({action:'catalogue.triage.completed',actorUid,runId,checked:final.run.checked,approved:final.run.approved,evidenceRequests:final.run.evidenceRequests,budgetExhausted});
    }catch(error){await repository.finishCatalogueTriageRun({runId,at:at(),failed:true,errorCode:['superadmin_required','triage_run_expired'].includes(error.code)?error.code:'triage_processing_failed'}).catch(()=>{});catalogue.invalidate();}
  }
  function compatibleDecision(record,evidence,conflicts){
    return assessCatalogueTriageRecord(record,{evidence,conflicts,now:now()});
  }
  async function startAdmin(actor,raw={},officialOnly=false){
    const user=await admin(actor);storage();
    if(!networkEnabled)throw failure('A checagem automática de fontes está desativada.','triage_network_disabled',503);
    if(!plain(raw)||Object.keys(raw).some(key=>key!=='limit')||raw.limit!==undefined&&(!Number.isInteger(raw.limit)||raw.limit<1||raw.limit>20))throw failure('Processe até 20 cadastros por lote.','triage_invalid_limit');
    const limit=raw.limit||20,id=randomUUID();
    await repository.beginCatalogueTriageRun({id,actorUid:user.uid,at:at(),limit});
    task=Promise.resolve().then(()=>process(user.uid,id,limit,officialOnly)).finally(()=>{task=null;});
    return getAdmin(user.uid,{});
  }
  return{getAdmin,startAdmin,async runDue(actorUid){
    if(closing||task||!networkEnabled)return;
    const user=await admin(actorUid),state=await repository.getCatalogueTriageState();
    if(state?.run?.status==='running'&&Date.parse(state.run.expiresAt)>now())return;
    if(state?.budget?.day===at().slice(0,10)&&state.budget.requests>=dailyLimit)return;
    const saved=await snapshot(user.uid);
    if(!saved.decisions.some(({record,decision,fingerprint})=>record.publicationStatus==='draft'&&!managed(record)&&decision.status==='incomplete'&&!(saved.meta.get(record.id)?.policyVersion===POLICY_VERSION&&saved.meta.get(record.id)?.sourceChecksComplete!==false&&saved.meta.get(record.id)?.resultFingerprint===fingerprint&&now()-Date.parse(saved.meta.get(record.id).checkedAt)<dayMs)))return;
    return startAdmin(user.uid,{limit:20},true);
  },waitForIdle:async()=>{await task;},async close(){closing=true;await task;}};
}
