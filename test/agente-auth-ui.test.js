import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { randomBytes } from 'node:crypto';
import { load } from 'cheerio';

const html = fs.readFileSync(new URL('../public/reservapiri/index.html', import.meta.url), 'utf8');
const script = fs.readFileSync(new URL('../public/reservapiri/app.js', import.meta.url), 'utf8');
const deploymentScript = fs.readFileSync(new URL('../public/reservapiri/deployment.js', import.meta.url), 'utf8');
const session = { authenticated: true, user: { email: 'qa@example.test', role: 'admin' } };
const panel = { settings: { enabled: true }, properties: [], conversations: [], leads: [], bookings: [], integrations: {} };
const integrationFixture = () => ({...structuredClone(panel),settings:{enabled:true,deepseekConfigured:true},whatsapp:{status:'connected'},properties:[{id:'casa-a',name:'Casa A',apiConfigured:true,pmsWriteEnabled:false,pricing:{configured:true,status:'configured',verified:false}},{id:'casa-b',name:'Casa B',apiConfigured:true,pricing:{status:'unavailable',lastCheckedAt:'2026-12-02T15:00:00.000Z',lastError:{code:'ARTAX_API_UNAVAILABLE',message:'A API da propriedade não respondeu.'}}}],integrations:{payments:{mode:'live',liveEnabled:true,pix:{configured:true,status:'configured',verified:false},card:{configured:true,status:'configured',verified:false}},auth:{configured:true,status:'configured',verified:false},storage:{provider:'firestore',projectId:'grupo-zanotto',status:'configured',verified:true,lastCheckedAt:'2026-12-02T15:00:00.000Z'},deepseek:{configured:true,status:'configured',verified:false}}});

// Run the real browser handlers against the published HTML, with only DOM and transport substitutes.
function harness({hostinger=false}={}) {
  const dom = load(html), wrappers = new WeakMap(), requests = [], responses = [], removedKeys = [], scheduled = new Map();
  if(hostinger)dom('head').append('<meta name="agente-hosting" content="hostinger-root">');
  let timer = 0;
  function wrap(node) {
    if (!node) return null;
    if (wrappers.has(node)) return wrappers.get(node);
    const el = dom(node), handlers = new Map();
    const toggleAttr = (name, value) => value ? el.attr(name, '') : el.removeAttr(name);
    const obj = {
      _node: node,
      get id() { return el.attr('id'); },
      get className() { return el.attr('class') || ''; }, set className(value) { el.attr('class', value); },
      get src() { return el.attr('src') || ''; }, set src(value) { el.attr('src', value); },
      get alt() { return el.attr('alt') || ''; }, set alt(value) { el.attr('alt', value); },
      get parentNode() { return wrap(node.parent); },
      get firstElementChild() { return wrap(el.children().get(0)); },
      get value() { return el.val() ?? ''; }, set value(value) { el.val(value); },
      get type() { return el.attr('type') || 'text'; }, set type(value) { el.attr('type', value); },
      get hidden() { return el.attr('hidden') !== undefined; }, set hidden(value) { toggleAttr('hidden', value); },
      get disabled() { return el.attr('disabled') !== undefined; }, set disabled(value) { toggleAttr('disabled', value); },
      get checked() { return el.attr('checked') !== undefined; }, set checked(value) { toggleAttr('checked', value); },
      get textContent() { return el.text(); }, set textContent(value) { el.text(value); },
      get innerHTML() { return el.html(); }, set innerHTML(value) { el.html(value); },
      get dataset() { const name = key => 'data-' + String(key).replace(/[A-Z]/g, c => '-' + c.toLowerCase()); return new Proxy({}, { get: (_target, key) => el.attr(name(key)), set: (_target, key, value) => { el.attr(name(key), String(value)); return true; } }); },
      classList: {
        toggle(name, force) { const add = force ?? !el.hasClass(name); if (add) el.addClass(name); else el.removeClass(name); return add; },
        add(name) { el.addClass(name); }, remove(name) { el.removeClass(name); }, contains(name) { return el.hasClass(name); },
      },
      setAttribute(name, value) { el.attr(name, String(value)); }, removeAttribute(name) { el.removeAttr(name); },
      getAttribute(name) { return el.attr(name) ?? null; },
      addEventListener(name, fn) { handlers.set(name, fn); },
      dispatch(name) { return handlers.get(name)?.({ preventDefault() {}, currentTarget: obj, target: obj }); },
      querySelector(selector) { return wrap(el.find(selector).get(0)); },
      querySelectorAll(selector) { return el.find(selector).toArray().map(wrap); },
      closest(selector) { return wrap(el.closest(selector).get(0)); },
      append(...children) { children.forEach(child => el.append(child?._node || child)); },
      replaceChildren() { el.empty(); }, reportValidity() { return true; }, focus() {},
      close() { el.removeAttr('open'); }, showModal() { el.attr('open', ''); },
    };
    wrappers.set(node, obj);
    return obj;
  }
  const find = selector => wrap(dom(selector).get(0));
  const location = { origin: 'https://qa.example.test', pathname:'/', search:'', hash: '' };
  const context = vm.createContext({
    document: { querySelector: find, querySelectorAll: selector => dom(selector).toArray().map(wrap), getElementById: id => find(`#${id}`), createElement: tag => wrap(dom(`<${tag}></${tag}>`).get(0)), createTextNode: value => dom('<span></span>').text(value).contents().get(0), addEventListener() {}, hidden: false },
    window: { addEventListener() {}, scrollTo() {} }, location,
    history: { replaceState(_state, _unused, hash) { location.hash = hash; } },
    sessionStorage: { removeItem(key) { removedKeys.push(key); }, getItem() { assert.fail('Credenciais não devem ser lidas do armazenamento do navegador'); }, setItem() { assert.fail('Credenciais não devem ser salvas no navegador'); } },
    fetch: async (url, options) => {
      requests.push({ url, options });
      assert.equal(options.credentials, 'same-origin');
      assert.ok(!Object.keys(options.headers).some(name => name.toLowerCase() === 'authorization'));
      const next = responses.shift();
      assert.ok(next, `Resposta não preparada para ${url}`);
      const { status = 200, body = {}, gate, networkError, jsonError } = next;
      if (networkError) throw new TypeError('Private transport diagnostics must not reach the UI');
      if (gate) await new Promise((resolve,reject)=>{const aborted=()=>reject(Object.assign(new Error('aborted'),{name:'AbortError'}));options.signal.addEventListener('abort',aborted,{once:true});if(options.signal.aborted)aborted();gate.then(()=>{options.signal.removeEventListener('abort',aborted);resolve();});});
      return { ok: status >= 200 && status < 300, status, json: async () => { if(jsonError)throw new SyntaxError('invalid fixture JSON');return body; } };
    },
    setTimeout(fn,delay) { const id=++timer;scheduled.set(id,{fn,delay});return id; }, clearTimeout(id) { scheduled.delete(id); }, URL, Blob, AbortController, Intl, Date, console,
  });
  assert.match(script, /\nrestoreSession\(\);/);
  if(hostinger)vm.runInContext(deploymentScript,context);
  vm.runInContext(script.replace(/\nrestoreSession\(\);/, '\n'), context);
  vm.runInContext('renderState = () => {};', context);
  return {
    find, requests, removedKeys, run: expression => vm.runInContext(expression, context),
    respond(body = {}, status = 200, gate, extra = {}) { responses.push({ body, status, gate, ...extra }); },
    failNetwork() { responses.push({ networkError:true }); },
    runLastTimer(delay) { const entry=[...scheduled].reverse().find(([,value])=>value.delay===delay);assert.ok(entry,`Timer de ${delay}ms ausente`);scheduled.delete(entry[0]);return entry[1].fn(); },
    async signIn() { this.respond(session); this.respond(structuredClone(panel)); await this.run('restoreSession()'); },
  };
}

