import {createHash,createHmac,randomUUID,timingSafeEqual} from 'node:crypto';
import {validateTenantPmsStay} from './tenant-pms.js';

export const SERRA_BUSINESS='tenant-3bb6f568-4b0b-4e0c-8e00-387c61836342';
import {SERRA_API as BASE, serraProfileSite} from './serra-site.js';
const TENANT=SERRA_BUSINESS.slice(7);
const plain=v=>v&&typeof v==='object'&&!Array.isArray(v);
const error=(code,message,status=503)=>Object.assign(Error(message),{code,status});
const unavailable=()=>error('SERRA_BOOKING_UNAVAILABLE','Não foi possível consultar a reserva agora. Tente novamente.');
const invalid=()=>error('SERRA_BOOKING_INVALID','Confira os dados da reserva.',422);
const pending=()=>error('SERRA_BOOKING_NOT_READY','O Serra do Juá ainda está preparando as acomodações e tarifas para reservas pela PirIA. Nenhuma reserva ou cobrança foi criada.',409);
const hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
const sign=(secret,context,v)=>createHmac('sha256',secret).update(context+'|'+v).digest('base64url');
const same=(a,b)=>typeof a==='string'&&typeof b==='string'&&Buffer.byteLength(a)===Buffer.byteLength(b)&&timingSafeEqual(Buffer.from(a),Buffer.from(b));
const validId=v=>typeof v==='string'&&/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(v);
const text=(v,n)=>typeof v==='string'?v.replace(/[\u0000-\u001f\u007f]/g,'').slice(0,n):'';
const validGuest=guest=>{
  if(!plain(guest)||Object.keys(guest).length!==4||Object.keys(guest).some(k=>!['name','email','phone','document'].includes(k))||Object.values(guest).some(v=>typeof v!=='string'||v.length>150)||guest.name.trim().length<4||guest.name.length>140||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(guest.email)||!/^\+?[\d ()-]{8,25}$/.test(guest.phone))return false;
  const cpf=guest.document.replace(/\D/g,'');if(!/^\d{11}$/.test(cpf)||/^(\d)\1+$/.test(cpf))return false;
  for(let size=9;size<=10;size++){let sum=0;for(let i=0;i<size;i++)sum+=Number(cpf[i])*(size+1-i);const digit=(sum*10)%11;if(Number(cpf[size])!==(digit===10?0:digit))return false;}return true;
};
const offerView=value=>{
  if(!plain(value)||!Number.isSafeInteger(value.roomTypeId)||value.roomTypeId<1||!Number.isSafeInteger(value.rateplanId)||value.rateplanId<1||!text(value.name,160)||!text(value.cancellationPolicy,1500).trim()||!text(value.prepaymentPolicy,1500).trim()||!Number.isSafeInteger(value.amountCents)||value.amountCents<1||value.amountCents>100000000||value.currency!=='BRL')throw unavailable();
  return {roomTypeId:value.roomTypeId,rateplanId:value.rateplanId,name:text(value.name,160),rateplanName:text(value.rateplanName,160),amountCents:value.amountCents,currency:'BRL',cancellationPolicy:text(value.cancellationPolicy,1500),prepaymentPolicy:text(value.prepaymentPolicy,1500)};
};
const states=new Set(['quoted','booking_creating','booking_verifying','booking_registered','booking_failed','booking_review','booking_uncertain','pix_creating','pix_recording','pix_ready','pix_failed','pix_uncertain']);

/** First-party checkout bridge. Guest data never enters the model. The current
 * technical-only Serra integration cannot satisfy the commercial release gates. */
