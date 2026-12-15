import {createHash,createHmac,randomBytes,randomInt,randomUUID,timingSafeEqual} from 'node:crypto';
import {partnerPhone} from './partner-management.js';
import {failure} from './policy.js';
const hash=value=>createHash('sha256').update(value).digest('hex');
const fail=(message,code='REGISTRATION_PHONE_INVALID',status=422)=>failure(message,code,status);
const context=row=>({tenantId:row.tenantId,kind:'payments',provider:'registration-phone',environment:'production',version:row.version});
const safe=(a,b)=>typeof a==='string'&&typeof b==='string'&&a.length===64&&b.length===64&&timingSafeEqual(Buffer.from(a,'hex'),Buffer.from(b,'hex'));
const digest=(secret,code)=>createHmac('sha256',secret).update(code).digest('hex');
const mask=phone=>'+'+phone.slice(0,4)+' ••••• '+phone.slice(-4);

export function createRegistrationPhone({repository,vault,whatsapp,now=Date.now,generateCode=()=>String(randomInt(0,1000000)).padStart(6,'0'),sendTimeoutMs=12000}={}){
 const at=()=>new Date(now()).toISOString();
 const readToken=async token=>{
  if(typeof token!=='string'||!/^[A-Za-z0-9_-]{43}$/.test(token))throw fail('Abra o link de cadastro recebido.','registration_unavailable',404);
  const row=await repository.getClientRegistration(hash(token));
  if(!row||!['invited','submitted'].includes(row.status)||Date.parse(row.expiresAt)<=now())throw fail('Este convite não está disponível.','registration_unavailable',404);
  const user=await repository.getUser(row.createdBy);if(user?.status!=='active'||user.platformRole!=='superadmin')throw fail('Este convite não está disponível.','registration_unavailable',404);
  return row;
 };
 const id=row=>'registration-phone-'+row.id;
 const get=row=>repository.getPlatformCommunicationRecord('settings',id(row));
 const update=(row,build)=>repository.updatePlatformCommunicationRecord('settings',id(row),build);
 const phoneFor=async(row,raw)=>{
  let phone;try{phone=partnerPhone(raw);}catch{throw fail('Informe um WhatsApp brasileiro com DDD.');}
  if(row.prospectId){const prospect=await repository.getCrmProspect(row.prospectId);if(prospect?.phone&&partnerPhone(prospect.phone)!==phone)throw fail('Use o WhatsApp do responsável que recebeu o convite. Para trocar, fale com a equipe.','REGISTRATION_PHONE_MISMATCH');}
  return phone;
 };
 const publicState=row=>({verification:{status:row.status==='verified'?'verified':row.status==='sent'?'sent':row.status==='needs_review'?'delivery_unconfirmed':'pending',phoneMasked:row.phoneMasked,expiresAt:row.status==='verified'?row.verifiedUntil:row.expiresAt,resendAt:row.resendAt}});
 const connection=()=>whatsapp?.status?.()||{status:'disconnected'};
 return {
  async request(token,raw){
   if(!raw||Object.keys(raw).some(key=>!['phone','action'].includes(key)))throw fail('Confira o número.');
   const registration=await readToken(token),phone=await phoneFor(registration,raw.phone);
   if(connection().status!=='connected'||typeof whatsapp?.sendText!=='function')throw fail('O envio do código está temporariamente indisponível. Tente novamente em breve.','REGISTRATION_PHONE_CHANNEL_UNAVAILABLE',503);
   const code=generateCode();if(!/^\d{6}$/.test(code))throw new Error('REGISTRATION_CODE_GENERATOR_INVALID');
   const version=randomUUID(),secret=randomBytes(32).toString('base64url'),owner=randomUUID(),phoneHash=hash(phone),stamp=at();
   const row=await update(registration,previous=>{
    const inWindow=previous&&Date.parse(previous.windowStartedAt)+3600000>now();
    if(previous&&Date.parse(previous.resendAt)>now())throw fail('Aguarde o contador antes de pedir outro código.','REGISTRATION_PHONE_COOLDOWN',429);
    if(inWindow&&previous.sends>=5)throw fail('Você já pediu vários códigos. Aguarde uma hora para tentar de novo.','REGISTRATION_PHONE_SEND_LIMIT',429);
    const next={id:id(registration),kind:'registration-phone',tenantId:registration.tenantId,registrationId:registration.id,version,owner,status:'sending',phoneHash,phoneMasked:mask(phone),createdAt:stamp,expiresAt:new Date(now()+10*60000).toISOString(),resendAt:new Date(now()+60000).toISOString(),windowStartedAt:inWindow?previous.windowStartedAt:stamp,sends:inWindow?previous.sends+1:1,attempts:0,verifiedAt:'',verifiedUntil:''};
    return {...next,sealedChallenge:vault.seal({phone,secret,digest:digest(secret,code)},context(next))};
   });
   let timer;
   try{
    const latest=await readToken(token);await phoneFor(latest,phone);if(latest.id!==registration.id||connection().status!=='connected')throw new Error('not connected');
    const result=await Promise.race([whatsapp.sendText({phone,text:`Seu código de confirmação do PiriTur é ${code}. Ele vale por 10 minutos. Digite somente no formulário que você abriu. Não compartilhe este código com outras pessoas. Se não solicitou, ignore esta mensagem.`,idempotencyKey:'registration-code-'+owner}),new Promise((_,reject)=>{timer=setTimeout(()=>reject(new Error('timeout')),sendTimeoutMs);})]);
    if(result?.accepted!==true||typeof result.messageId!=='string'||!result.messageId)throw new Error('uncertain');
    const saved=await update(registration,current=>current?.owner===owner?{...current,status:'sent',sentAt:at(),providerMessageId:result.messageId}:current);
    return publicState(saved);
   }catch{
    await update(registration,current=>current?.owner===owner?{...current,status:'needs_review'}:current);
    throw fail('Não foi possível confirmar o envio. Confira o WhatsApp e aguarde o contador antes de pedir novamente.','REGISTRATION_PHONE_DELIVERY_UNCONFIRMED',503);
   }finally{clearTimeout(timer);}
  },
  async verify(token,raw){
   if(!raw||Object.keys(raw).some(key=>!['phone','code','action'].includes(key))||typeof raw.code!=='string'||!/^\d{6}$/.test(raw.code))throw fail('Digite o código de seis números.');
   const registration=await readToken(token),phone=await phoneFor(registration,raw.phone);let accepted=false;
   const row=await update(registration,previous=>{
    accepted=false;
    if(!previous||previous.phoneHash!==hash(phone)||!['sent','needs_review','verified'].includes(previous.status)||Date.parse(previous.expiresAt)<=now())throw fail('O código expirou ou mudou. Peça um novo.','REGISTRATION_PHONE_EXPIRED');
    if(previous.attempts>=5)throw fail('Limite de tentativas atingido. Peça outro código após o contador.','REGISTRATION_PHONE_ATTEMPTS',429);
    const secret=vault.open(previous.sealedChallenge,context(previous));
    if(!safe(secret.digest,digest(secret.secret,raw.code)))return {...previous,attempts:previous.attempts+1};
    accepted=true;return {...previous,status:'verified',verifiedAt:at(),verifiedUntil:new Date(now()+30*60000).toISOString()};
   });
   if(!accepted)throw fail('Esse código não confere. Confira os seis números recebidos.','REGISTRATION_PHONE_CODE_INVALID');
   return publicState(row);
  },
  async requireVerified(registration,rawPhone){
   const phone=await phoneFor(registration,rawPhone),row=await get(registration);
   if(!row||row.status!=='verified'||row.phoneHash!==hash(phone)||Date.parse(row.verifiedUntil)<=now())throw fail('Confirme seu WhatsApp com o código antes de enviar o cadastro.','REGISTRATION_PHONE_REQUIRED');
   return {registrationId:registration.id,phone,verifiedAt:row.verifiedAt,challengeId:row.owner};
  },
 };
}
