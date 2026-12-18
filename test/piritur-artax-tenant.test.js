import test from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {createArtaxAdapter} from '../src/nagabot/adapters/artax.js';
import {createTenantPmsService} from '../src/nagabot/tenant-pms.js';
import {createTenantAi} from '../src/nagabot/tenant-ai.js';
import {createMemoryRepository} from '../src/nagabot/repository.js';
import {createVault} from '../src/nagabot/vault.js';
const timestamp=Date.parse('2026-12-04T12:00:00Z'),now=()=>timestamp;
const json=(body,status=200,headers={})=>new Response(JSON.stringify(body),{status,headers:{'content-type':'application/json',...headers}});
const stay={arrival:'2026-12-08',departure:'2026-12-10',adults:2,kids:0,ages:[]};
const raw={tenantId:'a',kind:'pms',provider:'artax',environment:'production',credentialVersion:'v1',credentials:{apiKey:'private-test-artax-a',publicKey:'public-test-artax-a'},...stay};
const option=changes=>({room_type_id:10,rateplan_id:20,room_name:'Suíte Jardim',rateplan_name:'Tarifa flexível',price:'750.50',allots:2,capacity:{adults:2,kids:1},taxes:[],...changes});
const rooms=changes=>({rooms:{10:{20:option(changes)}}});
const model=message=>json({choices:[{message}]});
const tool=args=>({role:'assistant',content:null,tool_calls:[{id:'call-a',index:0,type:'function',function:{name:'consultar_disponibilidade',arguments:JSON.stringify(args)}}]});

test('Artax uses only the owning Bearer key and GET availability, preserves exact totals and caches repeated searches',async()=>{
 const calls=[],adapter=createArtaxAdapter({now,minIntervalMs:0,fetchImpl:async(url,options)=>{calls.push({url,options});return json(rooms());}});
 const result=await adapter.getAvailability(raw),again=await adapter.getAvailability(raw);
 assert.deepEqual(again,result);assert.equal(calls.length,1);assert.equal(result.rates[0].totalCents,75050);assert.equal(result.nights,2);
 const url=new URL(calls[0].url);assert.equal(url.origin,'https://artaxnet.com');assert.equal(url.pathname,'/pms-api/v1/rooms/availability');assert.equal(url.searchParams.get('adults'),'2');
 assert.equal(calls[0].options.method,'GET');assert.equal(calls[0].options.redirect,'error');assert.equal(calls[0].options.headers.Authorization,'Bearer '+raw.credentials.apiKey);assert.ok(!JSON.stringify(calls).includes(raw.credentials.publicKey));
 assert.equal(adapter.salesReady,false);assert.equal(adapter.createReservation,undefined);
 await adapter.getAvailability({...raw,tenantId:'b'});assert.equal(calls.length,2);
 await adapter.getAvailability({...raw,credentialVersion:'v2'});assert.equal(calls.length,3);
});

test('invalid stays and incomplete child ages stop before network; unknown schema never claims sold out',async()=>{
 let calls=0;const adapter=createArtaxAdapter({now,minIntervalMs:0,fetchImpl:async()=>{calls++;return json({unexpected:[]});}});
 for(const change of [{adults:0},{kids:1,ages:[]},{arrival:'2026-01-01'},{departure:'2026-12-08'},{ages:[7]}])await assert.rejects(adapter.getAvailability({...raw,...change}));
 assert.equal(calls,0);await assert.rejects(adapter.getAvailability(raw),{code:'ARTAX_INVALID_RESPONSE'});
 for(const change of [{room_type_id:999},{price:'1.005'},{capacity:null}]){const invalid=createArtaxAdapter({now,minIntervalMs:0,fetchImpl:async()=>json(rooms(change))});await assert.rejects(invalid.getAvailability(raw),{code:'ARTAX_INVALID_RESPONSE'});}
 const taxes=createArtaxAdapter({now,minIntervalMs:0,fetchImpl:async()=>json(rooms({taxes:[{amount:5}]}))});await assert.rejects(taxes.getAvailability(raw),{code:'ARTAX_QUOTE_REVIEW_REQUIRED'});
 const empty=createArtaxAdapter({now,minIntervalMs:0,fetchImpl:async()=>json({rooms:{}})});assert.equal((await empty.getAvailability(raw)).available,false);
});

