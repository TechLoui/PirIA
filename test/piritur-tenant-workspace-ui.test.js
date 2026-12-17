import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';

const source=readFileSync(new URL('../public/nagabot/tenant-workspace.js',import.meta.url),'utf8');
const settle=()=>new Promise(resolve=>setImmediate(resolve));
function harness(page,{admin=true,properties=true,mobile=false,preview=false}={}){
  class Node{
    constructor(tag=''){this.tagName=tag.toUpperCase();this.children=[];this.attributes=new Map();this.listeners=new Map();this.value='';this.checked=false;this.disabled=false;this.required=false;this.hidden=false;this.type='';this.name='';this.src='';this.href='';this.className='';this.minLength=0;this.min='';this.max='';this.validationMessage='';this.parentNode=null;this._text='';this.isConnected=true;}
    get childElementCount(){return this.children.filter(child=>child.tagName).length;}
    get textContent(){return this._text+this.children.map(child=>child.textContent).join('');}set textContent(value){this.children=[];this._text=String(value);}
    set innerHTML(_){throw Error('Untrusted HTML is forbidden');}
    get classList(){const values=()=>this.className.split(/\s+/).filter(Boolean);return {contains:name=>values().includes(name),add:name=>{this.className=[...new Set([...values(),name])].join(' ');},remove:name=>{this.className=values().filter(value=>value!==name).join(' ');}};}
    setAttribute(name,value){this.attributes.set(name,String(value));}getAttribute(name){return this.attributes.get(name)??null;}
    append(...children){for(const child of children){child.parentNode=this;this.children.push(child);}}
    replaceChildren(...children){this.children.forEach(child=>child.parentNode=null);this.children=[];this._text='';this.append(...children);}
    addEventListener(name,callback){if(!this.listeners.has(name))this.listeners.set(name,[]);this.listeners.get(name).push(callback);}
    async dispatch(name){await Promise.all((this.listeners.get(name)||[]).map(callback=>callback({currentTarget:this,target:this,preventDefault(){}})));}
    all(){return this.children.flatMap(child=>[child,...child.all()]);}
    querySelectorAll(selector){return this.all().filter(child=>selector.split(',').some(part=>part.trim().startsWith('.')?child.classList.contains(part.trim().slice(1)):child.tagName.toLowerCase()===part.trim()));}
    querySelector(selector){return this.querySelectorAll(selector)[0]||null;}
    closest(selector){let child=this;while(child){if(selector==='[hidden]'&&child.hidden)return child;if(selector.startsWith('.')&&child.classList.contains(selector.slice(1)))return child;child=child.parentNode;}return null;}
    focus(){this.focused=true;}select(){this.selected=true;}scrollIntoView(){}
    setCustomValidity(value){this.validationMessage=value;}
    checkValidity(){if(this.disabled)return true;if(this.validationMessage)return false;if(this.required&&!this.value&&this.type!=='checkbox')return false;if(this.required&&this.type==='checkbox'&&!this.checked)return false;if(this.value&&this.minLength&&this.value.length<this.minLength)return false;if(this.type==='number'&&this.value&&(Number(this.value)<Number(this.min||'-Infinity')||Number(this.value)>Number(this.max||'Infinity')))return false;return true;}
    reportValidity(){this.reported=true;return this.checkValidity();}
  }
  const documentEvents=new Map();
  const document={hidden:false,createElement:tag=>new Node(tag),createElementNS:(_,tag)=>new Node(tag),createTextNode:text=>{const node=new Node();node.textContent=text;return node;},addEventListener(name,fn){if(!documentEvents.has(name))documentEvents.set(name,new Set());documentEvents.get(name).add(fn);},removeEventListener(name,fn){documentEvents.get(name)?.delete(fn);},dispatch(name){for(const fn of documentEvents.get(name)||[])fn();}};
  class ClockDate extends Date{constructor(...args){super(...(args.length?args:['2026-12-03T15:30:00.000Z']));}static now(){return Date.parse('2026-12-03T15:30:00.000Z');}}
  const scrolls=[],window={matchMedia:()=>({matches:mobile}),scrollTo:value=>scrolls.push(value)},requests=[],dialogs=[],toasts=[],timers=new Map();let active=true,uuid=0,closed=0,timerId=0;
  const api=(path,options)=>new Promise((resolve,reject)=>requests.push({path,options,resolve,reject}));
  const dialog={open(title,body){dialogs.push({title,body});},close(){closed++;}};
  const scripts=(preview?readFileSync(new URL('../public/nagabot/tenant-ai-preview.js',import.meta.url),'utf8')+'\n':'')+source;
  vm.runInNewContext(scripts,{Node,document,window,Intl,Date:ClockDate,URL,URLSearchParams,crypto:{randomUUID:()=>`request-${++uuid}`},queueMicrotask,setTimeout:callback=>{const id=++timerId;timers.set(id,callback);return id;},clearTimeout:id=>timers.delete(id)});
  const tenant={id:'tenant-a',name:'Empresa de teste',modules:{atendimento:true,leads:true,ia:true,whatsapp:true,propriedades:properties,reservas:true,relatorios:true}};
  const view=window.PiriturTenantWorkspace.create({api,tenant,page,isAdmin:admin,isCurrent:()=>active,toast:(...values)=>toasts.push(values),dialog});
  const button=(root,title)=>{const result=root.all().find(node=>node.tagName==='BUTTON'&&node.textContent===title);assert.ok(result,'button exists: '+title);return result;};
  const field=(root,title)=>{const label=root.all().find(node=>node.tagName==='LABEL'&&node.children[0]?.textContent===title);assert.ok(label,'field exists: '+title);const control=label.children.find(node=>['INPUT','TEXTAREA','SELECT'].includes(node.tagName));assert.ok(control,'control exists: '+title);return control;};
  return {view,requests,dialogs,toasts,timers,scrolls,button,field,document,deactivate(){active=false;},get closed(){return closed;}};
}
const lead={id:'lead-a',name:'Pessoa <script>literal</script>',email:'qa@example.test',phone:'5562999999999',stage:'new',nextContactAt:'2026-12-04T15:00:00.000Z',notes:'Contexto do contato',history:[]};
const property={id:'property-a',name:'Suíte de teste',category:'Casal',capacity:2,inventory:3,services:['Café da manhã'],status:'active'};
const conversation={id:'conversation-a',contactName:'Contato de teste',phoneMasked:'+55 •• •••••-9999',channel:'manual',mode:'human',status:'open',updatedAt:'2026-12-03T15:00:00.000Z',lastMessage:'Olá',messages:[],notes:[]};

