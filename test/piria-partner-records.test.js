import test from 'node:test';
import assert from 'node:assert/strict';
import {createFirestorePartnerManagementRecords} from '../src/nagabot/partner-management-records.js';

const key='a'.repeat(64),eventId='b'.repeat(64),clone=v=>v==null?v:structuredClone(v);
function fixture(){
 const data=new Map(),prefix='nagabot/main/',snap=path=>({exists:data.has(path),data:()=>clone(data.get(path)),ref:doc(path)}),doc=path=>({path,collection:n=>collection(path+'/'+n),get:async()=>snap(path)}),collection=path=>({doc:id=>doc(path+'/'+id)});let queue=Promise.resolve();
 const db={getAll:async(...refs)=>refs.map(r=>snap(r.path)),runTransaction(fn){const next=queue.then(async()=>{const writes=[],tx={get:async ref=>{assert.equal(writes.length,0,'Firestore reads must precede writes');return snap(ref.path);},set:(ref,v)=>{assert.ok(!JSON.stringify(v).includes('undefined'));writes.push([ref.path,clone(v)]);},delete:ref=>writes.push([ref.path,null])};const result=await fn(tx);for(const[path,v]of writes)v===null?data.delete(path):data.set(path,v);return result;});queue=next.catch(()=>{});return next;}};
 const put=(c,id,v)=>data.set(prefix+c+'/'+id,clone(v)),get=(c,id)=>clone(data.get(prefix+c+'/'+id));
 put('users','root',{uid:'root',status:'active',platformRole:'superadmin'});put('tenants','a',{id:'a',status:'active',catalogueBusinessId:'tenant-a',businessProfile:{version:'profile1',status:'published'},externalCheckout:{provider:'vagafogo',enabled:true}});put('businesses','tenant-a',{id:'tenant-a',tenantId:'a',publicationStatus:'published',profileVersion:'profile1'});put('tenantCrm','a',{partnerStatus:'active'});
 const manager={id:key,tenantId:'a',active:true,weeklyEnabled:true,version:'manager1',sealedPhone:{ciphertext:'sealed'},verifiedAt:'2026-12-01T12:00:00Z'};
 put('partnerManagers',key,manager);return{service:createFirestorePartnerManagementRecords({db,root:doc('nagabot/main')}),put,get,data,manager};
}
test('Firestore publication commits tenant, canonical business, event and state atomically and protects private tenant configuration',async()=>{
 const f=fixture(),write=c=>({result:{published:true},state:null,event:{id:eventId},manager:{...c.manager,lastSeenAt:'2026-12-10'},tenant:{...c.tenant,businessProfile:{...c.tenant.businessProfile,version:'profile2'}},business:{...c.business,profileVersion:'profile2'}});
 await assert.rejects(f.service.partnerManagerTransaction({id:key,eventId},c=>({...write(c),tenant:{...write(c).tenant,externalCheckout:{enabled:false}}})),{code:'PARTNER_RECORD_INVALID'});
 assert.equal(f.get('partnerManagerEvents',eventId),undefined);assert.equal(f.get('tenants','a').businessProfile.version,'profile1');
 const result=await f.service.partnerManagerTransaction({id:key,eventId},write);assert.equal(result.published,true);assert.equal(f.get('tenants','a').businessProfile.version,'profile2');assert.equal(f.get('businesses','tenant-a').profileVersion,'profile2');assert.equal(f.get('partnerManagerEvents',eventId).id,eventId);
 f.put('tenantCrm','a',{partnerStatus:'inactive'});await assert.rejects(f.service.partnerManagerTransaction({id:key,eventId},write),{code:'PARTNER_ACCESS_DENIED'});
});
test('Firestore deduplicates concurrent metrics and weekly claims and prevents cross-tenant manager rebinding',async()=>{
 const f=fixture(),metric={tenantId:'a',businessId:'tenant-a',type:'profile_view',day:'2026-12-10',eventHash:'c'.repeat(64)};
 assert.deepEqual(await Promise.all([f.service.recordPartnerMetric(metric),f.service.recordPartnerMetric(metric)]),[true,false]);assert.equal((await f.service.readPartnerMetrics('a',['2026-12-10']))[0].counts.profile_view,1);
 const args={phoneId:key,key:'2026-11-30',version:'manager1',text:'Resumo sem vendas presumidas',period:{from:'2026-11-30',to:'2026-12-06'},at:'2026-12-07T12:00:00Z'},claims=await Promise.all([f.service.claimPartnerReport(args),f.service.claimPartnerReport(args)]);assert.equal(claims.filter(c=>c.reserved).length,1);await f.service.finishPartnerReport(claims[0].report.id,'uncertain');assert.equal((await f.service.claimPartnerReport(args)).reserved,false);
 f.put('tenants','b',{id:'b',status:'active',catalogueBusinessId:'tenant-b'});f.put('tenantCrm','b',{partnerStatus:'active'});
 await assert.rejects(f.service.savePartnerManager({actorUid:'root',id:key,tenantId:'b',build:old=>({...old,tenantId:'b'})}),{code:'PARTNER_RECORD_INVALID'});assert.equal(f.get('partnerManagers',key).tenantId,'a');
});
