import test from 'node:test';
import assert from 'node:assert/strict';
import {createConfiguredPublicChat} from '../src/nagabot/public-chat.js';
import {createMemoryPublicChatBudget} from '../src/nagabot/public-chat-budget.js';
import {createCityWhatsApp} from '../src/nagabot/city-whatsapp.js';
import {createCityKnowledge} from '../src/nagabot/city-knowledge.js';
import {SERRA_API, SERRA_SITE,publicSerraUrl} from '../src/nagabot/serra-site.js';
import {SERRA_BUSINESS} from '../src/nagabot/serra-continuation.js';
import {projectGuide} from '../src/nagabot/project-guide.js';
import {publicBusiness} from '../src/nagabot/catalogue.js';
import {cityReferenceIntent} from '../src/nagabot/city-reference-intent.js';
import {deliveredContent} from '../src/nagabot/conversation-links.js';

const serra={id:SERRA_BUSINESS,name:'Serra do Juá',category:'hospedagem',website:SERRA_API+'/',sources:[{url:SERRA_API+'/'}],
  summary:'Pousada com vista para a cidade de Pirenópolis',isPartner:true,photos:[]};
const now=()=>Date.parse('2026-12-21T16:00:00Z');
const library=createCityKnowledge({now});
function service(model){
  return createConfiguredPublicChat({demo:true,now,env:{PIRIA_DEEPSEEK_API_KEY:'fixture-only-key'},budget:createMemoryPublicChatBudget({demo:true}),
    catalogue:{listPublic:async()=>({businesses:[serra],total:1,pages:1})},knowledge:library,
    continuation:{configured:true},booking:{describe:async()=>[{businessId:serra.id,confirmationMode:'piria_inline'}]},
    fetchImpl:async(_,options)=>Response.json({choices:[{message:{content:model(JSON.parse(options.body))}}]})});
}
function whatsapp(t,publicChat,settings={}){
  const sends=[],calls=[];
  const adapter=createCityWhatsApp({enabled:true,ambassadors:{receiveTrusted:async()=>({route:'conversation',role:'ambassador'})},
    publicChat:{chat(input,extra){calls.push(input);return publicChat.chat(input,extra);}},sendText:async({text})=>sends.push(text),...settings});
  let i=0;
  t.after(()=>adapter.close());
  return {calls,sends,async ask(text,phone='5562999990000'){await adapter.receive({phone,text,id:'check-'+(++i)});return sends.at(-1);}};
}

test('WhatsApp reproduces the geography conversation without a project pitch, itinerary or hotel links',async t=>{
  let modelCalls=0;
  const f=whatsapp(t,service(()=>{modelCalls++;return 'Resposta indevida.';}));
  const geography='Piria, o que você sabe sobre a geografia de Piri?';
  assert.equal(projectGuide(geography),null);
  assert.match(await f.ask(geography),/Cerrado.*\n\n.*Rio das Almas/);
  assert.match(await f.ask('Quero conhecer'),/Ponte do Carmo/);
  assert.match(await f.ask('Não quero roteiro no momento, quero saber sobre a cidade'),/Meia Ponte/);
  assert.doesNotMatch(f.sends.join(' '),/Sou a PirIA|roteiro|pousada|Serra do Juá|hospeda|https?:|reservar/i);
  assert.equal(modelCalls,0);
  const reply=await f.ask('Por que você me enviou o site da Serra do Juá?');
  assert.doesNotMatch(reply,/não enviei|seu aplicativo|https?:|que atendo/i);
  assert.match(reply,/confusão/);
  assert.equal(f.calls.length,3);
});