test('login usa campos acessíveis sem credenciais preenchidas nem token no navegador', () => {
  const dom = load(html);
  assert.equal(dom('#login-email').attr('type'), 'email');
  assert.equal(dom('#login-email').attr('autocomplete'), 'username');
  assert.equal(dom('#login-password').attr('type'), 'password');
  assert.equal(dom('#login-password').attr('autocomplete'), 'current-password');
  for (const id of ['login-email', 'login-password']) assert.equal(dom(`#${id}`).attr('value'), undefined);
  assert.equal(dom('#admin-token').length, 0);
  assert.doesNotMatch(script, /Bearer\s|sessionStorage\.(?:getItem|setItem)|localStorage\./);
  assert.deepEqual(harness().removedKeys, ['reservapiri.adminToken']);
  assert.doesNotMatch(script, /\b\d{11,14}\b/, 'Contatos privados não devem estar no JavaScript público');
});

test('pacote Hostinger autentica e carrega fotos pelo gateway sem mudar a API Node',async()=>{
  const h=harness({hostinger:true});await h.signIn();
  assert.deepEqual(h.requests.map(request=>new URL(request.url,'https://qa.example.test').searchParams.get('path')),['/api/agente/admin/auth/session','/api/agente/admin/state']);
  assert.ok(h.requests.every(request=>request.url.startsWith('/proxy.php?path=')));
  const photo=h.run("photoUrl({id:'casa-a',photos:['https://images.example.test/a.jpg']})");
  const decoded=new URL(photo,'https://qa.example.test').searchParams.get('path');
  assert.match(decoded,/^\/api\/agente\/admin\/properties\/casa-a\/photos\/0\?variant=thumbnail&v=[a-z0-9]+$/);
  assert.equal(h.run("checkoutUrl({checkoutUrl:'https://qa.example.test/agente/checkout/legacy-token',token:'legacy-token'})"),'https://qa.example.test/checkout.html?token=legacy-token');
  assert.equal(h.run("checkoutUrl({checkoutUrl:'https://qa.example.test/checkout.html?token=query-token'})"),'https://qa.example.test/checkout.html?token=query-token');
  assert.equal(h.run("checkoutUrl({checkoutUrl:'https://external.example.test/checkout.html?token=query-token'})"),'');
});

