import {randomUUID} from 'node:crypto';
const context=row=>({tenantId:row.tenantId,kind:'payments',provider:'registration-access-delivery',environment:'production',version:row.version});
const view=row=>({status:row?.status||'not_prepared',phoneMasked:row?.phoneMasked||'',createdAt:row?.createdAt||'',sentAt:row?.sentAt||'',lastError:row?.lastError||''});
/** Service messages to the number explicitly verified for this registration.
 * Private drafts only; no publication, billing or password in WhatsApp. */
export function createRegistrationAccessDelivery({repository,vault,tenantAccess,whatsapp,now=Date.now,sendTimeoutMs=12000}={}){
 const at=()=>new Date(now()).toISOString(),id=registrationId=>'access-delivery-'+registrationId;
 const get=registrationId=>repository.getPlatformCommunicationRecord('settings',id(registrationId));
 const update=(registrationId,fn)=>repository.updatePlatformCommunicationRecord('settings',id(registrationId),fn);
 const send=async registrationId=>{
  let row=await get(registrationId);
  if(!row||row.status!=='pending'||whatsapp?.status?.().status!=='connected')return view(row);
  const registration=await repository.getClientRegistration(registrationId),tenant=registration?await repository.getTenant(registration.tenantId):null;
  if(registration?.status!=='approved'||tenant?.status!=='active'||Date.parse(row.expiresAt)<=now())return view(await update(registrationId,current=>({...current,status:'needs_review',lastError:'O cadastro ou a validade mudou antes da entrega.'})));
  const owner=randomUUID();row=await update(registrationId,current=>current.status==='pending'?{...current,status:'sending',sendOwner:owner,sendStartedAt:at()}:current);
  if(row.sendOwner!==owner)return view(row);
  let timer;
  try{
   const payload=vault.open(row.sealedDelivery,context(row));
   const [freshTenant,crm,invitation,creator]=await Promise.all([repository.getTenant(row.tenantId),repository.getTenantCrm(row.tenantId),repository.getTenantAccessInvite(row.accessInviteId),repository.getUser(row.createdBy)]);
   if(creator?.status!=='active'||creator.platformRole!=='superadmin'||freshTenant?.status!=='active'||freshTenant.activeAccessInviteId!==row.accessInviteId||invitation?.status!=='invited'||invitation.crmUpdatedAt!==crm?.updatedAt||String(crm?.phone||'').replace(/\D/g,'')!==payload.phone){return view(await update(registrationId,current=>({...current,status:'needs_review',lastError:'O cadastro ou o convite mudou antes da entrega. Confira pelo painel.'})));}
   if(whatsapp.status().status!=='connected'){return view(await update(registrationId,current=>current.sendOwner===owner?{...current,status:'pending',sendOwner:''}:current));}
   const result=await Promise.race([whatsapp.sendText({phone:payload.phone,text:`Seu cadastro de ${row.businessName} no PiriTur está pronto.\n\nDefina sua senha pelo link seguro: ${payload.activationUrl}\n\nO link é pessoal e vale por sete dias. Seu negócio ainda passa pela revisão de divulgação; não há cobrança automática.`,idempotencyKey:row.id}),new Promise((_,reject)=>{timer=setTimeout(()=>reject(new Error('timeout')),sendTimeoutMs);})]);
   if(result?.accepted!==true||!result.messageId)throw new Error('uncertain');
   return view(await update(registrationId,current=>current.sendOwner===owner?{...current,status:'sent',sentAt:at(),providerMessageId:result.messageId,lastError:''}:current));
  }catch{return view(await update(registrationId,current=>current.sendOwner===owner?{...current,status:'needs_review',lastError:'Entrega não confirmada. Confira o envio antes de reenviar.'}:current));}
  finally{clearTimeout(timer);}
 };
 return {
  async prepare(registration,payload){
   const proof=payload?._verifiedPhone;
   if(registration.status!=='approved'||proof?.registrationId!==registration.id||proof.phone!==payload.phone||!Number.isFinite(Date.parse(proof.verifiedAt)))return {status:'awaiting_phone_verification'};
   const owner=randomUUID(),row=await update(registration.id,previous=>previous||({id:id(registration.id),kind:'registration-access-delivery',registrationId:registration.id,tenantId:registration.tenantId,businessName:registration.businessName,version:randomUUID(),createdBy:registration.approvedBy,status:'preparing',owner,phoneMasked:'+'+proof.phone.slice(0,4)+' ••••• '+proof.phone.slice(-4),createdAt:at(),expiresAt:new Date(now()+7*86400000).toISOString(),lastError:''}));
   if(row.owner!==owner)return send(registration.id);
   try{
    const invitation=await tenantAccess.createAdmin({uid:registration.approvedBy},registration.tenantId,{confirm:true});
    await update(registration.id,current=>current.owner===owner?{...current,status:'pending',accessInviteId:invitation.invitation.id,sealedDelivery:vault.seal({phone:proof.phone,activationUrl:invitation.activationUrl},context(current))}:current);
    return send(registration.id);
   }catch(error){return view(await update(registration.id,current=>({...current,status:error?.code==='access_already_active'?'already_active':'needs_review',lastError:error?.code==='access_already_active'?'O cliente já possui acesso.':'Não foi possível preparar o acesso. Confira pelo painel.'})));}
  },
  async get(registrationId){return view(await get(registrationId));},
  async runDue(){
   const rows=await repository.listPendingRegistrationAccessDeliveries();
   const pending=rows.filter(row=>row.kind==='registration-access-delivery'&&row.status==='pending').slice(0,3);
   const results=[];for(const row of pending)results.push(await send(row.registrationId));return results;
  },
 };
}
