import {dayWorkIdentity} from './day-work-identity.js';
import {workPreferences} from './day-work-language.js';
import {interviewConfig,offerId,reviewInterview,privateData} from './day-work-interview.js';
import {createHash, randomUUID} from 'node:crypto';
import {assertId, failure, requireTenantRole, resolveActor, requireSuperadmin} from './policy.js';
import {commercialAccess, commercialDate} from './commercial-access.js';
import {partnerPhone, partnerPhoneId} from './partner-management.js';

export const DAY_WORK_ROLES = Object.freeze({limpeza:'Limpeza',camareira:'Camareira / arrumação',cozinha:'Cozinha',garcom:'Garçom / atendimento',recepcao:'Recepção',jardinagem:'Jardinagem',manutencao:'Manutenção',eventos:'Apoio a eventos',gerais:'Serviços gerais'});
export const DAY_WORK_SHIFTS = Object.freeze({manha:'Manhã',tarde:'Tarde',noite:'Noite',integral:'Integral'});
export const DAY_WORK_AREAS = Object.freeze({centro:'Centro',urbana:'Outros bairros',rural:'Zona rural'});
export const dayWorkFold = value => String(value||'').normalize('NFD').replace(/\p{Diacritic}/gu,'').toLowerCase().trim();
const hash = value => createHash('sha256').update(value).digest('hex');
export const dayWorkerId = phone => hash('piria-day-worker:'+partnerPhone(phone));
const invalid = message => failure(message,'DAY_WORK_INVALID',422);
const required = (raw,max,label) => {if(typeof raw==='string')raw=raw.replace(/[\r\n\t]+/g,' ');if(typeof raw!=='string'||!raw.trim()||raw.length>max||/[\x00-\x1f\x7f<>]/.test(raw))throw invalid('Confira '+label+'.');return raw.trim();};
const fields = (raw,allowed) => {if(!raw||typeof raw!=='object'||Array.isArray(raw)||Object.keys(raw).some(k=>!allowed.includes(k)))throw invalid('Envie somente os campos do formulário.');};
const list = (raw,choices,label) => {if(!Array.isArray(raw)||!raw.length||raw.length>choices.length||new Set(raw).size!==raw.length||raw.some(v=>!choices.includes(v)))throw invalid('Escolha '+label+'.');return [...raw];};
export const dayWorkToday = now => new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(now));
const phoneContext = id => ({tenantId:'platform',kind:'payments',provider:'day-work',environment:'production',version:id});
const entitled = (c,now) => c.tenant?.status==='active' && !!commercialAccess({...c.crm,subscription:c.subscription},now).visibleUntil;
const startsAt = job => Date.parse(job.date+'T'+job.startTime+':00-03:00');
export const dayWorkOpen = (job,now) => job?.status==='open' && startsAt(job)>now;
const shiftFor = start => +start.slice(0,2)<12?'manha':+start.slice(0,2)<18?'tarde':'noite';
const publicJob = job => Object.fromEntries(['id','tenantId','businessName','role','date','startTime','endTime','shift','area','location','amountCents','slots','description','status','createdAt'].map(k=>[k,job[k]]).concat([['hasInterview',!!job.interview],['remaining',Math.max(0,job.slots-job.applications.filter(a=>a.status==='selected').length)]]));
export function dayWorkMatches(job,profile) {
  if(!profile?.active||profile.preference==='permanent')return {compatible:false,reasons:[]};
  const weekday=new Date(job.date+'T12:00:00-03:00').getUTCDay();
  const reasons=[];
  if(profile.roles.includes(job.role))reasons.push('Função do seu perfil');
  if(profile.weekdays.includes(weekday))reasons.push('Dia disponível');
  if(profile.shifts.includes(job.shift)||profile.shifts.includes('integral'))reasons.push('Horário compatível');
  if(profile.areas.includes(job.area))reasons.push('Região escolhida');
  return {compatible:reasons.length===4,reasons};
}
export function validateDayWorkJob(raw,now) {
  fields(raw,['role','date','startTime','endTime','shift','area','location','amountCents','slots','description','contactPhone','interview']);
  if([raw.description,raw.location].some(value=>typeof value==='string'&&privateData(value)))throw invalid('Retire contatos e documentos dos campos públicos.');
  if(!Object.hasOwn(DAY_WORK_ROLES,raw.role)||!Object.hasOwn(DAY_WORK_AREAS,raw.area)||!Object.hasOwn(DAY_WORK_SHIFTS,raw.shift))throw invalid('Escolha a função, a região e o turno.');
  if(!commercialDate(raw.date)||raw.date<dayWorkToday(now)||Date.parse(raw.date)>now+181*86400000)throw invalid('Escolha uma data de hoje até os próximos 180 dias.');
  if(!/^\d\d:\d\d$/.test(raw.startTime)||!/^\d\d:\d\d$/.test(raw.endTime)||[raw.startTime,raw.endTime].some(t=>+t.slice(0,2)>23||+t.slice(3)>59)||raw.endTime<=raw.startTime)throw invalid('Informe início e fim no mesmo dia, como 08:00 e 16:00.');
  const duration=(+raw.endTime.slice(0,2)*60 + +raw.endTime.slice(3))-(+raw.startTime.slice(0,2)*60 + +raw.startTime.slice(3));
  if(duration>960||startsAt(raw)<=now)throw invalid('Confira o horário futuro da diária (até 16 horas).');
  const expected=duration>360?'integral':shiftFor(raw.startTime);
  if(raw.shift!==expected)throw invalid('O turno não corresponde ao horário. Use '+DAY_WORK_SHIFTS[expected]+'.');
  if(!Number.isSafeInteger(raw.amountCents)||raw.amountCents<100||raw.amountCents>1000000||!Number.isInteger(raw.slots)||raw.slots<1||raw.slots>20)throw invalid('Informe o valor por pessoa e de 1 a 20 vagas.');
  return {interview:interviewConfig(raw.interview),role:raw.role,date:raw.date,startTime:raw.startTime,endTime:raw.endTime,shift:raw.shift,area:raw.area,location:required(raw.location,160,'o local'),amountCents:raw.amountCents,slots:raw.slots,description:required(raw.description,700,'as atividades e requisitos'),contactPhone:partnerPhone(raw.contactPhone)};
}
export function validateDayWorker(raw) {
  fields(raw,['name','roles','weekdays','shifts','areas','experience','adultConfirmed','shareOnApply','preference']);
  if(raw.preference!==undefined&&(typeof raw.preference!=='string'||!Object.hasOwn(workPreferences,raw.preference)))throw invalid('Escolha diárias, emprego fixo ou as duas opções.');
  if([raw.name,raw.experience].some(value=>typeof value==='string'&&privateData(value)))throw invalid('Retire contatos e documentos do perfil.');
  if(raw.adultConfirmed!==true||raw.shareOnApply!==true)throw invalid('Confirme que tem 18 anos ou mais e autorize compartilhar o perfil e WhatsApp somente nas suas candidaturas.');
  return {preference:raw.preference??'daily',name:required(raw.name,100,'seu nome'),roles:list(raw.roles,Object.keys(DAY_WORK_ROLES),'as funções'),weekdays:list(raw.weekdays,[0,1,2,3,4,5,6],'os dias disponíveis'),shifts:list(raw.shifts,Object.keys(DAY_WORK_SHIFTS),'os turnos'),areas:list(raw.areas,Object.keys(DAY_WORK_AREAS),'as regiões'),experience:required(raw.experience,500,'sua experiência'),adultConfirmed:true,shareOnApply:true};
}

