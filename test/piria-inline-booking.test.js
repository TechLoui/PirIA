import test from 'node:test';
import assert from 'node:assert/strict';
import {createSerraInlineBooking,SERRA_BUSINESS as businessId} from '../src/nagabot/serra-inline-booking.js';
import {createConfiguredPublicChat} from '../src/nagabot/public-chat.js';
import {createMemoryPublicChatBudget} from '../src/nagabot/public-chat-budget.js';
import {createNagabotApp} from '../src/nagabot/app.js';
import {createMemoryRepository} from '../src/nagabot/repository.js';
import {createNagabotAuth} from '../src/nagabot/auth.js';
import {createVault} from '../src/nagabot/vault.js';
import {randomBytes} from 'node:crypto';
const BASE='https://serra-do-ju-production.up.railway.app',tenantId=businessId.slice(7),secret='s'.repeat(64),at=Date.parse('2026-12-10T21:00:00Z');
const stay={arrival:'2026-12-15',departure:'2026-12-17',adults:2,kids:0,ages:[]};
const guest={name:'Pessoa de Teste',email:'fixture@example.invalid',phone:'62999999999',document:'52998224725'};
const offer={roomTypeId:20,rateplanId:30,name:'Acomodação de simulação',rateplanName:'Simulação',currency:'BRL',amountCents:80000,cancellationPolicy:'Condição fictícia de teste',prepaymentPolicy:'Condição fictícia de teste'};
function fixture({commercial=false,enabled=commercial,tenantEnabled=commercial}={}){
 let clock=at,flow,state='quoted',mode=commercial?'commercial':'technical_only';const calls=[];
 const business={id:businessId,tenantId,name:'Serra do Juá',category:'hospedagem',publicationStatus:'published',profileVersion:'profile-1',isPartner:true,city:'Pirenópolis',state:'GO'};
 const tenant={id:tenantId,status:'active',catalogueBusinessId:businessId,businessProfile:{status:'published',version:'profile-1',website:BASE+'/'},externalCheckout:{enabled:true,bookingEnabled:tenantEnabled,provider:'serra_do_jua',version:'checkout-1'}};
 const repository={getBusiness:async()=>business,getTenant:async()=>tenant,getTenantCrm:async()=>({id:tenantId,tenantId,partnerStatus:'active'})};
 const env={PIRIA_SERRA_CHECKOUT_SECRET:secret,PIRIA_SERRA_INLINE_CHECKOUT_ENABLED:String(enabled)};
 const service=createSerraInlineBooking({repository,env,now:()=>clock,fetchImpl:async(url,options)=>{
  assert.ok(url.startsWith(BASE+'/api/piria-checkout/'));assert.equal(options.redirect,'error');const path=url.slice((BASE+'/api/piria-checkout').length);calls.push({path,...options});
  let data;
  if(path==='/readiness')data={provider:'artax',mode,canBook:mode==='commercial',commercialRoomCount:commercial?6:0,commercialRateplanCount:commercial?2:0,checkedAt:clock};
  else if(path==='/availability'){assert.deepEqual(JSON.parse(options.body),{stay});data={stay,offer,testOnly:mode!=='commercial',checkedAt:clock,expiresAt:clock+60000};}
  else if(path==='/start'){const ticket=JSON.parse(Buffer.from(JSON.parse(options.body).ticket.split('.')[0],'base64url'));assert.deepEqual(ticket.stay,stay);flow={id:'11111111-2222-4333-8444-555555555555',state,reference:'FIXTURE-RESERVA',stay,offer,pmsBookingId:null,pix:null,qrImage:null};data={id:flow.id};}
  else if(path.endsWith('/reserve')){state='booking_registered';flow={...flow,state,pmsBookingId:123};data=flow;}
  else if(path.endsWith('/pix')){state='pix_ready';flow={...flow,state,pix:'000201'+'0'.repeat(50),qrImage:'data:image/png;base64,iVBORw0KGgo=',gatewayStatus:0};data=flow;}
  else if(path.startsWith('/flow/'))data={...flow,state};else throw Error('unexpected path');
  return new Response(JSON.stringify(data),{headers:{'Content-Type':'application/json'}});
 }});
 return {service,calls,repository,business,tenant,env,expire(){clock+=1800001;},technical(){mode='technical_only';},paid(){flow={...flow,gatewayStatus:2,observedAt:new Date(clock).toISOString()};}};
}
test('the actual technical-only connection stays pending; quote, personal data, reservations and Pix cannot pass its gates',async()=>{
 const f=fixture(),d=await f.service.describe([businessId]);assert.equal(d[0].confirmationMode,'piria_inline');assert.equal(d[0].bookingEnabled,false);assert.equal(d[0].reservationUrl,undefined);assert.equal(f.calls.length,0);
 const status=await f.service.status(businessId);assert.equal(status.state,'awaiting_catalogue');assert.equal(status.bookingEnabled,false);
 for(const raw of [{action:'quote',stay},{action:'start',quoteToken:'forged'},{action:'reserve',sessionToken:'forged',guest,acceptedTerms:true},{action:'pix',sessionToken:'forged',confirmPayment:true}])await assert.rejects(f.service.request({businessId,...raw}),e=>e.code==='SERRA_BOOKING_NOT_READY');
 assert.ok(f.calls.every(c=>c.path==='/readiness'));assert.ok(!JSON.stringify(f.calls).includes(guest.email));
});
test('inventory alone, a tenant flag alone, or a platform flag alone cannot turn the technical checkout into commercial sales',async()=>{
 for(const options of [{commercial:true,enabled:false},{commercial:true,tenantEnabled:false},{commercial:false,enabled:true,tenantEnabled:true}]){
  const f=fixture(options);assert.equal((await f.service.status(businessId)).bookingEnabled,false);await assert.rejects(f.service.request({businessId,action:'quote',stay}),e=>e.code==='SERRA_BOOKING_NOT_READY');assert.ok(f.calls.every(c=>c.path==='/readiness'));
 }
});
test('simulated commercial flow stays in the first-party API and separates quotation, guest confirmation, Pix and paid status',async()=>{
 const f=fixture({commercial:true}),quote=await f.service.request({businessId,action:'quote',stay});assert.equal(quote.offer.amountCents,80000);assert.ok(!JSON.stringify(quote).includes(secret));
 assert.ok(!f.calls.some(c=>c.path==='/start'));
 const start=await f.service.request({businessId,action:'start',quoteToken:quote.quoteToken});assert.equal(start.state,'quoted');assert.equal(start.url,undefined);assert.ok(start.sessionToken);const sessionToken=start.sessionToken;
 assert.ok(!f.calls.some(c=>c.path.endsWith('/reserve')||c.path.endsWith('/pix')));
 await assert.rejects(f.service.request({businessId,action:'reserve',sessionToken,guest,acceptedTerms:false}),e=>e.code==='SERRA_BOOKING_INVALID');
 const reservation=await f.service.request({businessId,action:'reserve',sessionToken,guest,acceptedTerms:true});assert.equal(reservation.state,'booking_registered');assert.equal(reservation.paymentReceived,false);assert.equal(reservation.guest,undefined);
 await f.service.request({businessId,action:'reserve',sessionToken,guest,acceptedTerms:true});assert.equal(f.calls.filter(c=>c.path.endsWith('/reserve')).length,1);
 assert.equal(f.calls.find(c=>c.path.endsWith('/reserve')).headers.Origin,BASE);assert.deepEqual(JSON.parse(f.calls.find(c=>c.path.endsWith('/reserve')).body),{guest});
 await assert.rejects(f.service.request({businessId,action:'pix',sessionToken,confirmPayment:false}));
 const pix=await f.service.request({businessId,action:'pix',sessionToken,confirmPayment:true});assert.equal(pix.state,'pix_ready');assert.ok(pix.pix);assert.equal(pix.paymentReceived,false);
 await f.service.request({businessId,action:'pix',sessionToken,confirmPayment:true});assert.equal(f.calls.filter(c=>c.path.endsWith('/pix')).length,1);
 f.paid();const paid=await f.service.request({businessId,action:'status',sessionToken});assert.equal(paid.paymentReceived,true);assert.ok(!JSON.stringify(paid).includes(guest.document));
});
test('foreign IDs, tampered/expired tickets, extra prices and changed profile bindings never reach payment',async()=>{
 const f=fixture({commercial:true});await assert.rejects(f.service.request({businessId:'tenant-other',action:'quote',stay}));assert.equal(f.calls.length,0);
 await assert.rejects(f.service.request({businessId,action:'quote',stay,amountCents:1}));assert.equal(f.calls.length,0);
 const quote=await f.service.request({businessId,action:'quote',stay});await assert.rejects(f.service.request({businessId,action:'start',quoteToken:quote.quoteToken+'a'}));
 f.tenant.externalCheckout.version='changed';await assert.rejects(f.service.request({businessId,action:'start',quoteToken:quote.quoteToken}));assert.ok(!f.calls.some(c=>c.path==='/start'));
 const g=fixture({commercial:true}),q=await g.service.request({businessId,action:'quote',stay}),start=await g.service.request({businessId,action:'start',quoteToken:q.quoteToken});g.expire();await assert.rejects(g.service.request({businessId,action:'pix',sessionToken:start.sessionToken,confirmPayment:true}));assert.ok(!g.calls.some(c=>c.path.endsWith('/pix')));
});
test('Serra booking intent returns the real pending state without a model call or a fictitious external booking button',async()=>{
 const f=fixture();let modelCalls=0;
 const chat=createConfiguredPublicChat({now:()=>at,demo:true,env:{PIRIA_DEEPSEEK_API_KEY:'fixture-public-model'},budget:createMemoryPublicChatBudget({demo:true,now:()=>at}),catalogue:{listPublic:async()=>({businesses:[f.business,{...f.business,id:"diretorio-serra-alternativa",name:"Pousada Serra",isPartner:false}],total:2,pages:1})},booking:{describe:ids=>f.service.describe(ids)},fetchImpl:async()=>{modelCalls++;throw Error('No model needed');}});
 const result=await chat.chat({message:'quero reservar no serra o juá',requestId:'serra-inline-pending'});
 assert.equal(modelCalls,0);assert.match(result.reply,/cadastrar e validar/);assert.doesNotMatch(result.reply,/botão do motor|pelo site oficial/);assert.equal(result.sources[0].booking.confirmationMode,'piria_inline');assert.equal(result.sources[0].booking.bookingEnabled,false);assert.deepEqual(result.sources.map(row=>row.id),[businessId]);
});
test('Piria encaminha cartão com o resumo informado e apenas a ficha da Serra',async()=>{
 const f=fixture(),draft={first_name:'Pessoa',last_name:'De Teste',paymentMethod:'credit',adults:2,kids:0,ages:[]};let transfers=0;
 const chat=createConfiguredPublicChat({now:()=>at,demo:true,env:{PIRIA_DEEPSEEK_API_KEY:'fixture-public-model'},budget:createMemoryPublicChatBudget({demo:true,now:()=>at}),catalogue:{listPublic:async()=>({businesses:[f.business],total:1,pages:1})},booking:{describe:ids=>f.service.describe(ids)},continuation:{configured:true,handoff:async input=>{transfers++;assert.deepEqual(input.draft,draft);assert.equal(input.source,'piria');return{url:'https://serra-do-ju-production.up.railway.app/reserva#continuar='+'a'.repeat(43),reply:'Continue na página da Serra com o resumo preenchido: https://serra-do-ju-production.up.railway.app/reserva#continuar='+'a'.repeat(43)};}},fetchImpl:async(url,options)=>{const body=JSON.parse(options.body);assert.match(body.messages[0].content,/REGRA FIXA DE EXCLUSIVIDADE/);assert.ok(body.tools.some(t=>t.function.name==='continuar_reserva_serra'));return Response.json({choices:[{message:{role:'assistant',content:null,tool_calls:[{id:'transfer-1',type:'function',function:{name:'continuar_reserva_serra',arguments:JSON.stringify({draft})}}]}}]});}});
 const result=await chat.chat({message:'Quero reservar na Serra do Juá e pagar com cartão',requestId:'serra-card-continuation'});assert.equal(transfers,1);assert.match(result.reply,/www\.serradojua\.com\.br\/reserva#continuar=/);assert.doesNotMatch(result.sources[0].booking.reservationUrl,/railway/);assert.deepEqual(result.sources.map(row=>row.id),[businessId]);assert.equal(result.sources[0].booking.confirmationMode,'external_motor');
});
test('inline HTTP endpoint requires same-origin JSON and never treats an unknown or unconfigured property as sellable',async t=>{
 const repository=createMemoryRepository(),auth=createNagabotAuth({repository,demo:true,publicUrl:'http://localhost:8093'});
 const {app}=createNagabotApp({repository,auth,vault:createVault({masterKey:randomBytes(32)}),publicUrl:'http://localhost:8093',catalogueOptions:{seed:[]},publicChatOptions:{env:{},demo:true,budget:createMemoryPublicChatBudget({demo:true})}});
 const server=app.listen(0,'127.0.0.1');await new Promise(r=>server.once('listening',r));t.after(()=>new Promise(r=>server.close(r)));const base='http://127.0.0.1:'+server.address().port+'/api/piria/booking';
 assert.equal((await fetch(base+'?businessId=other')).status,422);
 const missing=await fetch(base+'?businessId='+businessId);assert.equal(missing.status,503);assert.equal(missing.headers.get('cache-control'),'no-store');
 const post=(origin,body,type='application/json',extra={})=>fetch(base,{method:'POST',headers:{Origin:origin,'Content-Type':type,...extra},body:JSON.stringify(body)});
 const raw={businessId,action:'quote',stay};assert.equal((await post('https://attacker.example',raw)).status,403);assert.equal((await post('https://piritur.com.br',raw,'text/plain')).status,415);assert.equal((await post('https://piritur.com.br',raw,'application/json',{'Sec-Fetch-Site':'cross-site'})).status,403);
 assert.equal((await post('https://piritur.com.br',{...raw,businessId:'other'})).status,422);
 assert.equal((await post('https://piritur.com.br',raw)).status,503);
});
test('an aborted request cannot start a provider operation',async()=>{
 const f=fixture({commercial:true}),abort=new AbortController();abort.abort();await assert.rejects(f.service.request({businessId,action:'quote',stay},{signal:abort.signal}));assert.equal(f.calls.length,0);
});
