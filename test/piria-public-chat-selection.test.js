import test from 'node:test';
import assert from 'node:assert/strict';
import { selectPublicChatCandidates } from '../src/nagabot/public-chat-selection.js';

const place = (id, patch = {}) => ({ id, name: id, category: 'hospedagem', summary: 'Hospedagem em Pirenópolis.', tags: [], isPartner: false, verificationStatus: 'unverified', ...patch });
const vilaRica = patch => place('vila-rica', { name: 'Pousada Vila Rica Piri', summary: 'Pousada exclusiva para casais em Pirenópolis.', isPartner: true, ...patch });
const ids = records => records.map(record => record.id);
const choose = (records, message, history = []) => selectPublicChatCandidates(records, { message, history });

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
  assert.equal(choose(records, 'Pousada dos Templários')[1].id, 'vila-rica');
});

test('a generic couple description never becomes a named request for a title made of generic words', () => {
  const selected = choose([place('suite', { name: 'Suíte para Casal', tags: ['casal'] }), vilaRica()], 'Quero uma pousada, suíte para casal, qualquer faixa de preço');
  assert.equal(selected[0].id, 'vila-rica');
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
