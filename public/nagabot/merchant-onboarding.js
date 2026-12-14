(() => {
 'use strict';
 const el=(tag,attrs={},...children)=>{const n=document.createElement(tag);for(const[k,v]of Object.entries(attrs)){if(k.startsWith('on'))n.addEventListener(k.slice(2).toLowerCase(),v);else if(k==='class')n.className=v;else if(k in n)n[k]=v;else n.setAttribute(k,String(v));}for(const c of children.flat())if(c!==null&&c!==undefined)n.append(c instanceof Node?c:document.createTextNode(String(c)));return n;};
 const button=(label,action,primary=false)=>el('button',{type:'button',class:'button '+(primary?'primary':'secondary'),onClick:action},label);
 const labels={businessName:'Nome',category:'Categoria',personType:'Cadastro',address:'Endereço',publicPhone:'Telefone público',channels:'Canais oficiais',hours:'Horários',offerings:'Serviços e produtos',highlights:'Diferenciais',rules:'Regras'};
 window.PiriturMerchantOnboarding={async open({prospect,api,dialog,toast,isCurrent=()=>true}){
  const path='/admin/crm/prospects/'+encodeURIComponent(prospect.id)+'/onboarding',root=el('div',{class:'stack merchant-onboarding'}),issue=el('p',{class:'form-error',role:'alert',hidden:true}),content=el('div',{class:'stack'});let row=null,pending=false;
  root.append(content,issue);dialog.open('Atendimento comercial com a PirIA',root,prospect.name);
  const perform=async(action)=>{if(pending||!isCurrent())return;pending=true;issue.textContent='';issue.hidden=true;try{await action();}catch(error){if(isCurrent()){issue.textContent=error.message||'Não foi possível concluir.';issue.hidden=false;}}finally{pending=false;}};
  const refresh=async()=>{const data=await api(path);if(!isCurrent())return;row=data.onboarding;draw();};
  function draw(){
   content.replaceChildren(el('p',{},'Responsável: '+(prospect.contactName||'Não informado')+' · WhatsApp: '+(prospect.phone||'Não informado')));
   if(!row||['declined','paused'].includes(row.status)){
    const consent=el('input',{type:'checkbox'}),prepare=button(row?.status==='paused'?'Retomar atendimento':'Preparar atendimento',()=>perform(async()=>{if(!consent.checked)throw Error('Confirme o número do responsável.');const saved=await api(path,{method:'POST',data:{expectedRevision:row?.revision||'',confirmContact:true}});row=saved.onboarding;draw();}),true);
    content.append(el('p',{},'A PirIA se apresenta, explica o teste e coleta os dados por etapas. As respostas e fotos ficam para revisão antes de publicar ou iniciar os 15 dias.'),el('label',{class:'checkbox-field'},consent,'Este é o número informado pelo responsável para este contato.'),prepare);return;
   }
   content.append(el('p',{class:'notice'},row.statusLabel+(row.status==='collecting'?' · etapa '+(row.step+1)+' de '+row.totalSteps:'')),el('dl',{class:'crm-contact-facts'},Object.entries(row.answers||{}).map(([key,value])=>el('div',{},el('dt',{},labels[key]||key),el('dd',{},value)))));
   if(row.photos?.length)content.append(el('div',{class:'merchant-photo-grid'},row.photos.map(photo=>{const source='/api/nagabot'+path+'/photos/'+encodeURIComponent(photo.id);return el('figure',{},el('img',{src:window.PiriturPanelPaths?.api(source)||source,alt:photo.caption,loading:'lazy'}),el('figcaption',{},photo.caption));})));
   const actions=el('div',{class:'dialog-actions'},button('Atualizar',()=>perform(refresh)));
   if(row.status==='invited')actions.append(button('Conferir convite',()=>perform(async()=>{
    const result=await api(path+'/preview',{method:'POST',data:{expectedRevision:row.revision}}),preview=result.preview;
    content.replaceChildren(el('p',{},'Destinatário: '+preview.recipientMasked),el('pre',{class:'merchant-message-preview'},preview.body),el('p',{class:'field-note'},'Ao enviar, a PirIA aguardará a resposta do responsável para começar o cadastro.'),button('Enviar convite pelo WhatsApp',()=>perform(async()=>{const queued=await api('/admin/communications/queue',{method:'POST',data:{previewId:preview.id,confirm:true}});await api('/admin/communications/queue/'+encodeURIComponent(queued.message.id)+'/send',{method:'POST',data:{confirm:true}});toast('Convite encaminhado. Acompanhe a entrega em Comunicação.');await refresh();}),true),button('Voltar',()=>draw()));
   }),true));
   if(['review','provisioning'].includes(row.status))actions.append(button(row.status==='review'?'Aprovar e criar rascunho do cliente':'Retomar criação do rascunho',()=>perform(async()=>{await api(path+'/approve',{method:'POST',data:{expectedRevision:row.revision,confirm:true}});toast('Rascunho criado. Revise em Clientes antes de publicar e iniciar o teste.');await refresh();}),true));
   if(['invited','collecting','review'].includes(row.status))actions.append(button('Pausar atendimento',()=>perform(async()=>{await api(path+'/pause',{method:'POST',data:{expectedRevision:row.revision}});await refresh();})));
   content.append(actions,el('p',{class:'field-note'},row.status==='approved'?'O cliente foi criado como rascunho. Em Clientes, confira o perfil e as fotos, publique e inicie o teste de 15 dias. Nenhuma assinatura, cobrança ou integração foi ativada.':'O responsável pode responder sobre valores e funcionamento sem perder a etapa atual. PARAR encerra o contato comercial.'));
  }
  await perform(refresh);
 }};
})();
