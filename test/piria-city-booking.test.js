import test from 'node:test';
import assert from 'node:assert/strict';
import {cityArtaxBooking,cityRoomHandoff,cityRoomChoice} from '../src/nagabot/city-booking.js';
const source={id:'tenant-vila',name:'Pousada Vila Rica',category:'hospedagem',isPartner:true,booking:{confirmationMode:'external_motor',reservationUrl:'https://pousada-vila-rica.artaxnet.com/'}},quote={businessId:'tenant-vila',provider:'artax',readOnly:true,currency:'BRL',arrival:'2027-01-18',departure:'2027-01-20',adults:2,kids:0,ages:[],available:true,rates:[{roomId:'7033',roomName:'Vila Aurora Premium',reservationUrl:'https://outra-pousada.example/'}]};

test('a escolha em linguagem natural leva à suíte e preserva a estadia, sem interpretar dúvidas ou alterações como escolha',()=>{
 const rates=[...quote.rates,{roomId:'7034',roomName:'Vila Velha Premium'},{roomId:'7035',roomName:'Vila Boa Premium'},{roomId:'7036',roomName:'Vila Colonial Premium'}];
 for(const selection of ['Gostei da Vila Aurora Premium, quero essa', 'Vou ficar com a suíte Aurora, por favor!', 'Eu quero a opção 1', 'Aurora, quero reservar essa mesma']){
   const text=cityRoomHandoff(source,{...quote,rates},selection);
   assert.match(text,/2 adultos\n/);
   assert.match(text,/room_type_id=7033$/);
 }
 for(const uncertain of ['Quarto','Quero quarto','Aurora?','Gostei da Aurora e da Boa', 'Aurora, quero essa mas para três adultos', 'Vou ficar com a Aurora de 21 a 23/01', 'Não quero a primeira', 'Premium']){
   assert.equal(cityRoomChoice(uncertain,rates),null,uncertain);
 }
 assert.equal(cityRoomHandoff(source,{...quote,available:false},'a primeira'),null);
 assert.equal(cityRoomChoice('a quarta opção',rates).roomId,'7036');
});

test('WhatsApp handoff derives its host and room from the selected verified property, ignoring supplied links',()=>{
 const text=cityRoomHandoff(source,quote,'Quero a Aurora'),url=new URL(text.match(/https:\/\/\S+/)[0]);assert.equal(url.origin,'https://pousada-vila-rica.artaxnet.com');assert.equal(url.searchParams.get('room_type_id'),'7033');assert.doesNotMatch(text,/outra-pousada/);
 for(const changed of [{...quote,businessId:'tenant-other'},{...quote,readOnly:false}])assert.equal(cityArtaxBooking(source,changed),null);
 assert.equal(cityRoomHandoff({...source,booking:{...source.booking,reservationUrl:'https://artaxnet.com.attacker.example/'}},quote,'primeira'),null);
 assert.equal(cityRoomHandoff(source,{...quote,rates:[{roomId:'7033&redirect=evil',roomName:'Vila Aurora Premium'}]},'primeira'),null);
});

test('prefill carries child ages and never personal details; ambiguous room references do not pick an offer',()=>{
 const view=cityArtaxBooking(source,{...quote,kids:2,ages:[5,10],email:'private@example.test'}),url=new URL(view.rates[0].reservationUrl);assert.deepEqual(url.searchParams.getAll('ages[]'),['5','10']);assert.equal(url.searchParams.has('email'),false);
 const rates=[...quote.rates,{roomId:'7038',roomName:'Vila Pireneus Master'},{roomId:'7037',roomName:'Vila Real Master'}];
 assert.equal(cityRoomChoice('Master',rates),null);assert.equal(cityRoomChoice('Quero a primeira, mas de 20 a 22/01/2027',rates),null);assert.equal(cityRoomChoice('Quero a segunda opção',rates).roomId,'7038');
});