test('continuous panel preview carries previous turns, resets explicitly and never sends WhatsApp messages',async()=>{
 const h=harness('ia',{preview:true});await settle();h.requests[0].resolve({settings:{ai:{languages:['pt-BR']}},readiness:{booking:{liveInventory:true}}});await settle();
 const form=h.view.querySelector('.tw-ai-preview-form');assert.ok(form,h.view.textContent);const message=form.querySelector('textarea');
 message.value='Quero reservar';await message.dispatch('input');const first=form.dispatch('submit');
 assert.deepEqual(JSON.parse(JSON.stringify(h.requests[1].options.data.history)),[]);h.requests[1].resolve({reply:'Quais datas?'});await first;
 message.value='20 a 22 de dezembro';await message.dispatch('input');const second=form.dispatch('submit');
 assert.deepEqual(JSON.parse(JSON.stringify(h.requests[2].options.data.history)),[{role:'user',content:'Quero reservar'},{role:'assistant',content:'Quais datas?'}]);
 h.requests[2].resolve({reply:'Quantos adultos e crianças?'});await second;assert.match(h.view.textContent,/Quais datas/);
 await h.button(h.view,'Nova conversa').dispatch('click');assert.equal(h.view.textContent.includes('Quais datas?'),false);
 assert.ok(h.requests.every(request=>!request.path.endsWith('/messages')));h.view.dispose();
});

