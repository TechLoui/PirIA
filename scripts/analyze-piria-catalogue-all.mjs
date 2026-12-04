import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {join} from 'node:path';
import {randomUUID} from 'node:crypto';
import {createNagabotFirebase} from '../src/nagabot/firebase.js';
import {createFirestoreRepository} from '../src/nagabot/repository.js';
import {createCatalogueService,loadBundledBusinesses} from '../src/nagabot/catalogue.js';
import {createCatalogueTriageService,catalogueSourceCandidates} from '../src/nagabot/catalogue-triage.js';
import {analyzeCatalogueArchives} from '../src/nagabot/catalogue-archive-analysis.js';
import {loadCatalogueWebsiteHints} from '../src/nagabot/catalogue-website-hints.js';
import {CATALOGUE_APPROVAL_POLICY_VERSION} from '../src/nagabot/catalogue-approval.js';
import {requireSuperadmin,resolveActor} from '../src/nagabot/policy.js';

const args=process.argv.slice(2);
if(args.some(arg=>!['--apply','--live'].includes(arg)))throw Error('Use --live para leitura real e --apply para aplicar a análise.');
const apply=args.includes('--apply'),live=apply||args.includes('--live');
const rootPath=fileURLToPath(new URL('../',import.meta.url)),output=join(rootPath,'output');
const at=()=>new Date().toISOString();
let firebase,repository,actorUid,runId,finished=false;
async function scan(collection){let cursor;const values=[];for(;;){let q=collection.orderBy('__name__').limit(250);if(cursor)q=q.startAfter(cursor);const page=await q.get();values.push(...page.docs.map(doc=>({id:doc.id,...doc.data()})));if(values.length>10000)throw Error('pagination_required');if(page.size<250)break;cursor=page.docs.at(-1);}return values;}
function csvCell(value){let text=String(value??'');if(/^\s*[=+\-@]/.test(text))text="'"+text;return '"'+text.replaceAll('"','""')+'"';}
try{
  let records,cachedEvidence=[];
  if(live){
    if(process.env.NAGABOT_FIREBASE_PROJECT_ID!=='fut-ia-97aeb')throw Error('wrong_project');
    firebase=await createNagabotFirebase();repository=createFirestoreRepository(firebase.db);
    actorUid=String(process.env.NAGABOT_SUPERADMIN_UIDS||'').split(',').map(value=>value.trim()).find(Boolean);
    requireSuperadmin(await resolveActor(repository,actorUid));
    const catalogue=createCatalogueService({repository});
    records=await catalogue.recordsAdmin(actorUid);
    cachedEvidence=await scan(firebase.db.collection('nagabot').doc('main').collection('catalogueSourceEvidence'));
  }else records=await loadBundledBusinesses();
  const websiteHints=await loadCatalogueWebsiteHints(),report=JSON.parse(await readFile(join(rootPath,'data/pirenopolis/import-report.json'),'utf8'));
  const entries=[];
  for(const name of ['food','nature','other']){
    try{entries.push(...JSON.parse(await readFile(join(output,'catalogue-cache-'+name+'-manifest.json'),'utf8')).entries);}catch(error){if(error.code!=='ENOENT')throw error;}
  }
  console.log(JSON.stringify({phase:'analysis_started',records:records.length,archiveEntries:entries.length,cachedEvidence:cachedEvidence.length,externalRequests:0}));
  const analysis=await analyzeCatalogueArchives({records,entries,cachedEvidence,possibleBranches:report.possibleBranches||[],websiteHints,archiveRoot:output,onProgress:progress=>console.log(JSON.stringify({phase:'analysis',...progress}))});
  const applied={approved:0,enriched:0,checked:0,evidenceCached:0,skipped:[]};
  if(apply){
    runId=randomUUID();
    const writable=analysis.updates.filter(row=>records.find(record=>record.id===row.id)?.publicationStatus==='draft');
    await repository.beginCatalogueTriageRun({id:runId,actorUid,at:at(),limit:writable.length});
    const draftIds=new Set(writable.map(row=>row.id)),uniqueEvidence=new Map(analysis.evidenceWrites.filter(row=>draftIds.has(row.value.recordId)).map(row=>[row.key,row.value]));
    for(const [key,value] of uniqueEvidence){await repository.putCatalogueEvidence(key,value);applied.evidenceCached++;}
    for(let offset=0;offset<writable.length;offset+=20){
      const rows=writable.slice(offset,offset+20).map(row=>{
        const record=records.find(record=>record.id===row.id),analysisRow=analysis.rows.find(item=>item.id===row.id);
        const candidateUrls=catalogueSourceCandidates(record,{websites:websiteHints.get(record.id)||[]});
        return{...row,result:{...row.result,policyVersion:CATALOGUE_APPROVAL_POLICY_VERSION,sourceChecksComplete:row.result.status!=='incomplete'||candidateUrls.length===0,archiveSources:analysisRow.evidenceCount,needsSourceDiscovery:analysisRow.needsSourceDiscovery}};
      });
      const saved=await repository.saveCatalogueTriageBatch({actorUid,runId,at:at(),rows});applied.skipped.push(...saved.skipped);
      applied.checked=saved.state.run.checked;applied.approved=saved.state.run.approved;applied.enriched=saved.state.run.enriched;
      console.log(JSON.stringify({phase:'apply',checked:applied.checked,total:writable.length,approved:applied.approved,skipped:applied.skipped.length,externalRequests:0}));
    }
    await repository.finishCatalogueTriageRun({runId,at:at()});finished=true;
    await repository.appendAudit({action:'catalogue.analysis.all',actorUid,runId,checked:applied.checked,approved:applied.approved,enriched:applied.enriched,evidenceCached:applied.evidenceCached,externalRequests:0});
  }
  let after;
  if(live){const catalogue=createCatalogueService({repository});const triage=createCatalogueTriageService({repository,catalogue});const value=await triage.getAdmin(actorUid);after={ready:value.summary.ready,incomplete:value.summary.incomplete,review:value.summary.review,published:value.summary.published,total:value.summary.total,requestsToday:value.summary.requestsToday};await triage.close();}
  const result={at:at(),mode:apply?'apply':live?'live-preview':'local-preview',policyVersion:CATALOGUE_APPROVAL_POLICY_VERSION,summary:analysis.summary,totals:analysis.totals,applied,after,rows:analysis.rows,issues:analysis.issues,artaxRequests:0,googleMapsApiRequests:0,providerAiRequests:0};
  await mkdir(output,{recursive:true});
  const stem=join(output,'catalogue-all-analysis-'+(apply?'applied':live?'live-preview':'preview'));
  await writeFile(stem+'.json',JSON.stringify(result,null,2)+'\n');
  const headers=['ID','Nome','Categoria','Publicação anterior','Análise','Motivos','Campos faltantes','Evidências confirmadas','Pistas de sites','Precisa descobrir fonte'];
  const lines=[headers,...analysis.rows.map(row=>[row.id,row.name,row.category,row.previousPublication,row.status,row.reasons.map(item=>item.label).join(' | '),row.missingFields.join(', '),row.confirmedEvidence,row.websiteHints,row.needsSourceDiscovery?'Sim':'Não'])];
  await writeFile(stem+'.csv','\uFEFF'+lines.map(row=>row.map(csvCell).join(';')).join('\r\n')+'\r\n');
  console.log(JSON.stringify({phase:'complete',mode:result.mode,summary:analysis.summary,totals:analysis.totals,applied,after,reportJson:stem+'.json',reportCsv:stem+'.csv'},null,2));
}catch(error){
  if(runId&&!finished)await repository.finishCatalogueTriageRun({runId,at:at(),failed:true,errorCode:'triage_archive_analysis_failed'}).catch(()=>{});
  console.error(JSON.stringify({failed:true,code:String(error.code||error.message||'all_analysis_failed').slice(0,100)}));process.exitCode=1;
}finally{await firebase?.close();}