export function createDayWorkService({repository,vault,now=Date.now,pageReady=async()=>true}) {
  const at=()=>new Date(now()).toISOString();
  function authorize(c,{actorUid,managerId},commercial=false) {
    if(actorUid){if(c.user?.status!=='active')throw failure('Acesso não autorizado.','access_denied',403);requireTenantRole(c.user,c.tenant,['admin','operator']);}
    else if(!managerId||!c.manager?.active||c.manager.tenantId!==c.tenant?.id)throw failure('Seu número precisa ser autorizado para esta empresa no painel.','DAY_WORK_PARTNER_REQUIRED',403);
    if(c.tenant?.status!=='active')throw failure('Empresa suspensa.','tenant_suspended',403);
    if(commercial&&!entitled(c,now()))throw failure('A publicação exige parceria paga ou teste de 15 dias ativo.','DAY_WORK_PARTNERSHIP_REQUIRED',403);
    if(commercial&&!c.crm?.sealedDocument)throw failure('Antes de publicar, confirme o CPF ou CNPJ no cadastro da empresa pelo painel.','DAY_WORK_COMPANY_DOCUMENT',409);
    if(commercial&&c.tenant.businessProfile?.status!=='published')throw failure('Revise e publique a ficha da empresa antes de abrir vagas.','DAY_WORK_PROFILE_NOT_PUBLISHED',409);
    if(c.job&&c.job.tenantId!==c.tenant.id)throw failure('Vaga de outra empresa.','tenant_access_denied',403);
  }
  const inputFor = auth => auth.actorUid?{actorUid:assertId(auth.actorUid)}:{managerId:assertId(auth.managerId)};
  const canList = async(actor,tid) => {const user=await resolveActor(repository,actor);if(!tid){requireSuperadmin(user);return;}requireTenantRole(user,await repository.getTenant(assertId(tid)),['admin','operator']);};
  const identity=dayWorkIdentity({repository,vault,now});
  const candidate=(job,a)=>({id:a.id,status:a.status,appliedAt:a.appliedAt,...(a.snapshot?{
    profile:{...a.snapshot,...(a.answers?{interview:reviewInterview(job,a.answers)}:{})},
    phone:vault.open(a.sealedPhone,phoneContext(a.id)).phone,
  }:{})});
  const service={
    identity,pageReady,
    async employerInfo(manager){
      return repository.dayWorkTransaction({managerId:manager.id,tenantId:manager.tenantId},c=>{
        authorize(c,{managerId:manager.id},true);
        return {result:{businessName:c.tenant.businessProfile.businessName||c.tenant.name}};
      });
    },
    async ownProfile(phone){const row=await repository.getDayWorkProfile(dayWorkerId(phone));if(!row)return {profile:null};const {sealedPhone,adultConfirmed,shareOnApply,id,...profile}=row;return {profile};},
    async profilesAdmin(actor,query={}){requireSuperadmin(await resolveActor(repository,actor));const page=await repository.listDayWorkProfiles({cursor:query.cursor||'',limit:30});return {...page,profiles:page.profiles.map(row=>{const {sealedPhone,adultConfirmed,shareOnApply,...profile}=row;const phone=vault.open(sealedPhone,phoneContext(row.id)).phone;return {...profile,phoneMasked:'+55 '+phone.slice(2,4)+' *****-'+phone.slice(-4)};})};},
    async readiness(actor,tid){
      await canList(actor,tid);
      const [tenant,crm,subscription]=await Promise.all([
        repository.getTenant(tid),repository.getTenantCrm(tid),repository.getPlatformSubscription(tid)
      ]);
      const access=commercialAccess({...crm,subscription},now());
      return {active:tenant?.status==='active',partnership:!!access.visibleUntil,
        trialEndsAt:access.state==='trial'?access.visibleUntil:null,
        document:!!crm?.sealedDocument,published:tenant?.businessProfile?.status==='published'};
    },
    async workspace(actor,tid,query={}) {
      await canList(actor,tid);
      const result=await repository.listDayWorkJobs({...(tid?{tenantId:tid}:{}),cursor:query.cursor||'',limit:30});
      const rows=[];
      for(const job of result.jobs){const applications=job.applications.map(a=>candidate(job,a));rows.push({...publicJob(job),revision:job.revision,applications,expired:startsAt(job)<=now()});}
      return {jobs:rows,nextCursor:result.nextCursor,roles:DAY_WORK_ROLES,shifts:DAY_WORK_SHIFTS,areas:DAY_WORK_AREAS};
    },
    async saveJob(auth,tid,raw,{id=randomUUID(),expectedRevision}={}) {
      const data=validateDayWorkJob(raw,now()),input={...inputFor(auth),tenantId:assertId(tid),jobId:assertId(id)};
      return repository.dayWorkTransaction(input,c=>{
        authorize(c,auth,true);
        if(c.job){if(expectedRevision!==c.job.revision)throw failure('A vaga mudou. Atualize antes de editar.','DAY_WORK_CONFLICT',409);if(c.job.applications.length)throw failure('Esta vaga já recebeu candidaturas. Encerre e abra outra para alterar os termos.','DAY_WORK_HAS_APPLICANTS',409);}
        const {contactPhone,...terms}=data;
        const job={id,tenantId:tid,businessName:c.tenant.businessProfile?.businessName||c.tenant.name,...terms,sealedContact:vault.seal({phone:contactPhone},phoneContext(id)),status:'open',applications:[],applicantIds:[],revision:randomUUID(),createdAt:c.job?.createdAt||at(),updatedAt:at()};
        return {job,result:{job:publicJob(job)}};
      });
    },
    async jobAction(auth,tid,id,raw) {
      fields(raw,['action','applicationId','expectedRevision']);
      if(!['select','decline','close','cancel'].includes(raw.action))throw invalid('Escolha uma ação válida.');
      return repository.dayWorkTransaction({...inputFor(auth),tenantId:assertId(tid),jobId:assertId(id)},c=>{
        authorize(c,auth,raw.action==='select');const old=c.job;
        if(!old)throw failure('Vaga não encontrada.','DAY_WORK_NOT_FOUND',404);
        if(raw.expectedRevision&&raw.expectedRevision!==old.revision)throw failure('A lista mudou. Atualize antes de decidir.','DAY_WORK_CONFLICT',409);
        let job={...old,applications:old.applications.map(a=>({...a})),revision:randomUUID(),updatedAt:at()};
        if(['select','decline'].includes(raw.action)){
          if(!['open','full'].includes(job.status)||startsAt(job)<=now())throw failure('Esta vaga não está mais aberta.','DAY_WORK_CLOSED',409);
          const app=job.applications.find(a=>a.id===raw.applicationId);if(!app)throw failure('Candidatura não encontrada.','DAY_WORK_NOT_FOUND',404);
          if(app.status!=='pending')throw failure('Essa candidatura já foi decidida ou retirada.','DAY_WORK_APPLICATION_DECIDED',409);
          if(raw.action==='select'&&job.applications.filter(a=>a.status==='selected').length>=job.slots)throw failure('Todas as vagas já foram preenchidas.','DAY_WORK_FULL',409);
          app.status=raw.action==='select'?'selected':'declined';app.decidedAt=at();
          if(job.applications.filter(a=>a.status==='selected').length>=job.slots)job.status='full';
        }else job.status=raw.action==='cancel'?'cancelled':'closed';
        return {job,result:{job:publicJob(job)}};
      });
    },
    async saveProfile(phone,raw,proof){
      const id=dayWorkerId(phone),data=validateDayWorker(raw);
      const document=proof?await identity.redeem(id,proof.id,proof.code):null;
      return repository.dayWorkTransaction({workerId:id},c=>{
        const confirmed=document||c.profile?.document;
        if(!confirmed?.confirmedAt)throw failure('Confirme seu documento pelo link enviado pela PirIA.','DAY_WORK_DOCUMENT_REQUIRED',409);
        const profile={id,...data,document:confirmed,active:true,sealedPhone:vault.seal({phone:partnerPhone(phone)},phoneContext(id)),createdAt:c.profile?.createdAt||at(),updatedAt:at()};
        return {profile,result:{profile:{...data,active:true}}};
      });
    },
    async pauseProfile(phone){return repository.dayWorkTransaction({workerId:dayWorkerId(phone)},c=>({...(c.profile?{profile:{...c.profile,active:false,updatedAt:at()}}:{}),result:{paused:true}}));},
    async findJobs({phone,cursor='',role,area,partner}={}){
      if(partner)assertId(partner);
      if(role&&!Object.hasOwn(DAY_WORK_ROLES,role)||area&&!Object.hasOwn(DAY_WORK_AREAS,area))throw invalid('Filtro inválido.');
      const profile=phone?await repository.getDayWorkProfile(dayWorkerId(phone)):null;
      if(profile?.active&&profile.preference==='permanent')return {jobs:[],hasProfile:true,permanentOnly:true,nextCursor:null};
      const access=new Map((await repository.listPublicCommercialAccess()).map(c=>[c.tenantId,c]));
      const jobs=[];
      let page,scans=0;
      do {
        page=await repository.listDayWorkJobs({open:true,cursor,limit:30});
        for(const job of page.jobs){
          if(!dayWorkOpen(job,now())||!commercialAccess(access.get(job.tenantId),now()).visibleUntil||
            partner&&job.tenantId!==partner||role&&job.role!==role||area&&job.area!==area)continue;
          jobs.push({...publicJob(job),...dayWorkMatches(job,profile)});
        }
        cursor=page.nextCursor;
      }while(!jobs.length&&cursor&&++scans<5);
      jobs.sort((a,b)=>Number(b.compatible)-Number(a.compatible)||a.date.localeCompare(b.date)||a.startTime.localeCompare(b.startTime)||a.id.localeCompare(b.id));
      return {jobs,nextCursor:page.nextCursor,hasProfile:profile?.active===true};
    },
    async apply(phone,jobId,{answers=[],offer}={}){
      const workerId=dayWorkerId(phone);
      return repository.dayWorkTransaction({workerId,jobId:assertId(jobId)},c=>{
        if(!c.profile?.active||!c.profile.document?.confirmedAt||c.profile.shareOnApply!==true)throw failure('Cadastre seu perfil antes de se candidatar.','DAY_WORK_PROFILE_REQUIRED',409);
        if(c.profile.preference==='permanent')throw failure('Seu perfil está só para emprego fixo. Envie PERFIL para incluir diárias.','DAY_WORK_PREFERENCE',409);
        if(!entitled(c,now())||c.tenant?.businessProfile?.status!=='published'||!dayWorkOpen(c.job,now()))throw failure('Essa vaga já encerrou ou não está disponível.','DAY_WORK_CLOSED',409);
        const previous=c.job.applications.find(a=>a.id===workerId);
        if(previous)return {result:{duplicate:true,status:previous.status}};
        if((offer||c.job.interview)&&offer!==offerId(c.job))throw failure('A vaga mudou. Confira os dados e reinicie a candidatura.','DAY_WORK_TERMS_CHANGED',409);
        reviewInterview(c.job,answers);
        if(c.job.applications.length>=100)throw failure('A vaga atingiu o limite de candidaturas.','DAY_WORK_APPLICATION_LIMIT',409);
        const {name,roles,weekdays,shifts,areas,experience}=c.profile;
        const app={id:workerId,status:'pending',...(answers.length?{answers:[...answers]}:{}),snapshot:{name,roles,weekdays,shifts,areas,experience,preference:c.profile.preference||'daily'},sealedPhone:c.profile.sealedPhone,appliedAt:at()};
        const job={...c.job,applications:[...c.job.applications,app],applicantIds:[...c.job.applicantIds,workerId],revision:randomUUID(),updatedAt:at()};
        return {job,result:{applied:true,businessName:job.businessName}};
      });
    },
    async jobForCandidate(id){return repository.dayWorkTransaction({jobId:assertId(id)},c=>{if(!entitled(c,now())||c.tenant?.businessProfile?.status!=='published'||!dayWorkOpen(c.job,now()))throw failure('Essa vaga já encerrou ou não está disponível.','DAY_WORK_CLOSED',409);return {result:{job:{...publicJob(c.job),interview:c.job.interview||null,offer:offerId(c.job)}}};});},
    async applications(phone,cursor=''){
      const id=dayWorkerId(phone),page=await repository.listDayWorkJobs({workerId:id,cursor,limit:30});
      return {jobs:page.jobs.map(job=>{const app=job.applications.find(a=>a.id===id);return {...publicJob(job),applicationStatus:app.status,...(app.status==='selected'&&job.status!=='cancelled'?{contactPhone:vault.open(job.sealedContact,phoneContext(job.id)).phone}:{})};}),nextCursor:page.nextCursor};
    },
    async withdraw(phone,jobId){const workerId=dayWorkerId(phone);return repository.dayWorkTransaction({workerId,jobId:assertId(jobId)},c=>{if(!c.job)throw failure('Vaga não encontrada.','DAY_WORK_NOT_FOUND',404);const app=c.job.applications.find(a=>a.id===workerId);if(!app)throw failure('Candidatura não encontrada.','DAY_WORK_NOT_FOUND',404);const applications=c.job.applications.map(a=>a.id===workerId?{id:workerId,status:'withdrawn',snapshot:null,appliedAt:a.appliedAt,withdrawnAt:at()}:a);const job={...c.job,applications,status:c.job.status==='full'&&app.status==='selected'?'open':c.job.status,revision:randomUUID(),updatedAt:at()};return {job,result:{withdrawn:true}};});},
    async manager(phone){const manager=await repository.getPartnerManager(partnerPhoneId(phone));return manager?.active?manager:null;},
    async managerWorkspace(phone,cursor='',jobId){
      const manager=await service.manager(phone);if(!manager)throw failure('Seu WhatsApp ainda não foi autorizado para uma empresa.','DAY_WORK_PARTNER_REQUIRED',403);
      const found=await repository.dayWorkTransaction({managerId:manager.id,tenantId:manager.tenantId,...(jobId?{jobId:assertId(jobId)}:{})},c=>{authorize(c,{managerId:manager.id});return {result:{job:c.job}};});
      const page=jobId?{jobs:found.job?[found.job]:[],nextCursor:null}:await repository.listDayWorkJobs({tenantId:manager.tenantId,cursor,limit:30});
      return {jobs:page.jobs.map(job=>({...publicJob(job),revision:job.revision,applications:job.applications.map(a=>candidate(job,a))})),nextCursor:page.nextCursor};
    },
  };
  return service;
}
