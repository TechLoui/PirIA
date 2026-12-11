import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const source = readFileSync(new URL('../public/assets/piritur/explore.js', import.meta.url), 'utf8');
const settle = () => new Promise(resolve => setImmediate(resolve));

// This deliberately small DOM harness exercises the shipped script through its public controls.
// Assigning HTML fails the tests, including when catalogue text contains markup.
function harness({ href = 'https://piritur.com.br/', ignoreAborts = false, withSearch = true, directoryMode = false } = {}) {
  let document;
  class Element {
    constructor(tag) {
      this.tagName = tag.toUpperCase(); this.children = []; this.parentNode = null;
      this.attributes = new Map(); this.listeners = new Map(); this.dataset = {};
      this.className = ''; this.hidden = false; this.disabled = false; this.value = ''; this._text = '';
    }
    get classList() {
      const values = () => this.className.split(/\s+/).filter(Boolean);
      return {
        contains: value => values().includes(value),
        add: value => { this.className = [...new Set([...values(), value])].join(' '); },
        remove: value => { this.className = values().filter(item => item !== value).join(' '); },
        toggle: (value, force) => {
          const enabled = force ?? !values().includes(value);
          this.className = (enabled ? [...new Set([...values(), value])] : values().filter(item => item !== value)).join(' ');
          return enabled;
        },
      };
    }
    get textContent() { return this._text + this.children.map(child => child.textContent).join(''); }
    set textContent(value) { this.replaceChildren(); this._text = String(value); }
    set innerHTML(_) { throw new Error('HTML must never be assigned'); }
    get isConnected() { return this === document.body || Boolean(this.parentNode?.isConnected); }
    get open() { return this.attributes.has('open'); }
    setAttribute(name, value) { this.attributes.set(name, String(value)); }
    getAttribute(name) { return this.attributes.get(name) ?? null; }
    removeAttribute(name) { this.attributes.delete(name); }
    append(...children) {
      children.forEach(child => { child.parentNode = this; this.children.push(child); });
    }
    replaceChildren(...children) {
      this.children.forEach(child => { child.parentNode = null; }); this.children = []; this._text = ''; this.append(...children);
    }
    addEventListener(type, callback) {
      if (!this.listeners.has(type)) this.listeners.set(type, []);
      this.listeners.get(type).push(callback);
    }
    dispatch(type, properties = {}) {
      const event = { target: this, key: '', shiftKey: false, preventDefault() { this.defaultPrevented = true; }, ...properties };
      for (const callback of this.listeners.get(type) || []) callback(event);
      return event;
    }
    querySelectorAll(selector) {
      const descendants = this.children.flatMap(child => [child, ...child.querySelectorAll('*')]);
      if (selector === '*') return descendants;
      if (selector === 'button[data-discover-category]') return descendants.filter(child => child.tagName === 'BUTTON' && 'discoverCategory' in child.dataset);
      if (selector.includes('a[href]')) return descendants.filter(child => (child.tagName === 'A' && child.href) || (child.tagName === 'BUTTON' && !child.disabled));
      if (selector.startsWith('.')) return descendants.filter(child => child.classList.contains(selector.slice(1)));
      return descendants.filter(child => child.tagName.toLowerCase() === selector);
    }
    focus() { document.activeElement = this; }
    blur() { if (document.activeElement === this) document.activeElement = null; }
    getClientRects() { return this.hidden ? [] : [{}]; }
    getBoundingClientRect() { return { top: 2000, bottom: 2100, left: 0, right: 100 }; }
    scrollIntoView() { this.scrolled = true; }
    showModal() { this.setAttribute('open', ''); }
    close() { this.removeAttribute('open'); this.dispatch('close'); }
  }
  document = {
    readyState: 'complete', activeElement: null,
    createElement: tag => new Element(tag),
    getElementById: id => [document.body, ...document.body.querySelectorAll('*')].find(element => element.id === id) ?? null,
    querySelectorAll: selector => document.body.querySelectorAll(selector),
  };
  document.body = new Element('body');
  const controls = {};
  const tags = { 'discover-form': 'form', 'discover-query': 'input', 'discover-category': 'input', 'discover-results': 'div', 'discover-status': 'p', 'discover-total': 'p', 'discover-load-more': 'button', 'place-dialog': 'dialog', 'place-dialog-content': 'div', 'place-close': 'button', explorar: 'h2' };
  for (const [id, tag] of Object.entries(tags)) {
    if (!withSearch && ['discover-form', 'discover-query', 'discover-category'].includes(id)) continue;
    const element = new Element(tag); element.id = id; controls[id] = element;
    const parent = ['place-dialog-content', 'place-close'].includes(id) ? controls['place-dialog'] : document.body;
    parent.append(element);
  }
  if (directoryMode) {
    controls['discover-results'].dataset.catalogueAudience = 'all';
    const wrapper = new Element('div'); wrapper.className = 'directory-type-filter'; document.body.append(wrapper);
    const select = new Element('select'); select.id = 'discover-type';
    select.options = ['', 'pousadas', 'casas-temporada', 'hoteis', 'chales-cabanas', 'flats-lofts', 'hostels-camping', 'outros'].map(value => ({ value, textContent: value }));
    select.closest = () => wrapper; wrapper.append(select); controls['discover-type'] = select;
  }
  const chips = ['', 'hospedagem', 'gastronomia', 'passeios', 'compras', 'servicos'].map(value => {
    const element = new Element('button'); element.dataset.discoverCategory = value; document.body.append(element); return element;
  });
  const events = new Map(), requests = [], observers = [], timers = new Map(), clock = { now: 1000 };
  const window = {
    location: new URL(href), innerHeight: 800,
    history: {
      pushState(_state, _title, url) { window.location = new URL(url); },
      replaceState(_state, _title, url) { window.location = new URL(url); },
    },
    matchMedia: () => ({ matches: false }),
    addEventListener(type, callback) { if (!events.has(type)) events.set(type, []); events.get(type).push(callback); },
    removeEventListener(type, callback) { events.set(type, (events.get(type) || []).filter(item => item !== callback)); },
    dispatch(type) { for (const callback of events.get(type) || []) callback({}); },
    requestAnimationFrame: callback => { callback(); return 1; }, cancelAnimationFrame() {},
  };
  class Observer {
    constructor(callback, options) { this.callback = callback; this.options = options; observers.push(this); }
    observe(element) { this.target = element; }
    disconnect() { this.disconnected = true; }
    trigger() { this.callback([{ isIntersecting: true, target: this.target }]); }
  }
  window.IntersectionObserver = Observer;
  class ClockDate extends Date { static now() { return clock.now; } }
  let timerId = 0;
  const context = {
    document, window, URL, URLSearchParams, AbortController, Intl, Date: ClockDate, IntersectionObserver: Observer,
    setTimeout(callback) { const id = ++timerId; timers.set(id, callback); return id; },
    clearTimeout(id) { timers.delete(id); },
    fetch(url, options) {
      let resolve, reject;
      const promise = new Promise((done, fail) => { resolve = done; reject = fail; });
      if (!ignoreAborts) options.signal.addEventListener('abort', () => reject(Object.assign(new Error('aborted'), { name: 'AbortError' })), { once: true });
      requests.push({ url: new URL(url), options, resolve: data => resolve({ ok: true, json: async () => data }), reject });
      return promise;
    },
  };
  vm.runInNewContext(source, context, { filename: 'explore.js' });
  return {
    controls, chips, window, document, requests, observers, clock,
    all: selector => document.body.querySelectorAll(selector),
    submit(q = '', category = '') { controls['discover-query'].value = q; controls['discover-category'].value = category; controls['discover-form'].dispatch('submit'); },
    runTimeouts() { for (const callback of [...timers.values()]) callback(); },
  };
}

