import test from 'node:test';import assert from 'node:assert/strict';
import {createMemoryRepository} from '../src/nagabot/repository.js';
import {createSerraConnectionService} from '../src/nagabot/serra-connection.js';
test('Serra readiness is tenant-bound, read-only and never promotes the technical checkout to commercial sales',async()=>{
 const repository=createMemoryRepository(),now=Date.now(),calls=[];
 await repository.putUser('root',{uid:'root',status:'active',platformRole:'superadmin',memberships:{}});await repository.putUser('other',{uid:'other',status:'active',memberships:{other:'admin'}});
 await repository.createTenant({id:'serra',name:'Serra do Juá',status:'active',catalogueBusinessId:'tenant-serra',businessProfile:{businessName:'Serra do Juá',website:'https://serra-do-ju-production.up.railway.app/',status:'published',version:'p1'},externalCheckout:{provider:'serra_do_jua',enabled:true,version:'c1'}});
 await repository.putBusiness('tenant-serra',{id:'tenant-serra',tenantId:'serra',publicationStatus:'published',profileVersion:'p1'});
 await repository.putTenantCrm('serra',{id:'serra',tenantId:'serra',personType:'pj',stage:'active',partnerStatus:'active',isFeatured:false,paymentMethod:'not_defined',legalName:'',contactName:'',email:'',phone:'',nextContactDate:'',notes:'',sealedDocument:null,documentVersion:'',documentMasked:''});
 let result={provider:'artax',mode:'technical_only',canBook:false,commercialRoomCount:0,commercialRateplanCount:0,checkedAt:now};const service=createSerraConnectionService({repository,env:{PIRIA_SERRA_CHECKOUT_SECRET:'s'.repeat(64)},now:()=>now,fetchImpl:async(url,options)=>{calls.push({url,options});return new Response(JSON.stringify(result),{headers:{'Content-Type':'application/json'}});}});
 await assert.rejects(service.workspace('other','serra'),{code:'tenant_access_denied'});assert.equal(calls.length,0);
 const data=await service.workspace('root','serra');assert.equal(data.connected,true);assert.equal(data.bookingEnabled,false);assert.equal(data.state,'awaiting_catalogue');assert.equal(calls[0].options.method,'GET');assert.equal(calls[0].url,'https://serra-do-ju-production.up.railway.app/api/piria-checkout/readiness');assert.ok(!JSON.stringify(data).includes('s'.repeat(64)));
 result={...result,canBook:true};await assert.rejects(service.workspace('root','serra'),{code:'SERRA_CONNECTION_UNAVAILABLE'});
 await repository.updateTenant('serra',t=>({...t,businessProfile:{...t.businessProfile,website:'https://attacker.example/'}}));const count=calls.length;await assert.rejects(service.workspace('root','serra'));assert.equal(calls.length,count);
});
