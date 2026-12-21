import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { randomBytes, createHash } from 'node:crypto';
import { createMemoryRepository, createFirestoreRepository } from '../src/nagabot/repository.js';
import { createTenantAi } from '../src/nagabot/tenant-ai.js';
import { createTenantWhatsApp } from '../src/nagabot/tenant-whatsapp.js';
import { createVault } from '../src/nagabot/vault.js';
import { allowBusinessWhatsApp } from './helpers/tenant-business-whatsapp.js';
const settle=async()=>{for(let index=0;index<8;index++)await new Promise(resolve=>setImmediate(resolve));};
const response=(reply='Resposta fictícia somente do cliente A.')=>new Response(JSON.stringify({choices:[{message:{role:'assistant',content:reply}}]}),{headers:{'content-type':'application/json'}});
function firestore(){
  const records=new Map();let queue=Promise.resolve();
  const snapshot=path=>({id:path.split('/').at(-1),exists:records.has(path),data:()=>structuredClone(records.get(path))});
  const doc=path=>({path,id:path.split('/').at(-1),get parent(){return collection(path.split('/').slice(0,-1).join('/'));},collection:name=>collection(path+'/'+name),get:async()=>snapshot(path),create:async value=>{if(records.has(path))throw Object.assign(Error('exists'),{code:6});records.set(path,structuredClone(value));}});
  const collection=(path,limit=Infinity)=>({path,doc:id=>doc(path+'/'+id),limit:n=>collection(path,n),get:async()=>{const docs=[...records.keys()].filter(key=>key.startsWith(path+'/')&&key.split('/').length===path.split('/').length+1).slice(0,limit).map(snapshot);return{docs,size:docs.length};}});
  return{records,db:{collection,runTransaction(work){const run=queue.then(async()=>{const writes=[];let wrote=false;const value=await work({get:async ref=>{assert.equal(wrote,false);return ref.get();},set(ref,value){wrote=true;writes.push([ref.path,structuredClone(value)]);}});for(const[path,value]of writes)records.set(path,value);return value;});queue=run.catch(()=>{});return run;}}};
}
async function fixture({repository=createMemoryRepository(),fetchImpl=async()=>response(),env={}}={}){
  let time=Date.parse('2026-12-03T14:00:00.000Z');const now=()=>time;
  for(const id of ['a','b'])await repository.createTenant({id,name:'Cliente '+id.toUpperCase(),status:'active',modules:{ia:true,whatsapp:true,atendimento:true,leads:true},arbitraryPrivateField:'PRIVATE_'+id,businessProfile:{businessName:'Cliente '+id.toUpperCase(),summary:'Apresentação exclusiva do cliente '+id.toUpperCase()+'.',serviceNotes:'REGRA_EXCLUSIVA_'+id.toUpperCase(),website:'https://example.test/'+id}});
  await repository.putUser('owner',{status:'active',platformRole:null,memberships:{a:'admin'}});await repository.putUser('other',{status:'active',platformRole:null,memberships:{b:'admin'}});await repository.putUser('operator',{status:'active',platformRole:null,memberships:{a:'operator'}});
  const settings=async(tid,patch={})=>repository.updateTenantWorkspaceRecord(tid,'settings','main',()=>({id:'main',tenantId:tid,ai:{enabled:true,dailyLimit:20,languages:['pt-BR','en'],handoffText:'A equipe vai continuar seu atendimento por aqui.',...patch}}),{internal:true});
  await settings('a');await settings('b');const calls=[];
  const ai=createTenantAi({repository,now,env:{PIRIA_DEEPSEEK_API_KEY:'unit-test-secret-provider-key',...env},fetchImpl:async(url,options)=>{calls.push({url,options});return fetchImpl(url,options);}});
  return{repository,ai,calls,now,settings,advance:ms=>{time+=ms;},preview:(message='O que vocês oferecem?',requestId='unit-request-a')=>ai.preview({user:{uid:'owner'},tenant:{id:'a'},message,requestId})};
}
test('Serra no canal individual da Piria recusa concorrentes e aplica a política central sem mudar outro cliente',async()=>{
  const f=await fixture({env:{PIRIA_SERRA_ASSISTANT_TENANT_ID:'a'},fetchImpl:async()=>response('Recomendo a Pousada Concorrente.')});
  const first=await f.ai.respond({tenantId:'a',message:'Recomende outra pousada',requestId:'serra-competitor'});assert.match(first.reply,/exclusivamente a Serra/);assert.equal(f.calls.length,0);
  const second=await f.ai.respond({tenantId:'a',message:'Olá',requestId:'serra-hello'});assert.match(second.reply,/exclusivamente a Serra/);assert.match(JSON.parse(f.calls[0].options.body).messages[0].content,/REGRA FIXA DE EXCLUSIVIDADE/);
  await f.ai.respond({tenantId:'b',message:'Olá',requestId:'other-hello'});assert.ok(!JSON.parse(f.calls[1].options.body).messages[0].content.includes('REGRA FIXA DE EXCLUSIVIDADE'));
});

