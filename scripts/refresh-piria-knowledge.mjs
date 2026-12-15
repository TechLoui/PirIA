import fs from 'node:fs/promises';
import path from 'node:path';
import dotenv from 'dotenv';
import {createNagabotFirebase} from '../src/nagabot/firebase.js';
import {createFirestoreRepository} from '../src/nagabot/repository.js';
import {createCityResearch} from '../src/nagabot/city-research.js';
import {createCityResearchSchedule} from '../src/nagabot/city-research-schedule.js';
import {createCatalogueService} from '../src/nagabot/catalogue.js';
import {createCatalogueTriageService} from '../src/nagabot/catalogue-triage.js';

// Operations credentials stay outside the repository and all reports. This
// task shares the server's durable daily claim; it cannot duplicate a run.
dotenv.config({path:process.env.PIRIA_OPERATIONS_ENV||path.join(process.env.USERPROFILE||process.cwd(),'.codex/secrets/nagabot-railway.env'),quiet:true});
try{for(const[key,value]of Object.entries(JSON.parse((await fs.readFile(new URL('../.nagabot/railway-current.json',import.meta.url),'utf8')).replace(/^\uFEFF/,''))))if(typeof value==='string')process.env[key]=value;}catch{}
const ready=await fetch('https://nagabot-production.up.railway.app/api/piria/chat-progress',{headers:{Origin:'https://piritur.com.br','X-Piritur-Bridge':process.env.NAGABOT_HOSTINGER_BRIDGE_KEY||'','X-Piria-Request':'web_'+'0'.repeat(32)},signal:AbortSignal.timeout(8000)});
if(!ready.ok)throw Error('Publique o runtime de pesquisa atual antes de atualizar os registros.');
const firebase=await createNagabotFirebase();
try{
  const repository=createFirestoreRepository(firebase.db),catalogue=createCatalogueService({repository,commercialOnly:true});
  const triage=createCatalogueTriageService({repository,catalogue,networkEnabled:process.env.PIRITUR_CATALOGUE_AUTO_ENABLED==='true',dailyLimit:Number(process.env.PIRITUR_CATALOGUE_DAILY_SOURCE_LIMIT||100)});
  const research=createCityResearch({repository}),schedule=createCityResearchSchedule({repository,research,catalogueTriage:triage});
  const actor=String(process.env.NAGABOT_SUPERADMIN_UIDS||'').split(',').map(value=>value.trim()).find(Boolean);if(!actor)throw Error('Configure o responsável da rotina.');
  const result=await schedule.runDue(actor),state=await schedule.stateAdmin(actor);
  const directory=new URL('../output/piria-pesquisa-periodica/',import.meta.url);await fs.mkdir(directory,{recursive:true});
  const report={at:new Date().toISOString(),result,schedule:state,whatsappMessagesSent:0,partnersPublished:0};
  await fs.writeFile(new URL('ultima-execucao.json',directory),JSON.stringify(report,null,2));console.log(JSON.stringify({status:result.status,day:state.state?.day,results:state.state?.results}));
  await triage.close();
}finally{await firebase.close();}
