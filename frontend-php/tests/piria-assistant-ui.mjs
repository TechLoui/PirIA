import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const source = readFileSync(new URL('../public/piria/assets/assistant.js', import.meta.url), 'utf8');
const settle = () => new Promise(resolve => setImmediate(resolve));

// Exercise the shipped event handlers, not a parallel implementation of them.
function harness({ reducedMotion = false, finePointer = false } = {}) {
  let document;
  class Element {
    constructor(tag) {
      this.tagName = tag.toUpperCase(); this.children = []; this.listeners = new Map();
      this.attributes = new Map(); this.dataset = {}; this.className = ''; this.hidden = false;
      this.disabled = false; this.value = ''; this._text = ''; this.open = false;
      this.scrollHeight = 900; this.scrollTop = 0; this.clientHeight = 300;
      this.style = { setProperty() {} };
    }
    get classList() {
      const values = () => this.className.split(/\s+/).filter(Boolean);
      return {
        contains: value => values().includes(value),
        add: value => { this.className = [...new Set([...values(), value])].join(' '); },
        remove: value => { this.className = values().filter(item => item !== value).join(' '); },
        toggle: (value, force) => { const enabled = force ?? !values().includes(value); this.className = (enabled ? [...new Set([...values(), value])] : values().filter(item => item !== value)).join(' '); },
      };
    }
    get textContent() { return this._text + this.children.map(child => child.textContent).join(''); }
    set textContent(value) { this.children = []; this._text = String(value); }
    set innerHTML(_) { throw new Error('The chat must never assign HTML'); }
    append(...children) { this.children.push(...children); }
    before() {} // Progress lives beside typing; layout is exercised in the real browser check.
    setAttribute(key, value) { this.attributes.set(key, String(value)); }
    getAttribute(key) { return this.attributes.get(key) ?? null; }
    addEventListener(type, callback) { if (!this.listeners.has(type)) this.listeners.set(type, []); this.listeners.get(type).push(callback); }
    dispatch(type, extra = {}) { const event = { target: this, preventDefault() {}, ...extra }; for (const callback of this.listeners.get(type) || []) callback(event); }
    querySelectorAll(selector) {
      const all = this.children.flatMap(child => [child, ...child.querySelectorAll('*')]);
      if (selector === '*') return all;
      if (selector === '[data-assistant-question]') return all.filter(child => child.dataset.assistantQuestion);
      if (selector.startsWith('.')) return all.filter(child => child.classList.contains(selector.slice(1)));
      return [];
    }
    querySelector(selector) { return this.querySelectorAll(selector)[0] || null; }
    focus() { document.activeElement = this; }
    showModal() { this.open = true; }
    close() { this.open = false; this.dispatch('close'); }
    getBoundingClientRect() { return { left: 10, right: 400, top: 10, bottom: 700 }; }
  }
  const ids = ['launcher', 'dialog', 'close', 'form', 'input', 'send', 'messages', 'scroll', 'suggestions', 'typing', 'status', 'notice', 'notice-text', 'retry'];
  const elements = Object.fromEntries(ids.map(id => [id, new Element(id === 'input' ? 'textarea' : id === 'dialog' ? 'dialog' : 'div')]));
  const greeting = new Element('article'); greeting.className = 'assistant-message assistant-message-piria'; greeting.textContent = 'Oi! Eu sou a PirIA.';
  elements.messages.append(greeting);
  const chips = ['Onde comer?', 'Quero conhecer Piri'].map(question => { const chip = new Element('button'); chip.dataset.assistantQuestion = question; return chip; });
  elements.suggestions.append(...chips);
  elements.dialog.append(elements.messages, elements.suggestions);
  elements.launcher.dataset.assistantBase = '/piria/';
  document = {
    baseURI: 'https://piritur.com.br/', activeElement: null,
    getElementById: id => elements[id.replace('assistant-', '')],
    createElement: tag => new Element(tag), querySelector: () => null, querySelectorAll: () => [],
  };
  const timers = new Map(), requests = [], clock = { now: 1000 };
  let timerId = 0;
  const window = { innerHeight: 844, addEventListener() {}, matchMedia: query => ({ matches: query.includes('reduced-motion') ? reducedMotion : finePointer }) };
  class ClockDate extends Date { static now() { return clock.now; } }
  vm.runInNewContext(source, {
    document, window, location: new URL(document.baseURI), URL, AbortController, Date: ClockDate, Intl, performance:{now:()=>clock.now},
    requestAnimationFrame: callback => { callback(); return 1; },
    setTimeout(callback, delay) { const id = ++timerId; timers.set(id, { callback, at: clock.now + delay }); return id; },
    clearTimeout: id => timers.delete(id),
    setInterval(){return ++timerId;},clearInterval(){},
    fetch(url, options) {
      let resolve, reject;
      const promise = new Promise((done, fail) => { resolve = done; reject = fail; });
      options.signal.addEventListener('abort', () => reject(Object.assign(new Error('aborted'), { name: 'AbortError' })), { once: true });
      requests.push({ url: String(url), options, resolve(data, status = 200) { resolve({ ok: status >= 200 && status < 300, status, json: async () => data }); } });
      return promise;
    },
  }, { filename: 'assistant.js' });
  return {
    elements, greeting, chips, requests, document, clock, window,
    open() { elements.launcher.dispatch('click'); }, close() { elements.close.dispatch('click'); },
    submit(value) { elements.input.value = value; elements.input.dispatch('input'); elements.form.dispatch('submit'); },
    async tick(ms) {
      clock.now += ms;
      for (const [id, timer] of [...timers]) if (timer.at <= clock.now) { timers.delete(id); timer.callback(); }
      await settle();
    },
  };
}