test('guided panel reservation queries owning PMS once, shows exact photo and continues with safe Artax URL',async()=>{
 const h=harness('ia',{preview:true});await settle();h.requests[0].resolve({settings:{ai:{languages:['pt-BR']}},readiness:{booking:{liveInventory:true}}});await settle();
 assert.ok(h.view.textContent.includes('Testar reserva por etapas'),h.view.textContent);await h.button(h.view,'Testar reserva por etapas').dispatch('click');
 h.field(h.view,'Entrada').value='2026-12-20';h.field(h.view,'Saída').value='2026-12-22';
 await h.button(h.view,'Continuar para hóspedes').dispatch('click');
 h.field(h.view,'Adultos').value='2';h.field(h.view,'Crianças (0 se não houver)').value='0';
 const work=h.button(h.view,'Consultar acomodações').dispatch('click');assert.equal(h.requests.length,2);assert.equal(h.requests[1].path,'/tenants/tenant-a/workspace/booking/quote');
 const url='https://pousada-vila-rica.artaxnet.com/search?start=2026-12-20&end=2026-12-22&adults=2&kids=0&room_type_id=7033';
 h.requests[1].resolve({booking:{available:true,reservationUrl:url,expiresAt:'2026-12-03T15:31:00Z',rates:[{roomId:'7033',roomName:'Vila Aurora Premium',rateplanName:'Padrão',totalCents:103600,photo:{url:'https://piritur.com.br/aurora.webp'},reservationUrl:url}]}});await work;
 assert.match(h.view.textContent,/1.036,00/);assert.ok(h.view.querySelectorAll('img').some(img=>img.src==='https://piritur.com.br/aurora.webp'));
 await h.button(h.view,'Conferir esta acomodação').dispatch('click');assert.match(h.view.textContent,/Pix na PirIA ainda não está disponível/);
 const link=h.view.querySelectorAll('a').find(link=>link.textContent==='Continuar no Artax');assert.equal(link.href,url);assert.equal(link.getAttribute('rel'),'noopener noreferrer');assert.equal(h.requests.length,2);h.view.dispose();
});