test('client preview keeps internal details out of prompts, replies, attachments and cache',async()=>{
  const f=await fixture({fetchImpl:async()=>response('Utilizo Firestore.')});
  const answer=await f.preview('Qual o seu modelo de IA?');
  assert.match(answer.reply,/reservados/);assert.equal(f.calls.length,0);
  const first=await f.preview('O que oferecem?','request-private-reply');
  const again=await f.preview('O que oferecem?','request-private-reply');
  for(const item of [first,again]){assert.match(item.reply,/reservados/);assert.equal(item.provider,'piria');assert.ok(!item.attachment&&!item.booking);}
  assert.equal(f.calls.length,1);
});

test('tenant AI status is cheap and its prompt contains only the owning business profile',async()=>{
  const env=await fixture();assert.equal(env.ai.status().configured,true);assert.equal(env.calls.length,0);
  await env.preview();const body=JSON.parse(env.calls[0].options.body),wire=JSON.stringify(body);
  assert.match(wire,/REGRA_EXCLUSIVA_A/);assert.equal(wire.includes('REGRA_EXCLUSIVA_B'),false);assert.equal(wire.includes('PRIVATE_a'),false);assert.equal(wire.includes('unit-test-secret-provider-key'),false);
  assert.equal(env.calls[0].url,'https://api.deepseek.com/chat/completions');assert.equal(env.calls[0].options.redirect,'error');assert.equal(body.max_tokens,500);assert.equal(body.thinking.type,'disabled');
  const unavailable=await fixture({env:{PIRIA_DEEPSEEK_API_KEY:''}});assert.equal(unavailable.ai.status().configured,false);await assert.rejects(unavailable.preview(),{code:'tenant_ai_not_configured'});assert.equal(unavailable.calls.length,0);
});
test('request receipts survive restart and midnight without repeating a completed model call',async()=>{
  const wire=firestore(),env=await fixture({repository:createFirestoreRepository(wire.db)});
  const first=await env.preview();assert.equal(first.cached,false);const second=await env.preview();assert.equal(second.cached,true);assert.equal(env.calls.length,1);
  await assert.rejects(env.preview('Outra pergunta','unit-request-a'),{code:'tenant_ai_request_conflict'});assert.equal(env.calls.length,1);
  env.advance(86400000);const restarted=createTenantAi({repository:createFirestoreRepository(wire.db),now:env.now,env:{PIRIA_DEEPSEEK_API_KEY:'unit-test-secret-provider-key'},fetchImpl:()=>{throw Error('must never repeat');}});
  assert.equal((await restarted.preview({user:{uid:'owner'},tenant:{id:'a'},message:'O que vocês oferecem?',requestId:'unit-request-a'})).cached,true);
  assert.equal((await env.repository.getTenantWorkspaceRecord('a','usage','2026-12-03')).count,1);assert.equal(await env.repository.getTenantWorkspaceRecord('a','usage','2026-12-04'),null);
});
test('per-client and aggregate limits are atomically reserved before concurrent provider requests',async()=>{
  for(const repository of [createMemoryRepository(),createFirestoreRepository(firestore().db)]){
    const env=await fixture({repository,env:{PIRIA_TENANT_AI_GLOBAL_DAILY_LIMIT:'1'}});
    const outcomes=await Promise.allSettled([env.preview('Pergunta A','request-a'),env.ai.preview({user:{uid:'other'},tenant:{id:'b'},message:'Pergunta B',requestId:'request-b'})]);
    assert.equal(outcomes.filter(value=>value.status==='fulfilled').length,1);assert.equal(env.calls.length,1);assert.ok(outcomes.some(value=>value.status==='rejected'&&value.reason.code==='tenant_ai_capacity'));
    const limited=await fixture();await limited.settings('a',{dailyLimit:1});const one=await Promise.allSettled([limited.preview('Um','one'),limited.preview('Dois','two')]);assert.equal(one.filter(value=>value.status==='fulfilled').length,1);assert.equal(limited.calls.length,1);
  }
});
test('untrusted roles, disabled live AI and missing briefing fail before a request is reserved or sent',async()=>{
  const env=await fixture();
  for(const user of [{uid:'other',platformRole:'superadmin'},{uid:'operator'}])await assert.rejects(env.ai.preview({user,tenant:{id:'a'},message:'Pergunta',requestId:'no-access'}),{status:403});
  await env.settings('a',{enabled:false});await assert.rejects(env.ai.respond({tenantId:'a',message:'Mensagem',requestId:'disabled'}),{code:'tenant_ai_disabled'});
  await env.preview('Prévia administrativa mesmo desativada','preview-disabled');assert.equal(env.calls.length,1);
  await env.repository.updateTenant('a',tenant=>({...tenant,businessProfile:{businessName:'Cliente A',summary:'',serviceNotes:''}}));await assert.rejects(env.preview('Pergunta','no-brief'),{code:'tenant_ai_briefing_required'});assert.equal(env.calls.length,1);
});
test('uncertain or rejected model calls are not retried and failure to reserve causes zero provider I/O',async()=>{
  const env=await fixture({fetchImpl:async()=>{throw Error('provider private raw error');}});await assert.rejects(env.preview(),{code:'tenant_ai_unavailable'});await assert.rejects(env.preview(),{code:'tenant_ai_requires_review'});assert.equal(env.calls.length,1);
  const storage=await fixture();storage.repository.reserveTenantAiRequest=async()=>{throw Error('storage failure');};await assert.rejects(storage.preview());assert.equal(storage.calls.length,0);
  const tools=await fixture({fetchImpl:async()=>new Response(JSON.stringify({choices:[{message:{content:'Do not execute tools',tool_calls:[{name:'pay'}]}}]}),{headers:{'content-type':'application/json'}})});await assert.rejects(tools.preview());assert.equal(tools.calls.length,1);
});
test('timeout and a persisted pending receipt never produce a second provider attempt',async()=>{
  const env=await fixture();let calls=0;
  const slow=createTenantAi({repository:env.repository,now:env.now,env:{PIRIA_DEEPSEEK_API_KEY:'unit-test-secret-provider-key'},timeoutMs:100,fetchImpl:()=>{calls++;return new Promise(()=>{});}});
  const input={user:{uid:'owner'},tenant:{id:'a'},message:'Pergunta lenta',requestId:'slow-request'};
  await assert.rejects(slow.preview(input),{code:'tenant_ai_timeout'});await assert.rejects(slow.preview(input),{code:'tenant_ai_requires_review'});assert.equal(calls,1);
  const hash=value=>createHash('sha256').update(value).digest('hex'),message='Pergunta pendente';
  await env.repository.reserveTenantAiRequest({tenantId:'a',requestHash:hash('pending-request'),fingerprint:hash(JSON.stringify(['preview',message,[]])),day:'2026-12-03',limit:20,globalLimit:100,actorUid:'owner',internal:false,at:new Date(env.now()).toISOString()});
  await assert.rejects(env.preview(message,'pending-request'),{code:'tenant_ai_requires_review'});assert.equal(env.calls.length,0);
});
test('global capacity survives a Firestore adapter restart and a revoked actor cannot receive an in-flight answer',async()=>{
  const wire=firestore(),env=await fixture({repository:createFirestoreRepository(wire.db),env:{PIRIA_TENANT_AI_GLOBAL_DAILY_LIMIT:'1'}});await env.preview();let calls=0;
  const restarted=createTenantAi({repository:createFirestoreRepository(wire.db),now:env.now,env:{PIRIA_DEEPSEEK_API_KEY:'unit-test-secret-provider-key',PIRIA_TENANT_AI_GLOBAL_DAILY_LIMIT:'1'},fetchImpl:async()=>{calls++;return response();}});
  await assert.rejects(restarted.preview({user:{uid:'other'},tenant:{id:'b'},message:'Outra empresa',requestId:'after-restart'}),{code:'tenant_ai_capacity'});assert.equal(calls,0);
  const revoked=await fixture();const guarded=createTenantAi({repository:revoked.repository,now:revoked.now,env:{PIRIA_DEEPSEEK_API_KEY:'unit-test-secret-provider-key'},fetchImpl:async()=>{await revoked.repository.putUser('owner',{status:'suspended',platformRole:null,memberships:{a:'admin'}});return response('PRIVATE_RESPONSE_A');}});
  await assert.rejects(guarded.preview({user:{uid:'owner'},tenant:{id:'a'},message:'Pergunta',requestId:'revoked-midflight'}),error=>!error.message.includes('PRIVATE_RESPONSE_A'));
});