test('integrações distinguem credencial, prova de acesso, erro por casa e atenção no pagamento', () => {
  const h=harness(),fixture=integrationFixture();
  fixture.integrations.payments.card={configured:true,status:'attention',verified:true,lastError:{kind:'payment',severity:'warning',code:'card_declined',message:'O cartão foi recusado.'},verification:{status:'verified',checkedAt:'2026-12-02T15:00:00.000Z'}};
  h.run(`state=${JSON.stringify(fixture)};renderIntegrations();`);
  assert.equal(h.find('#integrations-list').querySelectorAll('.integration-service').length,8);
  assert.equal(h.find('[data-integration-id=itau] .badge').textContent,'Configurada');
  assert.equal(h.find('[data-integration-id=deepseek] .badge').classList.contains('badge-neutral'),true);
  assert.equal(h.find('[data-integration-id=auth] .badge').classList.contains('badge-neutral'),true);
  assert.equal(h.find('[data-integration-id=firestore] .badge').textContent,'Acesso verificado');
  assert.equal(h.find('[data-integration-id=whatsapp] .badge').textContent,'Conectado');
  assert.equal(h.find('[data-integration-id="artax:casa-a"] .badge').textContent,'Configurada');
  assert.equal(h.find('[data-integration-id="artax:casa-b"] .badge').textContent,'Com erro');
  assert.match(h.find('[data-integration-id="artax:casa-b"]').textContent,/ARTAX_API_UNAVAILABLE/);
  assert.equal(h.find('[data-integration-id=rede] .badge').classList.contains('badge-amber'),true);
  assert.match(h.find('[data-integration-id=rede]').textContent,/Atenção no pagamento/);
  assert.match(h.find('[data-integration-id=rede]').textContent,/Acesso bancário verificado/);
  assert.equal(h.find('[data-integration-id=rede] time').getAttribute('datetime'),'2026-12-02T15:00:00.000Z');
  assert.equal(h.find('#integrations-summary').textContent,'1 com erro · 1 requer atenção');
  assert.equal(h.find('#integrations-list').getAttribute('tabindex'),'0');
  h.run("state.integrations.payments.pix={configured:true,environment:'sandbox',status:'verified',verified:true};renderIntegrations();");
  assert.equal(h.find('[data-integration-id=itau] .badge').classList.contains('badge-amber'),true);
  assert.match(h.find('[data-integration-id=itau]').textContent,/Ambiente de testes/);
  assert.match(h.find('[data-integration-id=itau]').textContent,/não valida produção/);
  assert.equal(h.find('#integrations-summary').textContent,'1 com erro · 2 requerem atenção');
  assert.equal(h.requests.length,0);
});

test('verificação bancária é manual, sem duplicação, tem cooldown e resiste a polling anterior',async()=>{
  const h=harness();await h.signIn();const fixture=integrationFixture();
  h.run(`state=${JSON.stringify(fixture)};renderState=()=>renderIntegrations();renderIntegrations();`);
  let release;const gate=new Promise(resolve=>{release=resolve;});
  h.respond(structuredClone(fixture),200,gate);const polling=h.run('refresh()');
  const result={mode:'live',liveEnabled:true,pix:{configured:true,verified:true,status:'verified',verification:{status:'verified',checkedAt:'2026-12-02T15:10:00.000Z'}},card:{configured:true,verified:false,status:'failed',lastError:{kind:'integration',severity:'error',code:'REDE_AUTH_FAILED',message:'Não foi possível autenticar na Rede.'},verification:{status:'failed',checkedAt:'2026-12-02T15:10:00.000Z'}}};
  h.respond(result);
  const first=h.find('#check-payment-integrations').dispatch('click');
  await h.find('#check-payment-integrations').dispatch('click');
  assert.equal(h.find('#check-payment-integrations').disabled,true);
  await first;
  release();await polling;
  const checks=h.requests.filter(request=>request.url.endsWith('/integrations/payments/check'));
  assert.equal(checks.length,1);assert.equal(checks[0].options.method,'POST');assert.deepEqual(JSON.parse(checks[0].options.body),{provider:'all'});
  assert.equal(h.run('state.integrations.payments.pix.verified'),true);
  assert.equal(h.find('[data-integration-id=itau] .badge').textContent,'Acesso verificado');
  assert.equal(h.find('[data-integration-id=rede] .badge').textContent,'Com erro');
  assert.match(h.find('#integrations-feedback').textContent,/serviços com erro/);
  assert.equal(h.find('#check-payment-integrations').disabled,true);
  await h.find('#check-payment-integrations').dispatch('click');
  assert.equal(h.requests.filter(request=>request.url.endsWith('/integrations/payments/check')).length,1);
});

test('respostas de diagnóstico após logout não restauram dados nem mensagens do painel',async()=>{
  for(const [call,result] of [['checkPaymentIntegrations()',integrationFixture().integrations.payments],['checkDeepSeekIntegration()',{deepseek:{status:'verified',verified:true,configured:true}}]]){
    const h=harness();await h.signIn();h.run(`state=${JSON.stringify(integrationFixture())};renderIntegrations();`);
    let release;const gate=new Promise(resolve=>{release=resolve;});h.respond(result,200,gate);
    const checking=h.run(call);h.respond({authenticated:false});await h.run('logout()');release();await checking;
    assert.equal(h.run('state'),null);assert.equal(h.find('#integrations-list').textContent,'');assert.equal(h.find('#integrations-feedback').textContent,'');assert.equal(h.find('#state-refresh-banner').hidden,true);
  }
});

