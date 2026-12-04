import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';

const source=readFileSync(new URL('../public/nagabot/profile-ai-revisions.js',import.meta.url),'utf8');
const onboardingSource=readFileSync(new URL('../public/nagabot/client-onboarding.js',import.meta.url),'utf8');
const settle=()=>new Promise(resolve=>setImmediate(resolve));
function harness({canEdit=true,onboarding=false,compact=false}={}){
  class Node{
    constructor(tag=''){this.tagName=tag.toUpperCase();this.children=[];this.listeners=new Map();this.attributes=new Map();this.className='';this.value='';this.disabled=false;this.hidden=false;this.required=false;this.minLength=0;this.maxLength=0;this.isConnected=true;this._text='';}
    get textContent(){return this._text+this.children.map(node=>node.textContent).join('');}set textContent(value){this.children=[];this._text=String(value);}
    set innerHTML(_){throw Error('Unsafe HTML');}
    append(...children){this.children.push(...children);}replaceChildren(...children){this.children=[];this._text='';this.append(...children);}
    setAttribute(name,value){this.attributes.set(name,String(value));}
    addEventListener(name,callback){this.listeners.set(name,[...(this.listeners.get(name)||[]),callback]);}
    async dispatch(name){await Promise.all((this.listeners.get(name)||[]).map(callback=>callback({preventDefault(){},currentTarget:this,target:this})));}
    all(){return this.children.flatMap(child=>[child,...child.all()]);}
    checkValidity(){return !this.required||this.value.trim().length>=this.minLength;}reportValidity(){this.reported=true;return this.checkValidity();}focus(){this.focused=true;}
  }
  const document={createElement:tag=>new Node(tag),createTextNode:value=>{const result=new Node();result.textContent=value;return result;}};
  const requests=[],dialogs=[],toasts=[],actions=[];let active=true,closed=0,saved=0,uuid=0;
  const window={};vm.runInNewContext(onboarding?onboardingSource:source,{document,window,URL,queueMicrotask,crypto:{randomUUID:()=>`11111111-1111-4111-8111-${String(++uuid).padStart(12,'0')}`}});
  const api=(path,options)=>new Promise((resolve,reject)=>requests.push({path,options,resolve,reject}));
  const dialog={open(title,body){dialogs.push({title,body});},close(){closed++;const last=dialogs.at(-1);if(last){last.body.isConnected=false;last.body.all().forEach(node=>node.isConnected=false);}}};
  const card=(onboarding?window.PiriturClientOnboarding:window.PiriturProfileAI).create({api,tenantId:'tenant-a',tenantName:'Empresa A',canEdit,compact,dialog,isCurrent:()=>active,toast:message=>toasts.push(message),onSaved:async()=>{saved++;},onAction:item=>actions.push(item)});
  const find=(root,tag,label)=>{const value=root.all().find(node=>node.tagName===tag&&(!label||node.textContent===label));assert.ok(value,tag+' '+(label||''));return value;};
  async function open(){const opening=find(card,'BUTTON','Atualizar informações com a IA').dispatch('click');assert.equal(requests[0].path,'/tenants/tenant-a/profile');requests[0].resolve({profile:{version:'profile-v1'}});await opening;return dialogs.at(-1).body;}
  return {card,requests,dialogs,toasts,actions,find,open,dialog,deactivate(){active=false;},get saved(){return saved;},get closed(){return closed;}};
}
const preview={id:'revision-a',expectedVersion:'profile-v1',expiresAt:'2026-12-04T16:00:00Z',changes:[{field:'serviceNotes',label:'Atendimento',before:'Café até 9h.',after:'Café até 10h. Não aceitamos pets.'}]};

test('operators cannot enter profile AI editing and rendering never calls the model',()=>{
  const denied=harness({canEdit:false});assert.equal(denied.card,null);assert.equal(denied.requests.length,0);
  const h=harness();assert.equal(h.requests.length,0);assert.match(h.card.textContent,/Confira a proposta antes de salvar/);h.card.dispose();
});

