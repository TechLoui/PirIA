(() => {
  'use strict';
  const categories = [['hospedagem', 'Onde ficar'], ['gastronomia', 'Onde comer'], ['passeios', 'O que fazer'], ['compras', 'Compras'], ['servicos', 'Serviços']];
  const labels = Object.fromEntries(categories);
  const filterCategories = [['', 'Todos'], ['hospedagem', 'Hospedagens'], ['gastronomia', 'Gastronomia'], ['passeios', 'Passeios'], ['compras', 'Compras'], ['servicos', 'Serviços']];
  let coverageCache;
  const el = (tag, attrs = {}, ...children) => {
    const n = document.createElement(tag);
    for (const [key, value] of Object.entries(attrs)) {
      if (key.startsWith('on')) n.addEventListener(key.slice(2).toLowerCase(), value);
      else if (key === 'class') n.className = value;
      else if (value !== undefined && value !== null && value !== false) {
        if (key in n && !key.startsWith('aria-')) n[key] = value;
        else n.setAttribute(key, value === true ? '' : String(value));
      }
    }
    for (const child of children.flat(Infinity)) if (child !== undefined && child !== null && child !== false) n.append(child instanceof Node ? child : document.createTextNode(String(child)));
    return n;
  };
  const btn = (text, action, style = 'secondary', attrs = {}) => el('button', { type: 'button', class: 'button ' + style, onClick: action, ...attrs }, text);
  const badge = (text, style = '') => el('span', { class: 'tag ' + style }, text);
  const field = (name, control) => el('label', {}, name, control);
  const input = (value = '', attrs = {}) => el('input', { value, maxLength: 240, ...attrs });
  const date = value => value ? new Date(value + (value.length === 10 ? 'T12:00:00' : '')).toLocaleDateString('pt-BR') : 'A conferir';
  const documented = business => business.verificationStatus !== 'unverified' && Boolean(business.verifiedAt);
  function safeUrl(value) { try { const u = new URL(value); return (u.protocol === 'https:' || u.origin === location.origin && u.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(u.hostname)) && !u.username && !u.password ? u.href : null; } catch { return null; } }
  function link(name, value, style = 'secondary small') { const href = safeUrl(value); return href ? el('a', { class: 'button ' + style, href, target: '_blank', rel: 'noopener noreferrer' }, name, el('span', { 'aria-hidden': 'true' }, '↗')) : null; }
  function googleMedia(value) { try { return /(^|\.)(googleusercontent\.com|ggpht\.com|googleapis\.com|gstatic\.com|google\.com)$/.test(new URL(value).hostname); } catch { return false; } }
  const approvedPhoto = photo => photo?.reviewStatus === 'approved' && photo.displayAllowed === true && (photo.provider || 'official_website') === 'official_website' && !googleMedia(photo.url) && safeUrl(photo.url);
  function photoImage(photo, className = '') {
    const href = safeUrl(photo.url), wrapper = el('div', { class: 'city-image-wrap ' + className });
    const fallback = el('span', { class: 'city-image-fallback', hidden: Boolean(href) }, 'Imagem indisponível');
    if (href) { const image = el('img', { src: href, alt: photo.caption || 'Fotografia da empresa', loading: 'lazy', decoding: 'async', referrerPolicy: 'no-referrer' }); image.addEventListener('error', () => { image.hidden = true; fallback.hidden = false; }, { once: true }); wrapper.append(image); }
    wrapper.append(fallback); return wrapper;
  }
  function mapLink(business) {
    if (safeUrl(business.mapsUrl)) return link('Abrir no Maps', business.mapsUrl);
    const coordinates = business.location;
    if (Number.isFinite(coordinates?.latitude) && Number.isFinite(coordinates?.longitude)) return link('Ver localização', 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(coordinates.latitude + ',' + coordinates.longitude));
    return business.address ? link('Buscar no mapa', 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(business.address + ', Pirenópolis GO')) : null;
  }
  function gallery(business, admin) {
    const photos = (business.photos || []).filter(photo => admin || approvedPhoto(photo)); if (!photos.length) return null;
    return el('section', { class: 'city-gallery-section' }, el('h3', {}, 'Imagens da empresa'), el('div', { class: 'city-gallery' }, photos.map(photo => el('figure', {}, photo.provider === 'google_places' || googleMedia(photo.url) ? el('div', { class: 'city-image-wrap city-google-placeholder' }, 'Referência do Google Maps') : photoImage(photo), el('figcaption', {}, admin ? badge(approvedPhoto(photo) ? 'Revisada' : 'A revisar', approvedPhoto(photo) ? 'green' : 'amber') : null, photo.caption ? el('p', {}, photo.caption) : null, photo.attribution ? el('small', {}, photo.attribution) : null, admin ? link('Ver fonte', photo.sourceUrl, 'text-button') : null)))));
  }
  async function request(path, options = {}) {
    const response = await fetch(window.PiriturPanelPaths?.api(path) || path, { credentials: 'same-origin', redirect: 'error', headers: { Accept: 'application/json', ...(options.body ? { 'Content-Type': 'application/json' } : {}) }, signal: AbortSignal.timeout(25000), ...options });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || 'Não foi possível consultar o catálogo.');
    return data;
  }
  function dialog(title, content) {
    const box = el('dialog', { class: 'editor-dialog city-dialog', 'aria-label': title });
    box.append(el('div', { class: 'dialog-header' }, el('div', {}, el('p', { class: 'eyebrow' }, 'PIRIA · PIRENÓPOLIS'), el('h2', {}, title)), btn('×', () => box.close(), 'icon-button', { 'aria-label': 'Fechar' })), content);
    box.addEventListener('close', () => box.remove(), { once: true });
    document.body.append(box); box.showModal(); return box;
  }
  function details(business, admin, edit) {
    const sources = el('ul', { class: 'city-sources' }, (business.sources || []).map(source => el('li', {}, link(source.title || 'Fonte pública', source.url, 'text-button'), el('small', {}, 'Consultada em ' + date(source.checkedAt)))));
    dialog(business.name, el('div', { class: 'stack' }, el('div', { class: 'tag-list' }, badge(labels[business.category] || business.category), business.partner ? badge('Parceiro PirIA', 'green') : null), business.summary ? el('p', { class: 'city-summary' }, business.summary) : admin ? el('p', { class: 'city-pending-brief' }, 'Briefing pendente') : null, business.address ? el('p', { class: 'city-address' }, business.address, ' · Pirenópolis, GO') : null,
      el('div', { class: 'city-links' }, link(documented(business) ? 'Site oficial' : 'Site informado', business.website), link('Instagram', business.instagram), business.whatsapp ? link('WhatsApp', 'https://wa.me/' + business.whatsapp.replace(/\D/g, '')) : null, mapLink(business)),
      business.phone ? el('p', {}, 'Contato: ', el('strong', {}, business.phone)) : null,
      business.partner && business.bookingBenefit ? el('div', { class: 'notice' }, 'Reservas pela PirIA: integração em preparação. Consulte os canais oficiais da empresa.') : null,
      gallery(business, admin), el('div', {}, el('h3', {}, 'Fontes da informação'), el('p', { class: 'field-note' }, documented(business) ? 'Informações conferidas em ' + date(business.verifiedAt) + '.' : 'Informações a confirmar.'), sources),
      admin ? btn('Editar cadastro', () => { document.querySelector('.city-dialog')?.close(); edit(business); }, 'primary') : null));
  }
  function create({ admin = false, tenants = [] } = {}) {
    const state = { category: '', query: '', page: 1, publication: admin ? 'published' : '', categoryCounts: null, ticket: 0 };
    const root = el('section', { class: 'city-catalogue' });
    const count = el('p', { class: 'city-count', role: 'status', 'aria-live': 'polite' }, 'Consultando empresas…');
    const content = el('div', { class: 'city-grid' });
    const pager = el('div', { class: 'city-pagination' });
    const search = input('', { type: 'search', placeholder: 'Busque um lugar ou uma experiência', 'aria-label': 'Buscar no catálogo', maxLength: 120 });
    const filters = el('div', { class: 'city-filters city-category-cards', role: 'group', 'aria-label': 'Filtrar locais por categoria' });
    const filterScope = el('p', { class: 'city-filter-scope' });
    const clearFilters = btn('Limpar busca e categoria', () => {
      state.category = ''; state.query = ''; search.value = ''; state.page = 1;
      drawFilters(); load();
    }, 'text-button city-clear-filters', { hidden: true });
    const categoryControls = filterCategories.map(([value, label]) => {
      const total = el('strong', { class: 'city-category-total', 'aria-hidden': 'true' }, '—');
      const control = el('button', { type: 'button', class: 'city-category-card', 'data-category': value, onClick: () => selectCategory(value) }, total, el('span', { class: 'city-category-label' }, label));
      filters.append(control);
      return { value, label, total, control };
    });
    const coverage = el('div', { class: 'city-coverage', 'aria-label': 'Cobertura do catálogo', 'aria-live': 'polite' });
    let publicationSelect;
    function selectPublication(value) { if (state.publication === value) return; state.publication = value; state.categoryCounts = null; if (publicationSelect) publicationSelect.value = value; state.page = 1; drawFilters(); load(); }
    async function loadCoverage(force = false) {
      if (!admin) return;
      try {
        if (force || !coverageCache || Date.now() - coverageCache.at > 60000) coverageCache = { at: Date.now(), value: await request('/api/nagabot/admin/catalogue/summary') };
        const stats = coverageCache.value;
        const metric = (label, value, note, action, style = '') => el(action ? 'button' : 'div', { class: 'city-coverage-card ' + style, ...(action ? { type: 'button', onClick: action } : {}) }, el('span', {}, label), el('strong', {}, String(value ?? 0)), el('small', {}, note));
        coverage.replaceChildren(metric('Empresas mapeadas', stats.total, (stats.withMaps || 0) + ' com link do Maps', () => selectPublication('')), metric('Publicadas', stats.published, 'Disponíveis no guia', () => selectPublication('published'), 'published'), metric('A completar', stats.draft, 'Cadastros em rascunho', () => selectPublication('draft'), 'draft'), metric('Fotos a revisar', stats.photosPending, 'Aguardam conferência para o guia', null, 'photos'));
      } catch { coverage.replaceChildren(el('p', { class: 'field-note' }, 'Cobertura temporariamente indisponível. Os cadastros continuam abaixo.')); }
    }
    function selectCategory(value) { if (state.category === value) return; state.category = value; state.page = 1; drawFilters(); load(); }
    function drawFilters() {
      const scope = !admin || state.publication === 'published' ? 'publicados' : state.publication === 'draft' ? 'em rascunho' : state.publication === 'archived' ? 'arquivados' : 'cadastrados';
      filterScope.textContent = 'Totais de locais ' + scope + ' por categoria';
      clearFilters.hidden = !state.category && !state.query;
      for (const { value, label, total, control } of categoryControls) {
        const amount = state.categoryCounts ? value ? state.categoryCounts[value] : Object.values(state.categoryCounts).reduce((sum, number) => sum + number, 0) : null;
        total.textContent = amount === null ? '—' : amount.toLocaleString('pt-BR');
        control.classList.toggle('is-selected', state.category === value);
        control.setAttribute('aria-pressed', String(state.category === value));
        control.setAttribute('aria-label', label + (amount === null ? '' : ': ' + amount.toLocaleString('pt-BR') + ' locais ' + scope));
      }
    }
    const searchForm = el('form', { class: 'city-search', role: 'search' }, search, el('button', { class: 'button primary', type: 'submit' }, 'Buscar'));
    searchForm.addEventListener('submit', event => { event.preventDefault(); state.query = search.value.trim(); state.page = 1; drawFilters(); load(); });
    function openTriage() {
      if (!admin || !window.PiriaCatalogueTriage?.create) return;
      let box;
      const panel = window.PiriaCatalogueTriage.create({ request, isCurrent: () => Boolean(box?.open), onApplied: async () => { coverageCache = undefined; await Promise.all([load(), loadCoverage(true)]); }, onOpen: async id => {
        try { const result = await request('/api/nagabot/admin/catalogue/' + encodeURIComponent(id)); if (box?.open) { box.close(); details(result.business, true, editor); } }
        catch { if (box?.open) panel.append(el('p', { role: 'alert', class: 'field-note' }, 'Não foi possível abrir o cadastro. Tente novamente.')); }
      } });
      box = dialog('Triagem automática', panel);
      box.classList.add('city-triage-dialog');
    }
    const heading = el('div', { class: 'page-heading' }, el('div', {}, el('p', { class: 'eyebrow' }, 'A CIDADE NA SUA CONVERSA'), el('h1', {}, admin ? 'Conhecimento de Pirenópolis' : 'Piri tem muito para descobrir.'), el('p', {}, admin ? 'Empresas, contatos e fontes públicas em uma base compartilhada.' : 'Encontre onde ficar, comer e passear. Informações reunidas em fontes públicas.')), admin ? el('div', { class: 'city-heading-actions' }, window.PiriaCatalogueTriage?.create ? btn('Triagem automática', openTriage, 'secondary') : null, btn('Cadastrar empresa', () => editor(), 'primary')) : null);
    root.append(heading); if (admin) root.append(coverage);
    root.append(el('div', { class: 'city-filter-heading' }, el('div', {}, el('h2', {}, 'Explore por categoria'), filterScope), clearFilters), filters, searchForm);
    if (admin) {
      const status = el('select', { 'aria-label': 'Filtrar publicação' }, [['', 'Todos os cadastros'], ['published', 'Publicados'], ['draft', 'Rascunhos'], ['archived', 'Arquivados']].map(([value, text]) => el('option', { value }, text)));
      status.value = state.publication; publicationSelect = status;
      status.addEventListener('change', () => selectPublication(status.value));
      root.append(el('div', { class: 'city-admin-tools' }, status, link('Abrir guia público', location.origin + (window.PiriturPanelPaths?.base && window.PiriturPanelPaths.base !== '/' ? '/#explorar' : '/explorar'))));
    }
    root.append(count, content, pager); drawFilters();
    if (admin && window.PiriaMapsProvider?.create) root.append(window.PiriaMapsProvider.create());
    async function load() {
      const ticket = ++state.ticket; root.setAttribute('aria-busy', 'true'); count.textContent = 'Consultando empresas…';
      for (const control of pager.querySelectorAll('button')) control.disabled = true;
      try {
        const query = new URLSearchParams({ q: state.query, category: state.category, page: state.page, pageSize: 12, ...(admin && state.publication ? { publicationStatus: state.publication } : {}) });
        const result = await request((admin ? '/api/nagabot/admin/catalogue' : '/api/piria/catalogue') + '?' + query);
        if (ticket !== state.ticket) return;
        state.categoryCounts = Object.fromEntries(categories.map(([value]) => {
          const amount = (result.categories || []).find(category => category.id === value)?.count;
          return [value, Number.isSafeInteger(amount) && amount >= 0 ? amount : 0];
        }));
        drawFilters();
        count.textContent = result.total + (result.total === 1 ? ' lugar encontrado' : ' lugares encontrados') + (state.category ? ' · ' + (filterCategories.find(([value]) => value === state.category)?.[1] || '') : '') + (state.query ? ' · Busca: “' + state.query + '”' : '');
        content.replaceChildren(...(result.businesses || []).map(b => el('article', { class: 'card city-business' },
          (b.photos || []).some(approvedPhoto) ? photoImage(b.photos.find(approvedPhoto), 'city-card-cover') : null,
          el('div', { class: 'city-business-top' }, badge(labels[b.category] || b.category), admin ? badge({ published: 'Publicado', draft: 'Rascunho', archived: 'Arquivado' }[b.publicationStatus] || 'Publicado', b.publicationStatus === 'published' ? 'green' : '') : b.partner ? badge('Parceiro', 'green') : null),
          el('h2', {}, b.name), b.summary ? el('p', { class: 'city-business-summary' }, b.summary) : admin ? el('p', { class: 'city-pending-brief' }, 'Briefing pendente') : null, b.address ? el('p', { class: 'city-address' }, b.address) : null,
          admin && (b.photos || []).some(p => !approvedPhoto(p)) ? el('span', { class: 'city-pending-photos' }, b.photos.filter(p => !approvedPhoto(p)).length + ' foto(s) a revisar') : null,
          el('div', { class: 'city-business-footer' }, el('small', {}, documented(b) ? 'Conferido · ' + date(b.verifiedAt) : 'Informações a confirmar'), btn(admin ? 'Ver / editar' : 'Conhecer', () => details(b, admin, editor), 'secondary small')))));
        if (!result.businesses?.length) content.append(el('div', { class: 'empty-state' }, el('h2', {}, 'Nenhum lugar encontrado'), el('p', {}, 'Experimente outra categoria ou uma busca mais curta.')));
        pager.replaceChildren(btn('Anterior', () => { state.page--; load(); root.scrollIntoView({ block: 'start' }); }, 'secondary small', { disabled: state.page <= 1 }), el('span', {}, 'Página ' + state.page + ' de ' + Math.max(1, result.pages || 1)), btn('Próxima', () => { state.page++; load(); root.scrollIntoView({ block: 'start' }); }, 'secondary small', { disabled: state.page >= (result.pages || 1) }));
      } catch (error) { if (ticket !== state.ticket) return; count.textContent = 'Consulta indisponível'; pager.replaceChildren(); content.replaceChildren(el('div', { class: 'notice', role: 'alert' }, error.message, btn('Tentar novamente', load, 'secondary small'))); }
      finally { if (ticket === state.ticket) root.setAttribute('aria-busy', 'false'); }
    }
    function editor(previous) {
      if (!admin) return;
      const name = input(previous?.name, { required: true, minLength: 2, maxLength: 160 });
      const category = el('select', {}, categories.map(([value, text]) => el('option', { value }, text))); category.value = previous?.category || 'hospedagem';
      const summary = el('textarea', { value: previous?.summary || '', rows: 3, maxLength: 2400, placeholder: 'O que a empresa oferece e para quem é indicada.' });
      const address = input(previous?.address, { maxLength: 400 });
      const website = input(previous?.website, { type: 'url', placeholder: 'https://…', maxLength: 2048 });
      const instagram = input(previous?.instagram, { type: 'url', placeholder: 'https://www.instagram.com/…', maxLength: 2048 });
      const phone = input(previous?.phone, { maxLength: 60 });
      const whatsapp = input(previous?.whatsapp, { maxLength: 180, placeholder: '55 + DDD + número' });
      const tags = input((previous?.tags || []).join(', '), { placeholder: 'Separe por vírgulas', maxLength: 1000 });
      const maps = input(previous?.mapsUrl, { type: 'url', placeholder: 'https://maps.app.goo.gl/…', maxLength: 2048 });
      const latitude = input(previous?.location?.latitude ?? '', { type: 'number', step: 'any', min: -90, max: 90, placeholder: '-15.85' });
      const longitude = input(previous?.location?.longitude ?? '', { type: 'number', step: 'any', min: -180, max: 180, placeholder: '-48.95' });
      const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date());
      const get = type => parts.find(p => p.type === type).value;
      const today = get('year') + '-' + get('month') + '-' + get('day');
      const verified = input(previous?.verifiedAt?.slice(0, 10) || '', { type: 'date' });
      const verification = el('select', {}, [['unverified', 'Informações a confirmar'], ['documented', 'Informações documentadas']].map(([value, text]) => el('option', { value }, text)));
      verification.value = previous?.verificationStatus || (previous?.verifiedAt ? 'documented' : 'unverified');
      verified.disabled = verification.value !== 'documented';
      verification.addEventListener('change', () => { verified.disabled = verification.value !== 'documented'; });
      const publication = el('select', {}, [['draft', 'Rascunho'], ['published', 'Publicado'], ['archived', 'Arquivado']].map(([value, text]) => el('option', { value }, text))); publication.value = previous?.publicationStatus || 'draft';
      const partner = input('', { type: 'checkbox', checked: Boolean(previous?.partner) });
      const booking = input('', { type: 'checkbox', checked: Boolean(previous?.bookingBenefit), disabled: !previous?.partner });
      partner.addEventListener('change', () => { booking.disabled = !partner.checked; if (!partner.checked) booking.checked = false; });
      const tenant = el('select', {}, el('option', { value: '' }, 'Sem vínculo com cliente'), tenants.map(t => el('option', { value: t.id }, t.name))); tenant.value = previous?.tenantId || '';
      const notes = el('textarea', { rows: 2, value: previous?.internalNotes || '', maxLength: 2400 });
      const sourceList = el('div', { class: 'city-source-editor' }); const sourceFields = [];
      function addSource(source = {}) {
        const url = input(source.url, { type: 'url', required: true, placeholder: 'https://site-oficial.com.br', maxLength: 2048 });
        const title = input(source.title, { required: true, placeholder: 'Site oficial / página de turismo', maxLength: 200 });
        const checked = input(source.checkedAt?.slice(0, 10) || verified.value || today, { type: 'date', required: true });
        const row = el('div', { class: 'city-source-row' }, field('Página da fonte', url), field('Nome da fonte', title), field('Data da consulta', checked));
        const item = { url, title, checked, row }; sourceFields.push(item);
        row.append(btn('Remover fonte', () => { sourceFields.splice(sourceFields.indexOf(item), 1); row.remove(); }, 'text-button')); sourceList.append(row);
      }
      for (const source of previous?.sources || [{}]) addSource(source);
      const photoList = el('div', { class: 'city-photo-editor' }); const photoFields = [];
      const photoCount = el('p', { class: 'field-note' });
      function refreshPhotoCount() { photoCount.textContent = photoFields.length ? photoFields.length + ' de 12 referências. Abra uma imagem para conferir os dados e a exibição no guia.' : 'Nenhuma foto cadastrada. Adicione referências do site oficial da empresa.'; }
      function addPhoto(photo = {}, open = false) {
        if (photoFields.length >= 12) { photoCount.textContent = 'O cadastro aceita até 12 fotos. Remova uma referência para adicionar outra.'; return; }
        const url = input(photo.url, { type: 'url', required: true, maxLength: 2048, placeholder: 'https://site-oficial.com.br/foto.jpg' });
        const caption = input(photo.caption, { maxLength: 240 });
        const sourceUrl = input(photo.sourceUrl, { type: 'url', required: true, maxLength: 2048, placeholder: 'Página em que a foto está publicada' });
        const attribution = input(photo.attribution, { maxLength: 500, placeholder: 'Empresa / fotógrafo / fonte' });
        const approved = input('', { type: 'checkbox', checked: Boolean(photo.reviewStatus === 'approved' && photo.displayAllowed) });
        const title = el('strong', {}, photo.caption || 'Referência de foto'); const statusLabel = badge('A revisar', 'amber');
        const previewHost = el('div', { class: 'city-photo-preview' });
        const googleNote = el('p', { class: 'notice', hidden: true }, 'Imagem do Google: o carregamento e os créditos seguem o fluxo do provedor. Use a integração do Google Maps para publicar esta referência.');
        const row = el('details', { class: 'city-photo-row', open }, el('summary', {}, title, statusLabel), el('div', { class: 'city-photo-fields stack' }, previewHost, field('Endereço da imagem', url), field('Página de origem', sourceUrl), field('Legenda', caption), field('Crédito da imagem', attribution), el('label', { class: 'checkbox-label' }, approved, 'Foto revisada para exibição no guia'), googleNote));
        const item = { row, url, caption, sourceUrl, attribution, approved, provider: photo.provider || 'official_website' }; photoFields.push(item);
        function sync() {
          const google = item.provider === 'google_places' || googleMedia(url.value); approved.disabled = google; if (google) approved.checked = false; attribution.required = approved.checked; attribution.minLength = approved.checked ? 2 : 0;
          googleNote.hidden = !google; statusLabel.textContent = approved.checked ? 'Revisada' : 'A revisar'; statusLabel.className = 'tag ' + (approved.checked ? 'green' : 'amber'); title.textContent = caption.value.trim() || 'Referência de foto';
          if (row.open) previewHost.replaceChildren(google ? el('p', { class: 'field-note' }, 'Referência do Google Maps') : safeUrl(url.value) ? photoImage({ url: url.value, caption: caption.value }) : el('p', { class: 'field-note' }, 'Informe o endereço da imagem para visualizar.'));
        }
        approved.addEventListener('change', sync); url.addEventListener('change', sync); caption.addEventListener('change', sync); row.addEventListener('toggle', () => { if (row.open) sync(); });
        row.lastElementChild.append(btn('Remover foto', () => { photoFields.splice(photoFields.indexOf(item), 1); row.remove(); refreshPhotoCount(); }, 'text-button'));
        photoList.append(row); sync(); refreshPhotoCount();
      }
      for (const [index, photo] of (previous?.photos || []).entries()) addPhoto(photo, index === 0);
      refreshPhotoCount();
      const steps = [
        el('div', { class: 'stack' }, field('Nome da empresa', name), field('Categoria', category), field('Apresentação', summary), field('Características', tags)),
        el('div', { class: 'stack' }, field('Endereço', address), field('Link oficial do Google Maps', maps), el('details', { class: 'city-coordinate-options' }, el('summary', {}, 'Coordenadas verificadas · opcional'), el('p', { class: 'field-note' }, 'Use somente a posição confirmada da empresa.'), el('div', { class: 'form-grid' }, field('Latitude', latitude), field('Longitude', longitude))), el('div', { class: 'form-grid' }, field('Site oficial', website), field('Instagram', instagram), field('Telefone', phone), field('WhatsApp', whatsapp))),
        el('div', { class: 'stack' }, photoCount, photoList, btn('Adicionar foto', () => { for (const item of photoFields) item.row.open = false; addPhoto({}, true); }, 'secondary small')),
        el('div', { class: 'stack' }, el('p', { class: 'field-note' }, 'Registre de onde vieram as informações. Rascunhos podem ser concluídos depois.'), sourceList, btn('Adicionar fonte', () => { if (sourceFields.length < 12) addSource(); }, 'secondary small')),
        el('div', { class: 'stack' }, el('div', { class: 'form-grid' }, field('Publicação', publication), field('Conferência', verification), field('Informações conferidas em', verified)), el('label', { class: 'checkbox-label' }, partner, 'Parceiro PirIA'), el('label', { class: 'checkbox-label' }, booking, 'Benefício de reservas contratado'), el('div', { class: 'notice' }, 'O benefício contratado não ativa reservas. Vendas dependem da integração e validação do cliente.'), field('Cliente vinculado (uso interno)', tenant), field('Anotações internas', notes))
      ];
      let step = 0; const stepLabels = ['Empresa', 'Local e contato', 'Fotos', 'Fontes', 'Publicar']; const error = el('p', { class: 'form-error', role: 'alert', hidden: true });
      const progress = el('div', { class: 'city-stepper' }); const body = el('div'); const actions = el('div', { class: 'dialog-actions' });
      const form = el('form', { class: 'stack', noValidate: true }, progress, body, error, actions); const box = dialog(previous ? 'Editar empresa' : 'Cadastrar empresa', form);
      function valid(index = step) {
        if (index === 1) { const message = Boolean(latitude.value) !== Boolean(longitude.value) ? 'Informe latitude e longitude juntas ou deixe as duas vazias.' : ''; latitude.setCustomValidity(message); longitude.setCustomValidity(message); }
        for (const control of steps[index].querySelectorAll('input,select,textarea')) if (!control.checkValidity()) { if (index !== step) { step = index; draw(); } const disclosure = control.closest('details'); if (disclosure) disclosure.open = true; control.reportValidity(); return false; }
        return true;
      }
      function draw() {
        error.hidden = true; progress.replaceChildren(...stepLabels.map((label, index) => el('span', { class: step === index ? 'current' : index < step ? 'done' : '', ...(step === index ? { 'aria-current': 'step' } : {}) }, el('b', {}, String(index + 1).padStart(2, '0')), el('span', {}, label))));
        body.replaceChildren(steps[step]); actions.replaceChildren(btn(step ? 'Voltar' : 'Cancelar', () => { if (step) { step--; draw(); } else box.close(); }), step < steps.length - 1 ? btn('Continuar', () => { if (valid()) { step++; draw(); box.scrollTop = 0; } }, 'primary') : el('button', { class: 'button primary', type: 'submit' }, 'Salvar empresa'));
      }
      form.addEventListener('submit', async event => {
        event.preventDefault(); if (step < steps.length - 1) { if (valid()) { step++; draw(); } return; }
        for (let index = 0; index < steps.length; index++) if (!valid(index)) return;
        if (publication.value === 'published' && (summary.value.trim().length < 10 || verification.value === 'documented' && !verified.value || !sourceFields.length)) { step = summary.value.trim().length < 10 ? 0 : !sourceFields.length ? 3 : 4; draw(); error.textContent = verification.value === 'documented' ? 'Para publicar como documentado, complete a apresentação, uma fonte e a data da conferência.' : 'Para publicar, complete a apresentação e uma fonte.'; error.hidden = false; return; }
        const submit = form.querySelector('[type=submit]'); submit.disabled = true; error.hidden = true;
        try {
          const id = previous?.id || (name.value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 100) + '-' + crypto.randomUUID().slice(0, 8));
          const photos = photoFields.map(item => { const provider = item.provider === 'google_places' || googleMedia(item.url.value) ? 'google_places' : 'official_website'; const allowed = provider === 'official_website' && item.approved.checked; return { url: item.url.value.trim(), caption: item.caption.value.trim(), sourceUrl: item.sourceUrl.value.trim(), attribution: item.attribution.value.trim(), reviewStatus: allowed ? 'approved' : 'pending', displayAllowed: allowed, provider }; });
          const data = { id, name: name.value.trim(), category: category.value, summary: summary.value.trim(), address: address.value.trim(), city: 'Pirenópolis', state: 'GO', website: website.value.trim(), instagram: instagram.value.trim(), phone: phone.value.trim(), whatsapp: whatsapp.value.trim(), mapsUrl: maps.value.trim(), location: latitude.value && longitude.value ? { latitude: Number(latitude.value), longitude: Number(longitude.value) } : null, ...(previous?.googlePlaceId ? { googlePlaceId: previous.googlePlaceId } : {}), tags: tags.value.split(',').map(t => t.trim()).filter(Boolean), photos, sources: sourceFields.map(s => ({ url: s.url.value.trim(), title: s.title.value.trim(), checkedAt: s.checked.value })), verifiedAt: verified.value, verificationStatus: verification.value, publicationStatus: publication.value, partner: partner.checked, bookingBenefit: booking.checked, ...(tenant.value ? { tenantId: tenant.value } : {}), internalNotes: notes.value.trim() };
          await request('/api/nagabot/admin/catalogue/' + encodeURIComponent(id), { method: 'PUT', body: JSON.stringify(data) }); coverageCache = undefined; box.close(); await Promise.all([load(), loadCoverage(true)]);
        } catch (issue) { error.textContent = issue.message; error.hidden = false; }
        finally { submit.disabled = false; }
      });
      draw();
    }
    load(); loadCoverage(); return root;
  }
  window.PiriaCatalogue = Object.freeze({ create });
  const host = document.getElementById('public-catalogue'); if (host) host.append(create());
})();
