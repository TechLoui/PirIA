(() => {
  'use strict';
  const BUSINESS = 'tenant-4967d21b-a24f-4301-adaa-33e957cb6b66';
  const endpoint = '/piria/api/experiences.php';
  const money = value => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(value / 100);
  const el = (tag, cls = '', text = '') => { const n = document.createElement(tag); n.className = cls; n.textContent = text; return n; };
  const official = value => { try { const u = new URL(value); return u.origin === 'https://vagafogo.com.br' && u.pathname === '/reservar' && !u.hash && !u.username && !u.password ? u.href : ''; } catch { return ''; } };
  function link(label, href) { const a = el('a', 'experience-checkout', label); a.href = official(href); a.target = '_blank'; a.rel = 'noopener noreferrer'; a.addEventListener('click',()=>window.PiriturMetrics?.record(BUSINESS,'checkout_click'));return a; }
  function candidate(b) { return b?.id === BUSINESS && b.isPartner === true && b.category === 'passeios' && ['https://vagafogo.com.br/', 'https://www.vagafogo.com.br/'].includes(b.website); }
  function experienceIcon(offer) {
    const image=el('img','experience-offer-icon');const official=typeof offer?.iconUrl==='string'&&/^https:\/\/(?:vagafogo-production\.up\.railway\.app|(?:www\.)?vagafogo\.com\.br)\/icons\/reservas\/[A-Za-z0-9_-]+\.(?:png|webp|jpe?g)$/.test(offer.iconUrl)?offer.iconUrl:'';
    const fallback='/assets/piritur/icons/'+(/brunch|gastron/i.test(offer?.name||'')?'gastronomia':/trilha/i.test(offer?.name||'')?'cachoeira':'bussola')+'.webp';image.src=official||fallback;image.alt='';image.width=64;image.height=64;image.loading='lazy';image.decoding='async';image.referrerPolicy='no-referrer';image.addEventListener('error',()=>{image.src=fallback;},{once:true});return image;
  }
  function renderQuote(q, host) {
    if (q?.businessId !== BUSINESS || q.provider !== 'vagafogo' || q.currency !== 'BRL' || !Number.isSafeInteger(q.totalCents) || q.totalCents < 0 || !/^\d{4}-\d{2}-\d{2}$/.test(q.date || '')) return '';
    const box = el('section', 'experience-quote');
    box.append(experienceIcon(q.offer));
    box.append(el('span', 'experience-eyebrow', 'Vagafogo · consulta ao vivo'), el('h3', '', q.offer?.name || 'Sua experiência'), el('p', '', q.date.split('-').reverse().join('/') + (q.time ? ' às ' + q.time : '') + ' · ' + q.count + (q.count === 1 ? ' participante' : ' participantes')));
    box.append(el('strong', 'experience-total', money(q.totalCents)), el('small', '', 'Total para os participantes informados'));
    if (q.available && official(q.checkoutUrl)) box.append(link(q.time || !q.times?.length ? 'Continuar no checkout oficial ↗' : 'Escolher horário e continuar ↗', q.checkoutUrl));
    else box.append(el('p', 'experience-unavailable', 'Não há vagas para essa composição na data ou horário escolhido. Experimente outra data.'));
    box.append(el('p', 'experience-fine', 'Valores e vagas desta consulta podem mudar. A Vagafogo confere novamente as condições e confirma a reserva após o pagamento no seu checkout.'));
    host.append(box); return q.businessId;
  }
  function render({ businessId, container }) {
    if (businessId !== BUSINESS) return () => {};
    const root=el('section','experience-booking experience-wizard'),status=el('p','experience-status','Consultando as experiências da Vagafogo…'),body=el('div','experience-wizard-body');
    const start=el('button','experience-submit experience-start','Escolher minha experiência');start.type='button';body.hidden=true;
    status.setAttribute('role','status');root.append(el('span','experience-eyebrow','Viva a Vagafogo'),el('h3','','Sua experiência, passo a passo.'),status,start,body);container.append(root);
    let disposed=false,generation=0,controller,busy=false,data,selected,stage='experience',dateValue='',timeValue='',timeSlots=[],quote,notice='',counts={},ageValues={},peoplePage=0,ageIndex=0,frame;
    start.addEventListener('click',()=>{body.hidden=false;frame=window.PiriaFlow?.open({content:root,title:'Vagafogo',subtitle:'Sua experiência, passo a passo',onClose:()=>{body.hidden=true;frame=null;}});});
    const personCount=()=>Object.values(counts).reduce((sum,n)=>sum+(Number(n)||0),0);
    const needsAges=()=>data.types.some(t=>t.requiresAge&&(Number(counts[t.id])||0)>0);
    const ageQuestions=()=>data.types.filter(t=>t.requiresAge&&Number(counts[t.id])>0).flatMap(t=>Array.from({length:Number(counts[t.id])},(_,i)=>({type:t,index:i})));
    const labels=()=>['Experiência','Data','Participantes',...(needsAges()?['Idades']:[]),'Conferência',...(timeSlots.length?['Horário']:[])];
    const index=()=>stage==='experience'?0:stage==='date'?1:stage==='people'?2:stage==='ages'?3:stage==='review'?labels().indexOf('Conferência'):labels().length-1;
    function button(text,fn,cls='experience-back'){const b=el('button',cls,text);b.type='button';b.disabled=busy;b.addEventListener('click',fn);return b;}
    function field(host,labelText,type,value=''){const label=el('label','experience-field',labelText),input=el('input');input.type=type;input.value=value;input.required=true;input.disabled=busy;label.append(input);host.append(label);return input;}
    function clearQuote(){generation++;controller?.abort();quote=null;timeValue='';timeSlots=[];notice='';}
    function move(next){stage=next;notice='';draw();body.querySelector('h4')?.focus({preventScroll:true});}
    async function request(selection){
      controller?.abort();const abort=controller=new AbortController(),timer=setTimeout(()=>abort.abort(),15000);
      try{const r=await fetch(endpoint+(selection?'':'?businessId='+BUSINESS),{method:selection?'POST':'GET',headers:{Accept:'application/json',...(selection?{'Content-Type':'application/json'}:{})},...(selection?{body:JSON.stringify(selection)}:{}),credentials:'same-origin',redirect:'error',signal:abort.signal});const value=await r.json();if(!r.ok)throw Error('Não consegui consultar a agenda agora. Tente novamente.');return value;}finally{clearTimeout(timer);}
    }
    function summary(host){
      const heading=el('div','experience-selection');heading.append(experienceIcon(selected),el('strong','',selected.name));host.append(heading,el('p','',dateValue.split('-').reverse().join('/')));
      const list=el('ul','experience-summary');for(const t of data.types){const n=Number(counts[t.id])||0;if(n)list.append(el('li','',n+' × '+t.name+(t.requiresAge?' · '+(ageValues[t.id]||[]).join(', ')+' ano(s)':'')));}host.append(list);
    }
    async function consult(){
      if(busy)return;const ticket=++generation;busy=true;notice='';draw();
      try{
        const participants=Object.fromEntries(Object.entries(counts).filter(([,n])=>Number(n)>0).map(([id,n])=>[id,Number(n)]));
        const ages=Object.fromEntries(data.types.filter(t=>t.requiresAge&&participants[t.id]).map(t=>[t.id,(ageValues[t.id]||[]).map(Number)]));
        const value=await request({businessId:BUSINESS,offerId:selected.id,offerType:selected.type,date:dateValue,time:timeValue,participants,ages});
        if(disposed||ticket!==generation)return;quote=value;
        if(value.available&&value.times?.length&&!timeValue){timeSlots=value.times;stage='time';}else stage='result';
      }catch(e){if(!disposed&&ticket===generation)notice=e.message;}finally{if(!disposed&&ticket===generation){busy=false;draw();}}
    }
    function draw(){
      if(!data||disposed)return;body.replaceChildren();body.setAttribute('aria-busy',String(busy));
      status.textContent=stage==='experience'?'Escolha uma experiência para começar.':'Você pode voltar para revisar suas escolhas.';
      const current=index(),names=labels(),progress=el('ol','experience-progress');progress.setAttribute('aria-label','Etapas da experiência');
      names.forEach((name,i)=>{const item=el('li',i<current?'is-complete':i===current?'is-current':'');item.title=name;item.setAttribute('aria-label',(i+1)+'. '+name);if(i===current)item.setAttribute('aria-current','step');progress.append(item);});
      const heading=el('h4','experience-step-title',{experience:'O que você quer viver?',date:'Qual é a data da visita?',people:'Quem vai aproveitar?',ages:'Idade do participante '+(ageIndex+1)+' de '+ageQuestions().length+'.',review:'Confira sua experiência.',time:'Escolha um horário disponível.',result:'Sua consulta está pronta.'}[stage]);heading.tabIndex=-1;
      body.append(progress,el('small','experience-step-label','Etapa '+(current+1)+' de '+names.length+' · '+names[current]),heading);
      if(selected&&['date','people','ages'].includes(stage)){const selectedLine=el('div','experience-selection');selectedLine.append(experienceIcon(selected),el('strong','',selected.name));body.append(selectedLine);}
      if(stage==='result'){
        renderQuote(quote,body);body.append(button('Alterar minha consulta',()=>{clearQuote();move('date');}));return;
      }
      const form=el('form','experience-form');form.noValidate=true;let save;
      if(stage==='experience'){
        const choices=el('div','experience-offers');choices.setAttribute('aria-label','Experiências disponíveis');
        data.offers.forEach(o=>{const b=button('',()=>{selected=o;clearQuote();move('date');},'experience-offer');b.setAttribute('aria-pressed',String(selected?.id===o.id));b.append(experienceIcon(o),el('strong','',o.name),el('small','',o.description||''));choices.append(b);});form.append(choices);save=()=>{if(!selected){notice='Escolha uma experiência para continuar.';return;}stage='date';};
      }else if(stage==='date'){
        const date=field(form,'Data da visita','date',dateValue);date.name='date';date.min=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
        save=()=>{dateValue=date.value;clearQuote();peoplePage=0;stage='people';};form.append(button('Voltar às experiências',()=>{dateValue=date.value;move('experience');}));
      }else if(stage==='people'){
        const people=el('div','experience-participants');
        const types=[...data.types].sort((a,b)=>Number(/adult/i.test(b.name))-Number(/adult/i.test(a.name)));
        for(const t of types.slice(peoplePage*2,peoplePage*2+2)){
          const row=el('div','experience-person'),label=el('label'),n=el('input');n.type='number';n.min='0';n.max='30';n.step='1';n.value=String(counts[t.id]||0);n.disabled=busy;n.setAttribute('aria-label','Quantidade: '+t.name);n.dataset.typeId=t.id;
          label.append(el('strong','',t.name),el('small','',t.description),el('span','experience-unit',money(selected.prices[t.id])+' / pessoa'),n);row.append(label);people.append(row);
          n.addEventListener('input',()=>{counts[t.id]=n.value;ageValues[t.id]=(ageValues[t.id]||[]).slice(0,Math.max(0,Number(n.value)||0));});
        }
        form.append(people,button(peoplePage?'Faixas anteriores':'Voltar à data',()=>{if(peoplePage){peoplePage--;draw();}else move('date');}));save=()=>{if((peoplePage+1)*2<types.length){peoplePage++;return;}if(personCount()<1||personCount()>30){notice='Informe de 1 a 30 participantes para continuar.';return;}ageIndex=0;stage=needsAges()?'ages':'review';};
      }else if(stage==='ages'){
        const questions=ageQuestions(),q=questions[ageIndex],age=field(form,q.type.name+' · idade em anos','number',ageValues[q.type.id]?.[q.index]??'');age.min=String(q.type.minAge??0);age.max=String(q.type.maxAge??120);age.step='1';
        const rememberAge=()=>{ageValues[q.type.id]||=[];ageValues[q.type.id][q.index]=age.value;};age.addEventListener('input',rememberAge);
        form.append(button(ageIndex?'Participante anterior':'Voltar aos participantes',()=>{rememberAge();if(ageIndex){ageIndex--;draw();}else move('people');}));save=()=>{rememberAge();if(ageIndex<questions.length-1)ageIndex++;else stage='review';};
      }else if(stage==='review'){
        summary(form);form.append(el('p','experience-fine','Ao continuar, consultamos o total e os horários no sistema da Vagafogo. Esta consulta não reserva nem cobra.'),button('Revisar participantes',()=>move('people')));
      }else if(stage==='time'){
        summary(form);const label=el('label','experience-field','Horário'),time=el('select');time.required=true;time.disabled=busy;const empty=el('option','','Selecione um horário');empty.value='';time.append(empty);for(const value of timeSlots){const option=el('option','',value);option.value=value;time.append(option);}time.value=timeValue;time.addEventListener('change',()=>{timeValue=time.value;});label.append(time);form.append(label,button('Revisar a data',()=>{clearQuote();move('date');}));
      }
      const submit=el('button','experience-submit',busy?'Consultando a agenda…':stage==='review'?'Consultar valor e horários':stage==='time'?'Conferir horário e valor':'Continuar');submit.type='submit';submit.disabled=busy||stage==='experience'&&!selected;if(stage!=='experience')form.append(submit);body.append(form);
      form.addEventListener('submit',event=>{event.preventDefault();if(busy||!form.reportValidity())return;notice='';if(save){save();draw();body.querySelector('h4')?.focus({preventScroll:true});}else void consult();});
      if(notice){const error=el('p','experience-error',notice);error.setAttribute('role','alert');body.append(error);}
    }
    request().then(value=>{if(disposed)return;if(!Array.isArray(value.types)||!Array.isArray(value.offers)||!value.offers.length)throw Error('Catálogo indisponível');data=value;draw();}).catch(()=>{if(!disposed){status.textContent='Não foi possível consultar o catálogo agora.';root.append(link('Consultar com a Vagafogo ↗','https://vagafogo.com.br/reservar?utm_source=piritur&utm_medium=referral&utm_campaign=experiencias'));}});
    return()=>{disposed=true;generation++;controller?.abort();frame?.close();};
  }

  window.PiriturExperiences = { render, renderQuote, candidate };
})();
