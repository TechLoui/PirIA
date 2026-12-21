import {resolveActor,requireTenantRole,failure} from './policy.js';
import {SERRA_API as BASE, SERRA_SITE, serraProfileSite} from './serra-site.js';
const unavailable=()=>failure('Não foi possível consultar a conexão do Serra do Juá.','SERRA_CONNECTION_UNAVAILABLE',503);
/** Read-only readiness of the property's own checkout; commercial sales stay disabled. */
export function createSerraConnectionService({repository,env=process.env,fetchImpl=fetch,now=Date.now}={}){
 return {async workspace(actor,tenantId){
  const user=await resolveActor(repository,actor),tenant=await repository.getTenant(tenantId);requireTenantRole(user,tenant);
  const business=await repository.getBusiness(tenant.catalogueBusinessId||'missing'),crm=await repository.getTenantCrm(tenantId),profile=tenant.businessProfile;
  if(tenant.status!=='active'||tenant.externalCheckout?.provider!=='serra_do_jua'||tenant.externalCheckout.enabled!==true||crm?.partnerStatus!=='active'||business?.id!=='tenant-'+tenantId||business.tenantId!==tenantId||business.publicationStatus!=='published'||business.profileVersion!==profile?.version||profile.status!=='published'||!serraProfileSite(profile.website)||!/serra do ju[aá]/i.test(profile.businessName))throw unavailable();
  const secret=env.PIRIA_SERRA_CHECKOUT_SECRET;if(typeof secret!=='string'||!/^[A-Za-z0-9_-]{48,128}$/.test(secret))throw unavailable();
  try{
   const response=await fetchImpl(BASE+'/api/piria-checkout/readiness',{method:'GET',redirect:'error',signal:AbortSignal.timeout(10000),headers:{Authorization:'Bearer '+secret,Accept:'application/json'}});
   if(!response.ok||!/^application\/json/i.test(response.headers.get('content-type')||''))throw unavailable();
   const chunks=[];let size=0;for await(const part of response.body){size+=part.length;if(size>8192)throw unavailable();chunks.push(Buffer.from(part));}const data=JSON.parse(Buffer.concat(chunks).toString('utf8'));
   if(data.provider!=='artax'||data.mode!=='technical_only'||data.canBook!==false||!['commercialRoomCount','commercialRateplanCount'].every(k=>Number.isSafeInteger(data[k])&&data[k]>=0&&data[k]<=1000)||!Number.isSafeInteger(data.checkedAt)||Math.abs(data.checkedAt-now())>300000)throw unavailable();
   const fresh=await repository.getTenant(tenantId),freshCrm=await repository.getTenantCrm(tenantId);if(fresh.status!=='active'||freshCrm?.partnerStatus!=='active'||fresh.externalCheckout?.version!==tenant.externalCheckout.version||fresh.businessProfile?.version!==profile.version)throw unavailable();
   return {tenantId,provider:'serra_do_jua',enabled:true,connected:true,bookingEnabled:false,state:data.commercialRoomCount===0?'awaiting_catalogue':'awaiting_commercial_validation',commercialRoomCount:data.commercialRoomCount,commercialRateplanCount:data.commercialRateplanCount,checkedAt:new Date(data.checkedAt).toISOString(),website:SERRA_SITE+'/',notice:'Conexão com o sistema da pousada verificada. Reservas comerciais aguardam o cadastro das acomodações e tarifas no Artax e a validação do checkout. A categoria de teste não é oferecida como hospedagem.'};
  }catch{throw unavailable();}
 }};
}
