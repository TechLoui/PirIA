import {dayWorkPageCheck} from '../src/nagabot/day-work-identity.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {createMemoryRepository} from '../src/nagabot/repository.js';
import {createVault} from '../src/nagabot/vault.js';
import {createTenantCrmService} from '../src/nagabot/crm.js';
import {createDayWorkService,dayWorkerId,dayWorkMatches,validateDayWorkJob} from '../src/nagabot/day-work.js';
import {createDayWorkWhatsApp,dayWorkIntent} from '../src/nagabot/day-work-whatsapp.js';
import {createPartnerManagementService} from '../src/nagabot/partner-management.js';
import {normalizeBusiness} from '../src/nagabot/catalogue.js';
import {createConfiguredPublicChat} from '../src/nagabot/public-chat.js';
import {createNagabotApp} from '../src/nagabot/app.js';

const worker='5562999990001',worker2='5562999990002',owner='5562999990003';
const profile={name:'Profissional fictício',roles:['limpeza'],weekdays:[0,1,2,3,4,5,6],shifts:['integral'],areas:['centro','urbana'],experience:'Experiência fictícia em limpeza de pousadas.',adultConfirmed:true,shareOnApply:true};
const terms={role:'limpeza',date:'2026-12-20',startTime:'08:00',endTime:'16:00',shift:'integral',area:'centro',location:'Local fictício no Centro',amountCents:15000,slots:1,description:'Limpeza e arrumação. Vaga fictícia para teste local.',contactPhone:owner};
async function registerWorker(f,phone){
 const {id,token}=await f.service.identity.issue(dayWorkerId(phone));
 const {code}=await f.service.identity.confirm({token,document:'52998224725',personType:'pf',confirmed:true});
 return f.service.saveProfile(phone,profile,{id,code});
}
async function returnCode(f,sent,receive){
 const token=sent.at(-1).text.match(/#validar=([\w-]+)/)?.[1];
 assert.ok(token,sent.at(-1).text);
 const {code}=await f.service.identity.confirm({token,document:'52998224725',personType:'pf',confirmed:true});
 await receive('VALIDAR '+code);
}
async function fixture(){
 const repository=createMemoryRepository(),vault=createVault({masterKey:randomBytes(32)});let timestamp=Date.parse('2026-12-15T15:00:00Z');const now=()=>timestamp;
 await repository.putUser('root',{uid:'root',status:'active',platformRole:'superadmin',memberships:{}});
 await repository.putUser('owner',{uid:'owner',status:'active',memberships:{a:'admin'}});
 await repository.putUser('other',{uid:'other',status:'active',memberships:{b:'admin'}});
 const crm=createTenantCrmService({repository,vault,now});
 for(const id of ['a','b']){
  await repository.createTenant({id,name:'Empresa '+id,status:'active',catalogueBusinessId:'tenant-'+id,modules:{},businessProfile:{businessName:'Empresa '+id,status:'published',photos:[],version:'profile1'}});
  await repository.putBusiness('tenant-'+id,normalizeBusiness({id:'tenant-'+id,tenantId:id,name:'Empresa '+id,category:'servicos',summary:'Empresa fictícia para testes locais.',sources:[{url:'https://example.test',title:'Fonte fictícia',checkedAt:'2026-12-15'}],verifiedAt:'2026-12-15',publicationStatus:'published'},'tenant-'+id));
  await crm.saveAdmin('root',id,{partnerStatus:'active',startTrial:true,personType:'pf',document:'52998224725'});
 }
 const service=createDayWorkService({repository,vault,now});
 return {repository,vault,now,service,crm,clock:iso=>{timestamp=Date.parse(iso);}};
}
test('only the owning active partner creates jobs; public records never expose candidate data or contact',async()=>{
 const f=await fixture();await assert.rejects(f.service.saveJob({actorUid:'other'},'a',terms),{code:'tenant_access_denied'});
 const {job}=await f.service.saveJob({actorUid:'owner'},'a',terms);assert.equal(job.businessName,'Empresa a');
 await registerWorker(f,worker);await f.service.apply(worker,job.id);
 const publicRows=await f.service.findJobs();assert.equal(publicRows.jobs.length,1);assert.ok(!JSON.stringify(publicRows).includes('Profissional fictício'));assert.ok(!JSON.stringify(publicRows).includes(worker));assert.ok(!JSON.stringify(publicRows).includes(owner));assert.ok(!JSON.stringify(publicRows).includes('sealed'));
 await assert.rejects(f.service.workspace('other','a'),{code:'tenant_access_denied'});
 const privateRows=await f.service.workspace('owner','a');assert.equal(privateRows.jobs[0].applications[0].phone,worker);
});
test('application is explicit and idempotent; sharing consent is required',async()=>{
 const f=await fixture(),{job}=await f.service.saveJob({actorUid:'owner'},'a',terms);
 await assert.rejects(f.service.apply(worker,job.id),{code:'DAY_WORK_PROFILE_REQUIRED'});
 await assert.rejects(f.service.saveProfile(worker,{...profile,shareOnApply:false}),{code:'DAY_WORK_INVALID'});
 await registerWorker(f,worker);
 const results=await Promise.all([f.service.apply(worker,job.id),f.service.apply(worker,job.id)]);assert.equal(results.filter(r=>r.applied).length,1);assert.equal(results.filter(r=>r.duplicate).length,1);
 assert.equal((await f.service.applications(worker)).jobs[0].contactPhone,undefined);
});
test('concurrent partner selections cannot exceed capacity; selected worker can contact partner',async()=>{
 const f=await fixture(),{job}=await f.service.saveJob({actorUid:'owner'},'a',terms);
 for(const p of [worker,worker2]){await registerWorker(f,p);await f.service.apply(p,job.id);}
 const actions=await Promise.allSettled([worker,worker2].map(p=>f.service.jobAction({actorUid:'owner'},'a',job.id,{action:'select',applicationId:dayWorkerId(p)})));
 assert.equal(actions.filter(a=>a.status==='fulfilled').length,1);assert.equal(actions.filter(a=>a.status==='rejected').length,1);
 const selected=(await f.service.workspace('owner','a')).jobs[0];assert.equal(selected.status,'full');assert.equal(selected.applications.filter(a=>a.status==='selected').length,1);
 assert.equal((await f.service.applications(worker)).jobs[0].contactPhone,owner);
 await f.service.withdraw(worker,job.id);assert.equal((await f.service.workspace('owner','a')).jobs[0].applications[0].phone,undefined);assert.equal((await f.service.findJobs()).jobs.length,1);
});
test('expired commercial access, closed jobs, past shifts and suspended tenants reject new applications',async()=>{
 const f=await fixture(),{job}=await f.service.saveJob({actorUid:'owner'},'a',terms);await registerWorker(f,worker);
 await f.service.jobAction({actorUid:'owner'},'a',job.id,{action:'close'});await assert.rejects(f.service.apply(worker,job.id),{code:'DAY_WORK_CLOSED'});
 const second=await f.service.saveJob({actorUid:'owner'},'a',terms);f.clock('2027-01-01T15:00:00Z');assert.equal((await f.service.findJobs()).jobs.length,0);await assert.rejects(f.service.apply(worker,second.job.id),{code:'DAY_WORK_CLOSED'});
 await assert.rejects(f.service.saveJob({actorUid:'owner'},'a',{...terms,date:'2027-01-05'}),{code:'DAY_WORK_PARTNERSHIP_REQUIRED'});
});
test('terms cannot change after candidacy; revision conflicts preserve decisions',async()=>{
 const f=await fixture(),{job}=await f.service.saveJob({actorUid:'owner'},'a',terms);let row=(await f.service.workspace('owner','a')).jobs[0];
 await registerWorker(f,worker);await f.service.apply(worker,job.id);
 await assert.rejects(f.service.saveJob({actorUid:'owner'},'a',terms,{id:job.id,expectedRevision:row.revision}),{code:'DAY_WORK_CONFLICT'});
 row=(await f.service.workspace('owner','a')).jobs[0];await assert.rejects(f.service.saveJob({actorUid:'owner'},'a',terms,{id:job.id,expectedRevision:row.revision}),{code:'DAY_WORK_HAS_APPLICANTS'});
 await assert.rejects(f.service.jobAction({actorUid:'other'},'b',job.id,{action:'close'}),{code:'tenant_access_denied'});
});
test('matching uses function, days, shifts and areas; other opportunities remain discoverable',async()=>{
 const f=await fixture(),{job}=await f.service.saveJob({actorUid:'owner'},'a',terms);await registerWorker(f,worker);
 assert.equal((await f.service.findJobs({phone:worker})).jobs[0].compatible,true);
 assert.equal(dayWorkMatches(job,{...profile,areas:['rural']}).compatible,false);
 await f.service.pauseProfile(worker);assert.equal((await f.service.findJobs({phone:worker})).hasProfile,false);
 assert.throws(()=>validateDayWorkJob({...terms,endTime:'01:00'},f.now()));assert.throws(()=>validateDayWorkJob({...terms,date:'2026-02-30'},f.now()));
});
test('pagination preserves all jobs without leaking profile state',async()=>{
 const f=await fixture();for(let i=0;i<32;i++)await f.service.saveJob({actorUid:'owner'},'a',terms,{id:'job'+String(i).padStart(3,'0')});
 const first=await f.service.findJobs(),second=await f.service.findJobs({cursor:first.nextCursor});assert.equal(first.jobs.length,30);assert.equal(second.jobs.length,2);assert.equal(second.nextCursor,null);
});
test('WhatsApp guided profile respects numeric answers and resumes application only after confirmation',async()=>{
 const f=await fixture(),sent=[];let n=0;const wa=createDayWorkWhatsApp({...f,enabled:true,whatsapp:{sendText:async p=>sent.push(p)},waitImpl:async()=>{}});
 const receive=(text,phone=worker,id='event'+(++n))=>wa.receive({id,text,phone,jid:phone+'@s.whatsapp.net'});
 assert.equal((await receive('Quero reservar duas diárias')).handled,false);
 const {job}=await f.service.saveJob({actorUid:'owner'},'a',terms);
 for(const input of ['CANDIDATAR '+job.id,'1','Pessoa teste','1','1,2,3,4,5,6,7','4','1,2','Limpeza de quartos e áreas comuns.','CONFIRMO'])await receive(input);
 await returnCode(f,sent,receive);
 assert.match(sent.at(-1).text,/CONFIRMAR/);assert.equal((await f.service.applications(worker)).jobs.length,0);
 await receive('CONFIRMAR');assert.match(sent.at(-1).text,/Candidatura enviada/);assert.equal((await f.service.applications(worker)).jobs.length,1);
 const event='unique';await receive('/diarias',worker,event);const count=sent.length;await receive('/diarias',worker,event);assert.equal(sent.length,count);
 await receive('/diarias sair');assert.equal((await receive('Vila Rica')).handled,false);
  await receive('/diarias');assert.equal((await receive('Vila Rica')).handled,false);assert.equal((await receive('2')).handled,false);
});
test('WhatsApp partner publishes one reviewed vacancy and owns its management commands',async()=>{
 const f=await fixture(),sent=[];let n=0;
 const partners=createPartnerManagementService({...f,enabled:true});await partners.saveAdmin('root',{phone:owner,tenantId:'a',name:'Responsável fictício',active:true,weeklyEnabled:false});
 const wa=createDayWorkWhatsApp({...f,enabled:true,whatsapp:{sendText:async p=>sent.push(p)},waitImpl:async()=>{}}),receive=text=>wa.receive({id:'event'+(++n),text,phone:owner,jid:owner+'@s.whatsapp.net'});
 for(const input of ['/diarias','3','1','20/12/2026','08:00 16:00','1','Endereço fictício no Centro','150,00','1','Limpeza de áreas comuns.'])await receive(input);
 assert.match(sent.at(-1).text,/Confira antes de publicar/);assert.equal((await f.service.workspace('owner','a')).jobs.length,0);
 await receive('ENTREVISTA');assert.match(sent.at(-1).text,/limpeza de ambientes/);
 await receive('PERGUNTAS Sabe usar enceradeira?');assert.match(sent.at(-1).text,/enceradeira/);
 await receive('PUBLICAR');assert.match(sent.at(-1).text,/Vaga publicada/);const rows=(await f.service.workspace('owner','a')).jobs;assert.equal(rows.length,1);
 const jobId=rows[0].id;
 const {offer}=(await f.service.jobForCandidate(jobId)).job;
 for(const [phone,answers] of [[worker,['Sim','Sim','Arrumei salões.','Sim, também uso aspirador.']],[worker2,['Parcial','Até as 14h','Não','Quero ajuda inicial.','Ainda não.']]]){
   await registerWorker(f,phone);await f.service.apply(phone,jobId,{offer,answers});
 }
 await receive('FILTRAR '+jobId+' disponíveis');assert.match(sent.at(-1).text,/1 candidatura/);assert.match(sent.at(-1).text,/salões/);
 await receive('FILTRAR '+jobId+' sem experiência');assert.match(sent.at(-1).text,/2 · Profissional/);assert.match(sent.at(-1).text,/14h/);
 await receive('FILTRAR '+jobId+' aspirador');assert.match(sent.at(-1).text,/salões/);
 await receive('FILTRAR '+jobId+' jardinagem');assert.match(sent.at(-1).text,/Nenhuma/);
 await receive('ENCERRAR '+rows[0].id);assert.match(sent.at(-1).text,/encerrada/);
});
test('day-work intents never capture hotel stay rates; web routes without a model request',async()=>{
 for(const value of ['Quero reservar diárias','Qual valor da diária da Vila Rica?','Disponibilidade para 2 pessoas'])assert.equal(dayWorkIntent(value),false);
 for(const value of ['Quero trabalhar','Quero contratar diarista','Quero cadastrar meu perfil de diarista','Vagas de diária'])assert.equal(dayWorkIntent(value),true,value);
 let queries=0;const chat=createConfiguredPublicChat({dayWork:{findJobs:async()=>({jobs:[]})},fetchImpl:async()=>{queries++;throw Error('Unexpected model');}});
 assert.match((await chat.chat({message:'Quero trabalhar'})).reply,/wa.me\/556292188519/);assert.equal(queries,0);
});
test('HTTP enforces session, origin and tenant boundaries; public list accepts no phone identity',async t=>{
 const f=await fixture();const auth={demo:true,verify:async req=>req.get('x-test-user')?f.repository.getUser(req.get('x-test-user')):null};
 const {app}=createNagabotApp({...f,auth,publicUrl:'http://localhost:8093',catalogueOptions:{seed:[]},publicChatOptions:{now:f.now,demo:true}}),server=app.listen(0,'127.0.0.1');await new Promise(r=>server.once('listening',r));t.after(()=>new Promise(r=>{server.closeAllConnections();server.close(r);}));
 const request=async(path,user='',method='GET',body,origin='http://localhost:8093')=>fetch('http://127.0.0.1:'+server.address().port+path,{method,headers:{Origin:origin,...(user?{'X-Test-User':user}:{}),...(body?{'Content-Type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{})});
 assert.equal((await request('/api/nagabot/tenants/a/day-work')).status,401);
 assert.equal((await request('/api/nagabot/tenants/a/day-work','other')).status,403);
 assert.equal((await request('/api/nagabot/tenants/a/day-work','owner','POST',terms,'https://evil.invalid')).status,403);
 assert.equal((await request('/api/nagabot/tenants/a/day-work','owner','POST',terms)).status,201);
 assert.equal((await request('/api/piria/day-work?phone='+worker)).status,422);
 const token=(await f.service.identity.issue(dayWorkerId(worker))).token;
 const response=await request('/api/piria/day-work/identity','','POST',{personType:'pf',document:'52998224725',token,confirmed:true});
 assert.equal(response.status,200);assert.deepEqual(Object.keys(await response.json()),['code']);
 const publicResult=await request('/api/piria/day-work');assert.equal(publicResult.status,200);assert.equal((await publicResult.json()).jobs.length,1);
 assert.equal((await request('/api/nagabot/admin/day-work/profiles','owner')).status,403);
});

test('a diarista starts and completes registration in natural language and can consult her own profile',async()=>{
 const f=await fixture(),sent=[];let n=0;const wa=createDayWorkWhatsApp({...f,enabled:true,whatsapp:{sendText:async p=>sent.push(p)},waitImpl:async()=>{}});
 const receive=text=>wa.receive({id:'natural-'+(++n),phone:worker,text,jid:worker+'@s.whatsapp.net'});
 for(const input of ['Sou diarista','Os dois','Pessoa fictícia','Limpeza e arrumação','Segunda a sexta','Manhã e tarde','Centro e bairros','Experiência em limpeza e arrumação de quartos.','CONFIRMO'])await receive(input);
 await returnCode(f,sent,receive);
 const {profile:saved}=await f.service.ownProfile(worker);assert.equal(saved.preference,'both');assert.deepEqual(saved.roles,['limpeza','camareira']);assert.deepEqual(saved.weekdays,[1,2,3,4,5]);assert.deepEqual(saved.shifts,['manha','tarde']);assert.deepEqual(saved.areas,['centro','urbana']);assert.equal(saved.active,true);assert.ok(!saved.sealedPhone);
 await receive('Ver meu perfil');assert.match(sent.at(-1).text,/Pessoa fictícia/);assert.match(sent.at(-1).text,/Segunda/);
 await assert.rejects(f.service.profilesAdmin('owner'),{code:'superadmin_required'});
 const admin=await f.service.profilesAdmin('root');assert.equal(admin.profiles.length,1);assert.ok(!JSON.stringify(admin).includes(worker));assert.ok(!JSON.stringify(admin).includes('sealedPhone'));assert.match(admin.profiles[0].phoneMasked,/0001/);
});

test('employment interview saves fixed-only preference without matching or applying for day jobs',async()=>{
 const f=await fixture(),sent=[];let n=0;
 const {job}=await f.service.saveJob({actorUid:'owner'},'a',terms);
 const wa=createDayWorkWhatsApp({...f,enabled:true,whatsapp:{sendText:async p=>sent.push(p)},waitImpl:async()=>{}});
 const receive=text=>wa.receive({id:'fixed-'+(++n),phone:worker,text,jid:worker+'@s.whatsapp.net'});
 await receive('Estou procurando um emprego em Piri');assert.match(sent.at(-1).text,/emprego fixo/);
 await receive('talvez');assert.match(sent.at(-1).text,/1, 2 ou 3/);
 for(const input of ['só emprego fixo','Pessoa fictícia','Limpeza','Segunda','Manhã','Centro','Primeira oportunidade','CONFIRMO'])await receive(input);
 await returnCode(f,sent,receive);
 assert.match(sent.at(-1).text,/Nenhuma candidatura/);
 assert.equal((await f.service.ownProfile(worker)).profile.preference,'permanent');
 assert.deepEqual((await f.service.findJobs({phone:worker})).jobs,[]);
 assert.ok((await f.service.findJobs()).jobs.length);
 await receive('CANDIDATAR '+job.id);assert.match(sent.at(-1).text,/só para emprego fixo/);
 await assert.rejects(f.service.apply(worker,job.id),{code:'DAY_WORK_PREFERENCE'});
});

test('a hiring inquiry offers partnership and lets explicit commercial intent leave day-work intake',async()=>{
 const f=await fixture(),sent=[];let n=0;const wa=createDayWorkWhatsApp({...f,enabled:true,whatsapp:{sendText:async p=>sent.push(p)},waitImpl:async()=>{}}),receive=text=>wa.receive({id:'sales-'+(++n),phone:worker,text,jid:worker+'@s.whatsapp.net'});
 await receive('Preciso de uma camareira');assert.match(sent.at(-1).text,/Quero ser parceiro/);
 assert.equal((await receive('Quero divulgar minha pousada')).handled,false);
 assert.equal((await receive('Nome da minha empresa')).handled,false);
});

test('interview adapts by duty, availability and practice, collects consent and protects private answers',async()=>{
 const f=await fixture(),sent=[];let n=0;
 await registerWorker(f,worker);
 const {job}=await f.service.saveJob({actorUid:'owner'},'a',{...terms,role:'camareira',interview:{mode:'auto',questions:['Já organizou o estoque?']}});
 const listed=await f.service.findJobs({partner:'a'});
 assert.equal(listed.jobs[0].hasInterview,true);assert.ok(!JSON.stringify(listed).includes('estoque'));
 assert.deepEqual((await f.service.findJobs({partner:'b'})).jobs,[]);
 const wa=createDayWorkWhatsApp({...f,enabled:true,whatsapp:{sendText:async p=>sent.push(p)},waitImpl:async()=>{}});
 const send=async text=>{await wa.receive({id:'dw-'+(++n),text,phone:worker,jid:worker+'@s.whatsapp.net'});return sent.at(-1).text;};
 assert.match(await send('CANDIDATAR '+job.id),/Empresa a[\s\S]*08:00/);
 assert.match(await send('parcial'),/horário você poderia/);
 assert.match(await send('Só depois das 9h'),/quartos/);
 assert.match(await send('não'),/orientação/);
 assert.match(await send('Troca de enxoval'),/estoque/);
 assert.match(await send('sim'),/CONFIRMAR/);
 assert.equal((await f.service.workspace('owner','a')).jobs[0].applications.length,0);
 assert.match(await send('refazer'),/08:00/);
 assert.match(await send('Sim'),/quartos/);
 assert.match(await send('Já trabalhei'),/exemplo/);
 assert.match(await send('Arrumei suítes privativas'),/estoque/);
 assert.match(await send('Sim'),/CONFIRMAR/);
 assert.match(await send('CANCELAR'),/encerrei/);
 assert.equal((await f.service.applications(worker)).jobs.length,0);
 for(const s of ['CANDIDATAR '+job.id,'Sim','Sim','Experiência de exemplo','Sim','CONFIRMAR'])await send(s);
 const jobWithCandidates=(await f.service.workspace('owner','a')).jobs[0];
 const application=jobWithCandidates.applications[0];
 assert.equal(application.status,'pending');
 assert.deepEqual(application.profile.interview.map(x=>x.answer),['Sim','Sim','Experiência de exemplo','Sim']);
 assert.ok(!JSON.stringify(application).includes('document'));
 assert.ok(!JSON.stringify(await f.service.findJobs()).includes('Experiência de exemplo'));
 await f.service.withdraw(worker,job.id);
 assert.ok(!JSON.stringify(await f.service.workspace('owner','a')).includes('Experiência de exemplo'));
});
test('interview cannot be bypassed and edits require a new review',async()=>{
 const f=await fixture(),auth={actorUid:'owner'};
 await registerWorker(f,worker);
 for(const q of ['Qual seu CPF?','Você tem filhos?','Qual sua idade?','Me passe seu telefone?','A'.repeat(150)+'?'])
   await assert.rejects(f.service.saveJob(auth,'a',{...terms,interview:{mode:'auto',questions:[q]}}),{code:'DAY_WORK_INTERVIEW'});
 const raw={...terms,interview:{mode:'auto',questions:[]}};
 const {job}=await f.service.saveJob(auth,'a',raw);
 const {offer}=(await f.service.jobForCandidate(job.id)).job;
 await assert.rejects(f.service.apply(worker,job.id,{offer}),{code:'DAY_WORK_INTERVIEW'});
 const {revision}=(await f.service.workspace('owner','a')).jobs[0];
 await f.service.saveJob(auth,'a',{...raw,amountCents:16500},{id:job.id,expectedRevision:revision});
 await assert.rejects(f.service.apply(worker,job.id,{offer,answers:['Sim','Sim','Trabalhei em um hotel.']}),{code:'DAY_WORK_TERMS_CHANGED'});
});
test('document proof is one-use, expires, requires a valid number and is bound to the sender',async()=>{
 const f=await fixture(),proof=f.service.identity;
 await assert.rejects(f.service.saveProfile(worker,profile),{code:'DAY_WORK_DOCUMENT_REQUIRED'});
 const {token,id}=await proof.issue(dayWorkerId(worker)),body={token,personType:'pj',document:'04.252.011/0001-10',confirmed:true};
 await assert.rejects(proof.confirm({...body,document:'12.345.678/0001-12'}));
 await assert.rejects(proof.confirm({...body,confirmed:false}));
 const {code}=await proof.confirm(body);
 await assert.rejects(proof.confirm(body),{status:410});
 await assert.rejects(f.service.saveProfile(worker2,profile,{id,code}),{status:410});
 await f.service.saveProfile(worker,profile,{id,code});
 await assert.rejects(f.service.saveProfile(worker,profile,{id,code}),{status:410});
 const saved=await f.repository.getDayWorkProfile(dayWorkerId(worker));
 assert.equal(saved.document.type,'pj');
 assert.ok(!JSON.stringify(saved).includes('04252011'));
 const next=await proof.issue(dayWorkerId(worker2));f.clock('2026-12-15T15:16:00Z');
 await assert.rejects(proof.confirm({...body,token:next.token}),{status:410});
 await f.crm.saveAdmin('root','a',{document:''});
 await assert.rejects(f.service.saveJob({actorUid:'owner'},'a',terms),{code:'DAY_WORK_COMPANY_DOCUMENT'});
});

test('no broken identity links before the public form is deployed',async()=>{
 const f=await fixture(),requests=[],sent=[];let ready=false,n=0;
 const pageReady=dayWorkPageCheck(async(url,init)=>{
   requests.push([url,init.method]);
   return new Response(null,{status:ready?200:404,headers:ready?{'x-piritur-diarias':'interview-v1'}:{}});
 },f.now);
 const service=createDayWorkService({...f,pageReady});
 const wa=createDayWorkWhatsApp({...f,service,enabled:true,whatsapp:{sendText:async p=>sent.push(p)},waitImpl:async()=>{}});
 const receive=text=>wa.receive({id:'ready-'+(++n),phone:worker,text,jid:worker+'@s.whatsapp.net'});
 for(const input of ['Sou diarista','só diárias','Pessoa fictícia','Limpeza','Segunda','Manhã','Centro','Primeira diária','CONFIRMO','NOVO LINK'])await receive(input);
 assert.doesNotMatch(sent.at(-1).text,/https:/);assert.match(sent.at(-1).text,/NOVO LINK/);
 assert.deepEqual(requests,[['https://piritur.com.br/diarias/','HEAD']]);
 ready=true;f.clock('2026-12-15T15:01:00Z');await receive('NOVO LINK');
 await returnCode(f,sent,receive);
 assert.equal((await service.ownProfile(worker)).profile?.active,true);
});

test('public chat lists a real matching shift and links to the correct job without asking for a document',async()=>{
 const f=await fixture();const {job}=await f.service.saveJob({actorUid:'owner'},'a',terms);
 const chat=createConfiguredPublicChat({dayWork:f.service,demo:true,env:{}});
 const r=await chat.chat({message:'Tem vaga de limpeza no Centro?'});
 assert.match(r.reply,/Empresa a.*Limpeza.*150,00/s);
 assert.ok(decodeURIComponent(r.reply).includes('CANDIDATAR '+job.id));
 assert.ok(r.reply.includes('?role=limpeza&area=centro#vagas'));
 assert.ok(!r.reply.includes(owner));assert.doesNotMatch(r.reply,/CPF|CNPJ/i);
 assert.match((await chat.chat({message:'Vagas de cozinha'})).reply,/Não encontrei/);
 const sent=[];
 const wa=createDayWorkWhatsApp({...f,enabled:true,whatsapp:{sendText:async p=>sent.push(p)},waitImpl:async()=>{}});
 await wa.receive({id:'view-only',text:'Vagas de limpeza',phone:worker,jid:worker+'@s.whatsapp.net'});
 assert.ok(sent[0].text.includes(job.id));assert.equal((await f.service.ownProfile(worker)).profile,null);
 await wa.receive({id:'start',text:'CANDIDATAR '+job.id,phone:worker,jid:worker+'@s.whatsapp.net'});
 assert.match(sent.at(-1).text,/perfil|nome/i);assert.equal((await f.service.workspace('owner','a')).jobs[0].applications.length,0);
});
test('employer readiness is scoped to the tenant and discloses no document or phone',async()=>{
 const f=await fixture();
 await assert.rejects(f.service.readiness('other','a'),{code:'tenant_access_denied'});
 const before=await f.service.readiness('owner','a');
 assert.ok(before.document&&before.active&&before.partnership&&before.published&&before.trialEndsAt);
 assert.doesNotMatch(JSON.stringify(before),/529982|sealed|phone|@/);
 await f.crm.saveAdmin('root','a',{document:''});
 assert.equal((await f.service.readiness('owner','a')).document,false);
});
