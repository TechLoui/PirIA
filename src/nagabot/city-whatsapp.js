import { internalDisclosure, privateAnswer, privateQuestion, privateReply } from './reply-privacy.js';
import {approvedPhoto,photoSelection,photoCaption,refusesPhotos,photoRequest,nextPhoto,shouldIllustrate} from './city-photos.js';
import {tripCommand} from './saved-trip.js';
import {tripReply,routeSummary} from './piri-trip.js';
import { createHash } from 'node:crypto';
import {serraReservationUrl} from './serra-checkout.js';
import { businessCoordinates, coordinates, mapsLink, directionsLink, straightLineMeters, distanceLabel, mediaIntent, chooseBusinesses, travelMode, fold } from './city-navigation.js';
import {createWhatsAppTyping} from './whatsapp-typing.js';
import {cityArtaxBooking,cityRoomChoice,cityRoomHandoff} from './city-booking.js';
import {artaxSearchUrl} from './artax-reservation-view.js';
import {isBookingDetailMessage} from './public-chat-selection.js';
import {linkFeedback, linkIntent, deliveredContent} from './conversation-links.js';
import {publicSerraUrl} from './serra-site.js';

const digest = value => createHash('sha256').update(value).digest('hex');
const clean = (value, limit) => typeof value === 'string' ? value.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '').trim().slice(0, limit) : '';
const safeUrl = value => { try { const url = new URL(value); return url.protocol === 'https:' && !url.username && !url.password ? url.href : ''; } catch { return ''; } };

function publicReferences(result){
  const pages=new Map();
  for(const row of (result.knowledgeSources||[]).slice(0,4)){
    const source=clean(row.source,500);
    const urls=(source.match(/https:\/\/[^\s]+/g)||[]).map(safeUrl).filter(Boolean);
    if(!urls.length&&source&&!/:\/\/|@/.test(source))pages.set(source,source);
    for(const url of urls)if(!pages.has(url))pages.set(url,[clean(row.title,180),url].filter(Boolean).join('\n'));
  }
  return pages;
}
const asksForSources=message=>/^(?:(?:por favor )?(?:me )?(?:ver|quero ver|manda|mande|mostra|mostre|envie|qual|quais|qual e|quais sao)?\s*(?:(?:o|a|os|as|suas?) )?(?:fontes?|referencias?|links? das? fontes?)(?: por favor)?|de onde (?:voce |vc )?(?:tirou|pegou|sabe) (?:isso|essa informacao))$/.test(fold(message));
function answerText(result,message='',noLinks=false) {
  const reply = clean(result?.reply, 6000);
  if (!reply) throw new Error('CITY_WHATSAPP_EMPTY_REPLY');
  const request=linkIntent(message);
  if(noLinks && !request && !asksForSources(message) && !result.bookingHandoff) return reply;
  const links = [];
  const pages=publicReferences(result);
  if(pages.size){
    // Preserve actionable links. Long bibliographies are available on request.
    const [first]=pages.keys();
    const showAll=asksForSources(message)||/\b(?:links?|enderecos? abaixo|publicacoes da|publicacoes do)\b/.test(fold(reply));
    if(showAll)links.push(...pages.values());
    else if(pages.size===1&&(!first.startsWith('https://')||result.knowledgeSources[0]?.id==='city-camara'))
      links.push(first);
    else links.push('Para ver as fontes, escreva “fontes”.');
  }
  const sources=(result.sources||[]).filter(row=>!result.focusedBusinessId||row.id===result.focusedBusinessId);
  for (const row of sources.slice(0, 3)) {
    if(sources.length>1 && !(' '+fold(message)+' ').includes(' '+fold(row.name)+' '))continue;
    let booking = safeUrl(row.booking?.reservationUrl);
    const artax=cityArtaxBooking(row,result.availability);
    const artaxHost=/^https:\/\/[a-z0-9-]+\.artaxnet\.com\/?$/.test(booking);
    if(artaxHost){
      // Pick the accommodation in chat before sharing a filtered link. A failed
      // quote may share only a search for the explicitly supplied stay.
      const handoff=result.bookingHandoff;
      booking=handoff?.businessId===row.id?artaxSearchUrl(handoff,row.booking.reservationUrl):artax&&!artax.available?artax.reservationUrl:'';
    }
    const experience=row.experienceBooking;
    if(row.isPartner===true&&row.category==='passeios'&&experience?.provider==='vagafogo'&&row.id===experience.businessId){
      const quote=result.experienceQuote;
      const href=quote?.businessId===row.id&&quote.available===true?quote.checkoutUrl:experience.checkoutUrl;
      try{const u=new URL(href);if(u.origin==='https://vagafogo.com.br'&&u.pathname==='/reservar'&&!u.username&&!u.password)booking=u.href;}catch{}
    }
    if(row.id==='diretorio-pousada-serra-do-jua'&&row.booking?.trustedExternalCheckout===true&&booking==='https://piritur.com.br/piria/reservar/?businessId=diretorio-pousada-serra-do-jua'&&result.availability?.businessId===row.id)booking=serraReservationUrl('https://piritur.com.br',row.id,Object.fromEntries(['arrival','departure','adults','kids','ages'].map(k=>[k,result.availability[k]])));
    // Retrieved candidates are context, not permission to advertise a link.
    const wantsBooking=request==='booking'||result.bookingHandoff?.businessId===row.id||
      result.availability?.businessId===row.id||result.experienceQuote?.businessId===row.id&&result.experienceQuote.available===true;
    const bookingLabel=artaxHost?'Conferir datas':'Reservar';
    const site=publicSerraUrl(safeUrl(row.website));
    const channel=request==='instagram'&&safeUrl(row.instagram)?'Instagram: '+safeUrl(row.instagram):
      request==='site'&&site?'Site: '+site:booking&&wantsBooking?bookingLabel+': '+booking:'';
    if (channel && reply.includes(channel.slice(channel.indexOf(': ')+2)))continue;
    const channels=channel?[channel]:[];
    if (channels.length) links.push(`${clean(row.name, 160)}\n${channels.join('\n')}`);
  }
  let output = reply;
  for (const link of [...new Set(links)]) if (output.length + link.length + 2 <= 11500) output += '\n\n' + link;
  return output;
}

