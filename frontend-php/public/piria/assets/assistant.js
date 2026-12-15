(() => {
  'use strict';
  const launcher = document.getElementById('assistant-launcher');
  const dialog = document.getElementById('assistant-dialog');
  if (!launcher || !dialog) return;
  const closeButton = document.getElementById('assistant-close');
  const form = document.getElementById('assistant-form');
  const input = document.getElementById('assistant-input');
  const send = document.getElementById('assistant-send');
  const messages = document.getElementById('assistant-messages');
  const scroll = document.getElementById('assistant-scroll');
  const suggestions = document.getElementById('assistant-suggestions');
  const chips = [...dialog.querySelectorAll('[data-assistant-question]')];
  const typing = document.getElementById('assistant-typing');
  const status = document.getElementById('assistant-status');
  const notice = document.getElementById('assistant-notice');
  const noticeText = document.getElementById('assistant-notice-text');
  const retry = document.getElementById('assistant-retry');
  const base = new URL(launcher.dataset.assistantBase || '.', document.baseURI);
  if (base.origin !== location.origin) return;
  const endpoint = new URL('api/chat.php', base);
  const progressEndpoint = new URL('api/chat-progress.php', base);
  const activity = document.createElement('div');activity.className='assistant-research-activity';activity.hidden=true;activity.setAttribute('role','status');activity.setAttribute('aria-live','polite');
  const activityText=document.createElement('p'),activityTime=document.createElement('span');activityTime.className='assistant-question-timer';activityTime.setAttribute('aria-hidden','true');activity.append(activityText,activityTime);typing.before(activity);
  const portrait = new URL('assets/brand/chat/piria-avatar.webp', base).href;
  const greeting = messages.querySelector('.assistant-message-piria');
  const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true;
  const state = { available: null, statusAt: 0, checking: null, busy: false, history: [], focusBusinessId: '', maxChars: 1000, maxHistory: 8, failed: null, retryMode: 'availability', viewportFrame: 0, introduction: 'idle', introductionTimer: 0, followLatest: true };
  // The welcome is local: opening the panel never spends a model request.
  if (greeting) greeting.hidden = true;
  suggestions.hidden = true;

  function node(tag, className, text) {
    const item = document.createElement(tag);
    if (className) item.className = className;
    if (text !== undefined) item.textContent = String(text);
    return item;
  }
  function https(value) {
    if (typeof value !== 'string' || value.length > 2048) return null;
    try { const url = new URL(value); return url.protocol === 'https:' && !url.username && !url.password ? url.href : null; } catch { return null; }
  }
  function scrollToLatest(force = false) {
    if (dialog.open && (force || state.followLatest)) {
      scroll.scrollTop = scroll.scrollHeight;
      state.followLatest = true;
    }
  }
  scroll.addEventListener('scroll', () => { state.followLatest = scroll.scrollHeight - scroll.scrollTop - scroll.clientHeight < 80; }, { passive: true });
  function finishIntroduction() {
    clearTimeout(state.introductionTimer);
    state.introductionTimer = 0;
    if (state.introduction === 'done') return;
    state.introduction = 'done';
    if (greeting) { greeting.hidden = false; greeting.classList.add('is-new'); }
    suggestions.hidden = state.history.length > 0 || state.busy;
    controls();
    scrollToLatest();
  }
  function introduce() {
    if (state.introduction !== 'idle') return;
    state.introduction = 'typing';
    controls();
    if (reducedMotion || !greeting) finishIntroduction();
    else state.introductionTimer = setTimeout(finishIntroduction, 850);
  }
  function setNotice(message = '', mode = 'availability') {
    notice.hidden = !message;
    noticeText.textContent = message;
    state.retryMode = mode;
    retry.disabled = state.busy || Boolean(state.checking);
  }
  function controls() {
    const locked = state.available !== true || state.busy;
    input.disabled = locked;
    send.disabled = locked || !input.value.trim();
    chips.forEach(chip => { chip.disabled = locked; });
    messages.querySelectorAll('.assistant-other-partners').forEach(button => { button.disabled = locked; });
    retry.disabled = state.busy || Boolean(state.checking);
    typing.hidden = !state.busy && state.introduction !== 'typing';
    form.setAttribute('aria-busy', String(state.busy));
    messages.setAttribute('aria-busy', String(state.busy || state.introduction === 'typing'));
    if (state.busy) status.textContent = 'A PirIA está preparando sua resposta…';
    else if (state.introduction === 'typing') status.textContent = 'A PirIA está digitando…';
    else if (state.checking || state.available === null) status.textContent = 'Conectando à PirIA…';
    else if (state.failed) status.textContent = 'Sua mensagem está aqui para tentar novamente.';
    else if (state.available === true) status.textContent = state.history.length ? 'O que mais você quer descobrir?' : 'Escolha uma sugestão ou escreva sua pergunta.';
    else status.textContent = 'Você pode tentar novamente em instantes.';
  }
  function fitInput() {
    input.style.height = 'auto';
    input.style.height = Math.min(104, input.scrollHeight) + 'px';
  }
  function syncViewport() {
    state.viewportFrame = 0;
    if (!dialog.open) return;
    const viewport = window.visualViewport;
    dialog.style.setProperty('--assistant-vh', (viewport?.height || window.innerHeight) + 'px');
    dialog.style.setProperty('--assistant-vtop', (viewport?.offsetTop || 0) + 'px');
    scrollToLatest(document.activeElement === input);
  }
  function scheduleViewport() { if (!state.viewportFrame) state.viewportFrame = requestAnimationFrame(syncViewport); }
  window.visualViewport?.addEventListener('resize', scheduleViewport, { passive: true });
  window.visualViewport?.addEventListener('scroll', scheduleViewport, { passive: true });
  window.addEventListener('resize', scheduleViewport, { passive: true });

  async function availability(force = false) {
    if (state.checking) return state.checking;
    if (!force && state.statusAt && Date.now() - state.statusAt < 10000) { controls(); return state.available; }
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 12000);
    status.textContent = 'Preparando sua conversa…';
    state.available = null;
    setNotice();
    controls();
    state.checking = (async () => {
      try {
        const response = await fetch(endpoint, { method: 'GET', headers: { Accept: 'application/json' }, credentials: 'same-origin', redirect: 'error', signal: controller.signal });
        const data = await response.json();
        if (!response.ok || typeof data.available !== 'boolean') throw new Error('unavailable');
        state.available = data.available;
        if (Number.isSafeInteger(data.limits?.maxMessageChars)) state.maxChars = Math.max(1, Math.min(1000, data.limits.maxMessageChars));
        if (Number.isSafeInteger(data.limits?.maxHistoryMessages)) state.maxHistory = Math.max(1, Math.min(8, data.limits.maxHistoryMessages));
        input.maxLength = state.maxChars;
        if (state.available) { setNotice(); status.textContent = 'Vamos descobrir Piri?'; }
        else { setNotice('A conversa com a PirIA está indisponível no momento. Tente novamente em instantes.'); status.textContent = 'Voltamos a conversar assim que estiver disponível.'; }
      } catch {
        state.available = false;
        setNotice('Não consegui preparar a conversa agora. Você pode tentar novamente.');
        status.textContent = 'Sua mensagem permanece aqui.';
      } finally {
        clearTimeout(timeout);
        state.statusAt = Date.now();
        state.checking = null;
        controls();
      }
      return state.available;
    })();
    return state.checking;
  }
  function bubble(role, text) {
    const article = node('article', 'assistant-message is-new assistant-message-' + (role === 'user' ? 'user' : 'piria'));
    if (role !== 'user') { const avatar = node('img', 'assistant-message-avatar'); avatar.src = portrait; avatar.alt = ''; avatar.width = 31; avatar.height = 31; article.append(avatar); }
    const content = node('div', 'assistant-message-content');
    const body=node('p','');
    if(role==='user')body.textContent=text;
    else{const parts=String(text).replace(/\\\*/g,'*').split(/(\*\*[^*\n]{1,300}\*\*)/g);for(const part of parts)body.append(part.startsWith('**')&&part.endsWith('**')?node('strong','assistant-inline-strong',part.slice(2,-2)):node('span','',part));}
    const timestamp=node('time','assistant-message-time',new Intl.DateTimeFormat('pt-BR',{timeZone:'America/Sao_Paulo',hour:'2-digit',minute:'2-digit'}).format(new Date()));timestamp.dateTime=new Date().toISOString();
    const heading=node('div','assistant-message-heading');heading.append(node('strong','',role==='user'?'Você':'PirIA'),timestamp);content.append(heading,body);
    article.append(content);
    messages.append(article);
    return { article, content };
  }
  function motorUrl(source){
    if((source?.isPartner!==true&&source?.booking?.trustedExternalCheckout!==true)||source.category!=='hospedagem'||source.booking?.confirmationMode!=='external_motor')return '';
    const href=https(source.booking.reservationUrl);if(!href)return '';
    if(source.id==='diretorio-pousada-serra-do-jua'&&source.booking.trustedExternalCheckout===true&&source.booking.testOnly===true&&href==='https://piritur.com.br/piria/reservar/?businessId=diretorio-pousada-serra-do-jua')return href;
    try{const url=new URL(href),official=new URL(https(source.website));return !url.port&&(url.origin===official.origin||url.hostname.endsWith('.artaxnet.com'))?url.href:'';}catch{return '';}
  }
  function addAvailability(content,availability,sources){
    if(!availability||!Array.isArray(sources))return '';
    const source=sources.find(source=>source.id===availability.businessId),url=motorUrl(source);
    if(!url||availability.reservationUrl!==url||availability.currency!=='BRL'||!Array.isArray(availability.rates)||availability.rates.length>4||!/^\d{4}-\d{2}-\d{2}$/.test(availability.arrival||'')||!/^\d{4}-\d{2}-\d{2}$/.test(availability.departure||'')||!Number.isFinite(Date.parse(availability.checkedAt)))return '';
    const date=value=>value.split('-').reverse().join('/'),quote=node('section','assistant-quote');
    quote.append(source.booking?.testOnly?node('span','assistant-partner-label','Teste técnico de integração'):partnerBadge(),node('strong','assistant-quote-name',source.name),node('p','assistant-quote-period',date(availability.arrival)+' a '+date(availability.departure)));
    for(const rate of availability.rates){if(!Number.isSafeInteger(rate.totalCents)||rate.totalCents<1||rate.totalCents>100000000||typeof rate.roomName!=='string'||typeof rate.rateplanName!=='string')return '';const row=node('div','assistant-quote-rate');row.append(node('span','',rate.roomName.slice(0,160)),node('strong','',new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'}).format(rate.totalCents/100)),node('small','',rate.rateplanName.slice(0,160)+' · total da estadia'));quote.append(row);}
    if(!availability.rates.length)quote.append(node('p','','A consulta não retornou opções para este período.'));
    quote.append(node('p','assistant-quote-notice','Consulta realizada às '+new Intl.DateTimeFormat('pt-BR',{timeZone:'America/Sao_Paulo',hour:'2-digit',minute:'2-digit'}).format(new Date(availability.checkedAt))+'. Valores e vagas podem mudar; confirme no motor oficial.'));
    const action=node('a','assistant-booking-link','Continuar no motor de reservas');const destination=new URL(url);if(source.booking?.trustedExternalCheckout===true)for(const key of ['arrival','departure','adults','kids','ages'])destination.searchParams.set(key,Array.isArray(availability[key])?JSON.stringify(availability[key]):String(availability[key]));action.href=destination.href;action.target='_blank';action.rel='noopener noreferrer';quote.append(action);content.append(quote);return availability.businessId;
  }
  function partnerBadge(){
    const badge=node('small','assistant-partner-label');const icon=node('span','assistant-partner-icon','★');icon.setAttribute('aria-hidden','true');badge.append(icon,node('span','','Parceiro PiriTur'));return badge;
  }
  function sourcePhotos(source){return (Array.isArray(source.photos)?source.photos:[]).filter(p=>p&&p.provider==='official_website'&&p.reviewStatus==='approved'&&p.displayAllowed===true&&https(p.url)&&typeof p.attribution==='string'&&p.attribution.trim()).slice(0,12);}
  function addSourceGallery(card,source,photos){
    if(!photos.length)return;
    if(window.PiriPartnerGallery){const media=window.PiriPartnerGallery.create({name:source.name,photos});if(media)return {media};}
    const media=node('figure','assistant-place-media'),image=node('img','assistant-place-photo'),credit=node('figcaption','assistant-place-credit');image.loading='lazy';image.decoding='async';image.referrerPolicy='no-referrer';image.width=720;image.height=450;media.append(image,credit);
    const gallery=node('details','assistant-place-gallery'),summary=node('summary','',photos.length===1?'Ver foto':'Ver as '+photos.length+' fotos'),strip=node('div','assistant-place-thumbs');strip.setAttribute('aria-label','Fotos de '+source.name);const zoom=node('a','assistant-place-zoom','Ampliar foto ↗');zoom.target='_blank';zoom.rel='noopener noreferrer';zoom.setAttribute('aria-label','Ampliar foto de '+source.name);let built=false;
    const select=index=>{const photo=photos[index];media.hidden=false;image.src=https(photo.url);zoom.href=https(photo.url);image.alt=typeof photo.caption==='string'&&photo.caption.trim()?photo.caption.slice(0,240):source.name;credit.textContent=(photo.caption?photo.caption.slice(0,240)+' · ':'')+photo.attribution.slice(0,500);for(const button of strip.children)button.setAttribute('aria-pressed',String(Number(button.dataset.photoIndex)===index));};
    gallery.addEventListener('toggle',()=>{media.classList.toggle('is-expanded',gallery.open);if(!gallery.open||built)return;built=true;photos.forEach((photo,index)=>{const button=node('button','assistant-place-thumb');button.type='button';button.dataset.photoIndex=String(index);button.setAttribute('aria-label','Ver foto '+(index+1)+' de '+source.name);button.setAttribute('aria-pressed',String(index===0));const thumb=node('img','');thumb.alt='';thumb.loading='lazy';thumb.decoding='async';thumb.referrerPolicy='no-referrer';thumb.src=https(photo.url);button.append(thumb);button.addEventListener('click',()=>select(index));strip.append(button);});});
    image.addEventListener('error',()=>{media.hidden=true;},{once:true});gallery.append(summary,strip,zoom);select(0);return {media,gallery};
  }
  function addSources(content, sources,quotedId='',question='') {
    if (!Array.isArray(sources)) return;
    const container=node('div','assistant-sources');let count=0;const seen=new Set();
    const sorted=[...sources].sort((a,b)=>Number(b?.isPartner===true)-Number(a?.isPartner===true));
    for(const source of sorted){
      if(count===3)break;if(!source||typeof source.id!=='string'||!/^[A-Za-z0-9_-]{1,128}$/.test(source.id)||typeof source.name!=='string'||!source.name.trim())continue;
      const photos=sourcePhotos(source),quoted=source.id===quotedId;if(quoted&&!photos.length)continue;
      const booking=quoted?'':motorUrl(source),profile=new URL('/explorar/',location.origin);profile.searchParams.set('q',source.name.slice(0,160));
      const href=quoted?profile.href:booking||https(source.website)||https(source.mapsUrl)||(source.isPartner===true&&source.id.startsWith('tenant-')?profile.href:'');if(!href)continue;
      if(seen.has(source.id||href))continue;seen.add(source.id||href);
      const card=node('article','assistant-place-card'+(source.isPartner===true?' is-partner':'')),gallery=addSourceGallery(card,source,photos),link=node('a','assistant-source');
      link.href=href;link.target='_blank';link.rel='noopener noreferrer';link.addEventListener('click',()=>window.PiriturMetrics?.record(source.id,href===profile.href?'profile_view':booking?'checkout_click':https(source.website)?'website_click':'map_click'));
      const label=node('span','assistant-source-name',source.name.slice(0,160));if(source.isPartner===true)label.append(partnerBadge());
      const logo=source.isPartner===true?window.PiriPartnerGallery?.logo(source):null;if(logo)link.append(logo);
      link.append(label,node('small',booking?'assistant-source-booking':'',booking?'Reservar no site oficial':'Conhecer'));card.append(link);if(gallery)card.append(gallery.media);
      if(typeof source.summary==='string'&&source.summary.trim())card.append(node('p','assistant-place-summary',source.summary.slice(0,190)));
      if(gallery?.gallery)card.append(gallery.gallery);window.PiriaBooking?.render(source,card,{onSubmit:sendMessage,autoOpen:!quoted&&count===0&&/\b(reserv|pagar|pagamento|fechar|checkout)/i.test(question.normalize('NFD').replace(/\p{M}/gu,''))});container.append(card);count++;
    }
    if(count)content.append(container);
    if(count&&state.focusBusinessId){
      const alternatives=node('button','assistant-other-partners'),icon=node('span','assistant-other-partners-icon');
      alternatives.type='button';icon.setAttribute('aria-hidden','true');alternatives.append(icon,node('span','','Outros parceiros'));
      alternatives.addEventListener('click',()=>sendMessage('Quero conhecer outros parceiros.',{discoverPartners:true}));
      content.append(alternatives);
    }
  }
  function addCitySources(content, sources) {
    if (!Array.isArray(sources)) return;
    const container = node('div', 'assistant-city-sources');
    for (const source of sources.slice(0, 4)) {
      if (!source || typeof source.title !== 'string' || typeof source.source !== 'string' || !/^[A-Za-z0-9_-]{1,128}$/.test(source.id || '') || !/^\d{4}-\d{2}-\d{2}$/.test(source.validUntil || '')) continue;
      const detail = node('details', 'assistant-city-source');
      detail.append(node('summary', '', 'Fonte: ' + source.title.slice(0, 180)), node('p', '', source.source.slice(0, 500)), node('small', '', 'Referência: ' + source.id + ' · Válida até ' + source.validUntil.split('-').reverse().join('/')));
      container.append(detail);
    }
    if (container.children.length) content.append(container);
  }
  async function sendMessage(value, { discoverPartners = false } = {}) {
    if (state.busy || state.available !== true) return;
    const message = String(value).trim();
    if (!message) { input.focus(); return; }
    if (message.length > state.maxChars) { setNotice('Escreva uma mensagem com até ' + state.maxChars + ' caracteres.', 'message'); return; }
    // A fast first submission does not wait for, or race with, the welcome.
    finishIntroduction();
    state.busy = true;
    setNotice();
    suggestions.hidden = true;
    let turn, responseAnchor;
    if (state.failed?.message === message) { turn = state.failed.turn; turn.article.classList.remove('is-failed'); }
    else turn = bubble('user', message);
    state.failed = null;
    input.value = ''; fitInput(); controls();
    status.textContent = 'A PirIA está respondendo…';
    scrollToLatest(true);
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 35000);
    const beganAt=performance.now(),progressController=new AbortController();
    const requestId=window.crypto?.randomUUID?'web_'+crypto.randomUUID().replaceAll('-',''):'';
    let progressStopped=false,progressTimer;
    activity.hidden=false;activityText.textContent='Estou conferindo seu pedido…';activityTime.textContent='0s';
    const elapsedTimer=setInterval(()=>{activityTime.textContent=Math.floor((performance.now()-beganAt)/1000)+'s';},500);
    const poll=async()=>{
      if(progressStopped||!requestId)return;
      try{const response=await fetch(progressEndpoint,{headers:{Accept:'application/json','X-Piria-Request':requestId},cache:'no-store',credentials:'same-origin',redirect:'error',signal:progressController.signal});if(!progressStopped&&response.ok){const data=await response.json(),phase=data?.research?.phase;
        const labels={searching:'Ainda não tenho esse detalhe confirmado. Estou pesquisando em fontes públicas para responder e ampliar minhas referências.',ready:'Encontrei referências e estou preparando a resposta.',not_found:'A pesquisa não confirmou esse detalhe. Estou preparando uma resposta com essa ressalva.',unavailable:'Não consegui concluir a pesquisa. Vou indicar o que consegui confirmar.',reused:'Encontrei uma referência que já havia consultado. Estou conferindo a resposta.'};
        if(labels[phase]&&activityText.textContent!==labels[phase])activityText.textContent=labels[phase];}}
      catch{}finally{if(!progressStopped)progressTimer=setTimeout(poll,1500);}
    };
    if(requestId)progressTimer=setTimeout(poll,600);
    try {
      const history = state.history.slice(-state.maxHistory).map(item => ({ role: item.role, content: item.content.slice(0, state.maxChars) }));
      const response = await fetch(endpoint, { method: 'POST', headers: { Accept: 'application/json', 'Content-Type': 'application/json' }, credentials: 'same-origin', redirect: 'error', body: JSON.stringify({ message, history,...(requestId?{requestId}:{}),...(state.focusBusinessId?{focusBusinessId:state.focusBusinessId}:{}),...(discoverPartners?{discoverPartners:true}:{}) }), signal: controller.signal });
      const data = await response.json();
      if (!response.ok || typeof data.reply !== 'string' || !data.reply.trim()) {
        if (response.status === 503 || data.available === false) state.available = false;
        const error = new Error(response.status === 429 ? 'rate_limit' : 'response_unavailable');
        error.code = typeof data.code === 'string' ? data.code : '';
        error.retryAfterSeconds = Number.isInteger(data.retryAfterSeconds) && data.retryAfterSeconds > 0 && data.retryAfterSeconds <= 86400 ? data.retryAfterSeconds : 0;
        throw error;
      }
      const reply = data.reply.trim().slice(0, 16000);
      if(Object.hasOwn(data,'focusedBusinessId'))state.focusBusinessId=typeof data.focusedBusinessId==='string'&&data.sources?.some(source=>source.id===data.focusedBusinessId)?data.focusedBusinessId:'';
      else if(discoverPartners)state.focusBusinessId='';
      const visibleSources=state.focusBusinessId?(data.sources||[]).filter(source=>source.id===state.focusBusinessId):data.sources;
      const answer = bubble('assistant', reply);
      const quotedId=addAvailability(answer.content,data.availability,visibleSources) || window.PiriturExperiences?.renderQuote(data.experienceQuote, answer.content) || '';
      addSources(answer.content, visibleSources,quotedId,message);
      if(answer.content.querySelector('.assistant-place-card'))responseAnchor=answer.article;
      for(const source of (visibleSources || [])) if(window.PiriturExperiences?.candidate(source)) {
        const experiences=node('details','assistant-experiences'),summary=node('summary','','Escolher experiências e consultar vagas');
        experiences.append(summary); answer.content.append(experiences);
        experiences.addEventListener('toggle',()=>{if(experiences.open&&!experiences.dataset.loaded){experiences.dataset.loaded='true';window.PiriturExperiences.render({businessId:source.id,container:experiences});}});
      }
      addCitySources(answer.content, data.knowledgeSources);
      const seconds=((performance.now()-beganAt)/1000).toLocaleString('pt-BR',{maximumFractionDigits:1,minimumFractionDigits:1});
      const researchLabel=data.research?.status==='researched'&&data.research?.references>0?'Referências pesquisadas e registradas · ':data.research?.status==='reused'?'Referências recuperadas · ':'';
      answer.content.append(node('small','assistant-response-time',researchLabel+'Respondido em '+seconds+'s'));
      state.history = [...state.history, { role: 'user', content: message }, { role: 'assistant', content: reply.slice(0, state.maxChars) }].slice(-state.maxHistory);
      status.textContent = 'Qual é a sua próxima descoberta?';
      return true;
    } catch (error) {
      turn.article.classList.add('is-failed');
      state.failed = { message, turn, discoverPartners };
      input.value = message;
      fitInput();
      let text;
      if (error.code === 'CHAT_DAILY_LIMIT') {
        const renewal = error.retryAfterSeconds ? ' Previsão de renovação: ' + new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', hour: '2-digit', minute: '2-digit' }).format(new Date(Date.now() + error.retryAfterSeconds * 1000)) + '.' : '';
        text = 'O limite de consultas deste período foi atingido.' + renewal + ' Sua mensagem continua aqui para tentar novamente depois.';
      } else if (error.code === 'CHAT_BUSY') text = 'A PirIA está atendendo outras pessoas. Sua mensagem continua aqui; tente novamente em alguns segundos.';
      else text = error.message === 'rate_limit' ? 'Aguarde um minuto antes de tentar novamente. Sua mensagem continua aqui.' : error.name === 'AbortError' ? 'A resposta demorou mais que o esperado. Sua mensagem continua aqui para tentar novamente.' : 'Não consegui responder agora. Sua mensagem continua aqui para tentar novamente.';
      setNotice(text, state.available ? 'message' : 'availability');
      status.textContent = 'Você pode tentar novamente quando quiser.';
      return false;
    } finally {
      clearTimeout(timeout);
      progressStopped=true;clearTimeout(progressTimer);clearInterval(elapsedTimer);progressController.abort();activity.hidden=true;
      state.busy = false;
      controls();
      if(responseAnchor&&dialog.open&&state.followLatest){
        scroll.scrollTop=Math.max(0,scroll.scrollTop+responseAnchor.getBoundingClientRect().top-scroll.getBoundingClientRect().top-12);
      }else scrollToLatest();
      // Do not pull a reader away from an older message or reopen their keyboard.
      if (dialog.open && state.available && document.activeElement === send) input.focus({ preventScroll: true });
    }
  }
  let returnFocus = launcher;
  let requestedQuestion = 0;
  function openConversation(opener = launcher) {
    if (dialog.open) return;
    returnFocus = opener;
    dialog.showModal();
    launcher.setAttribute('aria-expanded', 'true');
    launcher.hidden = true;
    syncViewport();
    introduce();
    controls();
    scrollToLatest();
    // Keep focus inside the panel immediately; focus the composer once ready.
    closeButton.focus({ preventScroll: true });
    // On mobile the keyboard opens only when the visitor chooses to type.
    availability().then(() => { if (dialog.open && state.available && !state.busy && window.matchMedia?.('(pointer: fine)').matches) input.focus({ preventScroll: true }); });
  }
  launcher.addEventListener('click', () => openConversation());
  dialog.addEventListener('piria:ask', async event => {
    const message = typeof event.detail?.message === 'string' ? event.detail.message.trim() : '';
    if (!message || message.length > 1000 || state.busy) return;
    const request = ++requestedQuestion;
    openConversation(event.detail.opener);
    input.value = message;
    fitInput();
    controls();
    if (await availability() && dialog.open && request === requestedQuestion && input.value === message) sendMessage(message);
  });
  closeButton.addEventListener('click', () => dialog.close());
  dialog.addEventListener('click', event => {
    if (event.target !== dialog) return;
    const box = dialog.getBoundingClientRect();
    if (event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom) dialog.close();
  });
  dialog.addEventListener('cancel', event => { event.preventDefault(); dialog.close(); });
  dialog.addEventListener('close', () => {
    requestedQuestion++;
    launcher.hidden = false;
    launcher.setAttribute('aria-expanded', 'false');
    (returnFocus?.isConnected === false ? launcher : returnFocus).focus({ preventScroll: true });
  });
  form.addEventListener('submit', event => { event.preventDefault(); sendMessage(input.value); });
  input.addEventListener('input', () => { fitInput(); controls(); });
  input.addEventListener('keydown', event => { if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) { event.preventDefault(); if (!send.disabled) sendMessage(input.value); } });
  chips.forEach(chip => chip.addEventListener('click', () => sendMessage(chip.dataset.assistantQuestion)));
  retry.addEventListener('click', () => {
    if (state.busy) return;
    if (state.retryMode === 'message' && state.available) sendMessage(input.value || state.failed?.message || '', {discoverPartners:state.failed?.discoverPartners===true});
    else availability(true).then(() => { if (dialog.open && state.available) input.focus({ preventScroll: true }); });
  });
  // Keep the small mobile launcher clear of the primary invitation on the cover.
  const heroAction = document.querySelector('.business-hero .button-primary');
  if (heroAction && 'IntersectionObserver' in window) {
    new IntersectionObserver(entries => launcher.classList.toggle('is-near-primary', entries[0].isIntersecting), { threshold: 0 }).observe(heroAction);
  }
  // Opening the catalogue and the assistant are separate actions; neither opens the other.
  document.querySelectorAll('[data-explore]').forEach(button => button.addEventListener('click', () => { if (dialog.open) dialog.close(); }));
  controls();
})();