function business(id, values = {}) {
  return { id: 'place-' + id, name: 'Lugar ' + id, category: 'hospedagem', isPartner: true, isFeatured: true, summary: 'Uma descrição registrada no catálogo.', address: '', tags: [], photos: [], sources: [], ...values };
}

function payload({ page = 1, total = 18, businesses } = {}) {
  return { page, pageSize: 9, pages: Math.ceil(total / 9), total, businesses: businesses ?? Array.from({ length: Math.min(9, Math.max(0, total - (page - 1) * 9)) }, (_, index) => business((page - 1) * 9 + index + 1)) };
}

test('a category-only partner rail loads, filters and opens details without the legacy form', async () => {
  const ui = harness({ withSearch: false });
  ui.observers[0].trigger();
  ui.requests[0].resolve(payload({ total: 1 })); await settle();
  ui.chips.find(chip => chip.dataset.discoverCategory === 'passeios').dispatch('click');
  assert.equal(ui.requests[1].url.searchParams.get('category'), 'passeios');
  assert.equal(ui.requests[1].url.searchParams.get('q'), null);
  ui.requests[1].resolve(payload({ total: 1, businesses: [business('passeio', { category: 'passeios' })] })); await settle();
  ui.all('.place-details')[0].dispatch('click');
  assert.equal(ui.controls['place-dialog'].open, true);
});