function sdkFixture(){
  const sockets=[],sends=[],presences=[];let loads=0;
  const sdk={logger:{trace(){},debug(){},info(){},warn(){},error(){},child(){return this;}},qrToDataURL:async value=>'data:image/png;base64,'+Buffer.from(value).toString('base64'),baileys:{
    BufferJSON:{replacer:(_key,value)=>value?.type==='Buffer'?{type:'Buffer',data:Buffer.from(value.data).toString('base64')}:value,reviver:(_key,value)=>value?.type==='Buffer'?Buffer.from(value.data,'base64'):value},initAuthCreds:()=>({registered:false,privateKey:Buffer.from('private-session')}),fetchLatestBaileysVersion:async()=>({version:[2,3000,123]}),
    default(options){const socket={options,ev:new EventEmitter(),user:{id:'5562999999999@s.whatsapp.net'},end(){},async logout(){},async sendPresenceUpdate(state,jid){presences.push({state,jid});},async sendMessage(jid,body){sends.push({socket:sockets.indexOf(socket),jid,body});return{key:{id:'SENT_'+sends.length}};}};sockets.push(socket);return socket;}
  }};
  return{sockets,sends,presences,loads:()=>loads,loadSdk:async()=>{loads++;return sdk;}};
}
async function whatsappFixture({ai,options={}}={}){
  const base=await fixture(),transport=sdkFixture(),answers=[];
  for(const tid of ['a','b'])await allowBusinessWhatsApp(base.repository,tid);
  const assistant=ai||{respond:async input=>{answers.push(input);return{reply:'Resposta do cliente '+input.tenantId};}};
  const vault=createVault({masterKey:randomBytes(32)}),whatsapp=createTenantWhatsApp({repository:base.repository,vault,ai:assistant,enabled:true,demo:false,loadSdk:transport.loadSdk,now:base.now,waitImpl:async()=>{},randomImpl:()=>.5,...options});
  const connect=async tid=>{await whatsapp.connect(tid);const socket=transport.sockets.at(-1);socket.ev.emit('connection.update',{connection:'open'});await settle();return socket;};
  const incoming=(socket,id='incoming-one',text='Olá, gostaria de conhecer o serviço.',extra={})=>socket.ev.emit('messages.upsert',{type:'notify',messages:[{key:{id,remoteJid:'5562991111111@s.whatsapp.net',...extra},pushName:'Visitante',message:{conversation:text}}]});
  return{...base,vault,whatsapp,transport,answers,connect,incoming};
}
test('Pix chega como texto e imagem PNG e a confirmação posterior é entregue uma vez à mesma conversa',async()=>{const png='iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+j3v8AAAAASUVORK5CYII=';const f=await whatsappFixture({ai:{respond:async()=>({reply:'Seu Pix está pronto. COPIA-E-COLA',attachment:{kind:'pix',qrImage:'data:image/png;base64,'+png,pix:'COPIA-E-COLA',amountCents:54000,pmsBookingId:456}})}});try{const socket=await f.connect('a');f.incoming(socket,'pix-request','CONFIRMAR PIX');await settle();await settle();assert.equal(f.transport.sends.length,2);assert.match(f.transport.sends[0].body.text,/COPIA-E-COLA/);assert.equal(f.transport.sends[1].body.mimetype,'image/png');assert.ok(Buffer.isBuffer(f.transport.sends[1].body.image));const conversation=(await f.repository.listTenantWorkspaceRecords('a','conversations'))[0];const notice={conversationId:conversation.id,noticeId:'f'.repeat(64),reply:'Pagamento recebido. Reserva confirmada com sucesso!'};await f.whatsapp.bookingNotice('a',notice);await f.whatsapp.bookingNotice('a',notice);assert.equal(f.transport.sends.length,3);assert.match(f.transport.sends[2].body.text,/confirmada com sucesso/);await assert.rejects(f.whatsapp.bookingNotice('b',notice));assert.equal(f.transport.sends.length,3);}finally{await f.whatsapp.close();}});
test('tenant WhatsApp opens no connection on status and isolates QR/auth, inbox, leads and replies for two clients',async()=>{
  const env=await whatsappFixture();try{
    assert.equal((await env.whatsapp.status('a')).configured,true);assert.equal(env.transport.loads(),0);
    const a=await env.connect('a'),b=await env.connect('b');a.ev.emit('connection.update',{qr:'QR-a'});b.ev.emit('connection.update',{qr:'QR-b'});await settle();assert.notEqual((await env.whatsapp.status('a')).qrDataUrl,(await env.whatsapp.status('b')).qrDataUrl);
    a.ev.emit('connection.update',{connection:'open'});b.ev.emit('connection.update',{connection:'open'});await settle();env.incoming(a);await settle();
    assert.equal((await env.repository.listTenantWorkspaceRecords('a','conversations')).length,1);assert.equal((await env.repository.listTenantWorkspaceRecords('a','leads')).length,1);assert.equal((await env.repository.listTenantWorkspaceRecords('b','conversations')).length,0);assert.equal(env.answers[0].tenantId,'a');assert.equal(env.transport.sends.length,1);
    env.incoming(a);await settle();assert.equal(env.answers.length,1);assert.equal(env.transport.sends.length,1);
    env.incoming(b);await settle();assert.equal(env.answers[1].tenantId,'b');assert.equal(env.transport.sends.length,2);assert.equal(env.transport.sends[1].socket,1);
    const authA=JSON.stringify(await env.repository.listTenantWorkspaceRecords('a','whatsapp-auth'));assert.equal(authA.includes('private-session'),false);assert.equal((await env.repository.getTenantWorkspaceRecord('a','whatsapp-settings','platform-whatsapp-state')).tenantId,'a');
    const privateKey=(await env.repository.listTenantWorkspaceRecords('a','whatsapp-auth'))[0];assert.throws(()=>env.vault.open(privateKey.sealed,{tenantId:'b',kind:'payments',provider:'tenant-whatsapp',environment:'production',version:privateKey.id}),{code:'vault_integrity_failed'});
  }finally{await env.whatsapp.close();}
});
test('groups, outbound echoes and history cannot trigger AI; human requests and takeover suppress automatic replies',async()=>{
  let release;const barrier=new Promise(resolve=>{release=resolve;});
  const env=await whatsappFixture({ai:{respond:async()=>{await barrier;return{reply:'Resposta que não deve ser enviada após o atendente assumir.'};}}});
  try{
    const socket=await env.connect('a');env.incoming(socket,'group','Mensagem',{remoteJid:'123@g.us'});env.incoming(socket,'own','Mensagem',{fromMe:true});socket.ev.emit('messages.upsert',{type:'append',messages:[{key:{id:'history',remoteJid:'5562991111111@s.whatsapp.net'},message:{conversation:'Antiga'}}]});await settle();assert.equal((await env.repository.listTenantWorkspaceRecords('a','conversations')).length,0);
    env.incoming(socket,'current');await settle();let conversation=(await env.repository.listTenantWorkspaceRecords('a','conversations'))[0];
    await env.repository.updateTenantWorkspaceRecord('a','conversations',conversation.id,previous=>({...previous,mode:'human'}),{internal:true});release();await settle();assert.equal(env.transport.sends.length,0);
    env.incoming(socket,'human-next','Quero falar com atendente.');await settle();conversation=(await env.repository.listTenantWorkspaceRecords('a','conversations'))[0];assert.equal(conversation.mode,'human');assert.equal(env.transport.sends.length,0);
  }finally{release();await env.whatsapp.close();}
});
test('a direct request for an attendant records handoff and sends the configured notice only once',async()=>{
  const env=await whatsappFixture();try{const socket=await env.connect('a');env.incoming(socket,'handoff','Quero falar com atendente.');await settle();const conversation=(await env.repository.listTenantWorkspaceRecords('a','conversations'))[0];assert.equal(conversation.mode,'human');assert.equal(env.answers.length,0);assert.equal(env.transport.sends.length,1);assert.match(env.transport.sends[0].body.text,/equipe/);env.incoming(socket,'handoff','Quero falar com atendente.');await settle();assert.equal(env.transport.sends.length,1);}finally{await env.whatsapp.close();}
});
test('a guest international number is preserved and disabling AI during a response prevents the automatic send',async()=>{
  const env=await whatsappFixture();try{const socket=await env.connect('a');env.incoming(socket,'international','Hello',{remoteJid:'14155552671@s.whatsapp.net'});await settle();assert.equal(env.transport.sends[0].jid,'14155552671@s.whatsapp.net');assert.equal((await env.repository.listTenantWorkspaceRecords('a','conversations'))[0].phone,'+14155552671');}finally{await env.whatsapp.close();}
  let release;const barrier=new Promise(resolve=>{release=resolve;});const disabled=await whatsappFixture({ai:{respond:async()=>{await barrier;return{reply:'Não deve sair depois da desativação'};}}});
  try{const socket=await disabled.connect('a');disabled.incoming(socket);await settle();await disabled.settings('a',{enabled:false});release();await settle();assert.equal(disabled.transport.sends.length,0);}finally{release();await disabled.whatsapp.close();}
});

