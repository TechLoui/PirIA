import test from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import sharp from 'sharp';
import {createMemoryRepository} from '../src/nagabot/repository.js';
import {createVault} from '../src/nagabot/vault.js';
import {createTenantPublicationService} from '../src/nagabot/tenant-publication.js';
import {createTenantMediaService,processTenantMediaImage} from '../src/nagabot/tenant-media.js';
import {createMemoryTenantMediaStorage} from '../src/nagabot/adapters/tenant-media-storage.js';
import {createPartnerManagementService,partnerPhoneId,partnerPhone} from '../src/nagabot/partner-management.js';
import {createPartnerMetricsService} from '../src/nagabot/partner-metrics.js';
import {normalizeBusiness} from '../src/nagabot/catalogue.js';

import {createPartnerEnrollment} from '../src/nagabot/partner-enrollment.js';
import {createClientRegistrationService} from '../src/nagabot/client-registration.js';

test('partner invitation is requested sparingly, shared by the manager and attributed on incoming signup only',async()=>{
 const f=await fixture();
 await f.receive('/relatorio');assert.match(f.sent.at(-1).text,/Conhece outro empresário/);
 await f.receive('/relatorio');assert.doesNotMatch(f.sent.at(-1).text,/Conhece outro empresário/);
 await f.receive('/indicar parar');f.clock('2027-03-10T14:00:00Z');await f.receive('/relatorio');assert.doesNotMatch(f.sent.at(-1).text,/Conhece outro empresário/);
 await f.receive('Quero indicar um empresário');
 const url=new URL(f.sent.at(-1).text.trim().split('\n').at(-1)),text=url.searchParams.get('text');
 assert.match(text,/^Quero ser parceiro REF-[a-f0-9]{24}$/);
 assert.ok(!url.href.includes(phone));assert.equal((await f.repository.listCrmProspects()).length,0);
 const signups=[],enroll=createPartnerEnrollment({repository:f.repository,vault:f.vault,enabled:true,now:f.now,actorUid:'admin',
 registrations:createClientRegistrationService({repository:f.repository,vault:f.vault,now:f.now,publicUrl:'https://piritur.com.br'}),
 whatsapp:{sendText:async p=>signups.push(p)}});
 const join=async(p,prefix)=>{
  await enroll.receive({id:prefix+'1',phone:p,text});
  assert.match(signups.at(-1).text,/15 dias/);
  await enroll.receive({id:prefix+'2',phone:p,text:'Loja '+prefix});
  assert.match(signups.at(-1).text,/formulário seguro/);
  return (await f.repository.listCrmProspects()).find(r=>r.phone===p);
 };
 const newOwner=await join('5562999990022','Teste');
 assert.equal(newOwner.source,'partner_referral');assert.equal(newOwner.sourceKey,'vagafogo');assert.match(newOwner.notes,/Indicação de Vagafogo/);
 assert.equal((await join(phone,'Proprio')).sourceKey,'');
 f.clock('2027-06-20T14:00:00Z');assert.equal((await join('5562999990033','Expirado')).sourceKey,'');
 assert.ok(f.sent.every(row=>row.phone===phone));
});

