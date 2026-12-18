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
  let chips = [];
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
  const activityText=document.createElement('p');
  activity.append(activityText);typing.before(activity);
  const portrait = new URL('assets/brand/chat/piria-mascara.webp', base).href;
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
  const initial = [
    ['Onde ficar', 'Onde ficar em Pirenópolis?'],
    ['Onde comer', 'Onde comer em Piri?'],
    ['Passeios', 'Que passeios você recomenda em Piri?'],
    ['Sobre a PirIA', 'O que é o projeto PirIA?']
  ];
  function suggest(options, content) {
    suggestions.textContent = '';
    chips = options.map(([label, message, selector, focusId]) => {
      const chip = node('button', '', label);
      chip.type = 'button';
      chip.dataset.assistantQuestion = message;
      chip.addEventListener('click', () => {
        const local=selector && content?.querySelector(selector);
        if(local){
          local.click();
          return;
        }
        if(input.value.trim()){ input.focus({preventScroll:true});return; }
        sendMessage(message,{focusId});
      });
      suggestions.append(chip);
      return chip;
    });
    suggestions.scrollLeft = 0;
  }
  function nextSuggestions(question, sources, quotedId, topic) {
    if (topic) {
      const city=['Para Piri','O que a PirIA faz pela cidade de Pirenópolis?'];
      const tourism=['Para turistas','O que a PirIA faz pelos turistas?'];
      const company=['Para empresas','O que a PirIA oferece às empresas?'];
      const inn=['Para pousadas','Como a PirIA ajuda as pousadas?'];
      const price=['Valores','Quanto custa a parceria?'];
      const signup=['Ser parceiro','Quero ser parceiro'];
      const details=['Como participar','Quais dados preciso enviar?'];
      const ratings=['Avaliações','Como funcionam as avaliações da PirIA?'];
      if (topic==='city') return [['Como colaborar','Como posso contribuir com a PirIA?'],['Cavalhadas','Me conta a história das Cavalhadas.'],tourism,company];
      if (topic==='visitor') return [['Uma manhã','Tenho uma manhã para explorar o Centro a pé.'],['Um dia','Tenho um dia em Piri. O que fazer?'],['Fim de semana','Quero um roteiro de fim de semana em Piri.']];
      if (topic==='business') return [inn,['Minha loja','Tenho uma loja'],['Restaurante','Tenho um restaurante'],price,signup];
      if (topic==='lodging') return [['Artax','Uso o Artax'],ratings,price,signup];
      if (['shop','food','feedback','guest','integration','details','pricing'].includes(topic)) return [signup,topic==='pricing'?details:price,topic==='feedback'?inn:ratings];
      return [city,tourism,company,inn];
    }
    const text = question.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase();
    const selected = sources?.find(source => source?.id === (quotedId || state.focusBusinessId)) ||
      (sources?.length === 1 ? sources[0] : null);
    if (selected && typeof selected.name === 'string') {
      const name = selected.name.slice(0,160);
      const route = ['Como chegar', 'Como chego em ' + name + '?'];
      const more = ['Mais detalhes', 'Me conte mais sobre ' + name + '.'];
      const photos = sourcePhotos(selected).length ? ['Ver fotos','Quero ver as fotos de ' + name + '.','.pg-open'] : more;
      if (selected.category === 'hospedagem') {
        const stay = selected.booking?.availabilityQueryAvailable || (selected.booking?.confirmationMode === 'piria_inline' && selected.booking.bookingEnabled!==false);
        return [stay ? [quotedId ? 'Outras datas' : 'Ver datas',(quotedId ? 'Quero consultar outras datas em ' : 'Quero consultar datas em ') + name + '.','.assistant-inline-open'] : more,
          ['Quartos','Como são os quartos de ' + name + '?'], route];
      }
      if (selected.category === 'gastronomia') return [['Cardápio','O que tem no cardápio de ' + name + '?'],['Horários','Quais são os horários de ' + name + '?'],route];
      if (selected.category === 'passeios') return [['Experiências','Quais experiências posso fazer em ' + name + '?'],['Horários','Que horas abre ' + name + '?'],route];
      return [photos,['Horários','Que horas abre ' + name + '?'],route];
    }
    if (/\b(empresa|parceiro|parceria|comerciante|negocio|plano)\b/.test(text) && !sources?.length)
      return [['Valores','Quanto custa a parceria?'],['Vantagens','Quais as vantagens da parceria?'],['Cadastro','Como cadastro minha empresa?']];
    const choices = Array.isArray(sources) ? sources.filter(place => place?.name && typeof place.name==='string' && /^[A-Za-z0-9_-]{1,128}$/.test(place.id)).slice(0,2) : [];
    if (choices.length === 2 && choices[0].category === choices[1].category) {
      const named = choices.map(({name,id}) => {
        const short = name.replace(/^(?:pousada|restaurante|hotel)\s+/i, '').trim() || name;
        return [short.length>20 ? short.slice(0,18).trimEnd()+'…' : short,'Quero saber mais sobre '+name+'.',null,id];
      });
      return [...named,['Comparar','Qual a diferença entre '+choices[0].name+' e '+choices[1].name+'?']];
    }
    if (/pousada|hospeda|onde ficar|pernoite/.test(text) || sources?.[0]?.category === 'hospedagem')
      return [['No Centro','Quero uma pousada no Centro Histórico.'],['Com piscina','Procuro uma pousada com piscina.'],['Para casal','Quero uma pousada para casal.']];
    if (/comer|restaurante|comida|cafe|almoc|janta/.test(text) || sources?.[0]?.category === 'gastronomia')
      return [['Comida goiana','Onde posso provar comida goiana?'],['Cafés','Me indica um café no Centro?'],['Jantar','Onde jantar em Piri?']];
    if (/\b(a pe|caminhada|passear)\b/.test(text) && /centro|matriz|ponte|casario/.test(text))
      return [['Café no Centro','Onde posso parar para um café no Centro?'],['A Matriz','Me conta a história da Igreja Matriz de Pirenópolis.'],['Artesanato','Onde encontro artesanato no Centro?']];
    if (/cachoeir|natureza|trilha|passeio|roteiro|mirante/.test(text))
      return [['Trilha leve','Me indica uma trilha leve em Piri?'],['Com crianças','Qual passeio combina com crianças?'],['Pôr do sol','Onde ver o pôr do sol em Piri?']];
    if (/centro|cultura|igreja|historia|mascarado|cavalhada/.test(text))
      return [['A pé','Quero um roteiro a pé pelo Centro.'],['Cavalhadas','Me conta sobre as Cavalhadas?'],['Artesanato','Onde encontro artesanato em Piri?']];
    return [['Roteiro de um dia','Tenho um dia em Piri. O que fazer?'],['Cachoeiras','Que cachoeiras você indica?'],['Cultura','Me conta uma curiosidade sobre Piri?']];
  }
  suggest(initial);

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
  let lastTop=0;
  scroll.addEventListener('scroll', () => {
    const remaining=scroll.scrollHeight-scroll.scrollTop-scroll.clientHeight;
    if(scroll.scrollTop < lastTop-1 && remaining>3)state.followLatest=false;
    else if(remaining<=3)state.followLatest=true;
    else if(remaining>80)state.followLatest=false;
    lastTop=scroll.scrollTop;
  }, {passive:true});
  function finishIntroduction() {
    clearTimeout(state.introductionTimer);
    state.introductionTimer = 0;
    if (state.introduction === 'done') return;
    state.introduction = 'done';
    if (greeting) {
      greeting.hidden = false;
      greeting.classList.add('is-new');
      if (!reducedMotion && greeting.querySelector('p')) {
        state.welcome = new AbortController();
        window.PiriaText?.(greeting.querySelector('p'),{signal:state.welcome.signal,speed:21});
      }
    }
    suggestions.hidden = state.busy;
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
    typing.hidden = state.writing || (!state.busy && state.introduction !== 'typing');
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
    scrollToLatest();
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
  function presentation(text) {
    // Only the fixed partner verification handoff has a dedicated action.
    const signup = 'https://wa.me/556292188519?text=Quero%20ser%20parceiro';
    if(text.includes(signup) && text.includes('WhatsApp por código')){
      const intro = text.split(' Posso preparar o cadastro')[0].replace(signup,'').trim();
      const action=node('a','assistant-booking-link','Iniciar cadastro no WhatsApp ↗');
      action.href=signup;
      action.target='_blank';action.rel='noopener noreferrer';
      return {text:intro,action};
    }
    return {text};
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
    return { article, content, body };
  }
  function motorUrl(source){
    if((source?.isPartner!==true&&source?.booking?.trustedExternalCheckout!==true)||source.category!=='hospedagem'||source.booking?.confirmationMode!=='external_motor')return '';
    const href=https(source.booking.reservationUrl);if(!href)return '';
    if(source.id==='diretorio-pousada-serra-do-jua'&&source.booking.trustedExternalCheckout===true&&source.booking.testOnly===true&&href==='https://piritur.com.br/piria/reservar/?businessId=diretorio-pousada-serra-do-jua')return href;
    try{const url=new URL(href),official=new URL(https(source.website));return !url.port&&(url.origin===official.origin||url.hostname.endsWith('.artaxnet.com'))?url.href:'';}catch{return '';}
  }
  function roomLink(choice,sourceId,label){
    const action=node('a','assistant-booking-link',label);
    action.href=choice.href;action.target='_blank';action.rel='noopener noreferrer';
    action.addEventListener('click',event=>{
      if(!(choice.expires>Date.now())){
        event.preventDefault();
        action.textContent='Cotação vencida. Consulte as datas novamente.';
        return;
      }
      window.PiriturMetrics?.record(sourceId,'checkout_click');
    });
    return action;
  }
  function chooseQuotedRoom(text,focusId){
    const offer=state.roomOffer;
    if(!offer||offer.id!==focusId||text.includes('?'))return false;
    const key=value=>value.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
    const choice=key(text).replace(/ (?:por favor|pfv|prf)$/,'')
      .replace(/ (?:quero (?:reservar )?(?:essa|esta|essa mesmo|essa mesma|essa suite|essa opcao)|vou ficar com essa|pode ser essa)$/,'')
      .replace(/^(?:eu )?(?:quero(?: reservar)?|vou ficar com|prefiro|escolho|reservar|pode ser|fico com|gostei da|gostei do) /,'')
      .replace(/^(?:a|o|na|no) /,'').replace(/^(?:opcao|suite|acomodacao|numero) /,'').replace(/ (?:opcao|suite|acomodacao)$/,'');
    const ordinal=['primeira','segunda','terceira','quarta'].indexOf(choice);
    const index=/^[1-4]$/.test(choice)?Number(choice)-1:ordinal;
    const matching=offer.rooms.filter(room=>key(room.name)===choice||
      (choice.length>=4&&!/^(?:vila|premium|master|suite|quarto)$/.test(choice)&&(' '+key(room.name)+' ').includes(' '+choice+' ')));
    const room=index>=0?offer.rooms[index]:matching.length===1?matching[0]:null;
    if(!room)return false;
    const valid=room.expires>Date.now();
    bubble('user',text);
    const reply=valid?room.name+' · '+offer.hotel+' · '+offer.period+'. Confira a tarifa e conclua no Artax.':'Essa cotação venceu. Consulte as datas novamente para ver os valores atuais.';
    const answer=bubble('assistant',reply);
    if(valid)answer.content.append(roomLink(room,focusId,'Conferir e finalizar ↗'));
    state.history=[...state.history,{role:'user',content:text},{role:'assistant',content:reply}].slice(-state.maxHistory);
    input.value='';fitInput();controls();setNotice();scrollToLatest(true);
    return true;
  }
  function artaxStayUrl(source,stay){
    const base=motorUrl(source);
    if(!stay||source?.isPartner!==true||source.id!==stay.businessId||!source.booking.availabilityQueryAvailable||
      !/^https:\/\/[a-z0-9-]+\.artaxnet\.com\/$/i.test(base))return null;
    const {arrival,departure,adults,kids,ages}=stay;
    const date=value=>typeof value==='string'&&/^20\d\d-\d{2}-\d{2}$/.test(value)&&Number.isFinite(Date.parse(value))&&new Date(value).toISOString().slice(0,10)===value;
    if(!date(arrival)||!date(departure)||departure<=arrival||Date.parse(departure)-Date.parse(arrival)>30*86400000||
      !Number.isInteger(adults)||adults<1||adults>30||!Number.isInteger(kids)||kids<0||kids>10||
      !Array.isArray(ages)||ages.length!==kids||ages.some(age=>!Number.isInteger(age)||age<0||age>17))return null;
    const destination=new URL('/search',base);
    for(const [key,value] of Object.entries({start:arrival,end:departure,adults,kids,pets:0}))destination.searchParams.set(key,String(value));
    for(const age of ages)destination.searchParams.append('ages[]',String(age));
    return destination;
  }
  function addStaySearch(content,source,stay){
    const destination=artaxStayUrl(source,stay);
    if(!destination)return '';
    const action=node('a','assistant-booking-link','Conferir datas na '+source.name+' ↗');
    action.href=destination.href;action.target='_blank';action.rel='noopener noreferrer';
    action.addEventListener('click',()=>window.PiriturMetrics?.record(source.id,'checkout_click'));
    content.append(action);
    return source.id;
  }
  function addRoomPhoto(row,source,room){
    if(typeof window.PiriPartnerGallery?.view!=='function'||state.textOnly)return;
    const key=value=>String(value||'').normalize('NFD').replace(/\p{M}/gu,'').trim().toLowerCase();
    const photos=sourcePhotos(source);
    const photo=photos.find(item=>key(item.caption)&&key(item.caption)===key(room.name));
    if(!photo)return;
    const button=node('button','assistant-room-photo'),image=node('img');
    button.type='button';
    button.setAttribute('aria-label','Ampliar foto de '+room.name);
    button.setAttribute('aria-haspopup','dialog');
    image.alt='';image.loading='lazy';image.decoding='async';image.referrerPolicy='no-referrer';
    image.addEventListener('error',()=>{button.remove();row.classList.remove('has-room-photo');},{once:true});
    image.src=https(photo.url);
    button.append(image);
    button.addEventListener('click',()=>window.PiriPartnerGallery.view({name:source.name,photos,url:photo.url}));
    row.classList.add('has-room-photo');
    row.append(button);
  }
  function addAvailability(content,availability,sources){
    if(!availability||!Array.isArray(sources))return '';
    const source=sources.find(source=>source.id===availability.businessId),url=motorUrl(source);
    if(!url||availability.reservationUrl!==url||availability.currency!=='BRL'||!Array.isArray(availability.rates)||availability.rates.length>4||!/^\d{4}-\d{2}-\d{2}$/.test(availability.arrival||'')||!/^\d{4}-\d{2}-\d{2}$/.test(availability.departure||'')||!Number.isFinite(Date.parse(availability.checkedAt)))return '';
    const date=value=>value.split('-').reverse().join('/'),quote=node('section','assistant-quote');
    quote.append(source.booking?.testOnly?node('span','assistant-partner-label','Teste técnico de integração'):partnerBadge(),node('strong','assistant-quote-name',source.name),node('p','assistant-quote-period',date(availability.arrival)+' a '+date(availability.departure)));
    for(const rate of availability.rates){if(!Number.isSafeInteger(rate.totalCents)||rate.totalCents<1||rate.totalCents>100000000||typeof rate.roomName!=='string'||typeof rate.rateplanName!=='string')return '';const row=node('div','assistant-quote-rate');row.append(node('span','',rate.roomName.slice(0,160)),node('strong','',new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'}).format(rate.totalCents/100)),node('small','',rate.rateplanName.slice(0,160)+' · total da estadia'));quote.append(row);}
    if(!availability.rates.length)quote.append(node('p','','A consulta não retornou opções para este período.'));
    quote.append(node('p','assistant-quote-notice','Consulta das '+new Intl.DateTimeFormat('pt-BR',{timeZone:'America/Sao_Paulo',hour:'2-digit',minute:'2-digit'}).format(new Date(availability.checkedAt))+'. Valores e vagas podem mudar.'));
    if(availability.rates.length){
      let destination=new URL(url);
      // Only a validated quote may lead to the hotel's final reservation step.
      const {arrival,departure}=availability;
      if(source.booking?.trustedExternalCheckout===true){
        for(const key of ['arrival','departure','adults','kids','ages'])destination.searchParams.set(key,Array.isArray(availability[key])?JSON.stringify(availability[key]):String(availability[key]));
      } else if(destination.hostname.endsWith('.artaxnet.com')){
        destination=artaxStayUrl(source,availability);
        if(!destination)return '';
      }
      const expires=Date.parse(availability.expiresAt);
      if(source.isPartner&&destination.hostname.endsWith('.artaxnet.com')&&destination.pathname==='/search'&&destination.searchParams.has('start')&&
        Number.isFinite(expires)&&availability.rates.every(rate=>typeof rate.roomId==='string'&&/^[1-9]\d{0,17}$/.test(rate.roomId))){
        const rooms=availability.rates.map(rate=>{
          const link=new URL(destination.href);link.searchParams.set('room_type_id',rate.roomId);
          return {name:rate.roomName,href:link.href,expires};
        });
        state.roomOffer={id:source.id,hotel:source.name,period:date(arrival)+' a '+date(departure),rooms};
        quote.querySelectorAll('.assistant-quote-rate').forEach((row,i)=>{
          addRoomPhoto(row,source,rooms[i]);
          const action=roomLink(rooms[i],source.id,'Escolher opção '+(i+1)+' ↗');
          action.setAttribute('aria-label','Conferir '+rooms[i].name+' no Artax');
          row.append(action);
        });
        quote.append(node('small','assistant-quote-notice','Datas, hóspedes e categoria seguem para o Artax. A reserva só é concluída lá.'));
        content.append(quote);
        return availability.businessId;
      }
      const action=node('a','assistant-booking-link','Conferir e finalizar com a pousada ↗');
      action.href=destination.href;action.target='_blank';action.rel='noopener noreferrer';
      action.addEventListener('click',()=>window.PiriturMetrics?.record(source.id,'checkout_click'));
      quote.append(action);
    }else if(availability.available===false){
      addStaySearch(quote,source,availability);
    }
    content.append(quote);
    return availability.businessId;
  }
  function partnerBadge(){
    const badge=node('small','assistant-partner-label');const icon=node('span','assistant-partner-icon','★');icon.setAttribute('aria-hidden','true');badge.append(icon,node('span','','Parceiro PiriTur'));return badge;
  }
  function sourcePhotos(source){return (Array.isArray(source.photos)?source.photos:[]).filter(p=>p&&p.provider==='official_website'&&p.reviewStatus==='approved'&&p.displayAllowed===true&&https(p.url)&&typeof p.attribution==='string'&&p.attribution.trim()).slice(0,12);}
  function addSourceGallery(card,source,photos){
    if(!photos.length)return;
    if(window.PiriPartnerGallery){const media=window.PiriPartnerGallery.create({name:source.name,photos});if(media)return {media};}
    const media=node('figure','assistant-place-media'),image=node('img','assistant-place-photo'),credit=node('figcaption','assistant-place-credit');image.loading='lazy';image.decoding='async';image.referrerPolicy='no-referrer';image.width=720;image.height=450;media.append(image,credit);
    const gallery=node('details','assistant-place-gallery'),summary=node('summary','',photos.length===1?'Ver foto':'Ver as '+photos.length+' fotos'),strip=node('div','assistant-place-thumbs');strip.setAttribute('aria-label','Fotos de '+source.name);const zoom=node('button','assistant-place-zoom','Ampliar foto');zoom.type='button';zoom.addEventListener('click',()=>media.classList.toggle('is-full'));zoom.setAttribute('aria-label','Ampliar foto de '+source.name);let built=false;
    const select=index=>{const photo=photos[index];media.hidden=false;image.src=https(photo.url);image.alt=typeof photo.caption==='string'&&photo.caption.trim()?photo.caption.slice(0,240):source.name;credit.textContent=(photo.caption?photo.caption.slice(0,240)+' · ':'')+photo.attribution.slice(0,500);for(const button of strip.children)button.setAttribute('aria-pressed',String(Number(button.dataset.photoIndex)===index));};
    gallery.addEventListener('toggle',()=>{media.classList.toggle('is-expanded',gallery.open);if(!gallery.open||built)return;built=true;photos.forEach((photo,index)=>{const button=node('button','assistant-place-thumb');button.type='button';button.dataset.photoIndex=String(index);button.setAttribute('aria-label','Ver foto '+(index+1)+' de '+source.name);button.setAttribute('aria-pressed',String(index===0));const thumb=node('img','');thumb.alt='';thumb.loading='lazy';thumb.decoding='async';thumb.referrerPolicy='no-referrer';thumb.src=https(photo.url);button.append(thumb);button.addEventListener('click',()=>select(index));strip.append(button);});});
    image.addEventListener('error',()=>{media.hidden=true;},{once:true});gallery.append(summary,strip,zoom);select(0);return {media,gallery};
  }
  function addSources(content, sources,quotedId='',message='') {
    if (!Array.isArray(sources)) return;
    const container=node('div','assistant-sources');let count=0;const seen=new Set();
    const sorted=[...sources].sort((a,b)=>Number(b?.isPartner===true)-Number(a?.isPartner===true));
    for(const source of sorted){
      if(count===3)break;if(!source||typeof source.id!=='string'||!/^[A-Za-z0-9_-]{1,128}$/.test(source.id)||typeof source.name!=='string'||!source.name.trim())continue;
      const photos=sourcePhotos(source),quoted=source.id===quotedId;
      if(quoted || seen.has(source.id))continue;
      seen.add(source.id);
      const card=node('article','assistant-place-card'+(source.isPartner===true?' is-partner':''));
      const visual=/\b(fotos?|imagens?|imagem|fotografias?|como (?:e|sao)|mostr[ae]|piscina|cafe da manha|quartos?|suites?|acomodacoes|trilhas?|cachoeiras?)\b/.test(message.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase());
      const repeat=state.lastCard===source.id&&sources.length===1;
      const gallery=state.textOnly||repeat&&!visual?null:addSourceGallery(card,source,photos);
      if(sources.length===1)state.lastCard=source.id;
      const link=node('button','assistant-source'),panel=node('div','assistant-local-panel');
      const name=source.name.slice(0,160);
      link.type='button';
      link.setAttribute('aria-expanded','false');
      const label=node('span','assistant-source-name',name);
      if(source.isPartner===true)label.append(partnerBadge());
      const logo=source.isPartner===true?window.PiriPartnerGallery?.logo(source):null;
      if(logo)link.append(logo);
      const toggle=node('small','','Detalhes');
      link.append(label,toggle);
      panel.hidden=true;
      if(typeof source.summary==='string'&&source.summary.trim())panel.append(node('p','assistant-local-summary',source.summary.slice(0,2400)));
      if(typeof source.address==='string'&&source.address.trim())panel.append(node('p','assistant-local-address',source.address.slice(0,400)));
      const actions=node('div','assistant-local-actions');
      const prompts = [['Sobre o lugar','O que preciso saber sobre '+name+'?']];
      if(sources.length>1)prompts.unshift(['Como chegar','Como chego em '+name+'?']);
      if(!state.textOnly&&photos.length && (gallery?.media?.querySelector('.pg-open')||window.PiriPartnerGallery?.view)){
        const view=node('button','','Ver fotos');
        view.type='button';
        view.addEventListener('click',()=>window.PiriPartnerGallery?.view?window.PiriPartnerGallery.view({name,photos,url:photos[0].url}):gallery.media.querySelector('.pg-open').click());
        actions.append(view);
      }
      for(const [text,request] of prompts){
        const button=node('button','',text);
        button.type='button';
        button.addEventListener('click',()=>{
          if(state.busy||input.value.trim()) { input.focus({preventScroll:true});return; }
          sendMessage(request,{focusId:source.id});
        });
        actions.append(button);
      }
      panel.append(actions);
      link.addEventListener('click',()=>{
        panel.hidden=!panel.hidden;
        link.setAttribute('aria-expanded',String(!panel.hidden));
        toggle.textContent=panel.hidden?'Detalhes':'Fechar';
        if(!panel.hidden){
          window.PiriturMetrics?.record(source.id,'profile_view');
          const root = scroll.getBoundingClientRect(), bounds = card.getBoundingClientRect();
          const extra = Math.min(bounds.bottom-root.bottom+12, bounds.top-root.top-12);
          if(extra>0)scroll.scrollBy?.({top:extra,behavior:reducedMotion?'instant':'smooth'});
        }
      });
      card.append(link,panel);
      if(gallery)card.append(gallery.media);
      if(gallery?.gallery)card.append(gallery.gallery);
      container.append(card);
      count++;
      window.PiriaBooking?.render(source,card,{onSubmit:value=>sendMessage(value,{focusId:source.id}),autoOpen:false});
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
    const pages=new Map();
    for (const source of sources.slice(0, 4)) {
      if (!source || typeof source.title !== 'string' || typeof source.source !== 'string' || !/^[A-Za-z0-9_-]{1,128}$/.test(source.id || '') || !/^\d{4}-\d{2}-\d{2}$/.test(source.validUntil || '')) continue;
      const description=source.source.slice(0,500);
      const links=(description.match(/https:\/\/[^\s]+/g)||[]).map(https).filter(Boolean);
      if(!links.length)pages.set(description,node('p','',description));
      for(const href of links){
        if(pages.has(href))continue;
        const {hostname,port}=new URL(href);
        if(port||!/\.(?:gov|leg|jus)\.br$/.test(hostname))continue;
        const link=node('a','assistant-citation',source.title.slice(0,180)+' · '+hostname.replace(/^www\./,''));
        link.href=href;link.target='_blank';link.rel='noopener noreferrer';
        pages.set(href,link);
      }
    }
    if(!pages.size)return;
    const details=node('details','assistant-city-source');
    details.append(node('summary','',pages.size===1?'Ver fonte':'Ver fontes'),...pages.values());
    content.append(details);
  }
  async function sendMessage(value, { discoverPartners = false, focusId = state.focusBusinessId } = {}) {
    if (state.busy || state.available !== true) return;
    const message = String(value).trim();
    if (!message) { input.focus(); return; }
    if (message.length > state.maxChars) { setNotice('Escreva uma mensagem com até ' + state.maxChars + ' caracteres.', 'message'); return; }
    if(!discoverPartners&&chooseQuotedRoom(message,focusId))return true;
    const question=message.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase();
    if(/\b(sem (?:as )?(?:fotos?|imagens|imagem)|so (?:por )?texto|apenas texto|nao (?:me )?(?:quero|mande|envie|manda|envia)(?: mais)? (?:fotos?|imagens|imagem))\b/.test(question))state.textOnly=true;
    else if(/\b(fotos?|imagens|imagem)\b/.test(question))state.textOnly=false;
    if(discoverPartners||focusId!==state.roomOffer?.id||!/\b(fotos?|imagem|imagens|piscina|cafe da manha|wifi|estacionamento|banheira)\b/.test(question)||/\d|reserv|datas?|hospedes?|adultos?|criancas?|entrada|saida|alterar|trocar|mudar/.test(question))state.roomOffer=null;
    // A fast first submission does not wait for, or race with, the welcome.
    finishIntroduction();
    state.busy = true;
    setNotice();
    suggestions.hidden = true;
    state.welcome?.abort();
    let turn, responseAnchor,previousTop=0;
    if (state.failed?.message === message) { turn = state.failed.turn; turn.article.classList.remove('is-failed'); }
    else turn = bubble('user', message);
    state.failed = null;
    input.value = ''; fitInput(); controls();
    status.textContent = 'A PirIA está respondendo…';
    scrollToLatest(true);
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 35000);
    const progressController=new AbortController();
    const requestId=window.crypto?.randomUUID?'web_'+crypto.randomUUID().replaceAll('-',''):'';
    let progressStopped=false,progressTimer;
    activity.hidden=true;
    const poll=async()=>{
      if(progressStopped||!requestId)return;
      try{const response=await fetch(progressEndpoint,{headers:{Accept:'application/json','X-Piria-Request':requestId},cache:'no-store',credentials:'same-origin',redirect:'error',signal:progressController.signal});if(!progressStopped&&response.ok){const data=await response.json(),phase=data?.research?.phase;
        activity.hidden=phase!=='searching';
        if(!activity.hidden)activityText.textContent='Vou conferir esse detalhe pra você.';
        if(phase&&phase!=='searching')progressStopped=true;
      }}
      catch{}finally{if(!progressStopped)progressTimer=setTimeout(poll,1500);}
    };
    function stopProgress(){
      progressStopped=true;
      clearTimeout(progressTimer);
      progressController.abort();activity.hidden=true;
    }
    if(requestId)progressTimer=setTimeout(poll,3000);
    try {
      const history = state.history.slice(-state.maxHistory).map(item => ({ role: item.role, content: item.content.slice(0, state.maxChars) }));
      const response = await fetch(endpoint, { method: 'POST', headers: { Accept: 'application/json', 'Content-Type': 'application/json' }, credentials: 'same-origin', redirect: 'error', body: JSON.stringify({ message, history,...(requestId?{requestId}:{}),...(focusId?{focusBusinessId:focusId}:{}),...(discoverPartners?{discoverPartners:true}:{}) }), signal: controller.signal });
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
      stopProgress();
      typing.hidden=true;
      state.writing=true;
      const visible = presentation(reply);
      const quote=data.availability;
      const quoteSource=visibleSources?.find(source=>source.id===quote?.businessId);
      if(quoteSource?.isPartner&&quote?.available&&quote.rates?.length&&quote.reservationUrl===motorUrl(quoteSource)&&
          artaxStayUrl(quoteSource,quote)&&!quoteSource.booking.testOnly&&reply.includes('Valores totais da estadia:')&&
          reply.endsWith('Qual acomodação você prefere?')&&quote.rates.every(rate=>reply.includes(rate.roomName))){
        visible.text='Encontrei '+(quote.rates.length===1?'uma opção':quote.rates.length+' opções')+' para sua estadia. Qual você prefere?';
      }
      const answer = bubble('assistant', visible.text);
      if(dialog.open && window.PiriaText && !reducedMotion){
        const controller = new AbortController();
        const skip=node('button','assistant-skip','Mostrar tudo');
        skip.type='button';
        skip.addEventListener('click',()=>controller.abort());
        suggestions.textContent='';
        suggestions.append(skip);
        suggestions.hidden=false;
        dialog.addEventListener('close',()=>controller.abort(),{once:true,signal:controller.signal});
        await window.PiriaText(answer.body,{signal:controller.signal,step:()=>{
          if(!dialog.open || !state.followLatest)return;
          const gap=scroll.scrollHeight-scroll.scrollTop-scroll.clientHeight;
          if(gap>0)scroll.scrollTop+=Math.max(1,gap*.28);
        }});
        controller.abort();
      }
      state.writing=false;
      scrollToLatest();
      previousTop=scroll.scrollTop;
      if(visible.action)answer.content.append(visible.action);
      const handoff=data.bookingHandoff;
      const searchOnly=!data.availability&&handoff?.availabilityConfirmed===false&&visibleSources?.length===1&&
        handoff.businessId===data.focusedBusinessId&&addStaySearch(answer.content,visibleSources[0],handoff);
      const quotedId=searchOnly || addAvailability(answer.content,data.availability,visibleSources) || window.PiriturExperiences?.renderQuote(data.experienceQuote, answer.content) || '';
      if(state.roomOffer&&state.roomOffer.id!==state.focusBusinessId)state.roomOffer=null;
      if(visibleSources?.length!==1)state.lastCard='';
      addSources(answer.content, visibleSources,quotedId,message);
      if(answer.content.querySelector('.assistant-place-card')||quotedId)responseAnchor=answer.article;
      for(const source of (visibleSources || [])) if(window.PiriturExperiences?.candidate(source)) {
        const experiences=node('details','assistant-experiences'),summary=node('summary','','Escolher experiências e consultar vagas');
        experiences.append(summary); answer.content.append(experiences);
        experiences.addEventListener('toggle',()=>{if(experiences.open&&!experiences.dataset.loaded){experiences.dataset.loaded='true';window.PiriturExperiences.render({businessId:source.id,container:experiences});}});
      }
      addCitySources(answer.content, data.knowledgeSources);
      state.history = [...state.history, { role: 'user', content: message }, { role: 'assistant', content: reply.slice(0, state.maxChars) }].slice(-state.maxHistory);
      suggest(nextSuggestions(message,visibleSources,quotedId,data.projectTopic), answer.content);
      suggestions.hidden=false;
      if (!quotedId && dialog.open && state.followLatest && visibleSources?.length===1 && /^(?:(?:quero|vamos|gostaria de|preciso) (?:fazer )?(?:uma? )?)?(?:reservar|reserva|consultar (?:outras )?datas)\b/i.test(message)) {
        answer.content.querySelector('.assistant-inline-open')?.click();
      }
      status.textContent = 'Qual é a sua próxima descoberta?';
      return true;
    } catch (error) {
      turn.article.classList.add('is-failed');
      state.failed = { message, turn, discoverPartners, focusId };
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
      stopProgress();state.writing=false;
      state.busy = false;
      controls();
      if(responseAnchor&&dialog.open&&state.followLatest){
        const top = Math.max(previousTop,scroll.scrollTop+responseAnchor.getBoundingClientRect().top-scroll.getBoundingClientRect().top-12);
        if(scroll.scrollTo)scroll.scrollTo({top,behavior:reducedMotion?'instant':'smooth'});
        else scroll.scrollTop=top;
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
    if (!message || message.length > 1000) return;
    if(state.busy || input.value.trim()) { openConversation(event.detail.opener); return; }
    const request = ++requestedQuestion;
    openConversation(event.detail.opener);
    input.value = message;
    event.detail.onAccept?.();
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
  dialog.addEventListener('piria:open',event=>openConversation(event.detail?.opener));
  retry.addEventListener('click', () => {
    if (state.busy) return;
    if (state.retryMode === 'message' && state.available) sendMessage(input.value || state.failed?.message || '', {discoverPartners:state.failed?.discoverPartners===true,focusId:state.failed?.focusId});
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
