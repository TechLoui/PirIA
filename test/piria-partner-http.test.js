import test from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {randomBytes,randomUUID} from 'node:crypto';
import {createNagabotApp} from '../src/nagabot/app.js';
import {createMemoryRepository} from '../src/nagabot/repository.js';
import {createVault} from '../src/nagabot/vault.js';

test('partner configuration and reports require scoped authentication; public counters cannot forge a sale or recommendation',async()=>{
 const repository=createMemoryRepository();
 for(const [uid,memberships,platformRole] of [['root',{},'superadmin'],['owner',{vagafogo:'admin'},'tenant'],['other',{other:'admin'},'tenant']])await repository.putUser(uid,{uid,status:'active',memberships,platformRole});
 await repository.createTenant({id:'vagafogo',name:'Vagafogo',status:'active',catalogueBusinessId:'tenant-vagafogo',businessProfile:{businessName:'Vagafogo',status:'published',version:'profile1'}});
 await repository.putBusiness('tenant-vagafogo',{id:'tenant-vagafogo',tenantId:'vagafogo',publicationStatus:'published',profileVersion:'profile1'});
 await repository.putTenantCrm('vagafogo',{id:'vagafogo',tenantId:'vagafogo',personType:'pj',stage:'active',partnerStatus:'active',isFeatured:false,paymentMethod:'not_defined',legalName:'',contactName:'',email:'',phone:'',nextContactDate:'',notes:'',sealedDocument:null,documentVersion:'',documentMasked:''});
 const services=createNagabotApp({repository,vault:createVault({masterKey:randomBytes(32)}),auth:{demo:false,verify:async req=>req.get('x-user')?{uid:req.get('x-user')}:null},publicUrl:'https://piritur.com.br/painel/',catalogueOptions:{seed:[]}}),server=services.app.listen(0,'127.0.0.1');await once(server,'listening');
 const base='http://127.0.0.1:'+server.address().port,request=(path,{user='root',body,method=body===undefined?'GET':'POST',origin='https://piritur.com.br',headers={}}={})=>fetch(base+path,{method,headers:{...(user?{'x-user':user}:{}),Origin:origin,...(body===undefined?{}:{'Content-Type':'application/json'}),...headers},...(body===undefined?{}:{body:JSON.stringify(body)})});
 try{
  const managers='/api/nagabot/admin/partner-managers';assert.equal((await request(managers,{user:''})).status,401);assert.equal((await request(managers,{user:'owner'})).status,403);
  const input={tenantId:'vagafogo',phone:'+55 62 9115-0376',name:'Responsável Vagafogo',active:true,weeklyEnabled:true};
  assert.equal((await request(managers,{body:input,origin:'https://attacker.example'})).status,403);
  const saved=await request(managers,{body:input});assert.equal(saved.status,200);const m=(await saved.json()).manager;assert.equal(m.verifiedAt,null);assert.equal(m.phone,undefined);assert.equal(m.sealedPhone,undefined);
  assert.equal((await request(managers+'/'+m.id,{method:'PUT',body:{active:false,weeklyEnabled:true,expectedVersion:'stale'}})).status,409);
  assert.equal((await request('/api/nagabot/tenants/vagafogo/partner-metrics?from=2026-12-01&to=2026-12-10',{user:'other'})).status,403);
  assert.equal((await request('/api/nagabot/tenants/vagafogo/partner-metrics?from=2026-02-31&to=2026-03-01',{user:'owner'})).status,422);
  const event={businessId:'tenant-vagafogo',type:'profile_view',visit:randomUUID()},path='/api/piria/events';
  assert.equal((await request(path,{user:'',body:event,origin:'https://attacker.example'})).status,403);assert.equal((await request(path,{user:'',body:{...event,type:'recommendation'}})).status,422);
  assert.equal((await request(path,{user:'',body:{...event,tenantId:'other'}})).status,422);
  assert.equal((await request(path,{user:'',body:event})).status,204);assert.equal((await request(path,{user:'',body:event})).status,204);
  const today=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
  const report=await(await request('/api/nagabot/tenants/vagafogo/partner-metrics?from='+today+'&to='+today,{user:'owner'})).json();assert.equal(report.counts.profile_view,1);assert.equal(report.counts.recommendation,0);
 }finally{server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}
});
