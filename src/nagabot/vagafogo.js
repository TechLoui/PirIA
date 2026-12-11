import{randomUUID}from'node:crypto';
import{resolveActor,requireSuperadmin,requireTenantRole,failure}from'./policy.js';
const API='https://vagafogo-production.up.railway.app',SITE='https://vagafogo.com.br';
export function vagafogoExperienceIcon(value){
 try{if(typeof value!=='string'||value.length>500)return '';const url=new URL(value,SITE);return [API,SITE,'https://www.vagafogo.com.br'].includes(url.origin)&&!url.username&&!url.password&&!url.search&&!url.hash&&/^\/icons\/reservas\/[A-Za-z0-9_-]+\.(?:png|webp|jpe?g)$/.test(url.pathname)?url.href:'';}catch{return '';}
}
const plain=v=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.getPrototypeOf(v)===Object.prototype;
const validId=v=>typeof v==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(v)&&!['__proto__','prototype','constructor'].includes(v);
const text=(v,n=800)=>typeof v==='string'?v.trim().slice(0,n):'';
const bad=message=>failure(message,'EXPERIENCE_INPUT_INVALID',422);
const unavailable=()=>failure('Não foi possível consultar a Vagafogo agora. Tente novamente.','EXPERIENCE_UNAVAILABLE',503);
const cents=v=>{if(!/^\d{1,7}(?:\.\d{1,2})?$/.test(String(v)))throw unavailable();return Math.round(Number(v)*100);};
const localDate=now=>new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(now));
export function vagafogoCheckoutUrl(selection={},channel='piritur'){
 const u=new URL('/reservar',SITE);u.searchParams.set('utm_source',channel==='piria'?'piria':'piritur');u.searchParams.set('utm_medium','referral');u.searchParams.set('utm_campaign','experiencias');
 if(selection.offerId)u.searchParams.set(selection.offerType==='combo'?'combo':'pacote',selection.offerId);
 if(selection.date)u.searchParams.set('data',selection.date);if(selection.time)u.searchParams.set('horario',selection.time);
 if(selection.participants)u.searchParams.set('participantes',JSON.stringify(selection.participants));if(selection.ages&&Object.keys(selection.ages).length)u.searchParams.set('idades',JSON.stringify(selection.ages));
 return u.href;
}
export function createVagafogoService({repository,fetchImpl=fetch,now=Date.now}={}){
 let cache,pending;
 const binding=async businessId=>{
  if(typeof businessId!=='string'||!businessId.startsWith('tenant-')||!validId(businessId))return null;
  const b=await repository.getBusiness(businessId);if(!b||b.publicationStatus!=='published'||b.category!=='passeios'||!b.tenantId||businessId!=='tenant-'+b.tenantId)return null;
  const[t,c]=await Promise.all([repository.getTenant(b.tenantId),repository.getTenantCrm(b.tenantId)]);
  if(!t||t.status!=='active'||c?.partnerStatus!=='active'||t.catalogueBusinessId!==businessId||t.businessProfile?.status!=='published'||b.profileVersion!==t.businessProfile.version||t.externalCheckout?.provider!=='vagafogo'||t.externalCheckout.enabled!==true||!['https://vagafogo.com.br/','https://www.vagafogo.com.br/'].includes(t.businessProfile.website))return null;
  return{tenant:t,business:b,version:t.externalCheckout.version};
 };
 const descriptor=value=>({provider:'vagafogo',businessId:value.business.id,checkoutUrl:vagafogoCheckoutUrl(),catalogueAvailable:true,confirmationMode:'external_checkout'});
 async function read(path,signal){
  const controller=new AbortController(),abort=()=>controller.abort(),timer=setTimeout(abort,8500);signal?.addEventListener('abort',abort,{once:true});
  try{if(signal?.aborted)throw unavailable();const r=await fetchImpl(API+path,{redirect:'error',signal:controller.signal,headers:{Accept:'application/json'}});if(!r.ok||!/^application\/json/i.test(r.headers.get('content-type')||''))throw unavailable();let size=0;const chunks=[];for await(const chunk of r.body){size+=chunk.length;if(size>262144)throw unavailable();chunks.push(Buffer.from(chunk));}return JSON.parse(Buffer.concat(chunks).toString('utf8'));}catch{throw unavailable();}finally{clearTimeout(timer);signal?.removeEventListener('abort',abort);controller.abort();}
 }
 async function providerCatalogue(signal){
  if(cache&&cache.until>now())return structuredClone(cache.value);if(pending)return structuredClone(await pending);
  pending=(async()=>{const raw=await read('/atendimento/site/catalogo',signal);
   if(!plain(raw)||!Array.isArray(raw.tiposClientes)||raw.tiposClientes.length>20||!Array.isArray(raw.pacotes)||raw.pacotes.length>50||!Array.isArray(raw.combos)||raw.combos.length>50)throw unavailable();
   const types=raw.tiposClientes.map(t=>{if(!validId(t.id)||!text(t.nome,100))throw unavailable();return{id:t.id,name:text(t.nome,100),description:text(t.descricao,300),requiresAge:t.perguntarIdade===true,...(Number.isInteger(t.idadeMinima)?{minAge:t.idadeMinima}:{}),...(Number.isInteger(t.idadeMaxima)?{maxAge:t.idadeMaxima}:{})};});
   const offers=[...raw.pacotes.map(p=>({...p,kind:'package',packageIds:[p.id]})),...raw.combos.map(p=>({...p,kind:'combo',packageIds:p.pacoteIds}))].map(p=>{
    if(!validId(p.id)||!text(p.nome,160)||!Array.isArray(p.packageIds)||!p.packageIds.length||p.packageIds.length>3||p.packageIds.some(id=>!validId(id))||!plain(p.precosPorTipo))throw unavailable();
    const prices=Object.fromEntries(types.map(t=>[t.id,cents(p.precosPorTipo[t.id])]));
    return{id:p.id,type:p.kind,name:text(p.nome,160),description:text(p.descricao),iconUrl:vagafogoExperienceIcon(p.iconeUrl),emoji:text(p.emoji,16),packageIds:p.packageIds,prices,currency:'BRL',scheduleMode:p.modoHorario==='intervalo'?'interval':'times',times:(p.horarios||[]).filter(t=>/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(t)).slice(0,30),start:text(p.horarioInicio,5),end:text(p.horarioFim,5),notice:text(p.aviso),...(typeof p.aceitaPet==='boolean'?{petsAllowed:p.aceitaPet}:{}),checkoutUrl:vagafogoCheckoutUrl({offerId:p.id,offerType:p.kind})};
   });
   if(new Set(types.map(t=>t.id)).size!==types.length||new Set(offers.map(o=>o.id)).size!==offers.length||offers.some(o=>o.packageIds.some(id=>!raw.pacotes.some(p=>p.id===id))))throw unavailable();
   const value={types,offers,currency:'BRL',checkedAt:new Date(now()).toISOString(),expiresAt:new Date(now()+60000).toISOString()};cache={value,until:now()+60000};return value;
  })();try{return structuredClone(await pending);}finally{pending=null;}
 }
 const service={
  async describe(ids){const values=await Promise.all(ids.map(binding));return values.filter(Boolean).map(descriptor);},
  async decorate(payload){const descriptors=await service.describe(payload.businesses.filter(b=>b.isPartner===true&&b.category==='passeios').map(b=>b.id));return{...payload,businesses:payload.businesses.map(b=>{const d=descriptors.find(d=>d.businessId===b.id);return d?{...b,experienceBooking:d}:b;})};},
  async catalogue(businessId,{signal}={}){const before=await binding(businessId);if(!before)throw unavailable();const data=await providerCatalogue(signal),after=await binding(businessId);if(!after||after.version!==before.version)throw unavailable();return{...descriptor(after),name:after.business.name,...data};},
  async quote(raw,{signal}={}){
   if(!plain(raw)||Object.keys(raw).some(k=>!['businessId','offerId','offerType','date','time','participants','ages','channel'].includes(k)))throw bad('Confira a experiência e os participantes.');
   const data=await service.catalogue(raw.businessId,{signal}),offer=data.offers.find(o=>o.id===raw.offerId&&o.type===raw.offerType);
   if(!offer)throw bad('Escolha uma experiência do catálogo atual.');
   const date=raw.date;if(typeof date!=='string'||!/^20\d{2}-\d{2}-\d{2}$/.test(date)||!Number.isFinite(Date.parse(date))||new Date(date).toISOString().slice(0,10)!==date||date<localDate(now())||Date.parse(date)-now()>732*86400000)throw bad('Escolha uma data de visita válida.');
   if(!plain(raw.participants)||Object.keys(raw.participants).length>20||Object.keys(raw.participants).some(id=>!data.types.some(t=>t.id===id))||Object.values(raw.participants).some(n=>!Number.isInteger(n)||n<0||n>30))throw bad('Confira a quantidade de participantes.');
   const participants=Object.fromEntries(Object.entries(raw.participants).filter(([,n])=>n>0)),count=Object.values(participants).reduce((a,b)=>a+b,0),ages=raw.ages||{};
   if(count<1||count>30||!plain(ages)||Object.keys(ages).some(id=>!Object.hasOwn(participants,id)))throw bad('Informe de 1 a 30 participantes.');
   for(const t of data.types){const values=ages[t.id]||[];if(!Array.isArray(values)||values.length>30||values.some(v=>!Number.isInteger(v)||v<0||v>120||t.minAge!==undefined&&v<t.minAge||t.maxAge!==undefined&&v>t.maxAge)||(t.requiresAge?values.length!==(participants[t.id]||0):values.length>0&&values.length!==participants[t.id]))throw bad('Informe uma idade válida para cada participante da categoria '+t.name+'.');}
   if(raw.time!==undefined&&(typeof raw.time!=='string'||raw.time&&!/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(raw.time)))throw bad('Escolha um horário válido.');
   const agenda=await read('/atendimento/site/agenda?'+new URLSearchParams({mes:date.slice(0,7),pacotes:offer.packageIds.join(',')}),signal);
   if(!plain(agenda.dias)||!plain(agenda.vagas)||agenda.mes!==date.slice(0,7))throw unavailable();
   const slots=Object.fromEntries(offer.packageIds.map(id=>{const day=agenda.dias[date]?.[id],remaining=agenda.vagas[date]?.[id];if(day!==undefined&&(!Array.isArray(day)||!plain(remaining)))throw unavailable();return[id,(day||[]).filter(t=>{if(typeof t!=='string'||t!==''&&!/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(t))throw unavailable();const n=remaining?.[t];if(n!==null&&(!Number.isSafeInteger(n)||n<0))throw unavailable();return n===null||n>=count;})];}));
   const times=[...new Set(Object.values(slots).flat().filter(Boolean))],available=Object.values(slots).every(s=>s.length>0)&&(!raw.time||Object.values(slots).every(s=>s.includes('')||s.includes(raw.time)));
   const current=await binding(raw.businessId);if(!current)throw unavailable();const at=now(),totalCents=Object.entries(participants).reduce((sum,[id,n])=>sum+offer.prices[id]*n,0);
   return{businessId:raw.businessId,provider:'vagafogo',name:data.name,offer:{id:offer.id,type:offer.type,name:offer.name,iconUrl:offer.iconUrl,emoji:offer.emoji},date,time:raw.time||'',participants,ages,count,currency:'BRL',totalCents,available,times,checkedAt:new Date(at).toISOString(),expiresAt:new Date(at+30000).toISOString(),notice:'O checkout da Vagafogo confere novamente vagas, categorias e condições antes do pagamento.',...(available?{checkoutUrl:vagafogoCheckoutUrl({...raw,participants,ages},raw.channel)}:{})};
  },
  async workspace(actor,tenantId){const user=await resolveActor(repository,actor),tenant=await repository.getTenant(tenantId);requireTenantRole(user,tenant);const d=await binding('tenant-'+tenantId);return d?{connected:true,...await service.catalogue(d.business.id)}:{connected:false,provider:'vagafogo'};},
  async configure(actor,tenantId,raw){const user=await resolveActor(repository,actor);requireSuperadmin(user);if(!plain(raw)||raw.provider!=='vagafogo'||typeof raw.enabled!=='boolean'||Object.keys(raw).some(k=>!['provider','enabled'].includes(k)))throw bad('Confira a conexão do checkout.');
   const updated=await repository.updateTenant(tenantId,t=>{if(!t||t.mode!=='experiencias'||!['https://vagafogo.com.br/','https://www.vagafogo.com.br/'].includes(t.businessProfile?.website))throw bad('A conexão pertence ao Santuário Vagafogo.');return{...t,externalCheckout:{provider:'vagafogo',enabled:raw.enabled,version:randomUUID(),updatedAt:new Date(now()).toISOString(),updatedBy:user.uid}};});
   await repository.appendAudit({action:'tenant.external_checkout_configured',actorUid:user.uid,tenantId,provider:'vagafogo',enabled:raw.enabled,at:new Date(now()).toISOString()});return{provider:'vagafogo',enabled:updated.externalCheckout.enabled};
  }
 };return service;
}
