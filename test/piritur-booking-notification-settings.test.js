import test from 'node:test';
import assert from 'node:assert/strict';
import {createMemoryRepository} from '../src/nagabot/repository.js';
import {createBookingNotificationSettingsService} from '../src/nagabot/booking-notification-settings.js';
import {createNagabotApp} from '../src/nagabot/app.js';
import {createVault} from '../src/nagabot/vault.js';
import {randomBytes} from 'node:crypto';
import {createTenantWorkspaceService,defaultTenantWorkspaceSettings} from '../src/nagabot/tenant-workspace.js';

async function fixture(){
 const repository=createMemoryRepository();for(const id of ['a','b'])await repository.createTenant({id,name:id,status:'active',mode:'hospedagem',modules:{reservas:true,whatsapp:true,atendimento:true,ia:true}});
 for(const[uid,memberships]of[['owner',{a:'admin'}],['other',{b:'admin'}],['operator',{a:'operator'}]])await repository.putUser(uid,{status:'active',memberships});
 await repository.updateTenantWorkspaceRecord('a','settings','main',()=>({id:'main',tenantId:'a',ai:{enabled:true,dailyLimit:20}}),{internal:true});
 let sends=0;const notifications={status:()=>({configured:false}),list:async()=>({notifications:[]})},whatsapp={status:async()=>({status:'disconnected'}),sendText:async()=>{sends++;}};
 return{repository,service:createBookingNotificationSettingsService({repository,notifications,whatsapp}),sends:()=>sends};
}
test('confirmation templates are private and can be prepared while the Artax source is pending, without sending',async()=>{
 const f=await fixture(),initial=await f.service.get('owner','a');assert.equal(initial.readiness.sourceConfigured,false);assert.equal(initial.settings.enabled,false);assert.match(initial.readiness.reason,/Artax/);
 const template='Olá {nome}! Reserva {codigo_reserva} confirmada na {pousada}. Entrada {entrada}, saída {saida}.';
 const saved=await f.service.save('owner','a',{enabled:false,template,expectedVersion:initial.settings.version});assert.equal(saved.settings.template,template);assert.notEqual(saved.settings.version,'');assert.equal(f.sends(),0);
 assert.deepEqual((await f.repository.getTenantWorkspaceRecord('a','settings','main')).ai,{enabled:true,dailyLimit:20});
 await assert.rejects(f.service.save('owner','a',{enabled:true,template,expectedVersion:saved.settings.version}),{code:'booking_notifications_source_pending'});
 await assert.rejects(f.service.save('owner','a',{enabled:false,template,expectedVersion:''}),{code:'booking_notifications_version_changed'});
});
test('foreign tenants and operators cannot edit, malformed variables and forged source flags are rejected',async()=>{
 const f=await fixture();await assert.rejects(f.service.get('other','a'),{status:403});await assert.rejects(f.service.save('operator','a',{}),{status:403});assert.equal((await f.service.get('operator','a')).settings.enabled,false);
 for(const patch of [{template:'Olá {senha}'},{sourceConfigured:true},{template:'Olá, reserva confirmada.'}])await assert.rejects(f.service.save('owner','a',{enabled:false,template:'{codigo_reserva} {entrada} {saida}',expectedVersion:'',...patch}));
 assert.equal(f.sends(),0);
});

test('first template save preserves default AI settings and keeps workspace readiness usable',async()=>{
 const f=await fixture(),workspace=createTenantWorkspaceService({repository:f.repository});
 const before=await workspace.settings('other','b'),current=await f.service.get('other','b');
 await f.service.save('other','b',{enabled:false,template:current.settings.template,expectedVersion:current.settings.version});
 const after=await workspace.settings('other','b');assert.deepEqual(after.settings.ai,before.settings.ai);assert.deepEqual(after.settings.ai,defaultTenantWorkspaceSettings().ai);assert.equal(after.readiness.ai.enabled,false);assert.equal(after.readiness.booking.liveInventory,false);
});

test('HTTP confirmation settings enforce the owning session and origin; unknown Artax source cannot be activated',async t=>{
 const f=await fixture();await f.repository.putUser('root',{status:'active',platformRole:'superadmin',memberships:{}});
 const auth={demo:true,verify:req=>req.get('x-user')?f.repository.getUser(req.get('x-user')):null};
 const {app}=createNagabotApp({repository:f.repository,vault:createVault({masterKey:randomBytes(32)}),auth,publicUrl:'https://piritur.com.br/painel/',catalogueOptions:{seed:[]}});
 const server=app.listen(0,'127.0.0.1');await new Promise(resolve=>server.once('listening',resolve));t.after(()=>new Promise(resolve=>{server.closeAllConnections();server.close(resolve);}));
 const url='http://127.0.0.1:'+server.address().port+'/api/nagabot/tenants/a/workspace/booking-notifications';
 const req=(user='owner',body,origin='https://piritur.com.br')=>fetch(url,{method:body?'PUT':'GET',headers:{...(user?{'x-user':user}:{}),Origin:origin,'Content-Type':'application/json'},...(body?{body:JSON.stringify(body)}:{})});
 assert.equal((await req('')).status,401);assert.equal((await req('other')).status,403);assert.equal((await req('root')).status,200);
 const value=await(await req()).json();assert.equal(value.readiness.sourceConfigured,false);assert.equal(value.settings.enabled,false);assert.deepEqual(value.notifications,[]);
 const body={template:value.settings.template,enabled:false,expectedVersion:value.settings.version};
 assert.equal((await req('operator',body)).status,403);assert.equal((await req('owner',body,'https://evil.example')).status,403);
 const blocked=await req('owner',{...body,enabled:true});assert.equal(blocked.status,409);assert.equal((await blocked.json()).code,'booking_notifications_source_pending');
 const saved=await req('owner',body);assert.equal(saved.status,200);assert.notEqual((await saved.json()).settings.version,'');
 assert.equal((await f.repository.listTenantBookingNotificationRecords('a')).length,0);
});
