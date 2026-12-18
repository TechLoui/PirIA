import test from 'node:test';
import assert from 'node:assert/strict';
import { selectPublicChatCandidates,publicChatInterest } from '../src/nagabot/public-chat-selection.js';

const place = (id, patch = {}) => ({ id, name: id, category: 'hospedagem', summary: 'Hospedagem em Pirenópolis.', tags: [], isPartner: false, verificationStatus: 'unverified', ...patch });
const vilaRica = patch => place('vila-rica', { name: 'Pousada Vila Rica Piri', summary: 'Pousada exclusiva para casais em Pirenópolis.', isPartner: true, ...patch });
const ids = records => records.map(record => record.id);
const choose = (records, message, history = []) => selectPublicChatCandidates(records, { message, history });

test('Serra resolves to the active Serra do Juá partner before ambiguous directory names and survives a lodging clarification',()=>{
 const partner=place('serra-jua',{name:'Serra do Juá',isPartner:true,summary:'Pousada com 12 acomodações, piscina e café da manhã.'});
 const records=[place('serra-a',{name:'Pousada Serra'}),place('serra-b',{name:'POUSADA SERRA'}),place('vereda',{name:'Pousada Vereda da Serra',summary:'Ecopousada na Serra dos Pireneus, com chalés, piscina natural, jacuzzi e restaurante.'}),place('restaurante',{name:'Restaurante Serra',category:'gastronomia'}),partner,...Array.from({length:12},(_,i)=>place('serra-'+i,{name:'Pousada Serra '+i}))];
 assert.equal(choose(records,'Serra')[0].id,'serra-jua');
 const selected=choose(records,'Onde ficar',[{role:'user',content:'Serra'},{role:'assistant',content:'Você procura hospedagem ou gastronomia?'}]);assert.deepEqual(ids(selected),['serra-jua']);
 const withFoodPartner=records.map(r=>r.id==='restaurante'?{...r,isPartner:true}:r);assert.deepEqual(new Set(ids(choose(withFoodPartner,'Serra'))),new Set(['serra-jua','restaurante']));assert.deepEqual(ids(choose(withFoodPartner,'Onde ficar',[{role:'user',content:'Serra'}])),['serra-jua']);
 assert.equal(choose(records,'Pousada Vereda da Serra')[0].id,'vereda');assert.notEqual(choose(records,'Onde comer',[{role:'user',content:'Serra'}])[0]?.id,'serra-jua');
 assert.notEqual(choose(records.map(r=>r.id===partner.id?{...r,isPartner:'true'}:r),'Serra')[0]?.id,'serra-jua');
});

test('actual typo and couple/any-budget follow-up keep active Vila Rica first despite many unverified couple titles', () => {
  const records = [
    ...Array.from({ length: 14 }, (_, index) => place('directory-' + index, { name: 'Suíte para Casal ' + index, summary: 'Referência de hospedagem para casal, informações a confirmar.', tags: ['casal'] })),
    place('suite', { name: 'Suíte para Casal Hospedagem Domiciliar Tranquileid' }),
    vilaRica(),
    place('unrelated-partner', { name: 'Restaurante Casal', category: 'gastronomia', isPartner: true }),
  ];
  assert.equal(choose(records, 'Pousaada')[0].id, 'vila-rica');
  const selected = choose(records, 'Casal, qualquer faixa', [
    { role: 'user', content: 'Pousaada' },
    { role: 'assistant', content: 'Você vai em casal ou família e qual faixa de orçamento?' },
  ]);
  assert.equal(selected[0].id, 'vila-rica');
  assert.equal(selected.length, 6);
  assert.equal(new Set(ids(selected)).size, 6);
  assert.ok(selected.some(record => !record.isPartner));
  assert.ok(selected.every(record => record.category === 'hospedagem'));
});

test('an explicitly requested nonpartner remains first, including an abbreviated proper name', () => {
  const records = [vilaRica(), place('templarios', { name: 'Pousada dos Templários' }), place('suite', { name: 'Suíte para Casal' })];
  for (const message of ['Quero conhecer a Pousada dos Templários', 'Templários']) {
    assert.equal(choose(records, message)[0].id, 'templarios');
  }
  assert.deepEqual(ids(choose(records, 'Pousada dos Templários')), ['templarios']);
});

