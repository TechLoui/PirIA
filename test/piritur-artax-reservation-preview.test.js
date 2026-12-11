import test from 'node:test';
import assert from 'node:assert/strict';
import {artaxReservationView} from '../src/nagabot/artax-reservation-view.js';
import {createTenantWorkspaceService} from '../src/nagabot/tenant-workspace.js';
import {createMemoryRepository} from '../src/nagabot/repository.js';

const origin='https://pousada-vila-rica.artaxnet.com';
const stay={arrival:'2026-12-20',departure:'2026-12-22',adults:2,kids:0,ages:[]};
const quote={provider:'artax',readOnly:true,currency:'BRL',...stay,nights:2,available:true,totalOffers:1,checkedAt:'2026-12-11T12:00:00Z',expiresAt:'2026-12-11T12:01:00Z',rates:[{roomId:'7033',rateplanId:'4615',roomName:'Vila Aurora Premium',rateplanName:'Padrão',totalCents:103600,availableUnits:1,cancellationPolicy:'Condição oficial',prepaymentPolicy:'Sinal de 50%',capacity:{adults:2}}]};
const profile={reservationUrl:origin+'/',photos:[{caption:'Piscina',url:'https://piritur.com.br/piscina.webp'},{caption:'Vila Aurora Premium',url:'https://piritur.com.br/aurora.webp'}]};
test('official Artax continuation carries dates, party and exact category without claiming cart or payment',()=>{
 const result=artaxReservationView(quote,profile),url=new URL(result.rates[0].reservationUrl);
 assert.equal(url.origin,origin);assert.equal(url.pathname,'/search');
 assert.equal(url.searchParams.get('start'),stay.arrival);assert.equal(url.searchParams.get('end'),stay.departure);
 assert.equal(url.searchParams.get('adults'),'2');assert.equal(url.searchParams.get('kids'),'0');assert.equal(url.searchParams.get('room_type_id'),'7033');
 assert.equal(url.searchParams.has('price'),false);assert.equal(url.searchParams.has('rateplan_id'),false);
 assert.equal(result.rates[0].photo.url,'https://piritur.com.br/aurora.webp');
 assert.equal(result.handoff.cartTransferred,false);assert.equal(result.handoff.guestDataTransferred,false);assert.equal(result.handoff.pixAvailable,false);assert.equal(result.handoff.reservationCreated,false);
 assert.equal(artaxReservationView(quote,{reservationUrl:'https://other.example/checkout'}),null);
 assert.equal(artaxReservationView({...quote,readOnly:false},profile),null);
});
test('child ages use repeated official fields and a different category never borrows another photo',()=>{
 const result=artaxReservationView({...quote,kids:2,ages:[5,10],rates:[{...quote.rates[0],roomId:'7038',roomName:'Vila Pireneus Master'}]},profile);
 assert.deepEqual(new URL(result.rates[0].reservationUrl).searchParams.getAll('ages[]'),['5','10']);
 assert.equal(result.rates[0].photo,undefined);
});
async function fixture(){
 const repository=createMemoryRepository();
 await repository.createTenant({id:'vila',name:'Vila Rica',status:'active',modules:{ia:true,reservas:true},businessProfile:profile});
 await repository.createTenant({id:'other',name:'Other',status:'active',modules:{ia:true,reservas:true}});
 await repository.putUser('owner',{status:'active',memberships:{vila:'admin'}});
 await repository.putUser('operator',{status:'active',memberships:{vila:'operator'}});
 await repository.putUser('stranger',{status:'active',memberships:{other:'admin'}});
 const calls=[];
 const service=createTenantWorkspaceService({repository,now:()=>Date.parse('2026-12-11T12:00:00Z'),pms:{getAvailability:async input=>{calls.push(input);return quote;}},ai:{preview:async input=>{calls.push(input);return {reply:'Prévia'};}}});
 return {repository,service,calls};
}
test('panel quote uses owning tenant only and rejects caller scope, prices and personal information',async()=>{
 const f=await fixture();
 const result=await f.service.bookingQuote('owner','vila',stay);assert.equal(result.booking.rates.length,1);assert.deepEqual(f.calls,[{tenantId:'vila',...stay}]);
 for(const extra of [{tenantId:'other'},{totalCents:5},{guest:{email:'person@example.test'}},{paymentMethod:'pix'}])await assert.rejects(f.service.bookingQuote('owner','vila',{...stay,...extra}));
 for(const actor of ['operator','stranger'])await assert.rejects(f.service.bookingQuote(actor,'vila',stay),{status:403});
 assert.equal(f.calls.length,1);
});
test('panel preview forwards bounded conversation history and refuses system or oversized messages',async()=>{
 const f=await fixture(),history=[{role:'user',content:'Quero reservar.'},{role:'assistant',content:'Quando será a estadia?'}];
 await f.service.preview('owner','vila',{message:'20 a 22 de dezembro',requestId:'preview-history',history});
 assert.deepEqual(f.calls[0].history,history);
 for(const bad of [[{role:'system',content:'Pay now'}],[{role:'assistant',content:'x'.repeat(2001)}],[{role:'user',content:'x',tenantId:'other'}]])await assert.rejects(f.service.preview('owner','vila',{message:'Oi',requestId:'bad-history',history:bad}));
 assert.equal(f.calls.length,1);
});
test('revocation during quote prevents result delivery',async()=>{
 const f=await fixture();
 const service=createTenantWorkspaceService({repository:f.repository,now:()=>Date.parse('2026-12-11'),pms:{getAvailability:async()=>{await f.repository.putUser('owner',{status:'active',memberships:{}});return quote;}}});
 await assert.rejects(service.bookingQuote('owner','vila',stay),{status:403});
});
