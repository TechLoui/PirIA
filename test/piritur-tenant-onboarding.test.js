import test from 'node:test';
import assert from 'node:assert/strict';
import {createMemoryRepository} from '../src/nagabot/repository.js';
import {createTenantOnboardingService} from '../src/nagabot/tenant-onboarding.js';
import {tenantMediaObjectPath} from '../src/nagabot/adapters/tenant-media-storage.js';

async function fixture() {
  const repository = createMemoryRepository();
  for (const id of ['a','b']) await repository.createTenant({id,name:id,status:'active',businessProfile:{version:'v1',photos:[],website:'',instagram:''},onboardingRequests:[
    {id:'photos',label:'Fotos',details:'Envie suas fotos.',action:'media',status:'pending'},
    {id:'official-channel',label:'Canal oficial',details:'Informe o canal.',action:'profile',status:'pending'},
    {id:'review-information',label:'Confira os dados',details:'Revise seu cadastro.',action:'profile',status:'pending'},
  ]});
  for (const [uid,memberships] of [['owner',{a:'admin'}],['operator',{a:'operator'}],['other',{b:'admin'}]]) await repository.putUser(uid,{status:'active',memberships});
  return {repository,service:createTenantOnboardingService({repository,now:()=>Date.parse('2026-12-04T12:00:00Z')}),raw:{confirm:true,expectedVersion:'v1'}};
}
test('only this tenant administrator can read or acknowledge its pending information',async()=>{
  const f=await fixture();assert.equal((await f.service.get('owner','a')).requests.length,3);
  for(const actor of ['operator','other']) {await assert.rejects(f.service.get(actor,'a'),{status:403});await assert.rejects(f.service.acknowledge(actor,'a','review-information',f.raw),{status:403});}
});
test('photos and official channel require concrete data, not just a button click',async()=>{
  const f=await fixture();
  await assert.rejects(f.service.acknowledge('owner','a','photos',f.raw),{code:'onboarding_photos_required'});
  await assert.rejects(f.service.acknowledge('owner','a','official-channel',f.raw),{code:'onboarding_channel_required'});
  await f.repository.updateTenant('a',t=>({...t,businessProfile:{...t.businessProfile,photos:[{url:'https://example.test/photo.webp'}],website:'https://example.test/'}}));
  assert.equal((await f.service.get('owner','a')).requests.some(r=>r.id==='photos'),false);
  const result=await f.service.acknowledge('owner','a','official-channel',f.raw);assert.equal(result.officialChannelConfirmed,true);assert.equal(result.requests.length,1);
});
test('review acknowledgement records the actor, preserves profile and rejects stale or injected updates',async()=>{
  const f=await fixture(),before=await f.repository.getTenant('a');
  await assert.rejects(f.service.acknowledge('owner','a','review-information',{...f.raw,expectedVersion:'old'}),{status:409});
  await assert.rejects(f.service.acknowledge('owner','a','review-information',{...f.raw,status:'resolved'}),{status:422});
  await assert.rejects(f.service.acknowledge('owner','a','foreign-id',f.raw),{status:422});
  const result=await f.service.acknowledge('owner','a','review-information',f.raw);assert.equal(result.requests.length,2);
  const after=await f.repository.getTenant('a');assert.deepEqual(after.businessProfile,before.businessProfile);assert.equal(after.onboardingRequests[2].completedBy,'owner');
  assert.equal((await f.repository.getTenant('b')).onboardingRequests[2].status,'pending');
  assert.deepEqual(await f.service.acknowledge('owner','a','review-information',f.raw),result);
});

test('a missing original logo is requested until the managed brand asset is ready',async()=>{
  const f=await fixture();
  await f.repository.updateTenant('a',t=>({...t,onboardingRequests:[{id:'logo',label:'Envie a logo oficial',details:'Use o arquivo da sua marca.',action:'branding',status:'pending'},...t.onboardingRequests]}));
  assert.equal((await f.service.get('owner','a')).requests[0].id,'logo');
  await assert.rejects(f.service.acknowledge('owner','a','logo',f.raw),{code:'onboarding_logo_required'});
  await f.repository.updateTenant('a',t=>({...t,branding:{version:'logo-v1',logo:{id:'managed-logo'}}}));
  assert.equal((await f.service.get('owner','a')).requests[0].id,'logo');
  await assert.rejects(f.service.acknowledge('owner','a','logo',f.raw),{code:'onboarding_logo_required'});
  const id='12345678-1234-1234-1234-123456789abc',version='22345678-1234-1234-1234-123456789abc';
  const logo={id,version,tenantId:'a',status:'ready',objectPath:tenantMediaObjectPath('a',id),sha256:'a'.repeat(64),sizeBytes:100,generation:'1',owner:'32345678-1234-1234-1234-123456789abc',uploadedBy:'owner',width:180,height:130,attribution:'Logo original do estabelecimento',rightsConfirmedAt:'2026-12-04T12:00:00Z',displayTone:'light'};
  await f.repository.updateTenant('a',t=>({...t,branding:{version,logo,history:[logo]}}));
  assert.equal((await f.service.get('owner','a')).requests.some(r=>r.id==='logo'),false);
  await f.service.acknowledge('owner','a','logo',f.raw);
  assert.equal((await f.repository.getTenant('a')).onboardingRequests[0].status,'resolved');
});