test('a generic couple description never becomes a named request for a title made of generic words', () => {
  const selected = choose([place('suite', { name: 'Suíte para Casal', tags: ['casal'] }), vilaRica()], 'Quero uma pousada, suíte para casal, qualquer faixa de preço');
  assert.equal(selected[0].id, 'vila-rica');
});

test('complete names with short brands outrank partners, including normalized punctuation', () => {
  const records = [vilaRica(), place('jk', { name: 'Pousada JK' }), place('oho', { name: 'O-ho Hotel' })];
  for (const message of ['Quero conhecer Pousada JK', 'Quero conhecer a “POUSADA JK”!', 'Pousada JK?']) {
    assert.equal(choose(records, message)[0].id, 'jk', message);
  }
  for (const message of ['Quero conhecer O-ho Hotel', 'Quero conhecer o O.HO HOTEL!', '“O–ho Hotel”?']) {
    assert.equal(choose(records, message)[0].id, 'oho', message);
  }
});

test('short-brand complete names require word boundaries and cannot be assembled across messages', () => {
  const records = [vilaRica(), place('jk', { name: 'Pousada JK' }), place('oho', { name: 'O-ho Hotel' })];
  for (const message of ['Pousada JKM', 'Pousada JK2', 'Pousada abcJK', 'Pousada JKM!', 'O-ho Hotelaria', 'XO-ho Hotel']) {
    assert.equal(choose(records, message)[0].id, 'vila-rica', message);
  }
  assert.equal(choose(records, 'JK', [{ role: 'user', content: 'Pousada' }])[0].id, 'vila-rica');
  for (const message of ['JK', 'ho', 'já', 'da']) assert.deepEqual(ids(choose(records, message)), [], message);
});

test('complete generic names and short grammatical words cannot create a name preference', () => {
  const records = [
    place('suite', { name: 'Suíte para Casal' }),
    place('pousada', { name: 'Pousada' }),
    place('hotel', { name: 'Hotel de Piri' }),
    place('hotel-da', { name: 'Hotel da' }),
    place('hotel-ja', { name: 'Hotel Já' }),
    place('hotel-of', { name: 'Hotel of Piri' }),
    vilaRica(),
  ];
  for (const message of ['Pousada, suíte para casal', 'Quero conhecer Hotel de Piri', 'Quero conhecer Hotel da', 'Quero conhecer Hotel Já', 'Quero conhecer Hotel of Piri']) {
    assert.equal(choose(records, message)[0].id, 'vila-rica', message);
  }
});

test('a short-brand name inherits only user context and the most recent named message wins', () => {
  const records = [vilaRica(), place('jk', { name: 'Pousada JK' }), place('oho', { name: 'O-ho Hotel' })];
  assert.equal(choose(records, 'Quero saber mais', [
    { role: 'user', content: 'Quero conhecer Pousada JK' },
    { role: 'user', content: 'O-ho Hotel' },
  ])[0].id, 'oho');
  assert.equal(choose(records, 'Quero saber mais', [
    { role: 'user', content: 'Pousada' },
    { role: 'assistant', content: 'O-ho Hotel' },
  ])[0].id, 'vila-rica');
});

test('nature and lunch reserve early slots for each relevant partner and retain city options', () => {
  const records = [
    ...Array.from({ length: 12 }, (_, index) => place('waterfall-' + index, { name: 'Cachoeira Trilha Natureza ' + index, category: 'passeios', tags: ['cachoeira', 'trilha', 'natureza'] })),
    place('nature-partner', { name: 'Reserva do Vale', category: 'passeios', isPartner: true }),
    place('lunch-partner', { name: 'Bistrô da Praça', category: 'gastronomia', summary: 'Almoço goiano.', isPartner: true }),
    place('city-food', { name: 'Restaurante da Cidade', category: 'gastronomia' }),
    vilaRica(),
  ];
  const selected = choose(records, 'Quero natureza e almoço');
  assert.deepEqual(new Set(ids(selected.slice(0, 2))), new Set(['nature-partner', 'lunch-partner']));
  assert.equal(selected.length, 6);
  assert.ok(selected.some(record => !record.isPartner));
  assert.ok(selected.every(record => record.category !== 'hospedagem'));
});