test('original partner logos use the managed domain, preserve dark display and fall back safely on failure',async()=>{
  const ui=harness();ui.observers[0].trigger();
  const url='https://piritur.com.br/painel/api/piria/branding/tenant-a/4df1bc18-715e-42e4-8d6f-aa6ab3bb7c4e';
  ui.requests[0].resolve(payload({total:3,businesses:[business('brand',{logo:{url,displayTone:'dark'}}),business('foreign',{logo:{url:url.replace('piritur.com.br','evil.example.org')}}),business('injected',{logo:{url:url+'?redirect=elsewhere'}})]}));await settle();
  assert.equal(ui.all('.place-brand').length,1);const badge=ui.all('.place-brand')[0];assert.equal(badge.classList.contains('is-dark'),true);assert.equal(badge.children[0].src,url);
  await ui.all('.place-details')[0].dispatch('click');assert.equal(ui.all('.detail-brand').length,1);
  await badge.children[0].dispatch('error');assert.equal(badge.hidden,true);assert.equal(ui.all('.place-card').length,3);assert.equal(ui.all('.place-title')[0].textContent,'Lugar brand');
});

test('initial catalogue waits for the viewport, then explicit pagination prevents duplicate requests', async () => {
  const ui = harness();
  assert.equal(ui.requests.length, 0);
  assert.equal(ui.observers[0].options.rootMargin, '400px 0px');
  ui.observers[0].trigger();
  assert.equal(ui.requests.length, 1);
  assert.equal(ui.requests[0].url.pathname, '/piria/api/catalogue.php');
  assert.equal(ui.requests[0].url.searchParams.get('pageSize'), '9');
  assert.equal(ui.requests[0].options.mode, 'same-origin');
  ui.requests[0].resolve(payload()); await settle();
  assert.equal(ui.all('.place-card').length, 9);
  assert.equal(ui.all('img').length, 0, 'uncertified venues do not receive photographic covers');
  assert.equal(ui.all('.is-context').length, 9);
  assert.equal(ui.controls['discover-total'].textContent, '18 lugares');
  ui.controls['discover-load-more'].dispatch('click');
  ui.controls['discover-load-more'].dispatch('click');
  assert.equal(ui.requests.length, 2);
  ui.requests[1].resolve(payload({ page: 2 })); await settle();
  assert.equal(ui.all('.place-card').length, 18);
  assert.equal(ui.controls['discover-load-more'].hidden, true);
  assert.match(ui.controls['discover-status'].textContent, /18 de 18/);
  assert.equal(ui.window.location.search, '');
});

test('a 1500-place directory paginates normally and an unverified detail never claims date-based verification', async () => {
  const ui = harness(); ui.submit();
  const rows = payload({ total: 1500 }).businesses;
  rows[0] = business('unverified', { verificationStatus: 'unverified', verifiedAt: '2026-12-03', website: 'https://pousadacasa.com.br/',
    sources: [{ url: 'https://pousadacasa.com.br/', checkedAt: '2026-12-03', title: 'Página consultada' }] });
  ui.requests[0].resolve(payload({ total: 1500, businesses: rows })); await settle();
  assert.equal(ui.all('.place-card').length, 9); assert.equal(ui.controls['discover-total'].textContent, '1500 lugares');
  ui.all('.place-details')[0].dispatch('click');
  assert.match(ui.all('.detail-provenance')[0].textContent, /Informações a confirmar/);
  assert.doesNotMatch(ui.all('.detail-provenance')[0].textContent, /Informações conferidas em/);
  assert.ok(ui.all('a').some(link => link.textContent === 'Site informado'));
  ui.controls['place-close'].dispatch('click');
  ui.controls['discover-load-more'].dispatch('click');
  ui.requests[1].resolve(payload({ total: 1500, page: 2 })); await settle();
  assert.equal(ui.all('.place-card').length, 18); assert.equal(ui.controls['discover-load-more'].hidden, false);
});

