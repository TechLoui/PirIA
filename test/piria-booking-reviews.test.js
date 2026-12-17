import test from 'node:test';
import assert from 'node:assert/strict';
import {createMemoryRepository} from '../src/nagabot/repository.js';
import {createTenantWorkspaceService} from '../src/nagabot/tenant-workspace.js';
import {createBookingReviews} from '../src/nagabot/booking-reviews.js';
import {allowBusinessWhatsApp} from './helpers/tenant-business-whatsapp.js';

const due = '2026-12-18T13:00:00.000Z';
const guest = {guestName:'Hóspede fictício',phone:'(62) 99999-0000',checkIn:'2026-12-16',checkOut:'2026-12-17',guests:2};
const confirmed = {status:'confirmed_externally',externalReference:'ABC-123'};
async function fixture(){
  const repository=createMemoryRepository();
  for (const id of ['a','b']){
    await repository.createTenant({id,name:'Pousada '+id,mode:'hospedagem',status:'active',modules:{reservas:true}});
    await repository.putUser(id,{status:'active',memberships:{[id]:'admin'}});
    await allowBusinessWhatsApp(repository,id);
  }
  const state={time:Date.parse('2026-12-16T15:00:00Z'),connected:true,messages:[]};
  const now=()=>state.time;
  const whatsapp={status:()=>({status:state.connected?'connected':'disconnected'}),async sendText(payload){
    state.messages.push(payload);
    if(state.fail)throw Error('uncertain');
    return {accepted:true,messageId:'ok'};
  }};
  const workspace=createTenantWorkspaceService({repository,now});
  const reviews=createBookingReviews({repository,whatsapp,now,publicUrl:'https://piritur.com.br'});
  const create=async(tid='a',input=guest)=>(await workspace.createRequest(tid,tid,input)).request;
  const confirm=async(r,extra={})=>(await workspace.saveRequest(r.tenantId,r.tenantId,r.id,{...confirmed,reviewAuthorized:true,...extra})).request;
  const list=async(tid='a')=>(await workspace.listRequests(tid,tid)).requests;
  const run=async(time=due)=>{state.time=Date.parse(time);await reviews.runDue();};
  const invite=(n=0)=>new URL(state.messages[n].text.split('\n').at(-1)).hash.slice(1);
  return {repository,state,workspace,reviews,create,confirm,list,run,invite};
}

test('checkout + next morning São Paulo, one private submission per external reference, tenant isolation',async()=>{
  const {workspace,reviews,state,create,confirm,list,run,invite}=await fixture();
  const a=await confirm(await create());
  assert.equal(a.review.dueAt,due);
  assert.equal(a.review.key,undefined);
  await confirm(a);
  await assert.rejects(confirm(await create(),{externalReference:'abc-123'}),{code:'review_duplicate'});
  await run('2026-12-17T16:30:00Z');await run('2026-12-18T12:59:59Z');
  assert.equal(state.messages.length,0);
  await Promise.all([run(),run(),run()]); await run();
  assert.equal(state.messages.length,1);
  assert.equal(state.messages[0].phone,'5562999990000');
  assert.match(state.messages[0].text,/Pousada a.*\n.*\nhttps:\/\/piritur.com.br\/piria\/avaliar\/#/);
  assert.doesNotMatch(state.messages[0].text,/ABC-123|99999|Hóspede/);
  const token=invite();
  assert.deepEqual(await reviews.respond({token,action:'open'}),{company:'Pousada a'});
  assert.doesNotMatch(JSON.stringify(await list()),/tokenHash|authorizedBy|[a-f0-9]{64}/);
  await assert.rejects(workspace.listRequests('b','a'),{status:403});
  const submit={token,action:'submit',rating:4,comment:'  Adoramos o café!  '};
  for(const extra of [{rating:0},{rating:6},{rating:3.5},{rating:'5'},{comment:'x'.repeat(601)},{tenantId:'b'}])
    await assert.rejects(reviews.respond({...submit,...extra}),{status:422});
  await assert.rejects(reviews.respond({...submit,token:token.slice(0,-1)+(token.endsWith('X')?'Y':'X')}),{status:410});
  const results=await Promise.allSettled([reviews.respond(submit),reviews.respond(submit)]);
  assert.equal(results.filter(row=>row.status==='fulfilled').length,1);
  await assert.rejects(reviews.respond(submit),{status:410});
  const row=(await list()).find(r=>r.id===a.id);
  assert.equal(row.review.rating,4); assert.equal(row.review.comment,'Adoramos o café!');
  assert.equal((await list('b')).length,0);
  await confirm(await create('b'));await run();
  assert.equal(state.messages.length,2);assert.notEqual(invite(1),token);
  await reviews.respond({token:invite(1),action:'decline'});
  assert.equal((await list('b'))[0].review.state,'declined');
  await assert.rejects(reviews.respond({...submit,token:invite(1)}),{status:410});
});

test('unconfirmed, no consent, revoked, cancelled and closed partner cannot send',async()=>{
  const {repository,state,workspace,create,confirm,run}=await fixture();
  await create();
  await workspace.saveRequest('a','a',(await create()).id,confirmed);
  const a=await confirm(await create());
  await workspace.saveRequest('a','a',a.id,{status:'cancelled'});
  const next=await confirm(await create());
  await confirm(next,{reviewAuthorized:false});
  const bad=await create('a',{...guest,phone:''});
  await assert.rejects(confirm(bad),{code:'review_invalid'});
  await confirm(await create());
  await repository.updateTenantCrm('a',record=>({...record,partnerStatus:'inactive'}));
  await run(); assert.equal(state.messages.length,0);
});
test('offline defers during the day, skips night and stale sends, never retries uncertain send',async()=>{
  const {state,list,create,confirm,run}=await fixture();
  await confirm(await create());state.connected=false;await run();
  state.connected=true;await run('2026-12-19T01:00:00Z');assert.equal(state.messages.length,0);
  state.fail=true;await run('2026-12-19T13:05:00Z');state.fail=false;await run('2026-12-19T13:15:00Z');
  assert.equal(state.messages.length,1);assert.equal((await list())[0].review.state,'uncertain');
  await confirm(await create('b'));await run('2026-12-21T13:05:00Z');
  assert.equal(state.messages.length,1);assert.equal((await list('b'))[0].review.state,'expired');
});
test('a cancelled booking or elapsed seven days invalidates an already delivered link',async()=>{
  const {workspace,reviews,create,confirm,run,invite}=await fixture();
  const a=await confirm(await create());await run();
  await workspace.saveRequest('a','a',a.id,{status:'cancelled'});
  await assert.rejects(reviews.respond({action:'open',token:invite()}),{status:410});
  await confirm(await create('b'));await run();await run('2026-12-25T13:00:00Z');
  await assert.rejects(reviews.respond({action:'submit',token:invite(1),rating:3}),{status:410});
});
test('same-day experiences allowed, but overnight stays still require departure after arrival',async()=>{
  const {repository,create,confirm}=await fixture();
  const oneDay={...guest,checkIn:guest.checkOut};
  await assert.rejects(create('a',oneDay),{code:'workspace_invalid_input'});
  await repository.updateTenant('b',tenant=>({...tenant,mode:'experiencias'}));
  assert.equal((await confirm(await create('b',oneDay))).review.dueAt,due);
});
