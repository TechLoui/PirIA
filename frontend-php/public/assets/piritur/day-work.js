(() => {
 'use strict';
 const $=id=>document.getElementById(id),roles={limpeza:'Limpeza',camareira:'Camareira / arrumação',cozinha:'Cozinha',garcom:'Garçom / atendimento',recepcao:'Recepção',jardinagem:'Jardinagem',manutencao:'Manutenção',eventos:'Apoio a eventos',gerais:'Serviços gerais'},areas={centro:'Centro',urbana:'Outros bairros',rural:'Zona rural'};
 let loading=false,limit=12;
 const vacancies=new Map();
 const el=(tag,attrs={},...children)=>{const n=document.createElement(tag);for(const[k,v]of Object.entries(attrs))n.setAttribute(k,v);for(const c of children)n.append(c instanceof Node?c:document.createTextNode(c));return n;};
 const verify=$('dw-verify');
 window.addEventListener('hashchange',()=>{if(/^#validar=[\w-]{43}$/.test(location.hash))location.reload();});
 const token=location.hash.match(/^#validar=([\w-]{43})$/)?.[1];
 if(token){
   history.replaceState(null,'',location.pathname);
   verify.showModal();
   const input=$('dw-doc'),form=$('dw-proof'),feedback=$('dw-feedback'),back=$('dw-return');
   $('dw-type').addEventListener('change',()=>{input.inputMode=$('dw-type').value==='pf'?'numeric':'text';input.value='';});
   $('dw-close').addEventListener('click',()=>verify.close());
   verify.addEventListener('close',()=>form.reset());
   form.addEventListener('submit',async e=>{
     e.preventDefault();
     const submit=form.querySelector('button');
     if(submit.disabled)return;
     submit.disabled=true;feedback.textContent='Conferindo…';
     try{
       const response=await fetch('/diarias/api.php',{method:'POST',redirect:'error',credentials:'omit',
         headers:{'Content-Type':'application/json'},body:JSON.stringify({token,document:input.value,personType:$('dw-type').value,confirmed:true})});
       const data=await response.json();
       if(!response.ok||!/^[a-f0-9]{20}$/.test(data.code||''))throw Error(data.error||'Confira os dados.');
       form.reset(); form.hidden=true;
       feedback.textContent='Para concluir, envie a mensagem pronta no mesmo WhatsApp em que iniciou o cadastro.';
       back.href='https://wa.me/556292188519?text='+encodeURIComponent('VALIDAR '+data.code);
       back.hidden=false;back.focus();
     }catch(err){feedback.textContent=err.message||'Não consegui conferir agora. Tente novamente.';submit.disabled=false;}
   });
 }
 function render(){
   const partner=$('dw-partner').value,role=$('dw-role').value,area=$('dw-area').value;
   const filtered=[...vacancies.values()].filter(j=>(!role||j.role===role)&&(!area||j.area===area)&&(!partner||(j.tenantId||j.businessName)===partner))
      .sort((a,b)=>(a.date+a.startTime).localeCompare(b.date+b.startTime));
   $('dw-jobs').replaceChildren();
   for(const job of filtered.slice(0,limit)){
    const a=el('article',{class:'dw-job'},el('div',{class:'dw-job-top'},el('span',{class:'dw-eyebrow'},job.businessName),el('span',{class:'dw-badge'},job.remaining+(job.remaining===1?' vaga':' vagas'))),el('h3',{},roles[job.role]),el('p',{class:'dw-price'},(job.amountCents/100).toLocaleString('pt-BR',{style:'currency',currency:'BRL'}),el('small',{},' por pessoa')),el('p',{class:'dw-date'},job.date.split('-').reverse().join('/')+' · '+job.startTime+'–'+job.endTime),el('p',{},[...new Set([areas[job.area],job.location])].filter(Boolean).join(' · ')),el('p',{class:'dw-description'},job.description),el('small',{},job.hasInterview?'Entrevista rápida com a PirIA':'Candidatura direta'),el('a',{class:'dw-button',href:'https://wa.me/556292188519?text='+encodeURIComponent('CANDIDATAR '+job.id)},'Candidatar-me pela PirIA ↗'));$('dw-jobs').append(a);
   }
   $('dw-more').hidden=filtered.length<=limit;
   $('dw-status').textContent=loading?'Consultando oportunidades…':filtered.length?
     filtered.length+(filtered.length===1?' oportunidade':' oportunidades')+'. Você confere os dados antes de enviar pelo WhatsApp.':
     vacancies.size?'Nenhuma vaga com esses filtros. Tente outra função ou região.':'Ainda não há vagas em aberto. Você já pode cadastrar seu perfil.';
 }
 async function load(){
   if(loading)return;
   loading=true;
   const seen=new Set(),partners=new Map();
   const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),30000);
   let cursor='';
   try{
     do{
       if(seen.has(cursor))throw Error();
       seen.add(cursor);
       const response=await fetch('/diarias/api.php'+(cursor?'?cursor='+encodeURIComponent(cursor):''),{credentials:'omit',signal:controller.signal,redirect:'error'});
       if(!response.ok)throw Error();
       const page=await response.json();
       for(const j of page.jobs){
         vacancies.set(j.id,j);
         partners.set(j.tenantId||j.businessName,j.businessName);
       }
       cursor=page.nextCursor;
       if(cursor)render();
     }while(cursor);
     loading=false;render();
   }catch{
     $('dw-status').textContent='Não foi possível carregar a lista completa. ';
     const retry=el('button',{type:'button'},'Tentar novamente');
     retry.addEventListener('click',()=>{vacancies.clear();render();void load();});
     $('dw-status').append(retry);
   }finally{
     const select=$('dw-partner'),selected=select.value;
     select.replaceChildren(new Option('Todos os parceiros',''));
     for(const [id,name] of [...partners].sort((a,b)=>a[1].localeCompare(b[1],'pt-BR')))select.add(new Option(name,id));
     if(partners.has(selected))select.value=selected;
     clearTimeout(timer);loading=false;
   }
 }
 const search=new URLSearchParams(location.search);
 for(const [key,items] of [['role',roles],['area',areas]]){
   const value=search.get(key);
   if(value&&Object.hasOwn(items,value))$('dw-'+key).value=value;
 }
 $('dw-filters').addEventListener('submit',e=>{e.preventDefault();limit=12;render();});
 $('dw-filters').addEventListener('change',()=>{limit=12;render();});
 $('dw-more').addEventListener('click',()=>{limit+=12;render();});
 void load();
})();
