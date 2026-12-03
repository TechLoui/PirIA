(() => {
  'use strict';
  const categories = [['hospedagem', 'Onde ficar'], ['gastronomia', 'Onde comer'], ['passeios', 'O que fazer'], ['compras', 'Compras'], ['servicos', 'Serviços']];
  const labels = Object.fromEntries(categories);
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
  function safeUrl(value) { try { const u = new URL(value); return (u.protocol === 'https:' || u.origin === location.origin && u.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(u.hostname)) && !u.username && !u.password ? u.href : null; } catch { return null; } }
  function link(name, value, style = 'secondary small') { const href = safeUrl(value); return href ? el('a', { class: 'button ' + style, href, target: '_blank', rel: 'noopener noreferrer' }, name, el('span', { 'aria-hidden': 'true' }, '↗')) : null; }
  async function request(path, options = {}) {
    const response = await fetch(path, { credentials: 'same-origin', redirect: 'error', headers: { Accept: 'application/json', ...(options.body ? { 'Content-Type': 'application/json' } : {}) }, ...options });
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
    const sources = el('ul', { class: 'city-sources' }, (business.sources || []).map(source => el('li', {}, link(source.title || 'Fonte oficial', source.url, 'text-button'), el('small', {}, 'Conferido em ' + date(source.checkedAt)))));
    dialog(business.name, el('div', { class: 'stack' }, el('div', { class: 'tag-list' }, badge(labels[business.category] || business.category), business.partner ? badge('Parceiro PirIA', 'green') : null), el('p', { class: 'city-summary' }, business.summary), business.address ? el('p', { class: 'city-address' }, business.address, ' · Pirenópolis, GO') : null,
      el('div', { class: 'city-links' }, link('Site oficial', business.website), link('Instagram', business.instagram), business.whatsapp ? link('WhatsApp', 'https://wa.me/' + business.whatsapp.replace(/\D/g, '')) : null, business.address ? link('Ver localização', 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(business.address + ', Pirenópolis GO')) : null),
      business.phone ? el('p', {}, 'Contato: ', el('strong', {}, business.phone)) : null,
      business.partner ? el('div', { class: 'notice' }, 'Reservas pela PirIA: integração em preparação. Consulte os canais oficiais da empresa.') : null,
      el('div', {}, el('h3', {}, 'Fontes da informação'), sources),
      admin ? btn('Editar cadastro', () => { document.querySelector('.city-dialog')?.close(); edit(business); }, 'primary') : null));
  }
  function create({ admin = false, tenants = [] } = {}) {
    const state = { category: '', query: '', page: 1, publication: '', ticket: 0 };
    const root = el('section', { class: 'city-catalogue' });
    const count = el('p', { class: 'city-count', role: 'status', 'aria-live': 'polite' }, 'Consultando empresas…');
    const content = el('div', { class: 'city-grid' });
    const pager = el('div', { class: 'city-pagination' });
    const search = input('', { type: 'search', placeholder: 'Busque um lugar ou uma experiência', 'aria-label': 'Buscar no catálogo', maxLength: 120 });
    const filters = el('div', { class: 'city-filters', 'aria-label': 'Categorias' });
    function selectCategory(value) { state.category = value; state.page = 1; drawFilters(); load(); }
    function drawFilters() { filters.replaceChildren(...[['', 'Tudo em Piri'], ...categories].map(([value, label]) => btn(label, () => selectCategory(value), state.category === value ? 'primary small' : 'secondary small', { 'aria-pressed': String(state.category === value) }))); }
    const searchForm = el('form', { class: 'city-search', role: 'search' }, search, el('button', { class: 'button primary', type: 'submit' }, 'Buscar'));
    searchForm.addEventListener('submit', event => { event.preventDefault(); state.query = search.value.trim(); state.page = 1; load(); });
    const heading = el('div', { class: 'page-heading' }, el('div', {}, el('p', { class: 'eyebrow' }, 'A CIDADE NA SUA CONVERSA'), el('h1', {}, admin ? 'Conhecimento de Pirenópolis' : 'Piri tem muito para descobrir.'), el('p', {}, admin ? 'Empresas, contatos e fontes oficiais em uma base compartilhada.' : 'Encontre onde ficar, comer e passear. Informações reunidas de fontes oficiais.')), admin ? btn('Cadastrar empresa', () => editor(), 'primary') : null);
    root.append(heading, searchForm, filters);
    if (admin) {
      const status = el('select', { 'aria-label': 'Filtrar publicação' }, [['', 'Todos os cadastros'], ['published', 'Publicados'], ['draft', 'Rascunhos'], ['archived', 'Arquivados']].map(([value, text]) => el('option', { value }, text)));
      status.addEventListener('change', () => { state.publication = status.value; state.page = 1; load(); });
      root.append(el('div', { class: 'city-admin-tools' }, status, link('Abrir guia público', location.origin + '/explorar')));
    }
    root.append(count, content, pager); drawFilters();
    async function load() {
      const ticket = ++state.ticket; root.setAttribute('aria-busy', 'true'); count.textContent = 'Consultando empresas…';
      try {
        const query = new URLSearchParams({ q: state.query, category: state.category, page: state.page, pageSize: 12, ...(admin && state.publication ? { publicationStatus: state.publication } : {}) });
        const result = await request((admin ? '/api/nagabot/admin/catalogue' : '/api/piria/catalogue') + '?' + query);
        if (ticket !== state.ticket) return;
        count.textContent = result.total + (result.total === 1 ? ' lugar encontrado' : ' lugares encontrados');
        content.replaceChildren(...(result.businesses || []).map(b => el('article', { class: 'card city-business' },
          el('div', { class: 'city-business-top' }, badge(labels[b.category] || b.category), admin ? badge({ published: 'Publicado', draft: 'Rascunho', archived: 'Arquivado' }[b.publicationStatus] || 'Publicado', b.publicationStatus === 'published' ? 'green' : '') : b.partner ? badge('Parceiro', 'green') : null),
          el('h2', {}, b.name), el('p', { class: 'city-business-summary' }, b.summary), b.address ? el('p', { class: 'city-address' }, b.address) : null,
          el('div', { class: 'city-business-footer' }, el('small', {}, 'Conferido · ' + date(b.verifiedAt)), btn(admin ? 'Ver / editar' : 'Conhecer', () => details(b, admin, editor), 'secondary small')))));
        if (!result.businesses?.length) content.append(el('div', { class: 'empty-state' }, el('h2', {}, 'Nenhum lugar encontrado'), el('p', {}, 'Experimente outra categoria ou uma busca mais curta.')));
        pager.replaceChildren(btn('Anterior', () => { state.page--; load(); root.scrollIntoView({ block: 'start' }); }, 'secondary small', { disabled: state.page <= 1 }), el('span', {}, 'Página ' + state.page + ' de ' + Math.max(1, result.pages || 1)), btn('Próxima', () => { state.page++; load(); root.scrollIntoView({ block: 'start' }); }, 'secondary small', { disabled: state.page >= (result.pages || 1) }));
      } catch (error) { if (ticket !== state.ticket) return; count.textContent = 'Consulta indisponível'; content.replaceChildren(el('div', { class: 'notice', role: 'alert' }, error.message, btn('Tentar novamente', load, 'secondary small'))); }
      finally { if (ticket === state.ticket) root.setAttribute('aria-busy', 'false'); }
    }
    function editor(previous) {
      if (!admin) return;
      const name = input(previous?.name, { required: true, minLength: 2, maxLength: 160 });
      const category = el('select', {}, categories.map(([value, text]) => el('option', { value }, text))); category.value = previous?.category || 'hospedagem';
      const summary = el('textarea', { value: previous?.summary || '', required: true, rows: 3, maxLength: 2400 });
      const address = input(previous?.address, { maxLength: 400 });
      const website = input(previous?.website, { type: 'url', placeholder: 'https://…', maxLength: 2000 });
      const instagram = input(previous?.instagram, { type: 'url', placeholder: 'https://www.instagram.com/…', maxLength: 2000 });
      const phone = input(previous?.phone, { maxLength: 40 });
      const whatsapp = input(previous?.whatsapp, { maxLength: 40, placeholder: '55 + DDD + número' });
      const tags = input((previous?.tags || []).join(', '), { placeholder: 'Separe por vírgulas', maxLength: 500 });
      const verified = input(previous?.verifiedAt?.slice(0, 10) || new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date()), { type: 'date', required: true });
      const publication = el('select', {}, [['draft', 'Rascunho'], ['published', 'Publicado'], ['archived', 'Arquivado']].map(([value, text]) => el('option', { value }, text))); publication.value = previous?.publicationStatus || 'draft';
      const partner = input('', { type: 'checkbox', checked: Boolean(previous?.partner) });
      const booking = input('', { type: 'checkbox', checked: Boolean(previous?.bookingBenefit), disabled: !previous?.partner });
      partner.addEventListener('change', () => { booking.disabled = !partner.checked; if (!partner.checked) booking.checked = false; });
      const tenant = el('select', {}, el('option', { value: '' }, 'Sem vínculo com cliente'), tenants.map(t => el('option', { value: t.id }, t.name))); tenant.value = previous?.tenantId || '';
      const notes = el('textarea', { rows: 2, value: previous?.internalNotes || '', maxLength: 2000 });
      const sourceList = el('div', { class: 'city-source-editor' }); const sourceFields = [];
      function addSource(source = {}) {
        const url = input(source.url, { type: 'url', required: true, placeholder: 'https://site-oficial.com.br', maxLength: 2000 });
        const title = input(source.title, { required: true, placeholder: 'Site oficial / página de turismo', maxLength: 200 });
        const checked = input(source.checkedAt?.slice(0, 10) || verified.value, { type: 'date', required: true });
        const row = el('div', { class: 'city-source-row' }, field('Página oficial', url), field('Nome da fonte', title), field('Data da consulta', checked));
        const item = { url, title, checked, row }; sourceFields.push(item);
        row.append(btn('Remover fonte', () => { sourceFields.splice(sourceFields.indexOf(item), 1); row.remove(); }, 'text-button')); sourceList.append(row);
      }
      for (const source of previous?.sources || [{}]) addSource(source);
      const steps = [
        el('div', { class: 'stack' }, field('Nome da empresa', name), field('Categoria', category), field('Apresentação', summary), field('Endereço', address), field('Características', tags)),
        el('div', { class: 'stack' }, el('div', { class: 'form-grid' }, field('Site oficial', website), field('Instagram', instagram), field('Telefone', phone), field('WhatsApp', whatsapp)), sourceList, btn('Adicionar fonte', () => addSource(), 'secondary small')),
        el('div', { class: 'stack' }, el('div', { class: 'form-grid' }, field('Publicação', publication), field('Informações conferidas em', verified)), el('label', { class: 'checkbox-label' }, partner, 'Parceiro PirIA'), el('label', { class: 'checkbox-label' }, booking, 'Benefício de reservas contratado'), el('div', { class: 'notice' }, 'O benefício contratado não ativa reservas. Vendas dependem da integração e validação do cliente.'), field('Cliente vinculado (uso interno)', tenant), field('Anotações internas', notes))
      ];
      let step = 0; const error = el('p', { class: 'form-error', role: 'alert', hidden: true });
      const progress = el('div', { class: 'city-stepper' }); const body = el('div'); const actions = el('div', { class: 'dialog-actions' });
      const form = el('form', { class: 'stack' }, progress, body, error, actions); const box = dialog(previous ? 'Editar empresa' : 'Cadastrar empresa', form);
      function valid() { for (const control of steps[step].querySelectorAll('input,select,textarea')) if (!control.reportValidity()) return false; return true; }
      function draw() {
        error.hidden = true; progress.replaceChildren(...['Empresa', 'Contatos e fontes', 'Publicar'].map((label, index) => el('span', { class: step === index ? 'current' : index < step ? 'done' : '' }, String(index + 1).padStart(2, '0'), ' · ', label)));
        body.replaceChildren(steps[step]); actions.replaceChildren(btn(step ? 'Voltar' : 'Cancelar', () => { if (step) { step--; draw(); } else box.close(); }), step < 2 ? btn('Continuar', () => { if (valid()) { step++; draw(); } }, 'primary') : el('button', { class: 'button primary', type: 'submit' }, 'Salvar empresa'));
      }
      form.addEventListener('submit', async event => {
        event.preventDefault(); if (step < 2) { if (valid()) { step++; draw(); } return; }
        if (!valid()) return; const submit = form.querySelector('[type=submit]'); submit.disabled = true; error.hidden = true;
        try {
          const id = previous?.id || (name.value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 100) + '-' + crypto.randomUUID().slice(0, 8));
          const data = { id, name: name.value.trim(), category: category.value, summary: summary.value.trim(), address: address.value.trim(), city: 'Pirenópolis', state: 'GO', website: website.value.trim(), instagram: instagram.value.trim(), phone: phone.value.trim(), whatsapp: whatsapp.value.trim(), tags: tags.value.split(',').map(t => t.trim()).filter(Boolean), photos: previous?.photos || [], sources: sourceFields.map(s => ({ url: s.url.value.trim(), title: s.title.value.trim(), checkedAt: s.checked.value })), verifiedAt: verified.value, publicationStatus: publication.value, partner: partner.checked, bookingBenefit: booking.checked, ...(tenant.value ? { tenantId: tenant.value } : {}), internalNotes: notes.value.trim() };
          await request('/api/nagabot/admin/catalogue/' + encodeURIComponent(id), { method: 'PUT', body: JSON.stringify(data) }); box.close(); await load();
        } catch (issue) { error.textContent = issue.message; error.hidden = false; }
        finally { submit.disabled = false; }
      });
      draw();
    }
    load(); return root;
  }
  window.PiriaCatalogue = Object.freeze({ create });
  const host = document.getElementById('public-catalogue'); if (host) host.append(create());
})();