test('first opening shows local typing, then greeting and suggestions, with only one availability GET', async () => {
  const h = harness();
  assert.equal(h.requests.length, 0);
  h.open();
  assert.equal(h.requests.length, 1);
  assert.equal(h.requests[0].options.method, 'GET');
  assert.equal(h.greeting.hidden, true);
  assert.equal(h.elements.suggestions.hidden, true);
  assert.equal(h.elements.typing.hidden, false);
  h.requests[0].resolve({ available: true }); await settle();
  assert.equal(h.elements.input.disabled, false);
  assert.equal(h.elements.status.textContent, 'A PirIA está digitando…');
  await h.tick(849); assert.equal(h.greeting.hidden, true);
  await h.tick(1);
  assert.equal(h.greeting.hidden, false);
  assert.equal(h.elements.suggestions.hidden, false);
  assert.equal(h.elements.typing.hidden, true);
  assert.equal(h.elements.messages.getAttribute('aria-busy'), 'false');
  assert.equal(h.document.activeElement, h.elements.close, 'mobile keyboard is not forced open');
  assert.equal(h.requests.length, 1);
});

test('fast first submit completes welcome once and prevents duplicate requests or delayed suggestions', async () => {
  const h = harness(); h.open(); h.requests[0].resolve({ available: true }); await settle();
  h.submit('Quero cachoeira'); h.submit('Quero cachoeira');
  assert.equal(h.greeting.hidden, false);
  assert.equal(h.requests.length, 2);
  assert.equal(h.requests[1].options.method, 'POST');
  assert.deepEqual(JSON.parse(h.requests[1].options.body).history, []);
  await h.tick(850);
  assert.equal(h.elements.suggestions.hidden, true);
  assert.equal(h.elements.typing.hidden, false);
  h.requests[1].resolve({ reply: 'Você prefere trilha ou acesso tranquilo?', sources: [] }); await settle();
  assert.equal(h.elements.messages.children.length, 3);
  assert.equal(h.elements.typing.hidden, true);
  assert.equal(h.requests.length, 2);
});

test('the home search opens the chat and sends the question once when the service is available', async () => {
  const h = harness();
  const opener = { focus() { h.document.activeElement = opener; } };
  const message = 'Quais cachoeiras posso conhecer em Pirenópolis?';
  h.elements.dialog.dispatch('piria:ask', { detail: { message, opener } });
  assert.equal(h.elements.dialog.open, true);
  assert.equal(h.elements.input.value, message);
  assert.deepEqual(h.requests.map(request => request.options.method), ['GET']);
  h.requests[0].resolve({ available: true }); await settle();
  assert.deepEqual(h.requests.map(request => request.options.method), ['GET', 'POST']);
  assert.equal(JSON.parse(h.requests[1].options.body).message, message);
  h.requests[1].resolve({ reply: 'Posso ajudar você a escolher uma cachoeira.', sources: [] }); await settle();
  h.close();
  assert.equal(h.document.activeElement, opener);
});

