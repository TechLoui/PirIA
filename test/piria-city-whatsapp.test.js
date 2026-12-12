import test from 'node:test';
import assert from 'node:assert/strict';
import { createCityWhatsApp } from '../src/nagabot/city-whatsapp.js';

const phone = '5562999990011';
const event = (id = 'message-1', text = 'Quero saber sobre Piri', extra = {}) => ({ id, phone, text, jid: phone + '@s.whatsapp.net', ...extra });
function fixture(options = {}) {
  const sends = [], calls = [], inputs = [], seen = new Set();
  let role = 'ambassador', route = 'conversation', clock = Date.parse('2026-12-09T15:00:00Z');
  const ambassadors = { async receiveTrusted(input) { inputs.push(input); const duplicate = seen.has(input.id); seen.add(input.id); return { role, route, reply: route === 'conversation' ? '' : 'Escreva o título público.', duplicate }; } };
  const publicChat = { async chat(input) { calls.push(input); return { reply: 'Posso ajudar a descobrir Pirenópolis.', sources: [] }; } };
  const adapter = createCityWhatsApp({ ambassadors, publicChat, sendText: async payload => { sends.push(payload); }, enabled: true, now: () => clock, ...options });
  return { adapter, sends, calls, inputs, role: value => { role = value; }, route: value => { route = value; }, tick: value => { clock += value; } };
}

test('city assistant is off by default and never touches storage, model or transport', async () => {
  const adapter = createCityWhatsApp({});
  assert.deepEqual(adapter.status(), { enabled: false, pilotOnly: true });
  assert.equal((await adapter.receive(event())).reason, 'disabled');
});

test('pilot accepts only the trusted registered number; visitors trigger no model or reply', async () => {
  const f = fixture(); f.role('visitor');
  assert.equal((await f.adapter.receive(event())).reason, 'outside_pilot');
  assert.equal(f.calls.length, 0); assert.equal(f.sends.length, 0);
  assert.deepEqual(f.inputs[0], { phone, id: 'message-1', text: event().text, authenticated: true });
});

test('an authorized partner can converse without gaining ambassador contribution permissions, and revocation stops its replies',async()=>{
 let active=true;const f=fixture({ambassadors:{receiveTrusted:async()=>({role:'visitor',route:'conversation',reply:''}),isAuthorizedPhone:async()=>active}});
 const first=await f.adapter.receive(event('partner-city'));assert.equal(first.handled,true);assert.equal(first.role,'visitor');assert.equal(f.calls.length,1);active=false;const second=await f.adapter.receive(event('partner-revoked'));assert.equal(second.reason,'outside_pilot');assert.equal(f.calls.length,1);assert.equal(f.sends.length,1);f.adapter.close();
});
test('contributions never reach the model; ordinary chats retain only bounded conversational history', async () => {
  const f = fixture();
  await f.adapter.receive(event());
  assert.equal(f.calls.length, 1); assert.deepEqual(f.calls[0].history, []);
  assert.ok(!JSON.stringify(f.calls).includes(phone));
  await f.adapter.receive(event('message-2', 'E sobre cultura?'));
  assert.equal(f.calls[1].history.length, 2);
  f.route('contribution');
  await f.adapter.receive(event('message-3', 'Uma notícia ainda não revisada'));
  assert.equal(f.calls.length, 2); assert.equal(f.sends.at(-1).text, 'Escreva o título público.');
  f.route('conversation');
  await f.adapter.receive(event('message-4'));
  assert.deepEqual(f.calls.at(-1).history, []);
  assert.ok(!JSON.stringify(f.calls).includes('notícia ainda não revisada'));
});

test('verified event replay does not repeat model calls or outbound sends', async () => {
  const f = fixture();
  const results = await Promise.all([f.adapter.receive(event()), f.adapter.receive(event())]);
  assert.equal(results.filter(row => row.duplicate).length, 1);
  assert.equal(f.calls.length, 1); assert.equal(f.sends.length, 1);
  assert.match(f.sends[0].idempotencyKey, /^piria-city-[a-f0-9]{64}$/);
  assert.match(f.calls[0].requestId, /^wa_[a-f0-9]{64}$/);
});

test('revoking the registry immediately stops pilot replies and clears past conversation', async () => {
  const f = fixture();
  await f.adapter.receive(event()); f.role('visitor');
  await f.adapter.receive(event('message-revoked')); assert.equal(f.calls.length, 1);
  f.role('ambassador'); await f.adapter.receive(event('message-restored'));
  assert.deepEqual(f.calls.at(-1).history, []);
});

test('history expires in thirty minutes and never exceeds eight messages or 12000 characters', async () => {
  const f = fixture();
  for (let i = 0; i < 12; i++) await f.adapter.receive(event('long-history-' + i, 'Olá ' + i));
  assert.equal(f.calls.at(-1).history.length, 8);
  assert.ok(f.calls.every(row => row.history.reduce((sum, item) => sum + item.content.length, 0) <= 12000));
  f.tick(30 * 60_000); await f.adapter.receive(event('after-expiry'));
  assert.deepEqual(f.calls.at(-1).history, []);
});