test('Artax accepts its empty rooms list without interpreting unknown responses as no offers',async()=>{
 const query=body=>createArtaxAdapter({now,minIntervalMs:0,fetchImpl:async()=>json(body)}).getAvailability(raw);
 assert.deepEqual(await query({rooms:[]}),await query({rooms:{}}));
 for(const body of [{rooms:[option()]},{rooms:[],error:'temporarily unavailable'},{rooms:null}])
   await assert.rejects(query(body),{code:'ARTAX_INVALID_RESPONSE'});
});

test('same-key pending calls coalesce and errors, rate limits and timeout never leak the upstream body or retry',async()=>{
 let release,calls=0,time=timestamp;const adapter=createArtaxAdapter({now:()=>time,minIntervalMs:0,fetchImpl:async()=>{calls++;await new Promise(resolve=>{release=resolve;});return json(rooms());}});
 const one=adapter.getAvailability(raw),two=adapter.getAvailability(raw);release();assert.deepEqual(await one,await two);assert.equal(calls,1);
 for(const [status,code]of [[401,'ARTAX_AUTH_FAILED'],[403,'ARTAX_AUTH_FAILED'],[429,'ARTAX_RATE_LIMITED']]){
  let attempts=0;const a=createArtaxAdapter({now:()=>time,minIntervalMs:0,fetchImpl:async()=>{attempts++;return json({secret:raw.credentials.apiKey},status,{'retry-after':'120'});}});
  await assert.rejects(a.getAvailability(raw),error=>error.code===code&&!JSON.stringify(error).includes(raw.credentials.apiKey));await assert.rejects(a.getAvailability(raw));assert.equal(attempts,1);
 }
 let attempts=0;const timeout=createArtaxAdapter({now,timeoutMs:15,minIntervalMs:0,fetchImpl:async()=>{attempts++;return new Promise(()=>{});}});await assert.rejects(timeout.getAvailability(raw),{code:'ARTAX_TIMEOUT'});assert.equal(attempts,1);
 const cancelled=new AbortController();cancelled.abort();await assert.rejects(adapter.getAvailability({...raw,signal:cancelled.signal}));assert.equal(calls,1);
});

async function fixture({fetchImpl}={}){
 const repository=createMemoryRepository(),vault=createVault({masterKey:randomBytes(32)}),calls=[];
 for(const id of ['a','b']){await repository.createTenant({id,name:'Cliente '+id,status:'active',mode:'hospedagem',modules:{ia:true,reservas:true,propriedades:true},pmsProviders:['artax'],businessProfile:{summary:'Hospedagem em Pirenópolis com jardim.',serviceNotes:'REGRA_DO_CLIENTE_'+id}});await repository.updateTenantWorkspaceRecord(id,'settings','main',()=>({id:'main',tenantId:id,ai:{enabled:true,dailyLimit:20,languages:['pt-BR']}}),{internal:true});}
 await repository.putUser('owner',{status:'active',memberships:{a:'admin'}});
 const credentials=raw.credentials,integration={id:'integration-a',tenantId:'a',kind:'pms',provider:'artax',environment:'production',credentialVersion:'v1',status:'verified',lastTest:{verified:true,credentialVersion:'v1',capabilities:['availability','quote']}};
 integration.sealedCredentials=vault.seal(credentials,{tenantId:'a',kind:'pms',provider:'artax',environment:'production',version:'v1'});await repository.putIntegration('a','pms','artax',integration);
 const adapter=createArtaxAdapter({now,minIntervalMs:0,fetchImpl:async(url,options)=>{calls.push({url,options});return fetchImpl?fetchImpl(url,options):json(rooms());}}),pms=createTenantPmsService({repository,vault,adapters:{pms:{artax:adapter}},now});
 return{repository,vault,pms,calls,integration};
}

