import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { createNagabotFirebase } from '../src/nagabot/firebase.js';
import { createFirestoreRepository } from '../src/nagabot/repository.js';
import { createCatalogueService, loadBundledBusinesses } from '../src/nagabot/catalogue.js';
import { createCatalogueTriageService } from '../src/nagabot/catalogue-triage.js';
import { createCatalogueConflictIndex, evaluateCatalogueApproval } from '../src/nagabot/catalogue-approval.js';

const args=process.argv.slice(2);
if(args.some(arg=>arg.startsWith('--')&&!['--apply','--limit'].includes(arg)))throw Error('Opção desconhecida.');
const limitIndex=args.indexOf('--limit'),limit=limitIndex<0?20:Number(args[limitIndex+1]);
if(!Number.isInteger(limit)||limit<1||limit>20)throw Error('Use lotes de 1 a 20 cadastros.');
let firebase;
try{
  let result;
  if(args.includes('--apply')){
    if(process.env.NAGABOT_FIREBASE_PROJECT_ID!=='fut-ia-97aeb')throw Error('Use o Firebase autorizado da PirIA.');
    firebase=await createNagabotFirebase();
    const repository=createFirestoreRepository(firebase.db),catalogue=createCatalogueService({repository});
    const actorUid=String(process.env.NAGABOT_SUPERADMIN_UIDS||'').split(',').map(value=>value.trim()).find(Boolean);
    if(!actorUid)throw Error('Configure um administrador geral ativo.');
    const triage=createCatalogueTriageService({repository,catalogue,networkEnabled:true,dailyLimit:Number(process.env.PIRITUR_CATALOGUE_DAILY_SOURCE_LIMIT||100)});
    const before=await triage.getAdmin(actorUid);
    if(before.run?.status==='running')throw Object.assign(new Error('Aguarde o lote em andamento.'),{code:'triage_already_running'});
    await triage.startAdmin(actorUid,{limit});
    await triage.waitForIdle();
    const after=await triage.getAdmin(actorUid);
    if(after.run?.status==='failed')process.exitCode=1;
    result={at:new Date().toISOString(),mode:'apply',project:'fut-ia-97aeb',before:before.summary,after:after.summary,run:after.run,aiRequests:0,artaxRequests:0,googleMapsRequests:0};
    await triage.close();
  }else{
    const records=await loadBundledBusinesses();
    const seeds=JSON.parse(await readFile(new URL('../data/pirenopolis/import-report.json',import.meta.url),'utf8')).possibleBranches||[];
    const conflicts=createCatalogueConflictIndex(records,{possibleBranches:seeds});
    const summary={ready:0,incomplete:0,review:0,published:0,archived:0,total:records.length},reasons={};
    for(const record of records){const decision=evaluateCatalogueApproval(record,{conflicts:conflicts.get(record.id)||[]});summary[decision.status]++;for(const reason of decision.reasons)reasons[reason.code]=(reasons[reason.code]||0)+1;}
    result={at:new Date().toISOString(),mode:'preview',summary,reasons,remoteRequests:0,productionWrites:0};
  }
  const dir=new URL('../output/',import.meta.url);await mkdir(dir,{recursive:true});
  await writeFile(new URL('catalogue-triage-'+(args.includes('--apply')?'applied':'preview')+'.json',dir),JSON.stringify(result,null,2)+'\n');
  console.log(JSON.stringify(result,null,2));
}catch(error){console.error(JSON.stringify({failed:true,code:String(error.code||'triage_failed').slice(0,100)}));process.exitCode=1;}
finally{await firebase?.close();}
