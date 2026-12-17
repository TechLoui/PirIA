import test from 'node:test';
import assert from 'node:assert/strict';
import {tripReply} from '../src/nagabot/piri-trip.js';
import {roadTrip} from '../src/nagabot/piri-roads.js';
import {municipalReply} from '../src/nagabot/municipal-guide.js';
import {createConfiguredPublicChat} from '../src/nagabot/public-chat.js';
const ask=(message,history=[])=>tripReply({message,history});
test('real directed regional network, estimated detour and map via public stop',()=>{
 const text=ask('Onde parar no caminho de Brasília para Pirenópolis?');
 assert.match(text,/Brasília → Matriz/);assert.match(text,/1[45]\d(,\d)? km/);assert.match(text,/Corumbá de Goiás/);
 assert.match(text,/waypoints=/);assert.match(text,/sem trânsito/);assert.match(text,/OpenStreetMap/);
 assert.match(ask('De Goiânia para Piri'),/Parque Ipiranga/);
 assert.match(ask('Distância de Piri até Brasília'),/Matriz de Pirenópolis → Brasília/);
 assert.match(ask('E onde parar no caminho?',[{role:'user',content:'Rota de Goiânia até Piri'}]),/Anápolis/);
 assert.match(ask('Brasília',[{role:'user',content:'Como chegar em Piri?'}]),/Corumbá/);
 assert.match(ask('Rota de Goiânia a Piri sem parada'),/Abrir rota/);
 assert.doesNotMatch(ask('Rota de Goiânia a Piri sem parada'),/waypoints/);
 assert.doesNotMatch(ask('Distância a pé da Rodoviária até a Matriz'),/de carro| km/);
 assert.equal(ask('Quero reservar Vila Rica'),'');
 assert.equal(ask('Quanto tempo dura a visita à Vagafogo?'),'');
 assert.equal(ask('parar'),'');
 assert.equal(ask('Como chegar à pousada Vila Rica?'),'');
 assert.equal(roadTrip({latitude:0,longitude:0},{latitude:-15.85,longitude:-48.95}),null);
});
test('a stop must match the need and take a bounded extra time on real roads',()=>{
 const message='De Goiânia para Piri, onde parar para comer no caminho?';
 const good={name:'Teste Cozinha',category:'gastronomia',isPartner:true,verificationStatus:'documented',location:{latitude:-16.332,longitude:-48.95}};
 const other={...good,name:'Longe',location:{latitude:-15.79,longitude:-47.8828}};
 assert.match(tripReply({message},[other,good]),/Teste Cozinha/);
 assert.doesNotMatch(tripReply({message},[other,{...good,isPartner:false},{...good,verificationStatus:'unverified'},{...good,openingStatus:{status:'closed'}}]),/Teste Cozinha|Longe|Parque Ipiranga|waypoints/);
});
test('tax service links and city counts are sourced directly, without commercial suggestions, personal data or hallucinated rates',async()=>{
 const chat=createConfiguredPublicChat({env:{},now:()=>Date.parse('2026-12-17')});
 for(const [message,re] of [['Quanto de ISS pago na pousada?',/search-debit/],['IPTU de Piri',/emiteiptu/],['alvará de casa de temporada',/formularios-para-servidor/],['Emitir nota fiscal',/portalservicos/],['CND municipal',/certidaonegativa/],['Quantos estabelecimentos com CNPJ ativo em Piri?',/não confirmei.*Receita Federal/]]){
  const r=await chat.chat({message});assert.match(r.reply,re);assert.ok(r.knowledgeSources.length);assert.deepEqual(r.sources,[]);assert.doesNotMatch(r.reply,/\d%/);
 }
 assert.equal(municipalReply('Quanto custa a diária?',Date.now()),null);
 assert.match((await chat.chat({message:'Como posso indicar um empresário?'})).reply,/\/indicar/);
});
test('a downtown walk uses local landmarks, without advertising hotels just because they are downtown',()=>{
  const records=[{name:'Pousada Exemplo',category:'hospedagem',address:'Centro Histórico'}];
  for(const message of ['Quero conhecer o Centro Histórico a pé. Por onde começo?', 'Minha primeira vez em Piri. Por onde começo?', 'Quero fazer um passeio a pé pela Matriz e pela Ponte do Carmo. Pode montar o roteiro?']){
    const answer=tripReply({message},records);
    assert.match(answer,/Matriz do Rosário.*Ponte do Carmo/);
    assert.doesNotMatch(answer,/pousada|hotel|https/i);
  }
  for(const message of ['Quero uma pousada pra passear a pé no Centro','Onde comer no Centro Histórico a pé?', 'O que fazer no Centro com cadeirante?', 'Qual a história da Matriz e da Ponte do Carmo?']){
    assert.equal(tripReply({message},records),'');
  }
  assert.equal(tripReply({message:'Quero ir a pé pelo centro',focusBusinessId:'tenant-a'},records),'');
});