test('a question from home is kept as a draft if closed during startup or if chat is unavailable', async () => {
  for (const closeEarly of [false, true]) {
    const h = harness();
    const message = 'Onde ficar em Pirenópolis?';
    h.elements.dialog.dispatch('piria:ask', { detail: { message } });
    if (closeEarly) h.close();
    h.requests[0].resolve({ available: closeEarly }); await settle();
    assert.equal(h.elements.input.value, message);
    assert.equal(h.requests.length, 1);
  }
});

test('closing during welcome or response never duplicates messages, loses text or repeats the intro', async () => {
  const h = harness(); h.open(); h.requests[0].resolve({ available: true }); await settle();
  h.elements.input.value = 'Uma pergunta'; h.close(); await h.tick(850);
  assert.equal(h.document.activeElement, h.elements.launcher);
  h.open(); await settle();
  assert.equal(h.requests.length, 1, 'cached status is reused');
  assert.equal(h.elements.messages.children.length, 1);
  assert.equal(h.elements.input.value, 'Uma pergunta');
  h.submit('Uma pergunta'); h.close();
  h.requests[1].resolve({ reply: 'Vamos descobrir Piri.', sources: [] }); await settle();
  h.open(); await settle();
  assert.equal(h.elements.messages.children.length, 3);
  assert.equal(h.elements.suggestions.hidden, false);
  assert.equal(h.elements.suggestions.children.length, 3);
  assert.equal(h.elements.typing.hidden, true);
});

test('reduced motion reveals welcome immediately and failed sends retain text for explicit retry', async () => {
  const h = harness({ reducedMotion: true }); h.open();
  assert.equal(h.greeting.hidden, false);
  h.requests[0].resolve({ available: true }); await settle();
  h.submit('Onde comer?'); h.requests[1].resolve({ error: 'limited' }, 429); await settle();
  assert.equal(h.elements.input.value, 'Onde comer?');
  assert.equal(h.elements.notice.hidden, false);
  await h.tick(1000);
  assert.equal(h.requests.length, 2, 'no automatic provider retry');
  h.elements.retry.dispatch('click');
  assert.equal(h.requests.length, 3);
  assert.equal(h.elements.messages.children.length, 2, 'retry reuses the failed user bubble');
});

test('daily capacity and concurrent traffic have distinct notices, keep the input and never retry automatically', async () => {
  for (const [code, pattern] of [['CHAT_DAILY_LIMIT', /limite de consultas.*Previsão de renovação/s], ['CHAT_BUSY', /atendendo outras pessoas/]]) {
    const h=harness({reducedMotion:true});h.open();h.requests[0].resolve({available:true});await settle();
    h.clock.now=Date.parse('2026-12-11T20:00:00Z');h.submit('Quero comer com minha família');
    h.requests[1].resolve({code,retryAfterSeconds:14400,error:'PRIVATE_UPSTREAM_DETAIL'},429);await settle();
    assert.match(h.elements['notice-text'].textContent,pattern);assert.doesNotMatch(h.elements['notice-text'].textContent,/PRIVATE_|pequena pausa/);
    assert.equal(h.elements.input.value,'Quero comer com minha família');await h.tick(10000);assert.equal(h.requests.length,2);
  }
});

test('responses do not pull a reader away from older messages and hostile text remains text', async () => {
  const h = harness({ reducedMotion: true }); h.open(); h.requests[0].resolve({ available: true }); await settle();
  h.submit('Me conte sobre Piri');
  h.elements.scroll.scrollTop = 100; h.elements.scroll.dispatch('scroll');
  h.requests[1].resolve({ reply: '<img src=x onerror=alert(1)>', sources: [{ name: 'Local', website: 'javascript:alert(1)' }] }); await settle();
  assert.equal(h.elements.scroll.scrollTop, 100);
  const answer = h.elements.messages.children[2];
  assert.equal(answer.querySelector('.assistant-message-content').children.find(child=>child.tagName==='P').textContent, '<img src=x onerror=alert(1)>');
  assert.equal(answer.querySelectorAll('.assistant-source').length, 0);
});

