import {issueReferral, referralCommand, referralDue, referralPrompt} from './partner-referrals.js';
import {createHash,randomUUID} from 'node:crypto';
import {resolveActor,requireSuperadmin,requireTenantRole,failure} from './policy.js';
import {processTenantMediaImage,TENANT_MEDIA_LIMITS} from './tenant-media.js';
import {tenantMediaObjectPath,createUnavailableTenantMediaStorage} from './adapters/tenant-media-storage.js';
import {createPartnerMetricsService,partnerLocalDay,moveDay} from './partner-metrics.js';
import {normalizeOpeningCheck} from './opening-status.js';
import {commercialAccess} from './commercial-access.js';

const sha=s=>createHash('sha256').update(s).digest('hex');
export function partnerPhone(raw){if(typeof raw!=='string'||raw.length>32||/[^\d+().\s-]/.test(raw))throw failure('Informe o WhatsApp com DDD.','PARTNER_INPUT_INVALID');let n=raw.replace(/\D/g,'');if(n.length===10||n.length===11)n='55'+n;if(!/^55[1-9]\d\d{8,9}$/.test(n))throw failure('Informe um WhatsApp brasileiro com DDD.','PARTNER_INPUT_INVALID');return n;}
export const partnerPhoneId=raw=>sha('piritur-partner:'+partnerPhone(raw));
const context=id=>({tenantId:'platform',kind:'payments',provider:'partner-manager',environment:'production',version:id});
const clean=(v,max)=>typeof v==='string'?v.replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/g,'').trim().slice(0,max):'';
const fold=s=>s.normalize('NFD').replace(/\p{Diacritic}/gu,'').toLowerCase();
const publicUrl=t=>'https://piritur.com.br/explorar/?q='+encodeURIComponent(t.businessProfile.businessName);
const menu=t=>`${t.businessProfile.businessName} · gestão pelo WhatsApp\n\n1. Atualizar horários\n2. Atualizar cardápio\n3. Informações e novidades\n4. Fotos da empresa\n5. Ver minha ficha\n6. Meu relatório\n7. Resumo semanal\n8. Confirmação de abertura\n9. Indicar outro empresário\n0. Conversar sobre Piri\n\nVocê também pode escrever “horários: …”, “cardápio: …” ou enviar uma foto. As alterações aparecem em uma prévia antes da publicação.\n/sair volta à conversa; /cancelar descarta o rascunho.`;
const instructions={hours:'Envie os horários de funcionamento e os dias de abertura, em uma mensagem de até 1.000 caracteres.',menu:'Envie o cardápio em texto (até 2.000 caracteres). Preços de reservas e vagas continuam sendo consultados no checkout oficial.',notes:'Envie a informação ou novidade pública que deseja acrescentar (até 1.600 caracteres).'};
const label={hours:'Horários',menu:'Cardápio',notes:'Informações e novidades'};
const preview=s=>`Prévia da atualização\n\n${Object.entries(s.patch||{}).map(([k,v])=>k==='openingStatus'?'Funcionamento em '+v.day+':\n'+v.details:label[k]+':\n'+(v||'(remover informação)')).join('\n\n')}${s.photos?.length?'\n\nFotos novas: '+s.photos.length:''}${s.removePhotos?.length?'\n\nFotos a retirar da galeria: '+s.removePhotos.length:''}\n\nResponda CONFIRMAR para publicar na ficha do PiriTur e nas respostas da PirIA.${s.photos?.length?' Ao confirmar, você declara ter autorização para exibir essas fotos.':''}\n/cancelar descarta esta prévia.`;
const info=c=>[['hours','Horários'],['menu','Cardápio'],['notes','Informações e novidades']].filter(([k])=>c[k]).map(([k,l])=>l+'\n'+c[k]).join('\n\n');
const active=c=>{
 if(!c.manager?.active||c.tenant?.status!=='active'||c.crm?.partnerStatus!=='active')throw failure('Este número não tem acesso ativo a esta empresa.','PARTNER_ACCESS_DENIED',403);
};
function published(c){active(c);const t=c.tenant;if(t.businessProfile?.status!=='published'||t.catalogueBusinessId!==c.business?.id||c.business?.profileVersion!==t.businessProfile.version)throw failure('Há uma revisão da ficha em andamento. A equipe precisa concluí-la antes desta alteração.','PARTNER_PROFILE_CONFLICT',409);}

