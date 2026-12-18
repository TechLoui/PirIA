import test from 'node:test';
import assert from 'node:assert/strict';
import {createConfiguredPublicChat} from '../src/nagabot/public-chat.js';
import {checkReply,createChatQuality} from '../src/nagabot/chat-quality.js';
import {createMemoryRepository} from '../src/nagabot/repository.js';
import {createCityWhatsApp} from '../src/nagabot/city-whatsapp.js';
import {collectStay} from '../src/nagabot/visit-stay.js';
import {referralCommand} from '../src/nagabot/partner-referrals.js';
import {dayWorkRouteIntent} from '../src/nagabot/day-work-language.js';

const offline=createConfiguredPublicChat({demo:true,env:{},fetchImpl:()=>assert.fail('Unexpected model call')});
for(const intro of ['','Sou parceiro, ','Já sou parceira. ','Oi, sou parceiro do PiriTur! ']){
 for(const ask of ['Como indico outra empresa','Quero indicar uma empresa','Como posso convidar outro empresário']){
  for(const end of ['',' para o PiriTur?',' pra PirIA?', ' pro PiriTur', ' para ser parceiro?']){
    const message=intro+ask+end;
    test('Invitation · '+message,async()=>{
     assert.ok(referralCommand(message));
     const result=await offline.chat({message});
     assert.match(result.reply,/WhatsApp cadastrado.*\/indicar/);
     assert.doesNotMatch(result.reply,/painel/i);
    });
  }
 }
}
test('Tourist recommendations are distinct from commercial referrals',()=>{
 for(const message of ['Me indica outra pousada','Pode indicar outra empresa de passeios?', 'Não quero indicar outra empresa', 'Quero reservar'])assert.equal(referralCommand(message),false);
});
test('Original commercial call to action routes to the official signup, no model',async()=>{
 const r=await offline.chat({message:'Olá! Quero saber como integrar meu negócio à PirIA, no Piritur.'});
 assert.match(r.reply,/15 dias.*código.*556292188519/s);
});
test('Separate work and accommodation requests',()=>{
 for(const q of ['Qual a diária para 2 pessoas?','Vagas para dois adultos','Garçom, quanto custa a diária?','Quero uma diária na Vila Rica'])assert.equal(dayWorkRouteIntent(q),'');
 for(const q of ['Procuro garçom','Tenho uma vaga de camareira','Quero contratar uma recepcionista'])assert.equal(dayWorkRouteIntent(q),'employer');
 for(const q of ['Vagas de limpeza','Tem vaga pra camareira no centro?','Trabalho como garçom'])assert.equal(dayWorkRouteIntent(q),'jobs');
});
test('Visitor fragments complete a previously started stay with no property switch',()=>{
 const source={id:'tenant-vila',name:'Pousada Vila Rica',category:'hospedagem',isPartner:true};
 const result=collectStay({history:[],message:'2 adultos sem crianças'},source,[source],Date.parse('2026-12-15T14:00:00Z'),{businessId:source.id,active:true},['Entrada em 22/12/2026','Saída em 23/12/2026']);
 assert.equal(result.args?.arrival,'2026-12-22');assert.equal(result.args?.departure,'2026-12-23');assert.equal(result.args?.adults,2);
});
test('A transport restart while typing never sends old answers on the next socket',async()=>{
 let live=true;const sent=[];
 const wa=createCityWhatsApp({enabled:true,pilotOnly:false,ambassadors:{receiveTrusted:async()=>({route:'conversation'})},
   publicChat:{chat:async()=>{live=false;return{reply:'old reply',sources:[]}}},sendText:async x=>sent.push(x)});
 try{const response=await wa.receive({id:'id1',text:'Oi!',phone:'5562999990011'},()=>live);assert.equal(response.reason,'stale');assert.deepEqual(sent,[]);}finally{wa.close();}
});
test('Only one reply to a three-message burst, with the complete question',async()=>{
 const sent=[],calls=[];
 const wa=createCityWhatsApp({enabled:true,settleMs:15,pilotOnly:false,ambassadors:{receiveTrusted:async()=>({route:'conversation'})},
   publicChat:{chat:async(input,opts)=>{calls.push({input,opts});return{reply:'Oi!',sources:[]}}},sendText:async x=>sent.push(x)});
 try{await Promise.all(['Vila Rica','Quero reservar','2 adultos'].map((text,i)=>wa.receive({id:'msg'+i,text,phone:'5562999990012'})));
   assert.equal(sent.length,1);assert.equal(calls.length,1);assert.deepEqual(calls[0].opts.fragments,['Vila Rica','Quero reservar']);
   assert.equal(calls[0].input.message,'2 adultos');}finally{wa.close();}
});
test('City prices require evidence and a known partner cannot be denied',()=>{
 const facts=[{content:'O valor publicado é R$ 2.400,00.'}];
 assert.match(checkReply({reply:'Custou R$ 24.000,00',city:true,facts}),/Não consegui/);
 assert.equal(checkReply({reply:'Custou R$ 2.400,00',city:true,facts}),'');
 assert.match(checkReply({reply:'Ela não aparece no meu cadastro.',source:{isPartner:true,name:'Vila Rica'}}),/Vila Rica está no guia/);
});
test('Funnel counts never store questions or applicant information',async()=>{
 const repository=createMemoryRepository(),quality=createChatQuality({repository});
 const service=quality.wrap({chat:async({message})=>({reply:'OK',projectTopic:message})});
 for(const message of ['signup','day-work','referral'])await service.chat({message});
 await new Promise(resolve=>setImmediate(resolve));
 const summary=await quality.summary();
 assert.equal(summary.partnerQuestions,1);assert.equal(summary.jobs,1);assert.equal(summary.referrals,1);
 assert.doesNotMatch(JSON.stringify(summary),/day-work|signup/);
});
