(() => {
  'use strict';
  const mount = document.getElementById('registration-root');
  if (!mount) return;
  const resizeViewport=()=>document.documentElement.style.setProperty('--registration-vh',(window.visualViewport?.height||window.innerHeight)+'px');
  resizeViewport();window.addEventListener('resize',resizeViewport);window.visualViewport?.addEventListener('resize',resizeViewport);
  const endpoint = document.body.dataset.registrationApi || '/api/piria/registration';
  const token = new URLSearchParams(location.hash.slice(1)).get('convite') || '';
  const categories = [['hospedagem', 'Pousadas e hotéis'], ['gastronomia', 'Restaurantes e cafés'], ['passeios', 'Passeios e natureza'], ['compras', 'Compras e artesanato'], ['servicos', 'Serviços']];
  const states = ['AC','AL','AP','AM','BA','CE','DF','ES','GO','MA','MT','MS','MG','PA','PB','PR','PE','PI','RJ','RN','RS','RO','RR','SC','SP','SE','TO'];
  const money = cents => new Intl.NumberFormat('pt-BR', {style:'currency',currency:'BRL'}).format(cents / 100);
  const el = (tag, attrs = {}, ...children) => {
    const node = document.createElement(tag);
    for (const [key,value] of Object.entries(attrs)) {
      if (key.startsWith('on') && typeof value === 'function') node.addEventListener(key.slice(2).toLowerCase(), value);
      else if (key === 'class') node.className = value;
      else if (value !== undefined && value !== null && value !== false) { if (key in node && !key.startsWith('aria-')) node[key] = value; else node.setAttribute(key,value === true ? '' : String(value)); }
    }
    for (const child of children.flat(Infinity)) if (child !== null && child !== undefined && child !== false) node.append(child instanceof Node ? child : document.createTextNode(String(child)));
    return node;
  };
  async function request(method = 'GET', data) {
    let response;
    try { response = await fetch(endpoint, {method,cache:'no-store',credentials:'omit',redirect:'error',referrerPolicy:'no-referrer',headers:{Accept:'application/json','X-Registration-Token':token,...(data ? {'Content-Type':'application/json'} : {})},...(data ? {body:JSON.stringify(data)} : {}),signal:AbortSignal.timeout(20000)}); }
    catch { throw new Error('Não conseguimos conectar agora. Seus dados continuam nesta tela. Confira a conexão e tente novamente.'); }
    let value; try { value = await response.json(); } catch { throw new Error('Não recebemos uma resposta válida. Tente novamente em instantes.'); }
    if (!response.ok) throw Object.assign(new Error(typeof value?.error === 'string' ? value.error : 'Não foi possível concluir. Tente novamente.'), {status:response.status,code:value?.code});
    return value;
  }
  function result(title, message, warning = false, retry = false) {
    mount.replaceChildren(el('section',{class:'registration-card registration-result'},el('span',{class:'registration-result-symbol'+(warning?' warning':''),'aria-hidden':'true'},warning?'!':'✓'),el('h1',{tabIndex:-1},title),el('p',{},message),retry ? el('button',{type:'button',class:'registration-button primary',onClick:load},'Tentar novamente') : el('a',{href:'https://piritur.com.br/',class:'registration-button primary'},'Conhecer o PiriTur')));
    mount.querySelector('h1')?.focus({preventScroll:true});
  }
  function showStatus(invitation) {
    if (invitation?.status === 'submitted') { result('Recebemos seu cadastro.', 'A equipe do PiriTur vai conferir as informações e entrar em contato para os próximos passos. Nenhuma cobrança foi gerada.'); return true; }
    if (invitation?.status === 'approved') { result('Seu espaço está preparado.', 'O link para definir sua senha chega pelo WhatsApp confirmado. A apresentação da empresa passa pela revisão da equipe antes de aparecer no PiriTur. Nenhuma cobrança foi gerada.'); return true; }
    if (['revoked','expired'].includes(invitation?.status)) { result('Este convite não está mais disponível.', 'Peça à equipe do PiriTur um novo link para continuar seu cadastro.',true); return true; }
    return false;
  }
  function wizard(invitation, policy = {}, verificationRequired = false) {
    let current = 0, busy = false;
    const PHONE=4,FISCAL=6,REVIEW=9;
    const controls = {};
    const input = (name, attrs = {}) => controls[name] = el('input',{name,required:true,maxLength:120,...attrs});
    const field = (label, control, note) => el('label',{class:'registration-field'},label,control,note ? el('small',{},note) : null);
    let verifiedPhone='',verifiedUntil=0,resendAt=0,codeBusy=false;
    const code=el('input',{name:'whatsappCode',inputMode:'numeric',autoComplete:'one-time-code',maxLength:6,pattern:'[0-9]{6}',placeholder:'Código de 6 números','aria-label':'Código de confirmação do WhatsApp'});
    const codeStatus=el('p',{class:'registration-policy',role:'status','aria-live':'polite'});
    const sendCode=el('button',{type:'button',class:'registration-button'},'Receber código no WhatsApp');
    const verifyCode=el('button',{type:'button',class:'registration-button primary'},'Confirmar número');
    const phoneCheck=el('div',{class:'registration-phone-check',hidden:!verificationRequired},sendCode,el('div',{class:'registration-code-entry',hidden:true},code,verifyCode),codeStatus);
    const select = (name, options) => controls[name] = el('select',{name,required:true},el('option',{value:''},'Selecione'),options.map(([value,label])=>el('option',{value},label)));
    const businessName = input('businessName',{maxLength:160,value:invitation.businessName || '',autoComplete:'organization',placeholder:'Como seu negócio é conhecido'});
    const category = select('businessCategory',categories);
    const help=el('span',{'aria-live':'polite'});
    const publicDetails={
      hospedagem:'Inclua tipos de quarto, capacidade, camas, café, horários e regras para crianças e pets.',
      gastronomia:'Conte sobre o cardápio, faixa de preços, horários e opções para restrições alimentares.',
      passeios:'Descreva duração, acesso, dificuldade, valores de referência e necessidade de reserva.',
      compras:'Descreva as peças, os materiais, a produção local, encomendas e horários.',
      servicos:'Informe serviços, região de atendimento, horários e como marcar ou pedir orçamento.'
    };
    const detailHint=()=>{help.textContent=(publicDetails[category.value]||'Conte o que seu negócio oferece.')+' Use apenas informações públicas.';};
    category.addEventListener('change',detailHint);
    detailHint();
    const summary = controls.summary = el('textarea',{name:'summary',maxLength:2400,rows:4,placeholder:'O que seu negócio oferece?'});
    const contactName = input('contactName',{maxLength:120,autoComplete:'name',placeholder:'Seu nome completo'});
    const email = input('email',{type:'email',maxLength:80,autoComplete:'email',placeholder:'voce@exemplo.com.br'});
    const phone = input('phone',{type:'tel',maxLength:25,autoComplete:'tel',inputMode:'tel',placeholder:'DDD + número'});
    const pf = controls.personTypePf = el('input',{type:'radio',name:'personType',value:'pf',required:true});
    const pj = controls.personTypePj = el('input',{type:'radio',name:'personType',value:'pj',checked:true,required:true});
    const personTypes = el('fieldset',{class:'registration-types'},el('legend',{},'Tipo de cadastro'),el('div',{class:'registration-type-cards'},el('label',{class:'registration-type'},pj,el('span',{},el('strong',{},'Pessoa jurídica'),el('small',{},'Com CNPJ'))),el('label',{class:'registration-type'},pf,el('span',{},el('strong',{},'Pessoa física'),el('small',{},'Com CPF')))));
    const legalName = input('legalName',{maxLength:80,autoComplete:'organization'});
    const document = input('document',{maxLength:24,autoComplete:'off',placeholder:'CNPJ',spellcheck:false});
    const zipcode = input('zipcode',{maxLength:9,minLength:8,autoComplete:'postal-code',inputMode:'numeric',pattern:'[0-9]{5}-?[0-9]{3}',placeholder:'00000-000'});
    const street = input('street',{maxLength:100,autoComplete:'address-line1',placeholder:'Rua, avenida…'});
    const number = input('number',{maxLength:10,placeholder:'Número ou S/N'});
    const district = input('district',{maxLength:80,placeholder:'Bairro'});
    const city = input('city',{maxLength:80,autoComplete:'address-level2',value:'Pirenópolis'});
    const state = select('state',states.map(value=>[value,value])); state.value = 'GO';
    const complement = input('complement',{maxLength:50,required:false,autoComplete:'address-line2',placeholder:'Sala, loja…'});
    const website = input('website',{type:'url',maxLength:300,required:false,placeholder:'https://…',autoComplete:'url'});
    const instagram = input('instagram',{maxLength:120,required:false,placeholder:'@seunegocio ou link do perfil'});
    const privacy = controls.acceptedPrivacy = el('input',{type:'checkbox',required:true,name:'acceptedPrivacy'});
    const review = el('dl',{class:'registration-review'});
    const privacyLabel = el('label',{class:'registration-privacy'},privacy,el('span',{},'Autorizo o uso destes dados para conferir o cadastro, entrar em contato e administrar nossa relação comercial. Dados fiscais e de cobrança não serão publicados.'));
    const stepNames = ['Negócio','Apresentação','Canais','Responsável','WhatsApp','Tipo de cadastro','Dados fiscais','Endereço','Localidade','Conferir'];
    const headings = ['Como seu negócio é conhecido?','Conte um pouco sobre ele.','Onde podemos conhecer mais?','Quem cuida do negócio?','Confirme seu WhatsApp.','Como você vai se cadastrar?','Vamos conferir o cadastro.','Onde fica seu endereço?','Só mais alguns detalhes.','Tudo pronto para enviar?'];
    const descriptions = ['Comece pelo nome e pela categoria.','Uma apresentação breve ajuda a equipe a conhecer seu negócio.','Estes canais são opcionais. Você pode completar depois.','Este contato será usado para cuidar do seu cadastro.','O código e seu acesso chegam neste número.','Escolha a opção do responsável ou da empresa.','Os dados fiscais ficam privados.','Use o endereço de cobrança do responsável ou da empresa.','Confira a cidade e o bairro do endereço informado.','Abra um resumo para conferir ou editar.'];
    const progress = el('ol',{class:'registration-progress','aria-label':'Etapas do cadastro'});
    const title = el('h1',{},'Vamos apresentar seu negócio.');
    const lead = el('p',{class:'registration-lead'},'Preencha no seu ritmo. A equipe confere tudo antes dos próximos passos.');
    const error = el('p',{class:'registration-error',hidden:true,role:'alert'});
    const policyNote = el('p',{class:'registration-policy'});
    const panels = [
      el('section',{class:'registration-step'},field('Nome do negócio',businessName),field('O que você oferece?',category)),
      el('section',{class:'registration-step'},field('Apresentação breve (opcional)',summary,help)),
      el('section',{class:'registration-step'},field('Site (opcional)',website),field('Instagram (opcional)',instagram)),
      el('section',{class:'registration-step'},field('Nome do responsável',contactName),field('E-mail',email)),
      el('section',{class:'registration-step'},field('WhatsApp com DDD',phone,'Este contato não será publicado sem autorização.'),phoneCheck),
      el('section',{class:'registration-step'},personTypes,policyNote),
      el('section',{class:'registration-step'},field('Razão social ou nome completo',legalName),field('CPF ou CNPJ',document)),
      el('section',{class:'registration-step'},field('Rua ou avenida',street),el('div',{class:'registration-grid'},field('Número',number),field('CEP de cobrança',zipcode))),
      el('section',{class:'registration-step'},field('Bairro',district),el('div',{class:'registration-grid'},field('Cidade',city),field('Estado',state)),field('Complemento (opcional)',complement)),
      el('section',{class:'registration-step'},review,privacyLabel,el('p',{class:'registration-policy'},'O envio não contrata um plano nem gera cobrança.')),
    ];
    const back = el('button',{type:'button',class:'registration-button',onClick:()=>show(current-1)},'Voltar');
    const next = el('button',{type:'submit',class:'registration-button primary'},'Continuar');
    const counter = el('p',{class:'registration-step-count'});
    title.tabIndex=-1;
    const stage=el('div',{class:'registration-stage'},...panels,error);
    const form = el('form',{noValidate:true},stage,el('div',{class:'registration-actions'},back,next));
    const card = el('section',{class:'registration-card registration-wizard'},el('div',{class:'registration-topline'},el('p',{class:'registration-kicker'},'SEU NEGÓCIO NO PIRITUR'),counter),progress,title,lead,form);
    const person = () => pf.checked ? 'pf':'pj';
    function price() {
      const cents = person() === 'pf' ? policy.personAmountCents : policy.generalAmountCents;
      policyNote.textContent = Number.isSafeInteger(cents) ? `Proposta inicial: ${money(cents)}/mês nos primeiros ${policy.introductoryMonths || 12} meses. Condições conferidas com a equipe antes da adesão.` : 'As condições de participação serão conferidas com a equipe.';
      document.placeholder = person()==='pf' ? '000.000.000-00' : '00.000.000/0000-00';
      document.inputMode = person()==='pf' ? 'numeric' : 'text';
    }
    const payload = () => ({businessName:businessName.value.trim(),personType:person(),legalName:legalName.value.trim(),document:document.value.trim(),contactName:contactName.value.trim(),email:email.value.trim(),phone:phone.value.trim(),billingAddress:{street:street.value.trim(),number:number.value.trim(),district:district.value.trim(),city:city.value.trim(),state:state.value,zipcode:zipcode.value.trim(),complement:complement.value.trim()},businessCategory:category.value,summary:summary.value.trim(),website:website.value.trim(),instagram:instagram.value.trim().replace(/^@([A-Za-z0-9._]{1,30})$/,'https://www.instagram.com/$1/'),acceptedPrivacy:privacy.checked});
    function drawReview() {
      const data = payload(), doc = data.document.replace(/\s/g,'');
      review.replaceChildren(...[['Seu negócio',`${data.businessName}\n${categories.find(([key])=>key===data.businessCategory)?.[1] || ''}`,0],['Responsável',`${data.contactName}\n${data.email}\n${data.phone}`,3],['Dados fiscais',`${data.legalName}\n${data.personType.toUpperCase()} · documento terminado em ${doc.slice(-2)}`,FISCAL],['Endereço',`${data.billingAddress.street}, ${data.billingAddress.number}\n${data.billingAddress.district} · ${data.billingAddress.city}/${data.billingAddress.state}\nCEP ${data.billingAddress.zipcode}${data.billingAddress.complement?' · '+data.billingAddress.complement:''}`,7]].map(([label,value,step])=>el('div',{class:'registration-review-row'},el('details',{},el('summary',{},label),el('p',{},value)),el('button',{type:'button',class:'registration-edit',onClick:()=>show(step),'aria-label':'Editar '+label},'Editar'))));
      review.querySelectorAll('details').forEach(detail=>detail.addEventListener('toggle',()=>{if(detail.open)review.querySelectorAll('details').forEach(other=>{if(other!==detail)other.open=false;});}));
    }
    function show(step) {
      if (busy || step<0 || step>=panels.length) return;
      current=step; error.hidden=true;
      panels.forEach((panel,index)=>{panel.hidden=index!==current;panel.querySelectorAll('input,select,textarea').forEach(control=>control.disabled=index!==current);});
      progress.replaceChildren(...stepNames.map((name,index)=>el('li',{class:index===current?'active':index<current?'complete':'','aria-label':`${index+1}. ${name}`,title:name,...(index===current?{'aria-current':'step'}:{})})));
      back.hidden=current===0; next.textContent=current===panels.length-1?'Enviar cadastro':'Continuar';
      title.textContent=headings[current];lead.textContent=descriptions[current];counter.textContent=`${current+1} de ${panels.length} · ${stepNames[current]}`;
      next.hidden=current===PHONE&&verificationRequired&&(verifiedPhone!==phone.value.replace(/\D/g,'')||Date.now()>=verifiedUntil);
      if(current===1||current===2)next.textContent='Continuar';
      if(current===REVIEW) drawReview();
      stage.scrollTop=0;title.focus({preventScroll:true});
    }
    function validate() {
      for (const control of panels[current].querySelectorAll('input,select,textarea')) if (!control.checkValidity()) { control.reportValidity(); return false; }
      if(current===PHONE && !/^(?:55)?\d{10,11}$/.test(phone.value.replace(/\D/g,''))) { phone.setCustomValidity('Informe um WhatsApp válido com DDD.');phone.reportValidity();return false; }
      if(current===PHONE && verificationRequired && (verifiedPhone!==phone.value.replace(/\D/g,'')||Date.now()>=verifiedUntil)){codeStatus.textContent='Confirme o WhatsApp com o código para continuar.';sendCode.focus({preventScroll:true});return false;}
      if(current===panels.length-1&&verificationRequired&&Date.now()>=verifiedUntil){show(PHONE);sendCode.hidden=false;phoneCheck.querySelector('.registration-code-entry').hidden=true;codeStatus.textContent='Sua confirmação expirou. Peça um novo código para continuar; os outros dados foram preservados.';return false;}
      if(current===FISCAL) {
        const raw=document.value.replace(/[.\-/\s]/g,'').toUpperCase();
        if(!(person()==='pf'?/^\d{11}$/:/^[A-Z\d]{12}\d{2}$/).test(raw)) { document.setCustomValidity('Confira o CPF ou CNPJ informado.');document.reportValidity();return false; }
      }
      return true;
    }
    phone.addEventListener('input',()=>{phone.setCustomValidity('');verifiedPhone='';verifiedUntil=0;code.value='';sendCode.hidden=false;next.hidden=verificationRequired;codeStatus.textContent='Confirme este número antes de continuar.';});document.addEventListener('input',()=>document.setCustomValidity(''));
    sendCode.addEventListener('click',async()=>{
      if(codeBusy||Date.now()<resendAt)return;
      if(!/^(?:55)?\d{10,11}$/.test(phone.value.replace(/\D/g,''))){phone.setCustomValidity('Informe um WhatsApp válido com DDD.');phone.reportValidity();return;}
      codeBusy=true;sendCode.disabled=true;verifiedPhone='';verifiedUntil=0;codeStatus.textContent='Enviando código…';
      try{const response=await request('POST',{action:'request_code',phone:phone.value});if(response.verification?.status!=='sent')throw new Error('Não confirmamos o envio. Tente novamente em instantes.');resendAt=Date.parse(response.verification.resendAt);phoneCheck.querySelector('.registration-code-entry').hidden=false;codeStatus.textContent='Código enviado para '+response.verification.phoneMasked+'. Ele vale por 10 minutos.';code.focus();}
      catch(error){codeStatus.textContent=error.message;resendAt=Math.max(resendAt,Date.now()+(error.code==='REGISTRATION_PHONE_SEND_LIMIT'?3600000:60000));}
      finally{codeBusy=false;countdown();}
    });
    function countdown(){const remaining=Math.max(0,Math.ceil((resendAt-Date.now())/1000));sendCode.disabled=codeBusy||remaining>0;sendCode.textContent=remaining?'Pedir outro código em '+(remaining>60?Math.ceil(remaining/60)+' min':remaining+'s'):'Receber novo código';if(remaining)setTimeout(()=>{if(phoneCheck.isConnected)countdown();},1000);}
    verifyCode.addEventListener('click',async()=>{
      if(codeBusy||!/^\d{6}$/.test(code.value)){codeStatus.textContent='Digite os seis números recebidos.';return;}
      codeBusy=true;verifyCode.disabled=true;
      try{const number=phone.value.replace(/\D/g,''),response=await request('POST',{action:'verify_code',phone:phone.value,code:code.value});if(response.verification?.status!=='verified')throw new Error('Não confirmamos o número.');if(number!==phone.value.replace(/\D/g,''))throw new Error('O número mudou. Peça um código para o novo número.');verifiedPhone=number;verifiedUntil=Date.parse(response.verification.expiresAt);code.value='';codeStatus.textContent='WhatsApp confirmado. Você pode continuar.';phoneCheck.querySelector('.registration-code-entry').hidden=true;sendCode.hidden=true;next.hidden=false;next.focus({preventScroll:true});}
      catch(error){codeStatus.textContent=error.message;}finally{codeBusy=false;verifyCode.disabled=false;}
    });
    [pf,pj].forEach(control=>control.addEventListener('change',()=>{document.setCustomValidity('');price();}));
    form.addEventListener('submit',async event=>{
      event.preventDefault(); if(busy || !validate()) return;
      if(current<panels.length-1) {show(current+1);return;}
      busy=true; next.disabled=true;back.disabled=true;privacy.disabled=true;next.textContent='Enviando…';error.hidden=true;form.setAttribute('aria-busy','true');
      try {const response=await request('POST',payload());if(!response.received || !response.invitation) throw new Error('Não recebemos a confirmação. Confira a conexão e tente novamente.');showStatus(response.invitation);}
      catch(failure) {error.textContent=failure.message;error.hidden=false;error.scrollIntoView({block:'nearest'});}
      finally {busy=false;next.disabled=false;back.disabled=false;privacy.disabled=false;next.textContent='Enviar cadastro';form.setAttribute('aria-busy','false');}
    });
    mount.replaceChildren(card); price();show(0);
  }
  async function load() {
    if(!/^[A-Za-z0-9_-]{32,256}$/.test(token)) {result('Abra o link do seu convite.', 'Este cadastro precisa do link enviado pela equipe do PiriTur. Peça seu convite para continuar.',true);return;}
    try {const data=await request();if(!data.invitation || typeof data.invitation.businessName!=='string') throw new Error('Não foi possível carregar este convite.');if(!showStatus(data.invitation)) wizard(data.invitation,data.commercialPolicy,data.phoneVerificationRequired===true);}
    catch(failure) {result(failure.status===404?'Convite não encontrado.':'Não conseguimos abrir o cadastro.',failure.status===404?'Confira o link ou peça um novo convite à equipe do PiriTur.':failure.message,true,failure.status!==404);}
  }
  load();
})();
