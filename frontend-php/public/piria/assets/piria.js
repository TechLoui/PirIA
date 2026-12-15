(() => {
  'use strict';
  const dialog = document.getElementById('explore-dialog');
  const form = document.getElementById('explore-form');
  const query = document.getElementById('explore-query');
  const results = document.getElementById('search-results');
  const status = document.getElementById('result-status');
  const listView = document.getElementById('explore-list-view');
  const detailView = document.getElementById('explore-detail-view');
  const pageLabel = document.getElementById('result-page');
  const pagination = document.getElementById('result-pagination');
  const previous = document.getElementById('previous-page');
  const next = document.getElementById('next-page');
  const menuButton = document.querySelector('.menu-toggle');
  const menu = document.getElementById('site-nav');
  const header = document.querySelector('.site-header');
  const filters = [...document.querySelectorAll('[data-filter]')];
  const names = { hospedagem: 'Onde ficar', gastronomia: 'Onde comer', passeios: 'Natureza & experiências', compras: 'Arte & compras', servicos: 'Serviços' };
  const cache = new Map();
  const state = { category: '', q: '', page: 1, pages: 0, opener: null, controller: null, ticket: 0, scroll: 0 };
  function element(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = String(text);
    return node;
  }
  function safeUrl(value) {
    if (typeof value !== 'string' || value.length > 2048) return null;
    try { const url = new URL(value); return url.protocol === 'https:' && !url.username && !url.password ? url.href : null; } catch { return null; }
  }
  function externalLink(label, value) {
    const href = safeUrl(value); if (!href) return null;
    const link = element('a', 'button button-outline', label + ' ↗');
    link.href = href; link.target = '_blank'; link.rel = 'noopener noreferrer'; return link;
  }
  function closeMenu() { menu.classList.remove('is-open'); header.classList.remove('is-menu-open'); menuButton.setAttribute('aria-expanded', 'false'); menuButton.setAttribute('aria-label', 'Abrir menu'); }
  menuButton.addEventListener('click', () => { const open = menuButton.getAttribute('aria-expanded') !== 'true'; menu.classList.toggle('is-open', open); header.classList.toggle('is-menu-open', open); menuButton.setAttribute('aria-expanded', String(open)); menuButton.setAttribute('aria-label', open ? 'Fechar menu' : 'Abrir menu'); });
  menu.querySelectorAll('a').forEach(link => link.addEventListener('click', closeMenu));
  document.addEventListener('click', event => { if (!event.target.closest('.site-header')) closeMenu(); });
  document.addEventListener('keydown', event => { if (event.key === 'Escape') closeMenu(); });
  matchMedia('(min-width: 1021px)').addEventListener('change', closeMenu);
  function setCategory(category) { state.category = Object.hasOwn(names, category) ? category : ''; filters.forEach(button => { const selected = button.dataset.filter === state.category; button.classList.toggle('selected', selected); button.setAttribute('aria-pressed', String(selected)); }); }
  function showList() { listView.hidden = false; detailView.hidden = true; detailView.replaceChildren(); document.getElementById('explore-title').textContent = 'Encontre sua próxima descoberta.'; }
  function openExplore(category, opener, initialQuery = '') {
    closeMenu(); state.opener = opener; showList();
    if (category !== undefined) { setCategory(category); state.page = 1; state.q = initialQuery.trim(); query.value = state.q; }
    if (!dialog.open) dialog.showModal();
    dialog.scrollTop = 0; query.focus({ preventScroll: true }); load();
  }
  document.querySelectorAll('[data-explore]').forEach(button => button.addEventListener('click', () => openExplore(button.dataset.category || '', button, button.dataset.query || '')));
  document.querySelectorAll('[data-open-piria]').forEach(button => button.addEventListener('click', () => document.getElementById('assistant-launcher')?.click()));
  dialog.querySelector('.close-dialog').addEventListener('click', () => dialog.close());
  dialog.addEventListener('keydown', event => { if (event.key === 'Escape') { event.preventDefault(); dialog.close(); } });
  dialog.addEventListener('click', event => { if (event.target === dialog) { const box = dialog.getBoundingClientRect(); if (event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom) dialog.close(); } });
  dialog.addEventListener('close', () => { state.controller?.abort(); state.ticket++; state.opener?.focus({ preventScroll: true }); });
  filters.forEach(button => button.addEventListener('click', () => { setCategory(button.dataset.filter); state.q = query.value.trim(); state.page = 1; load(); }));
  form.addEventListener('submit', event => { event.preventDefault(); state.q = query.value.trim(); state.page = 1; load(); });
  previous.addEventListener('click', () => { if (state.page > 1) { state.page--; load(true); } });
  next.addEventListener('click', () => { if (state.page < state.pages) { state.page++; load(true); } });
  function message(title, text, retry = false) {
    const box = element('div', 'search-message'); box.append(element('strong', '', title), element('p', '', text));
    if (retry) { const button = element('button', 'button button-outline button-small', 'Tentar novamente'); button.type = 'button'; button.addEventListener('click', () => load()); box.append(button); }
    results.replaceChildren(box);
  }
  function renderCard(business) {
    const card = element('article', 'place-card'+(business.isPartner===true?' is-partner':'')),identity=element('div','pg-card-identity'),namesBox=element('div');
    namesBox.append(element('p', 'place-category', names[business.category] || 'Pirenópolis'), element('h3', '', business.name));const logo=business.isPartner===true?window.PiriPartnerGallery?.logo(business):null;if(logo)identity.append(logo);identity.append(namesBox);card.append(identity);
    if(business.isPartner===true)card.append(element('span','place-partner-label','★ Parceiro PiriTur'));
    const gallery=window.PiriPartnerGallery?.create({name:business.name,photos:business.photos});if(gallery)card.append(gallery);
    if (business.summary) card.append(element('p', 'place-summary', business.summary));
    if (business.address) card.append(element('p', 'place-address', business.address));
    const details = element('button', 'place-details', 'Conhecer este lugar'); details.type = 'button'; details.setAttribute('aria-label', 'Conhecer ' + business.name); details.append(element('span', '', '↗')); details.addEventListener('click', () => showDetail(business, details));
    card.append(details); return card;
  }
  function renderData(data) {
    const businesses = Array.isArray(data.businesses) ? data.businesses : [];
    const total = Number.isSafeInteger(data.total) ? data.total : businesses.length;
    state.pages = Number.isSafeInteger(data.pages) ? data.pages : Math.ceil(total / 12);
    if (!businesses.length) message('Vamos tentar outro caminho?', 'Não encontramos opções para esta busca. Use um nome mais curto ou escolha outra categoria.');
    else results.replaceChildren(...businesses.map(renderCard));
    status.textContent = total ? total + (total === 1 ? ' opção para descobrir' : ' opções para descobrir') : 'Nenhuma opção nesta seleção';
    pageLabel.textContent = state.pages > 1 ? 'Página ' + state.page + ' de ' + state.pages : '';
    document.getElementById('pagination-label').textContent = state.page + ' / ' + state.pages;
    pagination.hidden = state.pages < 2; previous.disabled = state.page <= 1; next.disabled = state.page >= state.pages;
  }
  async function load(scroll = false) {
    const ticket = ++state.ticket;
    state.controller?.abort(); state.controller = new AbortController();
    const parameters = new URLSearchParams({ page: String(state.page), pageSize: '12' });
    if (state.category) parameters.set('category', state.category);
    if (state.q) parameters.set('q', state.q);
    const key = parameters.toString(), cached = cache.get(key);
    const submit = form.querySelector('button[type=submit]');
    if (cached && Date.now() - cached.at < 60000) { results.setAttribute('aria-busy', 'false'); submit.disabled = false; renderData(cached.data); if (scroll) dialog.scrollTop = 0; return; }
    status.textContent = 'Procurando seu próximo encontro com Piri…'; pageLabel.textContent = ''; pagination.hidden = true; results.setAttribute('aria-busy', 'true');
    if (!results.children.length || results.querySelector('.search-message')) { const loading = element('div', 'search-loading'); loading.append(element('span', 'loading-spinner'), element('span', '', 'Só um instante. Estamos buscando as opções.')); results.replaceChildren(loading); }
    submit.disabled = true; previous.disabled = true; next.disabled = true;
    let timedOut = false;
    const controller = state.controller, timeout = setTimeout(() => { timedOut = true; controller.abort(); }, 15000);
    try {
      const response = await fetch(new URL('api/catalogue.php?' + key, document.baseURI), { headers: { Accept: 'application/json' }, credentials: 'omit', redirect: 'error', signal: controller.signal });
      const data = await response.json();
      if (!response.ok || !Array.isArray(data.businesses)) throw new Error('catalogue_unavailable');
      if (ticket !== state.ticket || !dialog.open) return;
      cache.set(key, { data, at: Date.now() }); if (cache.size > 30) cache.delete(cache.keys().next().value);
      renderData(data); if (scroll) dialog.scrollTop = 0;
    } catch (error) {
      if (ticket !== state.ticket || !dialog.open || error.name === 'AbortError' && !timedOut) return;
      status.textContent = 'A busca precisa de mais um instante.';
      message('Não conseguimos consultar agora.', 'Tente novamente em instantes. Sua busca permanece aqui.', true);
    } finally {
      clearTimeout(timeout);
      if (ticket === state.ticket) { results.setAttribute('aria-busy', 'false'); submit.disabled = false; }
    }
  }
  function showDetail(business, opener) {
    state.scroll = dialog.scrollTop; listView.hidden = true; detailView.hidden = false; document.getElementById('explore-title').textContent = 'Um pouco mais desta descoberta.';
    const back = element('button', 'detail-back', '← Voltar às opções'); back.type = 'button'; back.addEventListener('click', () => { showList(); dialog.scrollTop = state.scroll; opener.focus({ preventScroll: true }); });
    const detail = element('article', 'place-detail');
    detail.append(element('p', 'place-category', names[business.category] || 'Pirenópolis'), element('h3', '', business.name));
    if (business.summary) detail.append(element('p', 'detail-description', business.summary));
    if (business.address) { const address = element('div', 'detail-address'); address.append(element('strong', '', 'Onde encontrar'), document.createTextNode(business.address)); detail.append(address); }
    const links = element('div', 'detail-links');
    const contacts = [['Site oficial', business.website], ['Instagram', business.instagram]];
    if (business.whatsapp) { const phone = business.whatsapp.replace(/\D/g, ''); if (/^\d{7,15}$/.test(phone)) contacts.push(['Conversar no WhatsApp', 'https://wa.me/' + phone]); }
    let maps = safeUrl(business.mapsUrl);
    if (!maps && Number.isFinite(business.location?.latitude) && Number.isFinite(business.location?.longitude)) maps = 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(business.location.latitude + ',' + business.location.longitude);
    if (!maps && business.address) maps = 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(business.address + ', Pirenópolis GO');
    if (maps) contacts.push(['Ver no mapa', maps]);
    for (const [label, href] of contacts) { const link = externalLink(label, href); if (link) links.append(link); }
    if (links.children.length) detail.append(links);
    if (business.phone) detail.append(element('p', 'detail-phone', 'Contato informado: ' + business.phone));
    const approved = (business.photos || []).filter(photo => photo?.reviewStatus === 'approved' && photo.displayAllowed === true && photo.provider === 'official_website' && safeUrl(photo.url));
    const carousel=window.PiriPartnerGallery?.create({name:business.name,photos:approved});
    if(carousel){carousel.classList.add('pg-detail');detail.append(carousel);}
    else if (approved.length) {
      const gallery = element('div', 'detail-gallery');
      for (const photo of approved.slice(0, 6)) { const figure = element('figure'); const img = element('img'); img.src = safeUrl(photo.url); img.alt = photo.caption || business.name; img.loading = 'lazy'; img.decoding = 'async'; img.referrerPolicy = 'no-referrer'; img.addEventListener('error', () => figure.remove(), { once: true }); figure.append(img); if (photo.caption || photo.attribution) figure.append(element('figcaption', '', [photo.caption, photo.attribution].filter(Boolean).join(' · '))); gallery.append(figure); }
      detail.append(gallery);
    }
    detail.append(element('p', 'detail-footer', 'Informações do catálogo do PiriTour. Confirme atendimento, condições e disponibilidade nos canais do estabelecimento. A consulta não confirma uma reserva.'));
    detailView.replaceChildren(back, detail); dialog.scrollTop = 0; back.focus({ preventScroll: true });
  }

  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const catalogue = document.querySelector('.catalog-photo-composition');
  const conversation = document.getElementById('conversation-story');
  const conversationSteps = [...document.querySelectorAll('[data-conversation-step]')];
  const conversationImages = [...document.querySelectorAll('[data-conversation-image]')];
  const conversationCaptions = [...document.querySelectorAll('[data-conversation-caption]')];
  const conversationCount = document.querySelector('[data-conversation-count]');
  const conversationPlayback = window.PiriaConversationMotion?.create({ root: conversation, steps: conversationSteps, reducedMotion });
  const clamp = (value, min = 0, max = 1) => Math.max(min, Math.min(max, value));
  let framePending = false, conversationIndex = -1;
  function updateScroll() {
    framePending = false;
    const scroll = window.scrollY || 0, height = window.innerHeight;
    header.classList.toggle('is-scrolled', scroll > 24);
    if (!reducedMotion.matches) {
      const pageHeight = Math.max(1, document.documentElement.scrollHeight);
      const scrollRange = Math.max(0, pageHeight - height);
      const available = Math.max(1, scrollRange);
      const readingScroll = clamp(scroll, 0, scrollRange);
      document.documentElement.style.setProperty('--page-progress', String(clamp(scroll / available)));
      document.documentElement.style.setProperty('--circuit-progress', String(scrollRange === 0 || readingScroll >= scrollRange - 1 ? 1 : clamp((readingScroll + height * .58) / pageHeight)));
      document.documentElement.style.setProperty('--hero-shift', Math.min(20, scroll * .045) + 'px');
      document.documentElement.style.setProperty('--hero-photo-shift', Math.min(14, scroll * .025) + 'px');
      if (catalogue) {
        const box = catalogue.getBoundingClientRect();
        catalogue.style.setProperty('--catalog-progress', String(clamp((height - box.top) / (height + box.height))));
      }
    }
    if (conversation && conversationSteps.length) {
      const target = height * (window.innerWidth <= 600 ? .77 : .53);
      let chosen = 0, nearest = Infinity;
      conversationSteps.forEach((step, index) => {
        const box = step.getBoundingClientRect(), distance = Math.abs(box.top + box.height / 2 - target);
        if (distance < nearest) { chosen = index; nearest = distance; }
      });
      if (chosen !== conversationIndex) {
        conversationIndex = chosen;
        conversationSteps.forEach((step, index) => step.classList.toggle('is-current', index === chosen));
        conversationImages.forEach((photo, index) => { photo.classList.toggle('is-current', index === chosen); photo.setAttribute('aria-hidden', String(index !== chosen)); });
        conversationCaptions.forEach((caption, index) => { caption.hidden = index !== chosen; });
        if (conversationCount) conversationCount.textContent = String(chosen + 1).padStart(2, '0');
      }
      conversationPlayback?.activate(chosen);
      const box = conversation.getBoundingClientRect();
      const progress = clamp((target - box.top) / Math.max(1, box.height - height * .3));
      conversation.style.setProperty('--conversation-progress', String(progress));
    }
  }
  function scheduleScroll() { if (!framePending) { framePending = true; requestAnimationFrame(updateScroll); } }
  addEventListener('scroll', scheduleScroll, { passive: true });
  addEventListener('resize', scheduleScroll, { passive: true });
  reducedMotion.addEventListener('change', () => {
    if (reducedMotion.matches) {
      ['--hero-shift', '--hero-photo-shift', '--circuit-progress'].forEach(name => document.documentElement.style.removeProperty(name));
      document.querySelectorAll('.reveal').forEach(node => node.classList.add('is-visible'));
    }
    scheduleScroll();
  });
  if ('IntersectionObserver' in window && !reducedMotion.matches) {
    const observer = new IntersectionObserver(entries => {
      for (const entry of entries) if (entry.isIntersecting) { entry.target.classList.add('is-visible'); observer.unobserve(entry.target); }
    }, { threshold: .1, rootMargin: '0px 0px -20px 0px' });
    document.querySelectorAll('.platform-title,.platform-copy,.benefit-card,.process-card,.network-panel,.catalog-demo-copy,.catalog-photo-composition,.participate-panel,.faq-intro').forEach(node => { node.classList.add('reveal'); observer.observe(node); });
  }
  updateScroll();
})();
