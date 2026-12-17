import test from 'node:test';import assert from 'node:assert/strict';import {randomBytes} from 'node:crypto';import sharp from 'sharp';
import {createMemoryRepository} from '../src/nagabot/repository.js';import {createVault} from '../src/nagabot/vault.js';import {createCrmProspectsService} from '../src/nagabot/crm-prospects.js';import {createPlatformCommunicationsService} from '../src/nagabot/communications.js';import {createMerchantOnboarding} from '../src/nagabot/merchant-onboarding.js';import {createMemoryTenantMediaStorage} from '../src/nagabot/adapters/tenant-media-storage.js';
const phone='5562999991234';
async function fixture(){
 const repository=createMemoryRepository(),vault=createVault({masterKey:randomBytes(32)}),storage=createMemoryTenantMediaStorage(),sent=[];let clock=Date.parse('2026-12-14T12:00:00.000Z'),sequence=0;
 await repository.putUser('root',{status:'active',platformRole:'superadmin',memberships:{}});await repository.putUser('owner',{status:'active',memberships:{}});
 const now=()=>clock,whatsapp={status:()=>({configured:true,status:'connected'}),sendText:async message=>{sent.push(message);return{accepted:true,messageId:'mock-'+sent.length};}},crm=createCrmProspectsService({repository,now}),prospect=await crm.createAdmin('root',{name:'Negócio de teste',phone,contactName:'Responsável de teste'}),communications=createPlatformCommunicationsService({repository,vault,whatsapp,now});
 const make=()=>createMerchantOnboarding({repository,vault,storage,whatsapp,communications,enabled:true,now,random:()=>0,waitImpl:async()=>{}}),service=make();
 const prepare=()=>service.prepareAdmin('root',{prospectId:prospect.id,expectedRevision:'',confirmContact:true});
 const receive=(text,extra={})=>service.receive({id:'inbound-'+(++sequence),phone,jid:phone+'@s.whatsapp.net',text,...extra});
 return{repository,vault,storage,sent,now,whatsapp,crm,prospect,communications,service,make,prepare,receive,setClock:value=>{clock=Date.parse(value);},state:async()=>(await service.getAdmin('root',prospect.id)).onboarding};
}
const answers=['SIM','Bar do Preço','2','PJ','Rua de teste, Centro, Pirenópolis','+55 62 98887-7766','https://example.org/ https://www.instagram.com/example/','Terça a domingo, das 10h às 20h.','Refeições e lanches preparados na casa.','Receitas locais e atendimento familiar.','Pets na área externa.'];
test('only a confirmed administrative contact enables onboarding; preparing and previewing never sends or publishes',async()=>{
 const f=await fixture();await assert.rejects(f.service.prepareAdmin('owner',{prospectId:f.prospect.id,confirmContact:true}),{code:'superadmin_required'});await assert.rejects(f.service.prepareAdmin('root',{prospectId:f.prospect.id,confirmContact:false}),{code:'MERCHANT_INPUT_INVALID'});
 const prepared=await f.prepare();assert.equal(prepared.messagesSent,0);assert.equal(f.sent.length,0);assert.ok(!JSON.stringify(prepared).includes('sealedPhone'));
 const preview=await f.service.previewAdmin('root',f.prospect.id,{expectedRevision:prepared.onboarding.revision});assert.match(preview.preview.body,/15 dias/);assert.equal(f.sent.length,0);
 assert.equal((await f.receive('SIM',{phone:'5562988881111'})).handled,false);assert.equal((await f.repository.listTenants()).length,0);
});
test('guided collection preserves its stage across sales questions, corrections and durable duplicate messages',async()=>{
 const f=await fixture();await f.prepare();for(const value of answers.slice(0,6))await f.receive(value);
 const step=(await f.state()).step;await f.receive('Qual o valor da parceria?');assert.match(f.sent.at(-1).text,/60,00/);assert.equal((await f.state()).step,step);
 for(const value of answers.slice(6))await f.receive(value);await f.receive('PULAR');assert.equal((await f.state()).answers.businessName,'Bar do Preço');assert.match(f.sent.at(-1).text,/Confira seu cadastro/);
 await f.receive('/corrigir horarios');await f.receive('Quarta a domingo, das 11h às 19h.');assert.match((await f.state()).answers.hours,/11h/);
 await f.receive('CONFIRMAR',{id:'confirm-fixed'});assert.equal((await f.state()).status,'review');const count=f.sent.length;
 const resumed=f.make();assert.equal((await resumed.receive({phone,id:'confirm-fixed',text:'CONFIRMAR'})).duplicate,true);assert.equal(f.sent.length,count);
 assert.equal((await f.repository.listTenants()).length,0);assert.equal((await f.repository.listPlatformSubscriptions()).length,0);assert.equal((await f.repository.listPublicPartners()).length,0);
});
test('photos remain private and bound to the prospect; approval creates one draft with no trial, charge or publication',async()=>{
 const f=await fixture();await f.prepare();for(const value of answers)await f.receive(value);
 const png=await sharp({create:{width:20,height:16,channels:3,background:'#335577'}}).png().toBuffer();let reads=0;
 await f.receive('Fachada de teste',{id:'photo-fixed',media:{kind:'image',mime:'image/png',load:async()=>{reads++;return png;}}});await f.receive('Fachada de teste',{id:'photo-fixed',media:{kind:'image',mime:'image/png',load:async()=>{reads++;return png;}}});assert.equal(reads,1);
 let state=await f.state();assert.equal(state.photos.length,1);await assert.rejects(f.service.photoAdmin('owner',f.prospect.id,state.photos[0].id),{code:'superadmin_required'});assert.equal((await f.service.photoAdmin('root',f.prospect.id,state.photos[0].id)).toString('ascii',8,12),'WEBP');
 await f.receive('PRONTO');await f.receive('CONFIRMAR');state=await f.state();
 const approved=await f.service.approveAdmin('root',f.prospect.id,{confirm:true,expectedRevision:state.revision});const tenant=await f.repository.getTenant(approved.tenantId),crm=await f.repository.getTenantCrm(approved.tenantId);
 assert.equal(tenant.businessProfile.status,'draft');assert.equal(tenant.businessProfile.photos.length,1);assert.ok(tenant.mediaFiles[0].rightsConfirmedAt);assert.equal(tenant.salesEnabled,false);assert.equal(tenant.modules.checkout,false);assert.equal(crm.partnerStatus,'inactive');assert.equal(crm.trialStartedAt,undefined);
 assert.equal(tenant.businessProfile.phone,'5562988877766');assert.notEqual(tenant.businessProfile.phone,phone);assert.equal(crm.phone,phone);
 const repeat=await f.service.approveAdmin('root',f.prospect.id,{confirm:true,expectedRevision:state.revision});assert.equal(repeat.tenantId,approved.tenantId);assert.equal((await f.repository.listTenants()).length,1);assert.equal((await f.repository.listBusinesses()).length,0);assert.equal((await f.repository.listPlatformSubscriptions()).length,0);
});
test('contact changes, a suspended administrator, expiry and opt-out stop the commercial workflow',async()=>{
 const f=await fixture();await f.prepare();await f.receive('PARAR');assert.equal((await f.state()).status,'declined');const count=f.sent.length;assert.equal((await f.receive('SIM')).handled,false);assert.equal(f.sent.length,count);
 const state=await f.state();await f.service.prepareAdmin('root',{prospectId:f.prospect.id,expectedRevision:state.revision,confirmContact:true});
 await f.crm.saveAdmin('root',f.prospect.id,{phone:'5562988881111'});assert.equal((await f.receive('SIM')).handled,false);
 await f.crm.saveAdmin('root',f.prospect.id,{phone});await f.repository.putUser('root',{status:'inactive',platformRole:'superadmin',memberships:{}});assert.equal((await f.receive('SIM')).handled,false);
 await f.repository.putUser('root',{status:'active',platformRole:'superadmin',memberships:{}});f.setClock('2027-02-01T12:00:00Z');assert.equal((await f.receive('SIM')).handled,false);
});
test('pausing preserves answers, self-resume returns to the current step and an administrative pause cannot be bypassed',async()=>{
 const f=await fixture();await f.prepare();await f.receive('SIM');await f.receive('Empresa de teste');let before=await f.state();await f.receive('Oi');assert.equal((await f.state()).step,before.step);
 await f.receive('/pausar');assert.equal((await f.state()).status,'paused');await f.receive('/continuar');assert.equal((await f.state()).status,'collecting');assert.equal((await f.state()).answers.businessName,'Empresa de teste');assert.equal((await f.state()).step,before.step);
 before=await f.state();await f.service.pauseAdmin('root',f.prospect.id,{expectedRevision:before.revision});assert.equal((await f.receive('/continuar')).handled,false);
 const paused=await f.state();await f.service.prepareAdmin('root',{prospectId:f.prospect.id,expectedRevision:paused.revision,confirmContact:true});assert.equal((await f.state()).answers.businessName,'Empresa de teste');
 assert.equal((await f.receive('/empresa')).handled,false);assert.equal((await f.state()).status,'paused');
});

test('hotel receives category-specific questions, interruption explains project and resumes same field',async()=>{
 const f=await fixture();await f.prepare();
 for(const value of ['SIM','Pousada Exemplo','1',...answers.slice(3,7)])await f.receive(value);
 assert.match(f.sent.at(-1).text,/recepção/);
 await f.receive('Entrada 14h e saída 12h');assert.match(f.sent.at(-1).text,/capacidade, as camas/);
 const step=(await f.state()).step;
 await f.receive('Como a PirIA ajuda minha pousada?');
 assert.match(f.sent.at(-1).text,/vagas e tarifas/);assert.match(f.sent.at(-1).text,/capacidade, as camas/);
 assert.equal((await f.state()).step,step);
});
