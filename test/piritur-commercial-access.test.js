import test from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {commercialAccess} from '../src/nagabot/commercial-access.js';
import {createCatalogueService} from '../src/nagabot/catalogue.js';
import {createMemoryRepository} from '../src/nagabot/repository.js';
import {createTenantCrmService} from '../src/nagabot/crm.js';
import {createVault} from '../src/nagabot/vault.js';
import {createConfiguredPublicChat} from '../src/nagabot/public-chat.js';
import {createMemoryPublicChatBudget} from '../src/nagabot/public-chat-budget.js';
const start='2026-12-13T18:00:00.000Z',end='2026-12-28T18:00:00.000Z',now=()=>Date.parse(start);
const trial={partnerStatus:'active',trialStartedAt:start,trialEndsAt:end};
const business=(id,tenantId)=>({id,tenantId,name:'Empresa '+id,category:'hospedagem',summary:'Empresa com informações revisadas.',publicationStatus:'published',verifiedAt:'2026-12-13',sources:[{url:'https://example.com/',title:'Fonte oficial',checkedAt:'2026-12-13'}]});

test('approval and sandbox payments cannot grant visibility; trial expires at its exact deadline',()=>{
  assert.equal(commercialAccess({partnerStatus:'active'},now()).visibleUntil,null);
  assert.equal(commercialAccess(trial,now()).state,'trial');
  assert.equal(commercialAccess(trial,Date.parse(end)).state,'expired');
  assert.equal(commercialAccess(trial,now()-1).visibleUntil,null);
  assert.equal(commercialAccess({...trial,trialEndsAt:'2027-01-01T18:00:00.000Z'},now()).visibleUntil,null);
  const subscription={status:'paid',paymentConfirmed:true,environment:'sandbox',nextDueDate:'2026-12-30'};
  assert.equal(commercialAccess({partnerStatus:'active',subscription},now()).visibleUntil,null);
  assert.equal(commercialAccess({partnerStatus:'active',subscription:{...subscription,environment:'production'}},now()).state,'paid');
  assert.equal(commercialAccess({partnerStatus:'active',commercialPaidUntil:'2026-12-13'},Date.parse('2026-12-14T02:59:59.999Z')).state,'paid');
  assert.equal(commercialAccess({partnerStatus:'active',commercialPaidUntil:'2026-12-13'},Date.parse('2026-12-14T03:00:00Z')).visibleUntil,null);
});

test('commercial catalogue gates lists, counts, detail and model snapshot without deleting administrator records',async()=>{
  let clock=now();const rows=[business('trial','a'),business('unpaid','b'),business('paid','c'),business('legacy',null)];
  const catalogue=createCatalogueService({now:()=>clock,commercialOnly:true,seed:rows,repository:{listBusinesses:async()=>[],listPublicCommercialAccess:async()=>[{tenantId:'a',...trial},{tenantId:'b',partnerStatus:'active'},{tenantId:'c',partnerStatus:'active',commercialPaidUntil:'2026-12-30'}]}});
  assert.deepEqual((await catalogue.listPublic()).businesses.map(row=>row.id),['paid','trial']);
  assert.equal((await catalogue.listPartners()).total,2);assert.equal(await catalogue.getPublic('unpaid'),null);
  assert.equal((await catalogue.listPublicSnapshot()).length,2);
  clock=Date.parse(end);assert.equal((await catalogue.listPublic()).total,1);assert.equal(await catalogue.getPublic('trial'),null);
});

test('administrator grants one nonrenewable 15-day trial and records verified manual payment separately from partnership',async()=>{
  const repository=createMemoryRepository();await repository.putUser('root',{status:'active',platformRole:'superadmin',memberships:{}});
  await repository.createTenant({id:'a',name:'Empresa A',status:'active',modules:{},businessProfile:{status:'published'}});
  const crm=createTenantCrmService({repository,now,vault:createVault({masterKey:randomBytes(32)})});
  await assert.rejects(crm.saveAdmin('root','a',{startTrial:true}),{code:'invalid_crm_profile'});
  const profile=await crm.saveAdmin('root','a',{partnerStatus:'active',startTrial:true});assert.equal(profile.trialEndsAt,end);assert.equal(profile.commercialAccess.state,'trial');
  await assert.rejects(crm.saveAdmin('root','a',{startTrial:true}),{code:'invalid_crm_profile'});
  await assert.rejects(crm.saveAdmin('root','a',{trialEndsAt:'2027-12-31'}),{code:'invalid_crm_profile'});
  await assert.rejects(crm.saveAdmin('root','a',{commercialPaidUntil:'2027-01-13'}),{code:'invalid_crm_profile'});
  const paid=await crm.saveAdmin('root','a',{commercialPaidUntil:'2027-01-13',commercialPaymentNote:'Conferido manualmente, referência de teste.'});assert.equal(paid.commercialAccess.state,'paid');
  const publicRows=await repository.listPublicCommercialAccess();assert.equal(publicRows[0].commercialPaidUntil,'2027-01-13');assert.ok(!JSON.stringify(publicRows).includes('referência de teste'));assert.equal((await repository.listPlatformSubscriptions()).length,0);
  await repository.createTenant({id:'b',name:'Empresa B',status:'active',modules:{},businessProfile:{status:'published'}});
  let ticking=now();const realClock=createTenantCrmService({repository,now:()=>++ticking,vault:createVault({masterKey:randomBytes(32)})});
  const exact=await realClock.saveAdmin('root','b',{partnerStatus:'active',startTrial:true});assert.equal(Date.parse(exact.trialEndsAt)-Date.parse(exact.trialStartedAt),15*86400000);
});

test('public chat cannot retain an expired trial through its cached catalogue or prior business focus',async()=>{
  let clock=Date.parse(end)-1000;const record={...business('trial','a'),isPartner:true,commercialVisibleUntil:end};
  const chat=createConfiguredPublicChat({now:()=>clock,catalogue:{listPublic:async()=>{},listPublicSnapshot:async()=>[record]},demo:true,budget:createMemoryPublicChatBudget({demo:true}),env:{PIRIA_DEEPSEEK_API_KEY:'test-key-never-real'},fetchImpl:async()=>Response.json({choices:[{message:{content:'Posso ajudar com informações disponíveis.'}}]})});
  assert.equal((await chat.chat({message:'Empresa trial',requestId:'trial-before'})).sources.length,1);
  clock+=1000;const expired=await chat.chat({message:'Empresa trial',focusBusinessId:'trial',requestId:'trial-after'});assert.deepEqual(expired.sources,[]);assert.equal(expired.focusedBusinessId,null);
  clock=Date.parse(end)-1000;
  const late=createConfiguredPublicChat({now:()=>clock,catalogue:{listPublic:async()=>{},listPublicSnapshot:async()=>[record]},demo:true,budget:createMemoryPublicChatBudget({demo:true}),env:{PIRIA_DEEPSEEK_API_KEY:'test-key-never-real'},fetchImpl:async()=>{clock+=2000;return Response.json({choices:[{message:{content:'Resposta atrasada.'}}]});}});
  await assert.rejects(late.chat({message:'Empresa trial',requestId:'trial-mid-answer'}),{code:'CHAT_UNAVAILABLE'});
});
