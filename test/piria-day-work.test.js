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
async function fixture(){
 const repository=createMemoryRepository(),vault=createVault({masterKey:randomBytes(32)});let timestamp=Date.parse('2026-12-15T15:00:00Z');const now=()=>timestamp;
 await repository.putUser('root',{uid:'root',status:'active',platformRole:'superadmin',memberships:{}});
 await repository.putUser('owner',{uid:'owner',status:'active',memberships:{a:'admin'}});
 await repository.putUser('other',{uid:'other',status:'active',memberships:{b:'admin'}});
 const crm=createTenantCrmService({repository,vault,now});
 for(const id of ['a','b']){
  await repository.createTenant({id,name:'Empresa '+id,status:'active',catalogueBusinessId:'tenant-'+id,modules:{},businessProfile:{businessName:'Empresa '+id,status:'published',photos:[],version:'profile1'}});
  await repository.putBusiness('tenant-'+id,normalizeBusiness({id:'tenant-'+id,tenantId:id,name:'Empresa '+id,category:'servicos',summary:'Empresa fictícia para testes locais.',sources:[{url:'https://example.test',title:'Fonte fictícia',checkedAt:'2026-12-15'}],verifiedAt:'2026-12-15',publicationStatus:'published'},'tenant-'+id));
  await crm.saveAdmin('root',id,{partnerStatus:'active',startTrial:true});
 }
 const service=createDayWorkService({repository,vault,now});
 return {repository,vault,now,service,crm,clock:iso=>{timestamp=Date.parse(iso);}};
}
test('only the owning active partner creates jobs; public records never expose candidate data or contact',async()=>{
 const f=await fixture();await assert.rejects(f.service.saveJob({actorUid:'other'},'a',terms),{code:'tenant_access_denied'});
 const {job}=await f.service.saveJob({actorUid:'owner'},'a',terms);assert.equal(job.businessName,'Empresa a');
 await f.service.saveProfile(worker,profile);await f.service.apply(worker,job.id);
 const publicRows=await f.service.findJobs();assert.equal(publicRows.jobs.length,1);assert.ok(!JSON.stringify(publicRows).includes('Profissional fictício'));assert.ok(!JSON.stringify(publicRows).includes(worker));assert.ok(!JSON.stringify(publicRows).includes(owner));assert.ok(!JSON.stringify(publicRows).includes('sealed'));
 await assert.rejects(f.service.workspace('other','a'),{code:'tenant_access_denied'});
 const privateRows=await f.service.workspace('owner','a');assert.equal(privateRows.jobs[0].applications[0].phone,worker);
});
test('application is explicit and idempotent; sharing consent is required',async()=>{
 const f=await fixture(),{job}=await f.service.saveJob({actorUid:'owner'},'a',terms);
 await assert.rejects(f.service.apply(worker,job.id),{code:'DAY_WORK_PROFILE_REQUIRED'});
 await assert.rejects(f.service.saveProfile(worker,{...profile,shareOnApply:false}),{code:'DAY_WORK_INVALID'});
 await f.service.saveProfile(worker,profile);
 const results=await Promise.all([f.service.apply(worker,job.id),f.service.apply(worker,job.id)]);assert.equal(results.filter(r=>r.applied).length,1);assert.equal(results.filter(r=>r.duplicate).length,1);
 assert.equal((await f.service.applications(worker)).jobs[0].contactPhone,undefined);
});
test('concurrent partner selections cannot exceed capacity; selected worker can contact partner',async()=>{
 const f=await fixture(),{job}=await f.service.saveJob({actorUid:'owner'},'a',terms);
 for(const p of [worker,worker2]){await f.service.saveProfile(p,profile);await f.service.apply(p,job.id);}
 const actions=await Promise.allSettled([worker,worker2].map(p=>f.service.jobAction({actorUid:'owner'},'a',job.id,{action:'select',applicationId:dayWorkerId(p)})));
 assert.equal(actions.filter(a=>a.status==='fulfilled').length,1);assert.equal(actions.filter(a=>a.status==='rejected').length,1);
 const selected=(await f.service.workspace('owner','a')).jobs[0];assert.equal(selected.status,'full');assert.equal(selected.applications.filter(a=>a.status==='selected').length,1);
 assert.equal((await f.service.applications(worker)).jobs[0].contactPhone,owner);
 await f.service.withdraw(worker,job.id);assert.equal((await f.service.workspace('owner','a')).jobs[0].applications[0].phone,undefined);assert.equal((await f.service.findJobs()).jobs.length,1);
});
test('expired commercial access, closed jobs, past shifts and suspended tenants reject new applications',async()=>{
 const f=await fixture(),{job}=await f.service.saveJob({actorUid:'owner'},'a',terms);await f.service.saveProfile(worker,profile);
 await f.service.jobAction({actorUid:'owner'},'a',job.id,{action:'close'});await assert.rejects(f.service.apply(worker,job.id),{code:'DAY_WORK_CLOSED'});
 const second=await f.service.saveJob({actorUid:'owner'},'a',terms);f.clock('2027-01-01T15:00:00Z');assert.equal((await f.service.findJobs()).jobs.length,0);await assert.rejects(f.service.apply(worker,second.job.id),{code:'DAY_WORK_CLOSED'});
 await assert.rejects(f.service.saveJob({actorUid:'owner'},'a',{...terms,date:'2027-01-05'}),{code:'DAY_WORK_PARTNERSHIP_REQUIRED'});
});
test('terms cannot change after candidacy; revision conflicts preserve decisions',async()=>{
 const f=await fixture(),{job}=await f.service.saveJob({actorUid:'owner'},'a',terms);let row=(await f.service.workspace('owner','a')).jobs[0];
 await f.service.saveProfile(worker,profile);await f.service.apply(worker,job.id);
 await assert.rejects(f.service.saveJob({actorUid:'owner'},'a',terms,{id:job.id,expectedRevision:row.revision}),{code:'DAY_WORK_CONFLICT'});
 row=(await f.service.workspace('owner','a')).jobs[0];await assert.rejects(f.service.saveJob({actorUid:'owner'},'a',terms,{id:job.id,expectedRevision:row.revision}),{code:'DAY_WORK_HAS_APPLICANTS'});
 await assert.rejects(f.service.jobAction({actorUid:'other'},'b',job.id,{action:'close'}),{code:'tenant_access_denied'});
});
test('matching uses function, days, shifts and areas; other opportunities remain discoverable',async()=>{
 const f=await fixture(),{job}=await f.service.saveJob({actorUid:'owner'},'a',terms);await f.service.saveProfile(worker,profile);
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
 for(const input of ['CANDIDATAR '+job.id,'Pessoa teste','1','1,2,3,4,5,6,7','4','1,2','Limpeza de quartos e áreas comuns.','CONFIRMO'])await receive(input);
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
 await receive('PUBLICAR');assert.match(sent.at(-1).text,/Vaga publicada/);const rows=(await f.service.workspace('owner','a')).jobs;assert.equal(rows.length,1);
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
 const publicResult=await request('/api/piria/day-work');assert.equal(publicResult.status,200);assert.equal((await publicResult.json()).jobs.length,1);
 assert.equal((await request('/api/nagabot/admin/day-work/profiles','owner')).status,403);
});

