(() => {
  'use strict';
  const BUSINESS='tenant-3bb6f568-4b0b-4e0c-8e00-387c61836342', endpoint='/piria/api/booking.php';
  const el=(tag,cls='',text)=>{const n=document.createElement(tag);n.className=cls;if(text!==undefined)n.textContent=text;return n;};
  const money=value=>new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'}).format(value/100);
  const date=value=>value.split('-').reverse().join('/');
  const today=()=>new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
  const nextDay=value=>new Date(Date.parse(value+'T12:00:00Z')+86400000).toISOString().slice(0,10);
  const steps=['Datas','Hóspedes','Acomodação','Titular','Conferência','Pagamento'];
  function progress(index,labels=steps){const list=el('ol','assistant-inline-progress');list.setAttribute('aria-label','Etapas da reserva');labels.forEach((label,i)=>{const item=el('li',i<index?'is-complete':i===index?'is-current':'');item.setAttribute('aria-label',(i+1)+'. '+label);item.title=label;if(i===index)item.setAttribute('aria-current','step');list.append(item);});return list;}
  function candidate(source){return source?.isPartner===true&&source.category==='hospedagem'&&(source.id===BUSINESS&&source.booking?.confirmationMode==='piria_inline'||source.booking?.confirmationMode==='external_motor'&&source.booking.availabilityQueryAvailable===true);}
  function guidedQuery(source,host,{autoOpen,onSubmit}){
    if(typeof onSubmit!=='function')return;
    const root=el('section','assistant-inline-booking assistant-stay-wizard'),toggle=el('button','assistant-inline-open','Consultar estadia por etapas'),body=el('div','assistant-inline-body');toggle.type='button';toggle.setAttribute('aria-expanded','false');body.hidden=true;root.append(toggle,body);host.append(root);
    let stage='dates',stay={},busy=false,notice='';
    const input=(form,label,name,type,value='')=>{const row=el('label','assistant-inline-field',label),n=el('input');n.name=name;n.type=type;n.value=value??'';n.required=true;n.disabled=busy;row.append(n);form.append(row);return n;};
    const back=(label,fn)=>{const b=el('button','assistant-inline-action assistant-inline-back',label);b.type='button';b.disabled=busy;b.addEventListener('click',fn);return b;};
    function draw(){
      body.replaceChildren();const labels=['Datas','Hóspedes',...(stay.kids>0?['Idades']:[]),'Conferência'],index=stage==='dates'?0:stage==='guests'?1:stage==='ages'?2:labels.length-1;
      body.append(progress(index,labels),el('small','assistant-inline-step','Etapa '+(index+1)+' de '+labels.length+' · '+labels[index]),el('h4','',stage==='dates'?'Quando você quer ir?':stage==='guests'?'Quem vai se hospedar?':stage==='ages'?'Qual a idade das crianças?':'Confira antes de consultar.'));
      if(stage==='sent'){body.append(el('p','','Consulta enviada à PirIA. A resposta aparece nesta conversa.'),back('Alterar a consulta',()=>{stage='dates';draw();}));return;}
      const form=el('form','assistant-inline-form');form.noValidate=true;
      let save;
      if(stage==='dates'){
        const a=input(form,'Entrada','arrival','date',stay.arrival),d=input(form,'Saída','departure','date',stay.departure);a.min=today();d.min=stay.arrival?nextDay(stay.arrival):today();a.addEventListener('change',()=>{d.min=a.value?nextDay(a.value):today();});save=()=>{stay={...stay,arrival:a.value,departure:d.value};stage='guests';};
      }else if(stage==='guests'){
        const a=input(form,'Adultos','adults','number',stay.adults),k=input(form,'Crianças','kids','number',stay.kids);a.min='1';a.max='30';a.step='1';k.min='0';k.max='10';k.step='1';
        save=()=>{stay={...stay,adults:Number(a.value),kids:Number(k.value),ages:(stay.ages||[]).slice(0,Number(k.value))};if(stay.kids===0)stay.ages=[];stage=stay.kids>0?'ages':'review';};form.append(back('Voltar às datas',()=>{stay={...stay,adults:a.value===''?undefined:Number(a.value),kids:k.value===''?undefined:Number(k.value)};stage='dates';draw();}));
      }else if(stage==='ages'){
        const fields=[];for(let i=0;i<stay.kids;i++){const n=input(form,'Idade da criança '+(i+1),'age'+i,'number',stay.ages?.[i]);n.min='0';n.max='17';n.step='1';fields.push(n);}save=()=>{stay.ages=fields.map(n=>Number(n.value));stage='review';};form.append(back('Voltar aos hóspedes',()=>{stay.ages=fields.map(n=>n.value===''?undefined:Number(n.value));stage='guests';draw();}));
      }else{
        body.append(el('p','',source.name),el('p','assistant-inline-period',date(stay.arrival)+' a '+date(stay.departure)+' · '+stay.adults+' adulto(s) · '+stay.kids+' criança(s)'+(stay.kids?' · Idades: '+stay.ages.join(', '):'')),el('small','assistant-inline-fine','Esta ação consulta vagas e valores. Não cria uma reserva nem cobrança.'));
        form.append(back('Revisar hóspedes',()=>{stage='guests';draw();}));
      }
      const submit=el('button','assistant-inline-action',busy?'Consultando…':stage==='review'?'Consultar vagas e valores':'Continuar');submit.type='submit';submit.disabled=busy;form.append(submit);body.append(form);
      form.addEventListener('submit',async event=>{event.preventDefault();if(busy||!form.reportValidity())return;notice='';if(save){save();draw();return;}busy=true;draw();try{const text='Consultar disponibilidade em '+source.name+'. Entrada: '+stay.arrival+'. Saída: '+stay.departure+'. Adultos: '+stay.adults+'. Crianças: '+stay.kids+'. Idades das crianças: '+(stay.kids?stay.ages.join(', '):'nenhuma criança')+'.';if(await onSubmit(text)===false)throw Error('Aguarde a resposta atual e tente consultar novamente.');stage='sent';}catch(e){notice=e.message;}finally{busy=false;draw();}});
      if(notice){const p=el('p','assistant-inline-error',notice);p.setAttribute('role','status');body.append(p);}
    }
    toggle.addEventListener('click',()=>{body.hidden=!body.hidden;toggle.setAttribute('aria-expanded',String(!body.hidden));if(!body.hidden)draw();});if(autoOpen)toggle.click();
  }
  function render(source,host,{autoOpen=false,onSubmit}={}){
    if(!candidate(source))return;
    if(source.booking.confirmationMode!=='piria_inline')return guidedQuery(source,host,{autoOpen,onSubmit});
    const root=el('section','assistant-inline-booking'),toggle=el('button','assistant-inline-open','Reservar com a PirIA'),body=el('div','assistant-inline-body');
    toggle.type='button';toggle.setAttribute('aria-expanded','false');body.hidden=true;root.append(toggle,body);host.append(root);
    let opened=false,busy=false,stage='loading',notice='',quote,flow,sessionToken,guest={},stay={},timer,uncertain=false,controller;
    async function api(selection){
      const abort=controller=new AbortController(),timeout=setTimeout(()=>abort.abort(),27000);
      try{
        const response=await fetch(endpoint+(selection?'':'?businessId='+BUSINESS),{method:selection?'POST':'GET',credentials:'same-origin',redirect:'error',headers:{Accept:'application/json',...(selection?{'Content-Type':'application/json'}:{})},...(selection?{body:JSON.stringify({businessId:BUSINESS,...selection})}:{}),signal:abort.signal});
        const data=await response.json();if(!response.ok)throw Object.assign(Error(typeof data.error==='string'?data.error:'Não foi possível consultar agora.'),{code:data.code});
        if(data.businessId!==BUSINESS)throw Error('Não foi possível validar a resposta da reserva.');return data;
      }finally{clearTimeout(timeout);if(controller===abort)controller=null;}
    }
    const button=(label,action)=>{const b=el('button','assistant-inline-action',label);b.type='button';b.disabled=busy;b.addEventListener('click',action);return b;};
    function field(form,labelText,name,type,value='',required=true){const label=el('label','assistant-inline-field',labelText),input=el('input');input.name=name;input.type=type;input.value=value;input.required=required;input.disabled=busy;label.append(input);form.append(label);return input;}
    function title(step,heading){if(typeof step==='number')body.append(progress(step-1));const h=el('h4','',heading);h.tabIndex=-1;body.append(el('small','assistant-inline-step',typeof step==='number'?'Etapa '+step+' de '+steps.length+' · '+steps[step-1]:step),h);}
    function period(){body.append(el('p','assistant-inline-period',date(stay.arrival)+' a '+date(stay.departure)+' · '+stay.adults+' adulto(s) · '+stay.kids+' criança(s)'));}
    function offer(){body.append(el('h4','',quote.offer.name),el('p','assistant-inline-period',quote.offer.rateplanName),el('strong','assistant-inline-total',money(quote.offer.amountCents)));}
    function policies(){for(const [label,value] of [['Pagamento',quote.offer.prepaymentPolicy],['Cancelamento',quote.offer.cancellationPolicy]]){const details=el('details','assistant-inline-policy');details.append(el('summary','',label),el('p','',value||'As condições precisam ser apresentadas e conferidas pela pousada antes de confirmar.'));body.append(details);}}
    async function action(task,{mutation=false}={}){
      if(busy)return;busy=true;notice='';draw();
      try{await task();}catch(e){notice=e.message;if(mutation&&e.code==='SERRA_BOOKING_INVALID'){stage='guest';}else if(mutation){uncertain=true;stage='payment';notice='Não foi possível confirmar o resultado da operação. Consulte o andamento antes de tentar novamente. Nenhuma operação será repetida automaticamente.';}}
      finally{busy=false;draw();}
    }
    function schedule(){clearTimeout(timer);if(!opened||!flow||flow.paymentReceived||!['pix_ready','pix_recording','pix_creating','booking_creating','booking_verifying'].includes(flow.state))return;timer=setTimeout(()=>{if(opened&&root.isConnected&&root.closest('dialog')?.open!==false&&!busy)void refresh();},15000);}
    async function refresh(){await action(async()=>{flow=await api({action:'status',sessionToken});uncertain=false;stage=flow.state==='quoted'?'guest':'payment';});schedule();}
    function draw(){
      const restoreFocus=opened&&root.contains(document.activeElement);body.replaceChildren();root.setAttribute('aria-busy',String(busy));
      if(stage==='loading'){title('RESERVA NA PIRIA','Conectando à pousada…');return;}
      if(stage==='error'){
        title('RESERVA NA PIRIA','Não consegui conectar agora.');body.append(button('Tentar conectar novamente',()=>void load()));
      }else if(stage==='pending'){
        title('RESERVA NA PIRIA','Estamos preparando esta conexão.');
        body.append(el('p','','O Serra do Juá ainda precisa cadastrar e validar as acomodações e tarifas reais. Assim que a venda for liberada, você poderá consultar e concluir por aqui.'),el('small','assistant-inline-fine','Nenhuma reserva ou cobrança foi criada.'));
        body.append(button('Verificar novamente',()=>void load()));
      }else if(stage==='dates'){
        title(1,'Quando você quer ir?');
        const form=el('form','assistant-inline-form');
        const arrival=field(form,'Entrada','arrival','date',stay.arrival),departure=field(form,'Saída','departure','date',stay.departure);arrival.min=today();departure.min=stay.arrival?nextDay(stay.arrival):today();arrival.addEventListener('change',()=>{departure.min=arrival.value?nextDay(arrival.value):today();});
        const submit=el('button','assistant-inline-action','Continuar para hóspedes');submit.type='submit';form.append(submit);form.addEventListener('submit',event=>{event.preventDefault();if(!form.reportValidity())return;stay={...stay,arrival:arrival.value,departure:departure.value};stage='guests';draw();});body.append(form);
      }else if(stage==='guests'){
        title(2,'Quem vai se hospedar?');const form=el('form','assistant-inline-form');
        const adults=field(form,'Adultos','adults','number',stay.adults??''),kids=field(form,'Crianças','kids','number',stay.kids??'');adults.min='1';adults.max='30';adults.step='1';kids.min='0';kids.max='10';kids.step='1';
        const submit=el('button','assistant-inline-action',busy?'Consultando…':'Continuar');submit.type='submit';submit.disabled=busy;form.append(button('Voltar às datas',()=>{stay={...stay,adults:adults.value===''?undefined:Number(adults.value),kids:kids.value===''?undefined:Number(kids.value)};stage='dates';draw();}),submit);
        form.addEventListener('submit',event=>{event.preventDefault();if(!form.reportValidity())return;stay={...stay,adults:Number(adults.value),kids:Number(kids.value),ages:(stay.ages||[]).slice(0,Number(kids.value))};if(stay.kids){stage='ages';draw();}else{stay.ages=[];void action(async()=>{quote=await api({action:'quote',stay});stage='offer';});}});body.append(form);
      }else if(stage==='ages'){
        title(2,'Qual a idade das crianças?');const form=el('form','assistant-inline-form');
        const ageBox=el('div','assistant-inline-ages');form.append(ageBox);
        for(let i=0;i<stay.kids;i++){const input=field(ageBox,'Idade da criança '+(i+1),'age'+i,'number',stay.ages?.[i]??'');input.min='0';input.max='17';input.step='1';}
        const submit=el('button','assistant-inline-action',busy?'Consultando…':'Consultar acomodação e valor');submit.type='submit';submit.disabled=busy;form.append(submit);
        form.append(button('Voltar aos hóspedes',()=>{stay.ages=[...ageBox.querySelectorAll('input')].map(i=>i.value===''?undefined:Number(i.value));stage='guests';draw();}));
        form.addEventListener('submit',event=>{event.preventDefault();if(!form.reportValidity())return;stay.ages=[...ageBox.querySelectorAll('input')].map(i=>Number(i.value));void action(async()=>{quote=await api({action:'quote',stay});stage='offer';});});
        body.append(form,el('small','assistant-inline-fine','Consulta ao sistema da pousada. Vagas e valores são conferidos antes de confirmar.'));
      }else if(stage==='offer'){
        title(3,'Confira a opção encontrada.');period();offer();policies();
        body.append(button('Escolher esta acomodação',()=>void action(async()=>{const value=await api({action:'start',quoteToken:quote.quoteToken});sessionToken=value.sessionToken;flow=value;stage='guest';})),button('Alterar datas ou hóspedes',()=>{quote=null;stage='dates';draw();}));
      }else if(stage==='guest'){
        title(4,'Seus dados para a reserva.');
        body.append(el('p','assistant-inline-fine','Este formulário envia seus dados ao sistema de reservas e pagamento. Eles não são enviados na conversa com a IA.'));
        const form=el('form','assistant-inline-form'),name=field(form,'Nome completo','name','text',guest.name),email=field(form,'E-mail','email','email',guest.email),phone=field(form,'Telefone com DDD','phone','tel',guest.phone),document=field(form,'CPF do titular','document','text',guest.document);
        name.minLength=4;name.maxLength=140;name.autocomplete='name';email.maxLength=150;email.autocomplete='email';phone.maxLength=25;phone.autocomplete='tel';document.maxLength=14;document.inputMode='numeric';document.autocomplete='off';
        const submit=el('button','assistant-inline-action','Conferir antes de confirmar');submit.type='submit';form.append(submit);
        form.addEventListener('submit',event=>{event.preventDefault();if(!form.reportValidity())return;guest={name:name.value,email:email.value,phone:phone.value,document:document.value};stage='review';draw();});body.append(form);
      }else if(stage==='review'){
        title(5,'Confira sua reserva.');period();offer();policies();
        body.append(el('p','',guest.name+' · CPF ***.***.***-'+guest.document.replace(/\D/g,'').slice(-2)));
        const label=el('label','assistant-inline-consent'),check=el('input');check.type='checkbox';check.disabled=busy;label.append(check,el('span','','Li e aceito as condições de pagamento e cancelamento apresentadas.'));body.append(label);
        const confirm=button('Confirmar reserva e continuar',()=>{if(!check.checked)return;void action(async()=>{flow=await api({action:'reserve',sessionToken,guest,acceptedTerms:true});guest={};stage='payment';schedule();},{mutation:true});});confirm.disabled=true;check.addEventListener('change',()=>{confirm.disabled=busy||!check.checked;});
        body.append(confirm,button('Editar meus dados',()=>{stage='guest';draw();}),el('small','assistant-inline-fine','Este passo registra a reserva. A geração e o pagamento do Pix são etapas separadas.'));
      }else if(stage==='payment'){
        title(6,flow?.paymentReceived?'Pagamento recebido.':'Acompanhe por aqui.');
        if(flow){
          body.append(el('p','',flow.offer.name+' · '+money(flow.offer.amountCents)),el('small','assistant-inline-fine','Referência: '+flow.reference+(flow.pmsBookingId?' · Reserva: '+flow.pmsBookingId:'')));
          if(flow.paymentReceived)body.append(el('p','assistant-inline-success','Recebimento confirmado pelo sistema de pagamento da pousada. A confirmação da hospedagem segue as condições da reserva.'));
          else if(flow.state==='booking_registered'&&!uncertain)body.append(el('p','','Reserva registrada no sistema da pousada. Você pode gerar o Pix abaixo.'),button('Gerar Pix de '+money(flow.offer.amountCents),()=>void action(async()=>{flow=await api({action:'pix',sessionToken,confirmPayment:true});schedule();},{mutation:true})));
          else if(flow.state==='pix_ready'&&flow.pix&&flow.qrImage){
            const image=el('img','assistant-inline-qr');image.src=flow.qrImage;image.alt='QR Code Pix desta reserva';image.width=230;image.height=230;
            const code=el('textarea','assistant-inline-pix');code.readOnly=true;code.value=flow.pix;code.setAttribute('aria-label','Código Pix copia e cola');
            body.append(image,code,button('Copiar código Pix',()=>{navigator.clipboard.writeText(flow.pix).then(()=>{notice='Código Pix copiado.';draw();}).catch(()=>{notice='Selecione o código acima para copiar.';draw();});}),el('p','assistant-inline-fine','Depois de pagar no aplicativo do seu banco, aguarde a conferência automática. Não faça um segundo pagamento.'));
          }else if(/failed|review|uncertain/.test(flow.state))body.append(el('p','assistant-inline-fine','Esta operação precisa de conferência da pousada. Uma nova reserva ou cobrança não será criada automaticamente.'));
          else body.append(el('p','assistant-inline-fine','Conferindo o andamento no sistema da pousada…'));
          body.append(button('Atualizar andamento',()=>void refresh()));
        }
      }
      if(notice){const note=el('p','assistant-inline-error',notice);note.setAttribute('role','status');body.append(note);}
      if(restoreFocus)body.querySelector('h4')?.focus({preventScroll:true});
    }
    async function load(){await action(async()=>{stage='loading';const status=await api();stage=status.bookingEnabled===true&&status.state==='ready'?'dates':'pending';});if(stage==='loading'){stage='error';draw();}}
    toggle.addEventListener('click',()=>{opened=!opened;body.hidden=!opened;toggle.setAttribute('aria-expanded',String(opened));if(opened){if(stage==='loading')void load();else schedule();}else clearTimeout(timer);});
    if(autoOpen)toggle.click();
  }
  window.PiriaBooking={candidate,render};
})();