test('a new query aborts its predecessor and an out-of-order response cannot replace current cards', async () => {
  const ui = harness({ ignoreAborts: true });
  ui.observers[0].trigger();
  ui.requests[0].resolve(payload()); await settle();
  const original = ui.all('.place-card')[0];
  ui.submit('antiga');
  assert.equal(ui.all('.place-card')[0], original, 'content remains available while loading');
  ui.submit('nova', 'gastronomia');
  assert.equal(ui.requests[1].options.signal.aborted, true);
  ui.requests[2].resolve(payload({ total: 1, businesses: [business('new', { name: 'Busca nova', category: 'gastronomia' })] })); await settle();
  ui.requests[1].resolve(payload({ total: 1, businesses: [business('old', { name: 'Busca antiga' })] })); await settle();
  assert.equal(ui.all('.place-title')[0].textContent, 'Busca nova');
  assert.equal(ui.window.location.searchParams.get('q'), 'nova');
  assert.equal(ui.window.location.searchParams.get('category'), 'gastronomia');
  assert.equal(ui.window.location.searchParams.get('audience'), 'partners');
  assert.equal(ui.controls['discover-results'].getAttribute('aria-busy'), 'false');
});

test('query cache avoids repeat network requests, expires after sixty seconds and holds at most twenty pages', async () => {
  const ui = harness();
  for (let index = 0; index <= 20; index++) {
    ui.submit('busca ' + index);
    ui.requests.at(-1).resolve(payload({ total: 1 })); await settle();
  }
  const count = ui.requests.length;
  ui.submit('busca 20'); await settle();
  assert.equal(ui.requests.length, count);
  ui.submit('busca 0');
  assert.equal(ui.requests.length, count + 1, 'oldest query was evicted');
  ui.requests.at(-1).resolve(payload({ total: 1 })); await settle();
  ui.clock.now += 60000;
  ui.submit('busca 0');
  assert.equal(ui.requests.length, count + 2, 'a sixty-second-old response is refreshed');
  ui.requests.at(-1).resolve(payload({ total: 1 })); await settle();
});

test('catalogue markup is text, photos require approval, and detail links reject unsafe or unrelated URLs', async () => {
  const ui = harness();
  ui.submit();
  const record = business('safe', {
    name: '<img src=x onerror=alert(1)>', tags: ['Primeira', 'Segunda', 'Terceira'],
    website: 'javascript:alert(1)', instagram: 'https://instagram.com.evil.com/lugar', mapsUrl: 'https://example.org/track',
    whatsapp: '+55 (62) 99999-1111', phone: '(62) 3333-4444', address: 'Centro Histórico', verifiedAt: '2026-11-29',
    photos: [
      { url: 'https://127.0.0.1/private.jpg', sourceUrl: 'https://pousadacasa.com.br/', reviewStatus: 'approved', displayAllowed: true, provider: 'official_website' },
      { url: 'https://pousadacasa.com.br/unapproved.jpg', sourceUrl: 'https://pousadacasa.com.br/', reviewStatus: 'pending', displayAllowed: true, provider: 'official_website' },
    ],
    sources: [{ url: 'https://localhost/private', title: 'Unsafe', checkedAt: '2026-11-29' }, { url: 'https://pousadacasa.com.br/', title: '<script>source</script>', checkedAt: '2026-11-29' }],
  });
  ui.requests[0].resolve(payload({ total: 1, businesses: [record] })); await settle();
  assert.equal(ui.all('.place-title')[0].textContent, record.name);
  assert.equal(ui.all('.place-tag').length, 2);
  assert.equal(ui.all('img').length, 0);
  ui.all('.place-details')[0].dispatch('click');
  const links = ui.all('a');
  assert.equal(links.length, 3);
  assert.ok(links.some(link => link.href === 'https://wa.me/5562999991111'));
  assert.ok(links.some(link => link.href.startsWith('https://www.google.com/maps/search/')));
  assert.ok(links.some(link => link.textContent === '<script>source</script>'));
  assert.ok(links.every(link => link.rel === 'noopener noreferrer' && link.target === '_blank'));
  assert.match(ui.all('.detail-provenance')[0].textContent, /29\/11\/2026/);
});