export function createSerraInlineBooking({repository,env=process.env,fetchImpl=fetch,now=Date.now}={}){
  const secret=env.PIRIA_SERRA_CHECKOUT_SECRET;
  const configured=typeof secret==='string'&&/^[A-Za-z0-9_-]{48,128}$/.test(secret);
  async function snapshot(){
    if(!configured)return null;
    const [business,tenant,crm]=await Promise.all([repository.getBusiness(SERRA_BUSINESS),repository.getTenant(TENANT),repository.getTenantCrm(TENANT)]),profile=tenant?.businessProfile;
    if(business?.id!==SERRA_BUSINESS||business.tenantId!==TENANT||business.category!=='hospedagem'||business.publicationStatus!=='published'||tenant?.id!==TENANT||tenant.status!=='active'||tenant.catalogueBusinessId!==SERRA_BUSINESS||crm?.partnerStatus!=='active'||crm.tenantId!==TENANT||profile?.status!=='published'||business.profileVersion!==profile.version||!serraProfileSite(profile.website)||tenant.externalCheckout?.provider!=='serra_do_jua'||tenant.externalCheckout.enabled!==true)return null;
    return {name:text(business.name,160),tenant,binding:hash([TENANT,profile.version,tenant.externalCheckout.version,tenant.externalCheckout.bookingEnabled,profile.website])};
  }
  function descriptor(value,enabled=false,state='awaiting_catalogue'){
    return {businessId:SERRA_BUSINESS,name:value.name,confirmationMode:'piria_inline',availabilityQueryAvailable:false,bookingEnabled:enabled,state};
  }
  async function upstream(path,{method='GET',body,session,signal}={}){
    const headers={Accept:'application/json'};
    if(session){headers.Cookie='__Host-sj_piria_checkout='+session.nonce+'.'+sign(secret,'cookie',session.nonce);if(method==='POST'){headers.Origin=BASE;headers['X-CSRF-Token']=sign(secret,'csrf',session.nonce);}}
    else headers.Authorization='Bearer '+secret;
    if(body!==undefined)headers['Content-Type']='application/json';
    let response;
    try{if(signal?.aborted)throw unavailable();response=await fetchImpl(BASE+'/api/piria-checkout'+path,{method,redirect:'error',signal:signal?AbortSignal.any([signal,AbortSignal.timeout(15000)]):AbortSignal.timeout(15000),headers,...(body!==undefined?{body:JSON.stringify(body)}:{})});
      if(!/^application\/json/i.test(response.headers.get('content-type')||''))throw unavailable();
      const parts=[];let bytes=0;for await(const part of response.body){bytes+=part.length;if(bytes>196608)throw unavailable();parts.push(Buffer.from(part));}
      const data=JSON.parse(Buffer.concat(parts).toString('utf8'));
      if(!response.ok){if(data.error==='CHECKOUT_NO_AVAILABILITY')throw error('SERRA_NO_AVAILABILITY','Não encontramos acomodação para estas datas e hóspedes. Experimente outra data.',409);throw unavailable();}
      if(!plain(data))throw unavailable();return data;
    }catch(e){if(e?.code?.startsWith('SERRA_'))throw e;throw unavailable();}
  }
  async function readiness(signal){
    const before=await snapshot();if(!before)throw unavailable();
    const data=await upstream('/readiness',{signal});
    if(data.provider!=='artax'||!['technical_only','commercial'].includes(data.mode)||typeof data.canBook!=='boolean'||!['commercialRoomCount','commercialRateplanCount'].every(k=>Number.isSafeInteger(data[k])&&data[k]>=0&&data[k]<=1000)||!Number.isSafeInteger(data.checkedAt)||Math.abs(data.checkedAt-now())>300000)throw unavailable();
    const after=await snapshot();if(!after||after.binding!==before.binding)throw unavailable();
    const enabled=env.PIRIA_SERRA_INLINE_CHECKOUT_ENABLED==='true'&&after.tenant.externalCheckout.bookingEnabled===true&&data.mode==='commercial'&&data.canBook===true&&data.commercialRoomCount>0&&data.commercialRateplanCount>0;
    return {current:after,view:descriptor(after,enabled,enabled?'ready':data.commercialRoomCount===0?'awaiting_catalogue':'awaiting_commercial_validation')};
  }
  const seal=claims=>{const encoded=Buffer.from(JSON.stringify(claims)).toString('base64url');return encoded+'.'+sign(secret,'inline',encoded);};
  function unseal(token,audience){
    if(typeof token!=='string'||token.length>6000)throw invalid();const [encoded,signature,...extra]=token.split('.');
    if(extra.length||!same(signature,sign(secret,'inline',encoded)))throw invalid();
    let value;try{value=JSON.parse(Buffer.from(encoded,'base64url'));}catch{throw invalid();}
    if(value?.aud!==audience||value.businessId!==SERRA_BUSINESS||!validId(value.nonce)||!Number.isSafeInteger(value.expiresAt)||value.expiresAt<=now()||value.expiresAt>now()+1800000)throw error('SERRA_SESSION_EXPIRED','Esta consulta expirou. Consulte as datas novamente.',409);
    return value;
  }
  async function freshClaims(token,aud){const claims=unseal(token,aud),current=await snapshot();if(!current||claims.binding!==current.binding)throw unavailable();return {claims,current};}
  async function preview(stay,signal){
    const data=await upstream('/availability',{method:'POST',body:{stay},signal});
    if(data.testOnly!==false||JSON.stringify(data.stay)!==JSON.stringify(stay)||!Number.isSafeInteger(data.checkedAt)||!Number.isSafeInteger(data.expiresAt)||data.checkedAt>now()+1000||data.checkedAt<now()-300000||data.expiresAt<=now()||data.expiresAt>data.checkedAt+60000)throw unavailable();
    return {offer:offerView(data.offer),checkedAt:data.checkedAt,expiresAt:data.expiresAt};
  }
  function flowView(data,claims){
    if(data.id!==claims.flowId||!states.has(data.state)||JSON.stringify(data.stay)!==JSON.stringify(claims.stay)||hash(offerView(data.offer))!==claims.offerHash||!text(data.reference,100)||data.testOnly===true)throw unavailable();
    const qr=typeof data.qrImage==='string'&&/^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(data.qrImage)&&data.qrImage.length<=150000?data.qrImage:null;
    const pix=typeof data.pix==='string'&&data.pix.length>=30&&data.pix.length<=2000&&!/[\u0000-\u001f\u007f]/.test(data.pix)?data.pix:null;
    return {businessId:SERRA_BUSINESS,id:data.id,state:data.state,reference:text(data.reference,100),stay:claims.stay,offer:offerView(data.offer),pmsBookingId:typeof data.pmsBookingId==='string'||Number.isSafeInteger(data.pmsBookingId)?String(data.pmsBookingId).slice(0,100):null,paymentReceived:data.gatewayStatus===2&&typeof data.observedAt==='string'&&Number.isFinite(Date.parse(data.observedAt)),pix:pix&&qr?pix:null,qrImage:pix&&qr?qr:null,pixExpiresAt:typeof data.pixExpiresAt==='string'?data.pixExpiresAt:null};
  }
  return {
    handles:id=>id===SERRA_BUSINESS,
    async describe(ids){if(!ids.includes(SERRA_BUSINESS))return[];const current=await snapshot();if(!current)return[];if(env.PIRIA_SERRA_INLINE_CHECKOUT_ENABLED==='true'&&current.tenant.externalCheckout.bookingEnabled===true){try{return[(await readiness()).view];}catch{}}return[descriptor(current,false,current.tenant.externalCheckout.bookingEnabled===true?'awaiting_commercial_validation':'awaiting_catalogue')];},
    async status(id){if(id!==SERRA_BUSINESS)throw invalid();return (await readiness()).view;},
    async request(raw,{signal=AbortSignal.timeout(22000)}={}){
      const call=(path,options)=>upstream(path,{...options,signal});
      if(!plain(raw)||raw.businessId!==SERRA_BUSINESS||!['quote','start','reserve','pix','status'].includes(raw.action))throw invalid();
      const fields={quote:['businessId','action','stay'],start:['businessId','action','quoteToken'],reserve:['businessId','action','sessionToken','guest','acceptedTerms'],pix:['businessId','action','sessionToken','confirmPayment'],status:['businessId','action','sessionToken']}[raw.action];
      if(Object.keys(raw).some(k=>!fields.includes(k))||fields.some(k=>!Object.hasOwn(raw,k)))throw invalid();
      if(raw.action==='status'){
        const {claims}=await freshClaims(raw.sessionToken,'session');if(!validId(claims.flowId))throw invalid();return flowView(await call('/flow/'+claims.flowId,{session:claims}),claims);
      }
      const {current,view}=await readiness(signal);if(!view.bookingEnabled)throw pending();
      if(raw.action==='quote'){
        const stay=validateTenantPmsStay(raw.stay,now()),quote=await preview(stay,signal);
        const after=await snapshot();if(!after||after.binding!==current.binding)throw unavailable();
        return {businessId:SERRA_BUSINESS,stay,offer:quote.offer,checkedAt:new Date(quote.checkedAt).toISOString(),expiresAt:new Date(quote.expiresAt).toISOString(),quoteToken:seal({aud:'quote',businessId:SERRA_BUSINESS,binding:current.binding,nonce:randomUUID(),stay,offerHash:hash(quote.offer),expiresAt:quote.expiresAt})};
      }
      if(raw.action==='start'){
        const {claims}=await freshClaims(raw.quoteToken,'quote');
        const fresh=await preview(claims.stay,signal);if(hash(fresh.offer)!==claims.offerHash)throw error('SERRA_PRICE_CHANGED','As condições mudaram. Consulte novamente antes de continuar.',409);
        const at=now(),encoded=Buffer.from(JSON.stringify({v:1,nonce:claims.nonce,aud:'serra-piria',stay:claims.stay,issuedAt:at,expiresAt:at+300000})).toString('base64url');
        const session={...claims,aud:'session',expiresAt:at+1800000};
        const started=await call('/start',{method:'POST',body:{ticket:encoded+'.'+sign(secret,'ticket',encoded)},session});
        if(!validId(started.id))throw unavailable();session.flowId=started.id;
        return {...flowView(await call('/flow/'+session.flowId,{session}),session),sessionToken:seal(session)};
      }
      const {claims}=await freshClaims(raw.sessionToken,'session');if(!validId(claims.flowId))throw invalid();
      let body={};
      if(raw.action==='reserve'){
        if(raw.acceptedTerms!==true||!validGuest(raw.guest))throw invalid();
        body={guest:raw.guest};
      }else if(raw.confirmPayment!==true)throw invalid();
      const before=flowView(await call('/flow/'+claims.flowId,{session:claims}),claims);
      if((raw.action==='reserve'&&before.state!=='quoted')||(raw.action==='pix'&&before.state!=='booking_registered'))return before;
      const still=await snapshot();if(!still||still.binding!==claims.binding)throw unavailable();
      // Provider enforces atomic idempotency, rechecks Artax and validates Cielo.
      return flowView(await call('/flow/'+claims.flowId+'/'+raw.action,{method:'POST',body,session:claims}),claims);
    }
  };
}
