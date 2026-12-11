import test from 'node:test';
import assert from 'node:assert/strict';
import {createMemoryRepository} from '../src/nagabot/repository.js';
import {createSerraChannel,checkedSerraBehavior} from '../src/nagabot/serra-channel.js';

async function fixture(){
  const repository=createMemoryRepository(),calls=[];let state='disconnected';
  for(const id of ['serra','other'])await repository.createTenant({id,name:id,status:'active',modules:{ia:true,whatsapp:true}});
  await repository.putBusiness('serra-site',{id:'serra-site',name:'Serra do Juá',category:'hospedagem',publicationStatus:'published',tenantId:'serra'});
  const whatsapp={status:async tid=>{calls.push(['status',tid]);return{configured:true,status:state,qrDataUrl:state==='qr'?'data:image/png;base64,UVI=':null,phoneMasked:state==='connected'?'••••1234':''};},connect:async tid=>{calls.push(['connect',tid]);state='qr';},disconnect:async tid=>{calls.push(['disconnect',tid]);state='disconnected';}};
  return{repository,calls,connect:()=>state='connected',service:createSerraChannel({repository,whatsapp,env:{PIRIA_SERRA_ASSISTANT_TENANT_ID:'serra',PIRIA_SERRA_ASSISTANT_BUSINESS_ID:'serra-site'}})};
}
const context=()=>({knowledge:{pousada:{name:'Serra do Juá',breakfastNote:'Café incluído'},duvidas:[{question:'Tem café?',answer:'Sim, incluído.'}],categoriasApresentadas:[],parcelamento:{maxInstallments:3}},behavior:checkedSerraBehavior({tone:'Acolhedor',whatsappDailyLimit:30}),revisions:{settings:1,faq:1,rooms:1,billing:1,behavior:1}});
test('QR e desconexão permanecem no tenant da Serra e status nunca conecta',async()=>{
  const f=await fixture();await f.service.status();assert.ok(!f.calls.some(c=>c[0]==='connect'));
  const connected=await f.service.connect();assert.equal(connected.connection.status,'qr');assert.ok(connected.connection.qrDataUrl);await f.service.connect(true);
  assert.ok(f.calls.every(c=>c[1]==='serra'));assert.equal((await f.repository.listTenantWorkspaceRecords('other','settings')).length,0);
});
test('Sincroniza informações e comportamento sem ativar WhatsApp; versões antigas e dados estranhos são recusados',async()=>{
  const f=await fixture();await f.service.sync(context());const settings=await f.repository.getTenantWorkspaceRecord('serra','settings','main');
  assert.equal(settings.ai.enabled,false);assert.equal(settings.ai.dailyLimit,30);assert.equal(settings.serraBridge.knowledge.pousada.breakfastNote,'Café incluído');assert.equal(settings.serraBridge.behavior.tone,'Acolhedor');
  const stale=context();stale.revisions.faq=0;await assert.rejects(f.service.sync(stale),e=>e.code==='PIRIA_CONTEXT_STALE');
  await assert.rejects(f.service.sync({...context(),tenantId:'other'}),e=>e.code==='PIRIA_CONTEXT_INVALID');
  await assert.rejects(f.service.sync({...context(),whatsappEnabled:true}),e=>e.code==='PIRIA_WHATSAPP_NOT_CONNECTED');
  f.connect();await f.service.sync({...context(),whatsappEnabled:true});assert.equal((await f.repository.getTenantWorkspaceRecord('serra','settings','main')).ai.enabled,true);
  await f.service.sync(context());assert.equal((await f.repository.getTenantWorkspaceRecord('serra','settings','main')).ai.enabled,true);
  await f.service.sync({...context(),whatsappEnabled:false});assert.equal((await f.repository.getTenantWorkspaceRecord('serra','settings','main')).ai.enabled,false);
});
test('Cliente suspenso e vínculo com outro negócio não recebem QR nem dados sincronizados',async()=>{
  const f=await fixture();await f.repository.updateTenant('serra',p=>({...p,status:'suspended'}));await assert.rejects(f.service.connect(),e=>e.code==='PIRIA_CHANNEL_FORBIDDEN');assert.equal(f.calls.length,0);
  for(const b of [{typingMinMs:9000,typingMaxMs:1000},{responseDelayMs:15001},{whatsappDailyLimit:101},{typingEnabled:'true'},{unknown:true}])assert.throws(()=>checkedSerraBehavior(b),e=>e.code==='PIRIA_CONTEXT_INVALID');
});
