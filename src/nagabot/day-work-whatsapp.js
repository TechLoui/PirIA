import {workPreference,workPreferences,dayWorkIntent,dayWorkRouteIntent,parseDayWorkAnswer,workFilters} from './day-work-language.js';
export {dayWorkIntent} from './day-work-language.js';
import {interviewConfig,interviewSteps,interviewAnswer,reviewInterview,privateData} from './day-work-interview.js';
import {createHash} from 'node:crypto';
import {DAY_WORK_ROLES,DAY_WORK_SHIFTS,DAY_WORK_AREAS,dayWorkFold,dayWorkerId,dayWorkToday} from './day-work.js';
import {partnerPhone} from './partner-management.js';
import {createWhatsAppTyping} from './whatsapp-typing.js';
import {partnerEnrollmentIntent,partnerOfferText} from './partner-offer.js';

const inputError=message=>Object.assign(new Error(message),{code:'DAY_WORK_INPUT',status:422});
const hash=v=>createHash('sha256').update(v).digest('hex');
const context=id=>({tenantId:'platform',kind:'payments',provider:'day-work-session',environment:'production',version:id});
const menu='Diárias em Piri\n1 · Encontrar vagas\n2 · Cadastrar / atualizar meu perfil\n3 · Publicar uma vaga (parceiros)\n4 · Minhas candidaturas\n5 · Minhas vagas e candidatos\n\nEnvie o número. /diarias sair encerra este atendimento.';
const numbered=choices=>Object.values(choices).map((v,i)=>`${i+1} · ${v}`).join('\n');
const choices=(raw,values)=>{const nums=raw.split(/[,;\s]+/).filter(Boolean);if(!nums.length||nums.some(n=>!/^\d+$/.test(n)||+n<1||+n>values.length))throw inputError('Envie os números das opções, separados por vírgula.');return [...new Set(nums.map(n=>values[+n-1]))];};
const answer=(raw,kind,values)=>{if(/^[\d,;\s]+$/.test(raw))return choices(raw,values);const parsed=parseDayWorkAnswer(raw,kind);if(!parsed||parsed.some(v=>!values.includes(v)))throw inputError('Não entendi essa opção. Pode escrever o nome ou enviar os números da lista.');return parsed;};
const weekdays=['Domingo','Segunda','Terça','Quarta','Quinta','Sexta','Sábado'];
const money=cents=>(cents/100).toLocaleString('pt-BR',{style:'currency',currency:'BRL'});
const dateLabel=d=>d.split('-').reverse().join('/');
const card=j=>`#${j.id} · ${j.businessName}\n${DAY_WORK_ROLES[j.role]} · ${dateLabel(j.date)} · ${j.startTime}–${j.endTime}\n${money(j.amountCents)} por pessoa · ${j.remaining} vaga(s)\n${DAY_WORK_AREAS[j.area]} · ${j.location}\n${j.description}`;
const preferencePrompt='O que você procura em Piri?\n1 · Só diárias\n2 · Só emprego fixo\n3 · Os dois\n\nHoje as vagas abertas aqui são de diária. Posso registrar seu interesse em emprego fixo também.';
const fixedOnly='Seu perfil está marcado só para emprego fixo. Hoje as vagas disponíveis aqui são de diária. Se quiser incluir diárias, envie PERFIL.';
const profilePrompts=[
 'Como você se chama?',
 'Quais funções você faz? Envie os números separados por vírgula.\n'+numbered(DAY_WORK_ROLES),
 'Em quais dias da semana você tem disponibilidade?\n'+weekdays.map((v,i)=>`${i+1} · ${v}`).join('\n'),
 'Quais turnos você aceita?\n'+numbered(DAY_WORK_SHIFTS),
 'Onde você pode trabalhar?\n'+numbered(DAY_WORK_AREAS),
 'Conte brevemente sua experiência e habilidades (até 500 caracteres).',
 'Para salvar, envie CONFIRMO se você tem 18 anos ou mais e autoriza compartilhar seu perfil e WhatsApp com cada empresa à qual se candidatar. O perfil não fica público. Você pode sair sem salvar com /diarias sair.',
];
const jobPrompts=[
 'Qual função você precisa?\n'+numbered(DAY_WORK_ROLES),
 'Para qual data? Envie DD/MM/AAAA (até os próximos 180 dias).',
 'Qual o horário de início e fim no mesmo dia? Ex.: 08:00 16:00.',
 'Em qual região?\n'+numbered(DAY_WORK_AREAS),
 'Qual o local e a referência para chegar? Informe somente o endereço do trabalho.',
 'Qual o valor total da diária, por pessoa? Ex.: 150,00.',
 'Quantas vagas? Envie um número de 1 a 20.',
 'Descreva as atividades e requisitos profissionais (até 700 caracteres).',
];
const safeText=(value,max)=>{const text=value.replace(/[\r\n\t]+/g,' ').trim();if(text.length<2||text.length>max||/[\x00-\x1f\x7f<>]/.test(text))throw inputError(`Envie um texto de 2 a ${max} caracteres.`);return text;};
const parseDate=text=>{let value=text;if(/^\d{2}\/\d{2}\/\d{4}$/.test(text))value=text.split('/').reverse().join('-');if(!/^20\d\d-\d\d-\d\d$/.test(value)||!Number.isFinite(Date.parse(value))||new Date(value).toISOString().slice(0,10)!==value)throw inputError('Envie uma data válida, como 20/12/2026.');return value;};

