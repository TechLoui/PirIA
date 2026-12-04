(() => {
  'use strict';
  const MAX_BYTES=8*1024*1024,FORMATS=['image/jpeg','image/png','image/webp'];
  function el(tag,attrs={},...children){const node=document.createElement(tag);for(const[key,value]of Object.entries(attrs)){if(key==='class')node.className=value;else if(key.startsWith('on'))node.addEventListener(key.slice(2).toLowerCase(),value);else if(key in node)node[key]=value;else node.setAttribute(key,value);}for(const child of children.flat(Infinity))if(child!==null&&child!==undefined)node.append(typeof child==='string'||typeof child==='number'?document.createTextNode(String(child)):child);return node;}
  const button=(label,fn,primary=false)=>el('button',{type:'button',class:'button '+(primary?'primary':'secondary'),onClick:fn},label);
  const initials=name=>String(name||'Estabelecimento').trim().split(/\s+/).slice(0,2).map(word=>word[0]||'').join('').toLocaleUpperCase('pt-BR');
  function imageUrl(value){
    if(typeof value!=='string'||value.length>4096)return '';
    const mapped=window.PiriturPanelPaths?.resource(value)||value;
    if(/^\/(?:painel\/)?api\/(?:nagabot\/tenants\/[A-Za-z0-9_-]+\/branding\/[A-Za-z0-9_-]+\/content|piria\/branding\/[A-Za-z0-9_-]+\/[A-Za-z0-9_-]+)(?:\?[A-Za-z0-9_=&%-]*)?$/.test(mapped))return mapped;
    try{const url=new URL(mapped);return url.protocol==='https:'&&!url.username&&!url.password&&!url.port&&url.hostname.includes('.')&&!/^[\d.]+$/.test(url.hostname)&&!/(?:^|\.)(?:local|localhost|internal|test|invalid)$/.test(url.hostname)?url.href:'';}catch{return '';}
  }
  function mark(tenant,{className='',loading='lazy'}={}){
    const name=tenant?.name||'Estabelecimento',logo=tenant?.branding?.logo,fallback=el('span',{class:'tb-monogram','aria-hidden':'true'},initials(name)),root=el('span',{class:'tb-mark '+(logo?.displayTone==='dark'?'tb-tone-dark ':'')+className,'aria-label':name},fallback),url=imageUrl(logo?.previewUrl||logo?.url);
    if(url){const image=el('img',{class:'tb-logo tb-loading',src:url,alt:'Logo de '+name,loading,decoding:'async'});image.addEventListener('load',()=>{fallback.hidden=true;image.className='tb-logo';image.hidden=false;});image.addEventListener('error',()=>{image.hidden=true;fallback.hidden=false;});root.append(image);}
    return root;
  }
  const base64=file=>new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>{const value=String(reader.result||'');if(!/^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(value)){reject(Error('Não foi possível ler a logo. Escolha o arquivo novamente.'));return;}resolve(value.slice(value.indexOf(',')+1));};reader.onerror=()=>reject(Error('Não foi possível ler a logo. Escolha o arquivo novamente.'));reader.readAsDataURL(file);});
  function create({api,tenant,canEdit=false,isCurrent=()=>true,dialog,toast=()=>{},onSaved=async()=>{}}){
    if(!tenant?.id)return null;
    let disposed=false,ticket=0,uploadPending=false,current={...tenant},release=()=>{};
    const active=()=>!disposed&&isCurrent(),path='/tenants/'+encodeURIComponent(tenant.id)+'/branding',card=el('section',{class:'card tenant-branding','aria-label':'Logo do estabelecimento'});
    function draw(){card.replaceChildren(el('div',{class:'tb-card-preview'},mark(current,{className:'tb-editor-mark',loading:'eager'})),el('div',{class:'tb-card-copy'},el('p',{class:'eyebrow'},'A SUA MARCA'),el('h2',{},'Logo do estabelecimento'),el('p',{},'Use a logo original da sua empresa, com suas cores e proporções.'),canEdit?button(current.branding?.logo?'Trocar logo':'Enviar logo',open,true):null));}
    async function open(){
      if(!active()||!canEdit||uploadPending||!dialog?.open)return;
      release();const currentTicket=++ticket;let phase=0,state,file=null,objectUrl='',sending=false,closed=false;
      const input=el('input',{type:'file',accept:FORMATS.join(','),class:'tb-file','aria-label':'Escolher a logo original'}),preview=el('img',{class:'tb-selected-logo',alt:'Prévia da logo selecionada',hidden:true}),filename=el('p',{class:'tb-file-info'},'PNG, JPEG ou WebP · até 8 MB'),choose=button('Escolher logo',()=>input.click()),tone=el('input',{type:'checkbox'}),attribution=el('input',{type:'text',required:true,maxLength:500,placeholder:'Ex.: Acervo do estabelecimento'}),rights=el('input',{type:'checkbox',required:true}),error=el('p',{class:'form-error',role:'alert',hidden:true}),status=el('p',{class:'tb-status',role:'status'},'Conferindo a versão atual da marca…'),progress=el('ol',{class:'tb-progress','aria-label':'Etapas do envio'});
      const uploadPreview=el('div',{class:'tb-upload-preview'},preview,input,choose),first=el('div',{class:'tb-step'},el('p',{},'Selecione o arquivo original. A logo será exibida inteira, sem recortar.'),uploadPreview,el('label',{class:'tb-tone-option'},tone,el('span',{},'Logo clara: usar fundo escuro')),filename);
      const second=el('div',{class:'tb-step',hidden:true},el('label',{class:'tb-field'},'Crédito da logo',attribution),el('label',{class:'tb-rights'},rights,el('span',{},'Tenho autorização para usar esta logo na apresentação do estabelecimento.')),el('p',{class:'tb-note'},'A logo identifica seu negócio no painel. Ela fica separada da galeria de fotos.'));
      const cancel=button('Cancelar',()=>{if(!sending){closed=true;ticket++;release();dialog.close();}}),back=button('Voltar',()=>{if(!sending){phase=0;paint();}}),submit=el('button',{type:'submit',class:'button primary',disabled:true},'Continuar');
      const form=el('form',{class:'tb-dialog',noValidate:true},el('div',{class:'tb-scroll'},progress,first,second,status,error),el('div',{class:'tb-actions'},cancel,el('div',{},back,submit)));
      for(const control of [input,choose,tone,attribution,rights])control.disabled=true;
      const inDialog=()=>active()&&currentTicket===ticket&&!closed&&form.isConnected;
      const revoke=()=>{if(objectUrl){URL.revokeObjectURL(objectUrl);objectUrl='';}};release=revoke;
      tone.addEventListener('change',()=>uploadPreview.className='tb-upload-preview'+(tone.checked?' tb-tone-dark':''));
      function paint(){first.hidden=phase!==0;second.hidden=phase!==1;back.hidden=phase===0;submit.textContent=phase===0?'Continuar':'Enviar logo';error.hidden=true;progress.replaceChildren(...['Sua logo','Autorização'].map((label,index)=>el('li',{class:index===phase?'current':'',...(index===phase?{'aria-current':'step'}:{})},el('span',{},index+1),label)));}
      function busy(value){sending=value;form.setAttribute('aria-busy',String(value));const readonly=value||!state?.storage?.configured;for(const control of [input,choose,tone,attribution,rights])control.disabled=readonly;for(const control of [cancel,back])control.disabled=value;submit.disabled=readonly;}
      input.addEventListener('change',()=>{
        if(sending||!inDialog()||!state?.storage?.configured)return;error.hidden=true;file=null;rights.checked=false;revoke();preview.hidden=true;const selected=input.files?.[0],limit=Math.min(MAX_BYTES,Number(state?.limits?.maxBytes)||MAX_BYTES);
        if(!selected)return;
        if(!FORMATS.includes(selected.type)||!Number.isFinite(selected.size)||selected.size<=0||selected.size>limit){error.textContent='Escolha uma logo PNG, JPEG ou WebP de até '+Math.floor(limit/1024/1024)+' MB.';error.hidden=false;return;}
        file=selected;objectUrl=URL.createObjectURL(file);preview.src=objectUrl;preview.hidden=false;filename.textContent=file.name;choose.textContent='Escolher outra logo';
      });
      form.addEventListener('submit',async event=>{
        event.preventDefault();if(sending||!inDialog()||!state?.storage?.configured)return;error.hidden=true;
        if(phase===0){if(!file){error.textContent='Escolha a logo original para continuar.';error.hidden=false;return;}phase=1;paint();return;}
        if(!file||attribution.value.trim().length<2||!rights.checked){error.textContent='Informe o crédito e confirme a autorização de uso.';error.hidden=false;return;}
        uploadPending=true;busy(true);status.textContent='Enviando a logo original…';status.hidden=false;
        try{
          const encoded=await base64(file);if(!inDialog())return;
          const result=await api(path,{method:'POST',data:{base64:encoded,mime:file.type,attribution:attribution.value.trim(),rightsConfirmed:true,displayTone:tone.checked?'dark':'light',expectedVersion:state.expectedVersion}});
          if(!active()||currentTicket!==ticket)return;
          if(!result?.branding?.logo||typeof result.branding.version!=='string'||result.branding.version===state.expectedVersion)throw Error('Não foi possível confirmar o envio. Confira a marca antes de tentar novamente.');
          current={...current,branding:result.branding};draw();revoke();if(inDialog()){closed=true;dialog.close();}toast('Logo do estabelecimento atualizada.');await onSaved(result.branding);
        }catch(failure){if(inDialog()){error.textContent=failure.message||'Não foi possível enviar. O arquivo continua selecionado.';error.hidden=false;}}
        finally{uploadPending=false;if(inDialog()){busy(false);status.hidden=true;}}
      });
      paint();dialog.open('Logo do estabelecimento',form,tenant.name);
      document.getElementById?.('editor-dialog')?.addEventListener('close',revoke,{once:true});
      try{const value=await api(path);if(!inDialog())return;if(typeof value?.expectedVersion!=='string'||typeof value.storage?.configured!=='boolean')throw Error('Não foi possível conferir a marca atual. Feche e tente novamente.');state=value;tone.checked=state.branding?.logo?.displayTone==='dark';uploadPreview.className='tb-upload-preview'+(tone.checked?' tb-tone-dark':'');status.hidden=true;if(!state.storage.configured){error.textContent=state.storage.reason||'O envio de logos ainda não está disponível.';error.hidden=false;}busy(false);}
      catch(failure){if(inDialog()){error.textContent=failure.message||'Não foi possível carregar a marca.';error.hidden=false;status.hidden=true;}}
    }
    card.open=open;card.dispose=()=>{disposed=true;ticket++;release();};draw();return card;
  }
  window.PiriturTenantBranding=Object.freeze({create,mark});
})();