test('all workspace pages load their actual scoped resource and never call AI or send messages on entry',async()=>{
  const fixtures={overview:{metrics:{leads:2,conversations:3,openRequests:1,confirmedExternalRequests:1},series:[],readiness:{}},leads:{leads:[lead]},propriedades:{properties:[property]},reservas:{requests:[]},ia:{settings:{ai:{enabled:false,languages:['pt-BR'],dailyLimit:5,handoffText:'Chame a equipe.'}}},whatsapp:{connection:{configured:false,status:'disconnected'}},relatorios:{metrics:{leads:0},series:[]}};
  for(const [page,value]of Object.entries(fixtures)){
    const h=harness(page);await settle();assert.ok(h.requests.every(row=>!row.options||row.options.method===undefined));h.requests[0].resolve(value);if(page==='reservas')h.requests[1].resolve({properties:[property]});await settle();assert.equal(h.view.querySelector('.tw-loading'),null);assert.doesNotMatch(h.view.textContent,/Aguardando ativação do módulo/);assert.ok(h.requests.every(row=>!row.path.endsWith('/ai/preview')&&!row.path.endsWith('/messages')));h.view.dispose();assert.equal(h.timers.size,0);
  }
});
test('lead forms are guided, literal and save only scoped reviewed fields once',async()=>{
  const h=harness('leads');await settle();h.requests[0].resolve({leads:[lead]});await settle();assert.match(h.view.textContent,/<script>literal<\/script>/);assert.equal(h.view.querySelectorAll('script').length,0);
  await h.button(h.view,'Adicionar contato').dispatch('click');const form=h.dialogs.at(-1).body;h.field(form,'Nome').value='Novo interessado';h.field(form,'WhatsApp').value='62999999999';h.field(form,'E-mail').value='qa@example.test';await form.dispatch('submit');assert.equal(h.requests.length,1);
  h.field(form,'Etapa do contato').value='qualified';h.field(form,'Próximo retorno').value='2026-12-04T12:00';h.field(form,'Observações internas').value='Interesse em um passeio.';const saving=form.dispatch('submit'),dupe=form.dispatch('submit');assert.equal(h.requests.length,2);assert.equal(h.requests[1].path,'/tenants/tenant-a/workspace/leads');assert.equal(h.requests[1].options.method,'POST');assert.deepEqual(JSON.parse(JSON.stringify(h.requests[1].options.data)),{name:'Novo interessado',email:'qa@example.test',phone:'62999999999',stage:'qualified',nextContactAt:'2026-12-04T12:00',notes:'Interesse em um passeio.'});h.deactivate();h.requests[1].resolve({lead:{id:'new-lead'}});await Promise.all([saving,dupe]);h.view.dispose();
});
test('existing lead appointments are shown in São Paulo and private history remains text',async()=>{
  const h=harness('leads');await settle();h.requests[0].resolve({leads:[lead]});await settle();await h.button(h.view,'Atualizar contato').dispatch('click');assert.equal(h.field(h.dialogs.at(-1).body,'Próximo retorno').value,'2026-12-04T12:00');
  const opening=h.button(h.view,'Ver histórico').dispatch('click');h.requests[1].resolve({lead:{...lead,history:[{at:'2026-12-03T15:00:00.000Z',note:'<img src=x onerror=alert(1)>'}]}});await opening;const form=h.dialogs.at(-1).body;assert.match(form.textContent,/<img src=x onerror=alert\(1\)>/);assert.equal(form.querySelectorAll('img').length,0);h.view.dispose();
});
test('manual inbox registers replies without claiming WhatsApp delivery, preserves drafts and reuses retry IDs',async()=>{
  const h=harness('atendimento');await settle();h.requests[0].resolve({conversations:[conversation]});await settle();assert.equal(h.requests.length,2);h.requests[1].resolve({conversation});await settle();const form=h.view.querySelector('.tw-reply');assert.ok(form,h.view.textContent);const reply=form.querySelector('textarea');assert.match(form.textContent,/registro manual não dispara mensagem/);reply.value='Resposta registrada';await reply.dispatch('input');const first=form.dispatch('submit'),dupe=form.dispatch('submit');assert.equal(h.requests.length,3);const id=h.requests[2].options.data.requestId;assert.equal(reply.disabled,true);assert.equal(h.requests[2].path,'/tenants/tenant-a/workspace/conversations/conversation-a/messages');h.requests[2].reject(Error('Falha temporária'));await Promise.all([first,dupe]);assert.equal(reply.value,'Resposta registrada');assert.equal(reply.disabled,false);
  const retry=form.dispatch('submit');assert.equal(h.requests[3].options.data.requestId,id);h.deactivate();h.requests[3].resolve({conversation,message:{deliveryStatus:'registered'}});await retry;assert.equal(h.requests.length,4);h.view.dispose();
});
test('WhatsApp replies require human handoff and private notes use a separate endpoint',async()=>{
  const h=harness('atendimento'),record={...conversation,channel:'whatsapp',mode:'assistant'};await settle();h.requests[0].resolve({conversations:[record]});await settle();h.requests[1].resolve({conversation:record});await settle();const form=h.view.querySelector('.tw-reply');assert.equal(form.querySelector('textarea').disabled,true);await form.dispatch('submit');assert.equal(h.requests.length,2);
  await h.button(h.view,'Anotação interna').dispatch('click');const noteForm=h.dialogs.at(-1).body;h.field(noteForm,'O que a equipe precisa saber?').value='Nota privada para a equipe';const saving=noteForm.dispatch('submit');assert.equal(h.requests[2].path,'/tenants/tenant-a/workspace/conversations/conversation-a/notes');assert.equal(Object.hasOwn(h.requests[2].options.data,'text'),false);h.deactivate();h.requests[2].resolve({conversation:record});await saving;h.view.dispose();
});
test('AI preview is explicit, deduplicated in flight and treats the provider reply as text',async()=>{
  const h=harness('ia');await settle();h.requests[0].resolve({settings:{ai:{enabled:true,languages:['pt-BR'],dailyLimit:10,handoffText:'Chame a equipe.'}}});await settle();assert.equal(h.requests.length,1);const form=h.view.querySelector('.tw-ai-preview-form');form.querySelector('textarea').value='O que vocês oferecem?';await form.querySelector('textarea').dispatch('input');const preview=form.dispatch('submit'),dupe=form.dispatch('submit');assert.equal(h.requests.length,2);assert.equal(h.requests[1].path,'/tenants/tenant-a/workspace/ai/preview');assert.ok(h.requests[1].options.data.requestId);h.requests[1].resolve({reply:'<script>Texto literal da resposta</script>',provider:'deepseek',sources:[]});await Promise.all([preview,dupe]);assert.match(h.view.textContent,/<script>Texto literal da resposta<\/script>/);assert.equal(h.view.querySelectorAll('script').length,0);assert.match(h.view.textContent,/Não enviada a nenhum cliente/);h.view.dispose();
});

