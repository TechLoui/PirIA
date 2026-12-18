import test from 'node:test';
import assert from 'node:assert/strict';
import {partnerEnrollmentIntent,partnerCommercialQuestion,partnerOfferText} from '../src/nagabot/partner-offer.js';
import {partnerBookingHook} from '../src/nagabot/partner-booking-hook.js';
import {parseDayWorkAnswer,dayWorkRouteIntent} from '../src/nagabot/day-work-language.js';
import {createConfiguredPublicChat} from '../src/nagabot/public-chat.js';
import {createMemoryPublicChatBudget} from '../src/nagabot/public-chat-budget.js';
const partner={id:'tenant-vila',name:'Pousada Vila Rica',category:'hospedagem',isPartner:true,summary:'Piscina e café da manhã.',booking:{confirmationMode:'external_motor',availabilityQueryAvailable:true}};
test('explicit business promotion starts self-sale while travel and refusal remain tourism',()=>{
 for(const input of ['Quero divulgar minha pousada','Como cadastro meu hotel?','Como minha empresa aparece no PiriTur?','Sou dono de uma pousada e quero divulgar','/parceria'])assert.equal(partnerEnrollmentIntent(input),true,input);
 for(const input of ['Quero reservar na pousada','Não quero ser parceiro','Qual pousada você recomenda?'])assert.equal(partnerEnrollmentIntent(input),false,input);
 assert.equal(partnerCommercialQuestion('Qual valor da parceria?'),true);assert.match(partnerOfferText({pricing:true}),/60,00/);assert.match(partnerOfferText(),/15 dias/);
});
test('partnership questions on the website return the offer and verified signup channel without model calls',async()=>{
 let calls=0;const chat=createConfiguredPublicChat({fetchImpl:async()=>{calls++;throw Error('Unexpected model');}});
 const result=await chat.chat({message:'Como cadastro minha pousada?'});assert.match(result.reply,/WhatsApp por código/);assert.match(result.reply,/wa.me/);assert.equal(result.sources.length,0);assert.equal(calls,0);
});
test('named ready partners gain a short booking hook without creating availability or claims',()=>{
 const reply='A Vila Rica tem piscina e café da manhã.';
 assert.match(partnerBookingHook({input:{message:'Vila Rica'},source:partner,reply}),/Para quais datas/);
 for(const input of [{message:'Obrigado'},{message:'Não quero reservar'},{message:'Quero cancelar minha reserva'},{message:'Só quero saber o endereço'}])assert.equal(partnerBookingHook({input,source:partner,reply}),reply);
 assert.equal(partnerBookingHook({input:{message:'Onde fica?',history:[{role:'assistant',content:'Para quais datas você quer consultar a estadia?'}]},source:partner,reply}),reply);
 assert.equal(partnerBookingHook({input:{message:'Vila Rica'},source:{...partner,isPartner:false},reply}),reply);
 assert.equal(partnerBookingHook({input:{message:'Serra do Juá'},source:{...partner,booking:{confirmationMode:'piria_inline',bookingEnabled:false}},reply}),reply);
});
test('public chat uses the real descriptor and keeps a named partner exclusive while adding the hook',async()=>{
 let prompt;const records=[partner,{id:'other',name:'Pousada Outra',category:'hospedagem',summary:'Outra pousada.',isPartner:true}];
 const chat=createConfiguredPublicChat({demo:true,budget:createMemoryPublicChatBudget({demo:true}),env:{PIRIA_DEEPSEEK_API_KEY:'fixture-autonomy-test-key'},catalogue:{listPublic:async()=>({businesses:records,total:records.length,pages:1}),listPublicSnapshot:async()=>records},booking:{describe:async()=>[{businessId:partner.id,confirmationMode:'external_motor',availabilityQueryAvailable:true,reservationUrl:'https://pousada-vila-rica.artaxnet.com/'}]},fetchImpl:async(_url,options)=>{prompt=JSON.parse(options.body);return new Response(JSON.stringify({choices:[{message:{role:'assistant',content:'A Pousada Vila Rica tem piscina e café da manhã.'}}]}),{headers:{'content-type':'application/json'}});}});
 const result=await chat.chat({message:'Vila Rica'});assert.match(result.reply,/Para quais datas/);assert.deepEqual(result.sources.map(s=>s.id),[partner.id]);assert.doesNotMatch(prompt.messages[0].content,/Não faça pergunta nem ofereça/);assert.doesNotMatch(result.reply,/R\$|confirmad|disponivel/);
 for(const message of ['Quero conhecer a Vila Rica','Agora quero conhecer a pousada Vila Rica','Me fala sobre a Vila Rica']){
  await chat.chat({message});
  assert.match(prompt.messages[0].content,/RESPOSTA DESTE TURNO.*240 caracteres/);
 }
 await chat.chat({message:'Quero conhecer a Vila Rica. Tem acessibilidade?'});
 assert.doesNotMatch(prompt.messages[0].content,/RESPOSTA DESTE TURNO/);
});
test('natural worker and employer vocabulary does not capture accommodation rates',()=>{
 assert.equal(dayWorkRouteIntent('Sou diarista'),'worker');assert.equal(dayWorkRouteIntent('Quero me cadastrar como diarista'),'worker');assert.equal(dayWorkRouteIntent('Preciso de uma camareira'),'employer');assert.equal(dayWorkRouteIntent('Qual o valor da diária do hotel?'),'');
 assert.deepEqual(parseDayWorkAnswer('fim de semana','weekdays'),[0,6]);assert.deepEqual(parseDayWorkAnswer('segunda a sexta','weekdays'),[1,2,3,4,5]);assert.deepEqual(parseDayWorkAnswer('limpeza e cozinha','roles'),['limpeza','cozinha']);assert.equal(parseDayWorkAnswer('todos menos domingo','weekdays'),null);
});

test('a local merchant can ask about promotion, price and trial without tourist suggestions',async()=>{
  const chat=createConfiguredPublicChat({env:{}});
  const history=[];
  for(const [message,expected] of [['Eu tenho uma padaria em Piri. Como divulgo com vocês?',/WhatsApp por código/],['Quanto custa?',/60,00/],['Posso testar antes?',/15 dias/]]){
    const result=await chat.chat({message,history});
    assert.match(result.reply,expected);
    if(history.length)assert.doesNotMatch(result.reply,/Posso mostrar suas fotos/);
    assert.deepEqual(result.sources,[]);
    history.push({role:'user',content:message},{role:'assistant',content:result.reply});
  }
  assert.equal(partnerEnrollmentIntent('Qual padaria abre domingo?'),false);
  assert.equal(partnerEnrollmentIntent('Como anuncio minha padaria?'),true);
});
test('no duplicate visit invitation after a natural request for the date',()=>{
  const reply='Para eu verificar valores e horários, me diga a data em que pretende ir.';
  const source={isPartner:true,id:'reserva',category:'passeios',experienceBooking:{provider:'vagafogo',businessId:'reserva'}};
  assert.equal(partnerBookingHook({source,input:{message:'Quero conhecer a Vagafogo'},reply}),reply);
});
