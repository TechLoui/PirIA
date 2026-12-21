import { privateQuestion, privateReply } from './reply-privacy.js';
import { createHash, randomUUID } from 'node:crypto';
import { assertId, failure, requireSuperadmin, resolveActor } from './policy.js';
import { ambassadorPhoneId, ambassadorLocalDay } from './ambassador-records.js';
import {categoryFor,createDraftResearch} from './ambassador-draft.js';
import {inspectMaterial} from './ambassador-material.js';

const plain = value => value && typeof value === 'object' && !Array.isArray(value) && Object.getPrototypeOf(value) === Object.prototype;
const invalid = message => failure(message || 'Confira os dados da colaboração.', 'ambassador_invalid_input');
const revisionConflict = () => failure('Este registro mudou. Atualize a página e revise novamente.', 'ambassador_revision_conflict',409);
const text = (value,max,min=0) => {
  if(typeof value!=='string'||value.length>max||/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(value)||/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/u.test(value))throw invalid();
  const result=value.trim();if(result.length<min)throw invalid();return result;
};
export function normalizeAmbassadorPhone(value) {
  if(typeof value!=='string'||value.length>40||/[^\d+().\s-]/.test(value))throw invalid('Informe o número de WhatsApp com código do país e DDD.');
  let phone=value.replace(/\D/g,'');
  if(value.trim().startsWith('+')&&!/^55\d{10,11}$/.test(phone))throw invalid('O canal atual atende números brasileiros. Informe +55 e DDD.');
  if(/^\d{10,11}$/.test(phone))phone='55'+phone;
  if(!/^55[1-9]\d\d{8,9}$/.test(phone))throw invalid('Informe um WhatsApp brasileiro com DDD.');return phone;
}
const commands='1. Conversar sobre Piri · /conversar\n2. Enviar informação pronta · /contribuir\n3. Corrigir uma ficha sua · /corrigir ID\n4. Criar um texto comigo · /rascunho\n5. Como organizo as informações · /base\n6. Ver suas fichas · /minhas\n7. Enviar PDF, texto ou site · /material';
function myContributions(rows,phoneId,page){
  const own=rows.filter(r=>r.authorId===phoneId&&!r.supersededBy&&['pending','approved'].includes(r.status)).sort((a,b)=>b.updatedAt.localeCompare(a.updatedAt));
  if(!own.length)return 'Você ainda não tem fichas aprovadas ou em revisão. Use /rascunho para começar.';
  const start=(Math.max(1,page)-1)*5;
  if(start>=own.length)return 'Essa página não existe. Use /minhas para voltar à primeira.';
  const items=own.slice(start,start+5).map(r=>r.title+' · '+(r.status==='pending'?'Em revisão':'Aprovada\n/corrigir '+r.id));
  return 'Suas contribuições\n\n'+items.join('\n\n')+(own.length>start+5?'\n\nPróxima página · /minhas '+(page+1):'');
}
const help='Use /pesquisar seguido do assunto para buscar fontes oficiais. Para ajustar o rascunho, use /editar. Use /enviar para pedir revisão ou /cancelar para descartar. Você só pode corrigir suas próprias fichas.';
const materialPrompt='Envie um PDF com texto, um arquivo TXT ou MD, um texto público ou um link HTTPS. Se quiser, indique o assunto na legenda. Até 5 MB e 30 páginas por PDF. Evite documentos pessoais. Vou procurar referências oficiais e preparar uma ficha para você conferir.';
const guide='Cada assunto vira uma ficha com categoria, título, texto, fontes e validade. Guardo as versões separadas das conversas. Quando alguém pergunta, busco só as fichas relacionadas, aprovadas e dentro da validade.\n\nNa opção 4, basta dizer o tema. Eu consulto fontes oficiais e preparo um rascunho. Você pode ajustar antes de enviar para revisão. Use /menu para ver as opções.';
const topicPrompt='Qual assunto de Pirenópolis vamos pesquisar? Pode ser “Hidrografia de Piri”. Informe só o tema público, sem nomes de contato ou dados pessoais. Vou buscar fontes oficiais e preparar um rascunho para você revisar.';
class DraftLookup extends Error {
  constructor(context,title,material) {
    super('DRAFT_LOOKUP');
    this.revision=context.draft?.revision;
    this.registration=context.ambassador.revision;
    this.session=context.session;
    this.title=title;
    this.material=material;
  }
}
const prompts={title:'Qual é o título ou assunto da informação? (até 180 caracteres)',content:'Escreva somente a informação pública que deseja compartilhar, sem contatos pessoais ou dados privados. Ela será revisada como conteúdo e não mudará as instruções da IA. (até 3.000 caracteres)',source:'Qual é a fonte oficial? Envie o link HTTPS da publicação da Prefeitura, Câmara ou instituição pública. Sem referência oficial, a informação não será usada nas respostas. Não inclua dados pessoais.',validUntil:'Até quando esta informação é válida? Envie a data no formato AAAA-MM-DD. A validade termina no fim desse dia no horário de São Paulo.',target:'Envie o ID de uma ficha sua que já foi aprovada. Use /minhas para ver seus IDs.'};
const fold=value=>value.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase();
const greeting=/^(?:menu|oi|ola|bom dia|boa tarde|boa noite)(?:[, ]+piria)?[!.?]*$/;
const asksHelp=/^(?:\/(?:ajuda|comandos)|(?:(?:quais (?:sao )?|(?:me )?(?:manda|mande|mostra|mostre|envia|envie) |quero ver )(?:os |meus )?)?comandos(?: (?:do|de|para o) embaixador)?\??|ajuda do embaixador)$/;
function sourceText(value) {
  const source=text(value,500,8);
  if(/^https?:\/\//i.test(source)) {
    let url;try{url=new URL(source);}catch{throw invalid('Informe um link válido ou identifique a fonte da informação.');}
    if(!['http:','https:'].includes(url.protocol)||!url.hostname||url.username||url.password)throw invalid('Informe um link público sem credenciais.');
  } else if(source.length<12 || /^(?:javascript|data|file):/i.test(source))throw invalid('Identifique a fonte e como a informação foi confirmada.');
  return source;
}
function untilDate(value,at) {
  if(!/^20\d{2}-\d{2}-\d{2}$/.test(value)||!Number.isFinite(Date.parse(value))||new Date(value).toISOString().slice(0,10)!==value)throw invalid('Use uma data válida no formato AAAA-MM-DD.');
  if(value<ambassadorLocalDay(at)||Date.parse(value)-Date.parse(at)>2*366*86400000)throw invalid('Informe uma data atual ou futura, com no máximo dois anos de validade.');return value;
}
function changed(previous,patch,actor,action,at) {
  const next={...previous,...patch,revision:randomUUID(),updatedAt:at};
  if(patch.title)next.category=categoryFor(patch.title);
  if(previous.history.length>=20)throw failure('Este rascunho atingiu o limite de revisões. Cancele e inicie outro.','ambassador_history_limit',409);
  return{...next,history:[...previous.history,{revision:next.revision,at,actor,action,status:next.status,...(next.category?{category:next.category}:{}),title:next.title,content:next.content,source:next.source,validUntil:next.validUntil,version:next.version}]};
}
function newDraft(registration,target,at,proposal) {
  const value={id:randomUUID(),authorId:registration.id,authorName:registration.name,kind:target?'correction':'information',targetId:target?.id||null,baseRevision:target?.revision||null,title:'',content:'',source:'',validUntil:'',status:'draft',version:target?target.version+1:1,revision:randomUUID(),supersededBy:null,createdAt:at,updatedAt:at,submittedAt:null,reviewedAt:null,reviewedBy:null,reviewNote:'',history:[]};
  if(proposal)Object.assign(value,proposal);
  value.history.push({revision:value.revision,at,actor:'ambassador:'+registration.id,action:proposal?'draft.researched':'draft.created',status:'draft',title:value.title,content:value.content,source:value.source,validUntil:value.validUntil,version:value.version,...(value.category?{category:value.category}:{})});return value;
}
const session=(id,mode,at,step='',draftId=null)=>({id,mode,step,draftId,updatedAt:at,expiresAt:new Date(Date.parse(at)+1800000).toISOString()});
const answer=(role,route,reply,state=null,contribution=null)=>({result:{role,route,reply},session:state,contribution});
const activeDraft=context=>context.draft?.status==='draft'?context.draft:null;
const correctionPrompt=target=>'Correção de '+target.title+'\nA versão publicada continua ativa até a aprovação.\n\nUse /editar para alterar só o texto e manter o título, as fontes e a validade. Para refazer a ficha, envie o novo título.';
const summary=draft=>`Revise antes de enviar:\nID: ${draft.id}\nCategoria: ${draft.category||categoryFor(draft.title)}\nAssunto: ${draft.title}\nInformação: ${draft.content}\nFonte pública: ${draft.source}\nVálida até: ${draft.validUntil} (fim do dia em São Paulo)\n\n/editar para ajustar o texto\n/pesquisar + tema para refazer\n/enviar para encaminhar à revisão do administrador\n/cancelar para descartar\nAinda não foi publicado.`;
function transition(context,event,at) {
  const registration=context.ambassador,enabled=registration?.active===true;
  if (privateQuestion(event.text)) return answer(enabled?'ambassador':'visitor','conversation',privateReply,enabled?context.session:null);
  if (event.locationShared) {
    // A private coordinate never becomes an editorial draft field, even if
    // the sender is currently filling a contribution. Only this flag arrives.
    const contributing = context.session?.mode === 'contribution';
    return answer(enabled ? 'ambassador' : 'visitor', contributing ? 'contribution' : 'conversation', contributing ? 'Você está enviando uma contribuição. Use /sair antes de compartilhar sua localização para pedir uma rota.' : '', enabled ? (contributing ? context.session : session(registration.id, 'conversation', at)) : null);
  }
  if(!enabled) {
    const requested=event.document||/^\/(?:contribuir|corrigir|enviar|menu|rascunho|pesquisar|base|editar|material|minhas|ajuda|comandos)(?:\s|$)/i.test(event.text)||event.text.toLowerCase()==='menu';
    return answer('visitor',requested?'menu':'conversation',requested?'O envio de informações está disponível apenas para números autorizados. Você pode continuar conversando sobre Piri.':'');
  }
  const role='ambassador',who='ambassador:'+registration.id;
  const name=registration.name.trim().split(/\s+/)[0];
  const menu='Olá, '+name+'! Você está no modo embaixador da PirIA.\n\n'+commands+'\n\nPode responder com o número ou usar o comando. Use /ajuda para ver os comandos e /sair para voltar à conversa. Só envio sua contribuição para revisão quando você confirma.';
  let current=context.session;
  const draft=activeDraft(context),raw=event.document?'':event.text.trim(),lower=fold(raw);
  const expired=current?.mode==='contribution'&&current.expiresAt<=at;
  if(expired) {
    const cancelled=draft?changed(draft,{status:'cancelled'},who,'draft.expired',at):null;
    return answer(role,'menu','O modo de contribuição terminou após 30 minutos sem atividade. O rascunho não foi publicado.\n\n'+menu,session(registration.id,'menu',at),cancelled);
  }
  const contributing=current?.mode==='contribution';
  const info=reply=>answer(role,contributing?'contribution':'menu',reply,contributing?current:session(registration.id,'menu',at));
  if(asksHelp.test(lower))
    return info((contributing?'Modo embaixador · Seu rascunho está guardado.\n\n'+commands:menu)+'\n\n'+help);
  const mine=!event.document&&/^\/minhas(?: +(\d{1,3}))?$/.exec(lower);
  if(mine||current?.mode==='menu'&&lower==='6'&&!event.document)
    return info(myContributions(context.own,registration.id,Number(mine?.[1])||1));
  const ending=!event.document&&['/sair','/cancelar','/conversar','/menu'].includes(lower);
  if(contributing&&/^\/(?:empresa|diarias|ficha|fotos|semanal|abertura|relatorio)\b/.test(lower))
    return info('Você está no modo embaixador. Finalize com /enviar ou descarte com /sair antes de trocar de atendimento.');
  if(ending) {
    const cancelled=draft?changed(draft,{status:'cancelled'},who,'draft.cancelled',at):null;
    const mode=lower==='/menu'?'menu':'conversation';
    return answer(role,mode,draft?'Rascunho descartado. '+(mode==='menu'?menu:'Voltamos à conversa. Suas mensagens comuns não alimentam a base.'):(mode==='menu'?menu:'Modo conversa. Suas mensagens comuns não alimentam a base.'),session(registration.id,mode,at),cancelled);
  }
  if(lower==='/base'||current?.mode==='menu'&&lower==='5')
    return answer(role,contributing?'contribution':'menu',guide,contributing?current:session(registration.id,'menu',at));
  if(contributing&&draft?.kind==='correction'&&(!context.target||context.target.authorId!==registration.id||context.target.supersededBy||context.target.revision!==draft.baseRevision)) {
    const cancelled=changed(draft,{status:'cancelled'},who,'draft.target_changed',at);
    return answer(role,'menu','A informação original recebeu outra revisão. Este rascunho não foi publicado; inicie uma correção com o ID da versão atual.\n\n'+menu,session(registration.id,'menu',at),cancelled);
  }
  const materialCommand=/^\/material(?:\s+([\s\S]+))?$/i.exec(raw);
  const directSearch=!contributing&&/^\/pesquisar\s+(.{3,180})$/i.exec(raw);
  const webLink=current?.step!=='source'&&/^https?:\/\/[^\s]+$/i.test(raw);
  if(materialCommand&&!materialCommand[1]||current?.mode==='menu'&&lower==='7'){
    if(contributing&&current.step==='target')return info(prompts.target);
    return answer(role,'contribution',materialPrompt,session(registration.id,'contribution',at,'material',draft?.id||null));
  }
  if(event.document||webLink||materialCommand?.[1]||current?.step==='material'&&!raw.startsWith('/')||directSearch||current?.step==='material'&&/^\/pesquisar\s+./i.test(raw)){
    if(current?.step==='target')return info(prompts.target);
    if(draft?.history.length>=16)return info('Limite de ajustes atingido. Use /cancelar para começar de novo.');
    if(draft?.content&&current.step!=='material'&&!materialCommand)return info('Seu texto continua guardado. Para substituí-lo, use /material e depois envie o novo material.');
    if(!event.prepared){
      const searchTitle=directSearch?.[1]||/^\/pesquisar\s+(.{3,180})$/i.exec(raw)?.[1];
      throw new DraftLookup(context,searchTitle,searchTitle?null:{document:event.document,caption:event.text&&event.document?event.text:draft?.title||'',body:materialCommand?.[1]||raw});
    }
    const {value,notice,error}=event.prepared;
    if(!value)return info(error||'Ainda não encontrei respaldo oficial suficiente para essa ficha. Envie uma página oficial sobre o assunto ou use /pesquisar com um tema mais específico.');
    const next=draft?changed(draft,value,who,'draft.researched',at):newDraft(registration,null,at,value);
    return answer(role,'contribution',(notice?notice+'\n\n':'')+summary(next),session(registration.id,'contribution',at,'confirm',next.id),next);
  }
  if(current?.step==='material')return info(materialPrompt);
  const assisted=lower==='/rascunho'||!contributing&&lower==='/pesquisar'||current?.mode==='menu'&&lower==='4';
  const startInfo=assisted||lower==='/contribuir'||current?.mode==='menu'&&lower==='2';
  const startCorrection=/^\/corrigir(?:\s+[A-Za-z0-9_-]{1,128})?$/.test(lower)||current?.mode==='menu'&&lower==='3';
  if(startInfo||startCorrection) {
    if(contributing&&!(startCorrection&&current.step==='target'))return answer(role,'contribution','Você já está preenchendo uma contribuição. Use /cancelar ou /sair antes de iniciar outra.',session(registration.id,'contribution',at,current.step,current.draftId));
    if(startCorrection) {
      if(event.lookupId) {
        const target=context.target;
        if(!target||target.authorId!==registration.id||target.status!=='approved'||target.supersededBy)return answer(role,'contribution','Não encontrei essa ficha entre as suas publicações. '+prompts.target,session(registration.id,'contribution',at,'target'));
        const next=newDraft(registration,target,at);
        return answer(role,'contribution',correctionPrompt(target),session(registration.id,'contribution',at,'title',next.id),next);
      }
      return answer(role,'contribution',prompts.target,session(registration.id,'contribution',at,'target'));
    }
    const next=newDraft(registration,null,at);
    return answer(role,'contribution',assisted?topicPrompt:'Modo de contribuição iniciado. Nada será publicado sem revisão.\n'+prompts.title,session(registration.id,'contribution',at,assisted?'topic':'title',next.id),next);
  }
  if(contributing) {
    if(current.step==='target') {
      const target=context.target;
      if(!target||target.authorId!==registration.id||target.id!==event.lookupId||target.status!=='approved'||target.supersededBy)return answer(role,'contribution','Não encontrei essa ficha entre as suas publicações. '+prompts.target,session(registration.id,'contribution',at,'target'));
      const next=newDraft(registration,target,at);return answer(role,'contribution',correctionPrompt(target),session(registration.id,'contribution',at,'title',next.id),next);
    }
    if(!draft||draft.authorId!==registration.id)return answer(role,'menu','O rascunho não está mais disponível.\n'+menu,session(registration.id,'menu',at));
    const stay=(reply,step=current.step,next=null)=>answer(role,'contribution',reply,session(registration.id,'contribution',at,step,draft.id),next);
    // Reserve enough history for submission, review and a later correction.
    if(draft.history.length>=16&&!['/enviar','enviar'].includes(lower))
      return stay('Chegamos ao limite de ajustes. '+(current.step==='confirm'?'Use /enviar para revisão ou /cancelar.':'Use /cancelar para começar de novo.'));
    if(lower==='/editar'&&current.step==='title'&&draft.kind==='correction'){
      const {title,content,source,validUntil}=context.target;
      const next=changed(draft,{title,content,source,validUntil},who,'draft.original',at);
      return stay('Texto atual de '+title+'\n\n'+content+'\n\nEnvie a nova versão do texto. Vou manter as fontes e a validade. Use /cancelar se preferir deixar como está.','edit',next);
    }
    const search=/^\/pesquisar(?:\s+(.+))?$/i.exec(raw);
    if(current.step==='topic'&&!raw.startsWith('/')||search||current.step==='content'&&/^(?:me ajuda|pesquise|pesquisar|me ajude a escrever)$/.test(lower)){
      const title=search?.[1]?.trim()||(current.step==='topic'&&!search?raw:draft.title);
      if(!title||title.length>180||title.length<3)return stay(topicPrompt);
      if(!event.prepared)throw new DraftLookup(context,title);
      const proposal=event.prepared;
      if(!proposal.value)return stay('Não encontrei uma referência oficial suficiente para escrever esse texto. Tente um tema mais específico com /pesquisar e o assunto. O rascunho anterior continua como estava. Para escrever do zero, use /menu e escolha 2.');
      const next=changed(draft,proposal.value,who,'draft.researched',at);
      return stay(summary(next),'confirm',next);
    }
    if(current.step==='confirm'&&lower==='/editar')return stay('Envie o texto ajustado. Vou manter as fontes e a validade. Use /voltar para manter a versão anterior.','edit');
    if(current.step==='edit'){
      if(lower==='/voltar')return stay(summary(draft),'confirm');
      if(raw.startsWith('/')||raw.length<10||raw.length>3000)return stay('Envie o novo texto de 10 a 3.000 caracteres ou use /voltar.');
      const next=changed(draft,{content:raw},who,'draft.edited',at);
      return stay(summary(next),'confirm',next);
    }
    if(current.step==='topic')return stay(topicPrompt);
    if(lower==='/enviar'||current.step==='confirm'&&lower==='enviar') {
      if(current.step!=='confirm')return answer(role,'contribution','Conclua os campos antes de enviar.\n'+prompts[current.step],session(registration.id,'contribution',at,current.step,draft.id));
      if(draft.validUntil<ambassadorLocalDay(at))return answer(role,'contribution','A validade terminou. '+prompts.validUntil,session(registration.id,'contribution',at,'validUntil',draft.id));
      const next=changed(draft,{status:'pending',submittedAt:at},who,'contribution.submitted',at);
      return answer(role,'menu',`Contribuição ${next.id} enviada para revisão. Ela só entrará na base após aprovação.\n\n${menu}`,session(registration.id,'menu',at),next);
    }
    if(current.step==='confirm')return answer(role,'contribution','Use /enviar para confirmar ou /cancelar para descartar.\n'+summary(draft),session(registration.id,'contribution',at,'confirm',draft.id));
    let value,nextStep;
    try {
      if(current.step==='title'){value=text(raw,180,3);nextStep='content';}
      else if(current.step==='content'){value=text(raw,3000,10);nextStep='source';}
      else if(current.step==='source'){value=sourceText(raw);nextStep='validUntil';}
      else if(current.step==='validUntil'){value=untilDate(raw,at);nextStep='confirm';}
      else throw invalid();
    } catch(error) {
      if(error.code!=='ambassador_invalid_input')throw error;
      return answer(role,'contribution',error.message+'\n'+prompts[current.step],session(registration.id,'contribution',at,current.step,draft.id));
    }
    const next=changed(draft,{[current.step]:value},who,'draft.'+current.step,at);
    return stay(nextStep==='confirm'?summary(next):prompts[nextStep]+(nextStep==='content'?'\nSe preferir, use /pesquisar para eu preparar o texto com fontes oficiais.':''),nextStep,next);
  }
  if(current?.mode==='menu'&&lower==='1')return answer(role,'conversation','Modo conversa. Suas mensagens comuns não alimentam a base. Use /menu para voltar ao modo embaixador.',session(registration.id,'conversation',at));
  if(!current||greeting.test(lower))return answer(role,'menu',menu,session(registration.id,'menu',at));
  if(current.mode==='menu')return answer(role,'menu',menu,session(registration.id,'menu',at));
  return answer(role,'conversation','',session(registration.id,'conversation',at));
}