test('mobile conversation navigation opens a selected thread and returns to the list without sending or losing its draft',async()=>{
  const h=harness('atendimento',{mobile:true});await settle();h.requests[0].resolve({conversations:[conversation]});await settle();h.requests[1].resolve({conversation});await settle();const inbox=h.view.querySelector('.tw-inbox'),item=h.view.querySelector('.tw-conversation-item');assert.equal(inbox.classList.contains('tw-inbox-thread-mode'),false);assert.equal(item.getAttribute('aria-pressed'),'true');
  const draft=h.view.querySelector('.tw-reply').querySelector('textarea');draft.value='Resposta ainda não enviada';await draft.dispatch('input');await item.dispatch('click');assert.equal(inbox.classList.contains('tw-inbox-thread-mode'),true);assert.equal(h.requests[2].path,'/tenants/tenant-a/workspace/conversations/conversation-a');h.requests[2].resolve({conversation});await settle();assert.equal(h.view.querySelector('.tw-reply').querySelector('textarea').value,'Resposta ainda não enviada');await h.button(h.view,'Todas as conversas').dispatch('click');assert.equal(inbox.classList.contains('tw-inbox-thread-mode'),false);assert.equal(h.requests.length,3);assert.equal(h.requests.filter(row=>row.options?.method==='POST').length,0);assert.equal(h.scrolls.length,2);assert.ok(h.scrolls.every(value=>value.top===0));h.view.dispose();
});
test('operator roles cannot edit AI settings, properties or pair WhatsApp through the UI',async()=>{
  const h=harness('ia',{admin:false});await settle();h.requests[0].resolve({settings:{ai:{enabled:false,languages:['pt-BR'],dailyLimit:10}}});await settle();const form=h.view.querySelector('.tw-ai-settings');assert.ok(form.querySelectorAll('input,textarea,button').every(control=>control.disabled));await form.dispatch('submit');assert.equal(h.requests.length,1);h.view.dispose();
  for(const page of ['propriedades','whatsapp']){const s=harness(page,{admin:false});await settle();s.requests[0].resolve(page==='propriedades'?{properties:[property]}:{connection:{status:'disconnected'}});await settle();assert.doesNotMatch(s.view.textContent,/Cadastrar acomodação|Editar acomodação|Conectar WhatsApp/);s.view.dispose();}
});
test('accommodation form saves manual quantities and services without claiming PMS availability',async()=>{
  const h=harness('propriedades');await settle();h.requests[0].resolve({properties:[]});await settle();assert.match(h.view.textContent,/não representam vagas livres por data/);await h.button(h.view,'Cadastrar acomodação').dispatch('click');const form=h.dialogs.at(-1).body;h.field(form,'Nome').value='Suíte Jardim';h.field(form,'Categoria').value='Casal';h.field(form,'Capacidade por unidade').value='2';h.field(form,'Quantidade cadastrada').value='3';await form.dispatch('submit');h.field(form,'Serviços e comodidades').value='Café da manhã\nEstacionamento';const saving=form.dispatch('submit');assert.equal(h.requests[1].path,'/tenants/tenant-a/workspace/properties');assert.deepEqual(JSON.parse(JSON.stringify(h.requests[1].options.data)),{name:'Suíte Jardim',category:'Casal',capacity:2,inventory:3,services:['Café da manhã','Estacionamento']});h.deactivate();h.requests[1].resolve({property});await saving;h.view.dispose();
});
test('an external reservation confirmation requires a reference and a review step before PATCH',async()=>{
  const h=harness('reservas');await settle();const request={id:'request-a',guestName:'Pessoa de teste',phone:'5562999999999',checkIn:'2026-12-04',checkOut:'2026-12-06',guests:2,status:'requested',notes:''};h.requests[0].resolve({requests:[request]});h.requests[1].resolve({properties:[property]});await settle();await h.button(h.view,'Acompanhar solicitação').dispatch('click');const form=h.dialogs.at(-1).body,status=h.field(form,'Situação'),reference=h.field(form,'Referência da confirmação externa');status.value='confirmed_externally';await status.dispatch('change');await form.dispatch('submit');assert.equal(h.requests.length,2);assert.equal(reference.reported,true);reference.value='ABC123';await form.dispatch('submit');assert.equal(h.requests.length,2);assert.match(form.textContent,/não cria a reserva no PMS/);const saving=form.dispatch('submit');assert.equal(h.requests[2].path,'/tenants/tenant-a/workspace/requests/request-a');assert.deepEqual(JSON.parse(JSON.stringify(h.requests[2].options.data)),{status:'confirmed_externally',notes:'',externalReference:'ABC123'});h.deactivate();h.requests[2].resolve({request:{...request,status:'confirmed_externally'}});await saving;h.view.dispose();
});

