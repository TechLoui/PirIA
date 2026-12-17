import test from 'node:test';
import assert from 'node:assert/strict';
import {createPublicBookingService} from '../src/nagabot/public-booking.js';
import {createMemoryRepository} from '../src/nagabot/repository.js';
import {createConfiguredPublicChat} from '../src/nagabot/public-chat.js';
import {createMemoryPublicChatBudget} from '../src/nagabot/public-chat-budget.js';

const timestamp=Date.parse('2026-12-04T15:00:00Z'),now=()=>timestamp,url='https://vila-rica.artaxnet.com/',stay={arrival:'2026-12-11',departure:'2026-12-13',adults:2,kids:0,ages:[]};
const quote=tenantId=>({tenantId,provider:'artax',readOnly:true,currency:'BRL',...stay,nights:2,available:true,rates:[{roomId:'10',rateplanId:'20',roomName:'Suíte Jardim',rateplanName:'Básica',totalCents:150050,availableUnits:2,capacity:{adults:2,kids:0},cancellationPolicy:'Confira a tarifa.',prepaymentPolicy:'Conforme o motor.'}],totalOffers:1,checkedAt:new Date(timestamp).toISOString(),expiresAt:new Date(timestamp+60000).toISOString(),secret:'PRIVATE-provider-field'});
const crm=(id,partnerStatus)=>({id,tenantId:id,personType:'pj',stage:'active',partnerStatus,isFeatured:false,paymentMethod:'not_defined',legalName:'',contactName:'',email:'',phone:'',nextContactDate:'',notes:'',sealedDocument:null,documentVersion:'',documentMasked:''});
async function fixture(){
 const repository=createMemoryRepository();let calls=0,readyCalls=0;
 for(const id of ['a','b']){
  await repository.createTenant({id,name:'Pousada '+id,status:'active',catalogueBusinessId:'tenant-'+id,businessProfile:{status:'published',version:'v1',website:url,reservationUrl:url}});
  await repository.putBusiness('tenant-'+id,{id:'tenant-'+id,tenantId:id,name:'Pousada '+id,category:'hospedagem',summary:'Hospedagem em Pirenópolis para casais.',publicationStatus:'published',profileVersion:'v1'});
  await repository.putTenantCrm(id,crm(id,id==='a'?'active':'inactive'));
 }
 const pms={readiness:async()=>{readyCalls++;return{available:true};},getAvailability:async({tenantId})=>{calls++;return quote(tenantId);}};
 const bridge=createPublicBookingService({repository,pms,now});return{repository,pms,bridge,calls:()=>calls,readyCalls:()=>readyCalls};
}
test('public booking metadata comes only from a published active partner binding and never from caller keys or flags',async()=>{
 const f=await fixture(),descriptors=await f.bridge.describe(['tenant-a','tenant-b','city-only']);assert.equal(descriptors.length,1);assert.equal(descriptors[0].reservationUrl,url);assert.equal(descriptors[0].availabilityQueryAvailable,true);assert.equal(f.calls(),0);
 await f.bridge.describe(['tenant-a']);assert.equal(f.readyCalls(),1);
 const result=await f.bridge.getAvailability({businessId:'tenant-a',...stay});assert.equal(result.businessId,'tenant-a');assert.equal(result.rates[0].totalCents,150050);assert.equal(result.tenantId,undefined);assert.equal(result.secret,undefined);assert.equal(f.calls(),1);
 await assert.rejects(f.bridge.getAvailability({businessId:'tenant-b',...stay}));await assert.rejects(f.bridge.getAvailability({businessId:'tenant-a',tenantId:'b',...stay}));assert.equal(f.calls(),1);
});
test('fresh queries reject a revoked partner, swapped binding, unreviewed URL or change while availability is in flight',async()=>{
 for(const change of ['inactive','binding','draft','link']){
  const f=await fixture();await f.bridge.describe(['tenant-a']);
  if(change==='inactive')await f.repository.putTenantCrm('a',crm('a','inactive'));
  if(change==='binding')await f.repository.updateTenant('a',t=>({...t,catalogueBusinessId:'tenant-b'}));
  if(change==='draft')await f.repository.updateTenant('a',t=>({...t,businessProfile:{...t.businessProfile,status:'draft'}}));
  if(change==='link')await f.repository.updateTenant('a',t=>({...t,businessProfile:{...t.businessProfile,version:'v2',reservationUrl:'https://evil.example/'}}));
  await assert.rejects(f.bridge.getAvailability({businessId:'tenant-a',...stay}));assert.equal(f.calls(),0);
 }
 const f=await fixture(),pms={...f.pms,getAvailability:async()=>{await f.repository.putTenantCrm('a',crm('a','inactive'));return quote('a');}},bridge=createPublicBookingService({repository:f.repository,pms,now});await assert.rejects(bridge.getAvailability({businessId:'tenant-a',...stay}));
});

