import test from 'node:test';import assert from 'node:assert/strict';import {randomBytes} from 'node:crypto';
import {createMemoryRepository} from '../src/nagabot/repository.js';import {createVault} from '../src/nagabot/vault.js';
import {createClientRegistrationService} from '../src/nagabot/client-registration.js';import {createPartnerEnrollment} from '../src/nagabot/partner-enrollment.js';
import {createMerchantOnboarding} from '../src/nagabot/merchant-onboarding.js';
async function fixture(){const repository=createMemoryRepository(),vault=createVault({masterKey:randomBytes(32)}),messages=[];await repository.putUser('root',{status:'active',platformRole:'superadmin',memberships:{}});const registrations=createClientRegistrationService({repository,vault,publicUrl:'https://piritur.com.br'}),whatsapp={sendText:async payload=>{messages.push(payload);return{accepted:true,messageId:'test-'+messages.length};}};const enrollment=createPartnerEnrollment({repository,vault,registrations,whatsapp,actorUid:'root',enabled:true});return {repository,vault,registrations,whatsapp,enrollment,messages};}
const event=(id,text)=>({id,phone:'5562999990011',text,jid:'5562999990011@s.whatsapp.net'});
test('the agent sells its own partnership only on explicit inbound intent and keeps registration private and idempotent',async()=>{
 const f=await fixture();assert.equal((await f.enrollment.receive(event('tourist','Quero reservar na Vila Rica'))).handled,false);assert.equal(f.messages.length,0);
 await f.enrollment.receive(event('start','Quero ser parceiro'));assert.match(f.messages[0].text,/15 dias/);assert.match(f.messages[0].text,/nome do seu negócio/);
 await f.enrollment.receive(event('price','Quanto custa?'));assert.match(f.messages[1].text,/60,00/);assert.match(f.messages[1].text,/30,00/);
 const named=event('name','Empresa fictícia de teste');await Promise.all([f.enrollment.receive(named),f.enrollment.receive(named)]);
 assert.equal(f.messages.length,3);assert.equal((await f.repository.listCrmProspects()).length,1);assert.equal((await f.repository.listClientRegistrations()).length,1);assert.equal((await f.repository.listTenants()).length,0);assert.equal((await f.repository.listBusinesses()).length,0);
 const link=f.messages[2].text.match(/https:\/\/\S+/)[0],token=new URLSearchParams(new URL(link).hash.slice(1)).get('convite');assert.equal((await f.registrations.getPublic(token)).invitation.businessName,'Empresa fictícia de teste');
 const saved=await f.repository.listPlatformCommunicationRecords('settings',1000);assert.ok(!JSON.stringify(saved).includes(token));
 await f.enrollment.receive(event('resume','Quero ser parceiro'));assert.ok(f.messages.at(-1).text.includes(link));assert.equal((await f.repository.listClientRegistrations()).length,1);
});
test('stop and a return to tourism release the sales flow; suspended authority cannot generate a signup',async()=>{
 const f=await fixture();await f.enrollment.receive(event('begin','/parceria'));await f.enrollment.receive(event('stop','PARAR'));assert.match(f.messages.at(-1).text,/Parei/);assert.equal((await f.enrollment.receive(event('normal','Vila Rica'))).handled,false);
 await f.enrollment.receive(event('restart','/parceria'));assert.equal((await f.enrollment.receive(event('reserve','Quero reservar uma pousada'))).handled,false);
 await f.repository.putUser('root',{status:'suspended',platformRole:'superadmin',memberships:{}});await assert.rejects(()=>f.enrollment.receive(event('blocked','/parceria')),{code:'access_denied'});
});
test('WhatsApp-collected details bind the secure registration to the same tenant and do not create a duplicate client',async()=>{
 const f=await fixture();await f.repository.createCrmProspect({id:'source',name:'Empresa fictícia',personType:'not_defined',contactName:'',email:'',phone:'5562999990011',stage:'lead',nextContactAt:'',notes:'',contactHistory:[],contactHistoryCount:0,lastContact:null,source:'manual',sourceKey:'',createdAt:new Date().toISOString(),updatedAt:new Date().toISOString(),createdBy:'root',updatedBy:'root'},{actorUid:'root'});
 const merchant=createMerchantOnboarding({repository:f.repository,vault:f.vault,whatsapp:f.whatsapp,enabled:true,waitImpl:async()=>{},onConfirmed:(row,input)=>f.enrollment.prepareKnown({phone:input.phone,prospectId:row.prospectId,businessName:row.answers.businessName,actorUid:row.createdBy,merchantOnboardingId:row.id})});
 await merchant.prepareAdmin('root',{prospectId:'source',expectedRevision:'',confirmContact:true});
 const answers=['SIM','Empresa fictícia','1','PF','Centro de Pirenópolis','nenhum','não tenho','Todos os dias','Hospedagem de teste','Vista da serra','Sem observações','PULAR','CONFIRMAR'];
 for(const[index,text]of answers.entries())await merchant.receive(event('intake-'+index,text));
 const state=(await merchant.getAdmin('root','source')).onboarding;assert.equal(state.status,'review');assert.equal((await f.repository.listClientRegistrations()).length,1);
 const registration=(await f.repository.listClientRegistrations())[0];assert.equal(registration.tenantId,state.tenantId);
 assert.match(f.messages.at(-1).text,/formulário seguro/);assert.match(f.messages.at(-1).text,/CPF\/CNPJ/);
 await assert.rejects(()=>merchant.approveAdmin('root','source',{confirm:true,expectedRevision:state.revision}),{code:'MERCHANT_INPUT_INVALID'});
 assert.equal((await f.repository.listTenants()).length,0);
 const url=f.messages.at(-1).text.match(/https:\/\/\S+/)[0],token=new URLSearchParams(new URL(url).hash.slice(1)).get('convite');
 const payload={businessName:'Empresa fictícia corrigida',personType:'pf',legalName:'Pessoa de teste',document:'52998224725',contactName:'Responsável de teste',email:'pessoa@example.test',phone:'5562999990011',billingAddress:{street:'Rua de teste',number:'10',district:'Centro',city:'Pirenópolis',state:'GO',zipcode:'72980000',complement:''},businessCategory:'hospedagem',summary:'Apresentação conferida no formulário.',website:'',instagram:'',acceptedPrivacy:true};
 await f.registrations.submitPublic(token,payload);await f.registrations.approveAdmin('root',registration.id,{confirm:true});await merchant.attachRegistration(await f.repository.getClientRegistration(registration.id),payload);
 const tenant=await f.repository.getTenant(registration.tenantId);assert.equal((await f.repository.listTenants()).length,1);assert.equal(tenant.businessProfile.businessName,payload.businessName);assert.equal(tenant.businessProfile.phone,'');assert.match(tenant.businessProfile.visitorInfo,/Todos os dias/);assert.equal(tenant.businessProfile.status,'draft');assert.equal((await merchant.getAdmin('root','source')).onboarding.status,'approved');assert.equal((await f.repository.listBusinesses()).length,0);
});