test('approved photography has provenance and a failed image becomes a textual category cover', async () => {
  const ui = harness();
  ui.submit();
  const record = business('photo', { photos: [{ url: 'https://pousadacasa.com.br/foto.jpg', sourceUrl: 'https://pousadacasa.com.br/galeria', caption: 'Jardim', attribution: 'Acervo do estabelecimento', reviewStatus: 'approved', displayAllowed: true, provider: 'official_website' }] });
  ui.requests[0].resolve(payload({ total: 1, businesses: [record] })); await settle();
  assert.equal(ui.all('img').length, 1);
  ui.all('img')[0].dispatch('error');
  assert.equal(ui.all('img').length, 0);
  assert.equal(ui.all('.place-context-note')[0].textContent, 'Informações do catálogo');
  ui.all('.place-details')[0].dispatch('click');
  assert.equal(ui.all('.place-photo-attribution')[0].textContent, 'Acervo do estabelecimento');
  assert.equal(ui.all('.place-photo-source')[0].href, 'https://pousadacasa.com.br/galeria');
});

test('long card headings use an explicit brand prefix while full names and descriptions remain accessible', async () => {
  const ui = harness(); ui.submit();
  const fullName = 'ACEAPP — Associação Cultural e Ecológica dos Artesãos em Prata de Pirenópolis';
  const summary = 'Uma associação dedicada ao trabalho artesanal em prata, à cultura local e às atividades ecológicas realizadas na cidade de Pirenópolis.';
  const records = [
    business('brand', {
      name: fullName, summary,
      photos: [{ url: 'https://aceapp.com.br/foto.jpg', sourceUrl: 'https://aceapp.com.br/', caption: fullName, reviewStatus: 'approved', displayAllowed: true, provider: 'official_website' }],
    }),
    business('long', { name: 'Associação Cultural e Ecológica dos Artesãos em Prata de Pirenópolis' }),
    business('short', { name: 'Casa — Artesanato' }),
    business('tiny-prefix', { name: 'AB — Associação Cultural e Ecológica dos Artesãos em Prata de Pirenópolis' }),
    business('large-prefix', { name: 'Uma marca com um nome que excede quarenta e cinco caracteres — Associação Cultural' }),
    business('minimum-prefix', { name: 'ABC — Associação Cultural e Ecológica dos Artesãos em Prata de Pirenópolis' }),
    business('maximum-prefix', { name: 'A'.repeat(45) + ' — Associação Cultural de Pirenópolis' }),
  ];
  ui.requests[0].resolve(payload({ total: records.length, businesses: records })); await settle();
  const headings = ui.all('.place-title');
  assert.equal(headings[0].textContent, 'ACEAPP');
  assert.equal(headings[0].getAttribute('aria-label'), fullName);
  assert.equal(headings[0].getAttribute('title'), fullName);
  assert.equal(ui.all('.place-details')[0].getAttribute('aria-label'), 'Conhecer ' + fullName);
  for (let index = 1; index <= 4; index++) assert.equal(headings[index].textContent, records[index].name);
  assert.equal(headings[5].textContent, 'ABC');
  assert.equal(headings[6].textContent, 'A'.repeat(45));
  assert.ok(Array.from(ui.all('.place-summary')[0].textContent).length <= 110);
  assert.equal(ui.all('img')[0].alt, fullName);
  ui.all('.place-details')[0].dispatch('click');
  assert.equal(ui.all('.detail-title')[0].textContent, fullName);
  assert.equal(ui.all('.detail-description')[0].textContent, summary);
  assert.ok(ui.all('.detail-gallery-caption')[0].textContent.includes(fullName), 'the approved photo caption retains the full name');
});

