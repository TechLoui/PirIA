import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
const source=readFileSync(new URL('../public/nagabot/tenant-branding.js',import.meta.url),'utf8');
const settle=()=>new Promise(resolve=>setImmediate(resolve));
function harness({canEdit=true,branding}={}){
  class Node{
    constructor(tag=''){this.tagName=tag.toUpperCase();this.children=[];this.attributes=new Map();this.events=new Map();this.className='';this.value='';this.type='';this.src='';this.alt='';this.loading='';this.disabled=false;this.hidden=false;this.required=false;this.checked=false;this.files=[];this.isConnected=true;this._text='';}
    get textContent(){return this._text+this.children.map(value=>value.textContent).join('');}set textContent(value){this.children=[];this._text=String(value);}set innerHTML(_){throw Error('Unsafe HTML');}
    append(...values){for(const value of values){value.parentNode=this;this.children.push(value);}}replaceChildren(...values){this.children=[];this._text='';this.append(...values);}setAttribute(key,value){this.attributes.set(key,String(value));}
    addEventListener(type,fn){this.events.set(type,[...(this.events.get(type)||[]),fn]);}async dispatch(type){await Promise.all((this.events.get(type)||[]).map(fn=>fn({target:this,currentTarget:this,preventDefault(){}})));}click(){return this.dispatch('click');}
    all(){return this.children.flatMap(value=>[value,...value.all()]);}querySelector(selector){return this.all().find(value=>selector.startsWith('.')?value.className.split(/\s+/).includes(selector.slice(1)):value.tagName.toLowerCase()===selector)||null;}
  }
  const requests=[],dialogs=[],toasts=[],revoked=[];let active=true,saved=0,closed=0;
  const document={createElement:tag=>new Node(tag),createTextNode:text=>{const value=new Node();value.textContent=text;return value;}};
  const window={PiriturPanelPaths:{resource:value=>value.startsWith('/api/')?'/painel'+value:value}};
  class BrowserURL extends URL{static createObjectURL(){return 'blob:local-logo';}static revokeObjectURL(value){revoked.push(value);}}
  vm.runInNewContext(source,{Node,document,window,URL:BrowserURL,FileReader:class{readAsDataURL(){this.result='data:image/png;base64,bG9nbw==';this.onload();}}});
  const api=(path,options)=>new Promise((resolve,reject)=>requests.push({path,options,resolve,reject}));
  const dialog={open(title,body){dialogs.push({title,body});},close(){closed++;const current=dialogs.at(-1);if(current){current.body.isConnected=false;for(const node of current.body.all())node.isConnected=false;}}};
  const tenant={id:'tenant-a',name:'Serra Colonial',branding};
  const view=window.PiriturTenantBranding.create({api,tenant,canEdit,dialog,isCurrent:()=>active,toast:value=>toasts.push(value),onSaved:async()=>{saved++;}});
  const button=(root,label)=>{const value=root.all().find(node=>node.tagName==='BUTTON'&&node.textContent===label);assert.ok(value,label);return value;};
  async function open(state=initial){const opening=view.open();assert.equal(requests.at(-1).path,'/tenants/tenant-a/branding');requests.at(-1).resolve(state);await opening;return dialogs.at(-1).body;}
  const controls=form=>{const values=form.all().filter(node=>node.tagName==='INPUT');return{file:values.find(node=>node.type==='file'),rights:values.find(node=>node.type==='checkbox'&&node.required),tone:values.find(node=>node.type==='checkbox'&&!node.required),credit:values.find(node=>node.type==='text')};};
  return{view,requests,dialogs,toasts,revoked,button,open,controls,dialog,mark:window.PiriturTenantBranding.mark,deactivate(){active=false;},get saved(){return saved;},get closed(){return closed;}};
}
const initial={branding:{version:'',logo:null},expectedVersion:'',limits:{maxBytes:8388608,acceptedMime:['image/jpeg','image/png','image/webp']},storage:{configured:true}};
const logo={id:'logo-1',url:'/api/piria/branding/tenant-a/logo-1',previewUrl:'/api/nagabot/tenants/tenant-a/branding/logo-1/content',width:1200,height:400,attribution:'Acervo da empresa',displayTone:'dark'};

test('tenant logos use their projected URLs without metadata reads and fail back to initials',async()=>{
  const h=harness({branding:{version:'v1',logo}});assert.equal(h.requests.length,0);const mark=h.mark({name:'Serra Colonial',branding:{logo}}),image=mark.querySelector('img'),fallback=mark.querySelector('.tb-monogram');assert.equal(image.src,'/painel/api/nagabot/tenants/tenant-a/branding/logo-1/content');assert.equal(image.hidden,false);assert.equal(fallback.hidden,false);assert.equal(fallback.textContent,'SC');await image.dispatch('load');assert.equal(image.hidden,false);assert.equal(fallback.hidden,true);await image.dispatch('error');assert.equal(image.hidden,true);assert.equal(fallback.hidden,false);
  for(const url of ['javascript:alert(1)','data:image/svg+xml,<svg/>','http://example.com/logo.png','https://127.0.0.1/logo.png'])assert.equal(h.mark({name:'Local',branding:{logo:{url}}}).querySelector('img'),null);
  h.view.dispose();
});