test('a diarista starts and completes registration in natural language and can consult her own profile',async()=>{
 const f=await fixture(),sent=[];let n=0;const wa=createDayWorkWhatsApp({...f,enabled:true,whatsapp:{sendText:async p=>sent.push(p)},waitImpl:async()=>{}});
 const receive=text=>wa.receive({id:'natural-'+(++n),phone:worker,text,jid:worker+'@s.whatsapp.net'});
 for(const input of ['Sou diarista','Pessoa fictícia','Limpeza e arrumação','Segunda a sexta','Manhã e tarde','Centro e bairros','Experiência em limpeza e arrumação de quartos.','CONFIRMO'])await receive(input);
 const {profile:saved}=await f.service.ownProfile(worker);assert.deepEqual(saved.roles,['limpeza','camareira']);assert.deepEqual(saved.weekdays,[1,2,3,4,5]);assert.deepEqual(saved.shifts,['manha','tarde']);assert.deepEqual(saved.areas,['centro','urbana']);assert.equal(saved.active,true);assert.ok(!saved.sealedPhone);
 await receive('Ver meu perfil');assert.match(sent.at(-1).text,/Pessoa fictícia/);assert.match(sent.at(-1).text,/Segunda/);
 await assert.rejects(f.service.profilesAdmin('owner'),{code:'superadmin_required'});
 const admin=await f.service.profilesAdmin('root');assert.equal(admin.profiles.length,1);assert.ok(!JSON.stringify(admin).includes(worker));assert.ok(!JSON.stringify(admin).includes('sealedPhone'));assert.match(admin.profiles[0].phoneMasked,/0001/);
});

test('a hiring inquiry offers partnership and lets explicit commercial intent leave day-work intake',async()=>{
 const f=await fixture(),sent=[];let n=0;const wa=createDayWorkWhatsApp({...f,enabled:true,whatsapp:{sendText:async p=>sent.push(p)},waitImpl:async()=>{}}),receive=text=>wa.receive({id:'sales-'+(++n),phone:worker,text,jid:worker+'@s.whatsapp.net'});
 await receive('Preciso de uma camareira');assert.match(sent.at(-1).text,/Quero ser parceiro/);
 assert.equal((await receive('Quero divulgar minha pousada')).handled,false);
 assert.equal((await receive('Nome da minha empresa')).handled,false);
});
