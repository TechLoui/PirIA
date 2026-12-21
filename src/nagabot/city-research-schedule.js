import {randomUUID} from 'node:crypto';
import {resolveActor,requireSuperadmin} from './policy.js';
const local=at=>({day:new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(at)),hour:Number(new Intl.DateTimeFormat('en-GB',{timeZone:'America/Sao_Paulo',hour:'2-digit',hourCycle:'h23'}).format(new Date(at)))});
// Rotate within each theme, keeping coverage of every theme on every run.
const themes={
  história:['história de Meia Ponte','história de Santa Dica','história da Matutina Meiapontense'],
  patrimônio:['arquitetura colonial','monumentos históricos','Igreja Matriz do Rosário','ponte do Carmo'],
  cultura:['museu das Cavalhadas','Museu de Arte Sacra','artes e museus'],
  tradições:['Cavalhadas e mascarados','Festa do Divino','Cavalhadas de Pirenópolis'],
  eventos:['Canto da Primavera','calendário cultural','programação cultural'],
  natureza:['Rio das Almas','parque estadual dos Pireneus','pico dos Pireneus','Parque Estadual dos Pireneus entrada gratuita','cachoeiras com entrada gratuita'],
  serviços:['coleta seletiva','transporte público','centro de atendimento ao turista'],
  câmara:['vereadores atuais','Câmara Municipal','plano diretor'],
};
export function dailyTopics(day) {
  const index=Math.floor(Date.parse(day+'T12:00:00Z')/86400000);
  return [
    {theme:'governo',query:'Quem é o prefeito atual de Pirenópolis?'},
    ...Object.entries(themes).map(([theme,choices])=>({theme,query:'Conte sobre '+choices[index%choices.length]+' em Pirenópolis'})),
    {theme:'agenda',query:'Calendário de eventos em Pirenópolis'},
    {theme:'patrimônio',query:'Conte sobre o Centro Histórico de Pirenópolis'},
    {theme:'cultura',query:'Conte sobre o patrimônio cultural de Pirenópolis'},
  ];
}
const id='city-research-schedule',portalsId='city-portal-discovery';
/** Runs on the server independently of a desktop. A durable daily claim avoids
 * duplicate workers and burst catch-up; company enrichment stays in triage. */
export function createCityResearchSchedule({repository,research,catalogueTriage,now=Date.now,enabled=true}={}){
  // Independent daily claim allows the portal index to be installed without
  // replaying today's company triage, news or the regular 12 topics.
  async function refreshPortals(day){
    if(!research.refreshPortals)return;
    const owner=randomUUID(),stamp=()=>new Date(now()).toISOString();
    const row=await repository.updatePlatformCommunicationRecord('settings',portalsId,previous=>
      previous?.day===day&&(previous.status==='completed'||Date.parse(previous.claimUntil)>now())?previous:
      {...previous,id:portalsId,day,owner,status:'running',startedAt:stamp(),claimUntil:new Date(now()+10*60000).toISOString()});
    if(row.owner!==owner)return;
    try{
      const {topics,...scan}=await research.refreshPortals();
      const checks=[];
      for(const query of topics.slice(0,3)){
        try{
          const result=await research.research({query,refresh:true});
          checks.push({query,status:result.status,references:result.facts.length});
        }catch{checks.push({query,status:'unavailable',references:0});}
      }
      const ok=scan.status!=='unavailable';
      const update={status:ok?'completed':'failed',claimUntil:ok?'':new Date(now()+3600000).toISOString(),
        finishedAt:stamp(),...(ok?{scan,checks}:{})};
      await repository.updatePlatformCommunicationRecord('settings',portalsId,previous=>previous?.owner===owner?{...previous,...update}:previous);
    }catch{
      await repository.updatePlatformCommunicationRecord('settings',portalsId,previous=>previous?.owner===owner?
        {...previous,status:'failed',finishedAt:stamp(),claimUntil:new Date(now()+3600000).toISOString()}:previous);
    }
  }
  return {
    async stateAdmin(actor){requireSuperadmin(await resolveActor(repository,actor));return {enabled,timezone:'America/Sao_Paulo',dailyHour:7,companyDailySourceLimit:100,portals:await repository.getPlatformCommunicationRecord('settings',portalsId),state:await repository.getPlatformCommunicationRecord('settings',id)};},
    async runDue(actor){
      if(!enabled||!research?.available)return {status:'disabled'};
      const user=await resolveActor(repository,actor);requireSuperadmin(user);const {day,hour}=local(now());if(hour<7)return {status:'not_due'};
      await refreshPortals(day);
      const owner=randomUUID(),at=()=>new Date(now()).toISOString();
      const row=await repository.updatePlatformCommunicationRecord('settings',id,previous=>previous?.day===day&&(previous.status==='completed'||Date.parse(previous.claimUntil)>now())?previous:({id,kind:'city-research-schedule',day,owner,status:'running',startedAt:at(),claimUntil:new Date(now()+15*60000).toISOString(),results:[]}));
      if(row.owner!==owner)return {status:'already_claimed'};
      const results=[];
      try{
        try{results.push({kind:'news',...await research.refreshNews()});}catch{results.push({kind:'news',status:'unavailable'});}
        for(const {theme,query} of dailyTopics(day)){
          try{
            const result=await research.research({query,refresh:true});
            results.push({kind:'city',theme,topic:query,status:result.status,references:result.facts.length});
          }catch{
            results.push({kind:'city',theme,topic:query,status:'unavailable',references:0});
          }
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