test('verificação DeepSeek é manual, deduplicada e não envia chave nem pede completion',async()=>{
  const h=harness();await h.signIn();h.run(`state=${JSON.stringify(integrationFixture())};renderIntegrations();`);
  let release;const gate=new Promise(resolve=>{release=resolve;});h.respond({deepseek:{configured:true,status:'verified',verified:true,lastCheckedAt:'2026-12-02T15:00:00.000Z'}},200,gate);
  const pending=h.find('#check-deepseek-integration').dispatch('click');await h.find('#check-deepseek-integration').dispatch('click');
  assert.equal(h.find('#check-deepseek-integration').disabled,true);release();await pending;
  const requests=h.requests.filter(request=>request.url.endsWith('/admin/integrations/check'));
  assert.equal(requests.length,1);assert.deepEqual(JSON.parse(requests[0].options.body),{provider:'deepseek'});
  assert.equal(h.find('[data-integration-id=deepseek] .badge').textContent,'Acesso verificado');
  assert.equal(h.find('#check-deepseek-integration').disabled,true);assert.match(h.find('#integrations-feedback').textContent,/sem gerar uma conversa/);
  assert.ok(!h.requests.some(request=>request.url.includes('/payments/check')||request.url.includes('completion')));
});

test('diagnóstico indisponível identifica resultados anteriores sem declarar banco offline',async()=>{
  const h=harness();await h.signIn();const fixture=integrationFixture();fixture.integrations.payments.pix={configured:true,status:'verified',verified:true,lastCheckedAt:'2026-12-02T15:00:00.000Z'};h.run(`state=${JSON.stringify(fixture)};renderIntegrations();`);
  h.respond({error:'Diagnóstico temporariamente indisponível.'},503);await h.run('checkPaymentIntegrations()');
  assert.equal(h.find('#state-refresh-banner').hidden,false);assert.equal(h.find('[data-integration-id=itau] .badge').textContent,'Verificação anterior');assert.equal(h.find('[data-integration-id=itau] .badge').classList.contains('badge-green'),false);
  assert.equal(h.run('state.integrations.payments.pix.verified'),true);assert.match(h.find('#integrations-feedback').textContent,/temporariamente indisponível/);
});

test('401 durante diagnóstico encerra a sessão e não deixa feedback privado',async()=>{
  const h=harness();await h.signIn();h.run(`state=${JSON.stringify(integrationFixture())};renderIntegrations();`);
  h.respond({error:'Sessão expirada'},401);await h.run('checkPaymentIntegrations()');
  assert.equal(h.run('sessionAuthenticated'),false);assert.equal(h.run('paymentCheck'),null);assert.equal(h.find('#app-shell').hidden,true);assert.equal(h.find('#integrations-feedback').textContent,'');
});

test('falha de rede mantém dados identificados como antigos e recuperação limpa o banner',async()=>{
  const h=harness();await h.signIn();const fixture=integrationFixture();h.run(`state=${JSON.stringify(fixture)};renderState=()=>renderIntegrations();renderIntegrations();`);
  h.failNetwork();await h.run('refresh()');
  assert.equal(h.find('#state-refresh-banner').hidden,false);assert.match(h.find('#state-refresh-detail').textContent,/Última atualização/);assert.doesNotMatch(h.find('#state-refresh-detail').textContent,/Private transport/);
  assert.equal(h.find('#integrations-list').querySelectorAll('.badge-green').length,0);assert.equal(h.run('state.properties.length'),2);
  h.respond(structuredClone(fixture));await h.find('#retry-state-refresh').dispatch('click');
  assert.equal(h.find('#state-refresh-banner').hidden,true);assert.equal(h.find('#app-shell').classList.contains('has-stale-state'),false);assert.equal(h.find('[data-integration-id=firestore] .badge').classList.contains('badge-green'),true);
});

test('resposta inválida e timeout de polling preservam o estado e mostram erro recuperável',async()=>{
  const h=harness();await h.signIn();h.run(`state=${JSON.stringify(integrationFixture())};renderState=()=>renderIntegrations();renderIntegrations();`);
  h.respond({},200,undefined,{jsonError:true});await h.run('refresh()');assert.match(h.find('#state-refresh-detail').textContent,/resposta inválida/);assert.equal(h.run('state.properties.length'),2);
  const gate=new Promise(()=>{});h.respond({},200,gate);const pending=h.run('refresh()');h.runLastTimer(12000);await pending;
  assert.match(h.find('#state-refresh-detail').textContent,/demorou para responder/);assert.equal(h.find('#state-refresh-banner').hidden,false);assert.equal(h.find('#retry-state-refresh').disabled,false);
});

test('restrição de contato usa somente os dados administrativos recebidos após autenticar', () => {
  const h = harness();
  h.run('state = {settings:{enabled:true},whatsapp:{}}; renderRepliesControls();');
  assert.equal(h.find('#bot-allowed-contact').hidden, true);
  h.run("state.settings.allowedPhones = ['5511000000000']; renderRepliesControls();");
  assert.equal(h.find('#bot-allowed-contact').hidden, false);
  assert.match(h.find('#bot-allowed-contact').textContent, /\+5511000000000/);
});