test('Explicit site request after a city question uses the official domain exactly once and complaint never resends it',async t=>{
  const f=whatsapp(t,service(()=>{throw Error('no model needed');}));
  await f.ask('Qual a geografia de Piri?');
  const site=await f.ask('Qual o site da Serra do Juá?');
  assert.equal(site.split(SERRA_SITE).length,2);assert.doesNotMatch(site,/railway/);
  assert.match(await f.ask('Por que você me enviou o site da Serra do Juá?'),/Enviei o link/);
  assert.match(await f.ask('Você falou que não enviou e enviou'),/Enviei o link/);
  assert.match(await f.ask('Não mande mais links'),/sem acrescentar links/);
  assert.doesNotMatch(f.sends.slice(-2).join(' '),/https?:|não enviei|aplicativo/i);
  assert.match(await f.ask('Me passe o site da Serra do Juá de novo'),/www\.serradojua\.com\.br/);
});

test('Successful delivery is reflected in history, isolated by phone and distinct from an unrequested shortlist',async t=>{
  const f=whatsapp(t,{chat:async()=>({reply:'É uma pousada.',sources:[serra],focusedBusinessId:serra.id})});
  assert.equal(await f.ask('Serra do Juá'),'É uma pousada.');
  assert.match(await f.ask('Manda o site'),/Site: https:\/\/www.serradojua.com.br\//);
  assert.match(await f.ask('Por que enviou esse link?'),/Enviei/);
  await f.ask('Entendi');
  assert.match(f.calls.at(-1).history.at(-3).content,/www\.serradojua\.com\.br/);
  assert.doesNotMatch(await f.ask('Por que mandou o site?','5562999990001'),/Enviei|https:/);
  assert.doesNotMatch(deliveredContent('Abrir '+SERRA_SITE+'/reserva#continuar=secret'),/continuar|secret/);
  assert.doesNotMatch(deliveredContent('Rota https://maps.google.com/?origin=123'),/123/);
});

test('Failed deliveries are not invented in the visitor history',async t=>{
  let fail=true;
  const f=whatsapp(t,{chat:async()=>({reply:'Conheça.',sources:[serra]})},{sendText:async()=>{if(fail)throw Error('offline');}});
  await assert.rejects(f.ask('Me manda o site da Serra do Juá'),/offline/);fail=false;
  await f.ask('Bom dia');
  assert.equal(f.calls.at(-1).history.some(m=>m.role==='assistant'),false);
});

test('The full guide drops a prior hotel focus for geography and leaves the booking assistant out of the request',async()=>{
  let prompt;
  const chat=service(body=>{prompt=body;return 'Segundo a Prefeitura, o Rio das Almas corta a área urbana.';});
  const message='PirIA, quais rios fazem parte da hidrografia de Piri?';
  const result=await chat.chat({message,focusBusinessId:serra.id,history:[{role:'user',content:'Serra do Juá'}]});
  assert.deepEqual(result.sources,[]);assert.equal(result.focusedBusinessId,null);
  assert.doesNotMatch(prompt.messages[0].content,/ESTABELECIMENTO EM FOCO|IA Juá|serra-do-ju-production/);
  assert.ok(result.knowledgeSources.some(s=>s.id==='city-hidrografia'));
  assert.equal(cityReferenceIntent({message:'Quero uma pousada na Serra dos Pireneus'}).isCityQuestion,false);
  assert.equal(projectGuide('PirIA, o que você sabe sobre o Rio das Almas?'),null);
  assert.equal(projectGuide('PirIA, o que você sabe fazer?').projectTopic,'overview');
});

test('Legacy Serra catalogue, credits and source links use the public domain without changing unrelated hosts',()=>{
  const photo={provider:'official_website',reviewStatus:'approved',displayAllowed:true,sourceUrl:SERRA_API+'/foto',attribution:'Acervo · '+SERRA_API+'/foto'};
  const row=publicBusiness({...serra,photos:[photo]});
  assert.equal(row.website,SERRA_SITE+'/');assert.doesNotMatch(JSON.stringify(row),/railway/);
  assert.equal(publicSerraUrl(SERRA_API+'.example.org/'),SERRA_API+'.example.org/');
  assert.equal(serra.website,SERRA_API+'/');
});
