(() => {
  'use strict';

  function initializeDiscovery() {
    const form = document.getElementById('discover-form');
    const query = document.getElementById('discover-query');
    const category = document.getElementById('discover-category');
    const results = document.getElementById('discover-results');
    const status = document.getElementById('discover-status');
    const total = document.getElementById('discover-total');
    const more = document.getElementById('discover-load-more');
    const empty = document.getElementById('discover-empty');
    const dialog = document.getElementById('place-dialog');
    const detail = document.getElementById('place-dialog-content');
    const close = document.getElementById('place-close');
    if (![results, status, total, more, dialog, detail, close].every(Boolean)) return;
    const directoryMode = results.dataset.catalogueAudience === 'all';
    const lodgingType = document.getElementById('discover-type');
    const types = ['pousadas', 'casas-temporada', 'hoteis', 'chales-cabanas', 'flats-lofts', 'hostels-camping', 'outros'];
    const cleanType = value => directoryMode && types.includes(value) ? value : '';

    const categories = {
      hospedagem: 'Onde ficar', gastronomia: 'Onde comer', passeios: 'Passeios e natureza',
      compras: 'Compras e artesanato', servicos: 'Serviços',
    };
    const chips = [...document.querySelectorAll('button[data-discover-category]')];
    const cache = new Map();
    const pageSize = directoryMode ? 24 : 9;
    const cacheLifetime = 60000;
    const state = {
      q: '', category: '', type: '', audience: directoryMode ? 'all' : 'partners', page: 0, pages: 0, total: 0, items: [], resultKey: null,
      started: false, loading: false, pendingKey: null, controller: null, ticket: 0, opener: null,
    };
    let observer = null;
    let fallbackFrame = null;

    function node(tag, className, text) {
      const result = document.createElement(tag);
      if (className) result.className = className;
      if (text !== undefined) result.textContent = String(text);
      return result;
    }

    function text(value, maximum = 2400) {
      return typeof value === 'string'
        ? Array.from(value.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '').trim()).slice(0, maximum).join('')
        : '';
    }

    function cleanQuery(value) {
      return text(value, 160).replace(/\s+/g, ' ');
    }

    function cleanCategory(value) {
      return Object.hasOwn(categories, value) ? value : '';
    }

    // The protocol allowlist is HTTPS. Private, local and credential-bearing URLs are never rendered.
    function httpsUrl(value) {
      if (typeof value !== 'string' || value.length > 2048 || /[\u0000-\u0020\u007f\\]/.test(value)) return null;
      try {
        const url = new URL(value);
        const host = url.hostname.toLowerCase();
        if (url.protocol !== 'https:' || url.username || url.password || (url.port && url.port !== '443')
          || !/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z][a-z0-9-]{1,62}$/i.test(host)
          || /(?:^|\.)(?:localhost|local|internal|invalid|test|example|home|lan)$/.test(host)) return null;
        return url.href;
      } catch { return null; }
    }

    function externalLink(label, value, className = 'detail-link') {
      const href = httpsUrl(value);
      if (!href) return null;
      const link = node('a', className, label);
      link.href = href;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      return link;
    }

    function validDate(value) {
      if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return '';
      const date = new Date(value + 'T12:00:00Z');
      return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value ? value : '';
    }

    function dateLabel(value) {
      return new Intl.DateTimeFormat('pt-BR', { timeZone: 'UTC' }).format(new Date(value + 'T12:00:00Z'));
    }

    function approvedPhotos(business) {
      return (Array.isArray(business.photos) ? business.photos : []).filter(photo => photo
        && photo.reviewStatus === 'approved' && photo.displayAllowed === true && photo.provider === 'official_website'
        && httpsUrl(photo.url) && httpsUrl(photo.sourceUrl)).slice(0, 12);
    }

    function businessLogo(business, expanded = false) {
      const src = httpsUrl(business.logo?.url);
      if (!src) return null;
      const parsed = new URL(src);
      if (!['https://piritur.com.br', 'https://www.piritur.com.br', window.location.origin].includes(parsed.origin)
        || !/^\/painel\/api\/piria\/branding\/[A-Za-z0-9_-]{1,128}\/[a-f0-9-]{36}$/.test(parsed.pathname) || parsed.search || parsed.hash) return null;
      const badge = node('span', 'place-brand' + (expanded ? ' detail-brand' : '') + (business.logo.displayTone === 'dark' ? ' is-dark' : ''));
      const image = node('img');
      image.src = src; image.alt = 'Logo de ' + business.name; image.width = 112; image.height = 64;
      image.loading = 'lazy'; image.decoding = 'async'; image.referrerPolicy = 'no-referrer';
      image.addEventListener('error', () => { badge.hidden = true; }, { once: true });
      badge.append(image); return badge;
    }

    function photoFigure(business, expanded = false) {
      if(!expanded&&window.PiriPartnerGallery){const gallery=window.PiriPartnerGallery.create({name:business.name,photos:approvedPhotos(business)});if(gallery)return gallery;}
      const photo = approvedPhotos(business)[0];
      const figure = node('figure', 'place-photo' + (expanded ? ' detail-photo' : ''));
      figure.dataset.category = business.category;
      function useContext() {
        figure.classList.add('is-context');
        figure.replaceChildren(node('span', 'place-category-mark', categories[business.category]), node('figcaption', 'place-context-note', 'Informações do catálogo'));
      }
      if (!photo) { useContext(); return figure; }
      const image = node('img');
      image.width = 640;
      image.height = 480;
      image.loading = 'lazy';
      image.decoding = 'async';
      image.referrerPolicy = 'no-referrer';
      image.src = httpsUrl(photo.url);
      image.alt = text(photo.caption, 240) || business.name;
      figure.append(image);
      if (expanded) {
        const caption = node('figcaption', 'place-photo-caption', text(photo.caption, 240) || 'Imagem do estabelecimento');
        const attribution = text(photo.attribution, 500);
        if (attribution) caption.append(node('span', 'place-photo-attribution', attribution));
        const source = externalLink('Origem da imagem', photo.sourceUrl, 'place-photo-source');
        if (source) caption.append(source);
        figure.append(caption);
      }
      image.addEventListener('error', useContext, { once: true });
      return figure;
    }

    function shortSummary(value) {
      const summary = text(value).replace(/\s+/g, ' ');
      if (Array.from(summary).length <= 110) return summary;
      return Array.from(summary).slice(0, 109).join('').replace(/\s+\S*$/, '') + '…';
    }

    function cardName(fullName) {
      const separator = fullName.indexOf(' — ');
      if (Array.from(fullName).length <= 50 || separator === -1) return fullName;
      const brand = fullName.slice(0, separator).trim();
      const length = Array.from(brand).length;
      return length >= 3 && length <= 45 ? brand : fullName;
    }

    function renderCard(business) {
      const card = node('article', 'place-card'+(business.isPartner===true?' is-partner':''));
      card.dataset.category = business.category;
      const surface = node('div', 'place-card-surface');
      const body = node('div', 'place-body');
      const heading = node('h3', 'place-title', cardName(business.name));
      heading.setAttribute('aria-label', business.name);
      heading.setAttribute('title', business.name);
      const logo = businessLogo(business);
      const identity = node('div', 'place-identity' + (logo ? ' has-logo' : ''));
      const names = node('div', 'place-identity-copy'); names.append(node('p', 'place-category', categories[business.category]), heading);
      if (logo) identity.append(logo); identity.append(names); body.append(identity);
      if (business.summary) body.append(node('p', 'place-summary', shortSummary(business.summary)));
      if (directoryMode && business.address) body.append(node('p', 'place-locality', text(business.address, 160)));
      if (business.isPartner === true) { const badge=node('span','place-partner-label'),star=node('span','place-partner-icon','★');star.setAttribute('aria-hidden','true');badge.append(star,node('span','','Parceiro PiriTur'));body.append(badge); }
      const tags = (Array.isArray(business.tags) ? business.tags : []).map(tag => text(tag, 60)).filter(tag => tag && !tag.startsWith('tipo:')).slice(0, 2);
      if (tags.length) {
        const list = node('ul', 'place-tags');
        tags.forEach(tag => list.append(node('li', 'place-tag', tag)));
        body.append(list);
      }
      if (directoryMode) {
        const channels = node('div', 'place-public-channels');
        const instagram = httpsUrl(business.instagram);
        const available = [['Site ↗', business.website, 'Site de ' + business.name]];
        if (instagram && ['instagram.com', 'www.instagram.com'].includes(new URL(instagram).hostname)) available.push(['Instagram ↗', instagram, 'Instagram de ' + business.name]);
        for (const [label, href, description] of available) {
          const link = externalLink(label, href, 'place-channel-link');
          if (link) { link.setAttribute('aria-label', description); link.addEventListener('click',()=>window.PiriturMetrics?.record(business.id,label.includes('Instagram')?'instagram_click':'website_click')); channels.append(link); }
        }
        if (channels.children.length) body.append(channels);
      }
      const button = node('button', 'place-details', 'Conhecer');
      button.type = 'button';
      button.setAttribute('aria-label', 'Conhecer ' + business.name);
      button.setAttribute('aria-haspopup', 'dialog');
      button.addEventListener('click', () => openDetail(business, button));
      body.append(button);
      surface.append(photoFigure(business), body);
      card.append(surface);
      return card;
    }

    function mapUrl(business) {
      const supplied = httpsUrl(business.mapsUrl);
      if (supplied) {
        const url = new URL(supplied);
        const host = url.hostname;
        if ((['www.google.com', 'google.com', 'www.google.com.br', 'google.com.br'].includes(host) && url.pathname.startsWith('/maps'))
          || ['maps.google.com', 'maps.google.com.br', 'maps.app.goo.gl', 'www.openstreetmap.org', 'openstreetmap.org', 'www.waze.com', 'waze.com'].includes(host)
          || (host === 'goo.gl' && url.pathname.startsWith('/maps/'))) return supplied;
      }
      const location = business.location;
      if (location && Number.isFinite(location.latitude) && Number.isFinite(location.longitude)
        && location.latitude >= -17 && location.latitude <= -14 && location.longitude >= -50 && location.longitude <= -47) {
        return 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(location.latitude + ',' + location.longitude);
      }
      return business.address
        ? 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(business.address + ', Pirenópolis GO') : null;
    }

    function whatsappUrl(value) {
      if (typeof value !== 'string') return null;
      if (/^https:\/\/wa\.me\/[0-9]{7,15}\/?$/.test(value)) return value;
      if (!/^\+?[0-9 ()-]{7,30}$/.test(value)) return null;
      const digits = value.replace(/\D/g, '');
      return /^[0-9]{7,15}$/.test(digits) ? 'https://wa.me/' + digits : null;
    }

    let disposeExperience = null;
    function detailGallery(business) {
      if(window.PiriPartnerGallery){const gallery=window.PiriPartnerGallery.create({name:business.name,photos:approvedPhotos(business)});if(gallery){gallery.classList.add('pg-detail');return gallery;}}
      const photos = approvedPhotos(business);
      if (!photos.length) return null;
      const gallery = node('section', 'detail-gallery'), figure = node('figure', 'detail-gallery-main');
      const image = node('img'), caption = node('figcaption', 'detail-gallery-caption'), thumbnails = node('div', 'detail-gallery-thumbs');
      image.decoding = 'async'; image.referrerPolicy = 'no-referrer'; image.width = 1200; image.height = 600;
      figure.append(image, caption); gallery.append(figure);
      const buttons = [];
      function select(index) {
        figure.replaceChildren(image, caption);
        const photo = photos[index]; image.src = httpsUrl(photo.url); image.alt = text(photo.caption, 240) || business.name;
        caption.replaceChildren(node('span', '', text(photo.caption, 240) || business.name));
        const attribution = text(photo.attribution, 500), source = externalLink('Fonte da foto', photo.sourceUrl, 'place-photo-source');
        if (attribution) caption.append(node('small', 'place-photo-attribution', attribution));
        if (source) caption.append(source);
        buttons.forEach((button, i) => button.setAttribute('aria-pressed', String(i === index)));
      }
      photos.forEach((photo, index) => {
        const button = node('button', 'detail-gallery-thumb'), thumb = node('img'); button.type = 'button'; button.setAttribute('aria-label', 'Ver foto ' + (index + 1) + ': ' + (text(photo.caption, 160) || business.name));
        thumb.src = httpsUrl(photo.url); thumb.alt = ''; thumb.loading = 'lazy'; thumb.referrerPolicy = 'no-referrer'; button.append(thumb);
        button.addEventListener('click', () => select(index)); thumbnails.append(button); buttons.push(button);
      });
      if (photos.length > 1) gallery.append(thumbnails); select(0);
      image.addEventListener('error', () => { figure.replaceChildren(node('figcaption', 'place-context-note', 'Esta imagem está indisponível. Conheça o lugar pelas informações abaixo.')); });
      return gallery;
    }
    function openDetail(business, opener) {
      window.PiriturMetrics?.record(business.id, 'profile_view');
      disposeExperience?.(); disposeExperience = null;
      const article = node('article', 'place-detail');
      const gallery = detailGallery(business); if (gallery) article.append(gallery);
      const layout = node('div', 'detail-layout'), overview = node('div', 'detail-overview'), sidebar = node('aside', 'detail-sidebar');
      const heading = node('h2', 'detail-title', business.name);
      heading.id = 'place-detail-title';
      const logo = businessLogo(business, true), identity = node('div', 'detail-identity');
      const names = node('div'); names.append(node('p', 'place-category', categories[business.category]), heading);
      if (logo) identity.append(logo); identity.append(names);
      overview.append(identity);
      if (business.summary) overview.append(node('p', 'detail-description', business.summary));
      if (business.visitorInfo) { const information=node('section','detail-visitor-info'); information.append(node('h3','','Para sua visita'),node('p','',text(business.visitorInfo,6000))); overview.append(information); }
      const tags = (Array.isArray(business.tags) ? business.tags : []).filter(t => typeof t === 'string' && !t.startsWith('tipo:')).slice(0, 6);
      if (tags.length) { const list = node('div', 'detail-tags'); tags.forEach(t => list.append(node('span', '', text(t, 60)))); overview.append(list); }
      layout.append(overview, sidebar); article.append(layout);
      if (business.address) {
        const address = node('div', 'detail-address');
        address.append(node('h3', '', 'Onde encontrar'), node('p', '', business.address));
        sidebar.append(address);
      }
      const links = node('div', 'detail-links');
      const contacts = [[business.verificationStatus === 'unverified' ? 'Site informado' : 'Site oficial', business.website], ['WhatsApp', whatsappUrl(business.whatsapp)], ['Abrir no mapa', mapUrl(business)]];
      if (directoryMode) {
        const listing = (Array.isArray(business.sources) ? business.sources : []).find(source => {
          const href = httpsUrl(source?.url);
          return href && ['destinopiri.com.br', 'www.destinopiri.com.br'].includes(new URL(href).hostname);
        });
        if (listing) contacts.push(['Ver anúncio da hospedagem', listing.url]);
      }
      const instagram = httpsUrl(business.instagram);
      if (instagram && ['instagram.com', 'www.instagram.com'].includes(new URL(instagram).hostname)) contacts.splice(1, 0, ['Instagram', instagram]);
      for (const [label, href] of contacts) {
        const link = externalLink(label, href);
        if (link) { const kind=label.includes('Instagram')?'instagram_click':label.includes('WhatsApp')?'whatsapp_click':label.includes('mapa')?'map_click':'website_click';link.addEventListener('click',()=>window.PiriturMetrics?.record(business.id,kind));links.append(link); }
      }
      if (links.children.length) {
        const channels = node('section', 'detail-channels');
        channels.append(node('h3', '', 'Canais do lugar'), links);
        sidebar.append(channels);
      }
      if (business.phone) sidebar.append(node('p', 'detail-phone', business.phone));
      if (window.PiriturExperiences?.candidate(business)) disposeExperience = window.PiriturExperiences.render({ businessId: business.id, container: article });
      const sources = (Array.isArray(business.sources) ? business.sources : []).filter(source => source && httpsUrl(source.url) && validDate(source.checkedAt)).slice(0, 12);
      const checked = validDate(business.verifiedAt);
      const unverified = business.verificationStatus === 'unverified' || !checked;
      if (sources.length || checked || unverified) {
        const provenance = node('details', 'detail-provenance');
        provenance.append(node('summary', '', 'Fontes e atualização das informações'));
        provenance.append(node('p', '', unverified ? 'Informações a confirmar.' : 'Informações conferidas em ' + dateLabel(checked) + '.'));
        if (sources.length) {
          const list = node('ul', 'detail-sources');
          sources.forEach(source => {
            const item = node('li');
            const link = externalLink(text(source.title, 200) || new URL(source.url).hostname, source.url, 'detail-source-link');
            item.append(link, node('span', 'detail-source-date', 'Consultada em ' + dateLabel(source.checkedAt)));
            list.append(item);
          });
          provenance.append(list);
        }
        article.append(provenance);
      }
      article.append(node('p', 'detail-footer', 'Dados do catálogo público do PiriTur. Confirme horários e disponibilidade nos canais do estabelecimento.'));
      detail.replaceChildren(article);
      dialog.setAttribute('aria-labelledby', 'place-detail-title');
      state.opener = opener;
      if (!dialog.open) {
        if (typeof dialog.showModal === 'function') dialog.showModal();
        else { dialog.setAttribute('open', ''); dialog.setAttribute('role', 'dialog'); dialog.setAttribute('aria-modal', 'true'); }
      }
      dialog.scrollTop = 0;
      close.focus({ preventScroll: true });
    }

    function restoreFocus() {
      disposeExperience?.(); disposeExperience = null;
      const opener = state.opener;
      state.opener = null;
      if (opener?.isConnected) opener.focus({ preventScroll: true });
      else (query ?? results).focus({ preventScroll: true });
    }

    function closeDetail() {
      if (!dialog.open) return;
      if (typeof dialog.close === 'function') dialog.close();
      else { dialog.removeAttribute('open'); restoreFocus(); }
    }

    close.addEventListener('click', closeDetail);
    dialog.addEventListener('close', restoreFocus);
    dialog.addEventListener('cancel', event => { event.preventDefault(); closeDetail(); });
    dialog.addEventListener('click', event => {
      if (event.target !== dialog) return;
      const box = dialog.getBoundingClientRect();
      if (event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom) closeDetail();
    });
    dialog.addEventListener('keydown', event => {
      if (event.key === 'Escape') { event.preventDefault(); closeDetail(); return; }
      if (event.key !== 'Tab') return;
      const focusable = [...dialog.querySelectorAll('a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex="0"]')]
        .filter(item => !item.hidden && item.getClientRects().length);
      const first = focusable[0], last = focusable.at(-1);
      if (!first) { event.preventDefault(); close.focus(); }
      else if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
    });

    function filterKey() { return JSON.stringify([state.q, state.category, state.audience, state.type]); }

    function readFilters() {
      const parameters = new URLSearchParams(window.location.search);
      return { q: cleanQuery(parameters.get('q') || ''), category: cleanCategory(parameters.get('category') || ''),
        audience: directoryMode ? 'all' : 'partners', type: parameters.get('category') === 'hospedagem' ? cleanType(parameters.get('type')) : '' };
    }

    function syncFilters() {
      if (query) query.value = state.q;
      if (category) category.value = state.category;
      if (lodgingType) {
        lodgingType.value = state.type;
        lodgingType.closest('.directory-type-filter').hidden = state.category !== 'hospedagem';
        lodgingType.disabled = state.category !== 'hospedagem';
      }
      chips.forEach(chip => {
        const selected = chip.dataset.discoverCategory === state.category;
        chip.classList.toggle('is-active', selected);
        chip.setAttribute('aria-pressed', String(selected));
      });
    }

    function writeFilters(mode = 'push', anchor) {
      const url = new URL(window.location.href);
      if (anchor) url.hash = anchor;
      if (state.q) url.searchParams.set('q', state.q); else url.searchParams.delete('q');
      if (state.category) url.searchParams.set('category', state.category); else url.searchParams.delete('category');
      if (directoryMode) url.searchParams.delete('audience');
      else if (state.q || state.category) url.searchParams.set('audience', 'partners'); else url.searchParams.delete('audience');
      if (directoryMode && state.type) url.searchParams.set('type', state.type); else url.searchParams.delete('type');
      url.searchParams.delete('page');
      url.searchParams.delete('pageSize');
      if (url.href === window.location.href) return;
      try { window.history[mode === 'replace' ? 'replaceState' : 'pushState'](null, '', url); } catch { /* Search also works when history is unavailable. */ }
    }

    function syncMore() {
      const current = state.resultKey === filterKey();
      more.hidden = !current || state.page >= state.pages;
      more.disabled = state.loading || !current || state.page >= state.pages;
      more.textContent = state.loading && current ? 'Carregando…' : 'Ver mais lugares';
    }

    function cacheRead(key) {
      const entry = cache.get(key);
      if (!entry) return null;
      cache.delete(key);
      if (Date.now() - entry.at >= cacheLifetime) return null;
      cache.set(key, entry);
      return entry.data;
    }

    function cacheWrite(key, data) {
      const now = Date.now();
      for (const [storedKey, entry] of cache) if (now - entry.at >= cacheLifetime) cache.delete(storedKey);
      cache.delete(key);
      cache.set(key, { at: now, data });
      while (cache.size > 20) cache.delete(cache.keys().next().value);
    }

    function parsePayload(data, page) {
      if (!data || !Array.isArray(data.businesses) || !Number.isSafeInteger(data.total) || data.total < 0 || data.total > 5000
        || data.page !== page || data.pageSize !== pageSize || data.pages !== Math.ceil(data.total / pageSize)
        || data.businesses.length !== Math.min(pageSize, Math.max(0, data.total - (page - 1) * pageSize))) throw new Error('invalid_catalogue');
      const seen = new Set();
      const businesses = data.businesses.map(business => {
        if (!business || typeof business !== 'object' || typeof business.id !== 'string' || !/^[A-Za-z0-9_-]{1,128}$/.test(business.id)
          || !Object.hasOwn(categories, business.category) || typeof business.name !== 'string' || !text(business.name, 160)
          || seen.has(business.id) || (state.category && business.category !== state.category)
          || (!directoryMode && business.isPartner !== true)) throw new Error('invalid_catalogue');
        seen.add(business.id);
        return { ...business, name: text(business.name, 160), summary: text(business.summary), address: text(business.address, 400), phone: text(business.phone, 60) };
      });
      return { businesses, page: data.page, pages: data.pages, total: data.total, categories: data.categories, lodgingTypes: data.lodgingTypes, updatedAt: data.updatedAt };
    }

    function showEmpty(isEmpty) {
      if (empty) empty.hidden = !isEmpty;
      else if (isEmpty) {
        const message = node('div', 'discover-empty');
        message.classList.add('discover-feedback');
        message.append(node('h3', '', 'Novos encontros estão chegando.'), node('p', '', state.q || state.category ? 'Nenhum parceiro encontrado. Tente outro nome ou escolha uma categoria diferente.' : 'Em breve, conheça os lugares e experiências dos parceiros do PiriTur.'));
        if (state.q || state.category) {
          const explore = node('button', 'button button-forest', 'Ver todos os parceiros'); explore.type = 'button';
          explore.addEventListener('click', () => applyFilters({ q: '', category: '', audience: 'partners' })); message.append(explore);
        }
        results.append(message);
      }
    }

    function renderData(data, append, key) {
      if (append && data.businesses.some(business => state.items.some(current => current.id === business.id))) throw new Error('duplicate_catalogue_page');
      state.items = append ? [...state.items, ...data.businesses] : data.businesses;
      state.resultKey = key;
      state.page = data.page;
      state.pages = data.pages;
      state.total = data.total;
      if (directoryMode) {
        for (const item of Array.isArray(data.categories) ? data.categories : []) {
          if (Number.isSafeInteger(item.count) && Object.hasOwn(categories, item.id)) {
            document.querySelectorAll('[data-directory-count="' + item.id + '"]').forEach(element => { element.textContent = item.count.toLocaleString('pt-BR'); });
          }
        }
        if (lodgingType && Array.isArray(data.lodgingTypes)) for (const item of data.lodgingTypes) {
          const option = [...lodgingType.options].find(option => option.value === item.id);
          if (option && Number.isSafeInteger(item.count) && typeof item.label === 'string') option.textContent = item.label + ' (' + item.count + ')';
        }
      }
      const cards = data.businesses.map(renderCard);
      if (append) results.append(...cards);
      else {
        results.replaceChildren(...cards);
        results.scrollLeft = 0;
      }
      showEmpty(data.total === 0);
      results.classList.remove('is-stale');
      status.classList.remove('is-error');
      total.textContent = data.total + (data.total === 1 ? ' lugar' : ' lugares');
      status.textContent = data.total
        ? 'Mostrando ' + state.items.length + ' de ' + data.total + (data.total === 1 ? ' lugar.' : ' lugares.')
        : directoryMode ? 'Nenhum lugar encontrado para esta seleção.' : 'Nenhum parceiro encontrado para esta seleção.';
    }

    async function loadPage(page = 1, append = false) {
      const key = filterKey();
      if (append && (state.loading || state.resultKey !== key || page !== state.page + 1 || page > state.pages)) return;
      const parameters = new URLSearchParams({ page: String(page), pageSize: String(pageSize) });
      if (state.q) parameters.set('q', state.q);
      if (state.category) parameters.set('category', state.category);
      if (directoryMode && state.type) parameters.set('type', state.type);
      parameters.set('audience', state.audience);
      const requestKey = parameters.toString();
      if (state.loading && state.pendingKey === requestKey) return;
      state.controller?.abort();
      const ticket = ++state.ticket;
      const controller = new AbortController();
      state.controller = controller;
      state.pendingKey = requestKey;
      state.loading = true;
      results.setAttribute('aria-busy', 'true');
      results.classList.toggle('is-stale', state.items.length > 0 && state.resultKey !== key);
      status.classList.remove('is-error');
      status.textContent = append ? 'Buscando mais lugares…' : 'Buscando lugares para sua seleção…';
      if (state.items.length && state.resultKey !== key) total.textContent = 'Resultados anteriores';
      syncMore();
      let timedOut = false;
      const timeout = setTimeout(() => { timedOut = true; controller.abort(); }, 15000);
      try {
        let data = cacheRead(requestKey);
        if (!data) {
          const endpoint = new URL(directoryMode ? '/piria/api/directory.php' : '/piria/api/catalogue.php', window.location.origin);
          endpoint.search = requestKey;
          const response = await fetch(endpoint, { method: 'GET', headers: { Accept: 'application/json' }, credentials: 'omit', mode: 'same-origin', redirect: 'error', signal: controller.signal });
          if (!response.ok) throw new Error('catalogue_unavailable');
          const payload = await response.json();
          if (ticket !== state.ticket) return;
          data = parsePayload(payload, page);
          cacheWrite(requestKey, data);
        }
        if (ticket !== state.ticket) return;
        renderData(data, append, key);
      } catch (error) {
        if (ticket !== state.ticket || (error.name === 'AbortError' && !timedOut)) return;
        status.classList.add('is-error');
        status.replaceChildren(node('span', '', 'Não foi possível consultar o catálogo agora. Sua busca continua aqui. '));
        const retry = node('button', 'discover-retry', 'Tentar novamente');
        retry.type = 'button';
        retry.addEventListener('click', () => loadPage(page, append));
        status.append(retry);
      } finally {
        clearTimeout(timeout);
        if (ticket === state.ticket) {
          state.loading = false;
          state.pendingKey = null;
          state.controller = null;
          results.setAttribute('aria-busy', 'false');
          syncMore();
        }
      }
    }

    function stopObserving() {
      observer?.disconnect();
      window.removeEventListener('scroll', checkNearby);
      window.removeEventListener('resize', checkNearby);
      if (fallbackFrame !== null) { window.cancelAnimationFrame(fallbackFrame); fallbackFrame = null; }
    }

    function start() {
      state.started = true;
      stopObserving();
      loadPage();
    }

    function applyFilters(next, historyMode = 'push', anchor) {
      state.q = cleanQuery(next.q);
      state.category = cleanCategory(next.category);
      state.audience = directoryMode ? 'all' : 'partners';
      state.type = state.category === 'hospedagem' ? cleanType(next.type) : '';
      syncFilters();
      if (historyMode) writeFilters(historyMode, anchor);
      start();
    }

    form?.addEventListener('submit', event => {
      event.preventDefault();
      query?.blur();
      applyFilters({ q: query?.value ?? '', category: category?.value ?? state.category, type: lodgingType?.value });
    });
    query?.addEventListener('search', () => {
      if (!query.value.trim()) applyFilters({ q: '', category: category?.value ?? state.category, type: state.type });
    });
    lodgingType?.addEventListener('change', () => applyFilters({ q: query?.value ?? state.q, category: 'hospedagem', type: lodgingType.value }));
    chips.forEach(chip => {
      chip.type = 'button';
      chip.addEventListener('click', () => {
        const q = cleanQuery(query?.value ?? '');
        if (state.started && state.resultKey === filterKey() && state.category === chip.dataset.discoverCategory && state.q === q) return;
        applyFilters({ q, category: chip.dataset.discoverCategory, audience: 'partners' });
      });
    });
    document.querySelectorAll('[data-find-category]').forEach(link => {
      link.addEventListener('click', event => {
        if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
        event.preventDefault();
        applyFilters({ q: '', category: link.dataset.findCategory }, 'push', '#explorar');
        document.getElementById('explorar')?.scrollIntoView({ behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
      });
    });
    more.addEventListener('click', () => loadPage(state.page + 1, true));
    window.addEventListener('popstate', () => applyFilters(readFilters(), null));

    function checkNearby() {
      if (state.started || fallbackFrame !== null) return;
      fallbackFrame = window.requestAnimationFrame(() => {
        fallbackFrame = null;
        const box = results.getBoundingClientRect();
        if (box.top <= window.innerHeight + 400 && box.bottom >= -400) start();
      });
    }

    Object.assign(state, readFilters());
    syncFilters();
    writeFilters('replace');
    results.setAttribute('aria-busy', 'false');
    more.hidden = true;
    if (empty) empty.hidden = true;
    if ('IntersectionObserver' in window) {
      observer = new IntersectionObserver(entries => {
        if (entries.some(entry => entry.isIntersecting) && !state.started) start();
      }, { rootMargin: '400px 0px', threshold: 0 });
      observer.observe(results);
    } else {
      window.addEventListener('scroll', checkNearby, { passive: true });
      window.addEventListener('resize', checkNearby, { passive: true });
      checkNearby();
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', initializeDiscovery, { once: true });
  else initializeDiscovery();
})();