test('tenant PMS requires its own current verified credentials and rechecks permissions after an in-flight query',async()=>{
 const f=await fixture();assert.equal((await f.pms.readiness('a')).available,true);assert.equal((await f.pms.readiness('b')).available,false);
 const result=await f.pms.getAvailability({tenantId:'a',...stay});assert.equal(result.readOnly,true);assert.equal(result.rates[0].totalCents,75050);assert.equal(result.tenantId,'a');assert.equal(JSON.stringify(result).includes('private-test'),false);
 await assert.rejects(f.pms.getAvailability({tenantId:'b',...stay}));assert.equal(f.calls.length,1);
 await f.repository.putIntegration('a','pms','artax',{...f.integration,credentialVersion:'v2'});assert.equal((await f.pms.readiness('a')).available,false);
 const g=await fixture({fetchImpl:async()=>{await g.repository.updateTenant('a',value=>({...value,status:'suspended'}));return json(rooms());}});await assert.rejects(g.pms.getAvailability({tenantId:'a',...stay}),{code:'tenant_pms_unavailable'});
});

test('official content is resolved only from the owning verified integration and is rechecked after the read',async()=>{
 const f=await fixture(),calls=[];await f.repository.updateTenant('a',t=>({...t,businessProfile:{...t.businessProfile,reservationUrl:'https://hotel-a.artaxnet.com/'}}));
 const source={getContent:async input=>{calls.push(input);return{provider:'artax',description:'Café até 11h',sourceUrl:input.sourceUrl};}};
 const pms=createTenantPmsService({repository:f.repository,vault:f.vault,adapters:{artax:{getAvailability(){}}},contentSource:source,now});
 assert.equal((await pms.getContent({tenantId:'a'})).description,'Café até 11h');assert.equal(calls[0].tenantId,'a');assert.equal(calls[0].credentials,undefined);assert.equal(await pms.getContent({tenantId:'b'}),null);assert.equal(calls.length,1);
 await f.repository.updateTenantWorkspaceRecord('a','settings','integration-artax-content',()=>({id:'integration-artax-content',tenantId:'a',provider:'artax',sourceUrl:'https://hotel-a.artaxnet.com/',checkedAt:new Date(timestamp).toISOString(),rooms:[{name:'Suíte Azul',description:'Suíte com varanda',maxGuests:2,privateKey:'must-not-leak',price:999,amenities:['Cama King'],photos:[{url:'https://evil.test/a.jpg',caption:'Invalid'}]}]}),{internal:true});
 const saved=await pms.getContent({tenantId:'a'});assert.equal(saved.rooms[0].name,'Suíte Azul');assert.equal(saved.rooms[0].photos.length,0);assert.equal(saved.rooms[0].price,undefined);assert.ok(!JSON.stringify(saved).includes('must-not-leak'));
 source.getContent=async()=>{await f.repository.putIntegration('a','pms','artax',{...f.integration,status:'failed'});return{description:'Não deve chegar ao modelo'};};await assert.rejects(pms.getContent({tenantId:'a'}),{code:'tenant_pms_unavailable'});
});