test('reviewed city references hide internal metadata and never render untrusted markup', async () => {
  const h = harness({ reducedMotion: true }); h.open(); h.requests[0].resolve({ available: true }); await settle();
  h.submit('Qual a agenda cultural?');
  h.requests[1].resolve({ reply: 'Veja a programação informada.', sources: [], knowledgeSources: [
    { id: 'city-ref-1', title: '<img src=x onerror=alert(1)>', source: '<script>hostile()</script>', validUntil: '2027-01-30', phone: 'private-author-phone' },
    { id: '../private', title: 'Inválida', source: 'Fonte pública', validUntil: '2027-01-30' }
  ] }); await settle();
  const answer = h.elements.messages.children[2], references = answer.querySelectorAll('.assistant-city-source');
  assert.equal(references.length, 1);assert.match(references[0].textContent,/Ver fonte/);assert.doesNotMatch(references[0].textContent,/city-ref-1|30\/01\/2027/);
  assert.match(references[0].textContent, /<script>hostile/); assert.equal(references[0].querySelectorAll('script').length, 0); assert.equal(references[0].querySelectorAll('img').length, 0);
  assert.ok(!answer.textContent.includes('private-author-phone'));
});

test('the visitor sees the answer without research timing or processing labels, and can expand the official sources',async()=>{
  const h=harness({reducedMotion:true});h.open();h.requests[0].resolve({available:true});await settle();
  h.submit('O que você sabe sobre os vereadores?');
  const reference={id:'city-web-internal',title:'Câmara Municipal',source:'Câmara — https://pirenopolis.go.leg.br/',validUntil:'2027-01-30'};
  h.requests[1].resolve({reply:'A Câmara tem 11 vereadores.',sources:[],research:{status:'researched',answeredInMs:6245,references:2},
    knowledgeSources:[reference,{...reference,id:'city-other'},{...reference,source:'https://pirenopolis.go.leg.br/mesa-diretora/',title:'Mesa Diretora'}]});await settle();
  const answer=h.elements.messages.children[2];
  assert.equal(answer.querySelectorAll('.assistant-response-time').length,0);
  assert.doesNotMatch(answer.textContent,/tempo de resposta|[Rr]espondido em|[Rr]eferências pesquisadas|city-web|2027/);
  assert.match(answer.textContent,/Ver fontes/);
  const links=answer.querySelectorAll('.assistant-citation');
  assert.equal(links.length,2);assert.equal(links[0].href,'https://pirenopolis.go.leg.br/');
});

test('partner names expand on the page without external navigation or claims of vacancy',async()=>{
  const h=harness({reducedMotion:true});h.open();h.requests[0].resolve({available:true});await settle();h.submit('Pousada para casal');
  const url='https://pousada-vila-rica.artaxnet.com/';
  h.requests[1].resolve({reply:'Conheça a **Vila Rica**. Me diga as datas para consultar vagas.',sources:[{id:'tenant-a',name:'Vila Rica',category:'hospedagem',website:url,isPartner:true,booking:{reservationUrl:url,availabilityQueryAvailable:true,confirmationMode:'external_motor'}}]});await settle();
  const answer=h.elements.messages.children[2],link=answer.querySelector('.assistant-source');assert.equal(link.href,undefined);assert.match(link.textContent,/Parceiro PiriTur/);assert.match(link.textContent,/Detalhes/);
  const panel=answer.querySelector('.assistant-local-panel');
  assert.equal(panel.hidden,true);
  link.dispatch('click');
  assert.equal(panel.hidden,false);
  assert.match(panel.textContent,/Sobre o lugar/);
  assert.match(h.elements.suggestions.textContent,/Como chegar/);
  assert.equal(h.requests.length,2);
  assert.match(h.elements.suggestions.textContent,/Quartos/);
  assert.equal(answer.querySelectorAll('.assistant-quote').length,0);assert.equal(answer.querySelectorAll('.assistant-inline-strong').length,1);assert.doesNotMatch(answer.textContent,/\*\*/);
});