test('invalid, group and self events are ignored before the editorial service', async () => {
  const f = fixture();
  for (const bad of [event('', 'oi'), event('a', '', {}), event('b', 'oi', { phone: 'attacker' }), event('c', 'oi', { jid: '123@g.us' }), event('d', 'oi', { fromMe: true }), event('e', 'x'.repeat(2001))]) assert.equal((await f.adapter.receive(bad)).reason, 'invalid_event');
  assert.equal(f.inputs.length, 0); assert.equal(f.calls.length, 0);
});

test('model failure is honest and long questions do not consume model requests', async () => {
  const f = fixture({ publicChat: { async chat() { throw new Error('PRIVATE-KEY'); } } });
  await f.adapter.receive(event());
  assert.match(f.sends[0].text, /Não consegui consultar/); assert.ok(!f.sends[0].text.includes('PRIVATE'));
  await f.adapter.receive(event('too-long', 'x'.repeat(1001)));
  assert.match(f.sends.at(-1).text, /1.000 caracteres/);
});

test('approved sources and official booking links are visible in WhatsApp without insecure links', async () => {
  const f = fixture({ publicChat: { async chat() { return { reply: 'Confira as opções.', knowledgeSources: [{ title: 'Festa', source: 'Comunicado público da organização' }], sources: [{ name: 'Pousada', booking: { reservationUrl: 'https://example.com/reserva' } }, { name: 'Inválida', website: 'javascript:alert(1)' }] }; } } });
  await f.adapter.receive(event());
  assert.match(f.sends[0].text, /Comunicado público/); assert.match(f.sends[0].text, /motor oficial: https:\/\/example.com\/reserva/i);
  assert.ok(!f.sends[0].text.includes('javascript:'));
});

test('public rollout can answer visitors only after pilotOnly is explicitly disabled', async () => {
  const f = fixture({ pilotOnly: false }); f.role('visitor');
  assert.equal((await f.adapter.receive(event())).handled, true);
  assert.equal(f.calls.length, 1);
});

test('a conversation mode command uses the service reply without spending a model request', async () => {
  const f = fixture({ ambassadors: { async receiveTrusted() { return { role: 'ambassador', route: 'conversation', reply: 'Modo conversa. Suas mensagens comuns não alimentam a base.' }; } } });
  await f.adapter.receive(event('choose-mode', '1'));
  assert.equal(f.calls.length, 0); assert.match(f.sends[0].text, /Modo conversa/);
});

test('city WhatsApp signals typing, remembers the selected partner and avoids repeating its links',async()=>{
 const presences=[],delays=[],place={id:'vila',name:'Vila Rica',website:'https://example.com/',instagram:'https://instagram.com/vila',booking:{reservationUrl:'https://example.com/reservar'}};
 const f=fixture({typing:async x=>presences.push(x.active),waitImpl:async ms=>delays.push(ms),randomImpl:()=>.5,publicChat:{async chat(input){f.calls.push(input);return{reply:'O café está incluído.',sources:[place],focusedBusinessId:'vila'};}}});
 try{await f.adapter.receive(event('first','Vila Rica'));assert.deepEqual(presences,[true,false]);assert.match(f.sends[0].text,/Motor oficial:/);assert.doesNotMatch(f.sends[0].text,/Instagram:|Mapa:/);await f.adapter.receive(event('second','E até que horas?'));assert.equal(f.calls[1].focusBusinessId,'vila');assert.equal(f.sends[1].text,'O café está incluído.');assert.equal(delays.length,4);await f.adapter.receive(event('third','Qual o instagram?'));assert.match(f.sends[2].text,/Instagram:/);const count=presences.length;await f.adapter.receive(event('third','Qual o instagram?'));assert.equal(presences.length,count);}finally{f.adapter.close();}
});

test('closing the city adapter stops presence and prevents an in-flight answer from being sent',async()=>{
 let release;const barrier=new Promise(r=>{release=r;}),presences=[];const f=fixture({typing:async x=>presences.push(x.active),waitImpl:async()=>{},publicChat:{async chat(){await barrier;return{reply:'Resposta tardia',sources:[]};}}});
 const request=f.adapter.receive(event('closing'));for(let i=0;i<4;i++)await new Promise(r=>setImmediate(r));f.adapter.close();release();await request;assert.deepEqual(presences,[true,false]);assert.equal(f.sends.length,0);
});

test('revocation while the model is working prevents the pending pilot reply', async () => {
  const f = fixture({ ambassadors: { async receiveTrusted() { return { role: 'ambassador', route: 'conversation', reply: '' }; }, async isAuthorizedPhone() { return false; } } });
  const result = await f.adapter.receive(event());
  assert.equal(result.reason, 'outside_pilot'); assert.equal(f.sends.length, 0);
});
