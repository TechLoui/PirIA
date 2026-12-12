import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import {createMemoryRepository} from '../src/nagabot/repository.js';
import {createTenantWorkspaceService} from '../src/nagabot/tenant-workspace.js';
import {createAgentTestPages} from '../src/nagabot/agent-test-pages.js';
import {createAgentTestApi,createAgentTestShell,createAgentTestRedirect} from '../src/nagabot/agent-test-router.js';
import {createTenantAi} from '../src/nagabot/tenant-ai.js';

const stay={arrival:'2027-01-18',departure:'2027-01-20',adults:2,kids:0,ages:[]};
const quote={provider:'artax',readOnly:true,currency:'BRL',...stay,nights:2,available:true,totalOffers:1,checkedAt:'2026-12-12T12:00:00Z',expiresAt:'2026-12-12T12:01:00Z',rates:[{roomId:'7033',rateplanId:'4615',roomName:'Aurora',totalCents:103600}]};
async function fixture(){
 const repository=createMemoryRepository(),calls=[];let time=Date.parse('2026-12-12T12:00:00Z');
 for(const id of ['vila','other'])await repository.createTenant({id,name:id==='vila'?'Pousada Vila Rica':'Outro cliente',status:'active',modules:{ia:true,reservas:true},businessProfile:{summary:'Informações próprias da pousada.',serviceNotes:'PRIVATE_BRIEFING',reservationUrl:'https://pousada-vila-rica.artaxnet.com/',photos:[{url:'https://piritur.com.br/own.webp',caption:'Piscina'}]},privateCrm:'PRIVATE_CRM'});
 for(const[uid,memberships]of Object.entries({owner:{vila:'admin'},operator:{vila:'operator'},stranger:{other:'admin'}}))await repository.putUser(uid,{status:'active',memberships});
 const ai={status:()=>({configured:true}),preview:async args=>{calls.push({type:'ai',...args});return{reply:'Resposta da Vila Rica.',requestId:args.requestId};}},pms={readiness:async()=>({available:true}),getAvailability:async args=>{calls.push({type:'quote',...args});return quote;}};
 const workspace=createTenantWorkspaceService({repository,ai,pms,now:()=>time}),service=createAgentTestPages({repository,workspace,ai,pms,signingKey:Buffer.alloc(32,7),now:()=>time});
 const create=async()=>{const state=await service.get('owner','vila');return service.create('owner','vila',{expectedVersion:state.link.version,expiresInDays:7});};
 const tokenOf=value=>new URL(value.link.url).hash.slice(1);
 return{repository,calls,workspace,service,ai,pms,create,tokenOf,advance:ms=>{time+=ms;}};
}
test('only an authorized admin creates and reads the client link; metadata has no briefing or CRM and opens without AI I/O',async()=>{
 const f=await fixture();for(const uid of ['operator','stranger']){await assert.rejects(f.service.get(uid,'vila'),{status:403});await assert.rejects(f.service.create(uid,'vila',{expectedVersion:'',expiresInDays:7}),{status:403});}
 const link=await f.create(),metadata=await f.service.describe(f.tokenOf(link));assert.equal(metadata.name,'Pousada Vila Rica');assert.equal(metadata.bookingAvailable,true);assert.equal(metadata.photos.length,1);assert.equal(f.calls.length,0);assert.ok(!JSON.stringify(metadata).includes('PRIVATE_'));
 assert.equal(new URL(link.link.url).origin,'https://piritur.com.br');assert.equal(new URL(link.link.url).pathname,'/testar/');
 const stored=await f.repository.getTenantWorkspaceRecord('vila','settings','agent-test-page');assert.ok(!JSON.stringify(stored).includes(f.tokenOf(link)));assert.equal(new URL(link.link.url).search,'');
});

