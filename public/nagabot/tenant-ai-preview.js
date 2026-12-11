(() => {
  'use strict';
  const el=(tag,attrs={},...children)=>{
    const node=document.createElement(tag);
    for(const [key,value] of Object.entries(attrs)){
      if(key.startsWith('on'))node.addEventListener(key.slice(2).toLowerCase(),value);
      else if(value!==false&&value!==undefined&&value!==null){if(key in node&&!key.startsWith('aria-'))node[key]=value;else node.setAttribute(key,value);}
    }
    for(const child of children.flat(Infinity))if(child!==null&&child!==undefined&&child!==false)node.append(child instanceof Node?child:document.createTextNode(String(child)));
    return node;
  };
  const field=(label,control)=>el('label',{className:'tw-field'},label,control);
  const dateLabel=value=>value.split('-').reverse().join('/');
  const money=value=>new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'}).format(value/100);
  const officialUrl=value=>{try{const u=new URL(value);return u.protocol==='https:'&&!u.username&&!u.password&&!u.port&&/^[a-z0-9]+(?:-[a-z0-9]+)*\.artaxnet\.com$/.test(u.hostname)&&u.pathname==='/search'?u.href:'';}catch{return '';}};
  const imageUrl=value=>{try{const u=new URL(value);return u.protocol==='https:'&&!u.username&&!u.password&&!u.port?u.href:'';}catch{return '';}};
  function create({api,base,isAdmin,isCurrent=()=>true,readiness={}}){
    let disposed=false,busy=false,history=[],requestId=crypto.randomUUID(),generation=0,phase='dates',quote=null,chosen=null;
    const root=el('section',{className:'tw-card tw-ai-preview'});
    const current=()=>!disposed&&isCurrent();
    const log=el('div',{className:'tw-ai-chat-log',role:'log','aria-label':'Conversa de teste','aria-live':'polite'});
    const message=el('textarea',{required:true,maxLength:1000,rows:3,disabled:!isAdmin,placeholder:'Converse como um hóspede. Ex.: Quero reservar uma suíte.'});
    const submit=el('button',{type:'submit',className:'button primary',disabled:!isAdmin},'Enviar pergunta');
    const reset=el('button',{type:'button',className:'button secondary',disabled:!isAdmin,onClick:()=>{
      if(busy)return;generation++;history=[];requestId=crypto.randomUUID();message.value='';log.replaceChildren();booking.hidden=true;quote=null;chosen=null;greet();
    }},'Nova conversa');
    const status=el('p',{className:'tw-ai-preview-status',role:'status'});
    const error=el('p',{className:'tw-form-error',role:'alert',hidden:true});
    const form=el('form',{className:'tw-ai-preview-form'},field('Pergunta de teste',message),el('div',{className:'tw-ai-actions'},submit,reset));
    const booking=el('section',{className:'tw-test-booking',hidden:true,'aria-label':'Teste de reserva'});
    const conversation=el('div',{className:'tw-preview-conversation'},log,form,status,error);
    const start=el('button',{type:'button',className:'button secondary',disabled:!isAdmin||readiness.booking?.liveInventory!==true,onClick:()=>{
      if(busy)return;phase='dates';quote=null;chosen=null;conversation.hidden=true;start.hidden=true;booking.hidden=false;drawBooking();booking.scrollIntoView?.({block:'nearest'});
    }},'Testar reserva por etapas');
    function append(role,content){const article=el('article',{className:'tw-ai-chat-message '+(role==='user'?'tw-ai-user':'tw-ai-assistant')},el('strong',{},role==='user'?'Você':'PirIA · prévia'),el('p',{},content));log.append(article);article.scrollIntoView?.({block:'nearest'});}
    function greet(){append('assistant','Olá! Teste o atendimento do seu estabelecimento por aqui. A conversa mantém o contexto; o botão abaixo abre as etapas da reserva.');}
    const boundedHistory=()=>{const list=history.slice(-6).map(item=>({role:item.role,content:item.content.slice(0,2000)}));while(list.reduce((sum,item)=>sum+item.content.length,0)>8000)list.splice(0,2);return list;};
    function lock(value){busy=value;submit.disabled=!isAdmin||value;reset.disabled=!isAdmin||value;start.disabled=!isAdmin||value||readiness.booking?.liveInventory!==true;}
    message.addEventListener('input',()=>requestId=crypto.randomUUID());
    form.addEventListener('submit',async event=>{
      event.preventDefault();if(busy||!isAdmin||!current())return;if(!message.checkValidity()){message.reportValidity();return;}
      const input=message.value.trim();if(!input)return;
      const ticket=generation;lock(true);error.hidden=true;status.textContent='A PirIA está preparando a resposta…';
      try{
        const response=await api(base+'/ai/preview',{method:'POST',data:{message:input,requestId,history:boundedHistory()}});
        if(!current()||ticket!==generation)return;
        if(typeof response.reply!=='string')throw Error('Não foi possível interpretar a resposta.');
        append('user',input);append('assistant',response.reply);history.push({role:'user',content:input},{role:'assistant',content:response.reply});
        message.value='';requestId=crypto.randomUUID();status.textContent='Resposta de teste. Não enviada a nenhum cliente.';
      }catch(failure){if(current()&&ticket===generation){error.textContent=failure.message;error.hidden=false;status.textContent='';}}
      finally{if(current()&&ticket===generation)lock(false);}
    });
    const arrival=el('input',{type:'date',required:true}),departure=el('input',{type:'date',required:true});
    const adults=el('input',{type:'number',min:1,max:30,required:true}),kids=el('input',{type:'number',min:0,max:10,required:true});
    const ages=el('div',{className:'tw-form-grid'});
    let ageInputs=[],stay;
    kids.addEventListener('input',()=>{
      const count=Number(kids.value);if(!Number.isInteger(count)||count<0||count>10)return;
      const previous=ageInputs.map(input=>input.value);ageInputs=Array.from({length:count},(_,index)=>el('input',{type:'number',required:true,min:0,max:17,value:previous[index]||''}));
      ages.replaceChildren(...ageInputs.map((input,index)=>field('Idade da criança '+(index+1),input)));
    });
    const valid=controls=>{for(const control of controls)if(!control.checkValidity()){control.reportValidity();return false;}return true;};
    function drawBooking(){
      const steps=['Datas','Hóspedes','Acomodação','Conferência'],index={dates:0,guests:1,offers:2,review:3}[phase];
      const progress=el('ol',{className:'tw-test-progress','aria-label':'Etapas da reserva'},steps.map((title,i)=>el('li',{'aria-current':i===index?'step':null,className:i===index?'current':''},(i+1)+'. '+title)));
      const body=el('div',{className:'tw-test-booking-body'}),failure=el('p',{className:'tw-form-error',role:'alert',hidden:true});
      const back=(title,next)=>el('button',{type:'button',className:'button secondary',onClick:()=>{if(busy)return;phase=next;drawBooking();}},title);
      if(phase==='dates'){
        const next=el('button',{type:'button',className:'button primary',onClick:()=>{
          departure.setCustomValidity(arrival.value&&departure.value&&departure.value<=arrival.value?'A saída deve ser após a entrada.':'');
          if(valid([arrival,departure])){phase='guests';drawBooking();}
        }},'Continuar para hóspedes');
        body.append(el('h3',{},'Quando será a estadia?'),el('div',{className:'tw-form-grid'},field('Entrada',arrival),field('Saída',departure)),next);
      }else if(phase==='guests'){
        const consult=el('button',{type:'button',className:'button primary',onClick:async()=>{
          if(busy||!valid([adults,kids,...ageInputs]))return;
          stay={arrival:arrival.value,departure:departure.value,adults:Number(adults.value),kids:Number(kids.value),ages:ageInputs.map(input=>Number(input.value))};
          const ticket=generation;lock(true);consult.disabled=true;failure.hidden=true;consult.textContent='Consultando o Artax…';
          try{const response=await api(base+'/booking/quote',{method:'POST',data:stay});if(!current()||ticket!==generation)return;
            if(!response.booking||!Array.isArray(response.booking.rates)||!officialUrl(response.booking.reservationUrl))throw Error('Não foi possível conferir a consulta.');
            quote=response.booking;chosen=null;phase='offers';drawBooking();
          }catch(error){if(current()&&ticket===generation){failure.textContent=error.message;failure.hidden=false;}}
          finally{if(current()&&ticket===generation){lock(false);consult.disabled=false;consult.textContent='Consultar acomodações';}}
        }},'Consultar acomodações');
        body.append(el('h3',{},'Quem vai se hospedar?'),el('div',{className:'tw-form-grid'},field('Adultos',adults),field('Crianças (0 se não houver)',kids)),ages,el('div',{className:'tw-ai-actions'},back('Voltar às datas','dates'),consult),failure);
      }else if(phase==='offers'){
        body.append(el('h3',{},quote.available?'Escolha sua acomodação':'Sem opções para esse período'),el('p',{},dateLabel(stay.arrival)+' a '+dateLabel(stay.departure)+' · '+stay.adults+' adulto(s) · '+stay.kids+' criança(s)'));
        for(const rate of quote.rates){
          const photo=imageUrl(rate.photo?.url),choose=el('button',{type:'button',className:'button primary',onClick:()=>{if(busy)return;chosen=rate;phase='review';drawBooking();}},'Conferir esta acomodação');
          body.append(el('article',{className:'tw-test-offer'},photo?el('img',{src:photo,alt:rate.roomName,loading:'lazy'}):null,el('h4',{},rate.roomName),el('p',{},rate.rateplanName),el('strong',{},money(rate.totalCents)+' · total da estadia'),rate.cancellationPolicy?el('p',{},rate.cancellationPolicy):null,rate.prepaymentPolicy?el('p',{},rate.prepaymentPolicy):null,choose));
        }
        if(!quote.available)body.append(el('p',{},'Tente outras datas. Nenhuma reserva foi criada.'));
        body.append(back('Alterar a busca','dates'));
      }else if(phase==='review'){
        const expired=Date.parse(quote.expiresAt)<=Date.now(),url=officialUrl(chosen.reservationUrl);
        body.append(el('h3',{},'Confira antes de seguir'),el('strong',{},chosen.roomName),el('p',{},dateLabel(stay.arrival)+' a '+dateLabel(stay.departure)+' · '+stay.adults+' adulto(s) · '+stay.kids+' criança(s)'),el('p',{},'Total consultado: '+money(chosen.totalCents)),el('p',{},'Próxima etapa: Artax'),el('ol',{},el('li',{},'Datas e hóspedes preenchidos; sua categoria já fica filtrada.'),el('li',{},'Selecione a quantidade de quartos e confira a tarifa no Artax.'),el('li',{},'Informe seus dados e conclua com a forma de pagamento oferecida pela pousada.')),
          el('p',{className:'tw-note'},'Pix na PirIA ainda não está disponível. O teste não emite cobrança, não bloqueia quartos e não confirma uma reserva.'));
        if(!expired&&url){
          const link=el('a',{className:'button primary',href:url,target:'_blank',rel:'noopener noreferrer'},'Continuar no Artax');
          link.addEventListener('click',event=>{if(Date.parse(quote.expiresAt)<=Date.now()){event.preventDefault();failure.textContent='A consulta expirou. Consulte novamente para conferir valores e vagas.';failure.hidden=false;}else status.textContent='Continuação aberta no Artax. O retorno ao painel não comprova pagamento ou reserva.';});body.append(link);
        }else body.append(el('p',{className:'tw-note'},'A consulta expirou. Consulte novamente antes de continuar.'));
        body.append(back('Consultar novamente','guests'),back('Ver outras acomodações','offers'),failure);
      }
      const chat=el('button',{type:'button',className:'button secondary',onClick:()=>{if(busy)return;booking.hidden=true;conversation.hidden=false;start.hidden=false;}},'Voltar à conversa');
      booking.replaceChildren(el('p',{className:'eyebrow'},'TESTE COM DISPONIBILIDADE REAL'),progress,body,chat);
    }
    root.append(el('div',{className:'tw-section-heading'},el('div',{},el('h2',{},'Converse e teste a reserva.'),el('p',{},'Uma conversa contínua com as orientações do seu estabelecimento.'))),el('p',{className:'tw-note'},'Cada pergunta conta no limite da IA. A consulta de acomodações usa o Artax; a conclusão ocorre no motor oficial.'),conversation,start);
    if(readiness.booking?.liveInventory!==true)root.append(el('p',{className:'tw-note'},'O teste de reserva aguarda uma integração de disponibilidade ativa.'));
    root.append(booking);
    greet();
    return {element:root,dispose(){disposed=true;generation++;history=[];}};
  }
  window.PiriturAiPreview={create};
})();
