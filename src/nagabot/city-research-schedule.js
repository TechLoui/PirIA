import {randomUUID} from 'node:crypto';
import {resolveActor,requireSuperadmin} from './policy.js';
const local=at=>({day:new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(at)),hour:Number(new Intl.DateTimeFormat('en-GB',{timeZone:'America/Sao_Paulo',hour:'2-digit',hourCycle:'h23'}).format(new Date(at)))});
const subjects=['arquitetura colonial','monumentos históricos','Cavalhadas e mascarados','Festa do Divino','história de Meia Ponte','patrimônio e igrejas','artes e museus'];
const id='city-research-schedule';
/** Runs on the server independently of a desktop. A durable daily claim avoids
 * duplicate workers and burst catch-up; company enrichment stays in triage. */
export function createCityResearchSchedule({repository,research,catalogueTriage,now=Date.now,enabled=true}={}){
  return {
    async stateAdmin(actor){requireSuperadmin(await resolveActor(repository,actor));return {enabled,timezone:'America/Sao_Paulo',dailyHour:7,companyDailySourceLimit:100,state:await repository.getPlatformCommunicationRecord('settings',id)};},
    async runDue(actor){
      if(!enabled||!research?.available)return {status:'disabled'};
      const user=await resolveActor(repository,actor);requireSuperadmin(user);const {day,hour}=local(now());if(hour<7)return {status:'not_due'};
      const owner=randomUUID(),at=()=>new Date(now()).toISOString();
      const row=await repository.updatePlatformCommunicationRecord('settings',id,previous=>previous?.day===day&&(previous.status==='completed'||Date.parse(previous.claimUntil)>now())?previous:({id,kind:'city-research-schedule',day,owner,status:'running',startedAt:at(),claimUntil:new Date(now()+15*60000).toISOString(),results:[]}));
      if(row.owner!==owner)return {status:'already_claimed'};
      const results=[],index=Math.floor(Date.parse(day+'T12:00:00Z')/86400000)%subjects.length;
      try{
        try{results.push({kind:'news',...await research.refreshNews()});}catch{results.push({kind:'news',status:'unavailable'});}
        for(const query of ['Quem é o prefeito atual de Pirenópolis?',...Array.from({length:3},(_,offset)=>'Conte sobre '+subjects[(index+offset)%subjects.length]+' em Pirenópolis')]){
          const result=await research.research({query});results.push({kind:'city',topic:query,status:result.status,references:result.facts.length});
        }
        try{await catalogueTriage?.runDue(user.uid);results.push({kind:'companies',status:'triage_requested'});}catch{results.push({kind:'companies',status:'unavailable'});}
        const saved=await repository.updatePlatformCommunicationRecord('settings',id,previous=>previous?.owner===owner?{...previous,status:'completed',finishedAt:at(),claimUntil:'',results}:previous);
        return {status:saved.status,day,results};
      }catch{
        await repository.updatePlatformCommunicationRecord('settings',id,previous=>previous?.owner===owner?{...previous,status:'failed',finishedAt:at(),claimUntil:new Date(now()+30*60000).toISOString(),results}:previous);return {status:'failed',day};
      }
    },
  };
}
