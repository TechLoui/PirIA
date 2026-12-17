import test from 'node:test';
import assert from 'node:assert/strict';
import {createCityKnowledge} from '../src/nagabot/city-knowledge.js';
import {cityReferenceIntent} from '../src/nagabot/city-reference-intent.js';
import {createConfiguredPublicChat} from '../src/nagabot/public-chat.js';
import {createMemoryPublicChatBudget} from '../src/nagabot/public-chat-budget.js';
const now=()=>Date.parse('2026-12-17T18:00:00Z');

test('city references retrieve researched topics without turning unrelated businesses or generic words into history',async()=>{
  const library=createCityKnowledge({now});
  for(const [query,id] of [['Quem fundou Pirenópolis?','city-fundacao'],['Como surgiram os mascarados?','city-mascarados-origens'],['E as Cavalhadas de 1826?','city-cavalhadas'],['Quem foi Jarbas Jayme?','city-jarbas-jayme'],['Quais livros falam das famílias tradicionais?','city-jarbas-jayme'],['Quem é o prefeito atual?','city-prefeito-atual'],['Quantos habitantes tem Piri?','city-ibge-populacao'],['Joias em prata têm indicação geográfica?','city-joias-prata'],['Quando construíram o Cine Pireneus?','city-cine-divergencia']]){
    const rows=await library.publicKnowledge({query});assert.ok(rows.some(row=>row.id===id),query);assert.ok(rows.length<=4);
    for(const row of rows){assert.match(row.source,/https:\/\//);assert.deepEqual(Object.keys(row),['id','title','content','source','validUntil']);}
  }
  assert.deepEqual(await library.publicKnowledge({query:'Quero reservar na Pousada Vila Rica'}),[]);
  assert.deepEqual(await library.publicKnowledge({query:'Olá tudo bem?'}),[]);
});

test('temporal references expire independently and ambassador approval is re-read each turn',async()=>{
  let clock=now(),reads=0,approved=true;
  const library=createCityKnowledge({now:()=>clock,ambassadors:{publicKnowledge:async()=>{reads++;return approved?[{id:'local-contribution',title:'Relato público',content:'Uma contribuição revisada.',source:'Organização local',validUntil:'2026-12-31'}]:[];}}});
  const first=await library.publicKnowledge({query:'prefeito'});
  assert.ok(first.some(row=>row.id==='city-prefeito-atual'));
  assert.ok(!first.some(row=>row.id==='local-contribution'),'approval without official source is not evidence');
  approved=false;assert.ok(!(await library.publicKnowledge({query:'prefeito'})).some(row=>row.id==='local-contribution'));assert.equal(reads,2);
  clock=Date.parse('2026-12-21T12:00:00Z');assert.ok(!(await library.publicKnowledge({query:'prefeito'})).some(row=>row.id==='city-prefeito-atual'));
  assert.ok((await library.publicKnowledge({query:'Cavalhadas'})).some(row=>row.id==='city-cavalhadas'));
  clock=Date.parse('2026-12-12T12:00:00Z');assert.deepEqual(await library.publicKnowledge({query:'Cavalhadas'}),[]);
});

test('city followups inherit visitor context and do not hijack booking or cancellation policies',()=>{
  assert.equal(cityReferenceIntent({message:'E 1826?',history:[{role:'user',content:'Conte sobre as Cavalhadas'}]}).isCityQuestion,true);
  assert.equal(cityReferenceIntent({message:'12 a 13 de dezembro, 2 adultos',history:[{role:'user',content:'Vila Rica'}]}).isCityQuestion,false);
  assert.equal(cityReferenceIntent({message:'Qual a política de cancelamento?'}).isCityQuestion,false);
  assert.equal(cityReferenceIntent({message:'Quero uma pousada nas Cavalhadas'}).isCityQuestion,false);
  assert.equal(cityReferenceIntent({message:'Quero comprar uma máscara dos mascarados'}).isCityQuestion,false);
  assert.equal(cityReferenceIntent({message:'E 1826?',history:[{role:'assistant',content:'Cavalhadas'}]}).isCityQuestion,false);
  assert.equal(cityReferenceIntent({message:'E 1826?',history:[{role:'user',content:'Cavalhadas'},{role:'user',content:'Quero reservar na Vila Rica'}]}).isCityQuestion,false);
});

test('public chat releases a selected hotel only for an explicit city topic and grounds historical numeric followups',async()=>{
  const prompts=[];
  const hotel={id:'vila',name:'Pousada Vila Rica',category:'hospedagem',isPartner:true,summary:'Hospedagem exclusiva para casais.',photos:[]};
  const chat=createConfiguredPublicChat({catalogue:{listPublic:async()=>{},listPublicSnapshot:async()=>[hotel]},knowledge:createCityKnowledge({now}),now,demo:true,budget:createMemoryPublicChatBudget({demo:true}),env:{PIRIA_DEEPSEEK_API_KEY:'test-key-never-real'},fetchImpl:async(_,options)=>{prompts.push(JSON.parse(options.body));return Response.json({choices:[{message:{content:'Conforme o Iphan, esse registro é de 1826.'}}]});}});
  const city=await chat.chat({message:'Conte a história dos mascarados',focusBusinessId:'vila',requestId:'history-focused'});
  assert.equal(city.focusedBusinessId,null);assert.deepEqual(city.sources,[]);assert.ok(city.knowledgeSources.length);assert.ok(!prompts.at(-1).messages[0].content.includes('ESTABELECIMENTO EM FOCO'));
  const followup=await chat.chat({message:'E 1826?',history:[{role:'user',content:'Conte sobre as Cavalhadas'}],requestId:'history-followup'});
  assert.ok(followup.knowledgeSources.some(row=>row.id==='city-cavalhadas'));assert.ok(!followup.reply.includes('fazer a reserva'));
  const booking=await chat.chat({message:'Qual a política de cancelamento?',focusBusinessId:'vila',requestId:'booking-preserved'});
  assert.equal(booking.focusedBusinessId,'vila');assert.equal(booking.sources[0].id,'vila');
  assert.match(prompts.at(-1).messages[0].content,/Não recuse um assunto apenas por ser político/);
});

test('an office holder cannot be inferred from another term or the date a reference was accessed',async()=>{
  const library=createCityKnowledge({now});
  for(const question of ['Quem foi o prefeito de Pirenópolis em 1511?', 'Quem foi o primeiro prefeito da cidade?', 'Quem era o prefeito em 2026?']){
    const facts=await library.publicKnowledge({query:question});
    assert.ok(!facts.some(row=>['city-prefeito-atual','city-governo-municipal'].includes(row.id)));
  }
  assert.ok((await library.publicKnowledge({query:'Quem era o prefeito de Pirenópolis em 2025?'})).some(row=>row.id==='city-prefeito-atual'));
});
