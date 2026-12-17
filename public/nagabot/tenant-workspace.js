(() => {
  'use strict';
  const LEAD_STAGES = [['new','Novo contato'],['contacted','Em conversa'],['qualified','Interessado'],['won','Concluído'],['lost','Sem interesse']];
  const REQUEST_STAGES = [['requested','Nova solicitação'],['contacted','Em contato'],['confirmed_externally','Confirmada fora da plataforma'],['cancelled','Cancelada']];
  const PAGE = {overview:['overview','Visão geral','Os próximos passos do seu negócio, em um só lugar.'],atendimento:['chat','Atendimento','Conversas da sua empresa com a PirIA e com sua equipe.'],leads:['contacts','Contatos','Acompanhe os interessados e organize os retornos.'],ia:['brain','Sua PirIA','Oriente a assistente e confira as respostas.'],whatsapp:['phone','Seu WhatsApp','Conecte o número da empresa para receber e responder.'],propriedades:['home','Acomodações','Organize as unidades e os serviços oferecidos.'],reservas:['calendar','Solicitações','Acompanhe cada pedido e seu próximo passo.'],relatorios:['chart','Relatórios','Escolha o período e acompanhe seus resultados.']};
  const el = (tag, attrs = {}, ...children) => {
    const element = document.createElement(tag);
    for (const [key,value] of Object.entries(attrs)) {
      if (key.startsWith('on') && typeof value === 'function') element.addEventListener(key.slice(2).toLowerCase(), value);
      else if (key === 'class') element.className = value;
      else if (value !== null && value !== undefined && value !== false) { if (key in element && !key.startsWith('aria-') && key !== 'role') element[key] = value; else element.setAttribute(key,value === true ? '' : String(value)); }
    }
    for (const child of children.flat(Infinity)) if (child !== undefined && child !== null && child !== false) element.append(child instanceof Node ? child : document.createTextNode(String(child)));
    return element;
  };
  const art = name => window.PiriturIcons?.has(name) ? window.PiriturIcons.create(name,'tw-art') : el('img',{class:'tw-art',src:window.PiriturPanelPaths?.asset('/assets/icons/'+name+'.webp')||'/assets/icons/'+name+'.webp',alt:'',width:48,height:48,decoding:'async','aria-hidden':'true'});
  const button = (label, action, primary = false, attrs = {}) => el('button',{type:'button',class:'button '+(primary?'primary':'secondary'),onClick:action,...attrs},label);
  const field = (label,control,note) => el('label',{class:'tw-field'},label,control,note ? el('small',{},note) : null);
  const input = (attrs={}) => el('input',{maxLength:160,...attrs});
  const select = (options,value='') => {const element=el('select',{},options.map(([key,label])=>el('option',{value:key},label)));element.value=value;return element;};
  const badge = (label,kind='') => el('span',{class:'tw-badge '+kind},label);
  const text = value => typeof value === 'string' ? value : '';
  const initials = value => text(value).trim().split(/\s+/).slice(0,2).map(word=>word[0]||'').join('').toLocaleUpperCase('pt-BR')||'C';
  const count = value => Number.isSafeInteger(value) && value >= 0 ? value : 0;
  const labelFor = (options,value) => options.find(([key])=>key===value)?.[1] || 'A conferir';
  const dated = value => new Date(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value||'')?value+':00-03:00':value);
  const instant = value => {const parsed=dated(value);return value && Number.isFinite(parsed.getTime()) ? new Intl.DateTimeFormat('pt-BR',{timeZone:'America/Sao_Paulo',dateStyle:'short',timeStyle:'short'}).format(parsed) : 'Não informado';};
  const localInstant = value => {if(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value||''))return value;const parsed=dated(value);if(!value||!Number.isFinite(parsed.getTime()))return '';const parts=Object.fromEntries(new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(parsed).map(part=>[part.type,part.value]));return `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}`;};
  const dayLabel = value => /^\d{4}-\d{2}-\d{2}$/.test(value||'') ? value.split('-').reverse().join('/') : 'Não informado';
  const today = () => {const parts=Object.fromEntries(new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date()).map(part=>[part.type,part.value]));return `${parts.year}-${parts.month}-${parts.day}`;};
  const monthRange = () => ({from:today().slice(0,7)+'-01',to:today()});
  const requestId = () => crypto.randomUUID();
  const externalLink = (label,value) => {try{const url=new URL(value);if(url.protocol!=='https:'||url.username||url.password||url.port&&url.port!=='443'||!url.hostname.includes('.')||/^[\d.]+$/.test(url.hostname)||url.hostname.includes(':')||/(?:^|\.)(?:local|internal|localhost|invalid|test)$/.test(url.hostname))return null;return el('a',{class:'button secondary',href:url.href,target:'_blank',rel:'noopener noreferrer'},label);}catch{return null;}};
  const fact = (label,value) => el('div',{},el('dt',{},label),el('dd',{},value || 'Não informado'));
  const metricsCard = (label,value,note,icon,kind='') => el('article',{class:'tw-metric '+kind},el('div',{},el('p',{},label),art(icon)),el('strong',{},value),el('small',{},note));
  const empty = (title,message,icon,action) => el('div',{class:'tw-empty'},art(icon),el('h3',{},title),el('p',{},message),action || null);

  function create({api,tenant,page='overview',isAdmin=false,isCurrent=()=>true,toast=()=>{},dialog,onSaved=async()=>{},onOnboardingAction=()=>{}}) {
    const base='/tenants/'+encodeURIComponent(tenant.id)+'/workspace';
    const [glyph,title,description]=PAGE[page] || PAGE.overview;
    let disposed=false,loadTicket=0,detailTicket=0,dialogTicket=0,loading=false,pollTimer,qrClockTimer,qrCancelling=false,selectedConversation='',connection={status:'disconnected'},data={};
    let range=monthRange(),profileEditor,bookingCard,previewController,testLinksController,conversationOpen=false;const replyDrafts=new Map();
    const active=()=>!disposed&&isCurrent();
    const headingActions=el('div',{class:'tw-heading-actions'});
    const notice=el('div',{class:'tw-error',role:'alert',hidden:true});
    const dynamic=el('div',{class:'tw-dynamic'});
    const onboarding=['overview','atendimento'].includes(page)?window.PiriturClientOnboarding?.create({api,tenantId:tenant.id,tenantName:tenant.name,canEdit:isAdmin,compact:true,isCurrent:active,onAction:onOnboardingAction,dialog,toast}):null;
    const root=el('div',{class:'tenant-workspace tw-page-'+(PAGE[page]?page:'overview')},el('div',{class:'tw-heading'},el('div',{},el('div',{class:'tw-heading-mark'},window.PiriturTenantBranding?.mark(tenant,{className:'tb-context-mark',loading:'eager'})||art(glyph),el('p',{class:'eyebrow'},tenant.name)),el('h1',{},title),el('p',{},description)),headingActions),onboarding||null,notice,dynamic);
    function resetMobileConversationPosition(){if(window.matchMedia?.('(max-width:800px)')?.matches){window.scrollTo?.({top:0,behavior:'instant'});if(root.parentNode)root.parentNode.scrollTop=0;}}
    const reportPath=()=>base+'/report.pdf?'+new URLSearchParams({from:range.from,to:range.to});
    const refresh=button('Atualizar',()=>load(),false,{'aria-label':'Atualizar '+(PAGE[page]?.[1]||'painel')});headingActions.append(refresh);
    function showError(error){if(!active())return;notice.replaceChildren(el('span',{},error.message || 'Não foi possível consultar os dados.'),button('Tentar novamente',()=>load()));notice.hidden=false;}
    async function changed(message){if(!active())return;toast(message);await onSaved();if(active())await load();}
    async function action(control,fn){if(control?.disabled||!active())return;const old=control?.disabled;if(control)control.disabled=true;try{await fn();}catch(error){if(active())toast(error.message || 'Não foi possível concluir.',true);}finally{if(control)control.disabled=old===true;}}
    async function load(){
      if(loading||qrCancelling||!active())return;loading=true;const ticket=++loadTicket;refresh.disabled=true;notice.hidden=true;root.setAttribute('aria-busy','true');
      if(!dynamic.childElementCount)dynamic.append(el('div',{class:'tw-loading',role:'status'},'Consultando sua operação…'));
      try{
        let result;
        if(['overview','relatorios'].includes(page))result=await api(base+'/dashboard?'+new URLSearchParams({from:range.from,to:range.to}));
        else if(page==='ia')result=await api(base+'/settings');
        else if(page==='whatsapp')result=await api(base+'/whatsapp');
        else if(page==='reservas'){const [requests,properties]=await Promise.all([api(base+'/requests'),tenant.modules?.propriedades?api(base+'/properties'):Promise.resolve({properties:[]})]);result={...requests,properties:properties.properties||[]};}
        else result=await api(base+'/'+({atendimento:'conversations',leads:'leads',propriedades:'properties'}[page]||'dashboard'));
        if(!active()||ticket!==loadTicket)return;data=result||{};
        if(page==='overview')dynamic.replaceChildren(dashboardView(data));
        else if(page==='relatorios')dynamic.replaceChildren(reportView(data));
        else if(page==='leads')dynamic.replaceChildren(leadsView(data.leads||[]));
        else if(page==='propriedades')dynamic.replaceChildren(propertiesView(data.properties||[]));
        else if(page==='reservas')dynamic.replaceChildren(requestsView(data.requests||[],data.properties||[]));
        else if(page==='ia')dynamic.replaceChildren(aiView(data));
        else if(page==='whatsapp'){connection=data.connection||{status:'disconnected'};drawWhatsApp();pollConnection();}
        else dynamic.replaceChildren(conversationsView(data.conversations||[]));
      }catch(error){if(active()&&ticket===loadTicket){showError(error);if(dynamic.querySelector('.tw-loading'))dynamic.replaceChildren(empty('Os dados não carregaram.','Confira a conexão e tente atualizar.','plug',button('Tentar novamente',()=>load(),true)));}}
      finally{loading=false;if(active()&&ticket===loadTicket){refresh.disabled=false;root.setAttribute('aria-busy','false');}}
    }
    function rangeFilter(onApply){
      const from=input({type:'date',required:true,value:range.from}),to=input({type:'date',required:true,value:range.to});
      const error=el('p',{class:'tw-form-error',hidden:true,role:'alert'});
      const submit=el('button',{class:'button secondary',type:'submit'},'Aplicar período');
      const form=el('form',{class:'tw-range'},field('De',from),field('Até',to),submit,error);
      form.addEventListener('submit',event=>{event.preventDefault();const first=Date.parse(from.value+'T12:00:00Z'),last=Date.parse(to.value+'T12:00:00Z');if(!Number.isFinite(first)||!Number.isFinite(last)||last<first||(last-first)/86400000>=366){error.textContent='Escolha um período válido de até 366 dias.';error.hidden=false;return;}range={from:from.value,to:to.value};error.hidden=true;onApply();});return form;
    }
    function activityChart(series){
      const rows=Array.isArray(series)?series.filter(row=>/^\d{4}-\d{2}-\d{2}$/.test(row.date||'')).slice(0,366):[];
      const chunk=Math.max(1,Math.ceil(rows.length/22)),points=[];
      for(let index=0;index<rows.length;index+=chunk){const part=rows.slice(index,index+chunk);points.push({date:part[0].date,leads:part.reduce((sum,row)=>sum+count(row.leads),0),requests:part.reduce((sum,row)=>sum+count(row.requests),0)});}
      const card=el('section',{class:'tw-card tw-activity'},el('div',{class:'tw-section-heading'},el('div',{},el('h2',{},'O movimento no período'),el('p',{},'Contatos e solicitações registrados na plataforma.')),art('chart')));
      if(!points.some(point=>point.leads||point.requests)){card.append(el('div',{class:'tw-zero-chart'},el('span',{},'0'),el('p',{},'Ainda não há contatos ou solicitações neste período.')));return card;}
      const ns='http://www.w3.org/2000/svg',svg=document.createElementNS(ns,'svg');svg.setAttribute('viewBox','0 0 600 200');svg.setAttribute('role','img');svg.setAttribute('aria-label','Contatos e solicitações por data');svg.setAttribute('class','tw-chart');
      const maximum=Math.max(1,...points.map(point=>Math.max(point.leads,point.requests))),slot=600/points.length,width=Math.min(18,slot*.3);
      for(let row=0;row<4;row++){const line=document.createElementNS(ns,'path');line.setAttribute('d','M0 '+(20+row*50)+'H600');line.setAttribute('class','tw-chart-guide');svg.append(line);}
      points.forEach((point,index)=>[['leads','contacts'],['requests','requests']].forEach(([key,kind],position)=>{const height=count(point[key])/maximum*150,bar=document.createElementNS(ns,'rect'),tooltip=document.createElementNS(ns,'title');bar.setAttribute('x',String(index*slot+slot/2+(position?1:-width-1)));bar.setAttribute('y',String(180-height));bar.setAttribute('height',String(height));bar.setAttribute('width',String(width));bar.setAttribute('rx','3');bar.setAttribute('class','tw-chart-bar '+kind);tooltip.textContent=dayLabel(point.date)+' · '+count(point[key])+' '+(key==='leads'?'contatos':'solicitações');bar.append(tooltip);svg.append(bar);}));
      card.append(svg,el('div',{class:'tw-chart-key'},el('span',{},el('i',{class:'contacts'}),'Contatos'),el('span',{},el('i',{class:'requests'}),'Solicitações')),el('div',{class:'tw-chart-dates'},el('span',{},dayLabel(points[0].date)),el('span',{},dayLabel(points.at(-1).date))));return card;
    }
    function readinessCards(readiness={}){
      const ai=readiness.ai||{},whatsapp=readiness.whatsapp||{},booking=readiness.booking||{};
      return el('div',{class:'tw-readiness'},el('article',{class:'tw-card'},art('brain'),el('h3',{},'Sua assistente'),badge(ai.configured&&ai.enabled&&ai.ready===false?'Aguardando WhatsApp Business':ai.configured&&ai.enabled?'Configurada e ativa':ai.configured?'Configurada · pausada':'A configurar',ai.configured&&ai.enabled&&ai.ready!==false?'positive':''),el('p',{},ai.reason||(ai.enabled?'As respostas seguem suas orientações e os limites configurados.':'Ative e ajuste a assistente na aba Inteligência artificial.'))),el('article',{class:'tw-card'},art('phone'),el('h3',{},'Seu WhatsApp'),badge(whatsapp.status==='connected'?'Conectado':'Não conectado',whatsapp.status==='connected'?'positive':''),el('p',{},whatsapp.status==='connected'?'A sessão pertence exclusivamente à sua empresa.':'Conecte o número da empresa para atender pelo WhatsApp.')),el('article',{class:'tw-card'},art('calendar'),el('h3',{},'Solicitações e reservas'),badge(booking.provider==='vagafogo'?'Vagafogo conectada':booking.liveInventory?'Artax conectado':booking.mode==='external_link'?'Motor externo':'Gestão manual',booking.liveInventory?'positive':''),el('p',{},booking.provider==='vagafogo'?'Catálogo e agenda da Vagafogo disponíveis no PiriTur e na PirIA. Pagamento e confirmação no checkout oficial.':booking.liveInventory?'Sua assistente consulta disponibilidade e valores no Artax. A consulta não cria reservas nem cobranças.':'Os pedidos ficam registrados aqui. Disponibilidade e confirmação final são conferidas no seu sistema de reservas.'),['external_link','live_quotes','live_experiences'].includes(booking.mode)?externalLink(booking.provider==='vagafogo'?'Abrir checkout da Vagafogo':'Abrir motor de reservas',booking.url):null));
    }
    function dashboardView(value){const metrics=value.metrics||{};return el('div',{},rangeFilter(()=>load()),el('div',{class:'tw-metrics'},metricsCard('Novos contatos',count(metrics.leads),'Interessados no período','contacts','primary'),metricsCard('Conversas',count(metrics.conversations),'Atendimentos registrados','chat'),metricsCard('Solicitações em aberto',count(metrics.openRequests),'Aguardando seu próximo passo','calendar','warm'),metricsCard('Confirmadas externamente',count(metrics.confirmedExternalRequests),'Conferidas pela sua equipe','home')),
      activityChart(value.series),el('div',{class:'tw-section-heading tw-spaced'},el('div',{},el('h2',{},'Como está sua operação'),el('p',{},'Conexões e formas de atendimento disponíveis para o negócio.'))),readinessCards(value.readiness),el('p',{class:'tw-footnote'},'Os números representam os registros da plataforma. Solicitação não comprova reserva ou pagamento.'));
    }
    function reportView(value){
      const metrics=value.metrics||{},series=Array.isArray(value.series)?value.series:[],totalRequests=metrics.requests??series.reduce((sum,row)=>sum+count(row.requests),0),totalAI=metrics.aiRequests??series.reduce((sum,row)=>sum+count(row.aiRequests),0),reportUrl='/api/nagabot'+reportPath(),exportLink=el('a',{class:'button primary',href:window.PiriturPanelPaths?.api(reportUrl)||reportUrl,target:'_blank',rel:'noopener noreferrer'},'Baixar relatório PDF');
      return el('div',{},
        rangeFilter(()=>load()),
        el('div',{class:'tw-metrics'},metricsCard('Contatos',count(metrics.leads),'Cadastrados no período','contacts'),metricsCard('Conversas',count(metrics.conversations),'Atendimentos registrados','chat'),metricsCard('Solicitações',count(totalRequests),'Pedidos registrados','calendar'),metricsCard('Testes da assistente',count(totalAI),'Prévia da IA do estabelecimento','brain')),
        activityChart(value.series),
        el('section',{class:'tw-card tw-report-export'},el('div',{},art('chart'),el('h2',{},'Seu relatório, pronto para levar.'),el('p',{},tenant.name+' · '+dayLabel(range.from)+' a '+dayLabel(range.to))),exportLink),
        el('div',{class:'tw-note'},'Os dados são restritos à sua empresa. Confirmações externas são registros manuais da equipe; não representam cobrança, receita ou emissão de reserva pelo PiriTur.')
      );
    }
    function wizard(title,steps,submitLabel,save){
      const ticket=++dialogTicket;let index=0,pending=false;
      const progress=el('ol',{class:'tw-wizard-progress','aria-label':'Etapas do formulário'}),error=el('p',{class:'tw-form-error',role:'alert',hidden:true});
      const cancel=button('Cancelar',()=>{if(!pending)dialog.close();}),back=button('Voltar',()=>{if(!pending){index--;paint();}}),submit=el('button',{type:'submit',class:'button primary'},steps.length>1?'Continuar':submitLabel);
      const form=el('form',{class:'tw-dialog tw-wizard',noValidate:true},progress,...steps.map(step=>step.panel),error,el('div',{class:'tw-dialog-actions'},cancel,el('div',{},back,submit)));
      function paint(){steps.forEach((step,at)=>{step.panel.hidden=at!==index;});progress.replaceChildren(...steps.map((step,at)=>el('li',{class:at===index?'current':at<index?'complete':'',...(at===index?{'aria-current':'step'}:{})},el('span',{},at+1),step.label)));back.hidden=index===0;submit.textContent=index===steps.length-1?submitLabel:'Continuar';error.hidden=true;steps[index].enter?.();}
      form.addEventListener('submit',async event=>{event.preventDefault();if(pending||!active()||ticket!==dialogTicket)return;for(const control of steps[index].panel.querySelectorAll('input,select,textarea'))if(!control.disabled&&!control.checkValidity()){control.reportValidity();return;}
        if(index<steps.length-1){index++;paint();return;}pending=true;submit.disabled=true;back.disabled=true;cancel.disabled=true;error.hidden=true;
        try{await save();if(active()&&ticket===dialogTicket)dialog.close();}catch(failure){if(active()&&ticket===dialogTicket){error.textContent=failure.message||'Não foi possível salvar.';error.hidden=false;}}
        finally{pending=false;submit.disabled=false;back.disabled=false;cancel.disabled=false;}});
      paint();dialog.open(title,form,tenant.name);return form;
    }
    function confirm(title,message,save){const panel=el('div',{class:'tw-stack'},el('p',{},message));return wizard(title,[{label:'Conferir',panel}],'Confirmar',save);}
    function leadsView(records){
      const query=input({type:'search',placeholder:'Nome, telefone ou e-mail','aria-label':'Buscar contato'}),stage=select([['','Todas as etapas'],...LEAD_STAGES]),cards=el('div',{class:'tw-card-grid'}),status=el('p',{class:'tw-count',role:'status'});
      const draw=()=>{const term=query.value.trim().toLocaleLowerCase('pt-BR');const rows=records.filter(row=>(!stage.value||row.stage===stage.value)&&(!term||[row.name,row.email,row.phone].some(value=>text(value).toLocaleLowerCase('pt-BR').includes(term)))).sort((a,b)=>(a.nextContactAt?0:1)-(b.nextContactAt?0:1)||text(a.nextContactAt).localeCompare(text(b.nextContactAt))||text(b.updatedAt).localeCompare(text(a.updatedAt)));status.textContent=rows.length+' contato(s)';cards.replaceChildren(...rows.map(lead=>el('article',{class:'tw-card tw-lead-card'},el('div',{class:'tw-card-top'},el('div',{},el('h3',{},lead.name),el('p',{},lead.phone||lead.email||'Contato ainda não informado')),badge(labelFor(LEAD_STAGES,lead.stage),lead.stage==='won'?'positive':lead.stage==='qualified'?'warm':'')),lead.nextContactAt?el('div',{class:'tw-next-contact'},art('calendar'),el('div',{},el('span',{},'Próximo contato'),el('strong',{},instant(lead.nextContactAt)))):null,lead.notes?el('p',{class:'tw-card-summary'},lead.notes):null,el('div',{class:'tw-card-actions'},button('Ver histórico',()=>leadDetails(lead)),button('Atualizar contato',()=>leadEditor(lead),true)))));if(!rows.length)cards.append(empty('Nenhum contato nesta seleção.','Adicione um interessado ou ajuste os filtros.','contacts',button('Adicionar contato',()=>leadEditor(),true)));};query.addEventListener('input',draw);stage.addEventListener('change',draw);draw();
      return el('section',{},el('div',{class:'tw-section-heading'},el('div',{},el('h2',{},'Sua agenda de oportunidades'),el('p',{},'Do primeiro interesse ao retorno combinado.')),button('Adicionar contato',()=>leadEditor(),true)),el('div',{class:'tw-pipeline'},LEAD_STAGES.map(([key,label])=>el('button',{type:'button',class:'tw-pipeline-card',onClick:()=>{stage.value=stage.value===key?'':key;draw();}},el('span',{},label),el('strong',{},records.filter(row=>row.stage===key).length)))),el('div',{class:'tw-toolbar'},query,stage,status),cards);
    }
    function leadEditor(existing){
      const name=input({required:true,value:existing?.name||'',placeholder:'Nome do interessado'}),email=input({type:'email',maxLength:254,value:existing?.email||'',placeholder:'E-mail (opcional)'}),phone=input({type:'tel',maxLength:32,value:existing?.phone||'',placeholder:'WhatsApp com DDD'}),stage=select(LEAD_STAGES,existing?.stage||'new'),next=input({type:'datetime-local',value:localInstant(existing?.nextContactAt)}),notes=el('textarea',{rows:3,maxLength:2000,value:existing?.notes||'',placeholder:'Contexto e próximo passo'});
      const first=el('div',{class:'tw-stack'},field('Nome',name),field('WhatsApp',phone),field('E-mail',email));
      const second=el('div',{class:'tw-stack'},field('Etapa do contato',stage),field('Próximo retorno',next,'Data e hora de Brasília. Campo opcional.'),field('Observações internas',notes));
      wizard(existing?'Atualizar contato':'Novo contato',[{label:'Contato',panel:first},{label:'Próximo passo',panel:second}],'Salvar contato',async()=>{await api(base+'/leads'+(existing?'/'+encodeURIComponent(existing.id):''),{method:existing?'PATCH':'POST',data:{name:name.value.trim(),email:email.value.trim(),phone:phone.value.trim(),stage:stage.value,nextContactAt:next.value,notes:notes.value.trim()}});await changed('Contato salvo.');});
    }
    async function leadDetails(lead){
      const ticket=++detailTicket;
      try{const value=await api(base+'/leads/'+encodeURIComponent(lead.id));if(!active()||ticket!==detailTicket)return;const record=value.lead||lead;
        const note=el('textarea',{required:true,rows:3,minLength:3,maxLength:2000,placeholder:'Registre o que foi conversado'}),next=input({type:'datetime-local',value:localInstant(record.nextContactAt)});
        const history=Array.isArray(record.history)?record.history:Array.isArray(record.contactHistory)?record.contactHistory:[];
        const panel=el('div',{class:'tw-stack'},el('dl',{class:'tw-facts'},fact('Nome',record.name),fact('WhatsApp',record.phone),fact('E-mail',record.email),fact('Etapa',labelFor(LEAD_STAGES,record.stage))),el('div',{class:'tw-history'},el('h3',{},'Histórico do contato'),history.length?history.map(item=>el('article',{},el('span',{},instant(item.at||item.createdAt)),el('p',{},item.note||item.text||item.summary||'Atualização do cadastro'))):el('p',{},'Nenhuma anotação anterior.')),field('Nova anotação',note),field('Próximo retorno',next,'Opcional. O horário é de Brasília.'));
        wizard('Histórico de '+record.name,[{label:'Contato e histórico',panel}],'Registrar anotação',async()=>{await api(base+'/leads/'+encodeURIComponent(record.id)+'/notes',{method:'POST',data:{note:note.value.trim(),...(next.value?{nextContactAt:next.value}:{})}});await changed('Anotação registrada.');});
      }catch(error){if(active())toast(error.message,true);}
    }
    function conversationsView(records){
      const list=el('div',{class:'tw-inbox-list'}),detail=el('section',{class:'tw-conversation-detail','aria-live':'polite'}),query=input({type:'search',placeholder:'Buscar conversa','aria-label':'Buscar conversa'}),filter=select([['open','Em aberto'],['closed','Encerradas'],['','Todas']],'open');
      const draw=()=>{const term=query.value.trim().toLocaleLowerCase('pt-BR');const rows=records.filter(row=>(!filter.value||row.status===filter.value)&&(!term||[row.contactName,row.phoneMasked,row.lastMessage].some(value=>text(value).toLocaleLowerCase('pt-BR').includes(term))));const previous=selectedConversation,chosen=rows.find(row=>row.id===selectedConversation)||rows[0];selectedConversation=chosen?.id||'';list.replaceChildren(...rows.map(row=>el('button',{type:'button',class:'tw-conversation-item'+(selectedConversation===row.id?' selected':''),'aria-pressed':String(selectedConversation===row.id),onClick:()=>{selectedConversation=row.id;conversationOpen=true;detail.parentNode?.classList.add('tw-inbox-thread-mode');draw();openConversation(row.id,detail);}},el('div',{class:'tw-contact-row'},el('span',{class:'tw-contact-avatar','aria-hidden':'true'},initials(row.contactName)),el('div',{},el('strong',{},row.contactName||'Contato'),el('span',{},instant(row.updatedAt)))),el('p',{},row.lastMessage||row.phoneMasked||'Conversa registrada'),el('div',{},badge(row.mode==='human'?'Com a equipe':'Com a assistente',row.mode==='human'?'warm':''),el('span',{},row.channel==='whatsapp'?'WhatsApp':'Registro manual')))));
        if(!rows.length){conversationOpen=false;detail.parentNode?.classList.remove('tw-inbox-thread-mode');list.append(empty('Nenhuma conversa nesta seleção.','Registre uma conversa ou conecte o WhatsApp da empresa.','chat'));detail.replaceChildren(empty('Um atendimento por vez.','Selecione uma conversa para continuar.','chat'));return;}
        if(chosen&&(selectedConversation!==previous||!detail.childElementCount))openConversation(chosen.id,detail);
      };query.addEventListener('input',draw);filter.addEventListener('change',()=>{selectedConversation='';draw();});
      const page=el('section',{class:'tw-conversation-workspace'},el('div',{class:'tw-toolbar'},query,filter,button('Registrar conversa',()=>conversationEditor(),true)),el('div',{class:'tw-inbox'+(conversationOpen?' tw-inbox-thread-mode':'')},list,detail));
      draw();return page;
    }
    function conversationEditor(){const name=input({required:true,placeholder:'Nome da pessoa'}),phone=input({type:'tel',required:true,maxLength:32,placeholder:'WhatsApp com DDD'}),email=input({type:'email',maxLength:254}),message=el('textarea',{rows:3,maxLength:2000,placeholder:'Como começou a conversa?'});wizard('Registrar conversa',[{label:'Pessoa',panel:el('div',{class:'tw-stack'},field('Nome',name),field('WhatsApp',phone),field('E-mail (opcional)',email))},{label:'Contexto',panel:el('div',{class:'tw-stack'},field('Mensagem inicial (opcional)',message),el('p',{class:'tw-note'},'Este é um registro manual de atendimento. Registrar não envia uma mensagem ao telefone.'))}],'Registrar conversa',async()=>{const result=await api(base+'/conversations',{method:'POST',data:{contactName:name.value.trim(),phone:phone.value.trim(),email:email.value.trim(),channel:'manual',initialMessage:message.value.trim()}});selectedConversation=result.conversation?.id||'';await changed('Conversa registrada.');});}
    async function openConversation(id,pane){
      if(!active())return;
      const ticket=++detailTicket;pane.setAttribute('aria-busy','true');if(!pane.childElementCount)pane.append(el('div',{class:'tw-loading',role:'status'},'Abrindo a conversa…'));
      try{const result=await api(base+'/conversations/'+encodeURIComponent(id));if(!active()||ticket!==detailTicket||selectedConversation!==id)return;const record=result.conversation;if(!record?.id)throw new Error('Não foi possível abrir esta conversa.');
        const messages=Array.isArray(record.messages)?record.messages:[],toolbar=el('div',{class:'tw-conversation-tools'}),manual=record.channel!=='whatsapp';
        if(record.status!=='closed'){
          toolbar.append(button(record.mode==='human'?'Devolver à assistente':'Assumir atendimento',event=>action(event.currentTarget,async()=>{await api(base+'/conversations/'+encodeURIComponent(id)+'/handoff',{method:'POST',data:{mode:record.mode==='human'?'assistant':'human'}});await openConversation(id,pane);})),button('Encerrar',()=>confirm('Encerrar esta conversa?','O histórico continuará disponível na seleção Encerradas.',async()=>{await api(base+'/conversations/'+encodeURIComponent(id)+'/close',{method:'POST',data:{confirm:true}});conversationOpen=false;await changed('Conversa encerrada.');})));
        }
        toolbar.append(button('Anotação interna',()=>conversationNote(record)));
        const deliveryLabel=item=>{const state=item.delivery||item.deliveryStatus||item.status;return state==='recorded'||state==='registered'?' · Registro interno':state==='sent'?' · Aceito pelo WhatsApp':state==='requires_review'||state==='needs_review'?' · Conferir envio no WhatsApp':state==='sending'?' · Envio em andamento':'';};
        const transcript=el('div',{class:'tw-transcript',role:'log','aria-label':'Histórico da conversa'},messages.map(item=>el('article',{class:'tw-message '+(['human','operator','assistant'].includes(item.role)?'outgoing':'incoming')},el('span',{},item.role==='assistant'?'PirIA':['human','operator'].includes(item.role)?'Equipe':record.contactName||'Contato'),el('p',{},item.text||item.content||''),el('small',{},instant(item.at||item.createdAt)+deliveryLabel(item)))));
        if(!messages.length)transcript.append(el('p',{class:'tw-transcript-empty'},'O histórico começa com o primeiro registro desta conversa.'));
        const canReply=manual||record.mode==='human';
        const reply=el('textarea',{rows:2,maxLength:2000,required:true,disabled:!canReply,placeholder:manual?'Registre a resposta da equipe…':'Escreva a resposta para o WhatsApp…',value:replyDrafts.get(id)||''}),replyError=el('p',{class:'tw-form-error',role:'alert',hidden:true}),send=el('button',{class:'button primary',type:'submit',disabled:!canReply},manual?'Registrar resposta':'Enviar resposta');let sending=false,sendId=requestId();
        const form=el('form',{class:'tw-reply'},field(manual?'Resposta registrada no histórico':'Resposta ao cliente',reply),el('div',{class:'tw-reply-actions'},el('small',{},manual?'O registro manual não dispara mensagem.':canReply?'O envio utiliza o número conectado da sua empresa.':'Assuma o atendimento para responder pelo WhatsApp.'),send),replyError);
        reply.addEventListener('input',()=>{replyDrafts.set(id,reply.value);sendId=requestId();});
        form.addEventListener('submit',async event=>{event.preventDefault();if(sending||!canReply||!active()||selectedConversation!==id)return;if(!reply.checkValidity()){reply.reportValidity();return;}sending=true;send.disabled=true;reply.disabled=true;replyError.hidden=true;
          try{const sent=await api(base+'/conversations/'+encodeURIComponent(id)+'/messages',{method:'POST',data:{text:reply.value.trim(),requestId:sendId}});if(!active()||selectedConversation!==id)return;replyDrafts.delete(id);const status=sent.message?.delivery||sent.message?.deliveryStatus||sent.message?.status;toast(status==='sent'?'Resposta aceita pelo WhatsApp.':manual?'Resposta registrada no histórico.':['requires_review','needs_review'].includes(status)?'Confira o envio no WhatsApp antes de tentar outra mensagem.':'Resposta registrada. Confira o estado de envio no histórico.');await openConversation(id,pane);}
          catch(error){if(active()&&selectedConversation===id){replyError.textContent=error.message;replyError.hidden=false;}}
          finally{sending=false;send.disabled=!canReply;reply.disabled=!canReply;}});
        const notes=Array.isArray(record.notes)?record.notes:[];
        const backToList=button('Todas as conversas',()=>{conversationOpen=false;pane.parentNode?.classList.remove('tw-inbox-thread-mode');resetMobileConversationPosition();},false,{class:'button secondary tw-mobile-back'});
        pane.replaceChildren(backToList,el('div',{class:'tw-conversation-heading'},el('div',{class:'tw-contact-row'},el('span',{class:'tw-contact-avatar','aria-hidden':'true'},initials(record.contactName)),el('div',{},el('h2',{},record.contactName||'Contato'),el('p',{},record.phoneMasked||record.phone||''))),badge(record.status==='closed'?'Encerrada':record.mode==='human'?'Com a equipe':'Com a assistente',record.status==='closed'?'':'positive')),toolbar,transcript,...(notes.length?[el('details',{class:'tw-conversation-notes'},el('summary',{},'Anotações internas ('+notes.length+')'),notes.map(item=>el('article',{},el('span',{},instant(item.at||item.createdAt)),el('p',{},item.note||item.text||''))))]:[]),record.status==='closed'?el('p',{class:'tw-note'},'Esta conversa está encerrada. Seu histórico permanece disponível.'):form);
        if(conversationOpen)resetMobileConversationPosition();
        transcript.scrollTop=transcript.scrollHeight;
      }catch(error){if(active()&&ticket===detailTicket)pane.replaceChildren(empty('A conversa não carregou.',error.message,'chat',button('Tentar novamente',()=>openConversation(id,pane),true)));}
      finally{if(active()&&ticket===detailTicket)pane.setAttribute('aria-busy','false');}
    }
    function conversationNote(record){const note=el('textarea',{required:true,minLength:3,maxLength:2000,rows:4,placeholder:'Contexto para a sua equipe'});wizard('Anotação interna',[{label:'Nota privada',panel:el('div',{class:'tw-stack'},field('O que a equipe precisa saber?',note),el('p',{class:'tw-note'},'Esta anotação não é enviada ao cliente.'))}],'Salvar anotação',async()=>{await api(base+'/conversations/'+encodeURIComponent(record.id)+'/notes',{method:'POST',data:{note:note.value.trim()}});await changed('Anotação salva.');});}
    function propertiesView(records){
      const query=input({type:'search',placeholder:'Buscar acomodação ou categoria','aria-label':'Buscar acomodação'}),status=select([['active','Ativas'],['archived','Arquivadas'],['','Todas']],'active'),cards=el('div',{class:'tw-card-grid'});
      const draw=()=>{const term=query.value.trim().toLocaleLowerCase('pt-BR');const rows=records.filter(row=>(!status.value||(row.status||'active')===status.value)&&(!term||[row.name,row.category].some(value=>text(value).toLocaleLowerCase('pt-BR').includes(term))));cards.replaceChildren(...rows.map(property=>el('article',{class:'tw-card tw-property-card'},el('div',{class:'tw-card-top'},el('div',{class:'tw-property-title'},art('home'),el('div',{},el('h3',{},property.name),el('p',{},property.category))),badge(property.status==='archived'?'Arquivada':'Cadastro manual',property.status==='archived'?'':'positive')),el('div',{class:'tw-property-numbers'},el('div',{},el('strong',{},count(property.capacity)),el('span',{},'Pessoas por unidade')),el('div',{},el('strong',{},count(property.inventory)),el('span',{},'Unidades cadastradas'))),el('div',{class:'tw-service-tags'},(Array.isArray(property.services)?property.services:[]).map(service=>badge(service))),el('div',{class:'tw-card-actions'},isAdmin?button('Editar acomodação',()=>propertyEditor(property),true):null,isAdmin&&property.status!=='archived'?button('Arquivar',()=>confirm('Arquivar esta acomodação?','Ela sairá da lista ativa. O histórico de solicitações será preservado.',async()=>{await api(base+'/properties/'+encodeURIComponent(property.id)+'/archive',{method:'POST',data:{confirm:true}});await changed('Acomodação arquivada.');})):null))));if(!rows.length)cards.append(empty('Nenhuma acomodação nesta seleção.','Organize as unidades utilizadas nas solicitações do seu negócio.','home',isAdmin?button('Cadastrar acomodação',()=>propertyEditor(),true):null));};query.addEventListener('input',draw);status.addEventListener('change',draw);draw();
      return el('section',{},el('div',{class:'tw-section-heading'},el('div',{},el('h2',{},'Acomodações e serviços'),el('p',{},records.length+' cadastro(s) no espaço da sua empresa.')),isAdmin?button('Cadastrar acomodação',()=>propertyEditor(),true):null),el('div',{class:'tw-note tw-manual-note'},art('home'),el('p',{},'Este cadastro é manual. Quantidades não representam vagas livres por data e não alteram o inventário do seu PMS.')),el('div',{class:'tw-toolbar'},query,status),cards);
    }
    function propertyEditor(existing){const name=input({required:true,value:existing?.name||'',placeholder:'Ex.: Suíte Jardim'}),category=input({required:true,value:existing?.category||'',placeholder:'Ex.: Casal, família, experiência'}),capacity=input({type:'number',required:true,min:1,max:500,value:String(existing?.capacity||2)}),inventory=input({type:'number',required:true,min:0,max:10000,value:String(existing?.inventory??1)}),services=el('textarea',{maxLength:1200,rows:3,value:(existing?.services||[]).join('\n'),placeholder:'Um serviço ou comodidade por linha'});
      wizard(existing?'Editar acomodação':'Cadastrar acomodação',[{label:'Acomodação',panel:el('div',{class:'tw-stack'},field('Nome',name),field('Categoria',category),el('div',{class:'tw-form-grid'},field('Capacidade por unidade',capacity),field('Quantidade cadastrada',inventory)))},{label:'Serviços',panel:el('div',{class:'tw-stack'},field('Serviços e comodidades',services,'Uma informação por linha. Ex.: Café da manhã, estacionamento.'),el('p',{class:'tw-note'},'O cadastro organiza sua operação. Consulte datas e disponibilidade no seu sistema de reservas.'))}],'Salvar acomodação',async()=>{await api(base+'/properties'+(existing?'/'+encodeURIComponent(existing.id):''),{method:existing?'PUT':'POST',data:{name:name.value.trim(),category:category.value.trim(),capacity:Number(capacity.value),inventory:Number(inventory.value),services:services.value.split(/\r?\n/).map(value=>value.trim()).filter(Boolean)}});await changed('Acomodação salva.');});}
    function reviewDetails(review){
      if(!review)return null;
      if(review.state==='submitted'){
        return el('section',{class:'tw-review-reply'},el('div',{},
          el('span',{class:'tw-review-stars','aria-label':review.rating+' de 5 estrelas'},'★'.repeat(review.rating)+'☆'.repeat(5-review.rating)),
          el('small',{},new Intl.DateTimeFormat('pt-BR',{timeZone:'America/Sao_Paulo'}).format(new Date(review.answeredAt)))),
          review.comment?el('p',{},review.comment):null);
      }
      const notes={
        scheduled:'Avaliação agendada para '+dayLabel(review.dueAt?.slice(0,10))+' às 10h',
        sending:'Enviando convite de avaliação',sent:'Convite enviado · aguardando avaliação',
        uncertain:'Envio incerto · confira o WhatsApp antes de contatar o cliente.',
        revoked:'Convite cancelado',declined:'O cliente preferiu não avaliar',expired:'Prazo de avaliação encerrado'
      };
      return el('p',{class:'tw-review-note'},notes[review.state]);
    }
    function requestsView(records,properties){
      const reviews=records.filter(row=>row.review?.state==='submitted');
      const average=reviews.length?(reviews.reduce((sum,row)=>sum+row.review.rating,0)/reviews.length).toFixed(1).replace('.',','):'';
      const inbox=el('div',{class:'tw-review-inbox',hidden:true},reviews.sort((a,b)=>b.review.answeredAt.localeCompare(a.review.answeredAt)).map(row=>
        el('article',{class:'tw-card tw-review-row'},
          el('div',{},el('h3',{},row.guestName),el('p',{},'Reserva '+row.externalReference),
            el('small',{},dayLabel(row.checkIn)+' a '+dayLabel(row.checkOut))),
          reviewDetails(row.review))));
      let onlyReviews=false;
      const filter=button('Ver avaliações',()=>{
        onlyReviews=!onlyReviews; filter.textContent=onlyReviews?'Ver todas as reservas':'Ver avaliações';
        filter.setAttribute('aria-pressed',String(onlyReviews));
        inbox.hidden=!onlyReviews; listings.hidden=onlyReviews;
      },false,{'aria-pressed':'false'});
      const summary=el('section',{class:'tw-review-summary'},el('div',{},
        el('h3',{},'Avaliações dos clientes'),
        reviews.length?el('p',{},el('strong',{},'★ '+average+' de 5'),' · '+reviews.length+(reviews.length===1?' avaliação privada':' avaliações privadas')):
          el('p',{},'Ao confirmar a reserva, agende um pedido de avaliação pelo WhatsApp da PirIA.')),
        reviews.length?filter:null);
      const query=input({type:'search',placeholder:'Buscar solicitante ou acomodação','aria-label':'Buscar solicitação'}),status=select([['','Todas as situações'],...REQUEST_STAGES]),cards=el('div',{class:'tw-card-grid'});
      const draw=()=>{const term=query.value.trim().toLocaleLowerCase('pt-BR');const rows=records.filter(row=>(!status.value||row.status===status.value)&&(!term||[row.guestName,row.phone,row.email,properties.find(item=>item.id===row.propertyId)?.name].some(value=>text(value).toLocaleLowerCase('pt-BR').includes(term)))).sort((a,b)=>text(a.checkIn).localeCompare(text(b.checkIn))||text(b.createdAt).localeCompare(text(a.createdAt)));cards.replaceChildren(...rows.map(request=>el('article',{class:'tw-card tw-request-card'},el('div',{class:'tw-card-top'},el('div',{},el('h3',{},request.guestName),el('p',{},properties.find(item=>item.id===request.propertyId)?.name||'Solicitação de viagem')),badge(labelFor(REQUEST_STAGES,request.status),request.status==='confirmed_externally'?'positive':request.status==='requested'?'warm':'')),el('dl',{class:'tw-facts'},fact('Chegada',dayLabel(request.checkIn)),fact('Saída',dayLabel(request.checkOut)),fact('Pessoas',String(count(request.guests))),fact('Contato',request.phone||request.email)),request.externalReference?el('div',{class:'tw-external-reference'},el('span',{},'Referência externa'),el('strong',{},request.externalReference)):null,reviewDetails(request.review),request.notes?el('p',{class:'tw-card-summary'},request.notes):null,el('div',{class:'tw-card-actions'},button('Acompanhar solicitação',()=>requestStatusEditor(request),true)))));if(!rows.length)cards.append(empty('Nenhuma solicitação nesta seleção.','Registre um pedido de viagem e acompanhe os próximos passos.','calendar',button('Nova solicitação',()=>requestEditor(properties),true)));};query.addEventListener('input',draw);status.addEventListener('change',draw);draw();
      const listings=el('div',{},el('div',{class:'tw-request-summary'},REQUEST_STAGES.map(([key,label])=>el('button',{type:'button',class:'tw-pipeline-card',onClick:()=>{status.value=status.value===key?'':key;draw();}},el('span',{},label),el('strong',{},records.filter(row=>row.status===key).length)))),el('div',{class:'tw-toolbar'},query,status),cards,el('p',{class:'tw-footnote'},'A confirmação externa exige a referência do seu motor ou sistema. O PiriTur não emite uma reserva no PMS por este registro.'));
      return el('section',{},el('div',{class:'tw-section-heading'},el('div',{},el('h2',{},'Solicitações do seu negócio'),el('p',{},'Um pedido registrado não bloqueia disponibilidade.')),button('Nova solicitação',()=>requestEditor(properties),true)),summary,inbox,listings);
    }
    function requestEditor(properties){
      const name=input({required:true,placeholder:'Nome do solicitante'}),phone=input({type:'tel',maxLength:32}),email=input({type:'email',maxLength:254}),checkIn=input({type:'date',required:true,min:today()}),checkOut=input({type:'date',required:true,min:today()}),guests=input({type:'number',required:true,min:1,max:500,value:'2'}),property=select([['','A definir'],...properties.filter(item=>item.status!=='archived').map(item=>[item.id,item.name])]),notes=el('textarea',{rows:3,maxLength:2000,placeholder:'Preferências ou detalhes do pedido'});
      const validateStay=()=>{checkOut.min=checkIn.value||today();checkOut.setCustomValidity(checkIn.value&&checkOut.value&&(checkOut.value<checkIn.value||checkOut.value===checkIn.value&&!['experiencias','gastronomia'].includes(tenant.mode))?'A saída deve ser após a chegada.':'');};checkIn.addEventListener('change',validateStay);checkOut.addEventListener('change',validateStay);
      wizard('Nova solicitação',[{label:'Pessoa',panel:el('div',{class:'tw-stack'},field('Nome',name),field('WhatsApp',phone),field('E-mail',email))},{label:'Viagem',panel:el('div',{class:'tw-stack'},el('div',{class:'tw-form-grid'},field('Chegada',checkIn),field('Saída',checkOut)),field('Pessoas',guests),field('Acomodação (opcional)',property))},{label:'Detalhes',panel:el('div',{class:'tw-stack'},field('Observações',notes),el('p',{class:'tw-note'},'A equipe vai conferir disponibilidade, condições e valores no sistema utilizado pelo negócio. Nenhuma reserva ou cobrança é emitida ao salvar.'))}],'Registrar solicitação',async()=>{if(checkOut.value<checkIn.value||checkOut.value===checkIn.value&&!['experiencias','gastronomia'].includes(tenant.mode))throw new Error('A saída deve ser após a chegada.');await api(base+'/requests',{method:'POST',data:{guestName:name.value.trim(),phone:phone.value.trim(),email:email.value.trim(),checkIn:checkIn.value,checkOut:checkOut.value,guests:Number(guests.value),...(property.value?{propertyId:property.value}:{}),notes:notes.value.trim()}});await changed('Solicitação registrada.');});
    }
    function requestStatusEditor(existing){const status=select(REQUEST_STAGES,existing.status),reference=input({maxLength:160,minLength:3,value:existing.externalReference||'',placeholder:'Código da reserva no seu sistema'}),notes=el('textarea',{maxLength:2000,rows:4,value:existing.notes||''}),referenceField=field('Referência da confirmação externa',reference,'Obrigatória para registrar a confirmação. Use o código do seu sistema de reservas.');const canSchedule=!existing.review||existing.review.state==='scheduled';
      const authorized=input({type:'checkbox',checked:['scheduled','sent'].includes(existing.review?.state)});
      const consent=el('div',{class:'tw-review-consent'},
        existing.phone?el('label',{},authorized,el('span',{},canSchedule?'O cliente autorizou o convite pelo WhatsApp da PirIA em '+existing.phone+'.':'Manter o convite enviado ativo.')):null,
        el('small',{},!existing.phone?'Para pedir avaliações, informe o WhatsApp ao registrar a solicitação.':canSchedule?'Um convite às 10h do dia seguinte à saída. A nota e o comentário ficam no painel da empresa.':'Desmarque para invalidar o link enquanto aguarda a avaliação.'));
      const check=()=>{
        reference.required=status.value==='confirmed_externally';referenceField.hidden=!reference.required;
        consent.hidden=!reference.required||(!canSchedule&&existing.review?.state!=='sent');
      };status.addEventListener('change',check);check();
      wizard('Acompanhar '+existing.guestName,[{label:'Solicitação',panel:el('div',{class:'tw-stack'},el('dl',{class:'tw-facts'},fact('Chegada',dayLabel(existing.checkIn)),fact('Saída',dayLabel(existing.checkOut)),fact('Contato',existing.phone||existing.email)),field('Situação',status),referenceField,field('Observações',notes))},{label:'Conferir',panel:el('div',{class:'tw-stack'},el('h3',{},'Confira no seu sistema.'),el('p',{},'Confirmar externamente apenas registra que sua equipe já concluiu a reserva em outro sistema. O PiriTur não cria a reserva no PMS e não recebe pagamento nesta ação.'),consent)}],'Salvar acompanhamento',async()=>{await api(base+'/requests/'+encodeURIComponent(existing.id),{method:'PATCH',data:{status:status.value,notes:notes.value.trim(),...(status.value==='confirmed_externally'?{externalReference:reference.value.trim(),...(!consent.hidden && existing.phone && authorized.checked!==['scheduled','sent'].includes(existing.review?.state)?{reviewAuthorized:authorized.checked}:{})}:{})}});await changed('Solicitação atualizada.');});}
    function aiView(value){
      profileEditor?.dispose?.();
      previewController?.dispose?.();
      testLinksController?.dispose?.();
      testLinksController=isAdmin&&window.PiriturAgentTestLinks?window.PiriturAgentTestLinks.create({api,base,isCurrent:active}):null;
      const aiRevisions=window.PiriturProfileAI?.create({api,tenantId:tenant.id,tenantName:tenant.name,canEdit:isAdmin,isCurrent:active,dialog,toast,onSaved:async()=>{await onSaved();if(active())await load();}});
      profileEditor=aiRevisions;
      const settings=value.settings||{},ai=settings.ai||{},languages=Array.isArray(ai.languages)?ai.languages:['pt-BR'];
      const enabled=input({type:'checkbox',checked:ai.enabled===true}),limit=input({type:'number',min:1,max:100,required:true,value:String(ai.dailyLimit||20)}),handoff=el('textarea',{rows:3,maxLength:2000,value:ai.handoffText||'',placeholder:'Como a assistente avisa que vai chamar a equipe?'});
      const languageOptions=[['pt-BR','Português'],['en','English'],['es','Español']];
      const languageControls=languageOptions.map(([id,label])=>({id,control:input({type:'checkbox',checked:languages.includes(id)}),label}));
      const config=el('form',{class:'tw-card tw-ai-settings'},el('div',{class:'tw-section-heading'},el('div',{},el('h2',{},'Como sua assistente trabalha'),el('p',{},'Configurações exclusivas do seu estabelecimento.')),art('brain')),el('label',{class:'tw-toggle'},enabled,el('span',{},el('strong',{},'Assistente ativa'),el('small',{},'Respostas automáticas exigem parceria ativa e WhatsApp Business conectado e confirmado.'))),el('fieldset',{class:'tw-language-fieldset'},el('legend',{},'Idiomas do atendimento'),el('div',{class:'tw-language-options'},languageControls.map(({control,label})=>el('label',{},control,label)))),field('Limite diário de respostas',limit,'De 1 a 100 respostas automáticas por dia.'),field('Mensagem ao chamar a equipe',handoff),el('p',{class:'tw-note'},'O briefing completo, as regras e as políticas são editados em Meu estabelecimento → Atendimento.'),el('p',{class:'tw-form-error',role:'alert',hidden:true}),el('button',{type:'submit',class:'button primary'},'Salvar configurações'));
      config.querySelectorAll('input,textarea,button').forEach(control=>control.disabled=!isAdmin);
      if(!isAdmin)config.append(el('p',{class:'tw-footnote'},'Somente a administração da empresa altera essas configurações.'));
      let saving=false;
      config.addEventListener('submit',async event=>{event.preventDefault();if(saving||!isAdmin||!active())return;const chosen=languageControls.filter(({control})=>control.checked).map(({id})=>id),error=config.querySelector('.tw-form-error');if(!chosen.length){error.textContent='Selecione ao menos um idioma.';error.hidden=false;return;}saving=true;const submit=config.querySelector('button');submit.disabled=true;error.hidden=true;try{await api(base+'/settings',{method:'PUT',data:{ai:{enabled:enabled.checked,languages:chosen,handoffText:handoff.value.trim(),dailyLimit:Number(limit.value)}}});toast('Configurações da assistente salvas.');}catch(failure){error.textContent=failure.message;error.hidden=false;}finally{saving=false;submit.disabled=false;}});
      if(window.PiriturAiPreview){previewController=window.PiriturAiPreview.create({api,base,isAdmin,isCurrent:active,readiness:value.readiness||{}});return el('div',{class:'tw-ai-grid'},testLinksController?.element||null,aiRevisions||null,config,previewController.element);}
      const message=el('textarea',{required:true,maxLength:1000,rows:3,disabled:!isAdmin,placeholder:'Ex.: O que vocês oferecem para uma família com crianças?'}),answer=el('div',{class:'tw-ai-preview-answer','aria-live':'polite'}),submit=el('button',{type:'submit',class:'button primary',disabled:!isAdmin},'Testar resposta'),previewForm=el('form',{class:'tw-ai-preview-form'},field('Pergunta de teste',message),submit);let testing=false,previewId=requestId();
      message.addEventListener('input',()=>previewId=requestId());
      previewForm.addEventListener('submit',async event=>{event.preventDefault();if(testing||!isAdmin||!active())return;if(!message.checkValidity()){message.reportValidity();return;}testing=true;submit.disabled=true;answer.replaceChildren(el('p',{class:'tw-typing',role:'status'},'A PirIA está preparando a resposta…'));try{const response=await api(base+'/ai/preview',{method:'POST',data:{message:message.value.trim(),requestId:previewId}});if(!active())return;if(typeof response.reply!=='string')throw new Error('Não foi possível interpretar a resposta.');answer.replaceChildren(el('article',{class:'tw-ai-answer'},el('div',{},art('brain'),el('strong',{},'PirIA · prévia')),el('p',{},response.reply),el('small',{},'Resposta de teste. Não enviada a nenhum cliente.')));previewId=requestId();}catch(failure){if(active())answer.replaceChildren(el('p',{class:'tw-form-error',role:'alert'},failure.message));}finally{testing=false;submit.disabled=!isAdmin;}});
      return el('div',{class:'tw-ai-grid'},aiRevisions||null,config,el('section',{class:'tw-card tw-ai-preview'},el('div',{class:'tw-section-heading'},el('div',{},el('h2',{},'Converse antes de publicar.'),el('p',{},'Uma prévia com as orientações do seu estabelecimento.')),art('chat')),el('p',{class:'tw-note'},'Cada teste faz uma consulta à IA e conta no limite configurado. Abrir esta tela não gera consultas.'),previewForm,answer));
    }
    function drawWhatsApp(){
      clearTimeout(qrClockTimer);
      if(!bookingCard&&tenant.mode==='hospedagem'&&tenant.modules?.reservas===true)bookingCard=window.PiriturBookingNotifications?.create({api,tenant,canEdit:isAdmin,isCurrent:active,dialog,toast});
      dynamic.replaceChildren(...[whatsappView(),bookingCard].filter(Boolean));
      const countdown=dynamic.querySelector('.tw-qr-countdown'),expires=Date.parse(connection.qrExpiresAt),offset=Number.isFinite(Date.parse(connection.serverNow))?Date.parse(connection.serverNow)-Date.now():0;
      if(countdown&&Number.isFinite(expires)){const tick=()=>{if(!active()||document.hidden||qrCancelling)return;const seconds=Math.max(0,Math.ceil((expires-Date.now()-offset)/1000));countdown.textContent=seconds?'Próximo QR em '+seconds+'s':'Atualizando QR Code…';if(seconds)qrClockTimer=setTimeout(tick,1000);};tick();}
    }
    async function cancelPairing(){
      if(qrCancelling||!active())return;qrCancelling=true;pollGeneration++;loadTicket++;loading=false;clearTimeout(pollTimer);clearTimeout(qrClockTimer);connection={...connection,status:'disconnected',qrDataUrl:null,qrExpiresAt:null,lastError:''};drawWhatsApp();
      try{await api(base+'/whatsapp/disconnect',{method:'POST',data:{confirm:true}});if(active())toast('Tentativa cancelada. O QR só será solicitado quando você conectar novamente.');}
      catch(error){if(active())showError(error);}
      finally{qrCancelling=false;if(active())await load();}
    }
    function whatsappView(){
      const status=connection.status||'disconnected',labels={connected:'Conectado',connecting:'Conectando',qr:'Aguardando leitura do QR',disconnected:'Desconectado',error:'Conferir conexão'},policy=connection.policy||{},released=policy.partnerActive!==false;
      const qr=typeof connection.qrDataUrl==='string'&&/^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(connection.qrDataUrl)&&connection.qrDataUrl.length<200000?connection.qrDataUrl:'';
      const actions=el('div',{class:'tw-card-actions'},button('Atualizar status',()=>load()));
      const connectBusiness=()=>{if(!released)return;return confirm('Confirmar WhatsApp Business','Ao confirmar, você declara que o número da empresa usa o aplicativo WhatsApp Business. Ele é obrigatório para o agente. No celular, abra WhatsApp Business → Aparelhos conectados → Conectar aparelho e leia o QR Code. A sessão pertence somente a este estabelecimento.',async()=>{await api(base+'/whatsapp/connect',{method:'POST',data:{confirm:true,businessAccount:true}});await changed('Conexão solicitada. Leia o QR Code pelo WhatsApp Business.');});};
      if(isAdmin){
        if(status==='connected'){
          if(policy.businessAccountConfirmed===false&&released)actions.append(button('Confirmar WhatsApp Business',connectBusiness,true));
          actions.append(button('Desconectar',()=>confirm('Desconectar o número da empresa?','Os novos envios ficarão indisponíveis até reconectar.',async()=>{await api(base+'/whatsapp/disconnect',{method:'POST',data:{confirm:true}});await changed('WhatsApp desconectado.');})));
        }else if(['connecting','qr'].includes(status))actions.append(button('Verificar QR Code',()=>load(),true),button('Cancelar conexão',cancelPairing));
        else actions.append(button(released?'Conectar WhatsApp Business':'Aguardando liberação do parceiro',connectBusiness,true,{disabled:!released||qrCancelling}));
      }
      return el('section',{class:'tw-card tw-whatsapp'},el('div',{class:'tw-whatsapp-copy'},art('phone'),badge(labels[status]||'Conferir conexão',status==='connected'?'positive':'warm'),el('h2',{},status==='connected'?'Seu número está conectado.':'Conecte seu WhatsApp Business.'),el('p',{},connection.phoneMasked?'Número: '+connection.phoneMasked:'Uma sessão exclusiva, separada dos demais negócios do PiriTur.'),el('p',{class:'tw-note'},!released?'O QR Code do agente será liberado após a ativação da parceria.':'WhatsApp Business é obrigatório para o agente. A confirmação é uma declaração do responsável; este QR não verifica o tipo de aplicativo pela Meta.'),el('ol',{class:'tw-connection-steps'},el('li',{},'Abra Aparelhos conectados no WhatsApp Business.'),el('li',{},'Toque em Conectar aparelho.'),el('li',{},'Leia o QR Code desta tela.')),connection.lastError?el('p',{class:'tw-form-error'},connection.lastError):null,actions,!isAdmin?el('p',{class:'tw-footnote'},'Peça à administração da empresa para conectar ou desconectar o número.'):null),el('div',{class:'tw-qr'},released&&qr?el('div',{},el('img',{src:qr,alt:'QR Code do WhatsApp Business da empresa',width:280,height:280}),el('p',{class:'tw-qr-countdown',role:'timer','aria-live':'off'},'Conferindo validade do QR…'),el('small',{},'A tentativa encerra automaticamente em até 3 minutos.')):el('div',{},art(status==='connected'?'chat':'phone'),el('strong',{},!released?'Aguardando ativação da parceria':status==='connected'?'WhatsApp conectado':status==='connecting'?'Preparando o QR Code…':'Seu QR Code aparece aqui'),el('p',{},'As conversas recebidas ficam na aba Atendimento.'))));
    }
    let pollGeneration=0;
    function pollConnection(){clearTimeout(pollTimer);const generation=++pollGeneration;if(!['connecting','qr'].includes(connection.status)||!active()||document.hidden)return;let remaining=30;const tick=async()=>{if(generation!==pollGeneration||!active()||!root.isConnected||document.hidden||remaining--<=0)return;try{const result=await api(base+'/whatsapp');if(generation!==pollGeneration||!active())return;connection=result.connection||connection;drawWhatsApp();if(['connecting','qr'].includes(connection.status))pollTimer=setTimeout(tick,4000);}catch{if(generation===pollGeneration&&active())pollTimer=setTimeout(tick,6000);}};pollTimer=setTimeout(tick,4000);}
    const resumeQr=()=>{if(page==='whatsapp'&&active()){clearTimeout(qrClockTimer);if(!document.hidden)drawWhatsApp();pollConnection();}};
    if(page==='whatsapp')document.addEventListener?.('visibilitychange',resumeQr);
    root.dispose=()=>{disposed=true;pollGeneration++;loadTicket++;detailTicket++;dialogTicket++;replyDrafts.clear();profileEditor?.dispose?.();bookingCard?.dispose?.();previewController?.dispose?.();testLinksController?.dispose?.();onboarding?.dispose?.();clearTimeout(pollTimer);clearTimeout(qrClockTimer);document.removeEventListener?.('visibilitychange',resumeQr);};
    queueMicrotask(()=>{if(active())load();});return root;
  }
  window.PiriturTenantWorkspace=Object.freeze({create});
})();