test('the detail gallery recovers when selecting another photo after a failed image',async()=>{
  const ui=harness();ui.submit();const photos=['first','second'].map(name=>({url:'https://pousadacasa.com.br/'+name+'.jpg',sourceUrl:'https://pousadacasa.com.br/galeria',caption:name,attribution:'Acervo oficial',reviewStatus:'approved',displayAllowed:true,provider:'official_website'}));
  ui.requests[0].resolve(payload({total:1,businesses:[business('gallery',{photos})]}));await settle();ui.all('.place-details')[0].dispatch('click');
  const figure=ui.all('.detail-gallery-main')[0],image=figure.querySelectorAll('img')[0];image.dispatch('error');assert.equal(figure.querySelectorAll('img').length,0);
  ui.all('.detail-gallery-thumb')[1].dispatch('click');assert.equal(figure.querySelectorAll('img')[0].src,photos[1].url);assert.equal(ui.all('.detail-gallery-caption')[0].textContent.includes('second'),true);
  image.dispatch('error');assert.equal(figure.querySelectorAll('img').length,0);ui.all('.detail-gallery-thumb')[0].dispatch('click');assert.equal(figure.querySelectorAll('img')[0].src,photos[0].url);
});

test('dialog closes with Escape or an outside click and restores the originating button', async () => {
  const ui = harness(); ui.submit();
  ui.requests[0].resolve(payload({ total: 1 })); await settle();
  const opener = ui.all('.place-details')[0], dialog = ui.controls['place-dialog'], close = ui.controls['place-close'];
  opener.dispatch('click');
  assert.equal(dialog.open, true);
  assert.equal(dialog.getAttribute('aria-labelledby'), 'place-detail-title');
  assert.equal(ui.document.activeElement, close);
  dialog.dispatch('keydown', { key: 'Escape' });
  assert.equal(dialog.open, false);
  assert.equal(ui.document.activeElement, opener);
  opener.dispatch('click');
  dialog.dispatch('click', { clientX: 20, clientY: 2050 });
  assert.equal(dialog.open, true, 'clicks in the dialog do not close it');
  dialog.dispatch('click', { clientX: 101, clientY: 2050 });
  assert.equal(dialog.open, false);
  assert.equal(ui.document.activeElement, opener);
});

test('a timeout releases the busy state, keeps existing cards and exposes a working retry', async () => {
  const ui = harness(); ui.submit();
  ui.requests[0].resolve(payload()); await settle();
  const card = ui.all('.place-card')[0];
  ui.submit('sem resposta'); ui.runTimeouts(); await settle();
  assert.equal(ui.requests[1].options.signal.aborted, true);
  assert.equal(ui.controls['discover-results'].getAttribute('aria-busy'), 'false');
  assert.equal(ui.all('.place-card')[0], card);
  assert.equal(ui.all('.discover-retry').length, 1);
  ui.all('.discover-retry')[0].dispatch('click');
  assert.equal(ui.requests.length, 3);
  ui.requests[2].resolve(payload({ total: 0 })); await settle();
  assert.equal(ui.all('.place-card').length, 0);
  assert.equal(ui.all('.discover-empty').length, 1);
  assert.equal(ui.controls['discover-total'].textContent, '0 lugares');
});

test('query string, category chips and browser navigation stay synchronized without page numbers', async () => {
  const ui = harness({ href: 'https://piritur.com.br/?q=cachoeira&category=passeios&page=4&utm_source=test#explorar' });
  assert.equal(ui.controls['discover-query'].value, 'cachoeira');
  assert.equal(ui.controls['discover-category'].value, 'passeios');
  assert.equal(ui.requests.length, 0);
  assert.equal(ui.window.location.searchParams.has('page'), false);
  ui.chips.find(chip => chip.dataset.discoverCategory === 'gastronomia').dispatch('click');
  assert.equal(ui.requests[0].url.searchParams.get('category'), 'gastronomia');
  ui.requests[0].resolve(payload({ total: 0 })); await settle();
  ui.window.location = new URL('https://piritur.com.br/?q=centro&category=compras#explorar');
  ui.window.dispatch('popstate');
  assert.equal(ui.controls['discover-query'].value, 'centro');
  assert.equal(ui.controls['discover-category'].value, 'compras');
  assert.equal(ui.requests[1].url.searchParams.get('page'), '1');
  ui.requests[1].resolve(payload({ total: 0 })); await settle();
});


