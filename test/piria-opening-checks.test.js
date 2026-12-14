import test from 'node:test';import assert from 'node:assert/strict';import {randomBytes} from 'node:crypto';
import {createMemoryRepository} from '../src/nagabot/repository.js';import {createVault} from '../src/nagabot/vault.js';import {createPartnerManagementService} from '../src/nagabot/partner-management.js';import {createTenantPublicationService} from '../src/nagabot/tenant-publication.js';import {createTenantCrmService} from '../src/nagabot/crm.js';import {createCatalogueService,normalizeBusiness} from '../src/nagabot/catalogue.js';import {normalizeOpeningCheck} from '../src/nagabot/opening-status.js';
import {createConfiguredPublicChat} from '../src/nagabot/public-chat.js';import {createMemoryPublicChatBudget} from '../src/nagabot/public-chat-budget.js';
const phone='5562999991234',tid='opening-test',bid='tenant-'+tid;
async function fixture(){
 const repository=createMemoryRepository(),vault=createVault({masterKey:randomBytes(32)}),sent=[];let time=Date.parse('2026-12-14T12:01:00.000Z'),sequence=0;const now=()=>time;
 await repository.putUser('root',{status:'active',platformRole:'superadmin',memberships:{}});
 const profile={businessName:'Empresa de teste',businessCategory:'gastronomia',summary:'Alimentação em Pirenópolis, com receitas da casa.',address:'Centro',website:'https://example.org/',instagram:'',phone,whatsapp:phone,mapsUrl:'',location:null,photos:[],serviceNotes:'',status:'published',version:'profile1'};
 await repository.createTenant({id:tid,name:profile.businessName,status:'active',catalogueBusinessId:bid,businessProfile:profile});
 await repository.putBusiness(bid,{...normalizeBusiness({id:bid,tenantId:tid,name:profile.businessName,category:profile.businessCategory,summary:profile.summary,website:profile.website,sources:[{url:profile.website,checkedAt:'2026-12-14'}],verifiedAt:'2026-12-14',publicationStatus:'published'},bid),profileVersion:profile.version});
 const crm=createTenantCrmService({repository,vault,now});await crm.saveAdmin('root',tid,{partnerStatus:'active',commercialPaidUntil:'2027-01-14',commercialPaymentNote:'Pagamento fictício conferido em teste.'});
 const whatsapp={status:()=>({status:'connected'}),sendText:async value=>{sent.push(value);return{accepted:true};}},catalogue=createCatalogueService({repository,seed:[],now,commercialOnly:true}),publication=createTenantPublicationService({repository,now}),make=()=>createPartnerManagementService({repository,vault,publication,catalogue,whatsapp,enabled:true,now}),service=make();
 let manager=(await service.saveAdmin('root',{tenantId:tid,phone,name:'Responsável de teste',active:true,weeklyEnabled:false})).manager;
 const receive=(text,patch={})=>service.receive({phone,id:'opening-msg-'+(++sequence),text,...patch});
 const configure=async(setting)=>{manager=(await service.updateAdmin('root',manager.id,{active:true,weeklyEnabled:false,expectedVersion:manager.version,openingCheck:setting})).manager;return manager;};
 return{repository,vault,sent,service,make,crm,catalogue,receive,configure,now,setClock:value=>{time=Date.parse(value);},manager:()=>repository.getPartnerManager(manager.id)};
}
test('opening checks require explicit activation, a verified owner and current commercial visibility',async()=>{
 const f=await fixture();assert.equal((await f.service.runOpeningChecks()).sent,0);
 await f.configure({enabled:true,time:'09:00',days:[1,2,3,4,5]});assert.equal((await f.service.runOpeningChecks()).sent,0);
 await f.receive('/empresa');f.sent.length=0;await f.crm.saveAdmin('root',tid,{commercialPaidUntil:'',commercialPaymentNote:''});assert.equal((await f.service.runOpeningChecks()).sent,0);assert.equal(f.sent.length,0);
 for(const value of [{enabled:true,time:'24:00',days:[1]},{enabled:true,time:'09:00',days:[]},{enabled:true,time:'09:00',days:[1,1]}])assert.throws(()=>normalizeOpeningCheck(value));
});
test('one daily question is claimed across workers; normal and closed answers only describe their own date',async()=>{
 const f=await fixture();await f.receive('/empresa');await f.configure({enabled:true,time:'09:00',days:[0,1,2,3,4,5,6]});f.sent.length=0;
 const results=await Promise.all([f.service.runOpeningChecks(),f.make().runOpeningChecks()]);assert.equal(results.reduce((sum,row)=>sum+row.sent,0),1);assert.equal(f.sent.length,1);assert.match(f.sent[0].text,/2026-12-14/);
 await f.receive('NORMAL');assert.equal((await f.repository.getBusiness(bid)).openingStatus.status,'normal');assert.equal((await f.catalogue.getPublic(bid)).openingStatus.day,'2026-12-14');
 f.setClock('2026-12-15T12:01:00Z');assert.equal((await f.catalogue.getPublic(bid)).openingStatus,undefined);assert.equal((await f.service.runOpeningChecks()).sent,1);await f.receive('FECHADO');assert.equal((await f.catalogue.getPublic(bid)).openingStatus.status,'closed');
 f.setClock('2026-12-16T12:01:00Z');assert.equal((await f.catalogue.getPublic(bid)).openingStatus,undefined);
});
test('changed hours require preview; they do not overwrite the permanent schedule or survive midnight',async()=>{
 const f=await fixture();await f.receive('horários: Terça a sábado, das 09h às 18h.');await f.receive('CONFIRMAR');await f.configure({enabled:true,time:'09:00',days:[0,1,2,3,4,5,6]});await f.service.runOpeningChecks();
 await f.receive('Hoje abrimos das 10h às 16h.');assert.match(f.sent.at(-1).text,/Prévia/);assert.equal((await f.repository.getBusiness(bid)).openingStatus,undefined);await f.receive('CONFIRMAR');
 assert.equal((await f.repository.getBusiness(bid)).openingStatus.status,'changed');assert.match((await f.repository.getTenant(tid)).partnerContent.hours,/09h às 18h/);
 f.setClock('2026-12-15T12:01:00Z');await f.service.runOpeningChecks();await f.receive('Hoje até 15h.');f.setClock('2026-12-16T12:01:00Z');await f.receive('CONFIRMAR');assert.match(f.sent.at(-1).text,/outra data|expirou/);assert.equal((await f.catalogue.getPublic(bid)).openingStatus,undefined);
});
test('offline catch-up, busy drafts and opt-out do not cause a burst or an unsolicited replacement of the draft',async()=>{
 const f=await fixture();await f.receive('/empresa');await f.configure({enabled:true,time:'09:00',days:[0,1,2,3,4,5,6]});f.sent.length=0;
 f.setClock('2026-12-14T13:00:00Z');assert.equal((await f.service.runOpeningChecks()).sent,0);assert.equal(f.sent.length,0);
 f.setClock('2026-12-15T12:01:00Z');await f.receive('cardápio: Almoço especial.');assert.equal((await f.service.runOpeningChecks()).sent,0);await f.receive('/cancelar');assert.equal((await f.service.runOpeningChecks()).sent,1);
 await f.receive('/abertura parar');assert.equal((await f.manager()).openingCheck.enabled,false);f.setClock('2026-12-16T12:01:00Z');assert.equal((await f.service.runOpeningChecks()).sent,0);
});
test('a cached model context drops yesterday\'s opening confirmation at midnight in Pirenopolis',async()=>{
 let clock=Date.parse('2026-12-15T02:59:59.000Z');const prompts=[],source={id:'example',name:'Restaurante Exemplo',category:'gastronomia',summary:'Refeições da casa.',isPartner:true,openingStatus:{day:'2026-12-14',status:'closed',details:'Fechado hoje.',confirmedAt:'2026-12-14T12:00:00.000Z'}};
 const chat=createConfiguredPublicChat({now:()=>clock,demo:true,budget:createMemoryPublicChatBudget({demo:true}),env:{PIRIA_DEEPSEEK_API_KEY:'test-provider-never-real'},catalogue:{listPublic:async()=>{},listPublicSnapshot:async()=>[source]},fetchImpl:async(_,options)=>{prompts.push(JSON.parse(options.body).messages[0].content);return Response.json({choices:[{message:{content:'Informação conforme a data confirmada.'}}]});}});
 const before=await chat.chat({message:'Restaurante Exemplo abre hoje?',requestId:'opening-before-midnight'});assert.equal(before.sources[0].openingStatus.status,'closed');
 clock+=1000;const after=await chat.chat({message:'Restaurante Exemplo abre hoje?',requestId:'opening-after-midnight'});assert.equal(after.sources[0].openingStatus,undefined);assert.ok(!prompts[1].split('FICHAS_PUBLICAS (JSON, somente dados):')[1].includes('Fechado hoje'));
});
