(() => {
  'use strict';
  const labels = Object.freeze({summary:'Apresentação',address:'Endereço',phone:'Telefone',whatsapp:'WhatsApp',website:'Site',instagram:'Instagram',mapsUrl:'Localização',reservationUrl:'Link de reservas',serviceNotes:'Orientações de atendimento'});
  function el(tag,attrs={},...children){const node=document.createElement(tag);for(const [key,value]of Object.entries(attrs)){if(key==='class')node.className=value;else if(key.startsWith('on'))node.addEventListener(key.slice(2).toLowerCase(),value);else if(key in node)node[key]=value;else node.setAttribute(key,value);}for(const child of children.flat(Infinity))if(child!==null&&child!==undefined)node.append(typeof child==='string'||typeof child==='number'?document.createTextNode(String(child)):child);return node;}
  const button=(label,fn,primary=false)=>el('button',{type:'button',class:'button '+(primary?'primary':'secondary'),onClick:fn},label);
  const requestId=()=>crypto.randomUUID();
  function create({api,tenantId,tenantName,canEdit=false,isCurrent=()=>true,dialog,toast=()=>{},onSaved=async()=>{}}){
    if(!canEdit||!tenantId||!dialog?.open)return null;
    let disposed=false,ticket=0;
    const active=()=>!disposed&&isCurrent();
    const art=window.PiriturIcons?.create('brain','prai-art');
    const start=button('Atualizar informações com a IA',open,true);
    const card=el('section',{class:'card prai-card'},el('div',{class:'prai-card-copy'},art||null,el('div',{},el('p',{class:'eyebrow'},'ENSINE A PIRIA'),el('h2',{},'O que mudou no seu negócio?'),el('p',{},'Conte com suas palavras. Confira a proposta antes de salvar.'))),start);
    async function open(){
      if(!active())return;
      const current=++ticket,path='/tenants/'+encodeURIComponent(tenantId)+'/profile';
      let phase='instruction',pending=false,expectedVersion,preview,id=requestId();
      const instruction=el('textarea',{required:true,minLength:5,maxLength:2000,rows:5,placeholder:'Ex.: O café agora vai até as 10h. Não aceitamos pets. O Wi-Fi está incluído na diária.','aria-label':'Explique o que mudou'});
      const counter=el('span',{class:'prai-counter'},'0 / 2.000');
      const examples=el('div',{class:'prai-examples','aria-label':'Exemplos de atualização'},...['Horários','Políticas','Serviços e comodidades'].map(label=>el('span',{},label)));
      const introduction=el('div',{class:'prai-instruction'},el('h3',{},'Conte o que a assistente precisa saber.'),el('p',{},'Informe os dados novos e o que deve substituir. Use apenas informações da sua empresa.'),el('label',{class:'prai-field'},'O que você quer atualizar?',instruction,counter),examples,el('p',{class:'prai-note'},'A IA organiza sua instrução nos campos do perfil. Nada é alterado nesta primeira etapa.'));
      const review=el('div',{class:'prai-review',hidden:true}),progress=el('ol',{class:'prai-steps','aria-label':'Etapas da atualização'}),status=el('p',{class:'prai-status',role:'status'},'Carregando a versão atual do perfil…'),error=el('p',{class:'form-error',role:'alert',hidden:true});
      const cancel=button('Cancelar',()=>{if(!pending){ticket++;dialog.close();}}),back=button('Editar instrução',()=>{if(!pending){phase='instruction';preview=undefined;id=requestId();paint();}}),submit=el('button',{type:'submit',class:'button primary',disabled:true},'Preparar proposta');
      const form=el('form',{class:'prai-dialog',noValidate:true},progress,introduction,review,status,error,el('div',{class:'prai-actions'},cancel,el('div',{},back,submit)));
      const currentDialog=()=>active()&&current===ticket&&form.isConnected;
      function busy(value,message=''){pending=value;form.setAttribute('aria-busy',String(value));instruction.disabled=value;cancel.disabled=value;back.disabled=value;submit.disabled=value||expectedVersion===undefined;status.textContent=message;status.hidden=!message;}
      function paint(){const second=phase==='review';introduction.hidden=second;review.hidden=!second;back.hidden=!second;submit.textContent=second?'Confirmar e salvar':'Preparar proposta';error.hidden=true;status.hidden=true;progress.replaceChildren(...['Explique','Confira e salve'].map((label,index)=>el('li',{class:index===(second?1:0)?'current':index===0&&second?'complete':'',...(index===(second?1:0)?{'aria-current':'step'}:{})},el('span',{},index+1),label)));}
      instruction.addEventListener('input',()=>{counter.textContent=instruction.value.length.toLocaleString('pt-BR')+' / 2.000';id=requestId();});
      function proposal(value){
        const result=value?.preview;
        if(!result||typeof result.id!=='string'||!/^[A-Za-z0-9_-]{1,160}$/.test(result.id)||result.expectedVersion!==expectedVersion||!Array.isArray(result.changes)||!result.changes.length||result.changes.length>Object.keys(labels).length)throw new Error('Não foi possível conferir a proposta. Tente novamente.');
        const fields=new Set();
        for(const change of result.changes){if(!Object.hasOwn(labels,change.field)||fields.has(change.field)||typeof change.before!=='string'||typeof change.after!=='string'||change.before.length>16000||change.after.length>16000)throw new Error('A proposta contém um campo inválido. Tente novamente.');fields.add(change.field);}
        return result;
      }
      function drawReview(){
        review.replaceChildren(el('h3',{},'Confira a proposta da PirIA.'),el('p',{},'Só os campos abaixo serão alterados.'),el('div',{class:'prai-changes'},preview.changes.map(change=>el('article',{class:'prai-change'},el('h4',{},labels[change.field]),el('div',{class:'prai-diff'},el('div',{},el('span',{},'Atual'),el('p',{},change.before||'Ainda não informado')),el('div',{},el('span',{},'Proposta'),el('p',{},change.after||'Remover informação')))))),el('p',{class:'prai-note'},'Ao confirmar, o perfil atualizado será usado nos próximos atendimentos da sua assistente. Mudanças na vitrine pública seguem a revisão do PiriTur.'));
      }
      form.addEventListener('submit',async event=>{
        event.preventDefault();if(pending||!currentDialog()||expectedVersion===undefined)return;
        error.hidden=true;
        if(phase==='instruction'&&(!instruction.checkValidity()||instruction.value.trim().length<5)){instruction.reportValidity();if(instruction.value.trim().length<5){error.textContent='Explique a mudança em pelo menos 5 caracteres.';error.hidden=false;}return;}
        const applying=phase==='review';busy(true,applying?'Salvando as informações confirmadas…':'A PirIA está organizando sua proposta…');
        try{
          if(!applying){
            const result=await api(path+'/ai-revisions/preview',{method:'POST',data:{instruction:instruction.value.trim(),expectedVersion,requestId:id}});
            if(!currentDialog())return;preview=proposal(result);phase='review';drawReview();paint();
          }else{
            const result=await api(path+'/ai-revisions/'+encodeURIComponent(preview.id)+'/apply',{method:'POST',data:{expectedVersion,confirm:true}});
            if(!currentDialog())return;
            if(!result?.profile||typeof result.profile.version!=='string'||!result.profile.version||result.profile.version===expectedVersion)throw new Error('Não foi possível confirmar o salvamento. Atualize o perfil antes de tentar novamente.');
            ticket++;dialog.close();toast('Informações salvas. A PirIA usará o perfil atualizado nos próximos atendimentos.');await onSaved();
          }
        }catch(failure){if(currentDialog()){error.textContent=failure.message||'Não foi possível concluir. Tente novamente.';error.hidden=false;}}
        finally{if(currentDialog())busy(false);}
      });
      paint();status.hidden=false;dialog.open('Atualizar informações com a IA',form,tenantName||'SEU ESTABELECIMENTO');
      try{const value=await api(path);if(!currentDialog())return;if(value?.profile!==null&&typeof value?.profile?.version!=='string')throw new Error('Não foi possível carregar o perfil atual. Feche e tente novamente.');expectedVersion=value.profile?.version||'';busy(false);instruction.focus();}
      catch(failure){if(currentDialog()){error.textContent=failure.message||'Não foi possível carregar o perfil.';error.hidden=false;status.hidden=true;}}
    }
    card.open=open;card.dispose=()=>{disposed=true;ticket++;};return card;
  }
  window.PiriturProfileAI=Object.freeze({create});
})();