test('rendering or operator viewing does not start logo requests or expose upload controls',async()=>{
  const h=harness({canEdit:false});assert.equal(h.requests.length,0);assert.equal(h.view.all().some(node=>node.tagName==='BUTTON'),false);await h.view.open();assert.equal(h.requests.length,0);h.view.dispose();
  const admin=harness();assert.equal(admin.requests.length,0);await admin.open({...initial,storage:{configured:false,reason:'Storage pendente.'}});const form=admin.dialogs.at(-1).body;assert.match(form.textContent,/Storage pendente/);assert.equal(admin.button(form,'Continuar').disabled,true);await form.dispatch('submit');assert.equal(admin.requests.length,1);admin.view.dispose();
});

test('original logo upload is guided, requires rights and credit, uses branding CAS and prevents duplicate sends',async()=>{
  const h=harness(),form=await h.open(),{file,rights,tone,credit}=h.controls(form);file.files=[{name:'logo-original.png',type:'image/png',size:1200}];await file.dispatch('change');await form.dispatch('submit');assert.equal(h.requests.length,1);await form.dispatch('submit');assert.equal(h.requests.length,1);assert.match(form.textContent,/Informe o crédito/);
  credit.value='Acervo Serra Colonial';rights.checked=true;tone.checked=true;await tone.dispatch('change');const sending=form.dispatch('submit');await settle();const duplicate=form.dispatch('submit');await duplicate;assert.equal(h.requests.length,2);assert.deepEqual(JSON.parse(JSON.stringify(h.requests[1].options.data)),{base64:'bG9nbw==',mime:'image/png',attribution:'Acervo Serra Colonial',rightsConfirmed:true,displayTone:'dark',expectedVersion:''});assert.equal(h.requests[1].options.method,'POST');assert.equal(h.saved,0);assert.equal(h.toasts.length,0);
  h.requests[1].resolve({branding:{version:'v1',logo},expectedVersion:'v1',storage:{configured:true}});await sending;assert.equal(h.saved,1);assert.equal(h.toasts.length,1);assert.equal(h.closed,1);assert.deepEqual(h.revoked,['blob:local-logo']);assert.equal(h.requests.some(row=>row.path.includes('/media')||row.path.endsWith('/profile')),false);h.view.dispose();
});

test('invalid files do not create previews or uploads and a failed upload keeps the original selected',async()=>{
  const h=harness(),form=await h.open(),c=h.controls(form);for(const selected of [{name:'unsafe.svg',type:'image/svg+xml',size:100},{name:'large.png',type:'image/png',size:8388609}]){c.file.files=[selected];await c.file.dispatch('change');await form.dispatch('submit');assert.equal(h.requests.length,1);assert.equal(form.querySelector('.tb-selected-logo').hidden,true);}
  c.file.files=[{name:'logo.png',type:'image/png',size:1200}];await c.file.dispatch('change');await form.dispatch('submit');c.credit.value='Acervo';c.rights.checked=true;const sending=form.dispatch('submit');await settle();h.requests[1].reject(Error('Falha de conexão'));await sending;assert.match(form.textContent,/Falha de conexão/);assert.equal(c.file.files[0].name,'logo.png');assert.equal(c.credit.value,'Acervo');assert.equal(c.rights.checked,true);assert.equal(h.closed,0);assert.equal(h.saved,0);h.view.dispose();assert.deepEqual(h.revoked,['blob:local-logo']);
});

test('stale or closed logo editors cannot resume a different tenant or send after closing',async()=>{
  const h=harness();const opening=h.view.open();h.dialog.close();h.deactivate();h.requests[0].resolve(initial);await opening;assert.equal(h.requests.length,1);assert.equal(h.dialogs.length,1);h.view.dispose();
  const pending=harness(),form=await pending.open(),c=pending.controls(form);c.file.files=[{name:'logo.png',type:'image/png',size:100}];await c.file.dispatch('change');await form.dispatch('submit');c.credit.value='Acervo';c.rights.checked=true;pending.deactivate();pending.view.dispose();await form.dispatch('submit');assert.equal(pending.requests.length,1);assert.equal(pending.saved,0);assert.deepEqual(pending.revoked,['blob:local-logo']);
});

test('metadata must finish before choosing a logo or tone, and selecting a different file requires fresh rights confirmation',async()=>{
  const h=harness(),opening=h.view.open(),form=h.dialogs.at(-1).body,c=h.controls(form);
  for(const control of [c.file,c.tone,c.rights,c.credit,h.button(form,'Escolher logo')])assert.equal(control.disabled,true);
  assert.equal(h.button(form,'Cancelar').disabled,false);
  c.file.files=[{name:'before-metadata.png',type:'image/png',size:200}];await c.file.dispatch('change');assert.equal(form.querySelector('.tb-selected-logo').hidden,true);
  h.requests[0].resolve({...initial,branding:{version:'v1',logo},expectedVersion:'v1'});await opening;assert.equal(c.tone.disabled,false);assert.equal(c.tone.checked,true);
  c.file.files=[{name:'logo-a.png',type:'image/png',size:200}];await c.file.dispatch('change');await form.dispatch('submit');c.credit.value='Acervo do estabelecimento';c.rights.checked=true;await h.button(form,'Voltar').dispatch('click');
  c.file.files=[{name:'logo-b.png',type:'image/png',size:300}];await c.file.dispatch('change');assert.equal(c.rights.checked,false);await form.dispatch('submit');await form.dispatch('submit');assert.equal(h.requests.length,1);assert.match(form.textContent,/confirme a autorização/);
  c.rights.checked=true;c.tone.checked=false;await c.tone.dispatch('change');const sending=form.dispatch('submit');await settle();assert.equal(h.requests[1].options.data.displayTone,'light');assert.equal(h.requests[1].options.data.expectedVersion,'v1');h.requests[1].reject(Error('Simulação sem envio real'));await sending;h.view.dispose();
});