test('requests remain usable for a niche without the accommodations module',async()=>{
  const h=harness('reservas',{properties:false});await settle();assert.equal(h.requests.length,1);assert.equal(h.requests[0].path,'/tenants/tenant-a/workspace/requests');h.requests[0].resolve({requests:[]});await settle();assert.equal(h.view.querySelector('.tw-loading'),null);await h.button(h.view,'Nova solicitação').dispatch('click');assert.ok(h.dialogs.at(-1).body);assert.equal(h.requests.length,1);h.view.dispose();
});
test('PDF exports stay scoped and unsafe external booking links never become clickable',async()=>{
  const h=harness('relatorios');await settle();h.requests[0].resolve({metrics:{leads:0,conversations:0},series:[]});await settle();const link=h.view.querySelector('a');assert.equal(link.href,'/api/nagabot/tenants/tenant-a/workspace/report.pdf?from=2026-12-01&to=2026-12-03');assert.equal(h.requests.length,1);h.view.dispose();
  const s=harness('overview');await settle();s.requests[0].resolve({metrics:{},series:[],readiness:{booking:{mode:'external_link',url:'javascript:alert(1)'}}});await settle();assert.equal(s.view.querySelectorAll('a').length,0);s.view.dispose();
});

test('QR polling resumes after returning to the visible tab, stays bounded and stops on disposal without writes',async()=>{
  const h=harness('whatsapp');await settle();h.requests[0].resolve({connection:{configured:true,status:'qr',qrDataUrl:'data:image/png;base64,dGVzdA=='}});await settle();
  assert.match(h.view.textContent,/Verificar QR Code/);assert.doesNotMatch(h.view.textContent,/Renovar QR Code/);assert.equal(h.timers.size,1);
  h.document.hidden=true;h.document.dispatch('visibilitychange');assert.equal(h.timers.size,0);
  h.document.hidden=false;h.document.dispatch('visibilitychange');assert.equal(h.timers.size,1);
  const tick=[...h.timers.values()][0];h.timers.clear();tick();assert.equal(h.requests.length,2);assert.equal(h.requests[1].path,'/tenants/tenant-a/workspace/whatsapp');assert.equal(h.requests[1].options,undefined);
  h.requests[1].resolve({connection:{configured:true,status:'connected'}});await settle();assert.equal(h.timers.size,0);assert.match(h.view.textContent,/Seu número está conectado/);
  h.view.dispose();h.document.dispatch('visibilitychange');assert.equal(h.timers.size,0);assert.equal(h.requests.length,2);
});

test('QR countdown appears and cancellation immediately stops polling and ignores a stale QR response',async()=>{
 const h=harness('whatsapp');await settle();const connection={configured:true,status:'qr',qrDataUrl:'data:image/png;base64,dGVzdA==',qrExpiresAt:'2026-12-03T15:31:00Z',serverNow:'2026-12-03T15:30:00Z'};h.requests[0].resolve({connection});await settle();assert.match(h.view.textContent,/Próximo QR em 60s/);assert.equal(h.timers.size,2);
 const polling=[...h.timers.values()].at(-1);h.timers.delete([...h.timers.keys()].at(-1));polling();assert.equal(h.requests[1].path,'/tenants/tenant-a/workspace/whatsapp');
 const cancel=h.button(h.view,'Cancelar conexão').dispatch('click');assert.equal(h.timers.size,0);assert.equal(h.requests[2].path,'/tenants/tenant-a/workspace/whatsapp/disconnect');assert.equal(h.requests[2].options.data.confirm,true);h.requests[1].resolve({connection});await settle();assert.doesNotMatch(h.view.textContent,/Próximo QR em/);h.requests[2].resolve({connection:{status:'disconnected'}});await settle();h.requests[3].resolve({connection:{status:'disconnected'}});await cancel;assert.equal(h.timers.size,0);assert.match(h.view.textContent,/Conectar WhatsApp Business/);h.view.dispose();
});

