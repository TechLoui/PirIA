(()=>{'use strict';
 const $=id=>document.getElementById(id),log=$('messages'),input=$('message-input'),send=$('send'),quick=$('quick-actions');
 const token=location.hash.slice(1),endpoint=document.body.dataset.api,history=[];
 let company=null,busy=false,blocked=false,stepForm=null,currentStay=null,stepFrame=null;
 const resizeViewport=()=>document.documentElement.style.setProperty('--agent-vh',(window.visualViewport?.height||innerHeight)+'px');resizeViewport();window.visualViewport?.addEventListener('resize',resizeViewport);window.addEventListener('resize',resizeViewport);
 const el=(tag,attrs={},...children)=>{const n=document.createElement(tag);for(const [k,v]of Object.entries(attrs)){if(k.startsWith('on'))n.addEventListener(k.slice(2),v);else if(k==='class')n.className=v;else n.setAttribute(k,String(v));}for(const child of children.flat())if(child!==null&&child!==undefined)n.append(typeof child==='string'?document.createTextNode(child):child);return n;};
 const safeUrl=value=>{try{const u=new URL(value);return u.protocol==='https:'&&!u.username&&!u.password?u.href:'';}catch{return '';}};
 const money=cents=>new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'}).format(cents/100);
 const day=value=>/^\d{4}-\d{2}-\d{2}$/.test(value||'')?value.split('-').reverse().join('/'):'—';
 const today=()=>new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
 const scroll=()=>requestAnimationFrame(()=>{log.scrollTop=log.scrollHeight;});
 function remember(role,content){history.push({role,content:content.slice(0,2000)});while(history.length>6||history.reduce((n,v)=>n+v.content.length,0)>8000)history.shift();}
 function richText(node,text){
  const re=/(\*\*([^*]+)\*\*|\[([^\]]+)\]\((https:\/\/[^\s)]+)\))/g;let start=0,m;
  while((m=re.exec(text))){node.append(document.createTextNode(text.slice(start,m.index)));const url=m[4]&&safeUrl(m[4]);node.append(m[2]?el('strong',{},m[2]):url?el('a',{href:url,target:'_blank',rel:'noopener noreferrer'},m[3]):document.createTextNode(m[3]||m[0]));start=re.lastIndex;}
  node.append(document.createTextNode(text.slice(start)));
 }
 function bubble(text,role='assistant',record=true){const p=el('p');richText(p,text);const n=el('article',{class:'bubble '+(role==='user'?'user':'assistant')},el('span',{class:'bubble-label'},role==='user'?'Você':company?.name||'Atendimento'),p);log.append(n);if(record)remember(role,text);scroll();return n;}
 function lock(value){busy=value;input.disabled=value||blocked;send.disabled=value||blocked;quick.querySelectorAll('button').forEach(b=>b.disabled=value||blocked);}
 async function api(action,data){
  const response=await fetch(endpoint,{method:action?'POST':'GET',credentials:'omit',cache:'no-store',referrerPolicy:'no-referrer',headers:{'X-Agent-Test-Token':token,...(action?{'Content-Type':'application/json'}:{})},...(action?{body:JSON.stringify({action,...data})}:{})});
  let result;try{result=await response.json();}catch{throw Error('Não foi possível ler a resposta. Tente novamente em instantes.');}
  if(!response.ok){if(response.status===404){blocked=true;lock(false);}throw Error(result.error||'Não foi possível concluir agora. Tente novamente.');}return result;
 }
 function showPhotos(parent,photos){
  const valid=(photos||[]).filter(p=>safeUrl(p.url)).slice(0,12);if(!valid.length)return;
  parent.append(el('div',{class:'photo-grid'},valid.map(p=>el('button',{type:'button',class:'photo-tile','aria-label':'Ampliar '+p.caption,onclick:()=>{$('large-photo').src=p.url;$('large-photo').alt=p.caption||company.name;$('photo-caption').textContent=p.caption||company.name;$('photo-dialog').showModal();}},el('img',{src:p.url,alt:p.caption||company.name,loading:'lazy',referrerpolicy:'no-referrer'})))));scroll();
 }
 function stopStep(){if(stepForm){const old=stepForm;stepForm=null;stepFrame?.close();stepFrame=null;old.querySelectorAll('input,select,button').forEach(c=>c.disabled=true);old.hidden=true;old._resume?.remove();old.remove();}}
 function presentStep(card,form){
  stopStep();form.dataset.flowBody='';form.querySelectorAll(':scope > .step-actions').forEach(row=>{row.replaceWith(...row.childNodes);});card.append(form);stepForm=form;
  const resume=el('button',{type:'button',class:'secondary resume-step',onclick:open},'Continuar minha reserva');form._resume=resume;card.append(resume);
  function open(){if(stepForm!==form||blocked)return;form.hidden=false;resume.hidden=true;stepFrame=window.PiriaFlow?.open({content:form,title:company.name,subtitle:'Sua estadia, passo a passo',onClose:()=>{if(stepForm===form){form.hidden=true;resume.hidden=false;}else form.remove();}});}
  open();scroll();
 }
 function startBooking(){if(busy||blocked)return;stopStep();bubble('Quero consultar uma estadia.','user');if(!company.bookingAvailable){ask('Quero reservar. Como funciona?',false);return;}dates();}
 function dates(initial={}){
  stopStep();const card=bubble('Vamos começar pelas datas. Quando você quer se hospedar?'),arrival=el('input',{type:'date',required:true,min:today(),'aria-label':'Entrada',value:initial.arrival||''}),departure=el('input',{type:'date',required:true,min:today(),'aria-label':'Saída',value:initial.departure||''});
  const error=el('p',{class:'step-error',role:'alert'}),form=el('form',{class:'step-card'},el('span',{class:'step-count'},'Etapa 1 de 3 · Datas'),el('h2',{},'Sua próxima pausa começa aqui.'),el('div',{class:'form-grid'},el('label',{},'Entrada',arrival),el('label',{},'Saída',departure)),error,el('div',{class:'step-actions'},el('button',{type:'submit',class:'primary'},'Continuar →')));
  arrival.addEventListener('change',()=>{departure.min=arrival.value||today();});
  form.addEventListener('submit',e=>{e.preventDefault();if(busy||blocked||stepForm!==form)return;if(!arrival.value||departure.value<=arrival.value){error.textContent='A saída deve ser depois da entrada.';return;}remember('user','Entrada '+arrival.value+', saída '+departure.value+'.');const stay={arrival:arrival.value,departure:departure.value};stopStep();guests(stay);});presentStep(card,form);
 }
 function guests(stay){
  const option=(text,value)=>el('option',{value},text),select=(label,min,max)=>el('select',{required:true,'aria-label':label},option('Selecione',''),Array.from({length:max-min+1},(_,i)=>option(String(i+min),String(i+min))));
  const adults=select('Adultos',1,10),kids=select('Crianças',0,6),error=el('p',{class:'step-error',role:'alert'});adults.value=stay.adults?String(stay.adults):'';kids.value=Number.isInteger(stay.kids)?String(stay.kids):'';
  const card=bubble('E quem vai aproveitar esses dias com você?'),form=el('form',{class:'step-card'},el('span',{class:'step-count'},'Etapa 2 de 3 · Hóspedes'),el('h2',{},day(stay.arrival)+' a '+day(stay.departure)),el('div',{class:'form-grid'},el('label',{},'Adultos',adults),el('label',{},'Crianças',kids)),error,el('div',{class:'step-actions'},el('button',{type:'button',class:'secondary',onclick:()=>dates(stay)},'Alterar datas'),el('button',{type:'submit',class:'primary'},'Continuar →')));
  form.addEventListener('submit',async e=>{e.preventDefault();if(busy||blocked||stepForm!==form)return;const completed={...stay,adults:Number(adults.value),kids:Number(kids.value),ages:(stay.ages||[]).slice(0,Number(kids.value))};stopStep();if(completed.kids)return childAge(completed,0);bubble(completed.adults+' adulto(s), nenhuma criança.','user');await quote({...completed,ages:[]});});presentStep(card,form);
 }
 function childAge(stay,index){
  const age=el('input',{type:'number',min:'0',max:'17',step:'1',required:true,value:stay.ages[index]??'','aria-label':'Idade em anos'}),card=bubble('Vamos conferir a idade das crianças.'),form=el('form',{class:'step-card'},el('span',{class:'step-count'},'Hóspedes · criança '+(index+1)+' de '+stay.kids),el('h2',{},'Quantos anos tem a criança '+(index+1)+'?'),el('label',{},'Idade em anos',age),el('button',{type:'button',class:'secondary',onclick:()=>{stay.ages[index]=age.value===''?undefined:Number(age.value);if(index)childAge(stay,index-1);else guests(stay);}},index?'Criança anterior':'Voltar aos hóspedes'),el('button',{type:'submit',class:'primary'},index<stay.kids-1?'Próxima criança →':'Consultar acomodações →'));
  form.addEventListener('submit',async e=>{e.preventDefault();if(busy||blocked||stepForm!==form)return;stay.ages[index]=Number(age.value);if(index<stay.kids-1)return childAge(stay,index+1);stopStep();bubble(stay.adults+' adulto(s), '+stay.kids+' criança(s).','user');await quote(stay);});presentStep(card,form);
 }
 async function quote(stay){
  if(busy||blocked)return;currentStay=stay;lock(true);const waiting=bubble('Consultando as tarifas e acomodações no motor oficial…','assistant',false);
  try{const result=await api('quote',{stay});waiting.remove();remember('user','Consulte a disponibilidade: '+JSON.stringify(stay));const card=bubble(result.booking.available?'Encontrei estas opções para a sua estadia. Escolha uma para conferir os próximos passos.':'O motor não retornou opções para essas datas. Podemos tentar outro período.');offers(card,result.booking);}
  catch(error){waiting.remove();const card=bubble(error.message,'assistant',false);card.append(el('button',{type:'button',class:'secondary retry',onclick:()=>quote(stay)},'Tentar consultar novamente'));}finally{lock(false);scroll();}
 }
 function offers(parent,booking){
  if(!booking||booking.provider!=='artax'||!Array.isArray(booking.rates))return;
  if(!booking.rates.length){parent.append(el('button',{type:'button',class:'secondary',onclick:()=>dates(booking)},'Tentar outras datas'));return;}
  const container=el('section',{class:'step-card'}),rates=booking.rates.slice(0,12);let index=0;
  function draw(){
   const rate=rates[index],body=el('div',{class:'offer-body'},el('p',{class:'price'},money(rate.totalCents)+' ',el('small',{},'total da estadia')),el('details',{},el('summary',{},'Condições da tarifa'),el('p',{},[rate.rateplanName,rate.cancellationPolicy,rate.prepaymentPolicy].filter(Boolean).join('\n'))));
   container.replaceChildren(el('span',{class:'step-count'},'Acomodação '+(index+1)+' de '+rates.length),el('h2',{},rate.roomName),el('section',{class:'offer'},safeUrl(rate.photo?.url)?el('img',{src:rate.photo.url,alt:rate.roomName,loading:'lazy',referrerpolicy:'no-referrer'}):null,body),el('p',{class:'quote-note'},day(booking.arrival)+' a '+day(booking.departure)+' · '+booking.adults+' adulto(s) · '+booking.kids+' criança(s)'));
   if(rates.length>1){const previous=el('button',{type:'button',class:'secondary',onclick:()=>{index--;draw();}},'Anterior'),next=el('button',{type:'button',class:'secondary',onclick:()=>{index++;draw();}},'Próxima');previous.disabled=index===0;next.disabled=index===rates.length-1;container.append(el('nav',{class:'offer-pages','aria-label':'Outras acomodações'},previous,el('span',{},(index+1)+' / '+rates.length),next));}
   container.append(el('button',{type:'button',class:'primary',onclick:()=>{if(busy||blocked||stepForm!==container)return;if(Date.parse(booking.expiresAt)<=Date.now()){stopStep();bubble('Vou atualizar as tarifas antes de continuar.');return quote({arrival:booking.arrival,departure:booking.departure,adults:booking.adults,kids:booking.kids,ages:booking.ages});}review(booking,rate);}},'Escolher esta acomodação'),el('button',{type:'button',class:'secondary',onclick:()=>dates(booking)},'Consultar outras datas'));
  }
  draw();presentStep(parent,container);
 }
 function review(booking,rate){
  bubble('Gostei da '+rate.roomName+'.','user');const card=bubble('Confira sua escolha. Você conclui seus dados e o pagamento no motor oficial da '+company.name+'.');
  const row=(k,v)=>el('div',{class:'review-line'},el('span',{},k),el('strong',{},v)),url=safeUrl(rate.reservationUrl);
  const panel=el('section',{class:'step-card'},el('span',{class:'step-count'},'Sua escolha'),el('h2',{},'Confira antes de continuar.'),row('Acomodação',rate.roomName),row('Entrada / saída',day(booking.arrival)+' / '+day(booking.departure)),row('Hóspedes',booking.adults+' adulto(s), '+booking.kids+' criança(s)'),row('Total consultado',money(rate.totalCents)),el('p',{class:'quote-note'},booking.notice||'Na próxima página, confira a tarifa e informe seus dados para finalizar.'));
  if(url)panel.append(el('a',{class:'primary',href:url,target:'_blank',rel:'noopener noreferrer',onclick:e=>{if(blocked||Date.parse(booking.expiresAt)<=Date.now()){e.preventDefault();if(!blocked){stopStep();bubble('Vou atualizar a consulta para você continuar com uma tarifa recente.');quote({arrival:booking.arrival,departure:booking.departure,adults:booking.adults,kids:booking.kids,ages:booking.ages});}}}},'Continuar para finalizar ↗'));presentStep(card,panel);
 }
 async function ask(message,showUser=true,pending=null){
  if(busy||blocked||!message.trim())return;stopStep();const request=pending||{message,history:history.slice(),requestId:crypto.randomUUID()};if(showUser)bubble(message,'user');lock(true);const waiting=bubble('Preparando sua resposta…','assistant',false);
  try{const result=await api('message',request);waiting.remove();const card=bubble(result.reply);showPhotos(card,result.photos);if(result.booking)offers(card,result.booking);input.value='';input.style.height='auto';}
  catch(error){waiting.remove();const card=bubble(error.message,'assistant',false);if(!blocked)card.append(el('button',{type:'button',class:'secondary retry',onclick:()=>ask(message,false,request)},'Tentar novamente'));}finally{lock(false);scroll();}
 }
 $('composer').addEventListener('submit',e=>{e.preventDefault();const text=input.value.trim();if(!text||busy||blocked)return;const reserveIntent=/\b(?:quero|gostaria(?: de)?|preciso(?: de)?|vamos)\s+(?:fazer\s+(?:uma\s+)?)?(?:reservar|uma reserva|reserva|consultar\s+(?:uma\s+)?(?:estadia|disponibilidade))\b|^\s*(?:reservar|fazer uma reserva|consultar (?:uma )?estadia)\b/i.test(text);if(company.bookingAvailable&&reserveIntent){input.value='';startBooking();}else ask(text);});
 input.addEventListener('keydown',e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing){e.preventDefault();$('composer').requestSubmit();}});
 input.addEventListener('input',()=>{input.style.height='auto';input.style.height=Math.min(input.scrollHeight,120)+'px';});
 $('close-photo').addEventListener('click',()=>$('photo-dialog').close());
 $('photo-dialog').addEventListener('click',e=>{if(e.target===$('photo-dialog'))$('photo-dialog').close();});
 async function init(){
  try{if(!/^[A-Za-z0-9_-]{10,300}\.[A-Za-z0-9_-]{43}$/.test(token))throw Error('Este link de teste está incompleto. Peça o link completo à equipe.');company=await api();$('brand-name').textContent=company.name;document.title=company.name+' · Atendimento';const mark=$('brand-mark');if(safeUrl(company.logo?.url)){mark.replaceChildren(el('img',{src:company.logo.url,alt:'',referrerpolicy:'no-referrer'}));mark.classList.toggle('dark',company.logo.displayTone==='dark');}else mark.textContent=company.name.charAt(0);bubble('Olá! Sou a assistente da '+company.name+'. Posso ajudar com informações, fotos'+(company.bookingAvailable?' e a consulta da sua estadia por aqui.':'.')+' Como posso ajudar?');if(company.bookingAvailable)quick.append(el('button',{type:'button',onclick:startBooking},'Consultar uma reserva'));quick.append(el('button',{type:'button',onclick:()=>{bubble('Quero ver fotos.','user');const card=bubble('Conheça um pouco da '+company.name+'.');showPhotos(card,company.photos);}},'Ver fotos'),el('button',{type:'button',onclick:()=>ask('Como funciona a hospedagem e o que está incluído?')},'O que está incluído?'));lock(false);}
  catch(error){blocked=true;$('brand-name').textContent='Página de teste';bubble(error.message,'assistant',false);lock(false);}
 }
 init();
})();