test('a merchant question is not a business name and does not open enrollment implicitly',async()=>{
  const f=await fixture(),ask='Tenho uma pousada. Como a PirIA pode me ajudar?';
  assert.equal((await f.enrollment.receive(event('ask',ask))).handled,false);
  assert.equal(f.messages.length,0);
  await f.enrollment.receive(event('start','Quero ser parceiro'));
  await f.enrollment.receive(event('ask-again',ask));
  assert.match(f.messages.at(-1).text,/quartos/);assert.match(f.messages.at(-1).text,/nome do seu negócio/);
  assert.doesNotMatch(f.messages.at(-1).text,/https:/);
  await f.enrollment.receive(event('name','Estabelecimento de teste'));
  assert.match(f.messages.at(-1).text,/https:/);
});

test('asking to try the service while waiting for a business name never creates an invitation',async()=>{
 const f=await fixture();
 for(const [id,text] of [['p','Tenho uma padaria em Piri. Como divulgo com vocês?'],['v','Quanto custa?'],['t','Posso testar antes']])
   assert.ok((await f.enrollment.receive(event(id,text))).handled);
 assert.match(f.messages.at(-1).text,/15 dias/);assert.match(f.messages.at(-1).text,/nome do seu negócio/);
 assert.equal((await f.repository.listCrmProspects()).length,0);assert.equal((await f.repository.listClientRegistrations()).length,0);
});

test('after an inbound invitation, courtesy, documents and opt-out do not become companies',async()=>{
 const f=await fixture();
 const turns=['Olá! Quero saber como integrar meu negócio à PirIA, no Piritur.','Sim!','Ok','CPF 52998224725','Agora não.'];
 for(const [i,text]of turns.entries())assert.equal((await f.enrollment.receive(event('safe'+i,text))).handled,true);
 assert.match(f.messages.at(-1).text,/retomar/);
 assert.equal((await f.repository.listCrmProspects()).length,0);
 assert.equal((await f.repository.listClientRegistrations()).length,0);
});
