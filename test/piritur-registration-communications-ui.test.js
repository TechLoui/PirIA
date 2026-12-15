import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';

const registrationSource=readFileSync(new URL('../public/nagabot/client-registration.js',import.meta.url),'utf8');
const communicationSource=readFileSync(new URL('../public/nagabot/communications.js',import.meta.url),'utf8');
const settle=()=>new Promise(resolve=>setImmediate(resolve));
const token='A'.repeat(43);
function dom(){
  class Node{
    constructor(tag=''){this.tagName=tag.toUpperCase();this.children=[];this.attributes=new Map();this.listeners=new Map();this.value='';this.hidden=false;this.disabled=false;this.checked=false;this.required=false;this.name='';this.type='';this.className='';this._text='';this.parentNode=null;this.isConnected=true;this.validationMessage='';this.selectionStart=0;this.selectionEnd=0;}
    get textContent(){return this._text+this.children.map(node=>node.textContent).join('');}
    set textContent(value){this.children=[];this._text=String(value);}
    set innerHTML(_){throw Error('Untrusted HTML is forbidden');}
    get childElementCount(){return this.children.length;}
    setAttribute(name,value){this.attributes.set(name,String(value));}
    getAttribute(name){return this.attributes.get(name)??null;}
    append(...children){for(const child of children){child.parentNode=this;this.children.push(child);}}
    replaceChildren(...children){this.children.forEach(child=>child.parentNode=null);this.children=[];this._text='';this.append(...children);}
    addEventListener(type,handler){if(!this.listeners.has(type))this.listeners.set(type,[]);this.listeners.get(type).push(handler);}
    async dispatch(type){await Promise.all((this.listeners.get(type)||[]).map(handler=>handler({currentTarget:this,target:this,preventDefault(){}})));}
    all(){return this.children.flatMap(child=>[child,...child.all()]);}
    querySelectorAll(selector){const selectors=selector.split(',');return this.all().filter(node=>selectors.some(value=>value.startsWith('.')?node.className.split(/\s+/).includes(value.slice(1)):node.tagName.toLowerCase()===value.trim()));}
    querySelector(selector){return this.querySelectorAll(selector)[0]||null;}
    closest(selector){let item=this;while(item){if(selector==='[hidden]'&&item.hidden)return item;item=item.parentNode;}return null;}
    focus(){this.focused=true;}select(){this.selected=true;}scrollIntoView(){}
    setCustomValidity(value){this.validationMessage=value;}
    checkValidity(){if(this.disabled)return true;if(this.validationMessage)return false;if(!this.required)return true;if(this.type==='radio'){let root=this;while(root.parentNode)root=root.parentNode;return root.all().some(node=>node.type==='radio'&&node.name===this.name&&node.checked);}return this.type==='checkbox'?this.checked:Boolean(this.value);}
    reportValidity(){this.reported=true;return this.checkValidity();}
    setRangeText(value,start,end){this.value=this.value.slice(0,start)+value+this.value.slice(end);}
  }
  const mount=new Node('main');
  const document={hidden:false,documentElement:{style:{setProperty(){}}},body:{dataset:{registrationApi:'/cadastro/api.php'}},getElementById:id=>id==='registration-root'?mount:null,createElement:tag=>new Node(tag),createTextNode:text=>{const node=new Node();node.textContent=text;return node;}};
  const buttons=(root,label)=>root.all().filter(node=>node.tagName==='BUTTON'&&node.textContent===label);
  const button=(root,label)=>{const target=buttons(root,label)[0];assert.ok(target,'button exists: '+label);return target;};
  return {Node,document,mount,button};
}
function registrationHarness(hash='#convite='+token){
  const h=dom(),requests=[];
  const fetch=(url,options)=>new Promise((resolve,reject)=>requests.push({url,options,resolve,reject}));
  vm.runInNewContext(registrationSource,{...h,window:{innerHeight:844,addEventListener(){}},location:{hash},URLSearchParams,fetch,AbortSignal,Intl,Date});
  const respond=(index,value,status=200)=>requests[index].resolve({ok:status>=200&&status<300,status,json:async()=>value});
  return {...h,requests,respond};
}
const invitation={id:'invite-a',businessName:'Pousada <script>literal</script>',status:'invited',expiresAt:'2026-12-20T12:00:00.000Z',createdAt:'2026-12-03T12:00:00.000Z'};
test('public registration keeps its token in a header and invalid links make no requests',async()=>{
  const invalid=registrationHarness('#convite=bad');assert.equal(invalid.requests.length,0);assert.match(invalid.mount.textContent,/link do seu convite/);
  const h=registrationHarness();assert.equal(h.requests.length,1);assert.equal(h.requests[0].url,'/cadastro/api.php');assert.equal(h.requests[0].options.headers['X-Registration-Token'],token);assert.equal(h.requests[0].options.credentials,'omit');assert.equal(h.requests[0].options.referrerPolicy,'no-referrer');
  h.respond(0,{invitation,commercialPolicy:{generalAmountCents:6000,personAmountCents:3000,introductoryMonths:12}});await settle();assert.equal(h.mount.querySelectorAll('script').length,0);assert.equal(h.requests.length,1);
  const name=h.mount.querySelectorAll('input').find(input=>input.name==='businessName');assert.equal(name.value,invitation.businessName);
});
test('guided registration preserves fields after a failed submit and prevents duplicate in-flight submissions',async()=>{
  const h=registrationHarness();h.respond(0,{invitation,commercialPolicy:{generalAmountCents:6000}});await settle();
  const form=h.mount.querySelector('form');const controls=Object.fromEntries(form.all().filter(node=>node.name).map(node=>[node.name,node]));
  controls.businessCategory.value='hospedagem';controls.instagram.value='@qa.piri';await form.dispatch('submit');assert.match(h.mount.textContent,/2 de 10/);
  await form.dispatch('submit');await form.dispatch('submit');assert.match(h.mount.textContent,/4 de 10/);
  controls.contactName.value='Pessoa de Teste';controls.email.value='qa@example.test';await form.dispatch('submit');controls.phone.value='62999999999';await form.dispatch('submit');assert.match(h.mount.textContent,/6 de 10/);
  await form.dispatch('submit');controls.legalName.value='Empresa de Teste';controls.document.value='12.345.678/0001-95';await form.dispatch('submit');assert.match(h.mount.textContent,/8 de 10/);
  controls.street.value='Rua de Teste';controls.number.value='10';controls.zipcode.value='72980-000';await form.dispatch('submit');controls.district.value='Centro';await form.dispatch('submit');assert.match(h.mount.textContent,/10 de 10/);assert.equal(h.requests.length,1);assert.doesNotMatch(h.mount.querySelector('.registration-review').textContent,/12\.345\.678/);
  controls.acceptedPrivacy.checked=true;const first=form.dispatch('submit'),duplicate=form.dispatch('submit');assert.equal(h.requests.length,2);assert.equal(h.requests[1].options.method,'POST');const payload=JSON.parse(h.requests[1].options.body);assert.equal(payload.acceptedPrivacy,true);assert.equal(payload.billingAddress.state,'GO');assert.equal(payload.document,'12.345.678/0001-95');assert.equal(payload.instagram,'https://www.instagram.com/qa.piri/');assert.equal(Object.hasOwn(payload,'password'),false);
  h.requests[1].reject(Error('offline'));await Promise.all([first,duplicate]);assert.match(h.mount.textContent,/dados continuam nesta tela/);assert.equal(controls.email.value,'qa@example.test');
  const retry=form.dispatch('submit');assert.equal(h.requests.length,3);h.respond(2,{invitation:{...invitation,status:'submitted'},received:true});await retry;assert.match(h.mount.textContent,/Recebemos seu cadastro/);assert.equal(h.mount.querySelector('form'),null);
});
test('a submitted invite opens a receipt without exposing or rebuilding the previous form',async()=>{
  const h=registrationHarness();h.respond(0,{invitation:{...invitation,status:'submitted'}});await settle();assert.match(h.mount.textContent,/Nenhuma cobrança foi gerada/);assert.equal(h.mount.querySelector('form'),null);assert.equal(h.requests.length,1);
});
function communicationsHarness(initialTab='registration',options={}){
  const h=dom(),requests=[],dialogs=[],toasts=[];let active=true,closed=0;const window={};
  const api=(path,options)=>new Promise((resolve,reject)=>requests.push({path,options,resolve,reject}));
  const dialog={open(title,body){dialogs.push({title,body});},close(){closed++;}};
  vm.runInNewContext(communicationSource,{...h,window,Intl,Date,navigator:{clipboard:{writeText:async()=>{}}},setTimeout,clearTimeout});
  const view=window.PiriturCommunications.create({api,dialog,toast:(...args)=>toasts.push(args),tenants:[{id:'tenant-a',name:'Cliente teste'}],prospects:[{id:'prospect-a',name:'Prospect teste'}],isCurrent:()=>active,initialTab,...options});
  const refresh=(offset=0,extra={},invites=[invitation])=>{requests[offset].resolve({connection:{status:'disconnected'},templates:[{id:'mensagem',kind:'message',name:'Mensagem',body:'Olá, {empresa}',variables:['empresa']}],queue:[],provider:{demo:true},...extra});requests[offset+1].resolve({invitations:invites});};
  return {...h,requests,dialogs,toasts,view,refresh,dialog,deactivate(){active=false;},get closed(){return closed;}};
}
test('admin lists never create invoices or messages and approval requires a second confirmation',async()=>{
  const h=communicationsHarness();assert.deepEqual(h.requests.map(row=>row.path),['/admin/communications/state','/admin/registration-invites']);h.refresh();await settle();assert.match(h.view.textContent,/Um link para cada negócio/);assert.equal(h.view.querySelectorAll('script').length,0);
  const opening=h.button(h.view,'Ver detalhes').dispatch('click');assert.equal(h.requests[2].path,'/admin/registration-invites/invite-a');h.requests[2].resolve({invitation:{...invitation,status:'submitted'},submission:{legalName:'Empresa de teste',documentMasked:'**.***.***/****-95',contactName:'Teste',email:'qa@example.test',phone:'5562999999999',billingAddress:{street:'Rua de Teste'}}});await opening;
  const details=h.dialogs.at(-1).body;assert.match(details.textContent,/\*\*\.\*\*\*\.\*\*\*\/\*\*\*\*-95/);await h.button(details,'Aprovar cadastro').dispatch('click');assert.equal(h.requests.length,3);assert.match(h.dialogs.at(-1).body.textContent,/Nenhum boleto será emitido/);
  const confirmation=h.dialogs.at(-1).body;const first=h.button(confirmation,'Confirmar').dispatch('click'),dupe=h.button(confirmation,'Confirmar').dispatch('click');assert.equal(h.requests.length,4);assert.equal(h.requests[3].path,'/admin/registration-invites/invite-a/approve');h.deactivate();h.requests[3].resolve({invitation:{...invitation,status:'approved'}});await Promise.all([first,dupe]);assert.equal(h.requests.length,4);h.view.dispose();
});
test('message preparation only previews, then queues after review, with no send request',async()=>{
  const h=communicationsHarness('queue');h.refresh();await settle();await h.button(h.view,'Preparar mensagem').dispatch('click');const form=h.dialogs.at(-1).body;form.querySelector('textarea').value='Mensagem de teste';
  const prepare=form.dispatch('submit'),duplicate=form.dispatch('submit');assert.equal(h.requests.length,3);assert.equal(h.requests[2].path,'/admin/communications/preview');assert.equal(h.requests[2].options.data.templateId,'mensagem');h.requests[2].resolve({preview:{id:'preview-a',tenantName:'Cliente teste',recipientMasked:'+55 •• •••••-9999',body:'Mensagem de teste',scheduledAt:''}});await Promise.all([prepare,duplicate]);assert.match(form.textContent,/Confira antes de colocar na fila/);assert.equal(h.requests.length,3);
  const queue=form.dispatch('submit');assert.equal(h.requests[3].path,'/admin/communications/queue');assert.deepEqual(JSON.parse(JSON.stringify(h.requests[3].options.data)),{previewId:'preview-a',confirm:true});h.deactivate();h.requests[3].resolve({message:{id:'message-a'}});await queue;assert.equal(h.requests.length,4);assert.ok(h.requests.every(row=>!row.path.endsWith('/send')));h.view.dispose();
});
test('prospect recipients are grouped separately, have no boleto option and only see their own registration invite',async()=>{
  const h=communicationsHarness('queue');
  const own={...invitation,id:'own-invite',businessName:'Prospect teste',prospectId:'prospect-a'};
  const foreign={...invitation,id:'other-invite',businessName:'Outro negócio',prospectId:'prospect-other'};
  h.refresh(0,{templates:[{id:'mensagem',kind:'message',name:'Mensagem',body:'Olá, {empresa}',variables:['empresa']},{id:'cadastro',kind:'registration',name:'Cadastro',body:'Seu link: {cadastro_link}',variables:['cadastro_link']}]},[own,foreign]);await settle();
  await h.button(h.view,'Preparar mensagem').dispatch('click');const form=h.dialogs.at(-1).body,selects=form.querySelectorAll('select'),recipient=selects[0],kind=selects[1],invite=selects[4];
  assert.deepEqual(recipient.querySelectorAll('optgroup').map(group=>group.getAttribute('label')),['Clientes cadastrados','Prospecção']);
  recipient.value='prospect:prospect-a';await recipient.dispatch('change');assert.ok(kind.querySelectorAll('option').every(option=>option.value!=='boleto'));
  kind.value='registration';await kind.dispatch('change');assert.ok(invite.querySelectorAll('option').some(option=>option.value==='own-invite'));assert.ok(invite.querySelectorAll('option').every(option=>option.value!=='other-invite'));
  invite.value='own-invite';const url=form.querySelectorAll('input').find(control=>control.type==='url');url.value='https://piritur.com.br/cadastro/#convite='+token;
  const preview=form.dispatch('submit');assert.equal(h.requests.length,3);const sent=h.requests[2].options.data;assert.equal(sent.prospectId,'prospect-a');assert.equal(Object.hasOwn(sent,'tenantId'),false);assert.equal(sent.registrationInviteId,'own-invite');assert.equal(sent.registrationUrl,url.value);assert.equal(sent.templateId,'cadastro');
  h.deactivate();h.requests[2].resolve({preview:{id:'preview-prospect',tenantName:'Prospect teste',recipientMasked:'+55 •• •••••-9999',body:'Cadastro',scheduledAt:''}});await preview;h.view.dispose();
});
test('messages can be prepared for a prospect before any tenant exists',async()=>{
  const h=communicationsHarness('queue',{tenants:[]});h.refresh();await settle();await h.button(h.view,'Preparar mensagem').dispatch('click');const form=h.dialogs.at(-1).body;
  assert.equal(form.querySelectorAll('select')[0].value,'prospect:prospect-a');form.querySelector('textarea').value='Vamos conversar?';const preview=form.dispatch('submit');assert.equal(h.requests[2].options.data.prospectId,'prospect-a');assert.equal(Object.hasOwn(h.requests[2].options.data,'tenantId'),false);h.deactivate();h.requests[2].resolve({preview:{id:'preview-prospect',tenantName:'Prospect teste',recipientMasked:'+55 •• •••••-9999',body:'Vamos conversar?',scheduledAt:''}});await preview;h.view.dispose();
});