test('homepage and searches reject nonpartners while accepting an active unfeatured partner', async () => {
  const ui = harness();
  ui.observers[0].trigger();
  assert.equal(ui.requests[0].url.searchParams.get('audience'), 'partners');
  ui.requests[0].resolve(payload({total:1,businesses:[business('not-partner',{isPartner:false,isFeatured:true})]})); await settle();
  assert.equal(ui.all('.place-card').length,0);
  assert.match(ui.controls['discover-status'].textContent,/Não foi possível/);
  ui.submit('sem parceria');
  assert.equal(ui.requests[1].url.searchParams.get('audience'),'partners');
  ui.requests[1].resolve(payload({total:1,businesses:[business('basic',{isPartner:false,isFeatured:false})]})); await settle();
  assert.equal(ui.all('.place-card').length,0);
  ui.submit('parceiro sem destaque');
  ui.requests[2].resolve(payload({total:1,businesses:[business('partner',{isPartner:true,isFeatured:false})]})); await settle();
  assert.equal(ui.all('.place-card').length,1);
  assert.equal(ui.all('.partner-banner').length,0);
});

test('partner category URLs preserve the partner audience when revisited', async () => {
  const ui = harness({href:'https://piritur.com.br/?category=hospedagem&audience=partners'});
  ui.observers[0].trigger();
  assert.equal(ui.requests[0].url.searchParams.get('audience'),'partners');
  ui.requests[0].resolve(payload({total:0}));await settle();
  ui.chips.find(chip=>chip.dataset.discoverCategory==='gastronomia').dispatch('click');
  assert.equal(ui.requests[1].url.searchParams.get('audience'),'partners');
  assert.equal(ui.window.location.searchParams.get('audience'),'partners');
});


test('an empty selection only offers partners and a featured partner opens from its card without a duplicate banner', async () => {
  const ui=harness({href:'https://piritur.com.br/?q=antigo&audience=all'});ui.observers[0].trigger();
  assert.equal(ui.requests[0].url.searchParams.get('audience'),'partners');
  assert.equal(ui.window.location.searchParams.get('audience'),'partners');
  ui.requests[0].resolve(payload({total:0}));await settle();
  assert.ok(!ui.all('button').some(button=>button.textContent==='Explorar Pirenópolis'));
  const explore=ui.all('button').find(button=>button.textContent==='Ver todos os parceiros');
  assert.ok(explore);assert.equal(ui.requests.length,1);explore.dispatch('click');
  assert.equal(ui.requests[1].url.searchParams.get('audience'),'partners');
  assert.equal(ui.requests[1].url.searchParams.get('q'),null);
  ui.requests[1].resolve(payload({total:1}));await settle();
  const home=harness();home.observers[0].trigger();home.requests[0].resolve(payload({total:1,businesses:[business('featured')]}));await settle();
  assert.equal(home.all('.partner-banner').length,0);
  const open=home.all('.place-details')[0];assert.ok(open);open.dispatch('click');
  assert.equal(home.controls['place-dialog'].open,true);
});

test('category buttons immediately render photographic partner cards without scrolling or repeating the active selection',async()=>{
  const ui=harness(),chip=ui.chips.find(button=>button.dataset.discoverCategory==='gastronomia');
  chip.dispatch('click');
  assert.equal(ui.requests.length,1);assert.equal(ui.requests[0].url.searchParams.get('category'),'gastronomia');
  assert.equal(ui.controls['discover-category'].value,'gastronomia');assert.equal(chip.getAttribute('aria-pressed'),'true');
  assert.equal(ui.controls.explorar.scrolled,undefined);
  const photo={url:'https://example.org/pizza.jpg',sourceUrl:'https://example.org/',caption:'Pizza do estabelecimento',attribution:'Acervo do parceiro',reviewStatus:'approved',displayAllowed:true,provider:'official_website'};
  ui.requests[0].resolve(payload({total:1,businesses:[business('pizza',{name:'Pizza da Serra',category:'gastronomia',photos:[photo]})]}));await settle();
  assert.equal(ui.all('.place-card').length,1);assert.equal(ui.all('img')[0].src,photo.url);
  chip.dispatch('click');await settle();assert.equal(ui.requests.length,1);
});