test('preview is explicit and tenant-scoped, renders literal diffs, and applies exactly once only after confirmation',async()=>{
  const h=harness(),form=await h.open(),instruction=h.find(form,'TEXTAREA');
  assert.equal(h.requests.length,1);instruction.value='O café vai até 10h e não aceitamos pets.';await instruction.dispatch('input');
  const first=form.dispatch('submit'),duplicate=form.dispatch('submit');assert.equal(h.requests.length,2);assert.equal(h.toasts.length,0);assert.equal(h.saved,0);
  assert.equal(h.requests[1].path,'/tenants/tenant-a/profile/ai-revisions/preview');
  assert.deepEqual(JSON.parse(JSON.stringify(h.requests[1].options.data)),{instruction:instruction.value,expectedVersion:'profile-v1',requestId:'11111111-1111-4111-8111-000000000002'});
  h.requests[1].resolve({preview:{...preview,changes:[{...preview.changes[0],after:'<script>literal</script> Café até 10h.'}]}});await Promise.all([first,duplicate]);
  assert.match(form.textContent,/<script>literal<\/script>/);assert.equal(form.all().some(node=>node.tagName==='SCRIPT'),false);assert.match(form.textContent,/Mudanças na vitrine pública seguem a revisão/);assert.equal(h.saved,0);
  const saving=form.dispatch('submit'),again=form.dispatch('submit');assert.equal(h.requests.length,3);assert.equal(h.requests[2].path,'/tenants/tenant-a/profile/ai-revisions/revision-a/apply');assert.deepEqual(JSON.parse(JSON.stringify(h.requests[2].options.data)),{expectedVersion:'profile-v1',confirm:true});assert.equal(h.closed,0);
  h.requests[2].resolve({profile:{version:'profile-v2'},revisionId:'revision-a'});await Promise.all([saving,again]);assert.equal(h.closed,1);assert.equal(h.saved,1);assert.equal(h.toasts.length,1);assert.match(h.toasts[0],/próximos atendimentos/);h.card.dispose();
});

test('returning to the instruction preserves it and requires another reviewed preview',async()=>{
  const h=harness(),form=await h.open(),instruction=h.find(form,'TEXTAREA');instruction.value='Alterar café para 10h.';
  let work=form.dispatch('submit');h.requests[1].resolve({preview});await work;await h.find(form,'BUTTON','Editar instrução').dispatch('click');assert.equal(instruction.value,'Alterar café para 10h.');
  work=form.dispatch('submit');assert.equal(h.requests[2].path,'/tenants/tenant-a/profile/ai-revisions/preview');assert.notEqual(h.requests[2].options.data.requestId,h.requests[1].options.data.requestId);h.requests[2].resolve({preview:{...preview,id:'revision-b'}});await work;assert.equal(h.saved,0);h.card.dispose();
});

test('unknown fields and mismatched versions cannot become an applicable proposal',async()=>{
  for(const invalid of [{...preview,changes:[{field:'salesEnabled',before:'false',after:'true'}]},{...preview,expectedVersion:'another-profile'}]){
    const h=harness(),form=await h.open();h.find(form,'TEXTAREA').value='Ativar tudo por favor.';const work=form.dispatch('submit');h.requests[1].resolve({preview:invalid});await work;assert.match(form.textContent,/proposta|campo inválido/);assert.equal(h.requests.length,2);assert.equal(h.find(form,'BUTTON','Preparar proposta').disabled,false);assert.equal(h.saved,0);h.card.dispose();
  }
});

test('server conflicts stay visible without claiming success or losing the review',async()=>{
  const h=harness(),form=await h.open();h.find(form,'TEXTAREA').value='Café até 10h.';let work=form.dispatch('submit');h.requests[1].resolve({preview});await work;
  work=form.dispatch('submit');h.requests[2].reject(Error('O perfil mudou. Atualize antes de aplicar.'));await work;assert.match(form.textContent,/O perfil mudou/);assert.equal(h.find(form,'BUTTON','Confirmar e salvar').disabled,false);assert.equal(h.closed,0);assert.equal(h.saved,0);assert.equal(h.toasts.length,0);h.card.dispose();
});

test('closing or switching tenants prevents late responses from reopening or saving the dialog',async()=>{
  const h=harness(),form=await h.open();h.find(form,'TEXTAREA').value='Café até 10h.';const work=form.dispatch('submit');h.dialog.close();h.deactivate();h.card.dispose();h.requests[1].resolve({preview});await work;await form.dispatch('submit');assert.equal(h.requests.length,2);assert.equal(h.dialogs.length,1);assert.equal(h.toasts.length,0);assert.equal(h.saved,0);
  const stale=harness();const opening=stale.find(stale.card,'BUTTON','Atualizar informações com a IA').dispatch('click');stale.dialog.close();stale.requests[0].resolve({profile:{version:'profile-v1'}});await opening;assert.equal(stale.requests.length,1);assert.equal(stale.dialogs.length,1);stale.card.dispose();await settle();
});