test('a compact queue preserves the complete message for review and never sends merely by opening it',async()=>{
  const h=communicationsHarness('queue'),message='Detalhes para o cliente. '.repeat(90)+'<script>texto literal</script>';
  h.refresh(0,{queue:[{id:'queued-a',tenantId:'tenant-a',tenantName:'Cliente teste',kind:'boleto',recipientMasked:'+55 •• •••••-9999',body:message,status:'queued',createdAt:'2026-12-04T10:00:00Z'}]});await settle();
  const details=h.view.querySelector('.comm-message-details');assert.ok(details);assert.equal(details.getAttribute('open'),null);assert.ok(details.textContent.includes(message));
  assert.equal(h.requests.length,2);await h.button(h.view,'Enviar agora').dispatch('click');
  const confirmation=h.dialogs.at(-1).body;assert.ok(confirmation.textContent.includes(message));assert.equal(confirmation.querySelectorAll('script').length,0);
  assert.match(confirmation.textContent,/Cliente teste/);assert.equal(h.requests.length,2,'Reviewing a queue card cannot send');
  h.view.dispose();
});

test('template variables stay insertable from their disclosure and saving preserves the complete reviewed message',async()=>{
  const h=communicationsHarness('templates');h.refresh();await settle();await h.button(h.view,'Editar modelo').dispatch('click');
  const form=h.dialogs.at(-1).body,picker=form.querySelector('.comm-variable-picker'),body=form.querySelector('textarea');
  assert.ok(picker);assert.equal(picker.getAttribute('open'),null);assert.equal(h.requests.length,2);
  const original=body.value;body.selectionStart=body.value.length;body.selectionEnd=body.value.length;await h.button(picker,'{empresa}').dispatch('click');assert.equal(body.value,original+'{empresa}');
  const save=form.dispatch('submit');assert.equal(h.requests[2].path,'/admin/communications/templates/mensagem');assert.equal(h.requests[2].options.method,'PUT');assert.equal(h.requests[2].options.data.body,original+'{empresa}');
  h.deactivate();h.requests[2].resolve({template:{id:'mensagem'}});await save;h.view.dispose();
});
