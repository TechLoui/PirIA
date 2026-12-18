import {projectGuide} from './project-guide.js';
import {createHash,randomUUID} from 'node:crypto';
import {resolveActor,requireSuperadmin,failure,normalizeModules} from './policy.js';
import {partnerPhone} from './partner-management.js';
import {CRM_COMMERCIAL_POLICY} from './crm.js';
import {normalizeTenantProfile} from './profile.js';
import {processTenantMediaImage,TENANT_MEDIA_LIMITS} from './tenant-media.js';
import {tenantMediaObjectPath,createUnavailableTenantMediaStorage} from './adapters/tenant-media-storage.js';
import {createWhatsAppTyping} from './whatsapp-typing.js';

const hash=value=>createHash('sha256').update(value).digest('hex');
const key=phone=>'merchant-'+hash(partnerPhone(phone));
const context=row=>({tenantId:'platform',kind:'payments',provider:'merchant-onboarding',environment:'production',version:row.version});
const clean=(v,max=2000)=>typeof v==='string'?v.replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/g,'').trim().slice(0,max):'';
const fold=v=>clean(v).normalize('NFD').replace(/\p{Diacritic}/gu,'').toLowerCase();
const invalid=message=>failure(message,'MERCHANT_INPUT_INVALID');
const conflict=()=>failure('O atendimento mudou. Atualize antes de continuar.','MERCHANT_VERSION_CHANGED',409);
const categories={1:'hospedagem',2:'gastronomia',3:'passeios',4:'compras',5:'servicos'};
const steps=[
 ['businessName','Qual é o nome exato do seu negócio?',160],
 ['category','Em qual categoria ele se encaixa?\n1. Hospedagem\n2. Alimentação\n3. Passeios e experiências\n4. Compras e artesanato\n5. Serviços',80],
 ['personType','O cadastro da parceria será como pessoa física (PF) ou empresa (PJ)? Não precisa enviar documento por aqui.',40],
 ['address','Qual é o endereço ou ponto de referência em Pirenópolis?',400],
 ['publicPhone','Qual telefone ou WhatsApp pode aparecer publicamente na ficha da empresa? Envie o número com DDD, diga “este número” para autorizar este contato ou “nenhum”. O contato do responsável não é publicado por padrão.',80],
 ['channels','Quais são os links oficiais do site, Instagram ou Google Maps? Pode enviar os links ou escrever “não tenho”.',600],
 ['hours','Em quais dias e horários vocês funcionam? Inclua os dias em que fecham.',1000],
 ['offerings','O que vocês oferecem? Conte os principais serviços ou produtos.',1500],
 ['highlights','O que diferencia o seu negócio? Pode citar até três pontos.',1000],
 ['rules','Há regras que o visitante precisa saber, como agendamento, pets ou acessibilidade? Se não houver, diga “sem observações”.',1000],
 ['photos','Pode enviar até 12 fotos comuns da empresa, com legenda. Quando terminar, escreva PRONTO. Envie somente imagens que você pode autorizar para divulgação; se preferir, escreva PULAR.',500]
];
const label=Object.fromEntries(steps.map(([name,prompt])=>[name,({businessName:'Nome',category:'Categoria',personType:'Cadastro',address:'Endereço',publicPhone:'Telefone público',channels:'Canais oficiais',hours:'Horários',offerings:'Serviços e produtos',highlights:'Diferenciais',rules:'Regras',photos:'Fotos'})[name]]));
const prompts={
 hospedagem:{
   hours:'Quais são os horários de entrada, saída, recepção e café da manhã?',
   offerings:'Quais são as categorias de quartos? Conte, por categoria, a capacidade, as camas e o que está incluído na diária.',
   highlights:'O que o hóspede encontra aí? Pense em vista, piscina, estacionamento, distância do Centro e estrutura acessível.',
   rules:'Como funcionam reservas, pagamentos e cancelamento? Conte também as regras para crianças, pets e eventuais taxas. Envie só informações públicas.'
 },
 gastronomia:{
   offerings:'Quais pratos ou bebidas representam a casa? Inclua a faixa de preço por pessoa e opções para restrições alimentares, se houver.',
   highlights:'Como é o ambiente e o atendimento? Conte se há espaço para crianças, mesas externas, entrega ou música ao vivo.',
   rules:'Como funcionam reservas de mesa, acessibilidade, entrada de pets e taxas, se houver?'
 },
 passeios:{
   offerings:'Que experiências vocês oferecem? Para cada uma, conte a duração, o que inclui e os valores de referência por faixa etária.',
   highlights:'Como é o trajeto? Conte sobre acesso, distância, dificuldade, estrutura e pontos de encontro.',
   rules:'É preciso agendar? Inclua limites de idade, acessibilidade, cuidados, política de chuva e cancelamento.'
 },
 compras:{
   offerings:'Quais produtos vocês vendem? Conte sobre materiais, produção local e faixas de preços.',
   highlights:'O que torna as peças especiais? Vocês fazem encomendas, personalização ou envio?'
 },
 servicos:{offerings:'Quais serviços vocês oferecem, em que regiões atendem e como funciona o agendamento ou orçamento?'}
};
function question(index,row){
 const [field,prompt]=steps[index];
 return 'Etapa '+(index+1)+' de '+steps.length+'\n'+(prompts[row?.answers?.category]?.[field]||prompt);
}
const visitorDetails=(a,summary=[a.offerings,a.highlights].filter(Boolean).join(' ').slice(0,2400))=>
 ['Horários: '+a.hours,...[a.offerings,a.highlights].filter(item=>item&&!summary.includes(item)),a.rules].filter(Boolean).join('\n\n').slice(0,6000);