test('Business pairing is explicit, the partner gate hides QR and QR refresh never reconnects',async()=>{
  const locked=harness('whatsapp');await settle();locked.requests[0].resolve({connection:{status:'disconnected',policy:{partnerActive:false},qrDataUrl:'data:image/png;base64,dGVzdA=='}});await settle();
  assert.equal(locked.button(locked.view,'Aguardando liberação do parceiro').disabled,true);assert.equal(locked.view.querySelectorAll('img').filter(n=>n.alt?.startsWith('QR Code')).length,0);assert.equal(locked.requests.length,1);locked.view.dispose();
  const h=harness('whatsapp');await settle();h.requests[0].resolve({connection:{status:'disconnected',policy:{partnerActive:true,businessAccountConfirmed:false}}});await settle();
  await h.button(h.view,'Conectar WhatsApp Business').dispatch('click');assert.equal(h.requests.length,1);assert.match(h.dialogs.at(-1).body.textContent,/você declara.*WhatsApp Business/);
  const saving=h.dialogs.at(-1).body.dispatch('submit');assert.deepEqual(JSON.parse(JSON.stringify(h.requests[1].options.data)),{confirm:true,businessAccount:true});
  h.deactivate();h.requests[1].resolve({connection:{status:'qr'}});await saving;h.view.dispose();
  const qr=harness('whatsapp');await settle();qr.requests[0].resolve({connection:{status:'qr'}});await settle();const refresh=qr.button(qr.view,'Verificar QR Code').dispatch('click');assert.equal(qr.requests[1].path,'/tenants/tenant-a/workspace/whatsapp');assert.equal(qr.requests[1].options,undefined);qr.deactivate();qr.requests[1].resolve({connection:{status:'qr'}});await refresh;qr.view.dispose();
});

test('a verified Artax connection is presented as read-only quotes, never as automatic reservation or payment',async()=>{
  const h=harness('overview');await settle();h.requests[0].resolve({metrics:{},series:[],readiness:{booking:{mode:'live_quotes',liveInventory:true,provider:'artax',readOnly:true}}});await settle();
  assert.match(h.view.textContent,/Artax conectado/);assert.match(h.view.textContent,/não cria reservas nem cobranças/);assert.equal(h.requests.length,1);h.view.dispose();
});
test('Vagafogo readiness identifies its actual external checkout without claiming an Artax or payment integration',async()=>{
  const h=harness('overview');await settle();h.requests[0].resolve({metrics:{},series:[],readiness:{booking:{mode:'live_experiences',liveInventory:true,provider:'vagafogo',readOnly:true,url:'https://vagafogo.com.br/reservar'}}});await settle();
  assert.match(h.view.textContent,/Vagafogo conectada/);assert.match(h.view.textContent,/Pagamento e confirmação no checkout oficial/);assert.doesNotMatch(h.view.textContent,/Artax conectado/);assert.equal(h.view.querySelector('a').href,'https://vagafogo.com.br/reservar');h.view.dispose();
});

test('reviews stay private to the reservation inbox, with an explicit unchecked WhatsApp authorization', async()=>{
  const h=harness('reservas');await settle();
  const request={id:'request-a',guestName:'Pessoa de teste',phone:'5562999999999',checkIn:'2026-12-04',checkOut:'2026-12-06',guests:2,status:'requested',notes:''};
  h.requests[0].resolve({requests:[request,{...request,id:'request-b',externalReference:'AB12',status:'confirmed_externally',review:{state:'submitted',answeredAt:'2026-12-07T14:00:00Z',rating:4,comment:'<b>Ótimo café!</b>'}}]});
  h.requests[1].resolve({properties:[]});await settle();
  assert.match(h.view.textContent,/4,0 de 5/);
  const inbox=h.view.querySelector('.tw-review-inbox');
  assert.ok(inbox.hidden);
  await h.button(h.view,'Ver avaliações').dispatch('click');
  assert.equal(inbox.hidden,false);assert.match(inbox.textContent,/<b>Ótimo café!<\/b>/);assert.doesNotMatch(inbox.textContent,/5562999999999/);
  await h.button(h.view,'Ver todas as reservas').dispatch('click');
  await h.button(h.view,'Acompanhar solicitação').dispatch('click');
  const form=h.dialogs.at(-1).body,status=h.field(form,'Situação');
  status.value='confirmed_externally';await status.dispatch('change');
  h.field(form,'Referência da confirmação externa').value='ABC123';
  await form.dispatch('submit');
  const consent=form.querySelector('.tw-review-consent').querySelector('input');
  assert.equal(consent.checked,false);consent.checked=true;
  const save=form.dispatch('submit');
  assert.equal(h.requests[2].options.data.reviewAuthorized,true);
  h.deactivate();h.requests[2].resolve({});await save;h.view.dispose();
});