test('partners appear first with a gold marker and their approved gallery opens locally without another model request',async()=>{
 const h=harness({reducedMotion:true});h.open();h.requests[0].resolve({available:true});await settle();h.submit('Serra');
 const approved=[1,2,3].map(i=>({url:'https://piritur.com.br/photos/'+i+'.webp',caption:'Foto '+i,attribution:'Acervo Serra do Juá',provider:'official_website',reviewStatus:'approved',displayAllowed:true}));
 h.requests[1].resolve({reply:'Conheça o Serra do Juá.',sources:[{id:'generic',name:'Pousada Serra',website:'https://example.org/',isPartner:false},{id:'tenant-serra',name:'Serra do Juá',website:'https://serra-do-ju-production.up.railway.app/',isPartner:true,photos:[...approved,{...approved[0],reviewStatus:'pending'},{...approved[0],url:'javascript:alert(1)'}]}]});await settle();
 const answer=h.elements.messages.children[2],cards=answer.querySelectorAll('.assistant-place-card');assert.ok(cards[0].classList.contains('is-partner'));assert.match(cards[0].textContent,/Serra do Juá/);assert.ok(cards[0].querySelector('.assistant-partner-icon'));assert.equal(cards[1].querySelector('.assistant-partner-label'),null);
 const gallery=cards[0].querySelector('.assistant-place-gallery');assert.match(gallery.textContent,/3 fotos/);assert.equal(gallery.querySelectorAll('.assistant-place-thumb').length,0);gallery.open=true;gallery.dispatch('toggle');
 const thumbs=gallery.querySelectorAll('.assistant-place-thumb');assert.equal(thumbs.length,3);thumbs[2].dispatch('click');assert.equal(cards[0].querySelector('.assistant-place-photo').src,approved[2].url);assert.equal(thumbs[2].getAttribute('aria-pressed'),'true');assert.equal(h.requests.length,2);
});

test('a focused business hides competing cards and offers one search button whose click explicitly requests other partners',async()=>{
 const h=harness({reducedMotion:true});h.open();h.requests[0].resolve({available:true});await settle();h.submit('Vila Rica');
 const vila={id:'vila',name:'Pousada Vila Rica',category:'hospedagem',website:'https://pousada-vila-rica.artaxnet.com/',isPartner:true},other={id:'fenix',name:'Pousada Fênix',category:'hospedagem',website:'https://pousadafenix.com.br/',isPartner:true};
 h.requests[1].resolve({reply:'Vamos falar da Vila Rica.',sources:[vila,other],focusedBusinessId:'vila'});await settle();
 const answer=h.elements.messages.children[2];assert.equal(answer.querySelectorAll('.assistant-place-card').length,1);assert.doesNotMatch(answer.textContent,/Fênix/);
 const button=answer.querySelector('.assistant-other-partners');assert.equal(button.textContent,'Outros parceiros');assert.ok(button.querySelector('.assistant-other-partners-icon'));assert.equal(h.requests.length,2);
 h.submit('Quero reservar');assert.equal(JSON.parse(h.requests[2].options.body).focusBusinessId,'vila');h.requests[2].resolve({reply:'Quais são as datas?',sources:[vila],focusedBusinessId:'vila'});await settle();
 const latest=h.elements.messages.children[4];latest.querySelector('.assistant-other-partners').dispatch('click');const data=JSON.parse(h.requests[3].options.body);assert.equal(data.discoverPartners,true);assert.equal(data.focusBusinessId,'vila');
 h.requests[3].resolve({reply:'Veja outros parceiros.',sources:[other],focusedBusinessId:null});await settle();
 h.submit('Quero saber mais');assert.equal(JSON.parse(h.requests[4].options.body).focusBusinessId,undefined);h.requests[4].resolve({reply:'O que você procura?',sources:[],focusedBusinessId:null});await settle();
});
test('a matched quote shows exact stay totals and its motor action; foreign or unmatched motor links never become booking buttons',async()=>{
  const h=harness({reducedMotion:true});h.open();h.requests[0].resolve({available:true});await settle();h.submit('Vila Rica em dezembro');const url='https://pousada-vila-rica.artaxnet.com/';
  const source={id:'tenant-a',name:'Vila Rica',category:'hospedagem',website:url,isPartner:true,booking:{reservationUrl:url,availabilityQueryAvailable:true,confirmationMode:'external_motor'}};
  h.requests[1].resolve({reply:'Uma opção para o período.',sources:[source],availability:{businessId:'tenant-a',currency:'BRL',arrival:'2026-12-11',departure:'2026-12-13',adults:2,kids:0,ages:[],checkedAt:'2026-12-04T15:00:00Z',reservationUrl:url,rates:[{roomName:'Suíte Jardim',rateplanName:'Básica',totalCents:150050}]}});await settle();
  const answer=h.elements.messages.children[2],quote=answer.querySelector('.assistant-quote');assert.ok(quote);assert.match(quote.textContent,/11\/12\/2026 a 13\/12\/2026/);assert.match(quote.textContent,/1\.500,50/);assert.equal(quote.querySelector('.assistant-booking-link').href,url+'search?start=2026-12-11&end=2026-12-13&adults=2&kids=0&pets=0');assert.equal(answer.querySelectorAll('.assistant-source').length,0);
  h.submit('Outro local');h.requests[2].resolve({reply:'Confira o canal oficial.',sources:[{...source,id:'tenant-b',booking:{...source.booking,reservationUrl:'https://evil.example/book'}}],availability:{businessId:'tenant-b',currency:'BRL',arrival:'2026-12-11',departure:'2026-12-13',checkedAt:'2026-12-04T15:00:00Z',reservationUrl:'https://evil.example/book',rates:[]}});await settle();
  const bad=h.elements.messages.children[4];assert.equal(bad.querySelectorAll('.assistant-booking-link').length,0);assert.equal(bad.querySelectorAll('.assistant-quote').length,0);assert.equal(bad.querySelector('.assistant-source').href,undefined);assert.equal(bad.querySelectorAll('a').length,0);assert.doesNotMatch(bad.textContent,/Reservar no site oficial/);
});
test('suggestions follow the walk and let the visitor select one of the returned partners',async()=>{
  const h=harness({reducedMotion:true});h.open();h.requests[0].resolve({available:true});await settle();
  h.submit('Quero ver o centro a pé.');
  h.requests[1].resolve({reply:'Comece pela Matriz.',sources:[]});await settle();
  assert.match(h.elements.suggestions.textContent,/Café no Centro/);
  h.elements.suggestions.children[0].dispatch('click');
  const locations=[{id:'tenant-um',name:'Café Azul',category:'gastronomia'},{id:'tenant-dois',name:'Café Dois',category:'gastronomia'}];
  h.requests[2].resolve({reply:'Veja esses dois cafés.',sources:locations});await settle();
  assert.equal(h.elements.suggestions.children.length,3);
  assert.equal(h.elements.suggestions.children[1].textContent,'Café Dois');
  h.elements.suggestions.children[1].dispatch('click');
  assert.equal(JSON.parse(h.requests[3].options.body).focusBusinessId,'tenant-dois');
});