test('free search submits typed words with the category and clearing the field restores the cached category without extra traffic',async()=>{
  const ui=harness(),chip=ui.chips.find(button=>button.dataset.discoverCategory==='gastronomia');
  chip.dispatch('click');ui.requests[0].resolve(payload({total:1,businesses:[business('all-food',{category:'gastronomia'})]}));await settle();
  const query=ui.controls['discover-query'];query.value='Quero pizza';query.focus();query.dispatch('input');assert.equal(ui.requests.length,1);
  ui.controls['discover-form'].dispatch('submit');assert.equal(ui.document.activeElement,null);
  assert.equal(ui.requests[1].url.searchParams.get('q'),'Quero pizza');assert.equal(ui.requests[1].url.searchParams.get('category'),'gastronomia');
  ui.requests[1].resolve(payload({total:0}));await settle();
  query.value='';query.dispatch('search');await settle();assert.equal(ui.requests.length,2);
  assert.equal(ui.window.location.searchParams.get('q'),null);assert.equal(ui.window.location.searchParams.get('category'),'gastronomia');assert.equal(ui.all('.place-card').length,1);
});

test('city guide loads nonpartners by lodging type, paginates and preserves its separate endpoint', async()=>{
  const ui=harness({directoryMode:true,href:'https://piritur.com.br/explorar/?category=hospedagem&type=casas-temporada'});
  ui.observers[0].trigger();
  assert.equal(ui.requests[0].url.pathname,'/piria/api/directory.php');
  assert.equal(ui.requests[0].url.searchParams.get('type'),'casas-temporada');
  assert.equal(ui.requests[0].url.searchParams.get('pageSize'),'24');
  const rows=Array.from({length:24},(_,index)=>business('casa-'+index,{isPartner:false}));
  ui.requests[0].resolve({page:1,pageSize:24,pages:2,total:25,businesses:rows});await settle();
  assert.equal(ui.all('.place-card').length,24);assert.equal(ui.controls['discover-load-more'].hidden,false);
  ui.controls['discover-load-more'].dispatch('click');
  ui.requests[1].resolve({page:2,pageSize:24,pages:2,total:25,businesses:[business('last',{isPartner:false})]});await settle();
  assert.equal(ui.all('.place-card').length,25);assert.equal(ui.controls['discover-load-more'].hidden,true);
  assert.equal(ui.window.location.searchParams.get('type'),'casas-temporada');
  assert.equal(ui.window.location.searchParams.has('audience'),false);
});

test('city guide changes lodging type, clears it on another category and opens an informational listing',async()=>{
  const ui=harness({directoryMode:true,href:'https://piritur.com.br/explorar/?category=hospedagem&type=pousadas'});
  const select=ui.controls['discover-type'];select.value='casas-temporada';select.dispatch('change');
  assert.equal(ui.requests[0].url.searchParams.get('type'),'casas-temporada');
  ui.requests[0].resolve({page:1,pageSize:24,pages:1,total:1,businesses:[business('nova',{isPartner:false,verificationStatus:'unverified',website:'https://casanova.com.br/',instagram:'https://www.instagram.com/casanova/',sources:[{url:'https://www.destinopiri.com.br/casa-nova',title:'Anúncio',checkedAt:'2026-12-10'}]})]});await settle();
  assert.equal(ui.all('.place-channel-link').length,2);
  assert.ok(ui.all('.place-channel-link').every(link=>link.target==='_blank'&&link.rel==='noopener noreferrer'));
  ui.all('.place-details')[0].dispatch('click');
  assert.equal(ui.controls['place-dialog'].open,true);
  assert.ok(ui.all('a').some(a=>a.textContent==='Ver anúncio da hospedagem'));
  ui.controls['place-close'].dispatch('click');
  ui.chips.find(c=>c.dataset.discoverCategory==='gastronomia').dispatch('click');
  assert.equal(ui.requests[1].url.searchParams.get('category'),'gastronomia');
  assert.equal(ui.requests[1].url.searchParams.has('type'),false);
  assert.equal(select.disabled,true);assert.equal(select.closest().hidden,true);
  assert.equal(ui.window.location.searchParams.has('type'),false);
});
