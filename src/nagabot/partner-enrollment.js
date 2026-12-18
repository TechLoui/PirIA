import {projectGuide} from './project-guide.js';
import {partnerEnrollmentIntent,partnerCommercialQuestion,partnerOfferText,trialQuestion,trialAnswer} from './partner-offer.js';
import {createHash,randomUUID} from 'node:crypto';
import {referralKey,referralSource,referralCommand} from './partner-referrals.js';
import {partnerPhone,partnerPhoneId} from './partner-management.js';
import {resolveActor,requireSuperadmin,failure} from './policy.js';
import {CRM_COMMERCIAL_POLICY} from './crm.js';
import {createWhatsAppTyping} from './whatsapp-typing.js';
const hash=value=>createHash('sha256').update(value).digest('hex');
const fold=value=>String(value||'').normalize('NFD').replace(/\p{Diacritic}/gu,'').toLowerCase().trim();
const key=phone=>'partner-enrollment-'+hash(phone);
const context=row=>({tenantId:'platform',kind:'payments',provider:'partner-enrollment',environment:'production',version:row.version});
const intent=partnerEnrollmentIntent;
const commercialQuestion=partnerCommercialQuestion;
const pitch=partnerOfferText()+' Qual é o nome do seu negócio?';
export function createPartnerEnrollment({repository,vault,registrations,whatsapp,actorUid,enabled=false,now=Date.now}={}){
 const at=()=>new Date(now()).toISOString(),get=phone=>repository.getPlatformCommunicationRecord('settings',key(phone));
 const update=(phone,fn)=>repository.updatePlatformCommunicationRecord('settings',key(phone),fn);
 const authorized=async uid=>{const user=await resolveActor(repository,{uid});requireSuperadmin(user);return user;};
 const makeLink=async({phone,prospectId,businessName,actorUid:creator,merchantOnboardingId})=>{
  await authorized(creator);const contact=await repository.getCrmProspect(prospectId);
  if(!contact||partnerPhone(contact.phone)!==phone)throw failure('Confira o responsável do cadastro.','ENROLLMENT_CONTACT_MISMATCH',409);
  let current=await get(phone);
  if(current?.registrationId&&current.prospectId!==prospectId)throw failure('Este responsável já tem outro cadastro em andamento. A equipe precisa conferir o vínculo.','ENROLLMENT_CONTACT_CONFLICT',409);
  if(current?.registrationId&&merchantOnboardingId){const source=await repository.getPlatformCommunicationRecord('settings',merchantOnboardingId),registration=await repository.getClientRegistration(current.registrationId);if(!source||source.tenantId!==registration?.tenantId)throw failure('A equipe precisa conferir o vínculo deste cadastro.','ENROLLMENT_CONTACT_CONFLICT',409);}
  if(current?.registrationId){const registration=await repository.getClientRegistration(current.registrationId);if(registration?.status==='approved')return {complete:true,registrationId:registration.id};if(registration?.status==='invited'&&Date.parse(registration.expiresAt)>now())return vault.open(current.sealedLink,context(current));throw failure('O convite precisa de revisão pela equipe.','ENROLLMENT_REQUIRES_REVIEW',409);}
  const owner=randomUUID();current=await update(phone,row=>row?.status==='preparing'?row:{...(row||{id:key(phone),kind:'partner-enrollment',version:randomUUID(),createdAt:at()}),status:'preparing',owner,createdBy:creator,prospectId,businessName,updatedAt:at()});
  if(current.owner!==owner)throw failure('O cadastro está sendo preparado. Aguarde um instante.','ENROLLMENT_PROCESSING',409);
  try{
   const invitation=await registrations.createAdmin({uid:creator},{prospectId,businessName,...(merchantOnboardingId?{merchantOnboardingId}:{})});
   const result={registrationUrl:invitation.registrationUrl,registrationId:invitation.invitation.id};
   await update(phone,row=>row.owner===owner?{...row,status:'link_ready',registrationId:result.registrationId,sealedLink:vault.seal(result,context(row)),updatedAt:at()}:row);
   return result;
  }catch(error){await update(phone,row=>row.owner===owner?{...row,status:'needs_review',updatedAt:at()}:row);throw error;}
 };
 const queues=new Map();
 return {
  async prepareKnown(raw){return makeLink({...raw,phone:partnerPhone(raw.phone)});},
  async receive(event){
   if(!enabled||!actorUid||!event||event.fromMe||event.jid?.endsWith('@g.us')||typeof event.id!=='string'||!event.id||typeof event.text!=='string'||event.text.length>2000)return {handled:false};
   let phone;try{phone=partnerPhone(event.phone);}catch{return {handled:false};}
   const text=fold(event.text),row=await get(phone),guide=projectGuide(event.text);
   const starts=!guide&&(intent(text)||commercialQuestion(text));
   if(referralCommand(text))return {handled:false};
   if(!starts&&(!row||row.status!=='awaiting_name'||Date.parse(row.expiresAt)<=now()))return {handled:false};
   if(queues.size>=100&&!queues.has(phone))return {handled:true};
   let sending=false;
   const previous=queues.get(phone)||Promise.resolve(),work=previous.catch(()=>{}).then(async()=>{
    await authorized(actorUid);let current=await get(phone),reply='',eventId=hash(event.id);
    if(current?.events?.includes(eventId))return {handled:true,duplicate:true};
    if(/^(?:parar|cancelar|sair)$/.test(text)){await update(phone,value=>({...value,status:'paused',updatedAt:at(),events:[...(value.events||[]),eventId].slice(-32)}));reply='Tudo bem. Parei o cadastro. Se quiser retomar, envie /parceria.';}
    else if(guide){
      reply=guide.reply.replace(/\n\n[^\n]+\?$/,'')+'\n\nPara continuar o cadastro, qual é o nome do seu negócio? Se preferir, envie PARAR.';
    }
    else if(starts){
     if(current?.registrationId){const result=await makeLink({phone,prospectId:current.prospectId,businessName:current.businessName,actorUid});reply=result.complete?'Seu cadastro já está preparado. Você pode entrar em https://piritur.com.br/painel/':`Continue seu cadastro no link seguro:\n${result.registrationUrl}\nConfirme seu WhatsApp no formulário para receber o acesso.`;}
     else{
      const pending=current?.status==='awaiting_name'&&Date.parse(current.expiresAt)>now();
      const ref=await referralSource(repository,(pending&&current.referral)||referralKey(text),partnerPhoneId(phone),now());
      await update(phone,value=>({...value,referral:ref?.ref||null,id:key(phone),kind:'partner-enrollment',version:value?.version||randomUUID(),status:'awaiting_name',createdBy:actorUid,createdAt:value?.createdAt||at(),updatedAt:at(),expiresAt:new Date(now()+30*60000).toISOString(),events:[...(value?.events||[]),eventId].slice(-32)}));reply=commercialQuestion(text)?`A proposta inicial é ${(CRM_COMMERCIAL_POLICY.generalAmountCents/100).toLocaleString('pt-BR',{style:'currency',currency:'BRL'})}/mês para PJ e ${(CRM_COMMERCIAL_POLICY.personAmountCents/100).toLocaleString('pt-BR',{style:'currency',currency:'BRL'})}/mês para PF, nos primeiros 12 meses. Após a revisão, há 15 dias de teste, sem cobrança automática. Posso preparar seu cadastro. Qual é o nome do seu negócio?`:pitch;}
    }else if(/^(?:oi|ola|bom dia|boa (?:tarde|noite)|sim|ok|obrigad[oa]|entendi|tudo bem|quero|vamos|tenho interesse|pode ser|manda|pode mandar|quero sim|como assim|blz|beleza)[\s!?.]*$/.test(text)){
     reply='Para começar, qual é o nome do seu negócio? Para deixar para depois, envie PARAR.';
    }else if(/^(?:nao|deixa|agora nao|depois|deixa pra depois|nao quero|nao tenho interesse)[\s!?.]*$/.test(text)){
     await update(phone,value=>({...value,status:'paused',updatedAt:at()}));reply='Tudo bem! Quando quiser retomar, envie /parceria.';
    }else if(trialQuestion(text)){
     reply=trialAnswer+' Qual é o nome do seu negócio?';
    }else if(/\b(?:quanto|preco|valor|mensalidade|custa|como funciona|vantagem|beneficio)\b/.test(text)){
     const money=cents=>(cents/100).toLocaleString('pt-BR',{style:'currency',currency:'BRL'});reply=`A proposta inicial é ${money(CRM_COMMERCIAL_POLICY.generalAmountCents)}/mês para PJ e ${money(CRM_COMMERCIAL_POLICY.personAmountCents)}/mês para PF, nos primeiros 12 meses. O teste de 15 dias começa após a revisão e não gera cobrança automática. Não prometemos quantidade de vendas.\n\nQual é o nome do seu negócio?`;
    }else if(/\b(?:reservar|hospedar|onde comer|onde ficar|cachoeira)\b/.test(text)){await update(phone,value=>({...value,status:'paused',updatedAt:at()}));return {handled:false};}
    else{
     const name=event.text.replace(/[\x00-\x1f\x7f]/g,'').trim();if(!/\p{L}/u.test(name)||/(?:\d[\s./()-]*){8,}|\b(?:senha|cpf|cnpj|cartao|codigo de verificacao)\b/i.test(name)||name.length<2||name.length>160||/https?:|@|\?|^\d+$/.test(name)||/^(?:quem|quais|como|onde|quando|por que|o que|e para|e pra|quanto)\b/.test(text)){reply='Como seu negócio é conhecido? Envie somente o nome.';}
     else{const prospectId='self-'+hash(phone).slice(0,48);let prospect=await repository.getCrmProspect(prospectId);
      if(!prospect){const stamp=at(),ref=await referralSource(repository,current?.referral,partnerPhoneId(phone),now());try{prospect=await repository.createCrmProspect({id:prospectId,name,personType:'not_defined',contactName:'',email:'',phone,stage:'lead',nextContactAt:'',notes:'Cadastro iniciado pelo próprio responsável no WhatsApp da PirIA.'+(ref?' Indicação de '+ref.name+' ('+ref.tenantId+').':''),contactHistory:[],contactHistoryCount:0,lastContact:null,source:ref?'partner_referral':'manual',sourceKey:ref?.tenantId||'',createdAt:stamp,updatedAt:stamp,createdBy:actorUid,updatedBy:actorUid},{actorUid});}catch(error){prospect=await repository.getCrmProspect(prospectId);if(!prospect)throw error;}}
      const result=await makeLink({phone,prospectId,businessName:name,actorUid});reply=`Vamos preparar ${name}. Complete o formulário seguro e confirme o código recebido no WhatsApp:\n${result.registrationUrl}\n\nDepois disso, seu acesso é preparado automaticamente. A divulgação passa pela revisão da equipe, sem cobrança automática.`;}
    }
    current=await get(phone);await update(phone,value=>({...value,events:[...(value.events||[]),eventId].slice(-32),updatedAt:at()}));
    const turn=typeof whatsapp.typing==='function'?createWhatsAppTyping({typing:value=>whatsapp.typing({phone,...value}),allowed:async()=>whatsapp.status?.().status==='connected',now}):null;
    try{await turn?.start();await turn?.complete(reply);await authorized(actorUid);sending=true;await whatsapp.sendText({phone,text:reply,idempotencyKey:'partner-enrollment-'+hash(phone+'|'+event.id)});return {handled:true};}finally{await turn?.stop();}
   }).catch(async error=>{if(sending)throw error;await authorized(actorUid);await whatsapp.sendText({phone,text:'Não consegui concluir esta etapa do cadastro. A equipe pode conferir seu convite pelo painel; não envie senha ou documentos aqui.',idempotencyKey:'partner-enrollment-error-'+hash(phone+'|'+event.id)});return {handled:true};});queues.set(phone,work);try{return await work;}finally{if(queues.get(phone)===work)queues.delete(phone);}
  },
 };
}