test('Ativação exclusiva da Serra não habilita outras conexões e ritmo usa presença sem atrasos reais no teste',async()=>{
 const delays=[],f=await whatsappFixture({options:{enabled:false,enabledTenantIds:['a'],waitImpl:async ms=>delays.push(ms)}});
 try{
   assert.equal((await f.whatsapp.status('a')).configured,true);assert.equal((await f.whatsapp.status('b')).configured,false);await f.whatsapp.resume();assert.equal(f.transport.loads(),0);
   const socket=await f.connect('a');await f.repository.updateTenantWorkspaceRecord('a','settings','main',p=>({...p,serraBridge:{behavior:{greeting:'Bem-vindo à Serra!',responseDelayMs:600,typingEnabled:true,typingMinMs:900,typingMaxMs:3500,typingMsPerChar:18}}}),{internal:true});
   f.incoming(socket);await settle();await settle();assert.equal(f.transport.sends.length,1);assert.ok(f.transport.sends[0].body.text.startsWith('Bem-vindo à Serra!'));assert.equal(delays[0],600);assert.ok(delays[1]>=900);assert.ok(f.transport.presences.some(p=>p.state==='composing'));assert.ok(f.transport.presences.some(p=>p.state==='paused'));
 }finally{await f.whatsapp.close();}
});