test('capas usam somente a foto da própria propriedade pelo cache autenticado e preservam o original no editor', () => {
  const h = harness();
  h.run("state = {properties:[{id:'casa-a',name:'Casa A',photos:['https://images.example.test/a.jpg']},{id:'casa-b',name:'Casa B',photos:[{url:'https://images.example.test/b.jpg'}]}]}; renderProperties();");
  const a = h.find('#properties-list article:nth-child(1) img'), b = h.find('#properties-list article:nth-child(2) img');
  assert.match(a.src, /^\/api\/agente\/admin\/properties\/casa-a\/photos\/0\?variant=thumbnail&v=[a-z0-9]+$/);
  assert.match(b.src, /^\/api\/agente\/admin\/properties\/casa-b\/photos\/0\?variant=thumbnail&v=[a-z0-9]+$/);
  assert.equal(a.getAttribute('loading'), 'lazy');
  assert.equal(a.getAttribute('decoding'), 'async');
  assert.equal(a.getAttribute('width'), '960');
  assert.equal(a.getAttribute('height'), '600');
  h.run("openProperty('casa-b');");
  assert.equal(h.find('#property-photos').value, 'https://images.example.test/b.jpg');
  const before = b.src;
  h.run("state.properties[1].photos[0].url = 'https://images.example.test/updated.jpg'; renderProperties();");
  const after = h.find('#properties-list article:nth-child(2) img').src;
  assert.notEqual(new URL(before, 'https://qa.example.test').searchParams.get('v'), new URL(after, 'https://qa.example.test').searchParams.get('v'));
  assert.equal(h.requests.length, 0);
});

test('atualização de estado conserva a foto e falha mostra fallback sem reiniciar a requisição', () => {
  const h = harness();
  h.run("state = {properties:[{id:'casa-a',name:'Casa A',photos:['https://images.example.test/a.jpg']}]}; renderProperties();");
  const image = h.find('#properties-list img'), frame = image.closest('[data-image-frame]');
  h.run('renderProperties();');
  assert.equal(h.find('#properties-list img'), image);
  image.dispatch('error');
  assert.equal(image.hidden, true);
  assert.equal(frame.getAttribute('data-image-state'), 'failed');
  assert.equal(frame.getAttribute('aria-busy'), 'false');
  assert.equal(frame.querySelector('.image-placeholder').getAttribute('role'), 'img');
  assert.match(frame.querySelector('.image-placeholder').textContent, /indisponível/);
  h.run('renderProperties();');
  assert.equal(h.find('#properties-list img'), image);
  assert.equal(frame.getAttribute('data-image-state'), 'failed');
  assert.equal(h.requests.length, 0);
});

test('chat mantém a imagem já criada ao adicionar mensagem e reserva QR separado da foto', () => {
  const h = harness();
  h.run("state = {properties:[{id:'casa-a',photos:['https://images.example.test/a.jpg']},{id:'casa-b',photos:['https://images.example.test/b.jpg']}]}; conversation = {messages:[{role:'assistant',content:'Uma foto da casa.',images:[{url:'https://images.example.test/a.jpg',caption:'Área externa',propertyId:'casa-a'}]}]}; renderMessages(document.getElementById('chat-messages'),conversation.messages);");
  const photo = h.find('#chat-messages .message-media[data-image-kind=photo] img');
  assert.equal(photo.loading, 'lazy');
  assert.equal(photo.decoding, 'async');
  assert.equal(photo.width, 960);
  assert.equal(photo.height, 720);
  assert.match(photo.src, /^\/api\/agente\/admin\/properties\/casa-a\/photos\/0\?variant=message&v=/);
  assert.equal(h.run("messagePhotoUrl({url:'https://images.example.test/a.jpg',propertyId:'casa-b'},{})"), 'https://images.example.test/a.jpg');
  photo.dispatch('load');
  assert.equal(photo.closest('[data-image-frame]').getAttribute('data-image-state'), 'ready');
  h.run("conversation.messages.push({role:'assistant',content:'Código da demonstração.',qrDataUrl:'data:image/png;base64,AA=='}); renderMessages(document.getElementById('chat-messages'),conversation.messages);");
  assert.equal(h.find('#chat-messages .message-media[data-image-kind=photo] img'), photo);
  const qr = h.find('#chat-messages .message-media[data-image-kind=qr] img');
  assert.equal(qr.width, qr.height);
  qr.dispatch('error');
  assert.match(qr.closest('[data-image-frame]').querySelector('.image-placeholder').textContent, /indisponível/);
});