test('tenant answers receive recent official content and only that tenant gallery; source outage preserves the reviewed briefing',async()=>{
 const f=await fixture(),bodies=[],calls=[];
 await f.repository.updateTenant('a',t=>({...t,businessProfile:{...t.businessProfile,photos:[{url:'https://example.test/suite-a.webp',caption:'Suíte A'}]}}));
 const ai=createTenantAi({repository:f.repository,now,env:{PIRIA_DEEPSEEK_API_KEY:'unit-key'},pms:{getContent:async input=>{calls.push(input);return{provider:'artax',description:'Café até 11h',checkedAt:new Date(timestamp).toISOString()};}},fetchImpl:async(_,options)=>{bodies.push(JSON.parse(options.body));return model({content:'Café até 11h.'});}});
 await ai.preview({user:'owner',tenant:{id:'a'},message:'Café e fotos?',requestId:'content-a'});
 const prompt=bodies[0].messages[0].content;assert.match(prompt,/Café até 11h/);assert.match(prompt,/suite-a.webp/);assert.ok(!prompt.includes('REGRA_DO_CLIENTE_b'));assert.equal(calls[0].tenantId,'a');
 const offline=createTenantAi({repository:f.repository,now,env:{PIRIA_DEEPSEEK_API_KEY:'unit-key'},pms:{getContent:async()=>{throw Error('down');}},fetchImpl:async(_,options)=>{assert.match(JSON.parse(options.body).messages[0].content,/REGRA_DO_CLIENTE_a/);return model({content:'Estamos em Pirenópolis.'});}});
 assert.ok((await offline.preview({user:'owner',tenant:{id:'a'},message:'Onde fica?',requestId:'content-offline'})).reply);
});

test('tenant AI executes one read-only tool then one answer, keeps tenant scope and reuses a durable receipt',async()=>{
 const f=await fixture(),bodies=[];
 const ai=createTenantAi({repository:f.repository,pms:f.pms,now,env:{PIRIA_DEEPSEEK_API_KEY:'unit-secret-deepseek'},fetchImpl:async(_url,options)=>{const body=JSON.parse(options.body);bodies.push(body);return bodies.length===1?model(tool(stay)):model({content:'Suíte Jardim: R$ 750,50 no total para o período consultado. Sujeito à disponibilidade.'});}});
 const request={user:'owner',tenant:{id:'a'},message:'De 8 a 10 de dezembro de 2026, 2 adultos, sem crianças. Quais os valores?',requestId:'tool-request'};
 const result=await ai.preview(request);assert.match(result.reply,/750,50/);assert.equal(f.calls.length,1);assert.equal(bodies.length,2);assert.equal(bodies[0].tools[0].function.name,'consultar_disponibilidade');assert.equal(bodies[1].tools,undefined);
 const facts=bodies[1].messages.at(-1);assert.equal(facts.role,'tool');assert.equal(JSON.parse(facts.content).rates[0].totalCents,75050);assert.ok(!facts.content.includes('tenantId'));assert.ok(!JSON.stringify(bodies).includes('REGRA_DO_CLIENTE_b'));assert.ok(!JSON.stringify(bodies).includes(raw.credentials.apiKey));
 assert.equal((await ai.preview(request)).cached,true);assert.equal(bodies.length,2);assert.equal(f.calls.length,1);
});

test('FAQ, incomplete/malformed arguments and second tool requests never fan out to extra Artax calls',async()=>{
 for(const scenario of ['faq','incomplete','other','repeat']){
  const f=await fixture();let calls=0;const ai=createTenantAi({repository:f.repository,pms:f.pms,now,env:{PIRIA_DEEPSEEK_API_KEY:'unit-secret-deepseek'},fetchImpl:async()=>{calls++;if(scenario==='faq')return model({content:'Estamos em Pirenópolis.'});if(scenario==='incomplete')return model(tool({...stay,ages:undefined}));if(scenario==='other'){const t=tool(stay);t.tool_calls[0].function.name='criar_reserva';return model(t);}return model(tool(stay));}});
  const work=ai.preview({user:'owner',tenant:{id:'a'},message:'Pergunta de teste.',requestId:'scenario-'+scenario});
  if(['other','repeat'].includes(scenario))await assert.rejects(work,{code:'tenant_ai_provider_unavailable'});else assert.ok((await work).reply);
  assert.equal(f.calls.length,scenario==='repeat'?1:0);assert.equal(calls,scenario==='repeat'?2:1);
 }
});
