import{createHmac,randomUUID}from'node:crypto';
import{validateTenantPmsStay}from'./tenant-pms.js';
const BASE='https://serra-do-ju-production.up.railway.app';
const fail=()=>Object.assign(Error('O checkout do Serra do Juá está indisponível. Tente novamente.'),{code:'SERRA_CHECKOUT_UNAVAILABLE',status:503});
const fold=x=>String(x||'').normalize('NFD').replace(/\p{M}/gu,'').toLowerCase();
const sameStay=(a,b)=>['arrival','departure','adults','kids'].every(k=>a[k]===b[k])&&JSON.stringify(a.ages)===JSON.stringify(b.ages);
export function serraReservationUrl(base,businessId,stay){const url=new URL('/piria/reservar/',base);url.searchParams.set('businessId',businessId);if(stay)for(const[k,v]of Object.entries(stay))url.searchParams.set(k,Array.isArray(v)?JSON.stringify(v):String(v));return url.href;}
export function createSerraCheckoutService({repository,env=process.env,publicUrl='https://piritur.com.br',fetchImpl=fetch,now=Date.now}={}){
 const secret=env.PIRIA_SERRA_CHECKOUT_SECRET,businessId=env.PIRIA_SERRA_BUSINESS_ID||'diretorio-pousada-serra-do-jua';
 const configured=env.PIRIA_SERRA_CHECKOUT_ENABLED==='true'&&typeof secret==='string'&&/^[A-Za-z0-9_-]{48,128}$/.test(secret)&&/^[A-Za-z0-9_-]{1,128}$/.test(businessId);
 const snapshot=async()=>{if(!configured)return null;const row=await repository.getBusiness(businessId);if(!row||row.id!==businessId||row.publicationStatus!=='published'||row.category!=='hospedagem'||!/serra do jua/.test(fold(row.name)))return null;return{id:businessId,name:row.name};};
 const descriptor=row=>({businessId:row.id,name:row.name,reservationUrl:serraReservationUrl(publicUrl,row.id),availabilityQueryAvailable:true,confirmationMode:'external_motor',trustedExternalCheckout:true,testOnly:true});
 const stayValue=raw=>{const stay=validateTenantPmsStay(raw,now());if(stay.adults!==1||stay.kids!==0)throw Object.assign(Error('O ensaio do Serra do Juá está disponível para 1 adulto, sem crianças.'),{code:'SERRA_CHECKOUT_TEST_PARTY',status:422});return stay;};
 return{
  businessIds:()=>configured?[businessId]:[],handles:id=>configured&&id===businessId,
  async describe(ids){if(!ids.includes(businessId))return[];const row=await snapshot();return row?[descriptor(row)]:[];},
  async getAvailability({businessId:id,signal,...raw}){
   if(id!==businessId)throw fail();const stay=stayValue(raw),before=await snapshot();if(!before)throw fail();
   const controller=new AbortController(),abort=()=>controller.abort(),timer=setTimeout(abort,12000);signal?.addEventListener('abort',abort,{once:true});
   try{
    if(signal?.aborted)throw fail();const response=await fetchImpl(BASE+'/api/piria-checkout/availability',{method:'POST',redirect:'error',signal:controller.signal,headers:{Authorization:'Bearer '+secret,'Content-Type':'application/json',Accept:'application/json'},body:JSON.stringify({stay})});
    if(!/^application\/json/i.test(response.headers.get('content-type')||''))throw fail();
    let size=0;const chunks=[];for await(const chunk of response.body){size+=chunk.length;if(size>32768)throw fail();chunks.push(Buffer.from(chunk));}
    const data=JSON.parse(Buffer.concat(chunks).toString('utf8')),offer=data.offer;
    if(response.status===409&&data.error==='CHECKOUT_NO_AVAILABILITY'){
     const after=await snapshot();if(!after||after.name!==before.name)throw fail();const at=now();
     return{...descriptor(after),provider:'artax',readOnly:true,currency:'BRL',...stay,nights:(Date.parse(stay.departure)-Date.parse(stay.arrival))/86400000,available:false,rates:[],totalOffers:0,checkedAt:new Date(at).toISOString(),expiresAt:new Date(at+60000).toISOString()};
    }
    if(!response.ok)throw fail();
    if(!data.testOnly||!sameStay(data.stay||{},stay)||!offer||offer.amountCents!==500||offer.currency!=='BRL'||!Number.isSafeInteger(offer.roomTypeId)||!Number.isSafeInteger(offer.rateplanId)||typeof offer.name!=='string'||!offer.name.trim()||offer.name.length>160||!Number.isSafeInteger(data.checkedAt)||!Number.isSafeInteger(data.expiresAt)||data.checkedAt>now()+1000||data.checkedAt<now()-300000||data.expiresAt<=now()||data.expiresAt>data.checkedAt+60000)throw fail();
    const after=await snapshot();if(!after||after.name!==before.name)throw fail();
    return{...descriptor(after),provider:'artax',readOnly:true,currency:'BRL',...stay,nights:(Date.parse(stay.departure)-Date.parse(stay.arrival))/86400000,available:true,rates:[{roomId:String(offer.roomTypeId),rateplanId:String(offer.rateplanId),roomName:offer.name.trim(),rateplanName:String(offer.rateplanName||'Teste').slice(0,160),totalCents:500,availableUnits:1,capacity:{adults:1,kids:0},cancellationPolicy:String(offer.cancellationPolicy||'').slice(0,500),prepaymentPolicy:'Teste técnico autorizado. Pix integral de R$ 5; não é uma estadia comercial.'}],totalOffers:1,checkedAt:new Date(data.checkedAt).toISOString(),expiresAt:new Date(data.expiresAt).toISOString()};
   }catch{throw fail();}finally{clearTimeout(timer);signal?.removeEventListener('abort',abort);controller.abort();}
  },
  async start({businessId:id,...raw}){
   if(id!==businessId||!await snapshot())throw fail();const stay=stayValue(raw),at=now(),value={v:1,nonce:randomUUID(),aud:'serra-piria',stay,issuedAt:at,expiresAt:at+300000};
   const encoded=Buffer.from(JSON.stringify(value)).toString('base64url'),signature=createHmac('sha256',secret).update('ticket|'+encoded).digest('base64url');
   return{url:BASE+'/reserva-piria.html#ticket='+encoded+'.'+signature,expiresAt:new Date(value.expiresAt).toISOString(),testOnly:true};
  },
 };
}