/** Receives only verified socket events. No HTTP endpoint accepts a claimed phone. */
export function createDayWorkWhatsApp({repository,vault,service,whatsapp,enabled=false,now=Date.now,waitImpl}={}){
 const queues=new Map();
 const read=async id=>{const row=await repository.getDayWorkSession(id);return row&&Date.parse(row.expiresAt)>now()?vault.open(row.sealed,context(id)):null;};
 const save=(id,state)=>repository.dayWorkTransaction({workerId:id},()=>({session:{id,expiresAt:new Date(now()+30*60000).toISOString(),sealed:vault.seal(state,context(id))},result:{ok:true}}));
 const manager=async phone=>{const m=await service.manager(phone);if(!m)throw inputError('A publicação é para parceiros com o número autorizado. Se já é parceiro, use a aba Diárias no painel ou peça a autorização deste WhatsApp. Para entrar na parceria, envie “Quero ser parceiro”. '+partnerOfferText());return m;};
 async function jobsReply(phone,state,all=false){
  let data;
  if(state.buffer?.length)data={jobs:state.buffer,nextCursor:state.cursor,hasProfile:state.hasProfile};
  else data=await service.findJobs({phone,cursor:state.cursor||'',...state.filters});
  if(data.permanentOnly)return fixedOnly;
  state.cursor=data.nextCursor;state.hasProfile=data.hasProfile;
  const selected=all||!data.hasProfile?data.jobs:data.jobs.filter(j=>j.compatible);
  if(!data.jobs.length&&!data.nextCursor)return 'Não encontrei diárias abertas nessa busca agora. Envie OUTRAS para limpar os filtros ou PERFIL para atualizar sua disponibilidade.';
  const rows=selected.slice(0,5);state.buffer=selected.slice(5);state.shown=rows.map(j=>j.id);
  const body=rows.map(j=>card(j)+(j.compatible?'\n✓ Compatível com seu perfil':'')).join('\n\n');
  return (body||(!data.hasProfile?'Cadastre seu perfil para filtrar as vagas. Envie PERFIL.':'Não encontrei vagas compatíveis nesta página.'))+'\n\n'+(body?'Para se candidatar, envie CANDIDATAR e o código da vaga.\n':'')+'OUTRAS mostra vagas fora dos seus filtros.'+(data.nextCursor||state.buffer.length?' MAIS carrega a próxima página.':'')+' PERFIL atualiza sua disponibilidade.';
 }
 const clearApplication=state=>{
   for(const key of ['pendingJob','offer','answers','challenge','pendingName'])delete state[key];
   state.draft={};
 };
 const profileSummary=p=>[p.name,workPreferences[p.preference||'daily'],p.roles.map(r=>DAY_WORK_ROLES[r]).join(', '),p.weekdays.map(d=>weekdays[d]).join(', '),
   p.shifts.map(s=>DAY_WORK_SHIFTS[s]).join(', '),p.areas.map(a=>DAY_WORK_AREAS[a]).join(', '),p.experience].join('\n');
 const ask=step=>step.text+(step.options?'\n'+step.options.join(' · '):'\nAté 180 caracteres, sem dados pessoais.');
 const reviewApplication=async(phone,state,job)=>{
   const {profile}=await service.ownProfile(phone);
   if(!profile?.active||!profile.document?.confirmedAt)throw inputError('Envie PERFIL para confirmar seu cadastro.');
   const rows=reviewInterview(job,state.answers);
   state.mode='apply';
   return 'Confira seu interesse em '+job.businessName+'\n'+card(job)+'\n\nSeu perfil\n'+profileSummary(profile)+
     (rows.length?'\n\nEntrevista\n'+rows.map(r=>r.question+'\n'+r.answer).join('\n\n')+'\n\nREFAZER reinicia a entrevista.':'')+
     '\n\nEnvie CONFIRMAR para compartilhar perfil, WhatsApp e respostas com '+job.businessName+'. A empresa escolhe quem chamar. Para sair sem enviar, digite CANCELAR.';
 };
 const begin=async(phone,state,job)=>{
   state.pendingJob=job.id;state.offer=job.offer;state.answers=[];
   const {profile}=await service.ownProfile(phone);
   if(profile?.active&&profile.preference==='permanent'){clearApplication(state);state.mode='menu';return fixedOnly;}
   if(!profile?.active||!profile.document?.confirmedAt){
     state.mode='profile';state.step=-1;state.draft={};
     return card(job)+'\n\nVamos confirmar seu perfil antes de registrar o interesse.\n'+preferencePrompt;
   }
   if(!job.interview)return reviewApplication(phone,state,job);
   state.mode='interview';
   return card(job)+'\n\nVou fazer algumas perguntas para '+job.businessName+'. Você confere tudo antes de enviar. Para desistir, digite CANCELAR.\n\n'+ask(interviewSteps(job)[0]);
 };
 const challenge=async(phone,state)=>{
   if(!await service.pageReady()){
     state.mode='verification';delete state.challenge;
     return 'O formulário privado ainda está indisponível. Guarde seu documento com você. Envie NOVO LINK para tentar de novo em até 30 minutos ou PERFIL para recomeçar.';
   }
   const {id,token}=await service.identity.issue(dayWorkerId(phone));
   state.mode='verification';state.challenge=id;
   return 'Confirme seu CPF ou CNPJ no formulário privado e volte com o código neste WhatsApp. Não envie o documento pelo chat.\nhttps://piritur.com.br/diarias/#validar='+token+'\nO link vale por 15 minutos. Se expirar, envie NOVO LINK.';
 };
 const completeProfile=async(phone,state,proof)=>{
   await service.saveProfile(phone,{...state.draft,adultConfirmed:true,shareOnApply:true},proof);
   if(state.draft.preference==='permanent'){
     clearApplication(state);state.mode='menu';state.buffer=[];
     return 'Perfil salvo. Nenhuma candidatura foi enviada. '+fixedOnly;
   }
   state.draft={};state.mode='menu';delete state.challenge;
   if(state.pendingJob){
     const {job}=await service.jobForCandidate(state.pendingJob);
     return 'Perfil salvo.\n\n'+await begin(phone,state,job);
   }
   state.mode='browse';state.cursor='';state.buffer=[];delete state.filters;state.showAll=false;
   return 'Perfil salvo.\n\n'+await jobsReply(phone,state);
 };
 const reviewJob=(state,phone)=>{
   const d=state.draft;
   const questions=d.interview?interviewSteps(d).slice(0,2).map(s=>s.text).concat(['A próxima pergunta depende da resposta sobre experiência.'],d.interview.questions):[];
   return 'Confira antes de publicar:\n'+card({...d,id:state.jobId,businessName:state.businessName,remaining:d.slots})+
     '\nContato para selecionados: +'+phone+'\n\n'+(questions.length?'Entrevista da PirIA\n'+questions.join('\n'):'Sem entrevista.')+
     '\n\nENTREVISTA ativa perguntas adaptadas à função. Para incluir até duas extras, envie PERGUNTAS seguido das perguntas separadas por |. Exemplo: PERGUNTAS Já fez reposição de estoque?\nSEM ENTREVISTA desativa.\nPUBLICAR confirma a vaga. CANCELAR descarta.';
 };
 async function turn(phone,event,state){
  const text=event.text.trim(),word=dayWorkFold(text),cmd=word.replace(/^\/diarias\s*/,''),m=cmd.match(/^(candidatar|retirar|candidatos|encerrar|cancelar vaga|escolher|recusar)\s+([a-z0-9_-]{1,128})(?:\s+(\d+))?$/);
  const filter=cmd.match(/^filtrar\s+([a-z0-9_-]{1,128})\s+(.{2,80}?)(?:\s+pagina\s+(\d+))?$/);
  const atMenu=['idle','menu','browse'].includes(state.mode),route=dayWorkRouteIntent(text);
  if(/^(?:meu perfil|ver meu perfil)(?: de diarista)?$/.test(cmd)){const {profile}=await service.ownProfile(phone);state.mode='menu';return profile?`Seu perfil · ${profile.active?'Ativo':'Pausado'}\n${profile.name}\nInteresse: ${workPreferences[profile.preference||'daily']}\nFunções: ${profile.roles.map(r=>DAY_WORK_ROLES[r]).join(', ')}\nDias: ${profile.weekdays.map(d=>weekdays[d]).join(', ')}\nTurnos: ${profile.shifts.map(s=>DAY_WORK_SHIFTS[s]).join(', ')}\nRegiões: ${profile.areas.map(a=>DAY_WORK_AREAS[a]).join(', ')}\n${profile.experience}\n\nEnvie PERFIL para atualizar ou VAGAS para encontrar oportunidades.`:'Você ainda não tem perfil. Envie PERFIL para cadastrar, uma etapa por vez.';}
  if(word==='/diarias'){state.mode='menu';clearApplication(state);return menu;}
  if(/^(sair|cancelar|parar)$/.test(cmd)){state.mode='idle';clearApplication(state);return 'Tudo bem, encerrei esta etapa. Envie /diarias para voltar.';}
  if(cmd==='pausar perfil'){await service.pauseProfile(phone);state.mode='idle';return 'Seu perfil foi pausado. As candidaturas já enviadas continuam na lista; use RETIRAR e o código para retirar uma delas.';}
  if(m||filter){const [,action,id,position]=m||[null,'candidatos',filter[1],filter[3]];
   if(action==='candidatar'){const {job}=await service.jobForCandidate(id);clearApplication(state);return begin(phone,state,job);}
   if(action==='retirar'){await service.withdraw(phone,id);state.mode='menu';return 'Candidatura retirada.\n\n'+menu;}
   const owner=await manager(phone),auth={managerId:owner.id};
   const page=await service.managerWorkspace(phone,'',id);let job=page.jobs.find(j=>j.id===id);
   // A direct operation may target a later page; ownership is checked in the transaction.
   if(action==='encerrar'||action==='cancelar vaga'){await service.jobAction(auth,owner.tenantId,id,{action:action==='encerrar'?'close':'cancel'});return 'Vaga #'+id+(action==='encerrar'?' encerrada.':' cancelada.');}
   if(!job)throw inputError('Abra MINHAS VAGAS e avance com MAIS VAGAS para localizar a vaga nesta lista.');
   if(action==='candidatos'){
    const page=Number(position||1);if(!Number.isInteger(page)||page<1||page>100)throw inputError('Informe uma página de candidatos válida.');
    const term=filter?.[2]||'';
    if(term&&privateData(term))throw inputError('Use só um horário, experiência ou uma habilidade profissional para filtrar.');
    const all=job.applications.map((app,index)=>({app,number:index+1})).filter(({app})=>{
      if(!term)return true;
      const entries=app.profile?.interview||[];
      if(/^(?:disponiveis|horario completo|parcial|com experiencia|sem experiencia)$/.test(term)){
        const practice=term.endsWith('experiencia');
        const wanted=term==='parcial'?'Parcial':term==='sem experiencia'?'Não':'Sim';
        return entries.some(r=>r.key===(practice?'practice':'available')&&r.answer===wanted);
      }
      return entries.some(r=>dayWorkFold(r.answer).includes(term));
    });
    const size=job.hasInterview?1:5,offset=(page-1)*size,rows=all.slice(offset,offset+size);
    const body=rows.map(({app:a,number})=>number+' · '+(a.profile?.name||'Candidatura retirada')+' · '+
      ({pending:'Em análise',selected:'Escolhido',declined:'Não selecionado',withdrawn:'Retirada'})[a.status]+'\n'+
      (a.profile?.experience||'')+(a.profile?.interview?'\n'+a.profile.interview.map(r=>r.question+' '+r.answer).join('\n'):'')).join('\n\n');
    return job.businessName+' · '+DAY_WORK_ROLES[job.role]+' · '+all.length+' candidatura(s)'+(term?' no filtro “'+term+'”':'')+'\n\n'+
      (body||'Nenhuma candidatura nesta página.')+
      (job.hasInterview?'\n\nUse FILTRAR '+id+' seguido de DISPONÍVEIS, PARCIAL, COM EXPERIÊNCIA, SEM EXPERIÊNCIA ou uma habilidade.':'')+
      (body?'\nPara decidir, envie ESCOLHER '+id+' ou RECUSAR '+id+' seguido do número da pessoa.':'')+
      (all.length>offset+size?'\nPróxima página: '+(term?'FILTRAR '+id+' '+term+' PAGINA ':'CANDIDATOS '+id+' ')+(page+1):'');
   }
   const candidate=job.applications[Number(position)-1];if(!candidate)throw inputError('Informe o número de um candidato desta vaga.');
   await service.jobAction(auth,owner.tenantId,id,{action:action==='escolher'?'select':'decline',applicationId:candidate.id,expectedRevision:job.revision});
   return action==='escolher'?`${candidate.profile.name} foi escolhido. Combine os detalhes diretamente: https://wa.me/${candidate.phone}\nA escolha não confirma a presença do profissional.`:'Candidatura recusada.';
  }
  if(cmd==='novo link'&&state.mode!=='verification')return 'Envie PERFIL para começar uma nova confirmação neste WhatsApp.';
  if(state.mode==='verification'){
    if(cmd==='novo link')return challenge(phone,state);
    const match=cmd.match(/^validar ([a-f0-9]{20})$/);
    if(!match)return 'Use o formulário privado e envie o código pelo botão de retorno. Para recomeçar, envie NOVO LINK.';
    return completeProfile(phone,state,{id:state.challenge,code:match[1]});
  }
  if(/^validar\b/.test(cmd))return 'Não encontrei uma confirmação ativa neste WhatsApp. Envie PERFIL no número usado no cadastro.';
  if(state.mode==='interview'||state.mode==='apply'&&cmd==='refazer'){
    const {job}=await service.jobForCandidate(state.pendingJob);
    if(job.offer!==state.offer||cmd==='refazer')return (job.offer!==state.offer?'A vaga mudou. Confira as novas condições.\n':'')+await begin(phone,state,job);
    const current=interviewSteps(job,state.answers)[state.answers.length];
    if(!current)return reviewApplication(phone,state,job);
    const value=interviewAnswer(current,text);
    state.answers.push(value);
    const next=interviewSteps(job,state.answers)[state.answers.length];
    return next?ask(next):reviewApplication(phone,state,job);
  }
  if(state.mode==='apply'){
   if(!['confirmar','sim','pode enviar','confirmo'].includes(cmd))return 'Envie CONFIRMAR para enviar sua candidatura ou /diarias sair para cancelar.';
   const result=await service.apply(phone,state.pendingJob,{offer:state.offer,answers:state.answers});state.mode='menu';clearApplication(state);
   return result.duplicate?'Essa candidatura já está registrada. Consulte MINHAS CANDIDATURAS.':`Candidatura enviada para ${result.businessName}. O parceiro escolhe e combina diretamente com você. Veja o andamento em MINHAS CANDIDATURAS.`;
  }
  if(cmd==='perfil'||atMenu&&cmd==='2'||route==='worker'&&atMenu){state.mode='profile';state.step=-1;state.draft={};return 'Vamos montar seu perfil, uma etapa por vez.\n\n'+preferencePrompt;}
  if(cmd==='publicar'&&state.mode!=='job'||atMenu&&cmd==='3'||route==='employer'&&atMenu){const owner=await manager(phone);
   try{state.businessName=(await service.employerInfo(owner)).businessName;}
   catch(e){if(e.code==='DAY_WORK_PARTNERSHIP_REQUIRED')return e.message+' Envie “Quero ser parceiro” para começar. '+partnerOfferText();throw e;}
   clearApplication(state);state.mode='job';state.step=0;state.tenantId=owner.tenantId;state.jobId=hash('day-job:'+phone+':'+event.id).slice(0,16);state.draft={contactPhone:phone};return 'Vamos abrir uma vaga para '+state.businessName+' por etapas.\n\n'+jobPrompts[0];}
  if(cmd==='minhas candidaturas'||cmd==='mais candidaturas'||atMenu&&cmd==='4'){
   const page=await service.applications(phone,cmd==='mais candidaturas'?state.appCursor||'':'');state.mode='menu';state.appCursor=page.nextCursor;
   return (page.jobs.map(j=>`#${j.id} · ${j.businessName}\n${dateLabel(j.date)} · ${DAY_WORK_ROLES[j.role]}\n${({pending:'Em análise',selected:'Você foi escolhido',declined:'Não selecionado',withdrawn:'Retirada'})[j.applicationStatus]}${j.status==='cancelled'?' · Vaga cancelada':''}${j.contactPhone?'\nCombine diretamente: https://wa.me/'+j.contactPhone:''}`).join('\n\n')||'Você ainda não enviou candidaturas. Envie VAGAS para começar.')+(page.nextCursor?'\nMAIS CANDIDATURAS · próxima página':'');
  }
  if(cmd==='minhas vagas'||atMenu&&cmd==='5'||cmd==='mais vagas'){
   await manager(phone);const page=await service.managerWorkspace(phone,cmd==='mais vagas'?state.managerCursor||'':'');state.managerCursor=page.nextCursor;state.managerJobs=page.jobs.map(j=>j.id);state.mode='menu';
   return (page.jobs.map(j=>`#${j.id} · ${DAY_WORK_ROLES[j.role]} · ${dateLabel(j.date)}\n${j.status} · ${j.applications.length} candidatura(s)`).join('\n\n')||'Você ainda não tem vagas nesta página.')+'\n\nCANDIDATOS código · ver interessados\nENCERRAR código · parar candidaturas\nCANCELAR VAGA código · cancelar a oportunidade'+(page.nextCursor?'\nMAIS VAGAS · próxima página':'');
  }
  if(['vagas','outras','mais'].includes(cmd)||atMenu&&cmd==='1'||route==='jobs'&&atMenu){
   state.mode='browse';
   if(cmd!=='mais'){
    state.cursor='';state.buffer=[];state.filters=workFilters(text);
    state.showAll=cmd==='outras'||!!Object.keys(state.filters).length;
   }
   return jobsReply(phone,state,state.showAll===true);
  }
  if(state.mode==='profile'){
   const draft=state.draft;
   switch(state.step){
    case -1:
     draft.preference=workPreference(text);
     if(!draft.preference)return 'Pode responder com 1, 2 ou 3.\n\n'+preferencePrompt;
     if(draft.preference==='permanent')delete state.pendingJob;
     break;
    case 0:draft.name=safeText(text,100);break;
    case 1:draft.roles=answer(text,'roles',Object.keys(DAY_WORK_ROLES));break;
    case 2:draft.weekdays=answer(text,'weekdays',[0,1,2,3,4,5,6]);break;
    case 3:draft.shifts=answer(text,'shifts',Object.keys(DAY_WORK_SHIFTS));break;
    case 4:draft.areas=answer(text,'areas',Object.keys(DAY_WORK_AREAS));break;
    case 5:draft.experience=safeText(text,500);break;
    case 6:
     if(cmd==='refazer'){state.draft={};state.step=-1;return preferencePrompt;}
     if(cmd!=='confirmo')return profilePrompts[6];
     if((await service.ownProfile(phone)).profile?.document?.confirmedAt)return completeProfile(phone,state);
     return challenge(phone,state);
   }
   state.step++;
   if(state.step===6)return 'Confira seu perfil de trabalho\n'+profileSummary(draft)+'\n\nPara corrigir, envie REFAZER. '+profilePrompts[6];
   const prompt=state.step===5?'Em '+draft.roles.map(r=>DAY_WORK_ROLES[r]).join(' e ')+', quais tarefas você já fez ou gostaria de aprender? Pode ser sua primeira oportunidade. Escreva até 500 caracteres, sem contatos nem documentos.':profilePrompts[state.step];
   return 'Perfil · etapa '+(state.step+2)+' de 8\n\n'+prompt;
  }
  if(state.mode==='job'){
   const draft=state.draft;
   switch(state.step){
    case 0:draft.role=answer(text,'roles',Object.keys(DAY_WORK_ROLES))[0];break;
    case 1:draft.date=parseDate(text);if(draft.date<dayWorkToday(now())||Date.parse(draft.date)>now()+181*86400000)throw inputError('Escolha uma data futura até os próximos 180 dias.');break;
    case 2:{const times=text.match(/\b\d{2}:\d{2}\b/g);if(times?.length!==2||times.some(t=>+t.slice(0,2)>23||+t.slice(3)>59)||times[1]<=times[0])throw inputError('Use início e fim no mesmo dia: 08:00 16:00.');[draft.startTime,draft.endTime]=times;const minutes=t=>+t.slice(0,2)*60+ +t.slice(3);if(minutes(times[1])-minutes(times[0])>960)throw inputError('Informe um turno de até 16 horas.');draft.shift=minutes(times[1])-minutes(times[0])>360?'integral':+times[0].slice(0,2)<12?'manha':+times[0].slice(0,2)<18?'tarde':'noite';break;}
    case 3:draft.area=answer(text,'areas',Object.keys(DAY_WORK_AREAS))[0];break;
    case 4:draft.location=safeText(text,160);break;
    case 5:{const value=text.replace(/^r\$\s*/i,'');if(!/^\d{1,5}(?:[,.]\d{1,2})?$/.test(value))throw inputError('Informe somente o valor, como 150,00.');draft.amountCents=Math.round(Number(value.replace(',','.'))*100);if(draft.amountCents<100||draft.amountCents>1000000)throw inputError('Confira o valor da diária.');break;}
    case 6:if(!/^\d{1,2}$/.test(text)||+text<1||+text>20)throw inputError('Informe de 1 a 20 vagas.');draft.slots=+text;break;
    case 7:draft.description=safeText(text,700);break;
    case 8:
     if(cmd==='sem entrevista')draft.interview=null;
     if(cmd==='entrevista')draft.interview=interviewConfig({mode:'auto',questions:[]});
     if(/^perguntas?\s+/.test(cmd))draft.interview=interviewConfig({mode:'auto',questions:text.replace(/^perguntas?\s+/i,'').split('|').map(s=>s.trim())});
     if(cmd!=='publicar')return reviewJob(state,phone);
     {const owner=await manager(phone);if(owner.tenantId!==state.tenantId)throw inputError('Seu vínculo de empresa mudou. Reinicie em /diarias.');await service.saveJob({managerId:owner.id},owner.tenantId,draft,{id:state.jobId});state.mode='menu';state.draft={};return 'Vaga publicada. Os diaristas podem encontrar e se candidatar pela PirIA. Envie MINHAS VAGAS para acompanhar os candidatos.';}
   }
   state.step++;
   if(state.step===8)return reviewJob(state,phone);
   return `Vaga · etapa ${state.step+1} de 9\n\n`+jobPrompts[state.step];
  }
  state.mode='menu';return menu;
 }
 return {
  async receive(event){
   if(!enabled||!event||event.fromMe||event.jid?.endsWith('@g.us')||typeof event.text!=='string'||!event.text.trim()||event.text.length>2000||typeof event.id!=='string'||!event.id||event.id.length>200)return {handled:false};
   let phone;try{phone=partnerPhone(event.phone);}catch{return {handled:false};}
   const id=dayWorkerId(phone),saved=await read(id),word=dayWorkFold(event.text);
   if(partnerEnrollmentIntent(event.text)){if(saved)await save(id,{...saved,mode:'idle',draft:{}});return {handled:false};}
   const command=word==='novo link'||/^validar\b/.test(word)||/^(?:filtrar|candidatar|retirar|candidatos|encerrar|cancelar vaga|escolher|recusar)\s+[a-z0-9_-]+/.test(word);
   if(!dayWorkIntent(event.text)&&!command&&!saved?.mode?.match(/^(?:profile|job|apply|interview|verification|menu|browse)$/))return {handled:false};
   // A menu does not trap ordinary tourism conversations.
   if(saved&&['menu','browse'].includes(saved.mode)&&!dayWorkIntent(event.text)&&!command&&!/^(?:[1-5]|perfil|meu perfil|ver meu perfil|publicar|confirmar|vagas|outras|mais|mais vagas|mais candidaturas|minhas vagas|minhas candidaturas)$/.test(word)){await save(id,{...saved,mode:'idle',draft:{}});return {handled:false};}
   if(saved&&/\b(?:quero reservar|onde ficar|onde comer|visitar cachoeira)\b/.test(word)&&!dayWorkIntent(event.text)){await save(id,{...saved,mode:'idle',draft:{}});return {handled:false};}
   if(queues.size>=100&&!queues.has(id))return {handled:true};
   const previous=queues.get(id)||Promise.resolve();
   const work=previous.catch(()=>{}).then(async()=>{
    const state=await read(id)||{mode:'menu',draft:{},events:[]},eventId=hash(event.id);
    if(state.events?.includes(eventId))return {handled:true,duplicate:true};
    let reply;try{reply=['profile','job','interview','verification'].includes(state.mode)&&!command&&privateData(event.text)?'Não envie documentos nem contatos no chat. Responda só à pergunta anterior.':await turn(phone,event,state);}catch(error){reply=Number.isInteger(error.status)&&error.status>=400&&error.status<500?error.message:'Não consegui consultar as diárias agora. Tente novamente em instantes.';}
    state.events=[...(state.events||[]),eventId].slice(-32);await save(id,state);
    const typing=createWhatsAppTyping({typing:payload=>whatsapp.typing?.({phone,...payload}),waitImpl});
    try{await typing.start();await typing.complete(reply);await whatsapp.sendText({phone,text:reply,idempotencyKey:'day-work-'+hash(phone+':'+event.id)});}finally{await typing.stop();}
    return {handled:true};
   });queues.set(id,work);try{return await work;}finally{if(queues.get(id)===work)queues.delete(id);}
  },
 };
}