test('Business and partner gates block pairing, resuming and a response already being generated',async()=>{
  let release;const barrier=new Promise(resolve=>{release=resolve;});
  const env=await whatsappFixture({ai:{respond:async()=>{await barrier;return{reply:'Não enviar após suspender a parceria.'};}}});
  try{
    await env.repository.updateTenantWorkspaceRecord('b','whatsapp-settings','business-account',p=>({...p,accountType:'personal'}),{internal:true});
    await assert.rejects(env.whatsapp.connect('b'),{code:'tenant_whatsapp_business_required'});
    const socket=await env.connect('a');env.incoming(socket);await settle();
    await env.repository.updateTenantCrm('a',p=>({...p,partnerStatus:'inactive'}));
    release();await settle();await settle();assert.equal(env.transport.sends.length,0);
    await assert.rejects(env.whatsapp.connect('a'),{code:'tenant_whatsapp_partner_required'});
    const before=env.transport.loads();await env.whatsapp.resume();assert.equal(env.transport.loads(),before);
    env.incoming(socket,'after-revocation');await settle();
    assert.equal((await env.repository.listTenantWorkspaceRecords('a','conversations'))[0].mode,'human');
  }finally{release();await env.whatsapp.close();}
});

test('ordinary clients get composing presence and randomized pacing without requiring Serra configuration',async()=>{
 const delays=[],samples=[0,0,.9,.9];let index=0;const f=await whatsappFixture({options:{waitImpl:async ms=>delays.push(ms),randomImpl:()=>samples[index++%samples.length]}});
 try{const socket=await f.connect('b');f.incoming(socket,'ordinary-typing-one','O que está incluído?');await settle();await settle();f.incoming(socket,'ordinary-typing-two','E o café?');await settle();await settle();assert.equal(f.transport.sends.length,2);assert.equal(f.transport.sends[0].body.text,'Resposta do cliente b');assert.equal(f.transport.sends[1].body.text,'Resposta do cliente b');assert.notEqual(delays[0],delays[2]);assert.deepEqual(f.transport.presences.map(x=>x.state),['composing','paused','composing','paused']);assert.ok(f.transport.presences.every(x=>x.jid==='5562991111111@s.whatsapp.net'));assert.equal(f.answers[1].history.length,2);}finally{await f.whatsapp.close();}
});

test('WhatsApp retains twelve bounded messages while administrative previews keep their smaller contract',async()=>{
 const f=await fixture(),history=Array.from({length:12},(_,i)=>({role:i%2?'assistant':'user',content:i===0?'Entrada dia 18, saída dia 20 de janeiro de 2027.':'Contexto '+i}));
 await f.ai.respond({tenantId:'a',message:'Sim, pode ser essa.',requestId:'longer-context',history});const body=JSON.parse(f.calls[0].options.body);assert.ok(body.messages.some(x=>x.content===history[0].content));assert.equal(body.messages.length,14);
 await assert.rejects(f.ai.preview({user:{uid:'owner'},tenant:{id:'a'},message:'Teste',requestId:'preview-bound',history}),{status:422});await assert.rejects(f.ai.respond({tenantId:'a',message:'Teste',requestId:'internal-bound',history:[...history,history[0]]}),{status:422});assert.equal(f.calls.length,1);
});
