import {DAY_WORK_ROLES,DAY_WORK_AREAS} from './day-work.js';
import {dayWorkRouteIntent, workFilters} from './day-work-language.js';

const link=text=>'https://wa.me/556292188519?text='+encodeURIComponent(text);
const reais=cents=>(cents/100).toLocaleString('pt-BR',{style:'currency',currency:'BRL'});

// This route is always grounded in the current public list, even when the model is offline.
export async function dayWorkReply(service,message) {
  const route=dayWorkRouteIntent(message);
  const start={employer:'Quero publicar uma vaga de diária',worker:'Quero cadastrar meu perfil de trabalho',jobs:'Vagas de diária',profile:'Ver meu perfil'}[route]||'/diarias';
  const next='\n\nContinuar com a PirIA '+link(start);
  if(route==='employer')return 'Posso montar sua vaga, entrevistar os interessados e organizar as respostas. Você escolhe quem chamar. Para publicar, entre com a empresa parceira ou comece o cadastro pelo WhatsApp.'+next;
  if(route==='worker')return 'Você procura diárias, emprego fixo ou os dois? No WhatsApp, vou perguntar o que você faz, seus horários e onde pode trabalhar. Hoje as vagas abertas são de diária. Você escolhe se quer se candidatar.'+next;
  const ready=await service.pageReady?.();
  const filters=workFilters(message);
  const query=new URLSearchParams(filters).toString();
  const list=ready?'Veja as diárias por empresa, função ou região em https://piritur.com.br/diarias/'+(query?'?'+query:'')+'#vagas\n\n':'';
  if(route!=='jobs'||!service.findJobs)return list+'No WhatsApp, eu te ajudo com o perfil e a entrevista, se houver. Você confirma o envio e a empresa escolhe quem chamar.'+next;
  try{
    const {jobs,nextCursor}=await service.findJobs(filters);
    const selected=jobs.slice(0,3);
    if(!selected.length)return (nextCursor?'Ainda não encontrei vagas nesses filtros nesta parte da lista.':'Não encontrei diárias abertas para essa busca agora.')+'\n\n'+list+'Quer preparar seu perfil para consultar vagas compatíveis? '+link('Quero cadastrar meu perfil de diarista');
    const cards=selected.map(j=>[j.businessName+' · '+DAY_WORK_ROLES[j.role],j.date.split('-').reverse().join('/')+' · '+j.startTime+'–'+j.endTime+' · '+DAY_WORK_AREAS[j.area],reais(j.amountCents)+' por pessoa · '+j.remaining+(j.remaining===1?' vaga':' vagas'),'Ver e me candidatar '+link('CANDIDATAR '+j.id)].join('\n'));
    return cards.join('\n\n')+'\n\n'+list+'Você confere os dados antes de enviar a candidatura. A empresa escolhe quem chamar.';
  }catch{return 'Não consegui consultar as vagas agora. '+list+next;}
}
