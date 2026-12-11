(() => {
  'use strict';
  const BUSINESS='tenant-3bb6f568-4b0b-4e0c-8e00-387c61836342', endpoint='/piria/api/booking.php';
  const el=(tag,cls='',text)=>{const n=document.createElement(tag);n.className=cls;if(text!==undefined)n.textContent=text;return n;};
  const money=value=>new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'}).format(value/100);
  const date=value=>value.split('-').reverse().join('/');
  const today=()=>new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
  function candidate(source){return source?.id===BUSINESS&&source.isPartner===true&&source.category==='hospedagem'&&source.booking?.confirmationMode==='piria_inline';}
  function render(source,host,{autoOpen=false}={}){
    if(!candidate(source))return;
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
    function title(step,heading){body.append(el('small','assistant-inline-step',step),el('h4','',heading));}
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
      body.replaceChildren();root.setAttribute('aria-busy',String(busy));
      if(stage==='loading'){title('RESERVA NA PIRIA','Conectando à pousada…');return;}
      if(stage==='error'){
        title('RESERVA NA PIRIA','Não consegui conectar agora.');body.append(button('Tentar conectar novamente',()=>void load()));
      }else if(stage==='pending'){
        title('RESERVA NA PIRIA','Estamos preparando esta conexão.');
        body.append(el('p','','O Serra do Juá ainda precisa cadastrar e validar as acomodações e tarifas reais. Assim que a venda for liberada, você poderá consultar e concluir por aqui.'),el('small','assistant-inline-fine','Nenhuma reserva ou cobrança foi criada.'));
        body.append(button('Verificar novamente',()=>void load()));
      }else if(stage==='dates'){
        title('1 · SUA ESTADIA','Quando você quer ir?');
        const form=el('form','assistant-inline-form');
        const arrival=field(form,'Entrada','arrival','date',stay.arrival),departure=field(form,'Saída','departure','date',stay.departure);arrival.min=today();departure.min=stay.arrival||today();arrival.addEventListener('change',()=>{departure.min=arrival.value;});
        const adults=field(form,'Adultos','adults','number',stay.adults??''),kids=field(form,'Crianças','kids','number',stay.kids??'');adults.min='1';adults.max='30';adults.step='1';kids.min='0';kids.max='10';kids.step='1';
        const ageBox=el('div','assistant-inline-ages');form.append(ageBox);
        const ages=()=>{const previous=[...ageBox.querySelectorAll('input')].map(i=>i.value);ageBox.replaceChildren();for(let i=0;i<Math.min(10,Math.max(0,Number(kids.value)));i++){const input=field(ageBox,'Idade da criança '+(i+1),'age'+i,'number',previous[i]??stay.ages?.[i]??'');input.min='0';input.max='17';input.step='1';}};kids.addEventListener('input',ages);ages();
        const submit=el('button','assistant-inline-action',busy?'Consultando…':'Consultar acomodação e valor');submit.type='submit';submit.disabled=busy;form.append(submit);
        form.addEventListener('submit',event=>{event.preventDefault();if(!form.reportValidity())return;stay={arrival:arrival.value,departure:departure.value,adults:Number(adults.value),kids:Number(kids.value),ages:[...ageBox.querySelectorAll('input')].map(i=>Number(i.value))};void action(async()=>{quote=await api({action:'quote',stay});stage='offer';});});
        body.append(form,el('small','assistant-inline-fine','Consulta ao sistema da pousada. Vagas e valores são conferidos antes de confirmar.'));
      }else if(stage==='offer'){
        title('2 · SUA ACOMODAÇÃO','Confira a opção encontrada.');period();offer();policies();
        body.append(button('Escolher esta acomodação',()=>void action(async()=>{const value=await api({action:'start',quoteToken:quote.quoteToken});sessionToken=value.sessionToken;flow=value;stage='guest';})),button('Alterar datas ou hóspedes',()=>{quote=null;stage='dates';draw();}));
      }else if(stage==='guest'){
        title('3 · TITULAR','Seus dados para a reserva.');
        body.append(el('p','assistant-inline-fine','Este formulário envia seus dados ao sistema de reservas e pagamento. Eles não são enviados na conversa com a IA.'));
        const form=el('form','assistant-inline-form'),name=field(form,'Nome completo','name','text',guest.name),email=field(form,'E-mail','email','email',guest.email),phone=field(form,'Telefone com DDD','phone','tel',guest.phone),document=field(form,'CPF do titular','document','text',guest.document);
        name.minLength=4;name.maxLength=140;name.autocomplete='name';email.maxLength=150;email.autocomplete='email';phone.maxLength=25;phone.autocomplete='tel';document.maxLength=14;document.inputMode='numeric';document.autocomplete='off';
        const submit=el('button','assistant-inline-action','Conferir antes de confirmar');submit.type='submit';form.append(submit);
        form.addEventListener('submit',event=>{event.preventDefault();if(!form.reportValidity())return;guest={name:name.value,email:email.value,phone:phone.value,document:document.value};stage='review';draw();});body.append(form);
      }else if(stage==='review'){
        title('4 · CONFERÊNCIA','Confira sua reserva.');period();offer();policies();
        body.append(el('p','',guest.name+' · CPF ***.***.***-'+guest.document.replace(/\D/g,'').slice(-2)));
        const label=el('label','assistant-inline-consent'),check=el('input');check.type='checkbox';check.disabled=busy;label.append(check,el('span','','Li e aceito as condições de pagamento e cancelamento apresentadas.'));body.append(label);
        const confirm=button('Confirmar reserva e continuar',()=>{if(!check.checked)return;void action(async()=>{flow=await api({action:'reserve',sessionToken,guest,acceptedTerms:true});guest={};stage='payment';schedule();},{mutation:true});});confirm.disabled=true;check.addEventListener('change',()=>{confirm.disabled=busy||!check.checked;});
        body.append(confirm,button('Editar meus dados',()=>{stage='guest';draw();}),el('small','assistant-inline-fine','Este passo registra a reserva. A geração e o pagamento do Pix são etapas separadas.'));
      }else if(stage==='payment'){
        title('5 · RESERVA E PAGAMENTO',flow?.paymentReceived?'Pagamento recebido.':'Acompanhe por aqui.');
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
    }
    async function load(){await action(async()=>{stage='loading';const status=await api();stage=status.bookingEnabled===true&&status.state==='ready'?'dates':'pending';});if(stage==='loading'){stage='error';draw();}}
    toggle.addEventListener('click',()=>{opened=!opened;body.hidden=!opened;toggle.setAttribute('aria-expanded',String(opened));if(opened){if(stage==='loading')void load();else schedule();}else clearTimeout(timer);});
    if(autoOpen)toggle.click();
  }
  window.PiriaBooking={candidate,render};
})();
