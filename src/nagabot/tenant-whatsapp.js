import { createHash, randomUUID } from 'node:crypto';
import { createPlatformWhatsApp } from './platform-whatsapp.js';
import { assertId, failure } from './policy.js';
import {setTimeout as wait} from 'node:timers/promises';
import {createWhatsAppTyping} from './whatsapp-typing.js';
import {tenantWhatsAppPolicy, requirePartnerWhatsApp} from './tenant-whatsapp-policy.js';
const hash=value=>createHash('sha256').update(value).digest('hex');
const phoneOf=value=>{
  if(typeof value!=='string'||value.length>32||/[^\d+().\s-]/.test(value))throw failure('Informe um número individual com DDI e DDD.','tenant_whatsapp_invalid_phone');
  let digits=value.replace(/\D/g,'');if(!value.trim().startsWith('+')&&/^\d{10,11}$/.test(digits))digits='55'+digits;
  if(!/^[1-9]\d{7,14}$/.test(digits))throw failure('Informe um número individual válido.','tenant_whatsapp_invalid_phone');return digits;
};
const humanRequest=value=>/\b(?:atendente|human\s+agent|atencion\s+humana|atención\s+humana)\b|(?:falar|conversar|talk|speak|hablar).{0,35}\b(?:humano|pessoa|human|person|persona)\b/i.test(value);

