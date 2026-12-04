(() => {
  'use strict';
  function el(tag,attrs={},...children){const node=document.createElement(tag);for(const [key,value]of Object.entries(attrs)){if(key==='class')node.className=value;else if(key.startsWith('on'))node.addEventListener(key.slice(2).toLowerCase(),value);else if(key in node)node[key]=value;else node.setAttribute(key,value);}for(const child of children.flat(Infinity))if(child!==null&&child!==undefined)node.append(typeof child==='string'||typeof child==='number'?document.createTextNode(String(child)):child);return node;}
  const button=(label,fn,primary=false)=>el('button',{type:'button',class:'button '+(primary?'primary':'secondary'),onClick:fn},label);
  const validRequest=item=>item&&typeof item.id==='string'&&/^[a-z0-9_-]{1,80}$/.test(item.id)&&typeof item.label==='string'&&['profile','media','ai','branding'].includes(item.action);
  const https=value=>{try{const parsed=new URL(value);return parsed.protocol==='https:'&&!parsed.username&&!parsed.password?parsed.href:'';}catch{return '';}};
  const reads=new Map();
  function read(api,path){if(reads.has(path))return reads.get(path);const request=Promise.resolve().then(()=>api(path)).finally(()=>reads.delete(path));reads.set(path,request);return request;}
  function create({api,tenantId,tenantName,canEdit=false,compact=false,isCurrent=()=>true,onAction=()=>{},dialog,toast=()=>{},onSaved=async()=>{}}){
    if(!canEdit||!tenantId)return null;
    let disposed=false,loading=false,model,ticket=0,expanded=!compact,showAll=false;
    const path='/tenants/'+encodeURIComponent(tenantId)+'/onboarding',root=el('section',{class:'client-onboarding'+(compact?' co-compact':''),hidden:true,'aria-label':'Complete o perfil do seu negócio'}),active=()=>!disposed&&isCurrent();
    async function load(){if(loading||!active())return;loading=true;const current=++ticket;try{const result=await read(api,path);if(!active()||current!==ticket)return;model=result;draw();}catch{if(active()&&current===ticket)root.hidden=true;}finally{loading=false;}}
    function draw(){
      const requests=Array.isArray(model?.requests)?model.requests.filter(validRequest).slice(0,20):[];root.hidden=!requests.length;if(!requests.length){root.replaceChildren();return;}
      const visible=compact&&!showAll?requests.slice(0,3):requests;
      const items=visible.map(item=>{
        const glyph=item.action==='branding'?'clients':item.action==='media'?'home':item.id==='official-channel'?'phone':'brain',primary=button(item.action==='branding'?'Enviar logo':item.action==='media'?'Enviar fotos':item.action==='ai'?'Explicar à PirIA':item.id==='official-channel'?'Informar canal':'Revisar informações',()=>{if(active())onAction(item);},true);
        const actions=el('div',{class:'co-item-actions'},primary);
        const hasChannel=https(model.profile?.website)||https(model.profile?.instagram);
        if(item.id==='review-information'||item.id==='official-channel'&&hasChannel)actions.append(button(item.id==='official-channel'?'Confirmar canal':'Confirmar revisão',()=>acknowledge(item)));
        return el('article',{class:'co-item'},el('div',{class:'co-item-title'},window.PiriturIcons?.create(glyph,'co-art')||null,el('div',{},el('h3',{},item.label.slice(0,160)),item.details?el('p',{},String(item.details).slice(0,350)):null)),actions);
      });
      const count=requests.length+' '+(requests.length===1?'pendência':'pendências');
      if(compact){const toggle=button(expanded?'Recolher':'Ver pendências',()=>{expanded=!expanded;if(!expanded)showAll=false;draw();});toggle.setAttribute('aria-expanded',String(expanded));const more=requests.length>visible.length?button('Ver mais '+(requests.length-visible.length)+' '+(requests.length-visible.length===1?'pendência':'pendências'),()=>{showAll=true;draw();}):null;root.replaceChildren(el('div',{class:'co-heading'},el('div',{},el('h2',{},'Complete seu perfil.'),el('p',{},count+' para apresentar melhor seu negócio.')),toggle),...(expanded?[el('div',{class:'co-items'},items),...(more?[el('div',{class:'co-more'},more)]:[])]:[]));}
      else root.replaceChildren(el('div',{class:'co-heading'},el('div',{},el('p',{class:'eyebrow'},'SEU NEGÓCIO NO PIRITUR'),el('h2',{},'Vamos completar seu perfil.'),el('p',{},'Envie suas fotos e confira as informações do negócio.')),el('span',{class:'co-count'},count)),el('div',{class:'co-items'},items));
    }
    function acknowledge(item){
      if(!active()||!dialog?.open||typeof model?.profileVersion!=='string')return;
      const current=++ticket,expectedVersion=model.profileVersion,isChannel=item.id==='official-channel',error=el('p',{class:'form-error',role:'alert',hidden:true});let pending=false;
      const confirm=button(isChannel?'Confirmar meu canal':'Confirmar revisão',async()=>{
        if(pending||!active()||current!==ticket||!body.isConnected)return;pending=true;confirm.disabled=true;cancel.disabled=true;error.hidden=true;
        try{const result=await api(path+'/'+encodeURIComponent(item.id)+'/ack',{method:'POST',data:{confirm:true,expectedVersion}});if(!active()||current!==ticket||!body.isConnected)return;model=result;dialog.close();draw();toast(isChannel?'Canal confirmado.':'Informações revisadas. Obrigado!');await onSaved();}
        catch(failure){if(active()&&current===ticket&&body.isConnected){error.textContent=failure.message||'Não foi possível confirmar.';error.hidden=false;}}
        finally{pending=false;confirm.disabled=false;cancel.disabled=false;}
      },true),cancel=button('Voltar',()=>{if(!pending){ticket++;dialog.close();}});
      const body=el('div',{class:'co-confirm'},el('p',{},isChannel?'Confirme que estes canais são oficiais da sua empresa.':'Você conferiu as informações pesquisadas, os contatos e as orientações da sua empresa?'),isChannel?el('dl',{class:'co-channels'},...['website','instagram'].filter(key=>https(model.profile?.[key])).map(key=>el('div',{},el('dt',{},key==='website'?'Site':'Instagram'),el('dd',{},model.profile[key])))):null,el('p',{class:'co-confirm-note'},isChannel?'Se houver algo errado, volte e use Informar canal para corrigir.':'Se precisar ajustar algo, volte e use Revisar informações.'),error,el('div',{class:'co-confirm-actions'},cancel,confirm));
      dialog.open(isChannel?'Este é o seu canal oficial?':'Tudo certo com as informações?',body,tenantName||'SEU ESTABELECIMENTO');
    }
    root.reload=load;root.dispose=()=>{disposed=true;ticket++;};queueMicrotask(load);return root;
  }
  window.PiriturClientOnboarding=Object.freeze({create});
})();
