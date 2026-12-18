(() => {
 'use strict';
 const roles={limpeza:'Limpeza',camareira:'Camareira / arrumação',cozinha:'Cozinha',garcom:'Garçom / atendimento',recepcao:'Recepção',jardinagem:'Jardinagem',manutencao:'Manutenção',eventos:'Apoio a eventos',gerais:'Serviços gerais'};
 const areas={centro:'Centro',urbana:'Outros bairros',rural:'Zona rural'};
 const statuses={open:'Aberta',full:'Vagas preenchidas',closed:'Encerrada',cancelled:'Cancelada',pending:'Em análise',selected:'Escolhido',declined:'Não selecionado',withdrawn:'Retirada'};
 const el=(tag,attrs={},...children)=>{const n=document.createElement(tag);for(const[k,v]of Object.entries(attrs)){if(k.startsWith('on'))n.addEventListener(k.slice(2).toLowerCase(),v);else if(k in n)n[k]=v;else n.setAttribute(k,String(v));}for(const c of children.flat())if(c!==null&&c!==undefined)n.append(c instanceof Node?c:document.createTextNode(String(c)));return n;};
 const button=(label,click,kind='secondary')=>el('button',{type:'button',class:'button '+kind,onClick:click},label);
 const date=d=>d.split('-').reverse().join('/');
 const money=n=>(n/100).toLocaleString('pt-BR',{style:'currency',currency:'BRL'});
 const field=(label,input)=>{input.setAttribute('aria-label',label);return el('label',{class:'dw-field'},el('span',{},label),input);};
 const select=(values)=>el('select',{required:true},el('option',{value:''},'Selecione'),Object.entries(values).map(([value,label])=>el('option',{value},label)));
 window.PiriaDayWork={create({api,tenantId='',tenants=[],isSuper=false,dialog,toast,isCurrent=()=>true}){
  let view='jobs',disposed=false,cursor='',nextCursor=null,loading=false;
  const root=el('div',{class:'dw-panel'}),list=el('div',{class:'dw-grid'}),notice=el('p',{role:'alert',class:'form-error',hidden:true}),more=button('Carregar mais vagas',()=>{cursor=nextCursor;load(true);});more.hidden=true;
  const live=()=>!disposed&&isCurrent();
  const heading=el('div',{class:'page-heading'},el('div',{},el('p',{class:'eyebrow'},'OPORTUNIDADES EM PIRI'),el('h1',{},'Diárias e pessoas.'),el('p',{},'Publique sua demanda, acompanhe os interessados e combine diretamente com quem escolher.')),el('div',{class:'integration-actions'},button('Atualizar vagas',()=>{cursor='';load();}),button('Abrir uma vaga',()=>editor(),'primary')));
  const switchView=next=>{if(loading)return;view=next;cursor='';for(const b of tabs.querySelectorAll('button'))b.setAttribute('aria-pressed',String(b.dataset.view===view));void load();};
  const tabs=el('div',{class:'integration-actions dw-tabs',role:'group','aria-label':'Gestão de diárias'},button('Vagas e candidatos',()=>switchView('jobs')),button('Diaristas cadastrados',()=>switchView('profiles')));[...tabs.children].forEach((b,i)=>{b.dataset.view=i?'profiles':'jobs';b.setAttribute('aria-pressed',String(!i));});tabs.hidden=!isSuper;
  root.append(heading,tabs,el('div',{class:'dw-guide'},el('strong',{},'1. Publique'),el('span',{},'Função, data e valor claros.'),el('strong',{},'2. Receba candidaturas'),el('span',{},'Perfis enviados com autorização.'),el('strong',{},'3. Escolha e converse'),el('span',{},'O acerto é direto com o profissional.')),notice,list,more);
  async function act(job,action,applicationId,control){if(control.disabled)return;control.disabled=true;try{await api('/tenants/'+encodeURIComponent(job.tenantId)+'/day-work/'+encodeURIComponent(job.id)+'/action',{method:'POST',data:{action,expectedRevision:job.revision,...(applicationId?{applicationId}:{})}});if(!live())return;dialog.close();toast('Vaga atualizada.');cursor='';await load();}catch(error){if(live())toast(error.message,true);}finally{control.disabled=false;}}
  function applicants(job){
   const body=el('div',{class:'dw-applicants'},el('p',{},roles[job.role]+' · '+date(job.date)+' · '+job.startTime+'–'+job.endTime),el('p',{class:'field-note'},'A escolha libera o contato para vocês combinarem. A presença precisa ser confirmada diretamente.'));
   if(!job.applications.length)body.append(el('p',{},'Ainda não há candidaturas.'));
   const cards=[];
   const available=el('select',{},...['','Sim','Parcial','Não'].map(value=>el('option',{value},value||'Todos os horários')));
   const practice=el('select',{},...['','Sim','Não'].map(value=>el('option',{value},value||'Todas as respostas')));
   const search=el('input',{type:'search',placeholder:'Ex. enxoval ou buffet',maxLength:100});
   const count=el('p',{role:'status',class:'field-note'});
   if(job.hasInterview&&job.applications.length){
     const fold=v=>v.normalize('NFD').replace(/\p{Diacritic}/gu,'').toLowerCase().trim();
     const filter=()=>{
       let shown=0;
       for(const {card,rows} of cards){
         const matches=(key,value)=>!value||rows.some(r=>r.key===key&&r.answer===value);
         card.hidden=!(matches('available',available.value)&&matches('practice',practice.value)&&
           (!fold(search.value)||rows.some(r=>fold(r.answer).includes(fold(search.value)))));
         if(!card.hidden)shown++;
       }
       count.textContent=shown+' de '+cards.length+' candidaturas';
     };
     for(const control of [available,practice,search])control.addEventListener('input',filter);
     body.append(el('div',{class:'dw-two'},field('Cumpre o horário?',available),field('Já fez a atividade?',practice)),
       field('Buscar nas respostas',search),count);
   }
   for(const app of job.applications){const p=app.profile,card=el('article',{class:'dw-applicant'},el('div',{class:'card-heading'},el('h3',{},p?.name||'Candidatura retirada'),el('span',{class:'tag'},statuses[app.status]||app.status)));
    if(p){card.append(el('p',{},p.roles.map(r=>roles[r]).join(' · ')),el('p',{},p.experience),el('p',{class:'field-note'},'Disponibilidade: '+p.weekdays.map(d=>['Dom','Seg','Ter','Qua','Qui','Sex','Sáb'][d]).join(', ')+' · '+p.shifts.join(', ')),el('p',{class:'field-note'},'Regiões: '+p.areas.map(a=>areas[a]).join(', ')));
     if(p.interview)card.append(el('details',{},el('summary',{},'Ver entrevista · '+p.interview.length+' respostas'),
       ...p.interview.map(row=>el('div',{},el('strong',{},row.question),el('p',{},row.answer)))));
     if(app.phone&&/^55\d{10,11}$/.test(app.phone))card.append(el('a',{class:'button secondary',href:'https://wa.me/'+app.phone,target:'_blank',rel:'noopener noreferrer'},'Conversar no WhatsApp'));
     if(app.status==='pending'&&!job.expired&&['open','full'].includes(job.status))card.append(el('div',{class:'integration-actions'},button('Escolher',e=>act(job,'select',app.id,e.currentTarget),'primary'),button('Não selecionar',e=>act(job,'decline',app.id,e.currentTarget))));
    }cards.push({card,rows:p?.interview||[]});body.append(card);
   }dialog.open('Candidatos · '+job.businessName,body,'DIÁRIAS');
  }
  function card(job){return el('article',{class:'card dw-job'},el('div',{class:'card-heading'},el('span',{class:'eyebrow'},job.businessName),el('span',{class:'tag '+(job.status==='open'&&!job.expired?'green':'')},job.expired?'Data passada':statuses[job.status])),el('h2',{},roles[job.role]),el('p',{class:'dw-pay'},money(job.amountCents),el('small',{},' por pessoa')),el('p',{},date(job.date)+' · '+job.startTime+'–'+job.endTime),el('p',{},areas[job.area]+' · '+job.location),el('p',{},job.description),job.hasInterview?el('span',{class:'tag'},'Entrevista pela PirIA'):null,el('p',{class:'field-note'},job.remaining+' vaga(s) restante(s) · '+job.applications.length+' candidatura(s)'),el('div',{class:'integration-actions'},button('Ver candidatos',()=>applicants(job),'primary'),...(['open','full'].includes(job.status)?[button('Encerrar',()=>confirmAction(job,'close')),button('Cancelar vaga',()=>confirmAction(job,'cancel'))]:[])));}
  function confirmAction(job,action){const body=el('div',{},el('p',{},action==='cancel'?'Cancelar esta oportunidade? Ela deixará de receber candidaturas e aparecerá como cancelada para os interessados.':'Encerrar as candidaturas desta vaga? O histórico será preservado.'),button('Confirmar',e=>act(job,action,null,e.currentTarget),'primary'));dialog.open(action==='cancel'?'Cancelar vaga':'Encerrar vaga',body,'DIÁRIAS');}
  async function load(append=false){if(loading||!live())return;loading=true;notice.hidden=true;try{const data=await api((view==='profiles'?'/admin/day-work/profiles':(tenantId?'/tenants/'+encodeURIComponent(tenantId):'/admin')+'/day-work')+(cursor?'?cursor='+encodeURIComponent(cursor):''));if(!live())return;if(!append)list.replaceChildren();if(view==='profiles'){for(const p of data.profiles||[])list.append(el('article',{class:'card dw-job'},el('div',{class:'card-heading'},el('h2',{},p.name),el('span',{class:'tag '+(p.active?'green':'')},p.active?'Ativo':'Pausado')),el('p',{},p.roles.map(r=>roles[r]).join(' · ')),el('p',{},p.experience),el('p',{class:'field-note'},'Dias: '+p.weekdays.map(d=>['Dom','Seg','Ter','Qua','Qui','Sex','Sáb'][d]).join(', ')+' · '+p.shifts.join(', ')),el('p',{class:'field-note'},'Regiões: '+p.areas.map(a=>areas[a]).join(', ')),el('p',{class:'field-note'},p.phoneMasked)));}else for(const job of data.jobs||[])list.append(card(job));if(!list.childElementCount)list.append(el('div',{class:'card dw-empty'},el('h2',{},view==='profiles'?'Diaristas que chegam pela PirIA.':'Sua próxima ajuda começa aqui.'),el('p',{},view==='profiles'?'Ainda não há perfis nesta página. O cadastro é feito por etapas no WhatsApp da PirIA.':'Abra a primeira vaga com as atividades, a data e o valor oferecido. Os profissionais podem se candidatar pela PirIA.')));nextCursor=data.nextCursor;more.textContent=view==='profiles'?'Carregar mais diaristas':'Carregar mais vagas';more.hidden=!nextCursor;}catch(e){if(live()){notice.textContent=e.message;notice.hidden=false;}}finally{loading=false;}}
  function missing(config){
    return [
      !config.active&&'Reative a conta da empresa.',
      !config.partnership&&'Ative a parceria ou o período de teste.',
      !config.published&&'Peça a publicação da ficha da empresa.',
      !config.document&&(isSuper?'Preencha o CPF ou CNPJ da empresa no CRM.':'Solicite à equipe do PiriTur a conferência do CPF ou CNPJ no cadastro da empresa.')
    ].filter(Boolean);
  }
  const readiness=id=>api('/tenants/'+encodeURIComponent(id)+'/day-work/readiness');
  async function editor(){
   if(tenantId){
    try{
      const config=await readiness(tenantId);
      if(!live())return;
      if(config?.active!==undefined&&missing(config).length){
        notice.textContent='Antes de abrir uma vaga, confira o cadastro. '+missing(config).join(' ');
        notice.hidden=false;
        return;
      }
    }catch{ /* The publish transaction always rechecks the prerequisites. */ }
   }
   if(!live())return;

   let step=0,busy=false;const draft={},company=select(Object.fromEntries(tenants.filter(t=>t.status==='active').map(t=>[t.id,t.name]))),role=select(roles),day=el('input',{type:'date',required:true}),start=el('input',{type:'time',required:true}),end=el('input',{type:'time',required:true}),area=select(areas),location=el('input',{required:true,maxLength:160,autocomplete:'off'}),pay=el('input',{type:'number',min:'1',max:'10000',step:'0.01',required:true,inputMode:'decimal'}),slots=el('input',{type:'number',min:'1',max:'20',required:true,value:'1'}),description=el('textarea',{required:true,maxLength:700,rows:3}),phone=el('input',{type:'tel',required:true,placeholder:'(62) 99999-9999',autocomplete:'tel'});
   const interview=el('select',{},el('option',{value:'off'},'Só registrar interesse'),el('option',{value:'auto'},'Entrevistar pela PirIA'));
   const extras=el('textarea',{rows:3,maxLength:281,placeholder:'Ex. Já organizou um bufê de café da manhã?'});
   const hint=el('p',{class:'field-note',role:'status',hidden:true});
   if(!tenantId)company.addEventListener('change',async()=>{
    const id=company.value;
    company.setCustomValidity('');hint.hidden=true;
    if(!id)return;
    try{
      const config=await readiness(id);
      if(company.value!==id||!live()||config?.active===undefined)return;
      const text=missing(config).join(' ');
      company.setCustomValidity(text);hint.textContent=text;hint.hidden=!text;
    }catch{ /* Server-side checks still run at publication. */ }
   });
   const custom=field('Até duas perguntas profissionais extras, uma por linha',extras);
   custom.hidden=true;interview.addEventListener('change',()=>{custom.hidden=interview.value!=='auto';});
   const pages=[el('div',{},...(tenantId?[]:[field('Empresa',company),hint]),field('Função',role),field('Data da diária',day),el('div',{class:'dw-two'},field('Início',start),field('Fim',end))),el('div',{},field('Região',area),field('Local e referência',location),el('div',{class:'dw-two'},field('Valor por pessoa (R$)',pay),field('Quantidade de vagas',slots))),el('div',{},field('Atividades e requisitos profissionais',description),field('WhatsApp para combinar com selecionados',phone),el('p',{class:'field-note'},'Este contato é entregue ao candidato escolhido. O acerto e a confirmação são feitos diretamente.')),el('div',{},field('Como receber candidaturas?',interview),
     el('p',{class:'field-note'},'A PirIA pergunta sobre o turno e adapta as próximas perguntas à atividade e à experiência. Você filtra as respostas e decide quem chamar.'),custom),
     el('div',{class:'dw-review'})];
   const title=el('p',{class:'eyebrow'}),error=el('p',{role:'alert',class:'form-error',hidden:true}),view=el('div',{class:'dw-form-page'}),back=button('Voltar',()=>{step--;draw();}),next=el('button',{class:'button primary',type:'submit'},'Continuar'),form=el('form',{class:'dw-form'},title,view,error,el('div',{class:'dw-form-actions'},back,next));
   const draw=()=>{title.textContent='ETAPA '+(step+1)+' DE 5';view.replaceChildren(pages[step]);back.hidden=step===0;next.textContent=step===4?'Publicar vaga':'Continuar';error.hidden=true;view.querySelector('input,select,textarea')?.focus();};
   form.addEventListener('submit',async event=>{event.preventDefault();if(busy)return;if(!form.reportValidity())return;error.hidden=true;
    if(step<4){
      const questions=interview.value==='auto'?extras.value.split(/\n/).map(q=>q.trim()).filter(Boolean):[];
      if(step===3&&(questions.length>2||questions.some(q=>q.length>140||!q.endsWith('?')))){
        error.textContent='Use até duas perguntas de até 140 caracteres e termine cada uma com “?”.';error.hidden=false;return;
      }
      step++;if(step===4){const mins=t=>+t.slice(0,2)*60+ +t.slice(3);Object.assign(draft,{role:role.value,date:day.value,startTime:start.value,endTime:end.value,shift:mins(end.value)-mins(start.value)>360?'integral':+start.value.slice(0,2)<12?'manha':+start.value.slice(0,2)<18?'tarde':'noite',area:area.value,location:location.value,amountCents:Math.round(Number(pay.value)*100),slots:Number(slots.value),description:description.value,contactPhone:phone.value,interview:interview.value==='auto'?{mode:'auto',questions}:null});pages[4].replaceChildren(el('h3',{},roles[draft.role]),el('p',{},date(draft.date)+' · '+draft.startTime+'–'+draft.endTime),el('p',{class:'dw-pay'},money(draft.amountCents)+' por pessoa'),el('p',{},draft.slots+' vaga(s) · '+areas[draft.area]),el('p',{},draft.location),el('p',{},draft.description),el('p',{class:'field-note'},'WhatsApp: '+draft.contactPhone),el('strong',{},draft.interview?'Entrevista pela PirIA':'Sem entrevista'),...questions.map(q=>el('p',{},q)));}draw();return;}
    busy=true;next.disabled=true;back.disabled=true;
    try{await api('/tenants/'+encodeURIComponent(tenantId||company.value)+'/day-work',{method:'POST',data:draft});if(!live())return;dialog.close();toast('Vaga publicada.');cursor='';await load();}catch(e){if(live()){error.textContent=e.message;error.hidden=false;}}finally{busy=false;next.disabled=false;back.disabled=false;}
   });dialog.open('Abrir uma vaga de diária',form,'DIÁRIAS');draw();
  }
  root.dispose=()=>{disposed=true;};void load();return root;
 }};
})();
