import test from 'node:test';
import assert from 'node:assert/strict';
import {createChatQuality,checkReply,reasoningTier} from '../src/nagabot/chat-quality.js';
import {createCityKnowledge,reviewedExplanation} from '../src/nagabot/city-knowledge.js';
import {createMemoryRepository} from '../src/nagabot/repository.js';
import {createConfiguredPublicChat} from '../src/nagabot/public-chat.js';
import {createMemoryPublicChatBudget} from '../src/nagabot/public-chat-budget.js';

const now=()=>Date.parse('2026-12-17T12:00:00Z');
const message='Compare as origens das Cavalhadas e dos mascarados em Pirenópolis.';
const refs=['https://pirenopolis.go.leg.br/historia/','https://www.gov.br/iphan/pt-br/'].map((source,i)=>({
  id:'city-'+i,title:'Cavalhadas',source,content:'Os mascarados participam da festa.',validUntil:'2027-01-01'
}));
const wait=()=>new Promise(resolve=>setImmediate(resolve));
test('adaptive reasoning only for analysis and planning, never for a booking or focused partner',()=>{
  const base={model:'deepseek-flash',message,refs,city:true};
  assert.equal(reasoningTier(base),'pro');
  assert.equal(reasoningTier({...base,refs:[refs[0],refs[0]]}),'reasoning');
  assert.equal(reasoningTier({...base,refs:[]}),'flash');
  assert.equal(reasoningTier({...base,focused:'tenant-hotel'}),'flash');
  assert.equal(reasoningTier({...base,message:'Compare valores para reservar uma diária'}),'flash');
  assert.equal(reasoningTier({...base,message:'Monte um roteiro de dois dias a pé',city:false}),'reasoning');
});
test('Pro failure falls back to Flash, next analysis respects cap, counters never contain chat data',async()=>{
  const repository=createMemoryRepository();
  const env={PIRIA_DEEPSEEK_API_KEY:'fake-key-for-test',PIRIA_PRO_DAILY_LIMIT:'1'};
  const quality=createChatQuality({repository,now,env}),calls=[];
  const service=quality.wrap(createConfiguredPublicChat({quality,now,env,demo:true,
    budget:createMemoryPublicChatBudget({demo:true}),catalogue:{listPublic:async()=>({businesses:[],total:0,pages:0})},
    knowledge:{publicKnowledge:async()=>refs},
    fetchImpl:async(url,options)=>{
      const body=JSON.parse(options.body);calls.push(body);
      if(body.model==='deepseek-v4-pro')return new Response('',{status:503});
      return Response.json({choices:[{message:{role:'assistant',content:'Os mascarados participam da festa.',reasoning_content:'internal-only'}}],usage:{total_tokens:40}});
    }
  }));
  const one=await service.chat({message},{channel:'whatsapp'});
  const two=await service.chat({message});
  assert.deepEqual(calls.map(c=>c.model),['deepseek-v4-pro','deepseek-flash','deepseek-flash']);
  assert.equal(calls[0].thinking.type,'enabled');assert.equal(calls[0].temperature,undefined);
  assert.equal(calls[2].thinking.type,'enabled');assert.equal(calls[2].temperature,undefined);
  assert.doesNotMatch(JSON.stringify([one,two,calls]),/internal-only/);
  await wait();
  const totals=await quality.summary();
  assert.equal(totals.requests,2);assert.equal(totals.whatsapp,1);
  assert.equal(totals.fallback,1);assert.equal(totals.tokens,80);assert.equal(totals.reasoning,1);
  assert.doesNotMatch(JSON.stringify(totals),/Cavalhadas|internal-only|fake-key/);
});
test('confirmation, amount, availability and date without evidence get a safe answer',()=>{
  const source={name:'Pousada teste',booking:{availabilityQueryAvailable:true}};
  assert.match(checkReply({reply:'Sua reserva foi confirmada!'}),/comprovante/);
  assert.match(checkReply({reply:'Pagamento aprovado.'}),/comprovante/);
  assert.match(checkReply({reply:'A diária sai por R$ 350',source}),/consultar/);
  assert.match(checkReply({reply:'Temos duas vagas.',source}),/consultar/);
  assert.match(checkReply({reply:'A festa começou em 1890.',city:true,facts:refs}),/confirmar/);
  assert.equal(checkReply({reply:'A festa começou em 1890.',city:true,facts:[{content:'Trecho: relato de 1890.'}]}),'');
});
test('provider errors are counted and claims renew on the local calendar day',async()=>{
  const repository=createMemoryRepository();let clock=now();
  const quality=createChatQuality({repository,now:()=>clock,env:{PIRIA_PRO_DAILY_LIMIT:'1'}});
  const service=quality.wrap({chat:async()=>{throw new Error('network');}});
  await assert.rejects(()=>service.chat({message}),/network/);await wait();
  assert.equal((await quality.summary()).errors,1);
  assert.equal(await quality.claim(),true);
  clock=Date.parse('2026-12-18T02:59:59Z');assert.equal(await quality.claim(),false);
  clock+=1000;assert.equal(await quality.claim(),true);assert.equal((await quality.summary()).requests,0);
});

test('a rejected year can fall back only on matching reviewed cultural material',async()=>{
  const query='E os mascarados, o que representam?';
  const facts=await createCityKnowledge({now}).publicKnowledge({query});
  const reviewed=reviewedExplanation(query,[...facts.map(f=>({...f,content:'Texto inventado.'})),...facts]);
  assert.equal(reviewed.length,2);
  assert.ok(reviewed.every(r=>!r.content.includes('inventado')));
  assert.deepEqual(reviewedExplanation('Em que ano surgiram os mascarados?',facts),[]);
  assert.deepEqual(reviewedExplanation('O que representam as bandeiras?',facts),[]);
});

test('an unverified year does not replace the answer about the mascarados with a date warning',async()=>{
  const chat=createConfiguredPublicChat({now,env:{PIRIA_DEEPSEEK_API_KEY:'fake-key-for-test'},demo:true,
    budget:createMemoryPublicChatBudget({demo:true}),catalogue:{listPublic:async()=>({businesses:[],total:0,pages:0})},
    knowledge:createCityKnowledge({now}),
    fetchImpl:async()=>Response.json({choices:[{message:{role:'assistant',content:'Os mascarados surgiram em 1897.'}}]})});
  const result=await chat.chat({message:'E os mascarados, o que representam?'});
  assert.match(result.reply,/Iphan/);
  assert.doesNotMatch(result.reply,/1897|confirmar essa data/);
  assert.ok(result.knowledgeSources.every(r=>r.source.includes('iphan.gov.br')));
});