const summary=row=>'Confira seu cadastro\n\n'+steps.filter(([field])=>field!=='photos').map(([field])=>label[field]+': '+(row.answers[field]||'Não informado')).join('\n\n')+'\n\nFotos: '+row.photos.length+'\n\nEnvie CONFIRMAR para encaminhar à revisão. Ao confirmar, você autoriza a divulgação das fotos enviadas. Para ajustar um campo, envie /corrigir e o nome do campo (ex.: /corrigir horarios). Ainda não há cobrança nem publicação.';
const pitch=name=>`Olá! Sou a PirIA, assistente virtual do PiriTur. A equipe quer apresentar ${name} para quem visita Pirenópolis. Posso montar seu cadastro por aqui? Depois da revisão, você terá 15 dias para testar com amigos e familiares. O teste não cria cobrança automática.\n\nResponda SIM para começar. Se não tiver interesse, envie PARAR.`;
const statusLabel={invited:'Aguardando aceite',collecting:'Coletando informações',review:'Aguardando revisão',provisioning:'Criando rascunho',approved:'Rascunho criado',declined:'Sem interesse',paused:'Pausado'};
const publicView=row=>({id:row.id,prospectId:row.prospectId,businessName:row.answers.businessName||row.businessName,status:row.status,statusLabel:statusLabel[row.status],step:row.step,totalSteps:steps.length,answers:structuredClone(row.answers),photos:row.photos.map(({id,caption})=>({id,caption})),version:row.version,revision:row.revision,createdAt:row.createdAt,updatedAt:row.updatedAt,expiresAt:row.expiresAt,tenantId:row.tenantId||'',trialDays:15});
const record=row=>{
 if(!row||row.kind!=='merchant-onboarding'||!/^merchant-[a-f0-9]{64}$/.test(row.id)||!row.version||!row.createdBy||!statusLabel[row.status]||!Number.isInteger(row.step)||row.step<0||row.step>=steps.length||!row.answers||typeof row.answers!=='object'||!Array.isArray(row.photos)||row.photos.length>12||!Array.isArray(row.events)||row.events.length>64||!Number.isFinite(Date.parse(row.expiresAt)))throw failure('Cadastro comercial indisponível.','MERCHANT_UNAVAILABLE',503);
 return row;
};
const fields=(raw,allowed)=>{if(!raw||typeof raw!=='object'||Array.isArray(raw)||Object.keys(raw).some(k=>!allowed.includes(k)))throw invalid('Confira os dados do atendimento.');};
const price=personType=>personType==='pf'?CRM_COMMERCIAL_POLICY.personAmountCents:CRM_COMMERCIAL_POLICY.generalAmountCents;
const money=value=>(value/100).toLocaleString('pt-BR',{style:'currency',currency:'BRL'});

/** Bound to a prospect explicitly selected by the administrator. Inbound
 * platform events are the only merchant write path; all drafts remain private. */