test('laboratório começa na recepção do grupo e nova conversa preserva a seleção intencional', () => {
  const h = harness();
  h.run("state = {settings:{},properties:[{id:'casa-a',name:'Casa A'},{id:'casa-b',name:'Casa B'},{id:'pausada',name:'Casa pausada',enabled:false}]}; renderPropertySelectors(); renderLabInfo();");
  assert.equal(h.find('#lab-property').value, '');
  assert.match(h.find('#chat-property-name').textContent, /Recepção do grupo/);
  assert.match(h.find('#lab-property-info').textContent, /Casa A/);
  assert.match(h.find('#lab-property-info').textContent, /Casa B/);
  assert.doesNotMatch(h.find('#lab-property-info').textContent, /Casa pausada/);
  assert.equal(h.find('.chat-suggestions button:nth-child(1)').textContent, 'Conhecer as casas');
  assert.equal(h.find('.chat-suggestions button:nth-child(2)').textContent, 'Comparar opções');
  h.find('#new-conversation').dispatch('click');
  assert.equal(h.find('#lab-property').value, '');
  h.find('#lab-property').value = 'casa-b';
  h.find('#lab-property').dispatch('change');
  assert.equal(h.find('.chat-suggestions button:nth-child(1)').textContent, 'Conhecer a casa');
  assert.match(h.find('.chat-suggestions button:nth-child(1)').dataset.suggestion, /Casa B/);
  h.find('#new-conversation').dispatch('click');
  h.run("state.properties.push({id:'casa-c',name:'Casa C'}); renderPropertySelectors();");
  assert.equal(h.find('#lab-property').value, 'casa-b');
  assert.match(h.find('#chat-messages').textContent, /Casa B/);
});

test('mensagem geral não envia propriedade e a seleção de uma casa continua delimitando o teste', async () => {
  const h = harness(); await h.signIn();
  const incoming = { ...structuredClone(panel), properties: [{ id: 'casa-a', name: 'Casa A' }, { id: 'casa-b', name: 'Casa B' }] };
  h.run(`state = ${JSON.stringify(incoming)}; renderPropertySelectors(); renderLabInfo();`);
  h.respond({ conversation: { id: 'qa-grupo', messages: [{ role: 'assistant', content: 'Conheça as nossas casas.' }] } });
  h.respond(structuredClone(incoming));
  await h.run("sendMessage('Quais casas vocês têm?')");
  let requests = h.requests.filter(request => request.url.endsWith('/admin/simulate'));
  assert.equal(Object.hasOwn(JSON.parse(requests[0].options.body), 'propertyId'), false);
  h.find('#lab-property').value = 'casa-b';
  h.find('#lab-property').dispatch('change');
  h.respond({ conversation: { id: 'qa-casa-b', messages: [{ role: 'assistant', content: 'Vamos conhecer a Casa B.' }] } });
  h.respond(structuredClone(incoming));
  await h.run("sendMessage('Como é a casa?')");
  requests = h.requests.filter(request => request.url.endsWith('/admin/simulate'));
  assert.equal(JSON.parse(requests[1].options.body).propertyId, 'casa-b');
  assert.equal(Object.hasOwn(JSON.parse(requests[1].options.body), 'conversationId'), false);
});

test('editor keeps only institutional website and Instagram and never submits a booking engine URL', async () => {
  const h = harness(); await h.signIn();
  const p = { id: 'casa-a', name: 'Casa A', capacity: 9, photos: [], priceSource: 'artax', websiteUrl: 'https://casa-a.example.test/', instagramUrl: 'https://www.instagram.com/qa_profile/', publicBookingUrl: 'https://motor.example.test/casa-a' };
  h.run(`state = ${JSON.stringify({ ...panel, properties: [p] })}; openProperty('casa-a');`);
  assert.equal(h.find('#property-website-url').value, p.websiteUrl);
  assert.equal(h.find('#property-instagram-url').value, p.instagramUrl);
  assert.doesNotMatch(html, /id="property-booking-url"/);
  h.find('#property-website-url').value = ' https://nova-casa-a.example.test/ ';
  h.find('#property-instagram-url').value = ' https://instagram.com/qa_updated/ ';
  const updated = { ...p, websiteUrl: 'https://nova-casa-a.example.test/', instagramUrl: 'https://instagram.com/qa_updated/' };
  h.respond(updated); h.respond({ ...structuredClone(panel), properties: [updated] });
  await h.find('#property-form').dispatch('submit');
  const request = h.requests.find(r => r.url.endsWith('/admin/properties/casa-a'));
  const body = JSON.parse(request.options.body);
  assert.equal(body.websiteUrl, updated.websiteUrl);
  assert.equal(body.instagramUrl, updated.instagramUrl);
  assert.equal(Object.hasOwn(body, 'publicBookingUrl'), false);
  h.run("renderPropertySelectors(); document.getElementById('lab-property').value = 'casa-a'; renderLabInfo(); renderProperties();");
  assert.equal(h.find('#lab-property-info .property-links a:nth-child(1)').getAttribute('href'), updated.websiteUrl);
  assert.equal(h.find('#lab-property-info .property-links a:nth-child(2)').getAttribute('href'), updated.instagramUrl);
  assert.equal(h.find('#properties-list .property-links a:nth-child(2)').getAttribute('rel'), 'noopener noreferrer');
  h.run('openProperty();');
  assert.equal(h.find('#property-website-url').value, '');
  assert.equal(h.find('#property-instagram-url').value, '');
  assert.equal(h.run("propertyLinks({websiteUrl:'javascript:alert(1)',instagramUrl:'https://other.example.test/'})"), '');
});