export function createTenantWhatsApp({repository,vault,ai,enabled=false,enabledTenantIds=[],demo=false,loadSdk,now=Date.now,waitImpl=wait,randomImpl=Math.random,...engineOptions}={}){
  const enabledFor=tid=>enabled||enabledTenantIds.includes(tid);
  const engines=new Map(),queues=new Map(),resumptions=new Map(),stopped=new Set(),typingTurns=new Set();
  const timers=engineOptions.timers||globalThis;
  let closed=false;
  const at=()=>new Date(now()).toISOString();
  const automaticAllowed=async tid=>{const policy=await tenantWhatsAppPolicy(repository,tid);return policy.partnerActive&&policy.businessAccountConfirmed;};
  const tenantFor=async tid=>{const tenant=await repository.getTenant(assertId(tid));if(!tenant||tenant.status!=='active')throw failure('Cliente inativo.','tenant_suspended',403);if(tenant.modules?.whatsapp!==true)throw failure('WhatsApp não habilitado para este cliente.','module_disabled',403);return tenant;};
  const update=(tid,kind,id,fn)=>repository.updateTenantWorkspaceRecord(tid,kind,id,fn,{internal:true});
  const enqueue=(key,work)=>{const previous=queues.get(key)||Promise.resolve(),running=previous.catch(()=>{}).then(work);queues.set(key,running);return running.finally(()=>{if(queues.get(key)===running)queues.delete(key);});};
  const deliver=async(tid,cid,id,content,mode,attachment=null)=>{
    if(mode==='assistant'&&((await repository.getTenantWorkspaceRecord(tid,'settings','main'))?.ai?.enabled!==true||!await automaticAllowed(tid)))return;
    let allowed=false;
    const saved=await update(tid,'conversations',cid,previous=>{
      allowed=false;if(!previous||previous.status!=='open'||previous.mode!==mode)return previous;
      if(previous.messages.some(value=>value.id===id))return previous;
      if(previous.messages.length>=100)throw failure('Histórico da conversa completo.','conversation_message_limit',409);
      allowed=true;return{...previous,messages:[...previous.messages,{id,role:'assistant',text:content,...(attachment?{attachment}:{}),at:at(),delivery:'sending'}],lastMessage:content,updatedAt:at(),updatedBy:'whatsapp'};
    });
    if(!allowed)return;
    let sent=false;
    try{const current=await repository.getTenantWorkspaceRecord(tid,'conversations',cid);if(current.status==='open'&&current.mode===mode&&(mode!=='assistant'||await automaticAllowed(tid))){await sendText(tid,{to:saved.phone,text:content,idempotencyKey:cid+'-'+id});if(attachment?.kind==='pix'&&(mode!=='assistant'||await automaticAllowed(tid))){const qr=Buffer.from(attachment.qrImage.split(',')[1],'base64');await engineFor(tid).sendImage({phone:saved.phone,bytes:qr,caption:'Pix da reserva '+attachment.pmsBookingId+' · '+new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'}).format(attachment.amountCents/100),idempotencyKey:cid+'-'+id+'-qr'});}sent=true;}}
    catch{/* Never repeat uncertain delivery. The operator can review the conversation. */}
    await update(tid,'conversations',cid,previous=>({...previous,messages:previous.messages.map(value=>value.id===id?{...value,delivery:sent?'sent':'requires_review'}:value),updatedAt:at()}));
  };
  const receive=(tid,event,isLive=()=>true)=>enqueue(tid+'-'+event.phone,async()=>{
    const tenant=await tenantFor(tid);if(tenant.modules?.atendimento!==true)return;
    if(!event||typeof event.id!=='string'||!event.id||typeof event.text!=='string'||!event.text.trim()||event.text.length>2000||!/^\d{8,15}$/.test(event.phone))return;
    const cid='wa-'+hash(event.phone),mid='in-'+hash(event.id),settings=await repository.getTenantWorkspaceRecord(tid,'settings','main'),config=settings?.ai||{};
    const automatic=config.enabled===true&&await automaticAllowed(tid);
    let duplicate=false,handoff=false;
    const conversation=await update(tid,'conversations',cid,(previous,{tenant:currentTenant})=>{
      duplicate=false;handoff=false;if(currentTenant.modules?.atendimento!==true||currentTenant.modules?.whatsapp!==true)throw failure('Canal não habilitado.','module_disabled',403);
      const current=previous||{id:cid,tenantId:tid,contactName:event.name||'Contato do WhatsApp',phone:'+'+event.phone,email:'',channel:'whatsapp',status:'open',mode:automatic&&currentTenant.modules?.ia===true?'assistant':'human',messages:[],notes:[],receipts:{},createdAt:at(),createdBy:'whatsapp',updatedBy:'whatsapp'};
      if(current.channel!=='whatsapp')throw failure('Conversa incompatível.','workspace_identity_mismatch',409);
      if(current.messages.some(value=>value.id===mid)){duplicate=true;return current;}
      if(current.messages.length>=100)throw failure('A conversa atingiu o limite de histórico.','conversation_message_limit',409);
      handoff=automatic&&current.mode==='assistant'&&humanRequest(event.text);
      return{...current,status:'open',...(current.status==='closed'?{closedAt:''}:{}),mode:handoff||!automatic||currentTenant.modules?.ia!==true?'human':current.mode,messages:[...current.messages,{id:mid,role:'user',text:event.text.trim(),at:at(),delivery:'received'}],lastMessage:event.text.trim(),updatedAt:at()};
    });
    if(tenant.modules?.leads===true)await update(tid,'leads',cid,previous=>previous?{...previous,updatedAt:at()}:{id:cid,tenantId:tid,name:event.name||'Contato do WhatsApp',phone:'+'+event.phone,email:'',stage:'new',nextContactAt:'',notes:'',history:[],createdAt:at(),updatedAt:at(),createdBy:'whatsapp',updatedBy:'whatsapp'}).catch(()=>{});
    if(duplicate||!isLive())return;
    if(handoff){const notice=typeof config.handoffText==='string'?config.handoffText.trim():'';if(notice)await deliver(tid,cid,'out-'+hash(mid+'handoff'),notice.slice(0,2000),'human');return;}
    if(conversation.mode!=='assistant'||config.enabled!==true||tenant.modules?.ia!==true||!ai?.respond)return;
    const behavior=settings?.serraBridge?.behavior;
    const stillAutomatic=async()=>{const [s,c,allowed]=await Promise.all([repository.getTenantWorkspaceRecord(tid,'settings','main'),repository.getTenantWorkspaceRecord(tid,'conversations',cid),automaticAllowed(tid)]);return isLive()&&allowed&&s?.ai?.enabled===true&&c?.mode==='assistant'&&c.status==='open'&&!closed&&!stopped.has(tid);};
    const typing=createWhatsAppTyping({typing:value=>engineFor(tid).typing({phone:'+'+event.phone,...value}),allowed:stillAutomatic,behavior,now,waitImpl,random:randomImpl,timers});typingTurns.add(typing);
    try{
      await typing.start();
      if(!await stillAutomatic())return;
      const history=conversation.messages.slice(0,-1).slice(-12).map(value=>({role:value.role==='user'?'user':'assistant',content:value.text.slice(0,2000)}));
      while(history.reduce((sum,value)=>sum+value.content.length,0)>16000)history.shift();
      const answer=await ai.respond({tenantId:tid,message:event.text,requestId:mid,history,conversationId:cid});
      if(typeof answer?.reply==='string'&&answer.reply.trim()){
        let reply=answer.reply;
        if(behavior?.greeting&&history.length===0)reply=behavior.greeting+'\n\n'+reply;
        if(behavior?.useEmojis===false)reply=reply.replace(/\p{Extended_Pictographic}(?:\uFE0F|\u200D\p{Extended_Pictographic})*/gu,'').trim();
        await typing.complete(reply);
        if(await stillAutomatic())await deliver(tid,cid,'out-'+hash(mid),reply.slice(0,6000),'assistant',answer.attachment||null);
      }
    }catch{
      await update(tid,'conversations',cid,previous=>previous.mode!=='assistant'?previous:{...previous,mode:'human',notes:previous.notes.length<100?[...previous.notes,{id:randomUUID(),note:'A assistente não confirmou uma resposta. Continue este atendimento pela equipe.',at:at(),actorUid:'whatsapp'}]:previous.notes,updatedAt:at()}).catch(()=>{});
    }finally{await typing.stop();typingTurns.delete(typing);}
  });
  const engineFor=tid=>{
    assertId(tid);if(engines.has(tid))return engines.get(tid);
    const kinds={settings:'whatsapp-settings','whatsapp-auth':'whatsapp-auth'};
    const scopedRepository={
      getPlatformCommunicationRecord:(kind,id)=>repository.getTenantWorkspaceRecord(tid,kinds[kind],id),
      updatePlatformCommunicationRecord:(kind,id,fn,options={})=>repository.updateTenantWorkspaceRecord(tid,kinds[kind],id,async(previous,{tenant})=>{if(tenant.modules?.whatsapp!==true)throw failure('WhatsApp não habilitado.','module_disabled',403);return{...await fn(previous),tenantId:tid};},{internal:true,...(options.lease?{lease:{...options.lease,kind:'whatsapp-settings'}}:{})}),
    };
    const scopedVault={seal:(value,context)=>vault.seal(value,{...context,tenantId:tid,provider:'tenant-whatsapp'}),open:(value,context)=>vault.open(value,{...context,tenantId:tid,provider:'tenant-whatsapp'})};
    const engine=createPlatformWhatsApp({repository:scopedRepository,vault:scopedVault,enabled:enabledFor(tid),demo,now,...(loadSdk?{loadSdk}:{}),...engineOptions,normalizeRecipient:phoneOf,onMessage:(event,isLive)=>receive(tid,event,isLive)});engines.set(tid,engine);return engine;
  };
  const sendText=async(tid,{to,text,idempotencyKey})=>{await tenantFor(tid);return engineFor(tid).sendText({phone:to,text,idempotencyKey});};
  const cancelResume=tid=>{const task=resumptions.get(tid);if(task?.timer)timers.clearTimeout(task.timer);resumptions.delete(tid);};
  const resumeTenant=async(tid,task)=>{
    const current=()=>!closed&&!stopped.has(tid)&&resumptions.get(tid)===task;
    if(!current())return;
    let scheduled=false;
    try{
      await tenantFor(tid);if(!current())return;
      requirePartnerWhatsApp(await tenantWhatsAppPolicy(repository,tid));if(!current())return;
      // The transport rechecks persisted desiredConnection, so a new or manually
      // disconnected tenant is never connected just because the runtime started.
      await engineFor(tid).resume();
    }catch(error){
      // A rolling deployment may overlap the previous owner's 60s lease. Wait
      // for its release without taking over its socket or retrying other errors.
      if(current()&&error.code==='PLATFORM_WHATSAPP_LEASE_HELD'&&task.retries++<6){
        task.timer=timers.setTimeout(()=>{task.timer=null;void resumeTenant(tid,task);},15000);task.timer?.unref?.();scheduled=true;
      }
    }finally{if(!scheduled&&resumptions.get(tid)===task)resumptions.delete(tid);}
  };
  return{
    async bookingNotice(tid,{conversationId,noticeId,reply}){await tenantFor(tid);if(!/^wa-[a-f0-9]{64}$/.test(conversationId)||!/^[a-f0-9]{64}$/.test(noticeId)||typeof reply!=='string'||!reply.trim()||reply.length>2000)throw failure('Notificação inválida.','tenant_whatsapp_invalid_notice',422);const c=await repository.getTenantWorkspaceRecord(tid,'conversations',conversationId);if(!c||c.channel!=='whatsapp')throw failure('Conversa não encontrada.','tenant_whatsapp_invalid_notice',404);const config=await repository.getTenantWorkspaceRecord(tid,'settings','main');if(c.status!=='open'||c.mode!=='assistant'||config?.ai?.enabled!==true||!await automaticAllowed(tid))throw failure('Atendimento automático pausado.','tenant_whatsapp_paused',409);const s=await engineFor(tid).status();if(s.status!=='connected')throw failure('WhatsApp desconectado.','tenant_whatsapp_not_connected',409);await deliver(tid,conversationId,'notice-'+noticeId,reply,'assistant');return{received:true};},
    async status(tid){await tenantFor(tid);const policy=await tenantWhatsAppPolicy(repository,tid),state=engineFor(tid).status();return {...state,...(!policy.partnerActive||!policy.businessAccountConfirmed?{qrDataUrl:null}:{}),policy};},
    async connect(tid){await tenantFor(tid);if(closed)throw failure('A instância WhatsApp foi encerrada.','tenant_whatsapp_closed',503);requirePartnerWhatsApp(await tenantWhatsAppPolicy(repository,tid));cancelResume(tid);stopped.delete(tid);return engineFor(tid).connect();},
    async disconnect(tid){assertId(tid);cancelResume(tid);stopped.add(tid);await tenantFor(tid);return engineFor(tid).disconnect();},sendText,
    async resume(){if(closed||(!enabled&&!enabledTenantIds.length)||demo)return;for(const tenant of (enabled?await repository.listTenants():await Promise.all(enabledTenantIds.map(tid=>repository.getTenant(tid)))) .filter(Boolean))if(!closed&&enabledFor(tenant.id)&&tenant.status==='active'&&tenant.modules?.whatsapp===true&&!stopped.has(tenant.id)&&!resumptions.has(tenant.id)){const task={timer:null,retries:0};resumptions.set(tenant.id,task);await resumeTenant(tenant.id,task);}},
    async close(){closed=true;for(const tid of resumptions.keys())cancelResume(tid);await Promise.allSettled([...typingTurns].map(turn=>turn.stop()));await Promise.allSettled([...engines.values()].map(engine=>engine.close()));},
  };
}
