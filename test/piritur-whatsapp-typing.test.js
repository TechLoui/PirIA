import test from 'node:test';
import assert from 'node:assert/strict';
import {createWhatsAppTyping,typingDuration} from '../src/nagabot/whatsapp-typing.js';
function fixture(options={}){
 let time=0,allowed=true,id=0;const presences=[],delays=[],tasks=new Map();
 const timers={setTimeout(fn,ms){const key=++id;tasks.set(key,{fn,at:time+ms});return key;},clearTimeout(key){tasks.delete(key);}};
 const turn=createWhatsAppTyping({typing:async x=>presences.push(x.active),allowed:async()=>allowed,now:()=>time,random:()=>.5,waitImpl:async ms=>{delays.push(ms);time+=ms;},timers,...options});
 return{turn,presences,delays,tasks,revoke:()=>{allowed=false;},elapse:ms=>{time+=ms;},async tick(ms){time+=ms;for(const[key,t]of [...tasks])if(t.at<=time){tasks.delete(key);t.fn();}for(let i=0;i<5;i++)await new Promise(r=>setImmediate(r));}};
}
test('typing varies within short bounded durations without changing the text or facts',()=>{
 for(const text of ['Oi!','Uma resposta com informações úteis.'.repeat(3),'x'.repeat(6000)]){const early=typingDuration(text,{},()=>0),late=typingDuration(text,{},()=>1);assert.ok(early>=700&&late<=3200);assert.ok(late>early);}
 assert.equal(typingDuration('Oi',{typingEnabled:false}),0);assert.ok(typingDuration('🙂'.repeat(20),{},()=>NaN)>=700);
});
test('presence starts before answering, refreshes while working and always clears after sending',async()=>{
 const f=fixture();await f.turn.start();assert.deepEqual(f.presences,[true]);assert.equal(f.delays[0],350);assert.equal(f.tasks.size,1);await f.tick(6500);assert.deepEqual(f.presences,[true,true]);await f.turn.complete('Resposta curta.');assert.equal(f.delays.length,1);await f.turn.stop();await f.turn.stop();assert.deepEqual(f.presences,[true,true,false]);assert.equal(f.tasks.size,0);
});
test('model time counts toward typing time rather than adding another full pause',async()=>{
 const fast=fixture();await fast.turn.start();await fast.turn.complete('Uma resposta de tamanho médio.');assert.equal(fast.delays.length,2);assert.ok(fast.delays[1]<=3200);await fast.turn.stop();
 const slow=fixture();await slow.turn.start();slow.elapse(20000);await slow.turn.complete('Resposta longa.'.repeat(200));assert.equal(slow.delays.length,1);await slow.turn.stop();
});
test('revocation and shutdown prevent late composing and stop all timers',async()=>{
 const f=fixture();await f.turn.start();f.revoke();await f.tick(6500);assert.deepEqual(f.presences,[true,false]);assert.equal(f.tasks.size,0);await f.turn.complete('Não deve atrasar ou enviar após revogação.');assert.equal(f.delays.length,1);await f.turn.stop();assert.deepEqual(f.presences,[true,false]);assert.equal(f.tasks.size,0);
 let release;const barrier=new Promise(r=>{release=r;}),g=fixture({typing:async x=>{if(x.active)await barrier;}});const starting=g.turn.start();await new Promise(r=>setImmediate(r));const stopping=g.turn.stop();release();await starting;await stopping;assert.equal(g.tasks.size,0);
});
test('presence failure is cosmetic and disabling typing emits no presence',async()=>{
 const f=fixture({typing:async()=>{throw Error('Transport offline');}});await f.turn.start();await f.turn.complete('Resposta válida.');await f.turn.stop();assert.equal(f.tasks.size,0);
 const off=fixture({behavior:{typingEnabled:false,responseDelayMs:0}});await off.turn.start();await off.turn.complete('Resposta');await off.turn.stop();assert.deepEqual(off.presences,[]);assert.deepEqual(off.delays,[]);
});