/** Internal adapter only. Call from the verified platform socket, never from an
 * HTTP body claiming to own a number. Conversations live in bounded memory and
 * are never sent to the editorial knowledge store. Disabled until rollout. */
export function createCityWhatsApp({ settleMs=0, trips, ambassadors, publicChat, sendText, sendImage, sendLocation, typing:sendTyping, waitImpl,randomImpl=Math.random,timers=globalThis,loadPhoto, getBusiness, routes, localRoutes=false, enabled = false, pilotOnly = true, now = Date.now } = {}) {
  const queues = new Map(),recent=new Map(), histories = new Map(),typingTurns=new Set(),latest=new Map();let closed=false;
  const ttl = 30 * 60_000;
  const sweep = setInterval(() => {
    for(const [id,at] of recent)if(at+120000<=now())recent.delete(id);
    for (const [phone, entry] of histories) {
      if (entry.at + ttl <= now()) histories.delete(phone);
      else if (entry.originAt + ttl <= now()) { delete entry.origin; delete entry.originAt; }
    }
  }, 1000);
  sweep.unref?.();
  function prune() {
    for (const [key, entry] of histories) if (entry.at + ttl <= now()) histories.delete(key);
    while (histories.size >= 500) histories.delete(histories.keys().next().value);
  }
  const entryFor = phone => {
    const saved = histories.get(phone);
    if (!saved || saved.at + ttl <= now()) { histories.delete(phone); return { messages: [], sources: [] }; }
    if (saved.originAt + ttl <= now()) { delete saved.origin; delete saved.originAt; }
    return saved;
  };
  const remember = (phone, value) => { prune(); histories.set(phone, { ...value, at: now() }); };
  const permitted = async phone => !closed&&(!pilotOnly || typeof ambassadors.isAuthorizedPhone !== 'function' || await ambassadors.isAuthorizedPhone(phone));
  async function refresh(records) {
    const rows = [];
    for (const record of records.slice(0, 4)) {
      const fresh = typeof getBusiness === 'function' ? record.id && await getBusiness(record.id) : record;
      if (fresh && (!fresh.publicationStatus || fresh.publicationStatus === 'published')) rows.push(fresh);
    }
    return rows;
  }
  async function routeText(business, origin, mode) {
    const link = directionsLink(business, origin, mode), destination = businessCoordinates(business);
    if (!origin) return `Para calcular a distância até ${business.name}, compartilhe sua localização atual pelo clipe do WhatsApp → Localização. Ela fica somente nesta conversa por até 30 minutos. Para removê-la antes, escreva “apague minha localização”.\nAbrir rota no Google Maps: ${link}`;
    if (!destination) return `Ainda não tenho coordenadas conferidas de ${business.name} para calcular a distância com segurança. Confira o destino no Google Maps:\n${link}`;
    if (routes?.status?.().configured === true) {
      try {
        const result = await routes.compute({ origin, destination, mode });
        if (Number.isFinite(result.distanceMeters) && result.distanceMeters >= 0 && Number.isFinite(result.durationSeconds) && result.durationSeconds >= 0) {
          const transport = { driving: 'de carro', walking: 'a pé', bicycling: 'de bicicleta' }[mode];
          return `${business.name}: ${distanceLabel(result.distanceMeters)} ${transport}, aproximadamente ${Math.max(1, Math.ceil(result.durationSeconds / 60))} min. Estimativa do Google Maps, sem trânsito em tempo real; confira as condições e o acesso.\nAbrir rota: ${link}`;
        }
      } catch { /* A failed or unconfigured route never becomes invented road distance. */ }
    }
    if (localRoutes && mode==='driving') {
      const summary=routeSummary(origin,{...destination,name:business.name},mode,[],false,true);
      if(summary)return summary;
    }
    return `${business.name}: cerca de ${distanceLabel(straightLineMeters(origin, destination))} em linha reta. Isso não representa a distância por estrada nem o tempo de viagem. Confira o trajeto no Google Maps:\n${link}`;
  }
  async function deliverPhoto(phone,eventId,business,message,state,current,{automatic=false,caption='',next=false,roomName}={}) {
    const permittedNow=async()=>current()&&await permitted(phone)&&current();
    const fresh=async()=>typeof getBusiness==='function'?getBusiness(business.id):business;
    const visible=b=>b?.id===business.id&&(!b.publicationStatus||b.publicationStatus==='published')&&
      (!b.commercialVisibleUntil||Date.parse(b.commercialVisibleUntil)>now())&&(!automatic||b.isPartner===true);
    const unavailable='Ainda não tenho uma foto autorizada para esse pedido.';
    const failed='Não consegui enviar a foto agora. Quer tentar de novo?';
    if(typeof loadPhoto!=='function'||typeof sendImage!=='function')return {error:unavailable};
    try {
      const live=await fresh();
      if(!visible(live)||!await permittedNow())return {error:unavailable};
      const {photos,relevant}=photoSelection(live,message);
      const previous=state.album?.id===live.id?state.album:null;
      const seen=previous?.seen||[];
      const pool=roomName?photos.filter(p=>fold(p.caption)===fold(roomName)):next?photos:relevant;
      if(!pool.length)return {error:unavailable};
      const photo=automatic?(seen.includes(pool[0].url)?null:pool[0]):pool.find(p=>!seen.includes(p.url))||(!next?pool[0]:null);
      if(!photo)return {error:'Já mostrei todas as fotos disponíveis de '+live.name+'. Quer rever alguma?'};
      const credit=photoCaption(live,photo);
      const text=[caption,credit].filter(Boolean).join('\n\n');
      if(text.length>1000)return {error:failed};
      const bytes=await loadPhoto(photo);
      if(!bytes||!current())return {error:failed};
      const latest=await fresh();
      if(!visible(latest)||!latest.photos?.some(p=>approvedPhoto(p)&&p.url===photo.url&&p.attribution===photo.attribution&&p.caption===photo.caption&&p.sourceUrl===photo.sourceUrl)||!await permittedNow())return {error:unavailable};
      await sendImage({phone,bytes,caption:text,idempotencyKey:'piria-city-'+digest(phone+':'+eventId)+'-photo-'+digest(live.id).slice(0,12)});
      recordDelivery(phone,state,text);
      if(current()){
        state.album={id:live.id,seen:[...new Set([...seen,photo.url])].slice(-12)};
        state.justSentPhoto=true;
        remember(phone,state);
      }
      return {sent:true};
    }catch{return {error:failed};}
  }
  async function extras(phone, eventId, selected, intent, state, mode,current=()=>true) {
    const key = suffix => 'piria-city-' + digest(phone + ':' + eventId) + '-' + suffix;
    const allowed=async()=>current()&&await permitted(phone);
    const say = async (text, suffix) => {
      if (!await allowed()) return;
      await sendText({phone,text,idempotencyKey:key(suffix)});
      recordDelivery(phone,state,text);
    };
    for (const [index, business] of selected.slice(0, 3).entries()) {
      if (!await allowed()) return;
      if (intent.photo) {
        const result=await deliverPhoto(phone,eventId,business,intent.request||'',state,current,{next:intent.next,roomName:intent.roomName});
        if(result.error)await say(result.error,'photo-error-'+index);
      }
      if ((intent.map || intent.route) && await allowed()) {
        const point = businessCoordinates(business);
        if (point && typeof sendLocation === 'function') await sendLocation({ phone, ...point, name: clean(business.name, 160), address: clean(business.address, 400), idempotencyKey: key('location-' + index) });
        else if (intent.map) await say(`${business.name}\n${clean(business.address, 400)}\nBuscar no Google Maps: ${mapsLink(business)}\nConfirme o endereço antes de sair.`, 'map-' + index);
      }
    }
    if (intent.route && selected.length) {
      // An explicit request comparing two businesses uses the first as origin.
      const comparing = intent.between && selected.length === 2;
      const between = comparing && businessCoordinates(selected[0]);
      if (comparing && !between) { await say(`Ainda não tenho coordenadas conferidas de ${selected[0].name} para calcular esse trajeto. Confira a origem e o destino no Google Maps.`, 'missing-origin'); return; }
      const destinations = comparing ? selected.slice(1) : selected.slice(0, 3);
      if (!between && !state.origin) {state.pending={ids:selected.map(row=>row.id),mode};remember(phone,state);}
      for (const [index, business] of destinations.entries()) await say(await routeText(business, between || state.origin, mode), 'route-' + index);
    }
  }
  const historyWith=(history,...turns)=>{const messages=[...(history||[]),...turns].slice(-8);while(messages.reduce((sum,row)=>sum+row.content.length,0)>12000)messages.shift();return messages;};
  function recordDelivery(phone,state,text) {
    if(closed)return;
    const content=deliveredContent(text);
    state.messages=historyWith(state.messages,{role:'assistant',content});
    if(/https?:\/\//i.test(content)){
      const question=state.messages.findLast(m=>m.role==='user')?.content||'';
      state.lastLink={requested:!!linkIntent(question)||asksForSources(question)};
    }
    remember(phone,state);
  }
  async function handle(event, phone, eventId,revision) {
    if(closed)return{handled:false,reason:'closed'};
    // The service rechecks the live registry and deduplicates the verified ID
    // transactionally, including across process restarts.
    const shared = coordinates(event.location);
    const receivedDocument=event.media?.kind==='document';
    const routed = await ambassadors.receiveTrusted({ phone, id: eventId, text: shared ? '' : event.text, authenticated: true, ...(shared ? { locationShared: true } : receivedDocument?{document:event.media}:{}) });
    if (routed.duplicate) return { handled: false, duplicate: true };
    if (pilotOnly && routed.role !== 'ambassador' && !(typeof ambassadors.isAuthorizedPhone === 'function' && await ambassadors.isAuthorizedPhone(phone))) { histories.delete(phone); return { handled: false, reason: 'outside_pilot' }; }
    const current=()=>!closed&&latest.get(phone)===revision&&revision.isLive();
    // Give a visitor a moment to finish a burst. Commands, contributions and
    // location shares are handled independently, never concatenated into a prompt.
    if(settleMs>0&&current()&&!shared&&routed.route==='conversation'&&!routed.reply&&!event.text.startsWith('/')){
      await new Promise(resolve=>timers.setTimeout(resolve,Math.min(settleMs,1500)));
    }
    if(!revision.isLive()||closed)return {handled:false,reason:'stale'};
    if(routed.route==='conversation'&&!routed.reply&&!current()){
      const state=entryFor(phone);if(event.text.trim()&&event.text.length<=1000)remember(phone,{...state,fragments:[...(state.fragments||[]),event.text].slice(-7),messages:historyWith(state.messages,{role:'user',content:event.text})});
      return{handled:false,reason:'superseded'};
    }
    const turn=createWhatsAppTyping({typing:typeof sendTyping==='function'?value=>sendTyping({phone,...value}):undefined,allowed:async()=>await permitted(phone)&&(routed.route!=='conversation'||current()),now,waitImpl,random:randomImpl,timers});typingTurns.add(turn);
    try{
    await turn.start();if(!await permitted(phone))return{handled:false,reason:'outside_pilot'};
    let reply = privateQuestion(event.text) ? privateReply : routed.reply;
    let state = entryFor(phone), selected = [], intent = mediaIntent(event.text), mode = travelMode(event.text);
    let illustration,mediaOnly=false,skipHistory=false;
    if (routed.route==='conversation'&&!reply&&!shared) {
      const feedback=linkFeedback(event.text,state.lastLink,state.lastLink?.requested);
      if(feedback){
        state.noLinks=true;
        state.messages=historyWith(state.messages,{role:'user',content:clean(event.text,1000)});
        reply=feedback;
      }
    }
    const asked=photoRequest(event.text);
    const another=state.album&&state.album.id===state.focusedBusinessId&&(asked||state.justSentPhoto)&&nextPhoto(event.text);
    if(refusesPhotos(event.text))state.textOnly=true;
    if(asked)state.textOnly=false;
    state.justSentPhoto=false;
    intent.photo=asked||!!another;
    if(intent.photo){intent.request=event.text;intent.next=!!another;}
    state.sources=(state.sources||[]).filter(row=>!row.commercialVisibleUntil||Date.parse(row.commercialVisibleUntil)>now());
    if(state.focusedBusinessId&&!state.sources.some(row=>row.id===state.focusedBusinessId)){state.focusedBusinessId=undefined;state.availability=undefined;state.choiceIntent=undefined;state.pending=undefined;remember(phone,state);}
    if(routed.route==='conversation'&&!reply&&!shared&&state.references?.length&&asksForSources(event.text)){
      reply=state.references.join('\n\n');
    }
    if(trips&&routed.route==='conversation'&&!reply&&!shared){
      try{
        const command=await tripCommand({store:trips,phone,message:event.text,state,getBusiness,now});
        if(command){
          reply=command.reply;
          if(command.clear){histories.delete(phone);state={sources:[],messages:[]};skipHistory=true;}
          if(command.state){state=command.state;remember(phone,state);}
        }
      }catch{reply='Não consegui concluir essa ação na viagem salva. Tente novamente em instantes.';}
    }
    const choosing=state.choiceIntent && /^(?:(?:a|o|opcao|numero) )?(?:primeir[oa]|segund[oa]|terceir[oa]|quart[oa]|[1-4])(?: opcao)?$/.test(fold(event.text));
    if (choosing) { intent = state.choiceIntent; mode = state.choiceMode; }
    if (routed.route === 'conversation' && !reply && intent.forget) {
      delete state.origin; delete state.originAt; delete state.pending;
      remember(phone, state); reply = 'Sua localização foi removida desta conversa.';
    } else if (routed.route === 'conversation' && !reply && shared) {
      state = { ...state, origin: shared, originAt: now() }; remember(phone, state);
      const prior=state.messages.at(-1);
      if(localRoutes&&!state.pending&&prior?.role==='assistant'&&prior.content.startsWith('De onde você vai sair?')){
        const previous=state.messages.findLast(row=>row.role==='user');
        if(previous)reply=tripReply({message:previous.content},[],shared);
        if(reply) {state.messages=[];remember(phone,state);}
      }
      if (state.pending) {
        selected = (await refresh(state.sources)).filter(row => state.pending.ids.includes(row.id));
        mode = state.pending.mode; intent = { route: true };
        delete state.pending; remember(phone, state);
      }
      if(!reply)reply = selected.length ? 'Vou usar a localização que você compartilhou para este trajeto.' : 'Localização recebida. Vou usá-la somente nesta conversa por até 30 minutos. Para qual lugar você quer ir? Para removê-la antes, escreva “apague minha localização”.';
    } else if (routed.route === 'conversation' && !reply) {
      const focused=state.sources?.find(source=>source.id===state.focusedBusinessId);
      if(localRoutes&&state.origin&&!state.choiceIntent&&(intent.route||!focused))reply=tripReply({message:event.text},[],state.origin);
      if(!reply&&!intent.photo&&!intent.map&&!intent.route&&!state.choiceIntent){
        reply=cityRoomHandoff(focused,state.availability,event.text);
        if(reply&&state.availability?.expiresAt&&!(Date.parse(state.availability.expiresAt)>now())){
          state.availability=undefined;
          reply='Essa cotação venceu. Responda “consultar” para atualizar as vagas e os valores.';
        }
      }
      if(reply&&!intent.route&&!reply.includes('google.com/maps/')){state.messages=historyWith(state.messages,{role:'user',content:event.text});remember(phone,state);}
      const wantsExtra = intent.photo || intent.map || intent.route;
      const contextual = /\b(dela|dele|desse|dessa|primeiro|primeira|segundo|segunda|terceiro|terceira|quarta)\b/.test(fold(event.text)) || /^(?:me )?(?:manda|mande|envie|quero|mostra|mostre)?\s*(?:uma )?(?:foto|fotos|localizacao|endereco|onde fica|como chego|como chegar|qual a distancia|quanto tempo)(?: a pe| de carro| de bicicleta)?\s*\??$/i.test(fold(event.text));
      const named = (state.sources || []).some(row => fold(event.text).includes(fold(row.name)));
      const room=focused&&intent.photo&&state.availability?.businessId===focused.id&&
        cityRoomChoice(fold(event.text).replace(/^.*?\b(?:fotos?|imagem|imagens) (?:d[ao] |de )?/,''),state.availability.rates||[]);
      if(room)intent.roomName=intent.request=room.roomName;
      const albumQuestion=focused&&intent.photo&&(another||room||photoSelection(focused,event.text).matched)&&
        !/\b(pousada|hotel|restaurante|reservar|custa|preco|tarifa|quanto|tem vaga|disponibilidade)\b/.test(fold(event.text));
      if (!reply&&wantsExtra && (contextual || named || choosing || albumQuestion) && state.sources?.length) {
        const fresh=await refresh(state.sources);
        selected = albumQuestion&&!choosing?fresh.filter(x=>x.id===focused.id):chooseBusinesses(event.text,fresh);
        if(selected.length){
          state.choiceIntent=undefined;
          mediaOnly=intent.photo&&!intent.map&&!intent.route;
          reply = 'Confira ' + selected.map(row => row.name).join(' e ') + '.';
        }else if(!fresh.length){
          reply='Esse lugar não está disponível para consulta agora.';
        }else{
          state.choiceIntent=intent;state.choiceMode=mode;state.sources=fresh;remember(phone,state);
          reply='Qual destes lugares você quer ver?\n'+fresh.map((row,i)=>(i+1)+'. '+row.name).join('\n');
        }
      }
    }
    if (routed.route === 'conversation' && !reply) {
      prune();
      const message = clean(event.text, 2001);
      if (message.length > 1000) reply = 'Para conversar com a PirIA, envie uma mensagem de até 1.000 caracteres. Para colaborar, use /contribuir.';
      else {
        const history = state.messages;
        try {
          let researchNotice,noticeTimer,looking=false,updatedStay=state.stay;
          const onResearch=progress=>{
            if(progress.phase!=='searching'){
              looking=false;
              if(noticeTimer!=null)timers.clearTimeout(noticeTimer);
              return;
            }
            if(noticeTimer!=null||!current())return;
            looking=true;
            noticeTimer=timers.setTimeout(()=>{
              researchNotice=(async()=>{
                if(looking&&current()&&await permitted(phone)&&looking&&current())
                  await sendText({phone,text:'Vou conferir esse detalhe pra você.',idempotencyKey:'piria-city-'+digest(phone+':'+eventId)+'-research'});
              })().catch(()=>{});
            },3000);
            noticeTimer?.unref?.();
          };
          let result;
          try{
            result=await publicChat.chat({message,history,requestId:'wa_'+digest(phone+':'+eventId),...(state.focusedBusinessId?{focusBusinessId:state.focusedBusinessId}:{})},
              {channel:'whatsapp',stayContext:state.stay,fragments:state.fragments,onStay:draft=>{updatedStay=draft;},onResearch});
          }finally{
            looking=false;
            if(noticeTimer!=null)timers.clearTimeout(noticeTimer);
            if(researchNotice)await researchNotice;
          }
          delete state.fragments;
          if(!revision.isLive()||closed)return {handled:false,reason:'stale'};
          if(internalDisclosure(result.reply))result=privateAnswer();
          state.references=[...publicReferences(result).values()];
          reply = answerText(result,message,state.noLinks);
          const sources = Array.isArray(result.sources) ? result.sources.slice(0, 4) : [];
          const focusedBusinessId=typeof result.focusedBusinessId==='string'&&sources.some(row=>row.id===result.focusedBusinessId)?result.focusedBusinessId:undefined;
          if(!result.projectTopic){
            state.stay=updatedStay?.businessId===focusedBusinessId?updatedStay:undefined;
            if(!state.stay)delete state.saveRequest;
          }
          if(trips&&result.availability?.available&&!state.saveHint&&sources.some(x=>x.id===focusedBusinessId&&x.isPartner)){
            reply+='\n\nPara guardar a viagem por 7 dias, use /salvar viagem.';
            state.saveHint=true;
          }
          const changedStay=isBookingDetailMessage(message)||/\b(?:mudar|alterar|trocar|corrigir|data|datas|dia|dias|entrada|saida|adultos|criancas|pessoas|hospedes)\b/.test(fold(message))||/\d{1,2}[/-]\d{1,2}/.test(message);
          if (!result.projectTopic) state = { ...state, sources,focusedBusinessId,availability:result.availability?.businessId===focusedBusinessId?result.availability:state.focusedBusinessId===focusedBusinessId&&!changedStay?state.availability:undefined,pending: undefined, choiceIntent: undefined };
          if (!result.projectTopic && (intent.photo || intent.map || intent.route)) {
            selected = chooseBusinesses(message, await refresh(sources));
            if(selected.length&&intent.photo&&!intent.map&&!intent.route&&/^Aqui (?:está uma foto|estão as fotos) d[aeo] |^Ainda não tenho (?:uma foto desse detalhe|fotos autorizadas)/i.test(reply))mediaOnly=true;
            if (!selected.length && sources.length) { state.choiceIntent = intent; state.choiceMode = mode; reply += '\n\nQual desses lugares você quer ver? Diga o nome ou “primeiro”, “segundo”…'; }
          }else if(!result.projectTopic&&!state.textOnly&&!result.availability&&!result.bookingHandoff&&!result.experienceQuote&&sources.length===1&&
            sources[0].id===focusedBusinessId&&sources[0].photos?.length&&shouldIllustrate(sources[0],message,reply)){
            illustration=sources[0];
          }
          state.messages = historyWith(history,{role:'user',content:message}); remember(phone, state);
        } catch {
          state.messages=historyWith(history,{role:'user',content:message});remember(phone,state);
          reply = 'Não consegui consultar essa informação agora. Pode tentar de novo daqui a pouco?';
        }
      }
    } else if (routed.route !== 'conversation' || routed.reply) histories.delete(phone);
    if (!reply) return { handled: false };
    if(routed.route==='conversation'&&!current())return{handled:false,reason:'superseded'};
    if(routed.route==='conversation'&&selected.length===1){state.focusedBusinessId=selected[0].id;remember(phone,state);}
    await turn.complete(reply);
    if(routed.route==='conversation'&&!current())return{handled:false,reason:'superseded'};
    if (pilotOnly && typeof ambassadors.isAuthorizedPhone === 'function' && !await ambassadors.isAuthorizedPhone(phone)) { histories.delete(phone); return { handled: false, reason: 'outside_pilot' }; }
    if(!await permitted(phone))return{handled:false,reason:'outside_pilot'};
    if(routed.route==='conversation'&&!current())return{handled:false,reason:'superseded'};
    if(illustration){
      const image=await deliverPhoto(phone,eventId,illustration,event.text,state,current,{automatic:true,caption:reply});
      if(image.sent)return {handled:true,route:routed.route,role:routed.role};
      if(!current()||!await permitted(phone)||!current())return {handled:false,reason:'superseded'};
    }
    if(!mediaOnly){
      await sendText({ phone, text: reply, idempotencyKey: 'piria-city-' + digest(phone + ':' + eventId) });
      if(routed.route==='conversation'&&!routed.reply&&!skipHistory)recordDelivery(phone,state,reply);
    }
    await turn.stop();
    if (selected.length) await extras(phone, eventId, selected, intent, state, mode,current);
    return { handled: true, route: routed.route, role: routed.role };
    }finally{await turn.stop();typingTurns.delete(turn);}
  }
  return {
    status: () => ({ enabled: enabled === true, pilotOnly: pilotOnly !== false }),
    async receive(event,isLive=()=>true) {
      if (enabled !== true||closed) return { handled: false, reason: 'disabled' };
      // platform-whatsapp already resolves LID identities to personal E.164
      // numbers and excludes groups, self messages and non-text events.
      const phone = event?.phone, eventId = event?.id;
      if (typeof phone !== 'string' || !/^\d{10,15}$/.test(phone) || typeof eventId !== 'string' || !eventId || eventId.length > 200 || typeof event?.text !== 'string' || (!event.text.trim() && !coordinates(event.location)&&event.media?.kind!=='document') || event.location !== undefined && !coordinates(event.location) || event.text.length > 2000 || event.fromMe || event.jid?.endsWith('@g.us')) return { handled: false, reason: 'invalid_event' };
      const previous = queues.get(phone);
      const receipt=digest(phone+':'+eventId);
      if(recent.has(receipt)||previous?.ids.has(eventId))return{handled:false,duplicate:true};
      if (queues.size >= 100 && !previous || previous?.depth >= 10) return { handled: false, reason: 'busy' };
      if(recent.size>=4096)recent.delete(recent.keys().next().value);
      recent.set(receipt,now());
      const revision={eventId,isLive},entry = { depth: (previous?.depth || 0) + 1,ids:new Set([...(previous?.ids||[]),eventId]) };latest.set(phone,revision);
      entry.promise = (previous?.promise || Promise.resolve()).catch(() => {}).then(() => handle(event, phone, eventId,revision));
      queues.set(phone, entry);
      try { return await entry.promise; }
      catch(error){recent.delete(receipt);throw error;}
      finally { if (queues.get(phone) === entry){queues.delete(phone);latest.delete(phone);} }
    },
    close() {closed=true; clearInterval(sweep); histories.clear();latest.clear();recent.clear();for(const turn of typingTurns)void turn.stop();},
  };
}
