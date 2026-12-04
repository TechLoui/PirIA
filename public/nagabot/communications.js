(() => {
  'use strict';
  const inviteLabels = {invited:'Aguardando cadastro',submitted:'Pronto para conferir',approved:'Aprovado',revoked:'Revogado',expired:'Expirado'};
  const queueLabels = {queued:'Na fila',sending:'Enviando',sent:'Aceito pelo WhatsApp',cancelled:'Cancelado',failed:'Não enviado',needs_review:'Conferir no WhatsApp'};
  const connectionLabels = {disconnected:'Desconectado',connecting:'Preparando conexão',qr:'Leia o QR Code',connected:'Conectado',error:'Conexão precisa de atenção'};
  const kinds = [['message','Mensagem'],['boleto','Boleto'],['registration','Convite de cadastro']];
  const kindArt = kind => kind === 'boleto' ? 'boleto' : kind === 'registration' ? 'clients' : 'chat';
  const date = value => {if(!value) return '—';const parsed=new Date(value);return Number.isFinite(parsed.getTime())?new Intl.DateTimeFormat('pt-BR',{timeZone:'America/Sao_Paulo',dateStyle:'short',timeStyle:'short'}).format(parsed):'—';};
  const money = value => new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'}).format((Number.isSafeInteger(value)?value:0)/100);
  function el(tag,attrs={},...children) {
    const node=document.createElement(tag);
    for(const[key,value]of Object.entries(attrs)) {
      if(key.startsWith('on')&&typeof value==='function') node.addEventListener(key.slice(2).toLowerCase(),value);
      else if(key==='class') node.className=value;
      else if(value!==undefined&&value!==null&&value!==false) {if(key in node&&!key.startsWith('aria-')) node[key]=value;else node.setAttribute(key,value===true?'':String(value));}
    }
    for(const child of children.flat(Infinity)) if(child!==null&&child!==undefined&&child!==false) node.append(child instanceof Node?child:document.createTextNode(String(child)));
    return node;
  }
  const button=(label,action,primary=false)=>el('button',{type:'button',class:'button '+(primary?'primary':'secondary'),onClick:action},label);
  const field=(label,control,note)=>el('label',{},label,control,note?el('small',{class:'comm-field-note'},note):null);
  const select=(options,value='')=>{const node=el('select',{},options.map(([id,label])=>el('option',{value:id},label)));node.value=value;return node;};
  const badge=(text,kind='')=>el('span',{class:'comm-badge '+kind},text);
  const icon=name=>window.PiriturIcons?.has(name)?window.PiriturIcons.create(name,'comm-art'):el('img',{class:'comm-art',src:window.PiriturPanelPaths?.asset('/assets/icons/'+name+'.webp')||'/assets/icons/'+name+'.webp',alt:'',width:48,height:48,decoding:'async','aria-hidden':'true'});
  function create({api,dialog,toast,tenants=[],prospects=[],boletos=[],isCurrent=()=>true,initialTab='registration',onSaved=async()=>{}}) {
    let tab=initialTab,busy=false,disposed=false,pollTimer,detailTicket=0;
    let connection={status:'disconnected'},templates=[],queue=[],invitations=[],policy={},provider={},knownProspects=prospects;
    const retainedLinks=new Map();
    const nav=el('nav',{class:'comm-tabs','aria-label':'Cadastro e comunicação'});
    const panel=el('div',{class:'comm-panel'});
    const error=el('div',{class:'comm-error',hidden:true,role:'alert'});
    const root=el('div',{class:'communications-page'},el('div',{class:'comm-heading'},el('div',{},el('p',{class:'eyebrow'},'RELACIONAMENTO · PIRITUR'),el('h1',{},'Cadastros e mensagens'),el('p',{},'Convide seus clientes, acompanhe os cadastros e organize os envios.')),button('Atualizar',()=>load())),nav,error,panel);
    const current=()=>!disposed&&isCurrent();
    function fail(failure) {if(!current())return;error.replaceChildren(el('span',{},failure.message||'Não foi possível carregar.'),button('Tentar novamente',()=>load()));error.hidden=false;}
    async function load() {
      if(busy||!current())return;busy=true;error.hidden=true;root.setAttribute('aria-busy','true');
      try {
        const [state,register,leads]=await Promise.all([api('/admin/communications/state'),api('/admin/registration-invites'),knownProspects.length?Promise.resolve({prospects:knownProspects}):api('/admin/crm/prospects')]);
        if(!current())return;
        connection=state.connection||{status:'disconnected'};templates=Array.isArray(state.templates)?state.templates:[];queue=Array.isArray(state.queue)?state.queue:[];provider=state.provider||{};
        invitations=Array.isArray(register.invitations)?register.invitations:[];policy=register.commercialPolicy||{};knownProspects=Array.isArray(leads.prospects)?leads.prospects:[];
        draw();scheduleStatus();
      }catch(failure){fail(failure);if(!panel.childElementCount)panel.replaceChildren(empty('Não foi possível carregar os dados.','Tente atualizar a central em instantes.'));}
      finally{busy=false;root.setAttribute('aria-busy','false');}
    }
    function scheduleStatus() {
      clearTimeout(pollTimer);
      if(tab!=='connection'||!['connecting','qr'].includes(connection.status)||!current())return;
      let remaining=30;
      const tick=async()=>{
        if(!current()||!root.isConnected||document.hidden||tab!=='connection'||remaining--<=0)return;
        try{const state=await api('/admin/communications/state');if(!current())return;connection=state.connection||connection;draw();if(['connecting','qr'].includes(connection.status))pollTimer=setTimeout(tick,4000);}
        catch{if(current())pollTimer=setTimeout(tick,6000);}
      };
      pollTimer=setTimeout(tick,4000);
    }
    function empty(title,message,art='contacts'){return el('div',{class:'comm-empty'},icon(art),el('h3',{},title),el('p',{},message));}
    function draw(){
      if(!current())return;
      nav.replaceChildren(...[['registration','Cadastros','clients','Convites e revisão'],['connection','WhatsApp','phone','Número da plataforma'],['templates','Modelos','chat','Textos e variáveis'],['queue','Fila e histórico','broadcast','Envios e resultados']].map(([id,label,art,note])=>el('button',{type:'button',class:'comm-tab'+(tab===id?' selected':''),'aria-label':label,...(tab===id?{'aria-current':'page'}:{}),onClick:()=>{tab=id;draw();scheduleStatus();}},icon(art),el('span',{class:'comm-tab-copy'},el('strong',{},label),el('small',{},note)))));
      panel.replaceChildren(tab==='registration'?registrationPage():tab==='connection'?connectionPage():tab==='templates'?templatePage():queuePage());
    }
    async function copy(value,input) {
      try{if(!navigator.clipboard?.writeText)throw new Error();await navigator.clipboard.writeText(value);toast('Link copiado.');}
      catch{input?.focus();input?.select();toast('Selecione e copie o link neste campo.');}
    }
    function registrationPage(){
      const filter=select([['','Todas as situações'],...Object.entries(inviteLabels)],'');
      const cards=el('div',{class:'comm-cards'}),count=el('p',{class:'comm-count',role:'status'});
      function list(){const records=invitations.filter(item=>!filter.value||item.status===filter.value).sort((a,b)=>String(b.createdAt||'').localeCompare(String(a.createdAt||'')));count.textContent=records.length+' convite(s)';cards.replaceChildren(...records.map(invitation=>el('article',{class:'comm-card'},el('div',{class:'comm-card-heading'},icon('clients'),el('div',{},el('h3',{},invitation.businessName||'Negócio'),el('p',{},'Criado em '+date(invitation.createdAt))),badge(inviteLabels[invitation.status]||'Conferir',invitation.status==='submitted'?'attention':invitation.status==='approved'?'success':'')),el('dl',{class:'comm-facts'},fact('Validade',date(invitation.expiresAt)),invitation.submittedAt?fact('Cadastro recebido',date(invitation.submittedAt)):null),el('div',{class:'comm-card-actions'},button(invitation.status==='submitted'?'Conferir cadastro':'Ver detalhes',()=>openInvitation(invitation.id),invitation.status==='submitted'),retainedLinks.has(invitation.id)?button('Copiar link',()=>linkDialog(invitation,retainedLinks.get(invitation.id))):null))));if(!records.length)cards.append(empty('Nenhum convite nesta seleção.','Crie um convite para o cliente preencher os próprios dados.'));}
      filter.addEventListener('change',list);list();
      return el('section',{},el('div',{class:'comm-section-heading'},el('div',{},el('h2',{},'Um link para cada negócio.'),el('p',{},'O cliente preenche. Você confere e aprova.')),button('Criar convite',()=>createInvite(),true)),el('div',{class:'comm-summary'},metric('Aguardando',invitations.filter(item=>item.status==='invited').length,'Convites enviados para cadastro'),metric('Para conferir',invitations.filter(item=>item.status==='submitted').length,'Dados recebidos do cliente'),metric('Aprovados',invitations.filter(item=>item.status==='approved').length,'Cadastro confirmado pela gestão')),el('div',{class:'comm-toolbar'},field('Situação',filter),count),cards);
    }
    const fact=(label,value)=>el('div',{},el('dt',{},label),el('dd',{},value||'Não informado'));
    const metric=(label,value,note)=>el('article',{class:'comm-metric'},el('p',{},label),el('strong',{},value),el('span',{},note));
    function linkDialog(invitation,url){
      const value=el('input',{type:'text',readOnly:true,value:url,'aria-label':'Link privado do cadastro',onFocus:event=>event.currentTarget.select()});
      const actions=el('div',{class:'dialog-actions'},button('Concluir',()=>dialog.close()),button('Copiar link',()=>copy(url,value),true));
      const prospect=knownProspects.find(item=>item.id===invitation.prospectId);
      if(prospect&&/^(?:55)?[1-9]\d{9,10}$/.test(String(prospect.phone||'').replace(/\D/g,'')))actions.append(button('Preparar mensagem',()=>compose({prospectId:prospect.id,kind:'registration',inviteId:invitation.id,registrationUrl:url})));
      dialog.open('Convite pronto',el('div',{class:'stack comm-dialog'},el('p',{},'Compartilhe este link com '+invitation.businessName+'. Ele permite preencher o cadastro deste negócio.'),field('Link do cadastro',value),el('div',{class:'comm-notice'},'Guarde ou copie o link agora. Por segurança, ele não será recuperado após sair desta tela.'),el('p',{class:'comm-field-note'},'Válido até '+date(invitation.expiresAt)),actions),'CADASTRO · CONVITE PRIVADO');
    }
    function createInvite(){
      if(!current())return;
      const prospect=select([['','Criar para outro negócio'],...knownProspects.map(item=>[item.id,item.name])]);
      const name=el('input',{required:true,maxLength:160,placeholder:'Nome do negócio'});
      const days=select([['3','3 dias'],['7','7 dias'],['14','14 dias'],['30','30 dias']],'7');
      const failure=el('p',{class:'form-error',role:'alert',hidden:true});let pending=false;
      const submit=el('button',{type:'submit',class:'button primary'},'Criar link');
      const cancel=button('Voltar',()=>{if(!pending)dialog.close();});
      const form=el('form',{class:'stack comm-dialog'},field('Negócio da lista',prospect),field('Nome do negócio',name),field('Validade do convite',days),el('p',{class:'comm-notice'},'O envio do formulário não cria assinatura, boleto nem parceria ativa. O cadastro será conferido por você.'),failure,el('div',{class:'dialog-actions'},cancel,submit));
      prospect.addEventListener('change',()=>{const selected=knownProspects.find(item=>item.id===prospect.value);if(selected)name.value=selected.name;});
      form.addEventListener('submit',async event=>{event.preventDefault();if(pending||!current())return;pending=true;submit.disabled=true;cancel.disabled=true;failure.hidden=true;try{const data=await api('/admin/registration-invites',{method:'POST',data:{businessName:name.value.trim(),...(prospect.value?{prospectId:prospect.value}:{}),expiresInDays:Number(days.value)}});if(!data.invitation?.id||typeof data.registrationUrl!=='string')throw new Error('O convite não retornou um link. Atualize a lista para conferir.');retainedLinks.set(data.invitation.id,data.registrationUrl);await load();if(current())linkDialog(data.invitation,data.registrationUrl);}catch(error){failure.textContent=error.message;failure.hidden=false;}finally{pending=false;submit.disabled=false;cancel.disabled=false;}});
      dialog.open('Convidar cliente',form,'CADASTRO · LINK PRIVADO');name.focus();
    }
    async function openInvitation(id){
      const ticket=++detailTicket;
      try{
        const data=await api('/admin/registration-invites/'+encodeURIComponent(id));if(!current()||ticket!==detailTicket)return;
        const invitation=data.invitation,submission=data.submission;const content=el('div',{class:'stack comm-dialog'},badge(inviteLabels[invitation.status]||'Conferir'),el('dl',{class:'comm-facts'},fact('Negócio',invitation.businessName),fact('Criado',date(invitation.createdAt)),fact('Validade',date(invitation.expiresAt))));
        if(submission){const address=submission.billingAddress||{};content.append(el('h3',{},'Dados recebidos'),el('dl',{class:'comm-review-facts'},fact('Nome / razão social',submission.legalName),fact('Documento',submission.documentMasked),fact('Responsável',submission.contactName),fact('E-mail',submission.email),fact('WhatsApp',submission.phone),fact('Categoria',submission.businessCategory),fact('Endereço',[address.street,address.number,address.district,address.city,address.state,address.zipcode,address.complement].filter(Boolean).join(', ')),fact('Apresentação',submission.summary),fact('Site',submission.website),fact('Instagram',submission.instagram)));}
        const actions=el('div',{class:'dialog-actions'},button('Fechar',()=>dialog.close()));
        if(invitation.status==='submitted')actions.append(button('Aprovar cadastro',()=>confirmAction('Aprovar este cadastro?',`O espaço de ${invitation.businessName} será criado com os dados conferidos. O acesso da equipe e as condições comerciais serão definidos separadamente. Nenhum boleto será emitido.`,async()=>{await api('/admin/registration-invites/'+encodeURIComponent(id)+'/approve',{method:'POST',data:{confirm:true}});toast('Cadastro aprovado.');await onSaved();await load();}),true));
        if(['invited','submitted'].includes(invitation.status))actions.append(button('Revogar convite',()=>confirmAction('Revogar este convite?','O link deixará de aceitar novos preenchimentos.',async()=>{await api('/admin/registration-invites/'+encodeURIComponent(id)+'/revoke',{method:'POST',data:{confirm:true}});retainedLinks.delete(id);toast('Convite revogado.');await load();})));
        if(retainedLinks.has(id))actions.append(button('Copiar link',()=>linkDialog(invitation,retainedLinks.get(id))));
        content.append(actions);dialog.open('Cadastro de '+invitation.businessName,content,'CONFERÊNCIA · CLIENTE');
      }catch(error){toast(error.message,true);}
    }
    function confirmAction(title,message,action,body){
      let pending=false;const failure=el('p',{class:'form-error',role:'alert',hidden:true});const cancel=button('Voltar',()=>{if(!pending)dialog.close();});const confirm=button('Confirmar',async()=>{if(pending||!current())return;pending=true;confirm.disabled=true;cancel.disabled=true;failure.hidden=true;try{await action();if(current())dialog.close();}catch(error){failure.textContent=error.message;failure.hidden=false;}finally{pending=false;confirm.disabled=false;cancel.disabled=false;}},true);
      dialog.open(title,el('div',{class:'stack comm-dialog'},el('p',{},message),body||null,failure,el('div',{class:'dialog-actions'},cancel,confirm)),'CONFERIR AÇÃO');
    }
    function connectionPage(){
      const qr=typeof connection.qrDataUrl==='string'&&/^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(connection.qrDataUrl)&&connection.qrDataUrl.length<200000?connection.qrDataUrl:'';
      const status=connection.status||'disconnected';
      const actions=el('div',{class:'comm-card-actions comm-connection-actions'});
      if(status==='connected')actions.append(button('Atualizar status',()=>load(),true),button('Desconectar',()=>confirmAction('Desconectar o WhatsApp?','Os envios ficarão pausados até conectar novamente.',async()=>{await api('/admin/communications/connection/disconnect',{method:'POST',data:{confirm:true}});await load();})));
      else actions.append(button(['connecting','qr'].includes(status)?'Gerar nova conexão':'Conectar WhatsApp',()=>confirmAction('Conectar o WhatsApp da plataforma?','O QR Code será mostrado nesta central. No telefone, abra WhatsApp → Aparelhos conectados → Conectar aparelho.',async()=>{await api('/admin/communications/connection/connect',{method:'POST',data:{confirm:true}});await load();}),true),button('Atualizar status',()=>load()));
      return el('section',{},el('div',{class:'comm-section-heading'},el('div',{},el('h2',{},'O número da plataforma.'),el('p',{},'Conecte uma conta para enviar boletos e mensagens aos clientes.'))),el('div',{class:'comm-connection'},el('div',{class:'comm-connection-copy'},icon('phone'),badge(connectionLabels[status]||'Conferir conexão',status==='connected'?'success':'attention'),el('h3',{},status==='connected'?'Pronto para organizar seus envios.':'Conecte pelo QR Code.'),connection.phoneMasked?el('p',{},'Número conectado: '+connection.phoneMasked):null,el('p',{},status==='connected'?'A fila mostra cada envio e seu resultado. Nenhuma mensagem é enviada ao abrir esta página.':'Aponte a câmera do WhatsApp no celular para o código ao lado. A sessão fica no servidor da plataforma.'),connection.lastError?el('p',{class:'comm-warning'},connection.lastError):null,provider.demo?el('p',{class:'comm-notice'},'Demonstração: sem conexão ou disparo real.'):null,actions),el('div',{class:'comm-qr-frame'},qr?el('img',{src:qr,alt:'QR Code para conectar o WhatsApp da plataforma',width:280,height:280}):el('div',{},icon(status==='connected'?'chat':'phone'),el('strong',{},status==='connected'?'WhatsApp conectado':status==='connecting'?'Preparando o QR Code…':'Seu QR Code aparece aqui'),el('p',{},status==='connected'?'Consulte os modelos e a fila de envios.':'Use o botão Conectar WhatsApp para começar.')))),el('p',{class:'comm-footnote'},'“Aceito pelo WhatsApp” indica que o serviço recebeu o envio; não confirma leitura ou entrega ao destinatário.'));
    }
    function templatePage(){
      const cards=templates.map(template=>el('article',{class:'comm-card comm-template-card'},
        el('div',{class:'comm-card-heading'},icon(kindArt(template.kind)),el('div',{},el('h3',{},template.name)),badge(kinds.find(([id])=>id===template.kind)?.[1]||'Mensagem')),
        el('p',{class:'comm-message-preview'},String(template.body||'').length>240?String(template.body).slice(0,240)+'…':template.body),
        el('div',{class:'comm-variable-tags'},(template.variables||[]).map(name=>el('span',{},'{'+String(name).replace(/[{}]/g,'')+'}'))),
        button('Editar modelo',()=>editTemplate(template))
      ));
      return el('section',{},
        el('div',{class:'comm-section-heading'},el('div',{},el('h2',{},'Mensagens com a sua voz.'),el('p',{},'Personalize os modelos e use as variáveis disponíveis.'))),
        el('div',{class:'comm-cards'},...cards),!templates.length?empty('Nenhum modelo disponível.','Atualize os dados ou confira a configuração do serviço.','chat'):null
      );
    }
    function editTemplate(template){
      let pending=false;const name=el('input',{required:true,maxLength:80,value:template.name||''});const body=el('textarea',{required:true,maxLength:4000,rows:7,value:template.body||''});const failure=el('p',{class:'form-error',role:'alert',hidden:true});
      const save=el('button',{class:'button primary',type:'submit'},'Salvar modelo');const cancel=button('Voltar',()=>{if(!pending)dialog.close();});
      const form=el('form',{class:'stack comm-dialog'},field('Nome do modelo',name),field('Mensagem',body),el('details',{class:'comm-variable-picker'},el('summary',{},'Inserir variável'),el('div',{class:'comm-variable-tags'},(template.variables||[]).map(variable=>button('{'+String(variable).replace(/[{}]/g,'')+'}',()=>{const text='{'+String(variable).replace(/[{}]/g,'')+'}',start=body.selectionStart??body.value.length,end=body.selectionEnd??start;body.setRangeText(text,start,end,'end');body.focus();})))),el('p',{class:'comm-field-note'},'As variáveis são preenchidas na prévia com os dados do cadastro e da cobrança.'),failure,el('div',{class:'dialog-actions'},cancel,save));
      form.addEventListener('submit',async event=>{event.preventDefault();if(pending||!current())return;pending=true;save.disabled=true;cancel.disabled=true;failure.hidden=true;try{await api('/admin/communications/templates/'+encodeURIComponent(template.id),{method:'PUT',data:{name:name.value.trim(),body:body.value}});toast('Modelo salvo.');dialog.close();await load();}catch(error){failure.textContent=error.message;failure.hidden=false;}finally{pending=false;save.disabled=false;cancel.disabled=false;}});
      dialog.open('Personalizar mensagem',form,'WHATSAPP · MODELO');
    }
    function queuePage(){
      const filter=select([['','Todos os envios'],...Object.entries(queueLabels)]),cards=el('div',{class:'comm-cards'}),count=el('p',{class:'comm-count',role:'status'});
      const drawQueue=()=>{const records=queue.filter(item=>!filter.value||item.status===filter.value).sort((a,b)=>String(b.createdAt||'').localeCompare(String(a.createdAt||'')));count.textContent=records.length+' envio(s)';cards.replaceChildren(...records.map(record=>{const actions=el('div',{class:'comm-card-actions'});if(record.status==='queued'){actions.append(button('Enviar agora',()=>confirmAction('Enviar esta mensagem agora?','Confira o destinatário e a mensagem. A confirmação envia pelo WhatsApp conectado.',async()=>{await api('/admin/communications/queue/'+encodeURIComponent(record.id)+'/send',{method:'POST',data:{confirm:true}});toast('Resultado do envio atualizado.');await load();},el('div',{class:'comm-send-review'},el('strong',{},record.tenantName+' · '+record.recipientMasked),el('p',{class:'comm-message-preview'},record.body))),true));actions.append(button('Cancelar envio',()=>confirmAction('Cancelar este envio?','A mensagem será retirada da fila.',async()=>{await api('/admin/communications/queue/'+encodeURIComponent(record.id)+'/cancel',{method:'POST',data:{confirm:true}});toast('Envio cancelado.');await load();})));}return el('article',{class:'comm-card'},el('div',{class:'comm-card-heading'},icon(kindArt(record.kind)),el('div',{},el('h3',{},record.tenantName||'Cliente'),el('p',{},record.recipientMasked||'Destinatário não informado')),badge(queueLabels[record.status]||'Conferir',record.status==='sent'?'success':['needs_review','failed'].includes(record.status)?'attention':'')),el('details',{class:'comm-message-details'},el('summary',{},'Ver mensagem'),el('p',{class:'comm-message-preview'},record.body)),el('dl',{class:'comm-facts'},fact('Criado',date(record.createdAt)),record.scheduledAt?fact('Agendado',date(record.scheduledAt)):null,record.sentAt?fact('Enviado',date(record.sentAt)):null),record.lastError?el('p',{class:'comm-warning'},record.lastError):null,record.status==='needs_review'?el('p',{class:'comm-warning'},'Confira a conversa no telefone antes de criar outro envio. Não há repetição automática deste resultado.'):null,actions);}));if(!records.length)cards.append(empty('Nenhum envio nesta seleção.','Prepare uma mensagem e confira a prévia antes de adicionar à fila.','broadcast'));};filter.addEventListener('change',drawQueue);drawQueue();
      return el('section',{},el('div',{class:'comm-section-heading'},el('div',{},el('h2',{},'Cada envio, com contexto.'),el('p',{},'Confira destinatário, conteúdo e resultado em um só lugar.')),button('Preparar mensagem',()=>compose(),true)),el('div',{class:'comm-summary'},metric('Na fila',queue.filter(item=>item.status==='queued').length,'Aguardando o envio'),metric('Aceitos pelo WhatsApp',queue.filter(item=>item.status==='sent').length,'Não significa leitura'),metric('Para conferir',queue.filter(item=>['failed','needs_review'].includes(item.status)).length,'Confira antes de tentar novamente')),el('div',{class:'comm-toolbar'},field('Situação',filter),count),cards,el('p',{class:'comm-footnote'},'Envios agendados seguem o horário confirmado. Os demais aguardam Enviar agora. Emitir boleto ou aprovar cadastro não cria mensagens automaticamente.'));
    }
    function compose(initial={}){
      if(!tenants.length&&!knownProspects.length){toast('Cadastre um cliente ou um contato de prospecção com WhatsApp antes de preparar o envio.',true);return;}
      let step=0,preview=null,pending=false,terminal=false;
      const recipient=el('select',{'aria-label':'Destinatário da mensagem',required:true},
        tenants.length?el('optgroup',{label:'Clientes cadastrados'},tenants.map(item=>el('option',{value:'tenant:'+item.id},item.name))):null,
        knownProspects.length?el('optgroup',{label:'Prospecção'},knownProspects.map(item=>el('option',{value:'prospect:'+item.id},item.name+(!item.phone?' · WhatsApp não cadastrado':'')))):null);
      recipient.value=initial.prospectId&&knownProspects.some(item=>item.id===initial.prospectId)?'prospect:'+initial.prospectId:tenants.length?'tenant:'+tenants[0].id:'prospect:'+knownProspects[0].id;
      const target=()=>{const [type,...parts]=recipient.value.split(':');const id=parts.join(':');return {type,id,record:(type==='prospect'?knownProspects:tenants).find(item=>item.id===id)};};
      const kind=select(kinds,initial.kind||'message'),model=select([]),related=select([]),invite=select([]),inviteUrl=el('input',{type:'url',maxLength:1000,placeholder:'Link privado criado nesta sessão'}),message=el('textarea',{rows:5,maxLength:4000,placeholder:'Escreva sua mensagem ou selecione um modelo'}),scheduled=el('input',{type:'datetime-local'});
      const relatedField=field('Boleto emitido',related),inviteField=field('Convite do cadastro',invite),linkField=field('Link privado do convite',inviteUrl,'Copie o link exibido ao criar o convite. Ele será conferido antes do envio.'),messageField=field('Mensagem',message),scheduleField=field('Agendar para (opcional)',scheduled,'Data e hora de Brasília. Com horário, o envio é automático nesse momento. Sem horário, confirme o envio na fila.');
      const dataPanel=el('div',{class:'stack'},field('Destinatário',recipient,'O WhatsApp é consultado no cadastro salvo do cliente ou do contato em prospecção.'),field('Tipo de envio',kind),field('Modelo',model),relatedField,inviteField,linkField,messageField,scheduleField);
      const review=el('div',{class:'stack',hidden:true}),failure=el('p',{class:'form-error',role:'alert',hidden:true});
      const cancel=button('Cancelar',()=>{if(!pending)dialog.close();}),back=button('Voltar',()=>{if(!pending&&!terminal){step=0;paint();}}),submit=el('button',{class:'button primary',type:'submit'},'Conferir prévia');
      const form=el('form',{class:'stack comm-dialog'},dataPanel,review,failure,el('div',{class:'dialog-actions'},cancel,back,submit));
      function choices(){
        const selected=target(),previousKind=kind.value,availableKinds=kinds.filter(([id])=>selected.type==='tenant'||id!=='boleto');
        kind.replaceChildren(...availableKinds.map(([id,label])=>el('option',{value:id},label)));kind.value=availableKinds.some(([id])=>id===previousKind)?previousKind:'message';
        const models=templates.filter(item=>item.kind===kind.value);model.replaceChildren(el('option',{value:''},kind.value==='message'?'Mensagem personalizada':'Selecione o modelo'),...models.map(item=>el('option',{value:item.id},item.name)));if(models.length&&kind.value!=='message')model.value=models[0].id;
        const bills=boletos.filter(item=>selected.type==='tenant'&&item.tenantId===selected.id&&item.environment==='production'&&item.status==='pending');related.replaceChildren(el('option',{value:''},'Selecione o boleto'),...bills.map(item=>el('option',{value:item.id},(item.period||'Boleto')+' · '+money(item.amountCents)+' · vence '+date(item.dueDate+'T12:00:00-03:00'))));
        const sameName=(one,two)=>String(one||'').trim().toLocaleLowerCase('pt-BR')===String(two||'').trim().toLocaleLowerCase('pt-BR');
        const invites=invitations.filter(item=>item.status==='invited'&&(item.prospectId?selected.type==='prospect'&&item.prospectId===selected.id:sameName(item.businessName,selected.record?.name)));
        invite.replaceChildren(el('option',{value:''},'Selecione o convite'),...invites.map(item=>el('option',{value:item.id},item.businessName)));inviteUrl.value='';
        relatedField.hidden=kind.value!=='boleto';inviteField.hidden=kind.value!=='registration';linkField.hidden=kind.value!=='registration';messageField.hidden=kind.value!=='message';message.required=kind.value==='message'&&!model.value;model.required=kind.value!=='message';related.required=kind.value==='boleto';invite.required=kind.value==='registration';inviteUrl.required=kind.value==='registration';
      }
      function paint(){dataPanel.hidden=step!==0;review.hidden=step!==1;back.hidden=step===0||terminal;submit.hidden=terminal;cancel.textContent=terminal?'Concluir':'Cancelar';submit.textContent=step===0?'Conferir prévia':'Adicionar à fila';}
      kind.addEventListener('change',choices);recipient.addEventListener('change',choices);model.addEventListener('change',()=>{message.required=kind.value==='message'&&!model.value;});invite.addEventListener('change',()=>{inviteUrl.value=retainedLinks.get(invite.value)||'';});
      form.addEventListener('submit',async event=>{
        event.preventDefault();if(pending||terminal||!current())return;
        if(step===0){for(const control of dataPanel.querySelectorAll('input,select,textarea'))if(!control.closest('[hidden]')&&!control.checkValidity()){control.reportValidity();return;}}
        pending=true;submit.disabled=true;cancel.disabled=true;back.disabled=true;failure.hidden=true;
        try{
          if(step===0){const templateId=model.value||templates.find(item=>item.kind==='message')?.id;if(!templateId)throw new Error('Selecione um modelo de mensagem disponível.');const selected=target();const data=await api('/admin/communications/preview',{method:'POST',data:{...(selected.type==='prospect'?{prospectId:selected.id}:{tenantId:selected.id}),kind:kind.value,templateId,...(kind.value==='message'&&message.value.trim()?{message:message.value.trim()}:{}),...(kind.value==='boleto'?{boletoId:related.value}:{}),...(kind.value==='registration'?{registrationInviteId:invite.value,registrationUrl:inviteUrl.value.trim()}:{}),...(scheduled.value?{scheduledAt:scheduled.value}:{})}});if(!data.preview?.id)throw new Error('Não foi possível conferir a prévia.');preview=data.preview;review.replaceChildren(el('h3',{},'Confira antes de colocar na fila'),el('dl',{class:'comm-facts'},fact('Destinatário',preview.tenantName),fact('WhatsApp',preview.recipientMasked),fact('Envio',preview.scheduledAt?date(preview.scheduledAt):'Manual, após confirmação na fila')),el('p',{class:'comm-message-preview'},preview.body),el('p',{class:'comm-notice'},preview.scheduledAt?'Adicionar à fila autoriza o envio automático no horário acima, pelo WhatsApp conectado.':'Continuar registra a mensagem na fila. Use Enviar agora na fila quando desejar enviá-la.'));step=1;paint();}
          else{await api('/admin/communications/queue',{method:'POST',data:{previewId:preview.id,confirm:true}});terminal=true;review.replaceChildren(el('h3',{},'Mensagem adicionada à fila.'),el('p',{},'Acompanhe o envio e seu resultado em Fila e histórico.'));paint();toast('Mensagem na fila.');await load();}
        }catch(error){failure.textContent=error.message;failure.hidden=false;}
        finally{pending=false;submit.disabled=false;cancel.disabled=false;back.disabled=false;}
      });choices();if(initial.inviteId&&[...invite.querySelectorAll('option')].some(option=>option.value===initial.inviteId)){invite.value=initial.inviteId;inviteUrl.value=initial.registrationUrl||retainedLinks.get(initial.inviteId)||'';}paint();dialog.open('Preparar mensagem',form,'WHATSAPP · PRÉVIA DO ENVIO');
    }
    root.dispose=()=>{disposed=true;detailTicket++;clearTimeout(pollTimer);retainedLinks.clear();};
    panel.append(el('div',{class:'comm-loading',role:'status'},'Carregando cadastros e mensagens…'));load();return root;
  }
  window.PiriturCommunications=Object.freeze({create});
})();
