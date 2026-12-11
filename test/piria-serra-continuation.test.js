import test from 'node:test';
import assert from 'node:assert/strict';
import {createSerraContinuation,SERRA_TENANT,SERRA_BUSINESS} from '../src/nagabot/serra-continuation.js';
const base='https://serra-do-ju-production.up.railway.app';
const env={PIRIA_SERRA_ASSISTANT_SECRET:'s'.repeat(64),PIRIA_SERRA_ASSISTANT_ENABLED:'true',PIRIA_SERRA_ASSISTANT_TENANT_ID:SERRA_TENANT};
const repository={getTenant:async()=>({id:SERRA_TENANT,status:'active',modules:{ia:true},catalogueBusinessId:SERRA_BUSINESS}),getBusiness:async()=>({id:SERRA_BUSINESS,tenantId:SERRA_TENANT,publicationStatus:'published'})};
test('Ponte recebe QR Pix como anexo e vincula entrega apenas à conversa WhatsApp verificada',async()=>{let body;const cid='wa-'+'a'.repeat(64),png='data:image/png;base64,aGVsbG8=';const client=createSerraContinuation({repository:{...repository,getTenantWorkspaceRecord:async(t,kind,id)=>{assert.equal(t,SERRA_TENANT);assert.equal(id,cid);return{channel:'whatsapp',phone:'+5562999999999'};}},env,fetchImpl:async(u,o)=>{body=JSON.parse(o.body);return Response.json({provider:'piria',exclusive:true,reservationCreated:true,reply:'Pix copia e cola',attachment:{kind:'pix',qrImage:png,pix:'payload'}});}});const result=await client.conversation({conversationId:cid,message:'CONFIRMAR PIX',requestId:'pix-request',structured:true});assert.equal(result.attachment.qrImage,png);assert.equal(body.deliveryConversationId,cid);assert.equal(body.contactPhone,'+5562999999999');assert.notEqual(body.conversation,cid);});
test('Piria e WhatsApp usam somente o destino Serra e não enviam credenciais ao navegador',async()=>{
 const calls=[];const client=createSerraContinuation({repository,env,fetchImpl:async(url,options)=>{calls.push({url,options});return Response.json({url:base+'/reserva#continuar='+'a'.repeat(43),reservationCreated:false,paymentCreated:false});}});
 const draft={first_name:'Pessoa',last_name:'De Teste',adults:2,kids:1,ages:[7],paymentMethod:'credit'};
 for(const source of ['piria','whatsapp']){const result=await client.handoff({draft,source});assert.match(result.reply,/preenchidos/);assert.doesNotMatch(JSON.stringify(result),/ssssssss/);assert.deepEqual(JSON.parse(calls.at(-1).options.body),{draft,source});}
 assert.ok(calls.every(c=>c.url===base+'/api/booking/piria-handoff'&&c.options.redirect==='error'));
 await assert.rejects(client.handoff({draft:{...draft,document:'private-document'}}));assert.equal(calls.length,2);
 const foreign=createSerraContinuation({repository:{...repository,getTenant:async()=>({status:'suspended'})},env,fetchImpl:()=>{throw Error('must not call');}});await assert.rejects(foreign.handoff({draft}));
});
test('Conversa WhatsApp tem identidade opaca estável e retorno restrito ao agente da pousada',async()=>{
 const calls=[];const client=createSerraContinuation({repository,env,fetchImpl:async(url,options)=>{calls.push({url,body:JSON.parse(options.body)});return Response.json({reply:'Seu planejamento está salvo.',provider:'piria',exclusive:true,reservationCreated:false});}});
 for(const requestId of ['message-1','message-2'])await client.conversation({conversationId:'conversation-private-phone',requestId,message:'Quero continuar no cartão.'});
 assert.equal(calls[0].body.conversation,calls[1].body.conversation);assert.match(calls[0].body.conversation,/^[a-f0-9]{64}$/);assert.notEqual(calls[0].body.requestId,calls[1].body.requestId);assert.doesNotMatch(JSON.stringify(calls),/private-phone/);assert.equal(calls[0].url,base+'/api/booking/piria-conversation');
 const malicious=createSerraContinuation({repository,env,fetchImpl:async()=>Response.json({url:'https://other.example/reserva#continuar='+'a'.repeat(43),reservationCreated:false,paymentCreated:false})});await assert.rejects(malicious.handoff({draft:{}}));
});