const phone='556291150376',tid='vagafogo',bid='tenant-'+tid;
const crm=id=>({id,tenantId:id,personType:'pj',stage:'active',partnerStatus:'active',isFeatured:false,paymentMethod:'not_defined',legalName:'',contactName:'',email:'',phone:'',nextContactDate:'',notes:'',sealedDocument:null,documentVersion:'',documentMasked:''});
async function fixture(){
 const repository=createMemoryRepository(),storage=createMemoryTenantMediaStorage(),sent=[];let time=Date.parse('2026-12-10T15:00:00Z'),processed=0,invalidations=0,sequence=0;
 const now=()=>time,vault=createVault({masterKey:randomBytes(32)});
 await repository.putUser('admin',{uid:'admin',status:'active',platformRole:'superadmin',memberships:{}});
 await repository.putUser('owner',{uid:'owner',status:'active',memberships:{vagafogo:'admin'}});
 for(const id of [tid,'other']){
  const p={businessName:id==='vagafogo'?'Vagafogo':'Outra Empresa',businessCategory:'passeios',summary:'Experiências de natureza em Pirenópolis.',address:'Centro, Pirenópolis GO',website:'https://vagafogo.com.br/',instagram:'',phone:'',whatsapp:'',mapsUrl:'',location:null,reservationUrl:'https://vagafogo.com.br/reservar',photos:[],serviceNotes:'Regras privadas preservadas.',status:'published',version:'profile1'};
  await repository.createTenant({id,name:p.businessName,status:'active',mode:'experiencias',catalogueBusinessId:'tenant-'+id,businessProfile:p,modules:{checkout:true},externalCheckout:{provider:'vagafogo',enabled:true,version:'connection1'}});
  const b=normalizeBusiness({id:'tenant-'+id,tenantId:id,name:p.businessName,category:'passeios',summary:p.summary,website:p.website,sources:[{url:p.website,title:'Site',checkedAt:'2026-12-10'}],verifiedAt:'2026-12-10',publicationStatus:'published'},'tenant-'+id);
  await repository.putBusiness(b.id,{...b,profileVersion:'profile1'});await repository.putTenantCrm(id,crm(id));
 }
 const metrics=createPartnerMetricsService({repository,now}),publication=createTenantPublicationService({repository,now,publicUrl:'https://piritur.com.br/painel/'}),whatsapp={status:()=>({configured:true,status:'connected'}),sendText:async p=>{sent.push(p);return{accepted:true,messageId:'sent'+sent.length};}};
 const service=createPartnerManagementService({repository,vault,publication,storage,whatsapp,metrics,enabled:true,now,catalogue:{invalidate:()=>invalidations++},publicChat:{invalidate:()=>invalidations++},processImage:async raw=>{processed++;return processTenantMediaImage(raw);}});
 const saved=await service.saveAdmin('admin',{phone:'+55 62 9115-0376',tenantId:tid,name:'Responsável Vagafogo',active:true,weeklyEnabled:true});
 return{repository,service,storage,metrics,vault,sent,now,clock:v=>{time=Date.parse(v);},manager:()=>repository.getPartnerManager(saved.manager.id),processed:()=>processed,invalidations:()=>invalidations,
  receive:(text,patch={})=>service.receive({id:'message'+(++sequence),jid:phone+'@s.whatsapp.net',phone,text,...patch})};
}
test('only a scoped active registered phone can edit; saving access never sends a message or reveals secrets',async()=>{
 const f=await fixture();assert.equal(f.sent.length,0);assert.equal(partnerPhone('+55 62 9115-0376'),phone);
 const list=await f.service.listAdmin('admin');assert.equal(list.managers.length,1);assert.equal(list.managers[0].sealedPhone,undefined);assert.equal(list.managers[0].phone,undefined);assert.equal(list.managers[0].verifiedAt,null);
 await assert.rejects(f.service.listAdmin('owner'),{code:'superadmin_required'});
 assert.equal((await f.receive('/empresa',{phone:'5562999999999'})).handled,false);assert.equal(f.sent.length,0);
 await assert.rejects(f.service.saveAdmin('admin',{phone,tenantId:'other',name:'Outro',active:true,weeklyEnabled:true}));
 assert.equal((await f.repository.getTenant('other')).businessProfile.version,'profile1');
});
test('the first WhatsApp update preserves existing public visitor information',async()=>{
 const f=await fixture();await f.repository.updateTenant(tid,t=>({...t,businessProfile:{...t.businessProfile,visitorInfo:'Trilha interpretativa e brunch artesanal.'}}));await f.receive('horários: Das 9h às 17h.');await f.receive('CONFIRMAR');
 assert.match((await f.repository.getBusiness(bid)).visitorInfo,/Trilha interpretativa e brunch artesanal/);assert.match((await f.repository.getBusiness(bid)).visitorInfo,/Das 9h às 17h/);
});
test('ordinary conversation never feeds the company, and menu, preview and confirmation publish one shared revision',async()=>{
 const f=await fixture();await f.receive('/empresa');await f.receive('1');await f.receive('Segunda a sábado, das 09h às 17h.');
 assert.match(f.sent.at(-1).text,/Prévia/);assert.equal((await f.repository.getBusiness(bid)).visitorInfo,undefined);
 const before=await f.repository.getTenant(tid);await f.receive('CONFIRMAR',{id:'confirmation1'});const after=await f.repository.getTenant(tid),business=await f.repository.getBusiness(bid);
 assert.match(business.visitorInfo,/09h às 17h/);assert.equal(business.profileVersion,after.businessProfile.version);assert.notEqual(after.businessProfile.version,'profile1');assert.equal(after.businessProfile.status,'published');assert.deepEqual(after.externalCheckout,before.externalCheckout);assert.equal(after.businessProfile.serviceNotes,before.businessProfile.serviceNotes);assert.equal(f.invalidations(),2);
 const count=f.sent.length;assert.equal((await f.receive('CONFIRMAR',{id:'confirmation1'})).duplicate,true);assert.equal(f.sent.length,count);assert.equal((await f.repository.getTenant('other')).businessProfile.version,'profile1');
 await f.receive('/sair');assert.equal((await f.receive('1')).handled,false);assert.equal((await f.receive('Qual cachoeira conhecer?')).handled,false);
});
test('a later panel draft or another manager revision cannot be overwritten by a stale confirmation',async()=>{
 const f=await fixture();await f.receive('cardápio: Pães, queijos e frutas.');await f.repository.updateTenant(tid,t=>({...t,businessProfile:{...t.businessProfile,status:'draft',version:'panel-edit'}}));await f.receive('confirmar');assert.equal((await f.repository.getTenant(tid)).businessProfile.version,'panel-edit');assert.equal((await f.repository.getBusiness(bid)).visitorInfo,undefined);assert.match(f.sent.at(-1).text,/revisão|mudou/);
});
test('cancel and expiry discard the pending update without changing the published profile',async()=>{
 const f=await fixture();await f.receive('novidade: Evento especial.');await f.receive('/cancelar');await f.receive('confirmar');assert.equal((await f.repository.getTenant(tid)).businessProfile.version,'profile1');
 await f.receive('horários: Até 18h.');f.clock('2026-12-10T16:00:00Z');await f.receive('confirmar');assert.match(f.sent.at(-1).text,/expirou/);assert.equal((await f.repository.getTenant(tid)).businessProfile.version,'profile1');
});
test('a photo is processed once, stays private in the preview, and becomes public only after explicit confirmation',async()=>{
 const f=await fixture(),bytes=await sharp({create:{width:4,height:4,channels:3,background:'#438545'}}).png().toBuffer();let downloads=0;const media={kind:'image',mime:'image/png',load:async()=>{downloads++;return bytes;}};
 const event={id:'photo1',media};await f.receive('Trilha da Vagafogo',event);assert.equal(downloads,1);assert.equal(f.processed(),1);assert.equal((await f.repository.getTenant(tid)).mediaFiles,undefined);assert.equal((await f.repository.getBusiness(bid)).photos.length,0);
 await f.receive('Trilha da Vagafogo',event);assert.equal(downloads,1);await f.receive('confirmar');const t=await f.repository.getTenant(tid),b=await f.repository.getBusiness(bid);assert.equal(t.mediaFiles.length,1);assert.equal(b.photos.length,1);assert.equal(b.photos[0].displayAllowed,true);assert.ok(t.mediaFiles[0].rightsConfirmedAt);
 const gallery=createTenantMediaService({repository:f.repository,storage:f.storage,publicUrl:'https://piritur.com.br/painel/'});assert.ok((await gallery.publicContent(tid,t.mediaFiles[0].id)).bytes.length>0);
 await f.receive('/removerfoto 1');assert.equal((await f.repository.getBusiness(bid)).photos.length,1);await f.receive('confirmar');assert.equal((await f.repository.getBusiness(bid)).photos.length,0);await assert.rejects(gallery.publicContent(tid,t.mediaFiles[0].id),{code:'tenant_media_not_found'});
});
test('unknown numbers, unsupported media and conversation-mode images never trigger a media download',async()=>{
 const f=await fixture();let downloads=0;const media={kind:'image',mime:'image/png',load:async()=>{downloads++;throw Error('never');}};
 await f.receive('',{phone:'5562999999999',media});await f.receive('',{media:{kind:'unsupported'}});await f.receive('/sair');assert.equal((await f.receive('',{media})).handled,false);assert.equal(downloads,0);assert.equal((await f.repository.getBusiness(bid)).photos.length,0);
});
test('revocation while a photo downloads cannot attach or publish it',async()=>{
 const f=await fixture(),bytes=await sharp({create:{width:4,height:4,channels:3,background:'#438545'}}).png().toBuffer();
 await f.receive('',{media:{kind:'image',mime:'image/png',load:async()=>{const m=await f.manager();await f.service.updateAdmin('admin',m.id,{active:false,weeklyEnabled:false,expectedVersion:m.version});return bytes;}}});
 assert.equal((await f.repository.getBusiness(bid)).photos.length,0);assert.equal((await f.manager()).active,false);assert.equal(f.sent.length,0);
});
test('metrics are deduplicated, partner-bound, anonymous and distinguish clicks from provider-side quotes',async()=>{
 const f=await fixture(),visit=randomBytes(16).toString('hex').replace(/(.{8})(.{4})(.{4})(.{4})(.{12})/,'$1-$2-$3-$4-$5');
 assert.equal(await f.metrics.recordPublic({businessId:bid,type:'profile_view',visit}),true);assert.equal(await f.metrics.recordPublic({businessId:bid,type:'profile_view',visit}),false);
 await f.metrics.recordPublic({businessId:bid,type:'checkout_click',visit});await f.metrics.recordServer({businessId:bid,type:'quote',requestId:'real-quote-1'});
 const d=await f.service.metrics('owner',tid,{from:'2026-12-10',to:'2026-12-10'});assert.equal(d.counts.profile_view,1);assert.equal(d.counts.checkout_click,1);assert.equal(d.counts.quote,1);assert.equal(d.counts.sales,undefined);assert.ok(!JSON.stringify(d).includes(visit));
 await assert.rejects(f.metrics.recordPublic({businessId:bid,type:'recommendation',visit}));await assert.rejects(f.service.metrics('owner','other',{from:'2026-12-10',to:'2026-12-10'}),{code:'tenant_access_denied'});
});
test('weekly report waits for first verified contact, uses Sao Paulo weeks, and is claimed only once across concurrent ticks',async()=>{
 const f=await fixture();f.clock('2026-12-14T12:00:00Z');assert.equal((await f.service.runDue()).sent,0);f.clock('2026-12-10T15:00:00Z');await f.receive('/empresa');f.clock('2026-12-14T11:59:00Z');assert.equal((await f.service.runDue()).sent,0);f.clock('2026-12-14T12:00:00Z');
 const before=f.sent.length,results=await Promise.all([f.service.runDue(),f.service.runDue()]);assert.equal(results.reduce((s,r)=>s+r.sent,0),1);assert.equal(f.sent.length,before+1);assert.match(f.sent.at(-1).text,/07\/12\/2026 a 13\/12\/2026/);assert.match(f.sent.at(-1).text,/Cliques e consultas não comprovam vendas/);assert.equal((await f.service.runDue()).sent,0);
});
test('a possibly delivered weekly report is never automatically sent twice',async()=>{
 const f=await fixture();await f.receive('/empresa');const original=f.sent.push.bind(f.sent);f.sent.push=message=>{original(message);throw Error('Unknown send acknowledgement');};f.clock('2026-12-14T12:00:00Z');await f.service.runDue();assert.equal((await f.service.runDue()).sent,0);assert.equal(f.sent.length,2);
});
