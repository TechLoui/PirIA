import test from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { createVagafogoService } from '../src/nagabot/vagafogo.js';
import { createMemoryRepository } from '../src/nagabot/repository.js';
import { createConfiguredPublicChat } from '../src/nagabot/public-chat.js';
import { createMemoryPublicChatBudget } from '../src/nagabot/public-chat-budget.js';
import { createNagabotApp } from '../src/nagabot/app.js';
import { createNagabotAuth } from '../src/nagabot/auth.js';
import { createVault } from '../src/nagabot/vault.js';

const tid='4967d21b-a24f-4301-adaa-33e957cb6b66',bid='tenant-'+tid,stamp=Date.parse('2026-12-10T15:00:00Z'),now=()=>stamp;
const catalogue={tiposClientes:[{id:'adult',nome:'Adulto',perguntarIdade:false},{id:'child',nome:'Criança',perguntarIdade:true,idadeMinima:5,idadeMaxima:12},{id:'free',nome:'Não pagante',perguntarIdade:true,idadeMinima:0,idadeMaxima:4}],pacotes:[{id:'brunch',nome:'Brunch',modoHorario:'lista',horarios:['09:00','11:00'],precosPorTipo:{adult:130,child:55,free:0}},{id:'trail',nome:'Trilha',modoHorario:'intervalo',horarioInicio:'09:00',horarioFim:'16:00',precosPorTipo:{adult:40,child:20,free:0}}],combos:[{id:'combo',nome:'Brunch + Trilha',iconeUrl:'/icons/reservas/combo-brunch-trilha.png',pacoteIds:['brunch','trail'],preco:0,precosPorTipo:{adult:160,child:70,free:0}}]};
const agenda={mes:'2026-12',dias:{'2026-12-12':{brunch:['09:00','11:00'],trail:['']}},vagas:{'2026-12-12':{brunch:{'09:00':2,'11:00':4},trail:{'':null}}}};
const crm = partnerStatus => ({id:tid,tenantId:tid,personType:'pj',stage:'active',partnerStatus,isFeatured:false,paymentMethod:'not_defined',legalName:'',contactName:'',email:'',phone:'',nextContactDate:'',notes:'',sealedDocument:null,documentVersion:'',documentMasked:''});
const input={businessId:bid,offerId:'combo',offerType:'combo',date:'2026-12-12',participants:{adult:2,child:1,free:1},ages:{child:[8],free:[0]}};
test('warming the consistent internal snapshot spends no model calls and avoids repeated city pagination',async()=>{
 let reads=0,models=0;
 const chat=createConfiguredPublicChat({demo:true,budget:createMemoryPublicChatBudget({demo:true}),env:{PIRIA_DEEPSEEK_API_KEY:'test-public-deepseek'},catalogue:{listPublic:async()=>{throw Error('Pagination should not run');},listPublicSnapshot:async()=>{reads++;return[{id:bid,name:'Santuário Vagafogo',category:'passeios',website:'https://vagafogo.com.br/',summary:'Brunch e trilha.',tags:[],sources:[]}];}},fetchImpl:async()=>{models++;return new Response(JSON.stringify({choices:[{message:{content:'Conheça a Vagafogo.'}}]}),{headers:{'content-type':'application/json'}});}});
 await chat.warm();assert.equal(reads,1);assert.equal(models,0);await chat.chat({message:'Vagafogo',requestId:'snapshot-test-001'});assert.equal(reads,1);assert.equal(models,1);
});
async function fixture(overrides={}) {
 const repository=createMemoryRepository(),requests=[];
 await repository.createTenant({id:tid,name:'Santuário Vagafogo',mode:'experiencias',status:'active',modules:{checkout:true},catalogueBusinessId:bid,businessProfile:{status:'published',version:'v1',website:'https://vagafogo.com.br/'},externalCheckout:{provider:'vagafogo',enabled:true,version:'connection1'}});
 await repository.putBusiness(bid,{id:bid,tenantId:tid,name:'Santuário Vagafogo',category:'passeios',publicationStatus:'published',profileVersion:'v1'});
 await repository.putTenantCrm(tid,crm('active'));
 await repository.putUser('super',{uid:'super',status:'active',platformRole:'superadmin',memberships:{}});
 await repository.putUser('owner',{uid:'owner',status:'active',memberships:{[tid]:'admin'}});
 await repository.putUser('other',{uid:'other',status:'active',memberships:{other:'admin'}});
 const fetchImpl=async(url,options)=>{requests.push({url,options});return overrides.fetchImpl?overrides.fetchImpl(url,options):new Response(JSON.stringify(url.includes('/agenda?')?(overrides.agenda||agenda):(overrides.catalogue||catalogue)),{headers:{'content-type':'application/json'}});};
 return {repository,requests,service:createVagafogoService({repository,now,fetchImpl})};
}
test('Vagafogo uses current per-type prices including a free baby, actual party capacity and a fixed provider checkout',async()=>{
 const f=await fixture(),data=await f.service.catalogue(bid);assert.equal(data.offers.find(o=>o.type==='combo').prices.adult,16000);
 const q=await f.service.quote(input);assert.equal(q.offer.iconUrl,'https://vagafogo.com.br/icons/reservas/combo-brunch-trilha.png');assert.equal(data.offers.find(o=>o.type==='combo').iconUrl,q.offer.iconUrl);assert.equal(q.totalCents,39000);assert.equal(q.count,4);assert.deepEqual(q.times,['11:00']);assert.equal(q.available,true);
 const u=new URL(q.checkoutUrl);assert.equal(u.origin,'https://vagafogo.com.br');assert.equal(u.pathname,'/reservar');assert.equal(u.searchParams.get('combo'),'combo');assert.equal(u.searchParams.get('data'),input.date);assert.deepEqual(JSON.parse(u.searchParams.get('idades')),{child:[8],free:[0]});assert.equal(u.searchParams.get('utm_source'),'piritur');
 assert.equal(f.requests.filter(r=>r.url.endsWith('/catalogo')).length,1);assert.ok(f.requests.every(r=>r.url.startsWith('https://vagafogo-production.up.railway.app/atendimento/site/')&&r.options.redirect==='error'&&!r.options.body));
});
test('timed slots, full dates and unavailable capacity never produce a payable quote',async()=>{
 const f=await fixture();let q=await f.service.quote({...input,time:'09:00'});assert.equal(q.available,false);assert.equal(q.checkoutUrl,undefined);
 q=await f.service.quote({...input,time:'11:00',channel:'piria'});assert.equal(q.available,true);assert.equal(new URL(q.checkoutUrl).searchParams.get('utm_source'),'piria');
 q=await f.service.quote({...input,date:'2026-12-13'});assert.equal(q.available,false);
 q=await f.service.quote({...input,offerId:'trail',offerType:'package'});assert.equal(q.available,true);assert.deepEqual(q.times,[]);
});
test('participant and child ages are complete, integer, bounded and never supplied prices or arbitrary identifiers',async()=>{
 const f=await fixture();
 for(const patch of [{participants:{}},{participants:{adult:1.5}},{participants:{adult:31}},{participants:{unknown:2}},{ages:{child:[4],free:[0]}},{ages:{child:[],free:[0]}},{ages:{child:[8],free:[5]}},{ages:{child:[8],free:[0],adult:[18]}},{totalCents:5},{offerId:'unknown'},{date:'2026-02-31'},{date:'2026-12-09'},{time:'24:00'},{participants:JSON.parse('{"__proto__":2}')}]) await assert.rejects(f.service.quote({...input,...patch}),{code:'EXPERIENCE_INPUT_INVALID'});
 assert.equal(f.requests.filter(r=>r.url.includes('/agenda')).length,0);
});
test('canonical partner, reviewed profile, official domain, tenant and configuration are all required and revocable',async()=>{
 for(const change of ['inactive','draft','version','domain','binding','disabled','suspended']){
  const f=await fixture();assert.equal((await f.service.describe([bid])).length,1);
  if(change==='inactive')await f.repository.putTenantCrm(tid,crm('inactive'));
  else await f.repository.updateTenant(tid,t=>({...t,...(change==='binding'?{catalogueBusinessId:'tenant-other'}:change==='disabled'?{externalCheckout:{...t.externalCheckout,enabled:false}}:change==='suspended'?{status:'suspended'}:{businessProfile:{...t.businessProfile,...(change==='draft'?{status:'draft'}:change==='domain'?{website:'https://vagafogo.com.br.attacker.example/'}:{version:'v2'})}})}));
  await assert.rejects(f.service.catalogue(bid),{code:'EXPERIENCE_UNAVAILABLE'});assert.equal(f.requests.length,0);
 }
 const f=await fixture();assert.deepEqual(await f.service.describe(['mapa-santuario-vagafogo','tenant-other']),[]);
});
test('revocation during an availability read prevents the checkout handoff',async()=>{
 let f;f=await fixture({fetchImpl:async(url)=>{if(url.includes('/agenda'))await f.repository.putTenantCrm(tid,crm('inactive'));return new Response(JSON.stringify(url.includes('/agenda')?agenda:catalogue),{headers:{'content-type':'application/json'}});}});
 await assert.rejects(f.service.quote(input),{code:'EXPERIENCE_UNAVAILABLE'});
});
test('malformed provider prices, redirects, payloads and capacities fail closed',async()=>{
 const broken=structuredClone(catalogue);delete broken.combos[0].precosPorTipo.adult;
 for(const overrides of [{catalogue:broken},{fetchImpl:async()=>new Response('redirect',{status:302})},{fetchImpl:async()=>new Response('x'.repeat(262145),{headers:{'content-type':'application/json'}})},{agenda:{...agenda,vagas:{'2026-12-12':{brunch:{'09:00':'2','11:00':4},trail:{'':null}}}}}]){
  const f=await fixture(overrides);await assert.rejects(f.service.quote(input),{code:'EXPERIENCE_UNAVAILABLE'});
 }
});
test('only the administrator configures the connector; tenant workspace is isolated',async()=>{
 const f=await fixture();await assert.rejects(f.service.workspace('other',tid),{code:'tenant_access_denied'});assert.equal((await f.service.workspace('owner',tid)).connected,true);
 await assert.rejects(f.service.configure('owner',tid,{provider:'vagafogo',enabled:false}),{code:'superadmin_required'});
 await f.service.configure('super',tid,{provider:'vagafogo',enabled:false});assert.equal((await f.service.workspace('owner',tid)).connected,false);
 await f.service.configure('super',tid,{provider:'vagafogo',enabled:true});assert.equal((await f.service.workspace('owner',tid)).connected,true);
});
test('public PirIA reads a live catalogue, calls one read-only experience tool and hands off the tied quote',async()=>{
 const f=await fixture();let calls=0;const bodies=[];
 const chat=createConfiguredPublicChat({now,experiences:f.service,demo:true,budget:createMemoryPublicChatBudget({demo:true,now}),env:{PIRIA_DEEPSEEK_API_KEY:'test-public-deepseek'},catalogue:{listPublic:async()=>({businesses:[{id:bid,name:'Santuário Vagafogo',category:'passeios',isPartner:true,website:'https://vagafogo.com.br/',summary:'Brunch e trilha na natureza.',tags:[],sources:[]}],total:1,pages:1})},fetchImpl:async(_url,o)=>{const b=JSON.parse(o.body);bodies.push(b);calls++;return new Response(JSON.stringify({choices:[{message:calls===1?{tool_calls:[{id:'visit1',type:'function',function:{name:'consultar_experiencia',arguments:JSON.stringify({...input,time:'11:00'})}}]}:{content:'O combo para quatro participantes custa R$ 390. Continue no checkout oficial para pagar.'}}]}),{headers:{'content-type':'application/json'}});}});
 const result=await chat.chat({message:'Quero Vagafogo, combo em 12/12/2026 às 11h, dois adultos, uma criança de 8 anos e bebê de 0 ano.',requestId:'experience-live-0001'});
 assert.equal(result.experienceQuote.totalCents,39000);assert.equal(result.sources[0].experienceBooking.provider,'vagafogo');assert.equal(calls,2);assert.equal(bodies[1].tools,undefined);assert.ok(bodies[0].messages[0].content.includes('CATALOGO_EXPERIENCIAS'));assert.ok(!JSON.stringify(result).includes('credentials'));
});
test('connector panel endpoints require authentication before any provider read or change',async t=>{
 const repository=createMemoryRepository(),auth=createNagabotAuth({repository,demo:true,publicUrl:'http://localhost:8093'});
 const {app}=createNagabotApp({repository,auth,vault:createVault({masterKey:randomBytes(32)}),publicUrl:'http://localhost:8093',catalogueOptions:{seed:[]}});
 const server=app.listen(0,'127.0.0.1');await new Promise(resolve=>server.once('listening',resolve));t.after(()=>new Promise(resolve=>server.close(resolve)));const base='http://127.0.0.1:'+server.address().port+'/api/nagabot';
 assert.equal((await fetch(base+'/tenants/'+tid+'/external-checkout')).status,401);
 assert.equal((await fetch(base+'/admin/tenants/'+tid+'/external-checkout',{method:'PUT',headers:{Origin:'http://localhost:8093','Content-Type':'application/json'},body:JSON.stringify({provider:'vagafogo',enabled:true})})).status,401);
});
