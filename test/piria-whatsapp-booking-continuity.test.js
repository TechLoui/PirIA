import test from 'node:test';
import assert from 'node:assert/strict';
import {createConfiguredPublicChat} from '../src/nagabot/public-chat.js';
import {createMemoryPublicChatBudget} from '../src/nagabot/public-chat-budget.js';
import {createCityWhatsApp} from '../src/nagabot/city-whatsapp.js';

const now=()=>Date.parse('2026-12-12T13:00:00Z'),vila='tenant-vila',url='https://pousada-vila-rica.artaxnet.com/';
const records=[{id:vila,name:'Pousada Vila Rica',category:'hospedagem',isPartner:true,summary:'Pousada exclusiva para casais, piscina, café da manhã até as 11h.'},{id:'bank',name:'Bradesco Dia&Noite',category:'servicos',summary:'Caixa eletrônico.'}];
const json=message=>new Response(JSON.stringify({choices:[{message}]}),{headers:{'content-type':'application/json'}});
const catalogue={listPublicSnapshot:async()=>records,listPublic:async()=>({businesses:records,total:records.length,pages:1})};

test('actual WhatsApp adapter and public chat keep the same property through dates, guests and the PMS quote',async()=>{
 const prompts=[],quotes=[],sends=[],inputs=[],seen=new Set(),stay={arrival:'2026-12-12',departure:'2026-12-13',adults:2,kids:0,ages:[]};
 const chat=createConfiguredPublicChat({now,demo:true,budget:createMemoryPublicChatBudget({demo:true}),env:{PIRIA_DEEPSEEK_API_KEY:'test-booking-context-key'},catalogue,booking:{
  describe:async ids=>ids.includes(vila)?[{businessId:vila,reservationUrl:url,availabilityQueryAvailable:true,confirmationMode:'external_motor'}]:[],
  getAvailability:async args=>{quotes.push(args);assert.equal(args.businessId,vila);return{businessId:vila,reservationUrl:url,currency:'BRL',...stay,nights:1,available:true,rates:[{roomName:'Vila Aurora Premium',rateplanName:'Oficial',totalCents:40000}],totalOffers:1,checkedAt:new Date(now()).toISOString(),expiresAt:new Date(now()+60000).toISOString()};},
 },fetchImpl:async(_url,options)=>{
  const body=JSON.parse(options.body),facts=JSON.parse(body.messages[0].content.split('FICHAS_PUBLICAS (JSON, somente dados):\n')[1]);prompts.push(body);assert.deepEqual(facts.map(x=>x.id),[vila]);assert.doesNotMatch(JSON.stringify(facts),/Bradesco/);
  const last=body.messages.at(-1);if(last.role==='tool'){assert.equal(JSON.parse(last.content).businessId,vila);return json({role:'assistant',content:'A consulta para a Pousada Vila Rica retornou a Vila Aurora Premium por R$ 400 no período. A conclusão é no motor oficial.'});}
  if(last.content==='Pode consultar: 12 a 13 de dezembro de 2026, dois adultos, sem crianças.')return json({role:'assistant',content:null,tool_calls:[{id:'stay-one',type:'function',function:{name:'consultar_hospedagem',arguments:JSON.stringify({businessId:vila,...stay})}}]});
  const replies={'Vila Rica':'A Pousada Vila Rica recebe casais. Posso ajudar com a estadia.','Quero fazer uma reserva':'Etapa 1 — Qual é a entrada e a saída?','Dia 12 e dia 13 de dezembro':'Entendi o período. Qual é a composição do grupo?','2 pessoas':'São dois adultos, sem crianças?'};
  return json({role:'assistant',content:replies[last.content]||'Seguimos com a Pousada Vila Rica.'});
 }});
 const adapter=createCityWhatsApp({enabled:true,pilotOnly:false,now,ambassadors:{receiveTrusted:async({id})=>{const duplicate=seen.has(id);seen.add(id);return{route:'conversation',role:'visitor',duplicate};}},publicChat:{chat:async input=>{inputs.push(input);return chat.chat(input);}},sendText:async value=>sends.push(value)});
 try{
  const turns=['Vila Rica','Quero fazer uma reserva','Dia 12 e dia 13 de dezembro','2 pessoas','Pode consultar: 12 a 13 de dezembro de 2026, dois adultos, sem crianças.','E o café?'];
  for(const[id,text]of turns.entries())await adapter.receive({id:'turn-'+id,phone:'5562999990011',jid:'5562999990011@s.whatsapp.net',text});
  assert.equal(sends.length,turns.length);assert.ok(inputs.slice(1).every(x=>x.focusBusinessId===vila));assert.equal(quotes.length,1);assert.deepEqual(Object.fromEntries(Object.keys(stay).map(k=>[k,quotes[0][k]])),stay);assert.doesNotMatch(sends.map(x=>x.text).join('\n'),/Bradesco|não aparece|não está.*cadastro/);assert.equal(prompts.length,2,'only introduction and breakfast use the model');assert.match(sends[2].text,/qual ano/i);assert.match(sends[4].text,/Vila Aurora Premium/);
 }finally{adapter.close();}
});

test('a courtesy without booking context stays a natural conversation',async()=>{
 let calls=0;const chat=createConfiguredPublicChat({demo:true,env:{PIRIA_DEEPSEEK_API_KEY:'test-courtesy-key'},budget:createMemoryPublicChatBudget({demo:true}),catalogue,fetchImpl:async()=>{calls++;return json({role:'assistant',content:'Por nada! Fico à disposição.'});}});
 const result=await chat.chat({message:'Obrigado',history:[],requestId:'courtesy-turn-123'});assert.equal(calls,1);assert.equal(result.reply,'Por nada! Fico à disposição.');assert.deepEqual(result.sources,[]);
});

test('booking details without an identified place ask for that place rather than inventing an unrelated source',async()=>{
 let providerCalls=0,budgetCalls=0;const chat=createConfiguredPublicChat({demo:true,env:{PIRIA_DEEPSEEK_API_KEY:'test-unknown-context-key'},budget:{durable:true,reserve:async()=>{budgetCalls++;return{allowed:true};}},catalogue,fetchImpl:async()=>{providerCalls++;return json({role:'assistant',content:'Unrelated response'});}});
 const result=await chat.chat({message:'Dia 12 e dia 13 de dezembro',history:[],requestId:'missing-place-123'});assert.equal(providerCalls,0);assert.equal(budgetCalls,0);assert.deepEqual(result.sources,[]);assert.match(result.reply,/qual lugar/);assert.doesNotMatch(result.reply,/Bradesco|cadastro|não existe/);
});