test('pausar respostas fica somente no WhatsApp, persiste sem desconectar e reverte em caso de falha', async () => {
  const dom = load(html);
  assert.equal(dom('[data-bot-replies-toggle]').length, 1);
  assert.equal(dom('[data-bot-replies-toggle]').closest('#page-whatsapp').length, 1);
  assert.equal(dom('#bot-allowed-contact').closest('#page-whatsapp').length, 1);
  const h = harness();
  h.run("state = {settings:{enabled:true},whatsapp:{status:'connected',phone:'5511000000000'}}; renderRepliesControls();");
  const button = h.find('[data-bot-replies-toggle]');
  assert.equal(button.textContent, 'Pausar respostas');
  let release;
  const gate = new Promise(resolve => { release = resolve; });
  h.respond({ settings: { enabled: false } }, 200, gate);
  const saving = button.dispatch('click');
  assert.equal(button.disabled, true);
  assert.equal(h.find('#whatsapp-replies-card').getAttribute('aria-busy'), 'true');
  await button.dispatch('click');
  assert.equal(h.requests.length, 1);
  release(); await saving;
  assert.deepEqual(JSON.parse(h.requests[0].options.body), { enabled: false });
  assert.equal(button.textContent, 'Ativar respostas');
  assert.equal(button.disabled, false);
  assert.equal(h.run('state.settings.enabled'), false);
  h.respond({ error: 'Não foi possível salvar.' }, 503);
  await button.dispatch('click');
  assert.equal(h.run('state.settings.enabled'), false);
  assert.equal(button.textContent, 'Ativar respostas');
  assert.equal(button.disabled, false);
  assert.equal(h.run('state.whatsapp.status'), 'connected');
  assert.equal(h.run('state.whatsapp.phone'), '5511000000000');
  assert.match(h.find('#bot-replies-session-note').textContent, /permanece conectada/);
  assert.ok(h.requests.every(request => request.url === '/api/agente/admin/settings' && request.options.method === 'PATCH'));
});

test('orientações do grupo exibem somente groupBrief, sem herdar a apresentação da Elizabeth', () => {
  const h = harness();
  h.run("state = {settings:{groupBrief:'Orientações comuns do Grupo Zanotto.',propertyBrief:'Informações exclusivas da Casa Elizabeth.'}}; renderSettings();");
  assert.equal(h.find('#group-brief').value, 'Orientações comuns do Grupo Zanotto.');
  h.run('delete state.settings.groupBrief; renderSettings();');
  assert.equal(h.find('#group-brief').value, '');
});

test('salvar orientações comuns envia groupBrief sem atualizar propertyBrief legado', async () => {
  const h = harness(); await h.signIn();
  h.run('renderSettings();');
  h.find('#group-brief').value = '  Orientações comuns do Grupo Zanotto.  ';
  h.respond({});
  h.respond({ ...structuredClone(panel), settings: { ...panel.settings, groupBrief: 'Orientações comuns do Grupo Zanotto.', propertyBrief: 'Informações exclusivas da Casa Elizabeth.' } });
  await h.find('#settings-form').dispatch('submit');
  const request = h.requests.find(r => r.url.endsWith('/admin/settings'));
  assert.equal(request.options.method, 'PATCH');
  const body = JSON.parse(request.options.body);
  assert.equal(body.groupBrief, 'Orientações comuns do Grupo Zanotto.');
  assert.equal(Object.hasOwn(body, 'propertyBrief'), false);
  assert.equal(h.find('#group-brief').value, 'Orientações comuns do Grupo Zanotto.');
  assert.equal(h.run('state.settings.propertyBrief'), 'Informações exclusivas da Casa Elizabeth.');
});

test('sessão existente restaura o painel usando somente o cookie', async () => {
  const h = harness();
  await h.signIn();
  assert.deepEqual(h.requests.map(r => r.url), ['/api/agente/admin/auth/session', '/api/agente/admin/state']);
  assert.equal(h.run('sessionAuthenticated'), true);
  assert.equal(h.find('#login-screen').hidden, true);
  assert.equal(h.find('#app-shell').hidden, false);
  assert.equal(h.find('#login-submit').disabled, false);
});

test('sessão ausente apresenta login sem solicitar dados administrativos', async () => {
  const h = harness();
  h.respond({ error: 'Não autenticado' }, 401);
  await h.run('restoreSession()');
  assert.equal(h.requests.length, 1);
  assert.equal(h.find('#app-shell').hidden, true);
  assert.equal(h.find('#login-feedback').textContent, '');
  assert.equal(h.find('#login-submit').disabled, false);
});

test('entrar envia e-mail e senha apenas ao endpoint de autenticação e limpa a senha', async () => {
  const h = harness(), password = ` ${randomBytes(18).toString('base64url')} `;
  h.find('#login-email').value = ' qa@example.test ';
  h.find('#login-password').value = password;
  h.find('#login-password-toggle').dispatch('click');
  assert.equal(h.find('#login-password').type, 'text');
  assert.equal(h.find('#login-password-toggle').getAttribute('aria-label'), 'Ocultar senha');
  assert.ok(h.find('#login-password-toggle svg'), 'O ícone deve permanecer ao alternar a visibilidade');
  h.respond(session); h.respond(structuredClone(panel));
  await h.find('#login-form').dispatch('submit');
  const request = h.requests[0];
  assert.equal(request.url, '/api/agente/admin/auth/login');
  assert.equal(request.options.method, 'POST');
  assert.deepEqual(JSON.parse(request.options.body), { email: 'qa@example.test', password });
  assert.equal(h.run('sessionAuthenticated'), true);
  assert.equal(h.find('#login-password').value, '');
  assert.equal(h.find('#login-password').type, 'password');
  assert.equal(h.find('#login-password-toggle').getAttribute('aria-pressed'), 'false');
  assert.equal(h.find('#login-password-toggle').getAttribute('aria-label'), 'Mostrar senha');
  assert.ok(h.find('#login-password-toggle svg'), 'Limpar a senha deve preservar o ícone');
});