test('Empty offers and a failed quote keep the selected Artax stay as a search only',async()=>{
 const url='https://pousada-vila-rica.artaxnet.com/';
 const source={id:'tenant-vila',name:'Vila Rica',category:'hospedagem',website:url,isPartner:true,booking:{reservationUrl:url,availabilityQueryAvailable:true,confirmationMode:'external_motor'}};
 const stay={businessId:source.id,arrival:'2027-03-19',departure:'2027-03-21',adults:2,kids:1,ages:[5],availabilityConfirmed:false,reservationUrl:'https://evil.example/'};
 const empty={...stay,reservationUrl:url,currency:'BRL',available:false,rates:[],checkedAt:new Date().toISOString()};
 for(const [fields,count] of [[{availability:empty},1],[{bookingHandoff:stay},1],[{bookingHandoff:{...stay,businessId:'other'}},0],[{bookingHandoff:{...stay,ages:[]}},0],[{bookingHandoff:{...stay,availabilityConfirmed:true}},0]]){
  const h=harness({reducedMotion:true});h.open();h.requests[0].resolve({available:true});await settle();h.submit('Consultar');
  h.requests[1].resolve({reply:'Confira as datas.',focusedBusinessId:source.id,sources:[source],...fields});await settle();
  const links=h.elements.messages.children[2].querySelectorAll('.assistant-booking-link');
  assert.equal(links.length,count);
  if(count){assert.equal(links[0].href,url+'search?start=2027-03-19&end=2027-03-21&adults=2&kids=1&pets=0&ages%5B%5D=5');assert.doesNotMatch(links[0].textContent,/finalizar|confirmar/i);}
 }
});

