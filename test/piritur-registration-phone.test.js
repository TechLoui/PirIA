import test from 'node:test';import assert from 'node:assert/strict';import {randomBytes} from 'node:crypto';
import {createMemoryRepository} from '../src/nagabot/repository.js';import {createVault} from '../src/nagabot/vault.js';
import {createClientRegistrationService} from '../src/nagabot/client-registration.js';import {createRegistrationPhone} from '../src/nagabot/registration-phone.js';
import {createRegistrationAccessDelivery} from '../src/nagabot/registration-access-delivery.js';import {createTenantAccessService} from '../src/nagabot/tenant-access.js';
const data=()=>({businessName:'Empresa fictícia de teste',personType:'pf',legalName:'Pessoa de teste',document:'52998224725',contactName:'Responsável de teste',email:'responsavel@example.test',phone:'+55 62 99999-9999',billingAddress:{street:'Rua de teste',number:'10',district:'Centro',city:'Pirenópolis',state:'GO',zipcode:'72980000',complement:''},businessCategory:'hospedagem',summary:'Cadastro privado de teste.',website:'',instagram:'',acceptedPrivacy:true});
async function fixture(){
 const repository=createMemoryRepository(),vault=createVault({masterKey:randomBytes(32)}),messages=[],identities=new Map();let clock=Date.parse('2026-12-14T15:00:00Z'),connected=true,uncertain=false;
 await repository.putUser('root',{status:'active',platformRole:'superadmin',memberships:{}});
 const now=()=>clock,whatsapp={status:()=>({status:connected?'connected':'disconnected'}),sendText:async value=>{messages.push(value);if(uncertain)throw Error('uncertain');return {accepted:true,messageId:'test-'+messages.length};}};
 const phone=createRegistrationPhone({repository,vault,whatsapp,now,generateCode:()=> '123456'});
 const identity={inspect:async({uid})=>identities.get(uid)||{found:false},create:async raw=>{const value={found:true,uid:raw.uid,email:raw.email,disabled:false,createdAt:new Date(clock).toISOString()};identities.set(raw.uid,value);return value;}};
 const access=createTenantAccessService({repository,auth:identity,publicUrl:'https://piritur.com.br/painel/',now}),delivery=createRegistrationAccessDelivery({repository,vault,tenantAccess:access,whatsapp,now});
 let service;service=createClientRegistrationService({repository,vault,publicUrl:'https://piritur.com.br',now,phoneVerification:phone,onSubmitted:row=>service.approveAdmin('root',row.id,{confirm:true}),onApproved:(row,payload)=>delivery.prepare(row,payload)});
 const invitation=await service.createAdmin('root',{businessName:data().businessName}),token=new URLSearchParams(new URL(invitation.registrationUrl).hash.slice(1)).get('convite');
 return {repository,vault,phone,access,delivery,service,token,messages,identities,invitation,advance:value=>{clock+=value;},connect:value=>{connected=value;},uncertain:value=>{uncertain=value;}};
}
test('OTP verifies ownership, creates one private client and sends one activation link, then activation can log into its own tenant',async()=>{
 const f=await fixture();assert.equal((await f.service.getPublic(f.token)).phoneVerificationRequired,true);
 await assert.rejects(()=>f.service.submitPublic(f.token,data()),{code:'REGISTRATION_PHONE_REQUIRED'});
 const sent=await f.phone.request(f.token,{phone:data().phone});assert.equal(sent.verification.status,'sent');assert.ok(!JSON.stringify(sent).includes('123456'));assert.equal(f.messages.length,1);
 const verified=await f.phone.verify(f.token,{phone:data().phone,code:'123456'});assert.equal(verified.verification.status,'verified');
 const result=await f.service.submitPublic(f.token,data());assert.equal(result.invitation.status,'approved');assert.equal(f.messages.length,2);assert.equal(f.identities.size,0);
 await f.service.submitPublic(f.token,data());await f.delivery.runDue();assert.equal(f.messages.length,2,'does not duplicate link or client');
 const registration=await f.repository.getClientRegistration(f.invitation.invitation.id),tenant=await f.repository.getTenant(registration.tenantId),crm=await f.repository.getTenantCrm(tenant.id);
 assert.equal(tenant.businessProfile.status,'draft');assert.equal(crm.partnerStatus,'inactive');assert.equal(tenant.salesEnabled,false);assert.equal((await f.repository.listBusinesses()).length,0);
 const link=f.messages[1].text.match(/https:\/\/\S+/)[0],token=new URLSearchParams(new URL(link).hash.slice(1)).get('acesso');
 assert.equal((await f.access.activatePublic(token,{password:'Only-a-test-password-2026'})).activated,true);assert.equal(f.identities.size,1);
 assert.equal((await f.repository.getTenant(tenant.id)).accessStatus,'active');
 const stored=await f.repository.listPlatformCommunicationRecords('settings',1000);assert.ok(!JSON.stringify(stored).includes('123456'));assert.ok(!JSON.stringify(stored).includes(token));
});
test('code attempts and resends are bounded, phone changes and another invitation cannot reuse proof',async()=>{
 const f=await fixture();await f.phone.request(f.token,{phone:data().phone});
 await assert.rejects(()=>f.phone.request(f.token,{phone:data().phone}),{code:'REGISTRATION_PHONE_COOLDOWN'});
 await assert.rejects(()=>f.phone.verify(f.token,{phone:'+5562988888888',code:'123456'}),{code:'REGISTRATION_PHONE_EXPIRED'});
 for(let count=0;count<5;count++)await assert.rejects(()=>f.phone.verify(f.token,{phone:data().phone,code:'000000'}),{code:'REGISTRATION_PHONE_CODE_INVALID'});
 await assert.rejects(()=>f.phone.verify(f.token,{phone:data().phone,code:'123456'}),{code:'REGISTRATION_PHONE_ATTEMPTS'});
 f.advance(60001);await f.phone.request(f.token,{phone:data().phone});await f.phone.verify(f.token,{phone:data().phone,code:'123456'});
 const other=await f.service.createAdmin('root',{businessName:'Outro convite de teste'}),otherToken=new URLSearchParams(new URL(other.registrationUrl).hash.slice(1)).get('convite');
 await assert.rejects(async()=>f.phone.requireVerified(await f.repository.getClientRegistration(other.invitation.id),data().phone),{code:'REGISTRATION_PHONE_REQUIRED'});
 await assert.rejects(()=>f.phone.verify(otherToken,{phone:data().phone,code:'123456'}),{code:'REGISTRATION_PHONE_EXPIRED'});
 f.advance(31*60000);await assert.rejects(()=>f.service.submitPublic(f.token,data()),{code:'REGISTRATION_PHONE_REQUIRED'});
});
test('a disconnected channel does not pretend to send; delivery resumes once and uncertainty never retries blindly',async()=>{
 const f=await fixture();f.connect(false);await assert.rejects(()=>f.phone.request(f.token,{phone:data().phone}),{code:'REGISTRATION_PHONE_CHANNEL_UNAVAILABLE'});assert.equal(f.messages.length,0);
 f.connect(true);await f.phone.request(f.token,{phone:data().phone});await f.phone.verify(f.token,{phone:data().phone,code:'123456'});f.connect(false);
 await f.service.submitPublic(f.token,data());assert.equal(f.messages.length,1);
 f.connect(true);await Promise.all([f.delivery.runDue(),f.delivery.runDue()]);assert.equal(f.messages.length,2);
 const second=await fixture();await second.phone.request(second.token,{phone:data().phone});await second.phone.verify(second.token,{phone:data().phone,code:'123456'});second.uncertain(true);
 await second.service.submitPublic(second.token,data());await second.delivery.runDue();await second.service.submitPublic(second.token,data());assert.equal(second.messages.length,2);
 assert.equal((await second.delivery.get(second.invitation.invitation.id)).status,'needs_review');
});
test('a known prospect cannot redirect the code to another recipient and revoked invites cannot verify',async()=>{
 const f=await fixture(),source=await f.repository.getClientRegistration(f.invitation.invitation.id);
 // Replacing immutable prospect identity is denied by the repository, so
 // create an explicitly bound private prospect and a fresh invitation.
 await f.repository.createCrmProspect({id:'prospect-test',name:'Empresa teste',personType:'not_defined',contactName:'',email:'',phone:'5562999999999',stage:'lead',nextContactAt:'',notes:'',contactHistory:[],contactHistoryCount:0,lastContact:null,source:'manual',sourceKey:'',createdAt:source.createdAt,updatedAt:source.createdAt,createdBy:'root',updatedBy:'root'},{actorUid:'root'});
 const bound=await f.service.createAdmin('root',{prospectId:'prospect-test'}),token=new URLSearchParams(new URL(bound.registrationUrl).hash.slice(1)).get('convite');
 await assert.rejects(()=>f.phone.request(token,{phone:'+55 62 98888-8888'}),{code:'REGISTRATION_PHONE_MISMATCH'});assert.equal(f.messages.length,0);
 await f.phone.request(token,{phone:data().phone});await f.service.revokeAdmin('root',bound.invitation.id,{confirm:true});await assert.rejects(()=>f.phone.verify(token,{phone:data().phone,code:'123456'}),{code:'registration_unavailable'});
});
test('expired codes and the hourly send ceiling fail without creating accounts',async()=>{
 const f=await fixture();await f.phone.request(f.token,{phone:data().phone});f.advance(600001);await assert.rejects(()=>f.phone.verify(f.token,{phone:data().phone,code:'123456'}),{code:'REGISTRATION_PHONE_EXPIRED'});assert.equal(f.identities.size,0);
 const limited=await fixture();for(let index=0;index<5;index++){await limited.phone.request(limited.token,{phone:data().phone});limited.advance(60001);}await assert.rejects(()=>limited.phone.request(limited.token,{phone:data().phone}),{code:'REGISTRATION_PHONE_SEND_LIMIT'});assert.equal(limited.messages.length,5);
});
test('queued access cannot go to a changed contact or survive revocation of its approving authority',async()=>{
 for(const change of ['contact','authority']){
  const f=await fixture();await f.phone.request(f.token,{phone:data().phone});await f.phone.verify(f.token,{phone:data().phone,code:'123456'});f.connect(false);await f.service.submitPublic(f.token,data());const registration=await f.repository.getClientRegistration(f.invitation.invitation.id);
  if(change==='contact')await f.repository.updateTenantCrm(registration.tenantId,current=>({...current,phone:'5562988888888'}));else await f.repository.putUser('root',{status:'suspended',platformRole:'superadmin',memberships:{}});
  f.connect(true);await f.delivery.runDue();assert.equal(f.messages.length,1);assert.equal((await f.delivery.get(registration.id)).status,'needs_review');
 }
});
test('old invitations can still submit for manual review but never gain unverified automatic access',async()=>{
 const f=await fixture(),legacy=createClientRegistrationService({repository:f.repository,vault:f.vault,publicUrl:'https://piritur.com.br',now:()=>Date.parse('2026-12-14T15:00:00Z')}),invite=await legacy.createAdmin('root',{businessName:'Convite antigo de teste'}),token=new URLSearchParams(new URL(invite.registrationUrl).hash.slice(1)).get('convite');
 const result=await f.service.submitPublic(token,data());assert.equal(result.invitation.status,'submitted');assert.equal((await f.repository.listTenants()).length,0);assert.equal(f.messages.length,0);
 const modern=await f.repository.getClientRegistration(f.invitation.invitation.id);assert.equal(modern.phoneVerificationRequired,true);
 await assert.rejects(()=>f.service.submitPublic(f.token,data()),{code:'REGISTRATION_PHONE_REQUIRED'});
});