test('senha rejeitada mantém o e-mail, informa o erro e permite tentar novamente', async () => {
  const h = harness();
  h.find('#login-email').value = 'qa@example.test';
  h.find('#login-password').value = randomBytes(18).toString('base64url');
  h.respond({ error: 'E-mail ou senha inválidos.' }, 401);
  await h.find('#login-form').dispatch('submit');
  assert.equal(h.find('#login-email').value, 'qa@example.test');
  assert.equal(h.find('#login-password').value, '');
  assert.equal(h.find('#login-feedback').textContent, 'E-mail ou senha inválidos.');
  assert.equal(h.find('#login-submit').disabled, false);
  assert.equal(h.find('#app-shell').hidden, true);
  assert.equal(h.requests.length, 1);
});

test('sair encerra sessão e remove contatos, relatórios e segredos visíveis do painel', async () => {
  const h = harness(); await h.signIn();
  h.find('#leads-list').innerHTML = '<p>Contato privado de teste</p>';
  h.find('#lead-dialog').showModal();
  h.find('#property-api-key').value = randomBytes(18).toString('base64url');
  h.find('#metric-revenue').textContent = 'R$ 1.000,00';
  h.respond({ authenticated: false });
  await h.run('logout()');
  assert.equal(h.requests.at(-1).url, '/api/agente/admin/auth/logout');
  assert.equal(h.requests.at(-1).options.method, 'POST');
  assert.equal(h.run('state'), null);
  assert.equal(h.run('sessionAuthenticated'), false);
  assert.equal(h.find('#app-shell').hidden, true);
  assert.equal(h.find('#login-screen').hidden, false);
  assert.equal(h.find('#leads-list').textContent, '');
  assert.equal(h.find('#property-api-key').value, '');
  assert.equal(h.find('#lead-dialog').getAttribute('open'), null);
  assert.equal(h.find('#metric-revenue').textContent, '—');
  assert.match(h.find('#report-from').value, /^\d{4}-\d{2}-\d{2}$/);
  assert.ok(!h.requests.some(r => /whatsapp|payments|checkout/.test(r.url)));
});

test('401 em uma rota administrativa volta ao login e limpa o conteúdo anterior', async () => {
  const h = harness(); await h.signIn();
  h.find('#leads-list').innerHTML = '<p>Contato privado de teste</p>';
  h.respond({ error: 'Sessão expirada' }, 401);
  await assert.rejects(h.run("api('/admin/properties')"), error => error.status === 401);
  assert.equal(h.run('sessionAuthenticated'), false);
  assert.equal(h.find('#leads-list').textContent, '');
  assert.match(h.find('#login-feedback').textContent, /sessão terminou/);
  assert.equal(h.requests.length, 3);
});

test('falha temporária ao restaurar permite tentar novamente usando o cookie', async () => {
  const h = harness();
  h.respond({ error: 'Indisponível' }, 503);
  await h.run('restoreSession()');
  assert.equal(h.find('#login-retry').hidden, false);
  assert.equal(h.find('#login-submit').disabled, false);
  h.respond(session); h.respond(structuredClone(panel));
  await h.find('#login-retry').dispatch('click');
  assert.equal(h.find('#app-shell').hidden, false);
  assert.ok(!h.requests.some(r => r.url.endsWith('/login')));
});

test('falha ao sair mantém a sessão e informa que é necessário tentar sair novamente', async () => {
  const h = harness(); await h.signIn();
  h.respond({ error: 'Indisponível' }, 503);
  await h.run('logout()');
  assert.equal(h.run('sessionAuthenticated'), true);
  assert.equal(h.find('#app-shell').hidden, false);
  assert.equal(h.find('#logout').disabled, false);
  assert.match(h.find('#toast').textContent, /Tente sair novamente/);
});

test('sair com sessão já expirada limpa o painel e volta ao login', async () => {
  const h = harness(); await h.signIn();
  h.respond({ error: 'Sessão expirada' }, 401);
  await h.run('logout()');
  assert.equal(h.run('sessionAuthenticated'), false);
  assert.equal(h.find('#app-shell').hidden, true);
  assert.equal(h.find('#login-screen').hidden, false);
});

test('resposta administrativa iniciada antes de sair não restaura os dados do painel', async () => {
  const h = harness(); await h.signIn();
  let release;
  const gate = new Promise(resolve => { release = resolve; });
  h.respond(structuredClone(panel), 200, gate);
  const pendingRefresh = h.run('refresh()');
  h.respond({ authenticated: false });
  await h.run('logout()');
  release(); await pendingRefresh;
  assert.equal(h.run('state'), null);
  assert.equal(h.run('sessionAuthenticated'), false);
  assert.equal(h.find('#app-shell').hidden, true);
});