test('changing the page host preserves existing capabilities, versions and expiration',async()=>{
 const f=await fixture(),created=await f.create(),before=await f.repository.getTenantWorkspaceRecord('vila','settings','agent-test-page');
 const legacy=createAgentTestPages({repository:f.repository,workspace:f.workspace,ai:f.ai,pms:f.pms,signingKey:Buffer.alloc(32,7),publicPageUrl:'https://legacy.example/testar/',now:()=>Date.parse('2026-12-12T12:00:00Z')});
 const old=await legacy.get('owner','vila'),current=await f.service.get('owner','vila');assert.equal(new URL(old.link.url).hash,new URL(current.link.url).hash);assert.equal(current.link.version,created.link.version);assert.equal(current.link.expiresAt,created.link.expiresAt);assert.equal((await f.service.describe(f.tokenOf(old))).name,'Pousada Vila Rica');assert.deepEqual(await f.repository.getTenantWorkspaceRecord('vila','settings','agent-test-page'),before);
});

test('the backend redirects old page and asset URLs to Hostinger without serving the HTML',async()=>{
 const app=express();app.use('/testar',createAgentTestRedirect({publicPageUrl:'https://piritur.com.br/testar/'}));const server=await new Promise(resolve=>{const s=app.listen(0,'127.0.0.1',()=>resolve(s));});
 try{for(const[path,location]of [['/testar/','https://piritur.com.br/testar/'],['/testar/client-chat.js','https://piritur.com.br/testar/client-chat.js'],['/testar/agent-test.css','https://piritur.com.br/testar/agent-test.css']]){const r=await fetch('http://127.0.0.1:'+server.address().port+path,{redirect:'manual'});assert.equal(r.status,302);assert.equal(r.headers.get('location'),location);assert.equal(r.headers.get('cache-control'),'no-store');assert.doesNotMatch(await r.text(),/class="chat-shell"|data-api=/);}}finally{await new Promise(resolve=>server.close(resolve));}
});
test('token binds the owning tenant and cannot accept caller tenant IDs or bypass permissions',async()=>{
 const f=await fixture(),token=f.tokenOf(await f.create());await f.service.message(token,{message:'Olá',requestId:'request-one',history:[]});assert.equal(f.calls[0].tenant.id,'vila');assert.equal(f.calls[0].user.uid,'owner');
 for(const extra of [{tenantId:'other'},{user:{uid:'stranger'}}])await assert.rejects(f.service.message(token,{message:'Olá',requestId:'bad',history:[],...extra}),{status:422});
 const [payload,signature]=token.split('.'),claims=JSON.parse(Buffer.from(payload,'base64url'));claims.t='other';const forged=Buffer.from(JSON.stringify(claims)).toString('base64url')+'.'+signature;
 for(const bad of [forged,token.slice(0,-1)+(token.endsWith('a')?'b':'a'),'x',null])await assert.rejects(f.service.describe(bad),{status:404});
 const result=await f.service.quote(token,stay);assert.equal(f.calls[1].tenantId,'vila');assert.equal(result.booking.rates[0].totalCents,103600);assert.equal(result.booking.handoff.reservationCreated,false);
 await assert.rejects(f.service.quote(token,{...stay,tenantId:'other'}),{status:422});
});
test('rotation, revocation, expiry, module suspension and creator revocation invalidate capabilities',async()=>{
 const f=await fixture(),first=await f.create(),old=f.tokenOf(first),next=await f.create();await assert.rejects(f.service.describe(old),{status:404});
 await assert.rejects(f.service.revoke('owner','vila',{confirm:true,expectedVersion:first.link.version}),{status:409});await f.service.revoke('owner','vila',{confirm:true,expectedVersion:next.link.version});await assert.rejects(f.service.describe(f.tokenOf(next)),{status:404});
 let link=await f.create();f.advance(8*86400000);await assert.rejects(f.service.describe(f.tokenOf(link)),{status:404});
 link=await f.create();await f.repository.updateTenant('vila',t=>({...t,modules:{...t.modules,ia:false}}));await assert.rejects(f.service.describe(f.tokenOf(link)),{status:404});
 await f.repository.updateTenant('vila',t=>({...t,modules:{...t.modules,ia:true}}));await f.repository.putUser('owner',{status:'active',memberships:{}});await assert.rejects(f.service.describe(f.tokenOf(link)),{status:404});
});
test('link revocation during AI or quote prevents delivering the result',async()=>{
 for(const kind of ['message','quote']){
  const f=await fixture(),link=await f.create(),token=f.tokenOf(link),method=kind==='message'?'preview':'bookingQuote';
  f.workspace[method]=async()=>{await f.service.revoke('owner','vila',{confirm:true,expectedVersion:link.link.version});return kind==='message'?{reply:'Private answer'}:{booking:quote};};
  await assert.rejects(kind==='message'?f.service.message(token,{message:'Olá',requestId:'revoked',history:[]}):f.service.quote(token,stay),{status:404});
 }
});
test('API serves only the public shell and token-scoped actions; origin and payload checks precede model I/O',async()=>{
 const f=await fixture(),token=f.tokenOf(await f.create()),app=express();app.use('/testar',createAgentTestShell());app.use('/api/piria/agent-test',createAgentTestApi({service:()=>f.service,origins:['https://piritur.com.br']}));app.use((e,_req,res,_next)=>res.status(e.status||500).json({error:e.message}));
 const server=await new Promise(resolve=>{const s=app.listen(0,'127.0.0.1',()=>resolve(s));});const base='http://127.0.0.1:'+server.address().port;
 try{
  let r=await fetch(base+'/testar/');assert.equal(r.status,200);assert.match(await r.text(),/data-api="\/api\/piria\/agent-test"/);assert.equal(r.headers.get('cache-control'),'no-store');
  for(const file of ['client-chat.js','agent-test.css'])assert.equal((await fetch(base+'/testar/'+file)).status,200);
  assert.equal((await fetch(base+'/api/piria/agent-test')).status,404);
  r=await fetch(base+'/api/piria/agent-test',{headers:{'X-Agent-Test-Token':token}});assert.equal((await r.json()).name,'Pousada Vila Rica');
  const request={method:'POST',headers:{'Content-Type':'application/json','X-Agent-Test-Token':token},body:JSON.stringify({action:'message',message:'Oi',history:[],requestId:'http-one'})};
  assert.equal((await fetch(base+'/api/piria/agent-test',{...request,headers:{...request.headers,Origin:'https://evil.test'}})).status,403);assert.equal(f.calls.length,0);
  r=await fetch(base+'/api/piria/agent-test',{...request,headers:{...request.headers,Origin:'https://piritur.com.br'}});assert.equal(r.status,200);assert.equal(f.calls.length,1);
  assert.equal((await fetch(base+'/api/piria/agent-test',{...request,headers:{...request.headers,Origin:'https://piritur.com.br'},body:JSON.stringify({action:'message',tenantId:'other'})})).status,422);
 }finally{await new Promise(r=>server.close(r));}
});
test('structured quote is retained on a completed AI receipt so a retry never repeats model or PMS calls',async()=>{
 const f=await fixture();await f.repository.updateTenantWorkspaceRecord('vila','settings','main',()=>({id:'main',tenantId:'vila',ai:{enabled:true,dailyLimit:20}}),{internal:true});let models=0,pmsCalls=0;
 const ai=createTenantAi({repository:f.repository,now:()=>Date.parse('2026-12-12T12:00:00Z'),env:{PIRIA_DEEPSEEK_API_KEY:'fake-test-secret'},pms:{readiness:async()=>({available:true}),getAvailability:async()=>{pmsCalls++;return quote;}},fetchImpl:async()=>{models++;return new Response(JSON.stringify({choices:[{message:models===1?{role:'assistant',content:null,tool_calls:[{id:'call-one',type:'function',function:{name:'consultar_disponibilidade',arguments:JSON.stringify(stay)}}]}:{role:'assistant',content:'Encontrei a Aurora para sua estadia.'}}]}),{headers:{'content-type':'application/json'}});}});
 const request={user:{uid:'owner'},tenant:{id:'vila'},message:'Consulte 18 a 20 de janeiro de 2027, 2 adultos e nenhuma criança.',history:[],requestId:'quote-retry'};
 const first=await ai.preview(request),retry=await ai.preview(request);assert.equal(first.booking.rates[0].totalCents,103600);assert.deepEqual(retry.booking,first.booking);assert.equal(retry.cached,true);assert.equal(models,2);assert.equal(pmsCalls,1);
});
