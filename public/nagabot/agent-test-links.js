(()=>{'use strict';
 const el=(tag,attrs={},...children)=>{const n=document.createElement(tag);for(const[k,v]of Object.entries(attrs)){if(k.startsWith('on'))n.addEventListener(k.slice(2),v);else if(k==='class')n.className=v;else n.setAttribute(k,String(v));}for(const c of children.flat())if(c!==null&&c!==undefined)n.append(typeof c==='string'?document.createTextNode(c):c);return n;};
 window.PiriturAgentTestLinks={create({api,base,isCurrent=()=>true}){
  let disposed=false,busy=false,state=null;const active=()=>!disposed&&isCurrent(),content=el('div',{class:'tw-stack'}),error=el('p',{class:'tw-form-error',role:'alert'});
  const element=el('section',{class:'tw-card tw-agent-test-links'},el('h2',{},'Página de teste do cliente'),el('p',{class:'tw-note'},'Compartilhe uma página com a logo da empresa e somente o chat do agente. O cliente testa sem entrar no painel, com fotos e as reservas disponíveis na integração.'),content,error);
  function draw(){
   content.replaceChildren();if(!state?.configured){content.append(el('p',{},'A página de teste aguarda a configuração do atendimento.'));return;}
   const link=state.link||{},days=el('select',{'aria-label':'Validade do link'},[1,7,15,30].map(d=>el('option',{value:d,...(d===15?{selected:'selected'}:{})},d===1?'1 dia':d+' dias')));
   if(link.status==='active'){
    const url=el('input',{type:'url',readonly:'readonly',value:link.url,'aria-label':'Link de teste do cliente'});url.value=link.url;
    const copy=el('button',{type:'button',class:'button ghost',onclick:async()=>{try{await navigator.clipboard.writeText(link.url);if(active())copy.textContent='Link copiado';}catch{url.focus();url.select();if(active())error.textContent='Selecione e copie o link exibido acima.';}}},'Copiar link');
    content.append(el('label',{class:'tw-field'},'Link exclusivo do estabelecimento',url),el('p',{class:'tw-footnote'},'Válido até '+new Intl.DateTimeFormat('pt-BR',{dateStyle:'short',timeStyle:'short'}).format(new Date(link.expiresAt))+'. Quem receber este link poderá testar o agente; compartilhe apenas com o cliente.'),el('div',{class:'tw-actions'},copy,el('a',{class:'button primary',href:link.url,target:'_blank',rel:'noopener noreferrer'},'Abrir página de teste')));
   }else content.append(el('p',{},link.status==='revoked'?'O link anterior foi desativado.':link.status==='expired'?'O link anterior expirou.':'Gere um link para apresentar o atendimento ao cliente.'));
   content.append(el('label',{class:'tw-field'},'Validade do novo link',days),el('p',{class:'tw-footnote'},'Renovar desativa o link anterior. Abrir a página não consome consultas; enviar mensagens usa o limite da empresa.'),el('div',{class:'tw-actions'},el('button',{type:'button',class:'button primary',onclick:()=>change('',{expectedVersion:link.version||'',expiresInDays:Number(days.value)})},link.status==='active'?'Renovar link':'Gerar link de teste'),link.status==='active'?el('button',{type:'button',class:'button ghost',onclick:()=>change('/revoke',{confirm:true,expectedVersion:link.version})},'Desativar link'):null));
  }
  async function change(suffix,data){if(busy||!active())return;busy=true;error.textContent='';content.querySelectorAll('button,select').forEach(n=>n.disabled=true);try{const value=await api(base+'/agent-test'+suffix,{method:'POST',data});if(active()){state=value;draw();}}catch(e){if(active())error.textContent=e.message;}finally{busy=false;if(active())content.querySelectorAll('button,select').forEach(n=>n.disabled=false);}}
  async function load(){content.textContent='Carregando o link de teste…';try{const value=await api(base+'/agent-test');if(active()){state=value;draw();}}catch(e){if(active()){content.replaceChildren(el('button',{type:'button',class:'button ghost',onclick:load},'Tentar novamente'));error.textContent=e.message;}}}
  load();return{element,dispose(){disposed=true;}};
 }};
})();