export function createMerchantOnboarding({repository,vault,communications,whatsapp,storage=createUnavailableTenantMediaStorage(),enabled=false,now=Date.now,random=Math.random,waitImpl,onConfirmed}={}){
 const queues=new Map(),at=()=>new Date(now()).toISOString();
 const admin=async actor=>{const user=await resolveActor(repository,actor);requireSuperadmin(user);return user;};
 const get=async id=>{if(typeof id!=='string'||!/^merchant-[a-f0-9]{64}$/.test(id))throw invalid('Atendimento inválido.');const row=await repository.getPlatformCommunicationRecord('settings',id);return row?record(row):null;};
 const update=(id,build)=>repository.updatePlatformCommunicationRecord('settings',id,old=>record(build(old?record(old):null)));
 const allowed=async row=>{try{const prospect=await repository.getCrmProspect(row.prospectId);const actor=await repository.getUser(row.createdBy);return Boolean(prospect&&actor?.status==='active'&&actor.platformRole==='superadmin'&&key(prospect.phone)===row.id);}catch{return false;}};
 const active=row=>row&&['invited','collecting'].includes(row.status)&&Date.parse(row.expiresAt)>now();
 function faq(text,row){
   if(/\b(?:quanto|preco|valor|custa|mensalidade|caro|pagar|pagamento|cobranca)\b/.test(text))return row.answers.personType?`A proposta para ${row.answers.personType.toUpperCase()} é de ${money(price(row.answers.personType))} por mês nos primeiros 12 meses, com revisão depois desse período. O teste de 15 dias não cria cobrança automática. Para continuar aparecendo depois do teste, a parceria precisa estar paga.`:`A proposta é ${money(CRM_COMMERCIAL_POLICY.generalAmountCents)} por mês para empresas (PJ) e ${money(CRM_COMMERCIAL_POLICY.personAmountCents)} para pessoa física, nos primeiros 12 meses. São 15 dias de teste após a revisão, sem cobrança automática.`;
   if(/\b(?:como funciona|vantagem|beneficio|por que|vale a pena|ja tenho instagram|ja tenho site|o que faz|o que voce faz|quem e voce|quem sao voces)\b/.test(text))return 'Sou a PirIA, assistente virtual do PiriTur. Ajudo visitantes a encontrar lugares, entender o que cada negócio oferece e escolher opções para a viagem. Sua apresentação usa as informações e fotos revisadas que você fornecer. Você pode experimentar por 15 dias e mostrar a amigos; não prometo quantidade de clientes ou vendas.';
   if(/\b(?:reservas?|checkout|pix|cartao|vender|vendas)\b/.test(text))return 'Posso apresentar seu negócio e orientar o visitante. Consultar vagas, valores e concluir reservas exige uma integração configurada e validada para o seu estabelecimento; isso não é liberado apenas por preencher o cadastro.';
   if(/\b(?:teste|testar|experimentar|quinze dias|15 dias|amigos|familiares)\b/.test(text))return 'Depois que a equipe revisar e publicar a apresentação, começa o teste de 15 dias. Você pode compartilhar e pedir a amigos e familiares que perguntem sobre sua empresa. Ao terminar, sem pagamento válido, ela deixa de aparecer nas recomendações e no guia.';
   return '';
 }
 function transition(row,text){
   const word=fold(text),next={...row,revision:randomUUID(),updatedAt:at(),events:[...row.events]};
   if(/^(?:\/parar|parar|nao tenho interesse|nao quero|pare)$/.test(word))return{row:{...next,status:'declined'},reply:'Tudo bem. Encerrei este contato comercial. Nenhuma cobrança foi criada.'};
   if(['/pausar','/sair','/piri'].includes(word))return{row:{...next,status:'paused',pausedFrom:row.status,pausedByAdmin:false},reply:'Atendimento comercial pausado. Seu cadastro continua salvo. Envie /continuar para retomar ou converse normalmente sobre Piri.'};
   if(['/continuar','/comecar'].includes(word))return{row:next,reply:row.status==='collecting'?question(row.step,row):row.status==='review'?'Seu cadastro está com a equipe para revisão.':pitch(row.businessName)};
   if(/^(?:oi|ola|bom dia|boa tarde|boa noite|tudo bem)[!?.,\s]*$/.test(word))return{row:next,reply:'Olá! Tudo bem. '+(row.status==='collecting'?'Vamos continuar de onde paramos.\n\n'+question(row.step,row):'Posso ajudar a preparar a apresentação do seu negócio no PiriTur. Responda SIM para começar ou pergunte sobre o funcionamento e o teste.')};
   if(/^(?:vou pensar|preciso pensar|depois eu vejo|agora nao)[.!\s]*$/.test(word))return{row:{...next,status:'paused',pausedFrom:row.status,pausedByAdmin:false},reply:'Combinado. Pausei este contato comercial para você avaliar com calma. Seu cadastro fica salvo; envie /continuar quando quiser retomar.'};
   if(row.status==='review')return{row:next,reply:'Seu cadastro está com a equipe para revisão. Ainda não foi publicado nem gerou cobrança.'};
   if(row.status==='approved')return{row:next,reply:'A equipe já recebeu seu cadastro e criou o rascunho do estabelecimento. A liberação do teste vem depois da revisão e publicação.'};
   const isQuestion=/\?|^(?:como|quanto|qual|por que|tenho uma duvida|achei caro|isso custa|voces|voce|e se|posso|ja tenho instagram)\b/.test(word),answer=(isQuestion||/^(?:quem|me explique|me explica|me fale|se apresente|o que)\b/.test(word))?(projectGuide(text,[],{merchant:true})?.reply.replace(/\n\n[^\n]+\?$/,'')||faq(word,row)):'';if(answer)return{row:next,reply:answer+(row.status==='collecting'?'\n\n'+question(row.step,row):'\n\nPodemos montar seu cadastro? Responda SIM para começar.')};
   if(isQuestion)return{row:next,reply:'Não tenho essa condição confirmada na proposta. Posso explicar o funcionamento, os valores, o teste ou as reservas; a equipe confere condições específicas. Seu cadastro continua na mesma etapa.'};
   if(row.status==='invited'){
     if(word==='nao')return{row:{...next,status:'declined'},reply:'Tudo bem. Encerrei este contato comercial. Nenhuma cobrança foi criada.'};
     if(!/^(?:sim|quero|vamos|pode|pode ser|bora|ok|comecar|\/comecar)$/.test(word))return{row:next,reply:pitch(row.businessName)};
     return{row:{...next,status:'collecting'},reply:'Vamos por partes. Você pode pedir uma explicação sobre o teste ou os valores a qualquer momento.\n\n'+question(0)};
   }
   const correction=/^\/corrigir\s+(.+)$/.exec(word);
   if(correction){const index=steps.findIndex(([name])=>fold(name)===correction[1]||fold(label[name])===correction[1]||({horarios:'hours',nome:'businessName',categoria:'category',cadastro:'personType',endereco:'address',canais:'channels',servicos:'offerings',diferenciais:'highlights',regras:'rules',fotos:'photos'})[correction[1]]===name);if(index<0)return{row:next,reply:'Qual campo quer ajustar? Use /corrigir horarios, nome, categoria, cadastro, endereco, canais, servicos, diferenciais, regras ou fotos.'};return{row:{...next,step:index,editing:true,ready:false},reply:question(index,row)};}
   if(word==='confirmar'||word==='/confirmar'){
     if(!row.ready)return{row:next,reply:question(row.step,row)};
     return{row:{...next,status:'review',rightsConfirmedAt:at(),ready:false},reply:'Recebi seu cadastro e encaminhei para revisão. A equipe confere as informações e as fotos antes de liberar o teste de 15 dias. Nenhuma cobrança foi criada.'};
   }
   if(row.ready)return{row:next,reply:summary(row)};
   const [field,,max]=steps[row.step];let value=clean(text,max);
   if(text.length>max)return{row:next,reply:`Pode resumir em até ${max} caracteres?\n\n`+question(row.step,row)};
   if(field==='photos'){
     if(!/^(?:pronto|pular|sem fotos|nao tenho)$/.test(word))return{row:next,reply:question(row.step,row)};
   }else{
     if(field==='businessName'&&value.length<2)return{row:next,reply:question(row.step,row)};
     if(field==='category'){value=categories[word]||({hospedagem:'hospedagem',pousada:'hospedagem',alimentacao:'gastronomia',gastronomia:'gastronomia',passeios:'passeios',experiencias:'passeios',compras:'compras',artesanato:'compras',servicos:'servicos'})[word];if(!value)return{row:next,reply:question(row.step,row)};}
     if(field==='personType'){value=/\b(?:pf|fisica)\b/.test(word)?'pf':/\b(?:pj|juridica|empresa)\b/.test(word)?'pj':'';if(!value)return{row:next,reply:question(row.step,row)};}
     if(field==='publicPhone'){
      if(/^(?:nenhum|nao tenho|nao publicar|sem telefone)$/.test(word))value='Não divulgar telefone';
      else if(/^(?:este numero|esse numero|mesmo numero|este whatsapp|esse whatsapp)$/.test(word))value=vault.open(row.sealedPhone,context(row)).phone;
      else try{value=partnerPhone(value);}catch{return{row:next,reply:'Informe somente o número com DDD, “este número” ou “nenhum”.\n\n'+question(row.step,row)};}
     }
     if(!value)return{row:next,reply:question(row.step,row)};
     next.answers={...row.answers,[field]:value};
   }
   if(row.editing||row.step===steps.length-1){next.ready=true;next.editing=false;return{row:next,reply:summary(next)};}
   next.step=row.step+1;const starts=['Anotado.','Certo.','Entendi.'];return{row:next,reply:starts[Math.min(2,Math.floor(random()*3))]+'\n\n'+question(next.step,next)};
 }
 const service={
  async prepareAdmin(actor,raw){
   const user=await admin(actor);fields(raw,['prospectId','expectedRevision','confirmContact']);if(raw.confirmContact!==true)throw invalid('Confirme o número do responsável para este contato.');
   const prospect=await repository.getCrmProspect(raw.prospectId);if(!prospect)throw invalid('Contato não encontrado.');const phone=partnerPhone(prospect.phone),id=key(phone);
   const row=await update(id,old=>{if((old?.revision||'')!==(raw.expectedRevision||''))throw conflict();if(old&&old.prospectId!==prospect.id&&['collecting','review','provisioning'].includes(old.status))throw invalid('Este número já tem um cadastro comercial em andamento.');if(old&&['collecting','review','provisioning','approved'].includes(old.status))throw invalid('Este cadastro já está em andamento ou foi encaminhado.');if(old?.prospectId===prospect.id&&old.status==='paused')return{...old,status:['invited','collecting','review'].includes(old.pausedFrom)?old.pausedFrom:'collecting',pausedByAdmin:false,revision:randomUUID(),updatedAt:at(),expiresAt:new Date(now()+30*86400000).toISOString()};const version=randomUUID(),stamp=at(),next={id,kind:'merchant-onboarding',version,revision:randomUUID(),prospectId:prospect.id,businessName:prospect.name,createdBy:user.uid,createdAt:stamp,updatedAt:stamp,expiresAt:new Date(now()+30*86400000).toISOString(),status:'invited',step:0,answers:{},photos:[],events:[],tenantId:randomUUID(),ready:false,editing:false,rightsConfirmedAt:''};return{...next,sealedPhone:vault.seal({phone},context(next))};});
   await repository.appendAudit({actorUid:user.uid,prospectId:prospect.id,action:'merchant.onboarding_prepared',at:at()});return{onboarding:publicView(row),invitation:pitch(prospect.name),messagesSent:0};
  },
  async getAdmin(actor,prospectId){await admin(actor);const prospect=await repository.getCrmProspect(prospectId);if(!prospect)throw invalid('Contato não encontrado.');if(!prospect.phone)return{onboarding:null};const row=await get(key(prospect.phone));return{onboarding:row?.prospectId===prospectId?publicView(row):null};},
  async previewAdmin(actor,prospectId,raw){await admin(actor);fields(raw,['expectedRevision']);const p=await repository.getCrmProspect(prospectId),row=p?.phone?await get(key(p.phone)):null;if(!row||row.prospectId!==prospectId||row.revision!==raw.expectedRevision||row.status!=='invited')throw conflict();return communications.previewAdmin(actor,{prospectId,templateId:'piria-conversa',message:pitch(p.name)});},
  async pauseAdmin(actor,prospectId,raw){await admin(actor);fields(raw,['expectedRevision']);const p=await repository.getCrmProspect(prospectId);if(!p?.phone)throw invalid('Contato sem telefone.');const row=await update(key(p.phone),old=>{if(!old||old.prospectId!==prospectId||old.revision!==raw.expectedRevision)throw conflict();return{...old,pausedFrom:old.status,status:'paused',pausedByAdmin:true,revision:randomUUID(),updatedAt:at()};});return{onboarding:publicView(row)};},
  async photoAdmin(actor,prospectId,photoId){await admin(actor);const p=await repository.getCrmProspect(prospectId),row=p?.phone?await get(key(p.phone)):null,photo=row?.prospectId===prospectId?row.photos.find(p=>p.id===photoId):null;if(!photo)throw failure('Foto não encontrada.','MERCHANT_PHOTO_NOT_FOUND',404);return storage.get(photo);},
  async approveAdmin(actor,prospectId,raw){
   const user=await admin(actor);fields(raw,['confirm','expectedRevision']);if(raw.confirm!==true)throw invalid('Confirme a revisão do cadastro.');const p=await repository.getCrmProspect(prospectId);if(!p?.phone)throw invalid('Contato sem telefone.');
   const linked=await get(key(p.phone));if(linked?.registrationId&&linked.status!=='approved')throw invalid('O formulário seguro já foi liberado. O responsável precisa confirmar o WhatsApp e concluir seus dados; o rascunho será criado automaticamente.');
   let row=await update(key(p.phone),old=>{if(!old||old.prospectId!==prospectId)throw conflict();if(old.status==='approved')return old;if(old.revision!==raw.expectedRevision||!['review','provisioning'].includes(old.status))throw conflict();return{...old,status:'provisioning',revision:randomUUID(),updatedAt:at()};});
   if(row.status==='approved')return{onboarding:publicView(row),tenantId:row.tenantId};
   const answers=row.answers,urls=(answers.channels||'').match(/https:\/\/[^\s<>]+/g)||[],isInstagram=url=>{try{return /(^|\.)instagram\.com$/.test(new URL(url).hostname);}catch{return false;}},isMap=url=>{try{return /^(?:maps\.app\.goo\.gl|maps\.google\.com|www\.google\.com|google\.com|g\.page)$/.test(new URL(url).hostname);}catch{return false;}},website=urls.find(url=>!isInstagram(url)&&!isMap(url))||'',instagram=urls.find(isInstagram)||'',mapsUrl=urls.find(isMap)||'',publicPhone=/^55\d{10,11}$/.test(answers.publicPhone)?answers.publicPhone:'';
   const buildProfile=()=>normalizeTenantProfile({businessName:answers.businessName,businessCategory:answers.category,summary:[answers.offerings,answers.highlights].filter(Boolean).join(' ').slice(0,2400),address:answers.address,website,instagram,mapsUrl,phone:publicPhone,whatsapp:publicPhone,visitorInfo:visitorDetails(answers),photos:row.photos.map(photo=>({url:photo.url,sourceUrl:photo.url,caption:photo.caption,attribution:photo.attribution}))},row.tenantId);
   const mode=({hospedagem:'hospedagem',gastronomia:'gastronomia',passeios:'experiencias',compras:'comercio',servicos:'servicos'})[answers.category],stamp=at();
   try{
    const profile=buildProfile();
    const existing=await repository.getTenant(row.tenantId);
    if(existing&&existing.merchantOnboardingId!==row.id)throw conflict();
    if(!existing)await repository.createTenant({id:row.tenantId,name:answers.businessName,mode,status:'active',modules:normalizeModules({checkout:false},mode),paymentProviders:[],pmsProviders:[],paymentProvider:null,paymentAccountType:null,paymentSelectionVersion:null,salesEnabled:false,merchantOnboardingId:row.id,partnerContent:{hours:answers.hours,notes:answers.rules},mediaFiles:row.photos.map(photo=>({...photo,status:'ready',rightsConfirmedAt:row.rightsConfirmedAt})),businessProfile:{...profile,status:'draft',version:randomUUID(),createdAt:stamp,updatedAt:stamp,updatedBy:user.uid,submittedAt:null},createdAt:stamp,updatedAt:stamp});
    const crm=await repository.getTenantCrm(row.tenantId);if(!crm)await repository.putTenantCrm(row.tenantId,{id:row.tenantId,tenantId:row.tenantId,personType:answers.personType,legalName:answers.businessName,contactName:p.contactName||'',email:p.email||'',phone:p.phone,stage:'proposal',partnerStatus:'inactive',isFeatured:false,paymentMethod:'not_defined',nextContactDate:'',notes:'Cadastro coletado pelo WhatsApp e revisado pela administração.',commercialStartDate:'',documentMasked:'',documentVersion:'',sealedDocument:null,createdAt:stamp,updatedAt:stamp,updatedBy:user.uid});
    row=await update(row.id,old=>{if(old.version!==row.version||old.status!=='provisioning')throw conflict();return{...old,status:'approved',revision:randomUUID(),updatedAt:at(),approvedBy:user.uid};});
   }catch(error){await update(row.id,old=>old.status==='provisioning'?{...old,status:'review',revision:randomUUID(),updatedAt:at()}:old);throw error;}
   await repository.appendAudit({action:'merchant.draft_created',actorUid:user.uid,tenantId:row.tenantId,prospectId,at:at()});return{onboarding:publicView(row),tenantId:row.tenantId,published:false,chargesCreated:0};
  },
  async attachRegistration(registration,payload){
   let row;try{row=await get(key(payload.phone));}catch{return;}
   if(!row||row.status==='approved'||row.registrationId!==registration.id||row.tenantId!==registration.tenantId||row.status!=='review')return;
   const tenant=await repository.getTenant(registration.tenantId);if(!tenant||tenant.businessProfile?.status!=='draft')throw invalid('Confira o rascunho antes de incorporar os dados do WhatsApp.');
   const a=row.answers,urls=(a.channels||'').match(/https:\/\/[^\s<>]+/g)||[],instagram=urls.find(url=>/(^|\.)instagram\.com$/.test(new URL(url).hostname))||'',website=urls.find(url=>!/(^|\.)(?:instagram\.com|google\.com|goo\.gl|g\.page)$/.test(new URL(url).hostname))||'';
   const publicPhone=/^55\d{10,11}$/.test(a.publicPhone)?a.publicPhone:'';
   const profile=normalizeTenantProfile({businessName:payload.businessName||a.businessName,businessCategory:payload.businessCategory||a.category,summary:payload.summary||[a.offerings,a.highlights].filter(Boolean).join(' ').slice(0,2400),address:a.address,website:payload.website||website,instagram:payload.instagram||instagram,phone:publicPhone,whatsapp:publicPhone,visitorInfo:visitorDetails(a,payload.summary||undefined),photos:row.photos.map(photo=>({url:photo.url,sourceUrl:photo.url,caption:photo.caption,attribution:photo.attribution}))},row.tenantId);
   await repository.updateTenant(tenant.id,current=>{if(current.registrationId!==registration.id||current.businessProfile?.status!=='draft'||current.businessProfile.version!==tenant.businessProfile.version)throw conflict();return {...current,partnerContent:{...current.partnerContent,hours:a.hours,notes:a.rules},mediaFiles:row.photos.map(photo=>({...photo,status:'ready',rightsConfirmedAt:row.rightsConfirmedAt})),businessProfile:{...current.businessProfile,...profile,status:'draft',version:randomUUID(),updatedAt:at(),updatedBy:registration.approvedBy},updatedAt:at()};});
   await update(row.id,previous=>previous.version===row.version?{...previous,status:'approved',approvedBy:registration.approvedBy,revision:randomUUID(),updatedAt:at()}:previous);
  },
  async receive(event){
   if(!enabled||!event||typeof event.phone!=='string'||typeof event.id!=='string'||!event.id||event.id.length>200||typeof event.text!=='string'||event.text.length>2000||event.fromMe||event.jid?.endsWith('@g.us'))return{handled:false};
   let id;try{id=key(event.phone);}catch{return{handled:false};}let initial=await get(id);const resume=['/continuar','/comecar'].includes(fold(event.text));if(!initial||!(['invited','collecting','review'].includes(initial.status)||initial.status==='paused'&&!initial.pausedByAdmin&&resume)||Date.parse(initial.expiresAt)<=now()||!await allowed(initial))return{handled:false};
   if(/^\/(?:empresa|abertura|semanal|fotos|ficha|relatorio)(?:\s|$)/.test(fold(event.text))){await update(id,row=>({...row,pausedFrom:row.status,status:'paused',pausedByAdmin:false,revision:randomUUID(),updatedAt:at()}));return{handled:false};}
   if(queues.size>=100&&!queues.has(id))return{handled:true};
   const previous=queues.get(id)||Promise.resolve(),work=previous.catch(()=>{}).then(async()=>{
    const eventId=hash(id+'|'+event.id),claimToken=randomUUID();let reply='',upload;
    const claim=await update(id,row=>{if(row.version!==initial.version||!(['invited','collecting','review'].includes(row.status)||row.status==='paused'&&!row.pausedByAdmin&&resume)||row.events.includes(eventId)||Date.parse(row.expiresAt)<=now())return row;return{...row,...(row.status==='paused'?{status:row.pausedFrom||'collecting'}:{}),lastClaim:{eventId,token:claimToken},events:[...row.events,eventId].slice(-64)};});
    if(claim.lastClaim?.eventId!==eventId||claim.lastClaim.token!==claimToken)return{handled:true,duplicate:true};
    const turn=createWhatsAppTyping({typing:whatsapp?.typing?value=>whatsapp.typing({phone:event.phone,...value}):undefined,allowed:async()=>active(await get(id)),now,waitImpl,random});
    try{
     await turn.start();
     if(event.media){
      if(claim.status!=='collecting'||claim.step!==steps.length-1||claim.ready)reply='Vou guardar as fotos na etapa de imagens.\n\n'+question(claim.step,claim);
      else if(event.media.kind!=='image'||typeof event.media.load!=='function'||!TENANT_MEDIA_LIMITS.acceptedMime.includes(event.media.mime))reply='Envie uma foto comum JPEG, PNG ou WebP, de até 8 MB.';
      else if(claim.photos.length>=12)reply='Já recebi 12 fotos. Escreva PRONTO para revisar seu cadastro.';
      else{
       if(storage.configured!==true)throw invalid('O armazenamento de fotos está indisponível. Você pode concluir com PULAR e enviar as fotos depois à equipe.');
       const bytes=await event.media.load();if(!Buffer.isBuffer(bytes)||bytes.length>TENANT_MEDIA_LIMITS.maxBytes)throw invalid('A foto deve ter até 8 MB.');const image=await processTenantMediaImage({base64:bytes.toString('base64'),mime:event.media.mime}),mediaId=randomUUID(),objectPath=tenantMediaObjectPath(claim.tenantId,mediaId),saved=await storage.put({objectPath,bytes:image.bytes});
       upload={id:mediaId,tenantId:claim.tenantId,objectPath,generation:saved.generation,url:`https://piritur.com.br/painel/api/piria/media/${claim.tenantId}/${mediaId}`,caption:clean(event.text,240)||'Foto do estabelecimento',attribution:'Acervo autorizado — '+(claim.answers.businessName||claim.businessName),width:image.width,height:image.height,uploadedAt:at(),uploadedBy:'merchant_'+hash(id),status:'ready',rightsConfirmedAt:null};
       await update(id,row=>{if(row.version!==claim.version||row.revision!==claim.revision||row.status!=='collecting')throw conflict();return{...row,photos:[...row.photos,upload],revision:randomUUID(),updatedAt:at()};});upload=null;reply='Foto recebida. Pode enviar outra ou escrever PRONTO para revisar.';
      }
     }else await update(id,row=>{if(row.version!==claim.version||row.status==='paused')throw conflict();const next=transition(row,event.text);reply=next.reply;return next.row;});
     let fresh=await get(id);
     if(onConfirmed&&fresh.status==='review'&&!fresh.registrationId){const result=await onConfirmed(fresh,event);if(result?.registrationId){fresh=await update(id,row=>row.version===fresh.version&&row.status==='review'?{...row,registrationId:result.registrationId,revision:randomUUID(),updatedAt:at()}:row);reply+='\n\nComplete seus dados de acesso e confirme seu WhatsApp no formulário seguro:\n'+result.registrationUrl+'\nCPF/CNPJ e senha ficam somente no formulário, não envie esses dados na conversa.';}}
     if(fresh.version!==initial.version||fresh.status==='paused'||Date.parse(fresh.expiresAt)<=now()||!await allowed(fresh))return{handled:true};await turn.complete(reply);await whatsapp.sendText({phone:event.phone,text:reply,idempotencyKey:'merchant-reply-'+eventId});return{handled:true};
    }catch(error){if(upload)await storage.remove(upload).catch(()=>{});const fresh=await get(id);if(fresh.version===initial.version&&await allowed(fresh)&&fresh.status!=='paused')await whatsapp.sendText({phone:event.phone,text:error.code==='MERCHANT_INPUT_INVALID'?error.message:'Não consegui concluir esta etapa. Seu cadastro continua salvo; a equipe pode conferir pelo painel.',idempotencyKey:'merchant-error-'+eventId});return{handled:true};}
    finally{await turn.stop();}
   });queues.set(id,work);try{return await work;}finally{if(queues.get(id)===work)queues.delete(id);}
  }
 };
 return service;
}