test('Artax room choice by name, ordinal or number never asks the model to generate a checkout URL',async()=>{
 const h=harness({reducedMotion:true});h.open();h.requests[0].resolve({available:true});await settle();h.submit('Consultar');
 const url='https://pousada-vila-rica.artaxnet.com/';
 const source={id:'tenant-vila',name:'Vila Rica',category:'hospedagem',website:url,isPartner:true,booking:{reservationUrl:url,availabilityQueryAvailable:true,confirmationMode:'external_motor'}};
 const rates=['Vila Aurora Premium','Vila Velha Premium'].map((roomName,i)=>({roomName,roomId:String(100+i),rateplanName:'Básica',totalCents:141400,reservationUrl:'https://example.com/'}));
 h.requests[1].resolve({reply:'Qual acomodação você prefere?',focusedBusinessId:source.id,sources:[source],availability:{
  businessId:source.id,currency:'BRL',arrival:'2027-02-18',departure:'2027-02-20',adults:2,kids:0,ages:[],
  checkedAt:new Date().toISOString(),expiresAt:new Date(Date.now()+60000).toISOString(),reservationUrl:url,rates
 }});await settle();
 const links=h.elements.messages.children[2].querySelectorAll('.assistant-booking-link');assert.equal(links.length,2);
 assert.equal(links[1].href,url+'search?start=2027-02-18&end=2027-02-20&adults=2&kids=0&pets=0&room_type_id=101');
 for(const message of ['Vila Velha Premium','2','Quero a segunda','Gostei da Vila Velha Premium, quero essa']){
   h.submit(message);await settle();assert.equal(h.requests.length,2);
   const reply=h.elements.messages.children.at(-1);assert.match(reply.textContent,/Vila Rica/);assert.equal(reply.querySelector('.assistant-booking-link').href,links[1].href);
 }
 h.submit('Outra pousada');assert.equal(h.requests.length,3);
});
test('room previews match only the exact approved caption and preserve room choices after a photo question',async()=>{
 const h=harness({reducedMotion:true});h.open();h.requests[0].resolve({available:true});await settle();
 let viewed;h.window.PiriPartnerGallery={view:data=>{viewed=data},create:()=>null,logo:()=>null};
 const url='https://pousada-vila-rica.artaxnet.com/';
 const photos=['Piscina','Vila Boa Premium','Vila Aurora Premium'].map((caption,i)=>({caption,url:'https://example.com/'+i+'.jpg',attribution:'Acervo',reviewStatus:i===1?'pending':'approved',provider:'official_website',displayAllowed:true}));
 const source={id:'tenant-vila',name:'Vila Rica',isPartner:true,photos,category:'hospedagem',website:url,booking:{reservationUrl:url,availabilityQueryAvailable:true,confirmationMode:'external_motor'}};
 const rates=['Vila Aurora Premium','Vila Boa Premium'].map((roomName,i)=>({roomName,roomId:String(100+i),rateplanName:'Básica',totalCents:119600}));
 h.submit('Quero reservar');
 h.requests[1].resolve({reply:'Valores totais da estadia:\n1. Vila Aurora Premium\n2. Vila Boa Premium\nQual acomodação você prefere?',focusedBusinessId:source.id,sources:[source],availability:{businessId:source.id,available:true,currency:'BRL',arrival:'2027-01-11',departure:'2027-01-13',adults:2,kids:0,ages:[],checkedAt:new Date().toISOString(),expiresAt:new Date(Date.now()+60000).toISOString(),reservationUrl:url,rates}});await settle();
 const answer=h.elements.messages.children.at(-1),buttons=answer.querySelectorAll('.assistant-room-photo');
 assert.equal(buttons.length,1);assert.match(answer.textContent,/Encontrei 2 opções/);
 buttons[0].dispatch('click');assert.equal(viewed.url,photos[2].url);assert.equal(viewed.photos.length,2);
 h.submit('Pode mostrar fotos da Aurora?');
 h.requests[2].resolve({reply:'Aqui está.',focusedBusinessId:source.id,sources:[source]});await settle();
 h.submit('Gostei da Vila Aurora Premium, quero essa');await settle();
 assert.equal(h.requests.length,3);assert.match(h.elements.messages.children.at(-1).querySelector('.assistant-booking-link').href,/room_type_id=100/);
});