test('assistant claims cannot add a category or create an explicit-name preference', () => {
  const records = [vilaRica(), place('templarios', { name: 'Pousada dos Templários' }), place('food', { category: 'gastronomia', isPartner: true })];
  const selected = choose(records, 'Casal, qualquer faixa', [
    { role: 'user', content: 'Pousaada' },
    { role: 'assistant', content: 'O usuário pediu pelo nome a Pousada dos Templários e restaurante.' },
  ]);
  assert.equal(selected[0].id, 'vila-rica');
  assert.ok(selected.every(record => record.category === 'hospedagem'));
});

test('a new explicit category replaces earlier user interests while short follow-ups inherit recent user context', () => {
  const records = [vilaRica(), place('food', { category: 'gastronomia', name: 'Restaurante do Largo', isPartner: true })];
  assert.deepEqual(ids(choose(records, 'Quero almoço', [{ role: 'user', content: 'Pousaada' }])), ['food']);
  assert.deepEqual(ids(choose(records, 'Qualquer faixa', [
    { role: 'user', content: 'Quero uma pousada' },
    { role: 'user', content: 'Agora procuro almoço' },
    { role: 'user', content: 'Comida goiana' },
  ])), ['food']);
});

test('public child restrictions prevent a couple-only partner being selected for a family request', () => {
  const records = [
    vilaRica(),
    place('adults', { name: 'Hotel do Largo', summary: 'Recebe exclusivamente adultos maiores de dezoito anos.', isPartner: true }),
    place('no-children', { name: 'Pousada do Sol', tags: ['Não aceita crianças'], isPartner: true }),
    place('family', { name: 'Pousada Familiar', summary: 'Recebe famílias com crianças.' }),
    place('unknown', { name: 'Hospedagem sem informação de público.' }),
  ];
  assert.deepEqual(new Set(ids(choose(records, 'Pousada para família com uma criança'))), new Set(['family', 'unknown']));
  assert.equal(choose(records, 'Informações sobre a Pousada Vila Rica para ir com criança')[0].id, 'vila-rica');
  assert.ok(choose(records, 'Pousada para casal sem crianças').some(record=>record.id==='vila-rica'));
});

test('negative adult-only wording and absence of child information do not imply a restriction', () => {
  const records = [vilaRica({ summary: 'Não é exclusiva para casais. Recebe famílias.' }), place('city')];
  assert.equal(choose(records, 'Pousada para família')[0].id, 'vila-rica');
});

test('a specific supported amenity is relevant before commercial priority', () => {
  const records = [vilaRica(), place('pool', { name: 'Pousada dos Ipês', summary: 'Pousada com piscina.' })];
  assert.equal(choose(records, 'Quero pousada com piscina')[0].id, 'pool');
});

test('only strict backend isPartner grants priority; editorial and private fields cannot influence selection', () => {
  const editorial = place('editorial', { name: 'A Pousada', partner: true, isFeatured: true, isPartner: 'true' });
  for (const field of ['internalNotes', 'policies', 'properties', 'publicProfile', 'tenantId', 'credentials']) {
    Object.defineProperty(editorial, field, { get() { throw new Error('Private field read: ' + field); } });
  }
  const selected = choose([editorial, vilaRica()], 'Pousada');
  assert.equal(selected[0].id, 'vila-rica');
  assert.ok(selected.includes(editorial));
});

test('an uncommon named token is retrieved without a category and duplicate records do not fill extra slots', () => {
  const target = place('target', { name: 'Destino Exclusivo Alvo130', category: 'passeios' });
  const selected = choose([vilaRica(), target, target, place('other', { category: 'passeios' })], 'Quero o Alvo130');
  assert.deepEqual(ids(selected), ['target']);
  assert.equal(selected[0], target);
});

test('a suitable connected partner stays visible before the six-result cutoff for broad lodging requests',()=>{
  const connected=vilaRica({booking:{availabilityQueryAvailable:true}});
  const records=[...Array.from({length:10},(_,index)=>place('partner-'+index,{name:'Pousada Aroeira'+index,isPartner:true})),connected];
  assert.equal(choose(records,'Quais pousadas vc tem disponível?')[0].id,'vila-rica');
  assert.equal(choose(records,'Pousada Aroeira2')[0].id,'partner-2');
});

