import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { randomBytes } from 'node:crypto';
import { createNagabotApp } from '../src/nagabot/app.js';
import { createMemoryRepository } from '../src/nagabot/repository.js';
import { createVault } from '../src/nagabot/vault.js';
import { normalizeBusiness } from '../src/nagabot/catalogue.js';

test('HTTP triage requires the platform admin and same origin; clients cannot read or forge approval evidence', async()=>{
  const repository=createMemoryRepository();
  await repository.putUser('admin',{uid:'admin',email:'admin@example.org',status:'active',platformRole:'superadmin',memberships:{}});
  await repository.putUser('client',{uid:'client',email:'client@example.org',status:'active',platformRole:null,memberships:{}});
  const business=normalizeBusiness({id:'local',name:'Pousada Exemplo',category:'hospedagem',address:'Rua do Rosário, 10',website:'https://pousada-exemplo.com.br/',phone:'+5562999991234',sources:[{url:'https://pousada-exemplo.com.br/',checkedAt:'2026-12-03'}],publicationStatus:'draft',photos:[{url:'https://pousada-exemplo.com.br/foto.webp',sourceUrl:'https://pousada-exemplo.com.br/',reviewStatus:'pending',displayAllowed:false}]},'local');
  await repository.putBusiness('local',{...business,updatedBy:'piria-research-import'});
  let sourceChecks=0;
  const services=createNagabotApp({repository,vault:createVault({masterKey:randomBytes(32)}),auth:{demo:false,verify:async req=>req.headers['x-user']?{uid:req.headers['x-user']}:null},publicUrl:'https://piritur.com.br/painel/',catalogueOptions:{seed:[]},triageOptions:{networkEnabled:true,loadConflictSeeds:async()=>[],checkSource:async record=>{
    sourceChecks++;return{url:record.website,checkedAt:new Date().toISOString(),kind:'official',identityConfirmed:true,localityConfirmed:true,fields:{name:record.name,category:record.category,address:record.address,phone:record.phone,website:record.website}};
  }}});
  const server=services.app.listen(0,'127.0.0.1');await once(server,'listening');
  const base='http://127.0.0.1:'+server.address().port;
  const request=(path,{user='admin',body,origin='https://piritur.com.br'}={})=>fetch(base+path,{method:body===undefined?'GET':'POST',headers:{...(user?{'x-user':user}:{}),...(body!==undefined?{'Content-Type':'application/json',Origin:origin}:{})},...(body!==undefined?{body:JSON.stringify(body)}:{})});
  try{
    assert.equal((await request('/api/nagabot/admin/catalogue/triage',{user:''})).status,401);
    assert.equal((await request('/api/nagabot/admin/catalogue/triage',{user:'client'})).status,403);
    const initial=await request('/api/nagabot/admin/catalogue/triage');assert.equal(initial.status,200);assert.equal((await initial.json()).summary.incomplete,1);assert.equal(sourceChecks,0);
    assert.equal((await request('/api/nagabot/admin/catalogue/triage/run',{body:{limit:20},origin:'https://attacker.example'})).status,403);
    assert.equal((await request('/api/nagabot/admin/catalogue/triage/run',{user:'client',body:{limit:20}})).status,403);
    assert.equal((await request('/api/nagabot/admin/catalogue/triage/run',{body:{limit:20,evidence:[{trustedIndividual:true}]}})).status,422);
    assert.equal((await request('/api/nagabot/admin/catalogue/triage/run',{body:{limit:21}})).status,422);
    const started=await request('/api/nagabot/admin/catalogue/triage/run',{body:{limit:20}});assert.equal(started.status,202);assert.ok((await started.json()).run.id);
    await services.catalogueTriage.waitForIdle();
    const finished=await(await request('/api/nagabot/admin/catalogue/triage?status=ready')).json();
    assert.equal(finished.run.status,'complete');assert.equal(finished.run.approved,1);assert.equal(finished.records.length,1);assert.ok(finished.records[0].appliedAt);assert.equal(sourceChecks,1);
    const publicResult=await(await request('/api/piria/catalogue',{user:''})).json();assert.equal(publicResult.total,0,'Research approval alone cannot promote a partner on the website');
    const knowledge=await services.catalogue.listPublic();assert.equal(knowledge.total,0,'Editorial approval does not replace a trial or payment');
    const retained=await services.catalogue.recordsAdmin('admin');assert.equal(retained.length,1);assert.equal(retained[0].publicationStatus,'published');assert.equal(retained[0].photos[0].displayAllowed,false);
  }finally{await services.catalogueTriage.close();server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}
});