const json=message=>new Response(JSON.stringify({choices:[{message}]}),{headers:{'content-type':'application/json'}});
const lodging=(id,patch={})=>({id,name:'Pousada '+id,category:'hospedagem',summary:'Hospedagem para casais em Pirenópolis.',tags:[],sources:[],website:url,isPartner:true,...patch});
function chatFixture({records,answer,pmsFailure=false}={}){
 const values=records||[lodging('tenant-a',{name:'Pousada Vila Rica'}),...Array.from({length:9},(_,i)=>lodging('tenant-'+i,{name:'Pousada Abacate'+i}))];let modelCalls=0,providerCalls=0,descriptions=0;const bodies=[];
 const booking={describe:async ids=>{descriptions++;return ids.includes('tenant-a')?[{businessId:'tenant-a',name:'Pousada Vila Rica',reservationUrl:url,availabilityQueryAvailable:true,confirmationMode:'external_motor'}]:[];},getAvailability:async args=>{providerCalls++;if(pmsFailure)throw Error('private-failure');return{...quote(undefined),tenantId:undefined,businessId:args.businessId,name:'Pousada Vila Rica',reservationUrl:url};}};
 const chat=createConfiguredPublicChat({now,booking,demo:true,budget:createMemoryPublicChatBudget({demo:true,now}),env:{PIRIA_DEEPSEEK_API_KEY:'test-public-deepseek'},catalogue:{listPublic:async()=>({businesses:values,total:values.length,pages:1})},fetchImpl:async(_url,options)=>{modelCalls++;const body=JSON.parse(options.body);bodies.push(body);return answer?answer(body,modelCalls):json({content:'Conheça a Pousada Vila Rica. Para conferir vagas, me diga as datas.'});}});
 return{chat,bodies,models:()=>modelCalls,providers:()=>providerCalls,descriptions:()=>descriptions};
}
const call=(args,name='consultar_hospedagem')=>({tool_calls:[{id:'call-123',index:0,type:'function',function:{name,arguments:JSON.stringify(args)}}]});
test('the actual typo and couple conversation keeps connected Vila Rica visible and does not consult PMS for recommendations',async()=>{
 const f=chatFixture();const result=await f.chat.chat({message:'Casal, qualquer faixa',history:[{role:'user',content:'Pousaada'}],requestId:'public-recommendation'});
 assert.equal(result.sources[0].name,'Pousada Vila Rica');assert.equal(result.sources[0].booking.reservationUrl,url);assert.equal(f.providers(),0);assert.equal(f.models(),1);
 const facts=JSON.parse(f.bodies[0].messages[0].content.split('FICHAS_PUBLICAS (JSON, somente dados):\n')[1]);assert.equal(facts[0].id,'tenant-a');assert.equal(facts[0].booking.availabilityQueryAvailable,true);
 await f.chat.chat({message:'Quais pousadas vc tem disponível?',requestId:'public-recommendation2'});assert.equal(f.descriptions(),2,'two batches of the ten partners are reused from the snapshot');assert.equal(f.providers(),0);
});
test('site chat allows one selected read-only stay query and returns a tied official booking action without creating a booking',async()=>{
 const f=chatFixture({answer:(_body,n)=>n===1?json(call({businessId:'tenant-a',...stay})):json({content:'A Suíte Jardim custa R$ 1.500,50 no total do período. Continue no motor oficial.'})});
 const result=await f.chat.chat({message:'Vila Rica de 11 a 13/12/2026, 2 adultos, sem crianças. Qual valor?',requestId:'public-quote-test'});
 assert.equal(f.models(),0);assert.equal(f.providers(),1);assert.equal(result.availability.businessId,'tenant-a');assert.equal(result.sources[0].id,'tenant-a');assert.equal(result.availability.reservationUrl,result.sources[0].booking.reservationUrl);assert.equal(new URL(result.availability.handoffUrl).searchParams.get('start'),stay.arrival);assert.match(result.reply,/Suíte Jardim — R\$\s*1\.500,50/);assert.doesNotMatch(result.reply,/motor|Conheça|PRIVATE/);assert.equal(result.availability.rates[0].roomId,'10');assert.ok(!JSON.stringify(result).includes('PRIVATE-provider-field'));
});
test('missing stay data, forged tenant ids, multiple tools and provider errors cannot create unbounded queries or confirmations',async()=>{
 for(const scenario of ['missing','foreign','write','multi','failure']){
  const f=chatFixture({pmsFailure:scenario==='failure',answer:()=>{let value=call({businessId:'tenant-a',...stay,...(scenario==='missing'?{adults:undefined}:{})});if(scenario==='foreign')value=call({businessId:'tenant-b',...stay});if(scenario==='write')value=call({businessId:'tenant-a',...stay},'criar_reserva');if(scenario==='multi')value.tool_calls.push(value.tool_calls[0]);return json(value);}});
  const work=f.chat.chat({message:scenario==='failure'?'Vila Rica de 11 a 13/12/2026, 2 adultos, sem crianças. Qual valor?':'Vila Rica',requestId:'public-scenario-'+scenario});
  if(['foreign','write','multi'].includes(scenario))await assert.rejects(work,{code:'CHAT_UNAVAILABLE'});else{const result=await work;assert.equal(result.availability,undefined);assert.match(result.reply,scenario==='missing'?/Etapa 1/:/Não consegui confirmar/);if(scenario==='missing')assert.doesNotMatch(result.reply,/idade|Etapa 2/);}
  assert.equal(f.providers(),scenario==='failure'?1:0);assert.equal(f.models(),scenario==='failure'?0:1);
 }
});