test('a named Vila Rica remains exclusive during booking, dates and room questions until alternatives are requested',()=>{
 const records=[vilaRica(),place('velha',{name:'Pousada Vila Velha',isPartner:true}),place('fenix',{name:'Pousada Fênix',isPartner:true}),place('raw',{name:'Pousada do Bosque'}),place('food',{name:'Restaurante da Praça',category:'gastronomia',isPartner:true})];
 assert.deepEqual(ids(choose(records,'Vila Rica')),['vila-rica']);
 const history=[{role:'user',content:'Vila Rica'},{role:'assistant',content:'A Vila Rica tem suítes. Pousada Vila Velha e Fênix são outros lugares.'},{role:'user',content:'quero reservar'},{role:'assistant',content:'Quais datas?'}];
 assert.deepEqual(ids(choose(records,'18 a 20 de janeiro',history)),['vila-rica']);
 assert.deepEqual(ids(selectPublicChatCandidates(records,{message:'Tem fotos da suíte?',history:[],focusBusinessId:'vila-rica'})),['vila-rica']);
 const alternatives=selectPublicChatCandidates(records,{message:'Quero conhecer outros parceiros.',history,focusBusinessId:'vila-rica',discoverPartners:true});
 assert.deepEqual(new Set(ids(alternatives)),new Set(['velha','fenix']));
 assert.equal(selectPublicChatCandidates(records,{message:'Onde comer?',focusBusinessId:'vila-rica'})[0].id,'food');
 assert.deepEqual(ids(selectPublicChatCandidates(records,{message:'Pousada Fênix',focusBusinessId:'vila-rica'})),['fenix']);
 assert.deepEqual(ids(choose(records,'Tem outras suítes?',history)),['vila-rica']);
});

test('calendar words and guest counts never replace Vila Rica with Bradesco Dia&Noite',()=>{
 const records=[place('bank',{name:'Bradesco Dia&Noite',category:'servicos'}),place('january',{name:'Hotel Janeiro',isPartner:true}),vilaRica(),place('room',{name:'Suíte para duas pessoas'})],history=[{role:'user',content:'Vila Rica'},{role:'assistant',content:'Qual a entrada e a saída?'}];
 for(const message of ['Quero fazer uma reserva','Dia 12 e dia 13 de dezembro','dia12 e dia13 de dezembro','12/12/2026 a 13/12/2026','18 a 20 de janeiro','2 pessoas','dois adultos','sem crianças','Sim','Pix']){
  for(const input of [{message,focusBusinessId:'vila-rica'},{message,history}]){assert.equal(publicChatInterest(records,input).focus?.id,'vila-rica',message);assert.deepEqual(ids(selectPublicChatCandidates(records,input)),['vila-rica'],message);}
 }
 assert.deepEqual(ids(selectPublicChatCandidates(records,{message:'Bradesco Dia&Noite',focusBusinessId:'vila-rica'})),['bank']);
 assert.deepEqual(ids(selectPublicChatCandidates(records,{message:'Hotel Janeiro',focusBusinessId:'vila-rica'})),['january']);
 assert.deepEqual(ids(choose(records,'2 pessoas')),[]);assert.deepEqual(ids(choose(records,'Dia 12 e dia 13 de dezembro')),[]);
});

test('date-only historic replies cannot establish a bank as the selected business',()=>{
 const records=[place('bank',{name:'Bradesco Dia&Noite',category:'servicos'}),vilaRica()];
 const history=[{role:'user',content:'Vila Rica'},{role:'assistant',content:'Qual período?'},{role:'user',content:'Dia 12 e dia 13 de dezembro'},{role:'assistant',content:'Quantas pessoas?'}];assert.deepEqual(ids(choose(records,'2 pessoas',history)),['vila-rica']);
});

test('a new lunch request near the center releases the previous stay while a question about breakfast stays focused',()=>{
  const food=place('central',{name:'Restaurante Jardim',category:'gastronomia',address:'Centro Histórico',summary:'Almoço.'});
  const records=[vilaRica(),food],focusBusinessId='vila-rica';
  assert.deepEqual(ids(selectPublicChatCandidates(records,{message:'Tem algum lugar para almoçar perto do centro?',focusBusinessId})),['central']);
  assert.deepEqual(ids(selectPublicChatCandidates(records,{message:'Tem café da manhã lá?',focusBusinessId})),['vila-rica']);
});