export function createPartnerManagementService({repository,vault,publication,catalogue,publicChat,storage=createUnavailableTenantMediaStorage(),whatsapp,metrics=createPartnerMetricsService({repository}),enabled=false,now=Date.now,processImage=processTenantMediaImage}={}){
 const at=()=>new Date(now()).toISOString(),queues=new Map(),pendingCounts=new Map();
 const admin=async actor=>{const u=await resolveActor(repository,actor);requireSuperadmin(u);return u;};
 const view=m=>({id:m.id,tenantId:m.tenantId,name:m.name,phoneMasked:m.phoneMasked,active:m.active,version:m.version,weeklyEnabled:m.weeklyEnabled,verifiedAt:m.verifiedAt||null,createdAt:m.createdAt,updatedAt:m.updatedAt,schedule:'Segundas-feiras às 09:00 · America/Sao_Paulo',openingCheck:normalizeOpeningCheck(m.openingCheck),openingCheckLastDate:m.openingCheckLastDate||'',openingPendingDate:m.openingPendingDate||''});
 const newState=c=>({tenantId:c.tenant.id,mode:'menu',patch:{},photos:[],removePhotos:[],baseVersion:c.tenant.businessProfile.version,revision:randomUUID(),expiresAt:new Date(now()+1800000).toISOString()});
 const finish=(c,eventId,reply,state,extra={})=>({result:{handled:true,reply,tenantId:c.tenant.id,...extra.result},state,manager:{...c.manager,verifiedAt:c.manager.verifiedAt||at(),lastSeenAt:at()},event:{id:eventId,phoneId:c.manager.id,tenantId:c.tenant.id,status:'done',at:at()},...Object.fromEntries(Object.entries(extra).filter(([k])=>k!=='result'))});
 async function cleanup(photos){for(const p of photos||[])try{await storage.remove({objectPath:p.objectPath,generation:p.generation});}catch{/* A private orphan is never published. */}}
 function transition(c,event,eventId){
  active(c);if(c.event)return{result:{handled:true,duplicate:true}};
  const raw=event.text.trim(),word=fold(raw),expired=c.state&&Date.parse(c.state.expiresAt)<=now(),state=c.state&&!expired?c.state:newState(c);
  if(referralCommand(word)||(word==='9'&&state.mode==='menu')){
   const mute=word==='/indicar parar', opt=word==='/indicar ativar';
   return finish(c,eventId,mute?'Tudo bem, não vou pedir novas indicações.':opt?'Lembrete de indicação reativado.':'',state,{
    manager:{...c.manager,verifiedAt:c.manager.verifiedAt||at(),lastSeenAt:at(),referralAskedAt:at(),referralMuted:mute||(!opt&&!!c.manager.referralMuted)},
    result:{invite:!mute&&!opt}
   });
  }
  const opening=normalizeOpeningCheck(c.manager.openingCheck),today=partnerLocalDay(now()),pending=c.manager.openingPendingDate===today;
  if(['8','/abertura'].includes(word))return finish(c,eventId,`Confirmação de abertura: ${opening.enabled?'ativada':'desativada'}.\nQuando ativada, pergunto se o funcionamento do dia segue normal. Horário atual: ${opening.time}, Brasília.\nEnvie /abertura ativar 08:00 para escolher o horário ou /abertura parar para interromper. Os dias podem ser definidos no painel.`,state);
  const openingCommand=/^\/abertura (ativar(?: ([0-2]\d:[0-5]\d))?|parar)$/.exec(word);
  if(openingCommand){const configured=normalizeOpeningCheck({...opening,enabled:openingCommand[1]!=='parar',time:openingCommand[2]||opening.time});return finish(c,eventId,configured.enabled?`Combinado. Nos dias configurados, vou perguntar sobre a abertura às ${configured.time}, horário de Brasília. Para parar, envie /abertura parar.`:'Confirmação de abertura desativada. Não enviarei novas perguntas de funcionamento.',state,{manager:{...c.manager,openingCheck:configured,openingPendingDate:'',verifiedAt:c.manager.verifiedAt||at(),lastSeenAt:at()}});}
  if(pending&&/^(?:normal|sim|sim normal|sim,? normal|funcionamento normal|fechado|fechada|hoje fechado)$/.test(word)&&!Object.keys(state.patch||{}).length&&!state.photos.length&&!state.removePhotos.length){
   published(c);const closed=/fechad/.test(word),openingStatus={day:today,status:closed?'closed':'normal',details:closed?'Fechado nesta data.':'Funcionamento habitual confirmado pelo responsável.',confirmedAt:at()};
   return transition({...c,state:{...newState(c),mode:'confirm',patch:{openingStatus}}},{text:'CONFIRMAR'},eventId);
  }
  if(pending&&!Object.keys(state.patch||{}).length&&/\b(?:hoje|horario|abrimos|funcionaremos|ate)\b/.test(word)&&/\d/.test(word)){
   published(c);if(raw.length>300)return finish(c,eventId,'Resuma o horário de hoje em até 300 caracteres.',state);const next={...newState(c),mode:'confirm',patch:{openingStatus:{day:today,status:'changed',details:raw,confirmedAt:at()}}};return finish(c,eventId,preview(next),next);
  }
  if(state.mode==='conversation'&&!/^\/(?:empresa|menu|fotos|ficha|relatorio|semanal|removerfoto|cancelar)(?:\s|$)/.test(word)&&!/^((?:atualizar\s+)?(?:horarios?|cardapio|informacao|novidades?))\s*:/.test(word))return{result:{handled:false},event:{id:eventId,phoneId:c.manager.id,tenantId:c.tenant.id,status:'done',at:at()}};
  if(expired)return finish(c,eventId,'Seu rascunho expirou sem ser publicado.\n\n'+menu(c.tenant),newState(c),{result:{discardPhotos:c.state.photos||[]}});
  if(['/sair','0','/piri'].includes(word))return finish(c,eventId,'Modo conversa. Para gerenciar sua empresa novamente, envie /empresa.',{...newState(c),mode:'conversation'},{result:{discardPhotos:state.photos}});
  if(['/cancelar','cancelar'].includes(word))return finish(c,eventId,'Rascunho descartado. A ficha publicada continua como estava.\n\n'+menu(c.tenant),newState(c),{result:{discardPhotos:state.photos}});
  if(word==='confirmar'||word==='/confirmar'){
   if(state.patch.openingStatus&&state.patch.openingStatus.day!==today)return finish(c,eventId,'Essa confirmação era de outra data e não foi publicada. Envie /empresa para começar uma atualização de hoje.',newState(c));
   if(!Object.keys(state.patch).length&&!state.photos.length&&!state.removePhotos.length)return finish(c,eventId,'Não há uma prévia para publicar.\n\n'+menu(c.tenant),state);
   published(c);if(c.tenant.businessProfile.version!==state.baseVersion)throw failure('A ficha mudou desde a prévia. Envie a alteração novamente para revisar a versão atual.','PARTNER_PROFILE_CONFLICT',409);
   const author='partner_'+c.manager.id,version=randomUUID(),timestamp=at(),content={...(c.tenant.partnerContent||{notes:c.tenant.businessProfile.visitorInfo||''}),...state.patch},added=state.photos.map(p=>({...p,status:'ready',rightsConfirmedAt:timestamp}));
   const photos=[...(c.tenant.businessProfile.photos||[]).filter(p=>!state.removePhotos.includes(p.url)),...added.map(p=>({url:p.url,sourceUrl:p.url,caption:p.caption,attribution:p.attribution}))];
   if(photos.length>TENANT_MEDIA_LIMITS.maxPhotos)throw failure('A galeria aceita até 12 fotos. Retire uma foto antes de acrescentar outra.','PARTNER_INPUT_INVALID');
   const profile={...c.tenant.businessProfile,visitorInfo:info(content),photos,status:'published',version,updatedAt:timestamp,updatedBy:author,publishedAt:timestamp,publishedBy:author,reviewedAt:timestamp,reviewedBy:author};
   const tenant={...c.tenant,businessProfile:profile,partnerContent:content,mediaFiles:[...(c.tenant.mediaFiles||[]),...added],updatedAt:timestamp};
   const business={...publication.buildReviewedBusiness(tenant,timestamp),createdAt:c.business.createdAt||timestamp,updatedBy:author};
   return finish(c,eventId,'Atualização publicada em '+c.tenant.businessProfile.businessName+'.\n'+(state.patch.openingStatus?'A confirmação de funcionamento vale somente para '+state.patch.openingStatus.day+'.':'A ficha do PiriTur e as próximas respostas da PirIA usam essa versão.')+'\n'+publicUrl(tenant),null,{tenant,business,...(state.patch.openingStatus?{manager:{...c.manager,openingPendingDate:'',verifiedAt:c.manager.verifiedAt||at(),lastSeenAt:at()}}:{}),result:{published:true}});
  }
  if(['5','/ficha','minha ficha'].includes(word))return finish(c,eventId,c.tenant.businessProfile.businessName+'\n\n'+c.tenant.businessProfile.summary+'\n\n'+(c.tenant.businessProfile.visitorInfo||'')+'\n\n'+publicUrl(c.tenant),state);
  if(['6','/relatorio','relatorio'].includes(word))return finish(c,eventId,'',state,{result:{reportRequested:true}});
  if(['7','/semanal'].includes(word))return finish(c,eventId,`Resumo semanal: ${c.manager.weeklyEnabled?'ativado':'desativado'}.\nSegundas-feiras às 09:00, horário de Brasília.\nEnvie /semanal ativar ou /semanal parar.`,state);
  if(['/semanal ativar','/semanal parar'].includes(word))return finish(c,eventId,word.endsWith('ativar')?'Resumo semanal ativado. Você receberá as interações registradas da semana anterior às segundas-feiras, às 09:00.':'Resumo semanal desativado. Envie /semanal ativar quando desejar.',state,{manager:{...c.manager,verifiedAt:c.manager.verifiedAt||at(),weeklyEnabled:word.endsWith('ativar'),weeklyEnabledAt:at(),lastSeenAt:at()}});
  if(['4','/fotos','fotos'].includes(word))return finish(c,eventId,'Envie uma foto comum JPEG, PNG ou WebP de até 8 MB, com uma legenda curta. Vídeos e fotos de visualização única não são aceitos.\n\n'+(c.tenant.businessProfile.photos||[]).map((p,i)=>`${i+1}. ${p.caption||'Foto da galeria'}`).join('\n')+'\n\nPara retirar uma imagem da exibição, envie /removerfoto N.',state);
  const removal=word.match(/^\/removerfoto ([1-9]\d?)$/);
  if(removal){published(c);const photo=c.tenant.businessProfile.photos[Number(removal[1])-1];if(!photo)return finish(c,eventId,'Não encontrei esse número de foto. Envie /fotos para ver a lista.',state);const next={...state,mode:'confirm',removePhotos:[...new Set([...state.removePhotos,photo.url])],revision:randomUUID()};return finish(c,eventId,preview(next),next);}
  const numeric={'1':'hours','2':'menu','3':'notes'},direct=raw.match(/^(?:atualizar\s+)?(hor[aá]rios?|card[aá]pio|informa[cç][aã]o|novidades?)\s*:\s*([\s\S]+)$/i);
  let field=direct?(/^hor/i.test(direct[1])?'hours':/^card/i.test(direct[1])?'menu':'notes'):state.mode==='edit'?state.field:null;
  if(numeric[word]||Object.keys(instructions).includes(word)){field=numeric[word]||word;published(c);return finish(c,eventId,instructions[field],{...state,mode:'edit',field});}
  if(field){published(c);if(c.tenant.businessProfile.version!==state.baseVersion)throw failure('A ficha mudou. Envie /cancelar e inicie a alteração novamente.','PARTNER_PROFILE_CONFLICT',409);const content=direct?direct[2].trim():raw,max=field==='hours'?1000:field==='menu'?2000:1600;if(!content||content.length>max)return finish(c,eventId,instructions[field],state);const next={...state,mode:'confirm',patch:{...state.patch,[field]:content},revision:randomUUID()};return finish(c,eventId,preview(next),next);}
  if(state.mode==='conversation'&&!/^\/(?:empresa|menu)/.test(word))return{result:{handled:false},event:{id:eventId,phoneId:c.manager.id,tenantId:c.tenant.id,status:'done',at:at()}};
  return finish(c,eventId,menu(c.tenant),{...state,mode:'menu'});
 }
 async function photo(event,id,eventId,expectedVersion){
  const gate=await repository.partnerManagerTransaction({id,eventId},c=>{
   active(c);if(c.manager.version!==expectedVersion)throw failure('O acesso mudou.','PARTNER_ACCESS_DENIED',403);if(c.event)return{result:{handled:true,duplicate:true}};published(c);
   if(c.state&&Date.parse(c.state.expiresAt)<=now())return finish(c,eventId,'O rascunho expirou. Envie /empresa para começar novamente.',newState(c),{result:{discardPhotos:c.state.photos||[]}});
   const state=c.state||newState(c),day=partnerLocalDay(now()),n=c.manager.photoDay===day?(c.manager.photoCount||0):0;
   if(state.mode==='conversation')return{result:{handled:false},event:{id:eventId,phoneId:id,tenantId:c.tenant.id,status:'done',at:at()}};
   if(n>=12||state.photos.length+c.tenant.businessProfile.photos.length-state.removePhotos.length>=12||(c.tenant.mediaFiles||[]).length>=200)return finish(c,eventId,'O limite de fotos foi alcançado. Envie /fotos para revisar a galeria ou procure a gestão.',state);
   return{result:{proceed:true,tenantId:c.tenant.id,name:c.tenant.businessProfile.businessName,stateRevision:state.revision,version:c.manager.version,baseVersion:c.tenant.businessProfile.version},state,manager:{...c.manager,photoDay:day,photoCount:n+1,verifiedAt:c.manager.verifiedAt||at()},event:{id:eventId,phoneId:id,tenantId:c.tenant.id,status:'processing',at:at()}};
  });
  if(!gate.proceed)return gate;
  let row;
  try{
   if(storage.configured!==true)throw Error('storage');const bytes=await event.media.load();
   if(!Buffer.isBuffer(bytes)||bytes.length>TENANT_MEDIA_LIMITS.maxBytes)throw Error('size');
   const processed=await processImage({base64:bytes.toString('base64'),mime:event.media.mime}),mediaId=randomUUID(),objectPath=tenantMediaObjectPath(gate.tenantId,mediaId),saved=await storage.put({objectPath,bytes:processed.bytes});
   row={id:mediaId,tenantId:gate.tenantId,objectPath,url:`https://piritur.com.br/painel/api/piria/media/${gate.tenantId}/${mediaId}`,caption:clean(event.text,240),attribution:'Foto enviada pelo responsável — '+gate.name,status:'ready',uploadedBy:'partner_'+id,uploadedAt:at(),rightsConfirmedAt:null,width:processed.width,height:processed.height,sizeBytes:processed.bytes.length,sha256:processed.sha256,generation:saved?.generation||''};
   return await repository.partnerManagerTransaction({id,eventId},c=>{
    published(c);if(c.manager.version!==gate.version||c.state?.revision!==gate.stateRevision||c.tenant.businessProfile.version!==gate.baseVersion||c.event?.status!=='processing')throw Error('changed');
    const next={...c.state,mode:'confirm',photos:[...c.state.photos,row],revision:randomUUID()};return finish(c,eventId,preview(next),next);
   });
  }catch{
   if(row)await cleanup([row]);
   return repository.partnerManagerTransaction({id,eventId},c=>finish(c,eventId,'Não foi possível preparar essa foto. Envie uma imagem comum JPEG, PNG ou WebP de até 8 MB. Nada foi publicado.',c.state));
  }
 }
 async function report(managerValue,{previousWeek=false}={}){
  const today=partnerLocalDay(now()),weekday=new Date(today+'T12:00:00Z').getUTCDay(),monday=moveDay(today,-((weekday+6)%7));
  const from=previousWeek?moveDay(monday,-7):moveDay(today,-6),to=previousWeek?moveDay(monday,-1):today,t=await repository.getTenant(managerValue.tenantId),data=await metrics.summary(managerValue.tenantId,{from,to}),c=data.counts;
  const text=`${t.businessProfile.businessName} · resumo ${previousWeek?'semanal':'dos últimos 7 dias'}\n${from.split('-').reverse().join('/')} a ${to.split('-').reverse().join('/')}\n\nInterações registradas:\n• Ficha aberta: ${c.profile_view}\n• Indicações na PirIA: ${c.recommendation}\n• Site: ${c.website_click}\n• Instagram: ${c.instagram_click}\n• WhatsApp: ${c.whatsapp_click}\n• Mapa: ${c.map_click}\n• Checkout: ${c.checkout_click}\n• Consultas de valores e vagas: ${c.quote}\n\nCliques e consultas não comprovam vendas. No site, cada sessão conta uma interação de cada tipo por dia.\n\nSua apresentação:\n${clean(t.businessProfile.summary,350)}\nFotos na galeria: ${t.businessProfile.photos?.length||0}\n${!t.partnerContent?.hours?'Dica: envie seus horários para completar a ficha.':!t.partnerContent?.menu?'Dica: envie o cardápio ou detalhes das experiências.':'Sua ficha tem horários e informações de atendimento.'}\n${publicUrl(t)}\n\nPara alterar a ficha, envie /empresa. Para parar o resumo, /semanal parar.`;
  return{...data,text,key:from};
 }
 const service={
  configured:enabled===true,
  async isAuthorizedPhone(phone){if(!enabled)return false;let m;try{m=await repository.getPartnerManager(partnerPhoneId(phone));}catch{return false;}if(!m?.active)return false;const[t,c]=await Promise.all([repository.getTenant(m.tenantId),repository.getTenantCrm(m.tenantId)]);return t?.status==='active'&&c?.partnerStatus==='active';},
  async listAdmin(actor){await admin(actor);return{managers:(await repository.listPartnerManagers()).map(view),channel:whatsapp?.status?.()||{configured:false,status:'not_configured'}};},
  async saveAdmin(actor,raw){const u=await admin(actor);if(!raw||typeof raw!=='object'||Object.keys(raw).some(k=>!['phone','tenantId','name','active','weeklyEnabled','expectedVersion','openingCheck'].includes(k))||typeof raw.active!=='boolean'||typeof raw.weeklyEnabled!=='boolean'||!clean(raw.name,120)||typeof raw.tenantId!=='string')throw failure('Confira o responsável e a empresa.','PARTNER_INPUT_INVALID');const phone=partnerPhone(raw.phone),id=partnerPhoneId(phone);const m=await repository.savePartnerManager({actorUid:u.uid,id,tenantId:raw.tenantId,build:old=>{if(old&&raw.expectedVersion!==old.version)throw failure('O acesso mudou. Atualize a lista antes de salvar.','PARTNER_VERSION_CHANGED',409);const openingCheck=normalizeOpeningCheck(raw.openingCheck??old?.openingCheck);return({...old,id,tenantId:raw.tenantId,name:clean(raw.name,120),active:raw.active,weeklyEnabled:raw.weeklyEnabled,weeklyEnabledAt:old?.weeklyEnabled===raw.weeklyEnabled?old.weeklyEnabledAt:at(),openingCheck,sealedPhone:vault.seal({phone},context(id)),phoneMasked:'+55 '+phone.slice(2,4)+' *****-'+phone.slice(-4),version:randomUUID(),verifiedAt:old?.active&&raw.active&&old.tenantId===raw.tenantId?old.verifiedAt||null:null,createdAt:old?.createdAt||at(),updatedAt:at(),updatedBy:u.uid});}});await repository.appendAudit({action:'partner.manager_saved',actorUid:u.uid,tenantId:m.tenantId,managerId:m.id,active:m.active,at:at()});return{manager:view(m)};},
  async updateAdmin(actor,id,raw){await admin(actor);if(!raw||Object.keys(raw).some(k=>!['active','weeklyEnabled','expectedVersion','openingCheck'].includes(k))||typeof raw.active!=='boolean'||typeof raw.weeklyEnabled!=='boolean')throw failure('Confira o acesso do responsável.','PARTNER_INPUT_INVALID');const m=await repository.getPartnerManager(id);if(!m)throw failure('Responsável não encontrado.','PARTNER_NOT_FOUND',404);if(raw.expectedVersion!==m.version)throw failure('O acesso mudou. Atualize a lista.','PARTNER_VERSION_CHANGED',409);const {phone}=vault.open(m.sealedPhone,context(id));return service.saveAdmin(actor,{phone,tenantId:m.tenantId,name:m.name,...raw});},
  async metrics(actor,tenantId,range){if(!range||Object.keys(range).some(k=>!['from','to'].includes(k)))throw failure('Confira o período.','PARTNER_INPUT_INVALID');const u=await resolveActor(repository,actor),t=await repository.getTenant(tenantId);requireTenantRole(u,t);return metrics.summary(tenantId,range);},
  async receive(event){
   if(!enabled||!event||typeof event.phone!=='string'||!/^55[1-9]\d\d{8,9}$/.test(event.phone)||typeof event.id!=='string'||!event.id||event.id.length>200||event.fromMe||event.jid?.endsWith('@g.us')||typeof event.text!=='string'||event.text.length>2000)return{handled:false};
   const id=partnerPhoneId(event.phone),registered=await repository.getPartnerManager(id);if(!registered?.active)return{handled:false};
   const previous=queues.get(id)||Promise.resolve();if(queues.size>=200&&!queues.has(id)||(pendingCounts.get(id)||0)>=6)return{handled:true};
   pendingCounts.set(id,(pendingCounts.get(id)||0)+1);
   const work=previous.catch(()=>{}).then(async()=>{
    const eventId=sha(id+'|'+event.id);let result;
    try{
     const bound=fn=>c=>{if(c.manager?.version!==registered.version)throw failure('O acesso mudou.','PARTNER_ACCESS_DENIED',403);return fn(c);};
     if(event.media?.kind==='image'&&typeof event.media.load==='function')result=await photo(event,id,eventId,registered.version);
     else if(event.media)result=await repository.partnerManagerTransaction({id,eventId},bound(c=>c.event?{result:{handled:true,duplicate:true}}:finish(c,eventId,'Envie uma foto comum JPEG, PNG ou WebP. Vídeos, documentos e fotos de visualização única não entram na galeria.',c.state||newState(c))));
     else result=await repository.partnerManagerTransaction({id,eventId},bound(c=>{
      const result=transition(c,event,eventId);
      if((result.result.reportRequested||(!result.result.duplicate&&result.result.handled&&/^\/(empresa|menu)$/.test(fold(event.text.trim()))&&result.state?.mode==='menu')||result.result.published&&result.tenant?.partnerContent?.openingStatus?.confirmedAt===c.tenant.partnerContent?.openingStatus?.confirmedAt)&&referralDue(c.manager,now())){
       result.manager.referralAskedAt=at();
       result.result.askReferral=true;
      }
      return result;
     }));
    }catch(e){if(e.code==='PARTNER_ACCESS_DENIED')return{handled:true};result={handled:true,reply:e.code==='PARTNER_PROFILE_CONFLICT'?e.message:'Não foi possível concluir essa atualização. Nada foi publicado por esta tentativa. Envie /empresa para conferir.'};}
    await cleanup(result.discardPhotos);
    if(result.published){catalogue?.invalidate?.();publicChat?.invalidate?.();try{await repository.appendAudit({action:'partner.profile_published',actorUid:'partner_'+id,tenantId:result.tenantId,at:at()});}catch{/* Publication is already persisted and is not repeated. */}}
    if(result.reportRequested){const fresh=await repository.getPartnerManager(id);result.reply=(await report(fresh)).text;}
    const fresh=await repository.getPartnerManager(id);if(!fresh?.active||fresh.version!==registered.version)return{handled:true};
    if(result.askReferral)result.reply+='\n\n'+referralPrompt;
    if(result.invite){
     try{result.reply=await issueReferral(repository,fresh,now());}
     catch{result.reply='Não consegui gerar o convite agora. Tente /indicar novamente em alguns minutos.';}
    }
    if(result.reply&&!result.duplicate)await whatsapp.sendText({phone:event.phone,text:result.reply,idempotencyKey:'partner-reply-'+eventId});
    return{handled:result.handled!==false,duplicate:result.duplicate===true};
   });queues.set(id,work);try{return await work;}finally{pendingCounts.set(id,(pendingCounts.get(id)||1)-1);if(!pendingCounts.get(id))pendingCounts.delete(id);if(queues.get(id)===work)queues.delete(id);}
  },
  async runOpeningChecks(){
   if(!enabled||whatsapp?.status?.().status!=='connected'||typeof repository.listPublicCommercialAccess!=='function')return{sent:0};
   const today=partnerLocalDay(now()),weekday=new Date(today+'T12:00:00Z').getUTCDay(),time=new Intl.DateTimeFormat('en-GB',{timeZone:'America/Sao_Paulo',hour:'2-digit',minute:'2-digit',hour12:false}).format(new Date(now())),minutes=value=>Number(value.slice(0,2))*60+Number(value.slice(3));
   const permitted=new Set((await repository.listPublicCommercialAccess()).filter(row=>commercialAccess(row,now()).visibleUntil).map(row=>row.tenantId));let sent=0;
   for(const manager of await repository.listPartnerManagers()){
    const setting=normalizeOpeningCheck(manager.openingCheck);if(!manager.active||!manager.verifiedAt||!setting.enabled||!permitted.has(manager.tenantId)||!setting.days.includes(weekday)||minutes(time)<minutes(setting.time)||minutes(time)-minutes(setting.time)>=30)continue;
    try{
     const claim=await repository.partnerManagerTransaction({id:manager.id},c=>{
      const current=normalizeOpeningCheck(c.manager.openingCheck),draft=c.state&&(Object.keys(c.state.patch||{}).length||c.state.photos?.length||c.state.removePhotos?.length||c.state.mode==='edit');
      if(!c.manager.active||!c.manager.verifiedAt||c.manager.version!==manager.version||!current.enabled||c.manager.openingCheckLastDate===today||draft)return{result:{reserved:false}};
      return{result:{reserved:true},manager:{...c.manager,openingCheckLastDate:today,openingPendingDate:today,openingAskedAt:at()}};
     });if(!claim.reserved)continue;
     const fresh=await repository.getPartnerManager(manager.id);if(!fresh?.active||!fresh.openingCheck?.enabled||fresh.version!==manager.version||fresh.openingPendingDate!==today||whatsapp.status().status!=='connected')continue;
     const {phone}=vault.open(fresh.sealedPhone,context(fresh.id));
     await whatsapp.sendText({phone,text:`Bom dia! O funcionamento de ${await repository.getTenant(manager.tenantId).then(t=>t.businessProfile.businessName)} segue normal hoje (${today})?\n\nResponda NORMAL para confirmar a rotina, FECHADO se não abrirá ou envie o horário de hoje. A confirmação vale só para esta data.\n/abertura parar interrompe estas perguntas.`,idempotencyKey:'partner-opening-'+sha(manager.id+'|'+today)});sent++;
    }catch{/* A reserved or uncertain send is not replayed after reconnect. */}
   }return{sent};
  },
  async runDue(){
   if(!enabled||whatsapp?.status?.().status!=='connected')return{sent:0};
   const today=partnerLocalDay(now()),weekday=new Date(today+'T12:00:00Z').getUTCDay(),monday=moveDay(today,-((weekday+6)%7)),time=new Intl.DateTimeFormat('en-GB',{timeZone:'America/Sao_Paulo',hour:'2-digit',minute:'2-digit',hour12:false}).format(new Date(now()));let sent=0;
   if(today===monday&&time<'09:00')return{sent};
   for(const m of await repository.listPartnerManagers())if(m.active&&m.weeklyEnabled&&m.verifiedAt&&partnerLocalDay(Date.parse(m.verifiedAt))<=monday&&partnerLocalDay(Date.parse(m.weeklyEnabledAt))<=monday){
    try{const data=await report(m,{previousWeek:true}),claimed=await repository.claimPartnerReport({phoneId:m.id,key:data.key,version:m.version,text:data.text,period:{from:data.from,to:data.to},at:at()});if(!claimed.reserved)continue;
     try{const fresh=await repository.getPartnerManager(m.id);if(!fresh?.active||!fresh.weeklyEnabled||fresh.version!==m.version)throw Error('revoked');const {phone}=vault.open(fresh.sealedPhone,context(m.id));await whatsapp.sendText({phone,text:data.text,idempotencyKey:'partner-weekly-'+claimed.report.id});await repository.finishPartnerReport(claimed.report.id,'sent');sent++;}catch{await repository.finishPartnerReport(claimed.report.id,'uncertain');}
    }catch{/* A tenant outage never prevents another scoped report. */}
   }return{sent};
  },
 };
 return service;
}