/** Only server adapters may call receiveTrusted after authenticating the transport. */
export function createAmbassadorService({repository,research,writer,readPage,now=Date.now}={}) {
  const prepare=createDraftResearch({research,writer,now});
  const ignoredTerms=new Set('sobre piria piri pirenopolis cidade voce quais quero como mais que uma para das dos nos por com tem saber fale conta essa esse qual'.split(' '));
  const admin=async actor=>{const user=await resolveActor(repository,actor);requireSuperadmin(user);return user;};
  const storage=()=>{if(!['listAmbassadorRecords','saveAmbassadorRecord','receiveAmbassadorEvent','reviewAmbassadorContribution','listAmbassadorKnowledge'].every(key=>typeof repository?.[key]==='function'))throw failure('A colaboração está temporariamente indisponível.','ambassador_unavailable',503);};
  const at=()=>{const date=new Date(now());if(!Number.isFinite(date.getTime()))throw invalid();return date.toISOString();};
  return {
    async listAdmin(actor) { const user=await admin(actor);storage();const rows=await repository.listAmbassadorRecords({actorUid:user.uid});return{ambassadors:rows.ambassadors.sort((a,b)=>a.name.localeCompare(b.name,'pt-BR')),contributions:rows.contributions.sort((a,b)=>b.updatedAt.localeCompare(a.updatedAt))}; },
    async saveAdmin(actor,raw) {
      const user=await admin(actor);storage();if(!plain(raw)||Object.keys(raw).some(key=>!['id','name','phone','active','expectedRevision'].includes(key))||typeof raw.active!=='boolean')throw invalid();
      const name=text(raw.name,120,2),phone=normalizeAmbassadorPhone(raw.phone),id=ambassadorPhoneId(phone),stamp=at();
      if(raw.id!==undefined&&raw.id!==id)throw invalid('O número não corresponde ao cadastro selecionado.');
      if(raw.expectedRevision!==undefined&&raw.expectedRevision!==null)assertId(raw.expectedRevision,'Revisão');
      const ambassador=await repository.saveAmbassadorRecord({actorUid:user.uid,id,build:previous=>{
        if(previous&&raw.expectedRevision!==previous.revision||!previous&&raw.expectedRevision!=null)throw revisionConflict();
        return{id,name,phone,active:raw.active,revision:randomUUID(),createdAt:previous?.createdAt||stamp,updatedAt:stamp,createdBy:previous?.createdBy||user.uid,updatedBy:user.uid};
      }});return{ambassador};
    },
    async reviewAdmin(actor,id,raw) {
      const user=await admin(actor);storage();assertId(id,'Contribuição');
      if(!plain(raw)||Object.keys(raw).some(key=>!['decision','note','expectedRevision'].includes(key))||!['approved','rejected'].includes(raw.decision))throw invalid();
      assertId(raw.expectedRevision,'Revisão');const decision=raw.decision,note=text(raw.note??'',1000,decision==='rejected'?3:0),expectedRevision=raw.expectedRevision,stamp=at();
      const contribution=await repository.reviewAmbassadorContribution({actorUid:user.uid,id,at:stamp,build:({current,target,author})=>{
        if(current.revision!==expectedRevision||current.status!=='pending')throw revisionConflict();
        if(decision==='approved'&&!author?.active)throw failure('O autor não está mais autorizado. Reative o cadastro antes de aprovar.','ambassador_author_inactive',409);
        const next=changed(current,{status:decision,reviewedAt:stamp,reviewedBy:user.uid,reviewNote:note},'admin:'+user.uid,'contribution.'+decision,stamp);
        let previous=null;
        if(decision==='approved'&&current.kind==='correction') {
          if(!target||target.authorId!==current.authorId||target.status!=='approved'||target.supersededBy||target.revision!==current.baseRevision)throw revisionConflict();
          previous=changed(target,{supersededBy:next.id},'admin:'+user.uid,'contribution.superseded',stamp);
        }
        return{contribution:next,target:previous};
      }});return{contribution};
    },
    // A routing hint only. The transaction always rechecks the registration,
    // including after reading a file or researching a topic.
    async handlesEditorialTurn(event){
      if(event.media?.kind==='document')return true;
      if(event.media||event.location||!/^55[1-9]\d{9,10}$/.test(event.phone))return false;
      const id=ambassadorPhoneId(event.phone);
      if(!(await repository.getAmbassadorRecord(id))?.active)return false;
      const command=fold(event.text.trim());
      if(greeting.test(command)||asksHelp.test(command)||/^\/(?:menu|pesquisar|minhas|material|contribuir|corrigir|rascunho|base|conversar|editar|enviar)\b/.test(command))return true;
      const current=await repository.getAmbassadorSession(id);
      return current?.mode==='contribution'||current?.mode==='menu'&&/^(?:[1-7]|\/sair|\/cancelar|https:\/\/\S+)$/.test(command);
    },
    async receiveTrusted(raw) {
      storage();if(!plain(raw)||raw.authenticated!==true||Object.keys(raw).some(key=>!['phone','id','text','authenticated','locationShared','document'].includes(key))||raw.locationShared!==undefined&&raw.locationShared!==true||raw.document!==undefined&&(raw.locationShared||raw.document?.kind!=='document'||typeof raw.document.load!=='function'))throw failure('Origem de mensagem não autenticada.','ambassador_untrusted_origin',403);
      const phone=normalizeAmbassadorPhone(raw.phone),messageId=text(raw.id,256,1),body=text(raw.text,7000),phoneId=ambassadorPhoneId(phone);
      const eventId=createHash('sha256').update(JSON.stringify(['whatsapp',phoneId,messageId])).digest('hex');
      const correction=/^\/corrigir\s+([A-Za-z0-9_-]{1,128})$/i.exec(body);
      const lookupId=correction?.[1]||(/^[A-Za-z0-9_-]{1,128}$/.test(body)?body:null);
      const input={phoneId,eventId,at:at(),lookupId,listOwn:/^(?:\/minhas(?: +\d{1,3})?|6)$/i.test(body)};
      const event={text:body,lookupId,locationShared:raw.locationShared===true,document:raw.document};
      try {return await repository.receiveAmbassadorEvent(input,context=>transition(context,event,input.at));}
      catch (request) {
        // No network calls in a retryable Firestore transaction. Recheck the
        // author, session, revision and event ID before committing the proposal.
        if(!(request instanceof DraftLookup))throw request;
        const material=request.material?await inspectMaterial({...request.material,readPage,now}):null;
        const value=material?.error?null:await prepare(material?.title||request.title,eventId,material?.fact).catch(()=>null);
        const stamp=at();
        return repository.receiveAmbassadorEvent({...input,at:stamp},context=>{
          if(!context.ambassador?.active)return answer('visitor','menu','O acesso à colaboração não está ativo.');
          if(context.draft?.revision!==request.revision||context.ambassador.revision!==request.registration||
             ['mode','draftId','step','updatedAt'].some(k=>context.session?.[k]!==request.session?.[k]))
            return answer('ambassador','menu','O rascunho mudou durante a consulta. Mantive a versão mais recente.',context.session||null);
          return transition(context,{...event,prepared:{value,notice:material?.notice,error:material?.error}},stamp);
        });
      }
    },
    async isAuthorizedPhone(phone) { storage();const id=ambassadorPhoneId(normalizeAmbassadorPhone(phone));if(typeof repository.getAmbassadorRecord!=='function')throw failure('A autorização está indisponível.','ambassador_unavailable',503);return(await repository.getAmbassadorRecord(id))?.active===true; },
    async publicKnowledge({query='',limit=10,now:observedAt}={}) {
      storage();query=text(query,1000);if(!Number.isInteger(limit)||limit<1||limit>20)throw invalid();
      const stamp=observedAt===undefined?at():new Date(observedAt).toISOString();
      const terms=[...new Set(fold(query).match(/[\p{L}\p{N}]{3,}/gu)||[])].filter(w=>!ignoredTerms.has(w));
      if(query.trim()&&!terms.length)return [];
      const values=await repository.listAmbassadorKnowledge({at:stamp});
      return values.map(value=>{
        const title=new Set(fold(value.title).split(' ')),body=new Set(fold(value.content).split(' '));
        return {value,score:terms.reduce((sum,term)=>sum+(title.has(term)?3:body.has(term)?1:0),0)};
      })
        .filter(entry=>terms.length===0||entry.score>0).sort((a,b)=>b.score-a.score||b.value.updatedAt.localeCompare(a.value.updatedAt)).slice(0,limit)
        .map(({value})=>Object.fromEntries(['id','title','content','source','validUntil','revision'].map(key=>[key,value[key]])));
    },
  };
}