const onboardingModel={profileVersion:'profile-v1',officialChannelConfirmed:false,profile:{photos:[],website:'https://empresa.example/',instagram:''},requests:[
  {id:'photos',label:'Envie fotos do seu estabelecimento',details:'Fotos do seu acervo, com autorização de uso.',action:'media'},
  {id:'official-channel',label:'Informe seu canal oficial',details:'Site ou Instagram da empresa.',action:'profile'},
  {id:'review-information',label:'Revise as informações pesquisadas',details:'Confira os dados do seu negócio.',action:'profile'},
]};
test('client pending requests appear after one scoped read with actionable items and no model calls',async()=>{
  const denied=harness({canEdit:false,onboarding:true});assert.equal(denied.card,null);await settle();assert.equal(denied.requests.length,0);
  const h=harness({onboarding:true});await settle();assert.equal(h.requests.length,1);assert.equal(h.requests[0].path,'/tenants/tenant-a/onboarding');h.requests[0].resolve(onboardingModel);await settle();assert.equal(h.card.hidden,false);assert.match(h.card.textContent,/3 pendências/);assert.match(h.card.textContent,/Envie fotos/);
  await h.find(h.card,'BUTTON','Enviar fotos').dispatch('click');assert.equal(h.actions[0].action,'media');assert.equal(h.requests.length,1);assert.equal(h.toasts.length,0);h.card.dispose();
});
test('confirming a channel requires explicit review and server acknowledgement with the current profile version',async()=>{
  const h=harness({onboarding:true});await settle();h.requests[0].resolve(onboardingModel);await settle();await h.find(h.card,'BUTTON','Confirmar canal').dispatch('click');assert.equal(h.requests.length,1);const body=h.dialogs.at(-1).body;assert.match(body.textContent,/https:\/\/empresa.example\//);
  const confirming=h.find(body,'BUTTON','Confirmar meu canal').dispatch('click'),duplicate=h.find(body,'BUTTON','Confirmar meu canal').dispatch('click');assert.equal(h.requests.length,2);assert.equal(h.requests[1].path,'/tenants/tenant-a/onboarding/official-channel/ack');assert.deepEqual(JSON.parse(JSON.stringify(h.requests[1].options.data)),{confirm:true,expectedVersion:'profile-v1'});assert.equal(h.toasts.length,0);
  h.requests[1].resolve({...onboardingModel,officialChannelConfirmed:true,requests:onboardingModel.requests.filter(item=>item.id!=='official-channel')});await Promise.all([confirming,duplicate]);assert.match(h.card.textContent,/2 pendências/);assert.equal(h.toasts.length,1);assert.equal(h.saved,1);h.card.dispose();
});
test('completed requests disappear and invalid actions or unsafe channels cannot be acknowledged',async()=>{
  const h=harness({onboarding:true});await settle();h.requests[0].resolve({...onboardingModel,profile:{website:'javascript:alert(1)'},requests:[onboardingModel.requests[1],{id:'bad',label:'Wrong',action:'admin'}]});await settle();assert.match(h.card.textContent,/1 pendência/);assert.equal(h.card.all().some(node=>node.tagName==='BUTTON'&&node.textContent==='Confirmar canal'),false);assert.equal(h.card.textContent.includes('Wrong'),false);
  const reload=h.card.reload();await settle();h.requests[1].resolve({...onboardingModel,requests:[]});await reload;assert.equal(h.card.hidden,true);assert.equal(h.card.textContent,'');h.card.dispose();
});

test('the first-screen checklist stays compact until requested without additional provider or API calls',async()=>{
  const h=harness({onboarding:true,compact:true});await settle();h.requests[0].resolve(onboardingModel);await settle();assert.match(h.card.textContent,/3 pendências/);assert.doesNotMatch(h.card.textContent,/Envie fotos do seu estabelecimento/);const toggle=h.find(h.card,'BUTTON','Ver pendências');assert.equal(toggle.attributes.get('aria-expanded'),'false');
  await toggle.dispatch('click');assert.match(h.card.textContent,/Envie fotos do seu estabelecimento/);assert.equal(h.requests.length,1);await h.find(h.card,'BUTTON','Recolher').dispatch('click');assert.doesNotMatch(h.card.textContent,/Envie fotos do seu estabelecimento/);assert.equal(h.requests.length,1);h.card.dispose();
});

test('logo requests have their own action and compact previews count all pending items without silently dropping the rest',async()=>{
  const h=harness({onboarding:true,compact:true});await settle();h.requests[0].resolve({...onboardingModel,requests:[{id:'logo',label:'Envie sua logo original',details:'Use a marca da empresa.',action:'branding'},...onboardingModel.requests]});await settle();assert.match(h.card.textContent,/4 pendências/);await h.find(h.card,'BUTTON','Ver pendências').dispatch('click');await h.find(h.card,'BUTTON','Enviar logo').dispatch('click');assert.equal(h.actions[0].action,'branding');assert.doesNotMatch(h.card.textContent,/Revise as informações pesquisadas/);await h.find(h.card,'BUTTON','Ver mais 1 pendência').dispatch('click');assert.match(h.card.textContent,/Revise as informações pesquisadas/);assert.equal(h.requests.length,1);h.card.dispose();
});
