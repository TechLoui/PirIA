import test from 'node:test';
import assert from 'node:assert/strict';
import {createVault} from '../src/nagabot/vault.js';
import {collectStay} from '../src/nagabot/visit-stay.js';
import {createTripStore,tripCommand} from '../src/nagabot/saved-trip.js';
import {createCityWhatsApp} from '../src/nagabot/city-whatsapp.js';
import {randomBytes} from 'node:crypto';

const time=Date.parse('2026-12-17T17:00:00Z');
const source={id:'tenant-vila',isPartner:true,category:'hospedagem',name:'Pousada Vila Rica'};
const other={...source,id:'tenant-lara',name:'Pousada Lara'};
const receive=(message,previous,history=[])=>collectStay({message,history},source,[source,other],time,previous);
const complete={arrival:'2027-02-18',departure:'2027-02-20',adults:2,kids:0,ages:[],businessId:source.id};
const user=content=>({role:'user',content});
test('spoken dates, missing year, guests and corrections are carried independently',()=>{
  let x=receive('Quero reservar na Vila Rica');
  assert.match(x.reply,/Datas/);
  x=receive('Dia 18 e dia 20 de fevereiro',x.draft);assert.match(x.reply,/qual ano/);
  x=receive('2027',x.draft);assert.match(x.reply,/Hóspedes/);
  x=receive('2 pessoas',x.draft);assert.match(x.reply,/adultas/);assert.ok(!x.args);
  x=receive('só adultos',x.draft);assert.deepEqual(x.args,complete);
  x=receive('Na verdade, saída dia 21/02/2027',x.draft);assert.equal(x.args.departure,'2027-02-21');
  x=receive('Tem café da manhã?',x.draft);assert.equal(x.respond,false);
  x=receive('2 adultos e 1 criança',x.draft);assert.match(x.reply,/Idades/);
  x=receive('5 anos',x.draft);assert.deepEqual(x.args.ages,[5]);
  assert.ok(!receive('2 adultos e 1 criança de 26 anos',x.draft).args);
});
test('user-supplied dates only, strict date validation and no state transfer between properties',()=>{
  for(const message of ['18 a 20/02/2027, dois adultos','2027-02-18 a 2027-02-20, 2 adultos','Entrada dia 18 e saída dia 20 de fevereiro de 2027, um casal']){
    assert.deepEqual(receive(message).args,complete,message);
  }
  for(const message of ['31/02/2027 a 03/03/2027, 2 adultos','15 a 10/03/2027, 2 adultos','10 a 11/12/2026, 2 adultos','18 a 20/02, 2 adultos'])assert.ok(!receive(message).args);
  const history=[user('reservar na Pousada Lara de 18 a 20/02/2027'),{role:'assistant',content:'18 a 20/02/2027 para 2 adultos'},user('Quero reservar na Vila Rica')];
  assert.match(receive('2 adultos',undefined,history).reply,/Datas/);
  assert.deepEqual(receive('2 adultos',undefined,[user('Vila Rica'),user('Quero reservar'),user('18 a 20/02/2027')]).args,complete);
  assert.ok(!receive('Não quero reservar',complete).args);
});
test('separate arrival and departure, corrections, acknowledgements and cross-property history',()=>{
  let x=receive('Quero reservar na Vila Rica');
  x=receive('18/02/2027',x.draft);assert.match(x.reply,/saída/);
  x=receive('20 de fevereiro de 2027',x.draft);assert.match(x.reply,/Hóspedes/);
  x=receive('dois adultos',x.draft);assert.deepEqual(x.args,complete);
  assert.ok(!receive('Sim',x.draft).args);
  assert.deepEqual(receive('consultar',x.draft).args,complete);
  assert.match(receive('Quero mudar as datas',x.draft).reply,/Datas/);
  assert.match(receive('2 adultos e um bebê',x.draft).reply,/Idades/);
  const history=['Pousada Lara','Quero reservar','18 a 20/02/2027','2 adultos','Vila Rica'].map(user);
  assert.match(receive('Quero reservar',undefined,history).reply,/Datas/);
});
function database(){
  const map=new Map();
  const collection={doc:id=>({
    get:async()=>({data:()=>map.get(id)}),set:async data=>map.set(id,data),delete:async()=>map.delete(id)
  })};
  return {map,db:{collection:()=>({doc:()=>({collection:()=>collection})})}};
}
const phone='5562999990001';
test('saved snapshot requires confirmation, isolates visitors, omits location, transcript, rates and ages and expires',async()=>{
  const {db,map}=database(),key=randomBytes(32);
  let clock=time;
  const now=()=>clock,store=createTripStore({db,key,vault:createVault({masterKey:key}),now});
  let state={messages:[user('not for storage')],origin:{latitude:12},sources:[source],focusedBusinessId:source.id,
    stay:{...complete,active:true,kids:1,ages:[7],rates:[{room:'premium'}]}};
  const cmd=message=>tripCommand({message,phone,state,store,getBusiness:async()=>source,now});
  state=(await cmd('/salvar viagem')).state;assert.equal(map.size,0);
  state.stay.adults=3;state=(await cmd('salvar 7 dias')).state;assert.equal(map.size,0);
  const saved=await cmd('salvar 7 dias');assert.match(saved.reply,/Viagem salva/);
  assert.doesNotMatch(JSON.stringify([...map]),/not for storage|tenant-vila|5562999990001|premium|latitude/);
  assert.deepEqual(await store.read(phone),{businessId:source.id,arrival:complete.arrival,departure:complete.departure,adults:3,kids:1});
  assert.equal(await store.read('5562999990002'),null);
  const resumed=await cmd('/retomar viagem');assert.deepEqual(resumed.state.messages,[]);
  assert.match(receive('consultar',resumed.state.stay).reply,/Idades/);
  clock+=7*86400000;assert.equal(await store.read(phone),null);
  await cmd('/esquecer viagem');assert.equal(map.size,0);
});
test('WhatsApp can resume with permission after restart, forget a stay and ignore a replay during a fresh reply',async()=>{
  const {db}=database(),key=randomBytes(32),now=()=>time;
  const trips=createTripStore({db,key,vault:createVault({masterKey:key}),now}),out=[];
  let resume,entered;
  const barrier=new Promise(r=>{entered=r;});
  const adapter=()=>createCityWhatsApp({enabled:true,pilotOnly:false,now,trips,getBusiness:async()=>source,sendText:async msg=>out.push(msg.text),
    ambassadors:{receiveTrusted:async()=>({route:'conversation',role:'visitor'})},
    publicChat:{chat:async(input,options)=>{
      if(input.message==='consultar'){
        assert.equal(options.stayContext.arrival,complete.arrival);
        entered();await new Promise(r=>{resume=r;});
      }
      options.onStay({...complete,active:true});
      return{reply:'Cotação atualizada',focusedBusinessId:source.id,sources:[source]};
    }}});
  let wa=adapter();
  const send=(id,text)=>wa.receive({phone,id,text});
  try{
    await send('a','quero reservar');await send('b','/salvar viagem');await send('c','salvar 7 dias');
    wa.close();wa=adapter();
    await send('d','/retomar viagem');assert.match(out.at(-1),/18\/02\/2027/);
    const pending=send('e','consultar');await barrier;
    const duplicate=await send('d','/retomar viagem');assert.ok(duplicate.duplicate);
    resume();await pending;assert.match(out.at(-1),/Cotação atualizada/);
    await send('f','/esquecer viagem');assert.equal(await trips.read(phone),null);
  }finally{wa.close();}
});
