(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const apiRoot = '/api/nagabot';
  const state = { session: null, tenants: [], selected: '', page: 'overview', ticket: 0, tenantState: null, users: [], providers: { payments: [], pms: [] }, paymentWizard: null, billingSubscriptions: [], crmView: 'clients' };
  const modules = { atendimento: 'Atendimento', whatsapp: 'WhatsApp', ia: 'Inteligência artificial', leads: 'Leads', relatorios: 'Relatórios', propriedades: 'Propriedades', reservas: 'Reservas', checkout: 'Checkout' };
  const coreModules = ['atendimento', 'whatsapp', 'ia', 'leads', 'relatorios'];
  const tenantModes = [['atendimento', 'Atendimento'], ['hospedagem', 'Hospedagem'], ['gastronomia', 'Restaurantes e gastronomia'], ['experiencias', 'Passeios e experiências'], ['comercio', 'Comércio e artesanato'], ['servicos', 'Serviços']];
  const businessCategories = [['hospedagem', 'Hospedagem'], ['gastronomia', 'Gastronomia'], ['passeios', 'Passeios e experiências'], ['compras', 'Comércio e artesanato'], ['servicos', 'Serviços']];
  const modeLabel = mode => tenantModes.find(([id]) => id === mode)?.[1] || 'Atendimento';
  const providers = {
    asaas: { name: 'Asaas', initial: 'A', kind: 'payments', description: 'Pix e cartão pelo provedor selecionado pelo cliente.', fields: [['apiKey', 'Chave da API']] },
    itau: { name: 'Itaú', initial: 'I', kind: 'payments', description: 'Pix com credenciais e certificado próprios da empresa.', fields: [['clientId', 'Client ID'], ['clientSecret', 'Client secret'], ['pixKey', 'Chave Pix'], ['certificatePem', 'Certificado PEM', 'textarea'], ['privateKeyPem', 'Chave privada PEM', 'textarea']] },
    ipag: { name: 'iPag', initial: 'i', kind: 'payments', description: 'Recebimentos por Pix e cartão na conta da empresa.' },
    hospedin: { name: 'Hospedin', initial: 'H', kind: 'pms', description: 'Disponibilidade, tarifas e reservas conforme as permissões da conta.' },
    artax: { name: 'Artax', initial: 'Ar', kind: 'pms', description: 'Consulta de hospedagem e registro de reserva após confirmação.', fields: [['apiKey', 'Chave da API'], ['publicKey', 'Chave pública', 'optional']] },
    to_de_ferias: { name: 'Tô de Férias', initial: 'Tf', kind: 'pms', description: 'Aguardando documentação e liberação de integração do fornecedor.' },
    hsystem: { name: 'HSystem', initial: 'Hs', kind: 'pms', description: 'Aguardando documentação e liberação de integração do fornecedor.' }
  };
  const navItems = {
    diarias: ['Diárias', 'calendar'], overview: ['Dashboard', 'overview'], cidade: ['Guia de Piri', 'city'], parceiroswpp: ['Parceiros pelo WhatsApp', 'phone'], embaixadores: ['Embaixadores da PirIA', 'users'], clientes: ['Clientes', 'clients'], crm: ['CRM', 'crm'], comunicacoes: ['Cadastros e WhatsApp', 'broadcast'], usuarios: ['Acessos', 'users'], financeiro: ['Financeiro', 'finance'], boletos: ['Boletos', 'boleto'], perfil: ['Meu estabelecimento', 'clients'], assinatura: ['Meu plano', 'subscription'], integracoes: ['Integrações', 'plug'],
    atendimento: ['Atendimento', 'chat'], leads: ['Leads', 'leads'], ia: ['Inteligência artificial', 'brain'], whatsapp: ['WhatsApp', 'phone'], propriedades: ['Propriedades', 'home'], reservas: ['Reservas', 'calendar'], checkout: ['Checkout', 'checkout'], relatorios: ['Relatórios', 'chart']
  };
  const iconPaths = {
    overview: ['M3 3h7v7H3z', 'M14 3h7v7h-7z', 'M3 14h7v7H3z', 'M14 14h7v7h-7z'],
    clients: ['M3 21V8l9-5 9 5v13', 'M7 21V11h10v10', 'M10 21v-5h4v5', 'M7 7h.01M17 7h.01'],
    users: ['M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2', 'M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8', 'M22 21v-2a4 4 0 0 0-3-3.87', 'M16 3.13a4 4 0 0 1 0 7.75'],
    plug: ['M9 3v5m6-5v5', 'M6 8h12v3a6 6 0 0 1-12 0z', 'M12 17v4'],
    chat: ['M21 11.5a8.5 8.5 0 0 1-8.5 8.5H4l-2 2V11.5A8.5 8.5 0 0 1 10.5 3h2a8.5 8.5 0 0 1 8.5 8.5z', 'M7 9h9M7 13h6'],
    contacts: ['M5 3h14v18H5z', 'M3 7h3M3 12h3M3 17h3', 'M12 11a2 2 0 1 0 0-4 2 2 0 0 0 0 4', 'M8 17v-1a4 4 0 0 1 8 0v1'],
    brain: ['M12 4a3 3 0 0 0-5-1 4 4 0 0 0-3 6 4 4 0 0 0 0 7 4 4 0 0 0 4 5 3 3 0 0 0 4-3z', 'M12 4a3 3 0 0 1 5-1 4 4 0 0 1 3 6 4 4 0 0 1 0 7 4 4 0 0 1-4 5 3 3 0 0 1-4-3', 'M7 8c3 0 3 3 3 3m7 3c-3 0-3 3-3 3'],
    phone: ['M6 3h3l2 5-2 2a15 15 0 0 0 5 5l2-2 5 2v3a3 3 0 0 1-3 3A18 18 0 0 1 3 6a3 3 0 0 1 3-3z'],
    home: ['M3 10 12 3l9 7', 'M5 9v12h14V9', 'M9 21v-7h6v7'], calendar: ['M4 5h16v16H4z', 'M8 3v4m8-4v4M4 10h16', 'M8 14h.01M12 14h.01M16 14h.01M8 18h.01M12 18h.01'],
    card: ['M3 5h18v14H3z', 'M3 10h18M7 15h4'], chart: ['M4 3v18h17', 'M8 17v-5m5 5V8m5 9V5'], logout: ['M9 3H4v18h5', 'M14 8l5 4-5 4M9 12h10'],
    menu: ['M4 6h16M4 12h16M4 18h16'], eye: ['M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z', 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6'], eyeOff: ['M3 3l18 18', 'M10.6 5.1A10 10 0 0 1 12 5c6 0 10 7 10 7a18 18 0 0 1-3 3.7', 'M6.6 6.6A21 21 0 0 0 2 12s4 7 10 7a11 11 0 0 0 5.4-1.6'],
    check: ['M5 12l4 4L19 6'], clock: ['M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20', 'M12 6v6l4 2'], lock: ['M5 11h14v10H5z', 'M8 11V7a4 4 0 0 1 8 0v4'], plus: ['M12 5v14M5 12h14']
  };
  const generatedIcons = new Set(['overview', 'clients', 'users', 'plug', 'chat', 'contacts', 'brain', 'phone', 'home', 'calendar', 'card', 'chart']);
  function vectorIcon(name) {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); svg.setAttribute('viewBox', '0 0 24 24'); svg.setAttribute('class', 'icon'); svg.setAttribute('aria-hidden', 'true');
    for (const d of iconPaths[name] || iconPaths.overview) { const p = document.createElementNS(svg.namespaceURI, 'path'); p.setAttribute('d', d); svg.append(p); }
    return svg;
  }
  function icon(name) {
    if (window.PiriturIcons?.has(name)) return window.PiriturIcons.create(name, 'icon nav-art');
    if (!generatedIcons.has(name)) return vectorIcon(name);
    const image = document.createElement('img');
    image.className = 'icon nav-art'; image.src = window.PiriturPanelPaths?.asset('/assets/icons/' + name + '.webp') || '/assets/icons/' + name + '.webp'; image.alt = ''; image.setAttribute('aria-hidden', 'true'); image.decoding = 'async'; image.width = 40; image.height = 40;
    image.addEventListener('error', () => image.replaceWith(vectorIcon(name)), { once: true });
    return image;
  }
  function node(tag, attributes = {}, ...children) {
    const element = document.createElement(tag);
    for (const [key, value] of Object.entries(attributes)) {
      if (key.startsWith('on') && typeof value === 'function') element.addEventListener(key.slice(2).toLowerCase(), value);
      else if (key === 'class') element.className = value;
      else if (value !== undefined && value !== null && value !== false) { if (key in element && !key.startsWith('aria-')) element[key] = value; else element.setAttribute(key, value === true ? '' : String(value)); }
    }
    for (const child of children.flat(Infinity)) if (child !== null && child !== undefined && child !== false) element.append(child instanceof Node ? child : document.createTextNode(String(child)));
    return element;
  }
  const button = (label, action, style = 'secondary', attributes = {}) => node('button', { class: 'button ' + style, type: 'button', onClick: action, ...attributes }, label);
  const tag = (text, style = '') => node('span', { class: 'tag ' + style }, text);
  const isSuper = () => state.session?.user?.platformRole === 'superadmin';
  const selectedTenant = () => state.tenants.find(t => t.id === state.selected);
  const canManageTenant = () => isSuper() || state.session?.user?.memberships?.[state.selected] === 'admin';
  const ids = (...parts) => parts.map(encodeURIComponent).join('/');
  let toastTimer;
  function toast(message, error = false) { clearTimeout(toastTimer); $('toast').textContent = message; $('toast').classList.toggle('error', error); $('toast').hidden = false; toastTimer = setTimeout(() => $('toast').hidden = true, 5500); }
  function showError(error) { $('error-message').textContent = error.message || 'Não foi possível carregar. Tente novamente.'; $('error-banner').hidden = false; }
  function hideError() { $('error-banner').hidden = true; }
  async function api(path, { method = 'GET', data, allowUnauthorized = false } = {}) {
    let response;
    try { response = await fetch(window.PiriturPanelPaths?.api(apiRoot + path) || apiRoot + path, { method, credentials: 'same-origin', redirect: 'error', headers: { Accept: 'application/json', ...(data !== undefined ? { 'Content-Type': 'application/json' } : {}) }, ...(data !== undefined ? { body: JSON.stringify(data) } : {}), signal: AbortSignal.timeout(25000) }); }
    catch { throw new Error('Não foi possível conectar à central. Confira a conexão e tente novamente.'); }
    let value; try { value = await response.json(); } catch { throw new Error('A central não retornou uma resposta válida. Tente novamente.'); }
    if (!response.ok) {
      if (response.status === 401 && !allowUnauthorized) showLogin();
      const error = new Error(typeof value?.error === 'string' ? value.error : 'Não foi possível concluir esta operação.'); error.status = response.status; error.code = value?.code; throw error;
    }
    return value;
  }
  function showLogin() { state.session = null; state.tenantState = null; state.paymentWizard = null; state.billingSubscriptions = []; window.PiriturAdmin?.clearCache(); if ($('editor-dialog').open) closeDialog(); $('page-content').replaceChildren(); $('app-view').hidden = true; $('login-view').hidden = false; $('initial-loading').hidden = true; document.body.classList.remove('sidebar-open'); }
  async function refreshSession() {
    const session = await api('/session', { allowUnauthorized: true });
    $('demo-entry').hidden = !session.demo;
    if (!session.authenticated) { showLogin(); return false; }
    state.session = session; state.tenants = Array.isArray(session.tenants) ? session.tenants : []; window.PiriturAdmin?.clearCache();
    if (session.providers) state.providers = session.providers;
    else { const catalog = await api('/providers'); state.providers = catalog.providers || { payments: [], pms: [] }; }
    if (state.selected && !selectedTenant()) state.selected = '';
    if (!isSuper() && !state.selected) state.selected = state.tenants[0]?.id || '';
    $('initial-loading').hidden = true; $('login-view').hidden = true; $('app-view').hidden = false; $('demo-banner').hidden = !session.demo;
    const email = session.user?.email || 'Equipe Piritur'; $('user-label').textContent = email; $('user-label').title = email; $('user-avatar').textContent = email.slice(0, 1).toUpperCase(); $('user-role').textContent = isSuper() ? 'Administrador geral' : 'Equipe do cliente';
    renderChrome(); return true;
  }
  function renderChrome() {
    $('app-view').dataset.role = isSuper() ? 'platform' : 'client';
    const tenant = selectedTenant(); $('sidebar-context').textContent = tenant?.name || 'Gestão da plataforma'; $('scope-label').textContent = tenant ? 'ESPAÇO DO CLIENTE' : 'GESTÃO DA PLATAFORMA';
    const picker = $('tenant-select'); picker.replaceChildren();
    if (isSuper()) picker.append(node('option', { value: '' }, 'Todos os clientes'));
    for (const t of state.tenants) picker.append(node('option', { value: t.id }, t.name + (t.status === 'suspended' ? ' · suspenso' : '')));
    if (!isSuper() && !state.tenants.length) picker.append(node('option', { value: '' }, 'Sem espaço liberado'));
    picker.value = state.selected;
    picker.closest('.tenant-picker').hidden = !isSuper() && state.tenants.length < 2;
    const nav = $('navigation'); nav.replaceChildren();
    function group(label, pages) {
      const block = node('div', { class: 'nav-group' }, node('p', { class: 'nav-label' }, label));
      for (const page of pages) { const [name, glyph] = navItems[page]; block.append(node('button', { class: 'nav-button' + (state.page === page ? ' active' : ''), type: 'button', onClick: () => navigate(page), ...(state.page === page ? { 'aria-current': 'page' } : {}) }, icon(glyph), node('span', {}, name))); }
      nav.append(block);
    }
    if (isSuper()) { group('Gestão do Piritur', ['overview', 'crm', 'clientes', 'comunicacoes', 'financeiro', 'boletos', 'relatorios']); group('Conteúdo e acessos', ['cidade', ...(!tenant?['diarias']:[]), 'embaixadores', 'parceiroswpp', 'usuarios', 'integracoes']); }
    if (tenant) {
      if (tenant.status === 'suspended' && !isSuper()) { if (canManageTenant()) group('Sua conta', ['assinatura']); }
      else {
        group('O dia a dia', [...(!isSuper() ? ['overview'] : []), ...['atendimento', 'leads', 'ia', 'whatsapp'].filter(key => tenant.modules?.[key])]);
        group('Equipe e oportunidades', ['diarias']);
        const business = ['propriedades', 'reservas', 'checkout', 'relatorios'].filter(key => tenant.modules?.[key] && !(key === 'relatorios' && isSuper())); if (business.length) group('Gestão do cliente', business);
        if (canManageTenant()) group('Meu negócio', isSuper() ? ['perfil'] : ['perfil', 'assinatura', 'integracoes']);
      }
    }
    $('breadcrumb').textContent = navItems[state.page]?.[0] || 'Visão geral';
  }
  function navigate(page) { const changed = state.page !== page; state.page = page; if (changed) { window.scrollTo({ top: 0, behavior: 'instant' }); $('page-content').scrollTop = 0; } document.body.classList.remove('sidebar-open'); $('menu-toggle').setAttribute('aria-expanded', 'false'); $('nav-shade').hidden = true; renderChrome(); renderPage(); }
  function heading(eyebrow, title, description, actions = []) { return node('div', { class: 'page-heading' }, node('div', {}, node('p', { class: 'eyebrow' }, eyebrow), node('h1', {}, title), node('p', {}, description)), actions.length ? node('div', { class: 'heading-actions' }, actions) : null); }
  function empty(title, description, glyph, action) { return node('div', { class: 'empty-state' }, node('div', { class: 'empty-icon' }, icon(glyph)), node('h2', {}, title), node('p', {}, description), action || null); }
  function section(title, subtitle = '') { return node('div', { class: 'section-title' }, node('h2', {}, title), subtitle ? node('p', {}, subtitle) : null); }
  function statusTag(status) { return status === 'active' ? tag('Ativo', 'green') : status === 'suspended' ? tag('Suspenso', 'red') : tag('Em preparação'); }
  async function renderPage() {
    const ticket = ++state.ticket; const main = $('page-content'); const context = JSON.stringify([state.selected, state.page]); main.dataset.page = state.page; main.inert = true; main.setAttribute('aria-busy', 'true'); if (!main.childElementCount) main.replaceChildren(node('div', { class: 'loading-content', role: 'status' }, node('span', { class: 'loading-dot' }), 'Carregando sua central…')); hideError();
    try {
      let content;
      if (selectedTenant()?.status === 'suspended' && !isSuper() && (state.page !== 'assinatura' || !canManageTenant())) content = node('div', {}, heading('CONTA DA EMPRESA', 'Acesso suspenso.', 'Os módulos desta empresa estão temporariamente indisponíveis.'), empty('Fale com a equipe PirIA.', 'O administrador da empresa pode consultar o plano e verificar as informações de pagamento.', 'lock', canManageTenant() ? button('Consultar meu plano', () => navigate('assinatura'), 'primary') : null));
      else if (state.page === 'overview') content = isSuper() ? platformAdminPage('overview') : tenantWorkspacePage('overview', ticket);
      else if (state.page === 'relatorios' && isSuper()) content = platformAdminPage('relatorios');
      else if(state.page==='diarias'){if(!window.PiriaDayWork)throw new Error('Atualize a página para carregar as diárias.');content=window.PiriaDayWork.create({api,isSuper:isSuper(),tenantId:state.selected,tenants:state.tenants,dialog:{open:openDialog,close:closeDialog},toast,isCurrent:()=>state.ticket===ticket&&state.page==='diarias'});}
      else if (state.page === 'cidade' && isSuper()) content = window.PiriaCatalogue.create({ admin: true, tenants: state.tenants });
      else if (state.page === 'embaixadores' && isSuper()) { if (!window.PiriaAmbassadors) throw new Error('Atualize a página para carregar os embaixadores.'); content = window.PiriaAmbassadors.create({ api, dialog: { open: openDialog, close: closeDialog }, toast, isCurrent: () => state.ticket === ticket && state.page === 'embaixadores' && isSuper() }); }
      else if (state.page === 'parceiroswpp' && isSuper()) { if (!window.PiriturPartnerManagement) throw new Error('Atualize a página para carregar os parceiros pelo WhatsApp.'); const data = await api('/admin/tenants'); if (ticket !== state.ticket) return; state.tenants = data.tenants || []; content = window.PiriturPartnerManagement.create({ api, tenants: state.tenants, dialog: { open: openDialog, close: closeDialog }, toast, isCurrent: () => state.ticket === ticket && state.page === 'parceiroswpp' && isSuper() }); }
      else if (state.page === 'crm' && isSuper()) { const data = await api('/admin/crm'); if (ticket !== state.ticket) return; content = crmPage(data); }
      else if (state.page === 'clientes') { const data = await api('/admin/tenants'); if (ticket !== state.ticket) return; state.tenants = data.tenants || []; renderChrome(); content = clientsPage(); }
      else if (state.page === 'usuarios') { const data = await api('/admin/users'); if (ticket !== state.ticket) return; state.users = data.users || []; content = usersPage(); }
      else if (state.page === 'financeiro' && isSuper()) { const data = await api('/admin/billing'); if (ticket !== state.ticket) return; content = billingPage(data); }
      else if (state.page === 'boletos' && isSuper()) { const [data, billing] = await Promise.all([api('/admin/boletos'), api('/admin/billing')]); if (ticket !== state.ticket) return; state.billingSubscriptions = billing.subscriptions || []; content = boletosPage(data); }
      else if (state.page === 'comunicacoes' && isSuper()) { if (!window.PiriturCommunications) throw new Error('Atualize a página para carregar a central de cadastros.'); const data = await api('/admin/boletos'); if (ticket !== state.ticket) return; content = window.PiriturCommunications.create({ api, tenants: state.tenants, boletos: data.boletos || [], dialog: { open: openDialog, close: closeDialog }, toast, isCurrent: () => state.ticket === ticket && state.page === 'comunicacoes' && isSuper(), onSaved: async () => { await refreshSession(); } }); }
      else if (state.page === 'perfil' && state.selected && canManageTenant()) { const data = await api('/tenants/' + ids(state.selected) + '/profile'); if (ticket !== state.ticket) return; content = profilePage(data.profile); }
      else if (state.page === 'assinatura' && state.selected && canManageTenant()) { const data = await api('/tenants/' + ids(state.selected) + '/billing'); if (ticket !== state.ticket) return; content = subscriptionPage(data.subscription); }
      else if (state.page === 'integracoes' || state.page === 'checkout') {
        if (state.selected) { state.tenantState = await api('/tenants/' + ids(state.selected) + '/state'); if (ticket !== state.ticket) return; const tenant = state.tenantState.tenant; if (tenant) { const at = state.tenants.findIndex(t => t.id === tenant.id); if (at >= 0) state.tenants[at] = tenant; renderChrome(); } }
        state.externalCheckout = null;
        if (['vagafogo','serra_do_jua'].includes(selectedTenant()?.externalCheckout?.provider)) {
          try { state.externalCheckout = await api('/tenants/' + ids(state.selected) + '/external-checkout'); }
          catch { state.externalCheckout = { connected: false, temporarilyUnavailable: true }; }
          if (ticket !== state.ticket) return;
        }
        content = state.page === 'checkout' ? checkoutPage() : integrationsPage();
      } else if (['atendimento', 'leads', 'ia', 'whatsapp', 'propriedades', 'reservas', 'relatorios'].includes(state.page)) content = tenantWorkspacePage(state.page, ticket);
      else content = modulePage(state.page);
      if (ticket !== state.ticket || !state.session) return;
      main.firstElementChild?.dispose?.(); main.replaceChildren(content); main.dataset.context = context;
    } catch (error) { if (ticket !== state.ticket || !state.session) return; if (!main.childElementCount || main.querySelector('.loading-content') || main.dataset.context !== context) { main.firstElementChild?.dispose?.(); main.replaceChildren(empty('Não foi possível carregar.', 'Tente novamente para consultar as informações desta área.', 'clock', button('Tentar novamente', renderPage))); } showError(error); }
    finally { if (ticket === state.ticket) { main.setAttribute('aria-busy', 'false'); main.inert = false; } }
  }
  function platformAdminPage(page, management = null) {
    if (!window.PiriturAdmin) return empty('A central precisa ser atualizada.', 'Atualize a página para carregar o painel do Piritur.', 'clock', button('Atualizar página', () => location.reload(), 'primary'));
    const content = window.PiriturAdmin.create({ page, api, tenants: state.tenants, selectedTenant: state.selected, icon, management, actions: {
      addClient: () => openTenant(), addBilling: () => openBilling(), openCatalogue: () => navigate('cidade'),
      viewClient: id => { state.selected = id; navigate('perfil'); }, reportClient: id => { state.selected = id; navigate('relatorios'); },
    } });
    if (page === 'overview') {
      const steps = [ ['01', 'broadcast', 'Enviar cadastro', 'Compartilhe o convite com o responsável.', () => navigate('comunicacoes')], ['02', 'users', 'Liberar acesso', 'Aprove o cadastro e gere o link de acesso.', () => navigate('clientes')], ['03', 'clients', 'Revisar o negócio', 'Confira apresentação, fotos e canais.', () => navigate(state.selected ? 'perfil' : 'clientes')], ['04', 'phone', 'Conectar o WhatsApp', 'Abra o cliente e conecte o número pelo QR Code.', () => navigate(state.selected ? 'whatsapp' : 'clientes')] ];
      const guide = node('details', { class: 'piritur-onboarding-guide' }, node('summary', {}, icon('users'), node('span', {}, 'Como ativar um cliente'), node('small', {}, 'Ver etapas')), node('nav', { class: 'piritur-process', 'aria-label': 'Etapas para ativar um cliente' }, steps.map(([number,glyph,title,description,action]) => node('button', { type: 'button', class: 'piritur-process-step', onClick: action }, icon(glyph), node('span', {}, 'ETAPA ' + number), node('strong', {}, title), node('p', {}, description)))));
      content.append(guide);
    }
    return content;
  }
  function tenantWorkspacePage(page, ticket) {
    const tenant = selectedTenant();
    if (!tenant) return empty('Selecione seu espaço.', 'Escolha o estabelecimento para acompanhar a operação.', 'clients');
    if (!window.PiriturTenantWorkspace) throw new Error('Atualize a central para carregar o painel do cliente.');
    return window.PiriturTenantWorkspace.create({ api, tenant, page, isAdmin: canManageTenant(), isCurrent: () => state.ticket === ticket && state.selected === tenant.id && Boolean(state.session), toast, dialog: { open: openDialog, close: closeDialog, guidedForm }, onOnboardingAction: async item => {
      if(state.selected!==tenant.id||!canManageTenant())return;
      if(['media','ai','branding'].includes(item.action)){state.profileFocus=item.action;navigate('perfil');return;}
      try{const result=await api('/tenants/'+ids(tenant.id)+'/profile');if(state.selected===tenant.id&&canManageTenant())openProfile(result.profile,item.id==='official-channel'?2:0);}catch(error){toast(error.message,true);}
    }, onSaved: async () => { window.PiriturAdmin?.clearCache(); } });
  }
  function crmPage(data) {
    if (!window.PiriturCRM) return empty('Atualize a central.', 'Atualize a página para carregar os relacionamentos do Piritur.', 'clock', button('Atualizar página', () => location.reload(), 'primary'));
    const ticket = state.ticket;
    return window.PiriturCRM.create({ profiles: data.profiles, api, selectedTenant: state.selected, dialog: { open: openDialog, close: closeDialog, guidedForm }, toast,
      initialView: state.crmView, onViewChange: view => { state.crmView = view; },
      addClient: () => openTenant(), onSaved: () => state.page === 'crm' ? renderPage() : Promise.resolve(),
      openBilling: id => { state.selected = id; navigate('financeiro'); },
      clearScope: () => { state.selected = ''; navigate('crm'); }, isCurrent: () => state.ticket === ticket && state.page === 'crm' && isSuper()
    });
  }
  function tenantCard(t) {
    const enabled = Object.entries(modules).filter(([key]) => t.modules?.[key]);
    const reviewProfile = isSuper() && t.profileStatus === 'submitted';
    const moduleDetails = node('details', { class: 'tenant-capabilities' }, node('summary', {}, enabled.length + ' módulos disponíveis'), node('div', { class: 'tag-list' }, enabled.map(([, name]) => tag(name))));
    return node('article', { class: 'card tenant-card' }, node('div', { class: 'tenant-card-top' }, window.PiriturTenantBranding?.mark(t,{className:'tb-client-mark'}) || node('span', { class: 'tenant-monogram' }, t.name?.slice(0, 2).toUpperCase() || 'P'), statusTag(t.status)), node('h2', {}, t.name), node('p', { class: 'tenant-mode' }, modeLabel(t.mode)), reviewProfile ? tag('Perfil para revisar', 'amber') : null, moduleDetails, node('div', { class: 'tenant-card-bottom' }, button(reviewProfile ? 'Revisar perfil' : 'Gerenciar espaço', () => { state.selected = t.id; navigate(reviewProfile ? 'perfil' : 'atendimento'); }, 'primary small'), isSuper() ? node('button', { type: 'button', class: 'text-button', onClick: () => openTenant(t) }, 'Configurar') : null, isSuper() && t.accessStatus === 'pending_access' ? button('Ativar acesso', () => openAccessInvite(t), 'secondary small') : null));
  }
  function clientsPage() {
    const query = node('input', { type: 'search', placeholder: 'Buscar cliente', 'aria-label': 'Buscar cliente' });
    const situation = select([['', 'Todos os clientes'], ['active', 'Ativos'], ['suspended', 'Suspensos']], ''); situation.setAttribute('aria-label', 'Situação do cliente');
    const list = node('div', { class: 'grid-two pa-client-grid' }), count = node('p', { class: 'clients-result-count', role: 'status', 'aria-live': 'polite' });
    function draw() { const term = query.value.trim().toLocaleLowerCase('pt-BR'), tenants = state.tenants.filter(tenant => (!situation.value || tenant.status === situation.value) && (!term || tenant.name?.toLocaleLowerCase('pt-BR').includes(term))); count.textContent = tenants.length + (tenants.length === 1 ? ' negócio nesta seleção' : ' negócios nesta seleção'); list.replaceChildren(...tenants.map(tenantCard)); if (!tenants.length) list.append(empty(state.tenants.length ? 'Nenhum cliente nesta seleção.' : 'Seu primeiro cliente começa aqui.', state.tenants.length ? 'Ajuste a busca ou a situação para encontrar o cliente.' : 'Cadastre a empresa, escolha os módulos e prepare seu espaço no Piritur.', 'clients', button('Adicionar cliente', () => openTenant(), 'primary'))); }
    query.addEventListener('input', draw); situation.addEventListener('change', draw); draw();
    return node('div', { class: 'pa-clients-page' }, heading('CLIENTES DO PIRITUR', 'Negócios do PiriTur.', 'Organize os acessos e acompanhe o cadastro de cada parceiro.', [button('Adicionar cliente', () => openTenant(), 'primary')]), node('div', { class: 'pa-client-toolbar' }, query, situation), count, list);
  }
  function usersPage() {
    const rows = state.users.map(user => node('tr', {}, node('td', {}, node('strong', {}, user.email || 'Usuário sem e-mail'), node('small', {}, user.uid)), node('td', {}, user.platformRole === 'superadmin' ? 'Administrador geral' : 'Equipe do cliente'), node('td', {}, Object.entries(user.memberships || {}).length + ' espaço(s)'), node('td', {}, statusTag(user.status)), node('td', {}, button('Editar acesso', () => openUser(user), 'secondary small'))));
    return node('div', {}, heading('AS PESSOAS POR TRÁS DAS CONVERSAS', 'Acessos bem cuidados.', 'Acompanhe quem tem acesso e organize as permissões por empresa.', [button('Vincular usuário', () => openUser(), 'primary')]), node('div', { class: 'notice' }, 'Para o primeiro acesso de um cliente aprovado, abra Clientes e use Ativar acesso. O responsável recebe um link para definir a própria senha. O vínculo por UID abaixo fica disponível para contas de equipe já existentes no Firebase.'), state.users.length ? node('section', { class: 'card' }, node('div', { class: 'table-scroll' }, node('table', {}, node('thead', {}, node('tr', {}, ['Usuário', 'Papel', 'Empresas', 'Status', ''].map(t => node('th', {}, t)))), node('tbody', {}, rows)))) : empty('Ainda não há usuários vinculados.', 'Após criar a conta no Firebase, informe o UID para conceder acesso à plataforma.', 'users', button('Vincular usuário', () => openUser(), 'primary')));
  }
  function profilePage(profile) {
    const tenant = selectedTenant();
    const submitted = profile?.status === 'submitted', published = profile?.status === 'published';
    const actions = [button(profile ? 'Editar informações' : 'Preencher meu perfil', () => openProfile(profile), 'primary')];
    if (profile && !submitted && profile.status !== 'published') actions.push(button('Enviar para revisão', event => submitProfile(tenant.id, event.currentTarget), 'secondary'));
    if (isSuper() && submitted) actions.push(button('Revisar e publicar', () => reviewPublication(tenant.id, profile), 'secondary'));
    if (isSuper() && tenant.accessStatus === 'pending_access') actions.push(button('Ativar acesso do cliente', () => openAccessInvite(tenant), 'secondary'));
    const contact = (label, value) => node('div', { class: 'business-fact' }, node('span', {}, label), node('strong', {}, value || 'Ainda não informado'));
    const aiRevisions = window.PiriturProfileAI?.create({ api, tenantId: tenant.id, tenantName: tenant.name, canEdit: canManageTenant() && (tenant.modules?.ia === true || isSuper()), toast, dialog: { open: openDialog, close: closeDialog }, isCurrent: () => state.page === 'perfil' && state.selected === tenant.id && Boolean(state.session), onSaved: async () => { await refreshSession(); if (state.page === 'perfil' && state.selected === tenant.id) await renderPage(); } });
    const gallery = window.PiriturMedia?.create({ api, tenantId: tenant.id, profile, canEdit: canManageTenant(), toast, isCurrent: () => state.page === 'perfil' && state.selected === tenant.id && Boolean(state.session), onSaved: async () => { await refreshSession(); if (state.page === 'perfil' && state.selected === tenant.id) await renderPage(); } });
    const branding = window.PiriturTenantBranding?.create({ api, tenant, canEdit: canManageTenant(), toast, dialog: { open: openDialog, close: closeDialog }, isCurrent: () => state.page === 'perfil' && state.selected === tenant.id && Boolean(state.session), onSaved: async () => { await refreshSession(); if(state.page==='perfil'&&state.selected===tenant.id)await renderPage(); } });
    const onboarding = window.PiriturClientOnboarding?.create({ api, tenantId: tenant.id, tenantName: tenant.name, canEdit: canManageTenant(), toast, dialog: { open: openDialog, close: closeDialog }, isCurrent: () => state.page === 'perfil' && state.selected === tenant.id && Boolean(state.session), onAction: item => { if(item.action==='branding')branding?.open?.();else if(item.action==='media'){gallery?.scrollIntoView({behavior:'smooth',block:'start'});gallery?.querySelector('button')?.focus({preventScroll:true});}else if(item.action==='ai')aiRevisions?.open?.();else openProfile(profile,item.id==='official-channel'?2:0); } });
    const content = node('div', {}, heading('SEU ESPAÇO NA PIRIA', 'Seu estabelecimento.', 'Apresente seu negócio e mantenha os canais de atendimento atualizados.', actions), onboarding || null, aiRevisions || null,
      node('section', { class: 'card business-profile-card' }, node('div', { class: 'business-profile-heading' }, window.PiriturTenantBranding?.mark(tenant,{className:'tb-profile-mark',loading:'eager'}) || node('span', { class: 'tenant-monogram' }, icon('clients')), node('div', {}, node('p', { class: 'eyebrow' }, businessCategories.find(([key]) => key === profile?.businessCategory)?.[1] || modeLabel(tenant.mode)), node('h2', {}, profile?.businessName || tenant.name)), tag(published ? 'Publicado no guia' : submitted ? 'Enviado para revisão' : profile ? 'Rascunho salvo' : 'Perfil não preenchido', submitted || published ? 'green' : 'amber')),
        profile?.summary ? node('p', { class: 'business-summary' }, profile.summary) : node('p', { class: 'muted' }, 'Conte o que sua empresa oferece, onde atende e o que torna a experiência especial.'),
        node('div', { class: 'business-profile-grid' }, node('div', {}, contact('Endereço', profile?.address), contact('Telefone', profile?.phone), contact('WhatsApp', profile?.whatsapp)), node('div', {}, contact('Site', profile?.website), contact('Instagram', profile?.instagram), contact('Google Maps', profile?.mapsUrl ? 'Link de localização informado' : ''), contact('Motor de reservas', profile?.reservationUrl))), profile?.reservationUrl ? node('div', { class: 'subscription-actions' }, publicBusinessLink('Abrir site de reservas', profile.reservationUrl)) : null),
      node('div', { class: 'profile-review-note' }, icon(submitted ? 'check' : 'clock'), node('div', {}, node('h3', {}, published ? 'Seu negócio está no guia.' : submitted ? 'A PirIA recebeu suas informações.' : 'Você preenche. A PirIA revisa.'), node('p', {}, published ? 'As informações revisadas já estão disponíveis no catálogo. Uma nova edição mantém a versão publicada até a próxima revisão.' : submitted ? 'A equipe pode revisar o conteúdo antes de publicá-lo no guia da cidade. Ao editar novamente, o perfil volta a rascunho para um novo envio.' : 'Salvar mantém um rascunho no espaço da sua empresa. Quando estiver pronto, envie para a revisão do guia.'))),
      branding || null, gallery || null,
      node('section', { class: 'card profile-private-card spaced' }, node('div', { class: 'card-heading' }, node('div', {}, node('p', { class: 'eyebrow' }, 'ATENDIMENTO DA SUA EMPRESA'), node('h2', {}, 'Como a PirIA deve atender.'), node('p', {}, 'Orientações internas, políticas e informações úteis para o atendimento individual.')), icon('brain')), tag(profile?.serviceNotes ? 'Orientações informadas' : 'Ainda não preenchido', profile?.serviceNotes ? 'green' : 'amber'), node('div', { class: 'subscription-actions' }, button('Editar orientações', () => openProfile(profile, 3), 'secondary small'))));
    const profileFocus=state.profileFocus;state.profileFocus='';if(profileFocus)queueMicrotask(()=>{if(state.page!=='perfil'||state.selected!==tenant.id)return;if(profileFocus==='branding')branding?.open?.();else if(profileFocus==='media'){gallery?.scrollIntoView({behavior:'smooth',block:'start'});gallery?.querySelector('button')?.focus({preventScroll:true});}else if(profileFocus==='ai')aiRevisions?.open?.();});
    content.dispose = () => { gallery?.dispose?.(); aiRevisions?.dispose?.(); onboarding?.dispose?.(); branding?.dispose?.(); }; return content;
  }
  async function openAccessInvite(tenant) {
    const body = node('div', { class: 'stack' }, node('p', {}, 'O link permite que o responsável já informado no cadastro crie a própria senha. A ativação não emite cobrança.'), node('p', { class: 'muted' }, 'Compartilhe o link apenas com o responsável da empresa.'));
    const error = node('p', { role: 'alert', class: 'form-error', hidden: true });
    const control = button('Gerar link de ativação', async () => {
      control.disabled = true; error.hidden = true;
      try {
        const result = await api('/admin/tenants/' + ids(tenant.id) + '/access-invites', { method: 'POST', data: { confirm: true } });
        const link = node('input', { value: result.activationUrl, readOnly: true, 'aria-label': 'Link privado de ativação' });
        body.replaceChildren(node('h3', {}, 'Acesso pronto para ativar.'), node('p', {}, 'O cliente define a senha ao abrir este link. Ele expira na data informada e aparece somente agora.'), link, button('Copiar link', async () => { try { await navigator.clipboard.writeText(result.activationUrl); toast('Link copiado.'); } catch { link.focus(); link.select(); toast('Selecione e copie o link.'); } }, 'primary'), node('p', { class: 'muted' }, 'Válido até ' + shortDate(result.invitation?.expiresAt)));
      } catch (failure) { error.textContent = failure.message; error.hidden = false; control.disabled = false; }
    }, 'primary');
    body.append(error, control); openDialog('Ativar acesso · ' + tenant.name, body, 'ACESSO DO CLIENTE');
  }
  async function reviewPublication(tenantId, profile) {
    const body = node('div', { class: 'stack' }, node('p', {}, 'Revisando as informações públicas…')); openDialog('Publicar no guia do PiriTur', body, 'REVISÃO DO ESTABELECIMENTO');
    try {
      const review = await api('/admin/tenants/' + ids(tenantId) + '/publication');
      if (!$('editor-dialog').open) return;
      const business = review.business;
      body.replaceChildren(node('h3', {}, business?.name || profile.businessName), node('p', {}, business?.summary || profile.summary), node('p', { class: 'muted' }, business?.address || profile.address || 'Endereço não informado'), node('p', {}, 'A publicação inclui somente apresentação, fotos autorizadas e canais públicos. O briefing interno e os dados de cobrança ficam privados.'));
      for (const blocker of review.blockers || []) body.append(node('p', { class: 'form-error' }, blocker.message));
      if (review.canPublish) {
        const error = node('p', { role: 'alert', class: 'form-error', hidden: true });
        const confirm = button('Confirmar publicação', async () => { confirm.disabled = true; try { await api('/admin/tenants/' + ids(tenantId) + '/publication', { method: 'POST', data: { confirm: true, expectedVersion: review.profileVersion } }); closeDialog(); await refreshSession(); await renderPage(); toast('Perfil publicado no guia.'); } catch (failure) { error.textContent = failure.message; error.hidden = false; confirm.disabled = false; } }, 'primary'); body.append(error, confirm);
      }
    } catch (failure) { body.replaceChildren(node('p', { role: 'alert', class: 'form-error' }, failure.message)); }
  }
  function openProfile(existing, initialStep = 0) {
    const tenant = selectedTenant(); if (!tenant || !canManageTenant()) return;
    const defaultCategory = { hospedagem: 'hospedagem', gastronomia: 'gastronomia', experiencias: 'passeios', comercio: 'compras', servicos: 'servicos' }[tenant.mode] || 'servicos';
    const fields = {
      businessName: node('input', { required: true, maxLength: 160, value: existing?.businessName || tenant.name, autocomplete: 'organization' }),
      businessCategory: select(businessCategories, existing?.businessCategory || defaultCategory),
      summary: node('textarea', { rows: 5, maxLength: 2400, value: existing?.summary || '', placeholder: 'O que você oferece, suas especialidades e o que o visitante deve saber.' }),
      address: node('textarea', { rows: 2, maxLength: 400, value: existing?.address || '', placeholder: 'Rua, número, bairro ou referência de acesso', autocomplete: 'street-address' }),
      phone: node('input', { type: 'tel', maxLength: 60, value: existing?.phone || '', placeholder: 'DDD + número', autocomplete: 'tel' }),
      whatsapp: node('input', { type: 'tel', maxLength: 180, value: existing?.whatsapp || '', placeholder: 'DDD + número ou link wa.me' }),
      website: node('input', { type: 'url', maxLength: 2048, value: existing?.website || '', placeholder: 'https://seusite.com.br' }),
      instagram: node('input', { type: 'url', maxLength: 2048, value: existing?.instagram || '', placeholder: 'https://instagram.com/seuperfil' }),
      reservationUrl: node('input', { type: 'url', maxLength: 2048, value: existing?.reservationUrl || '', placeholder: 'https://endereco-do-seu-motor-de-reservas' }),
      mapsUrl: node('input', { type: 'url', maxLength: 2048, value: existing?.mapsUrl || '', placeholder: 'Link compartilhado do Google Maps' }),
      serviceNotes: node('textarea', { rows: 7, maxLength: 8000, value: existing?.serviceNotes || '', placeholder: 'Políticas, serviços oferecidos, cuidados com o atendimento e informações para orientar a conversa.' })
    };
    const about = node('div', { class: 'stack' }, field('Nome do estabelecimento', fields.businessName), field('Categoria principal', fields.businessCategory), field('Apresentação', fields.summary, 'Use informações reais. Preços e disponibilidade serão consultados no sistema conectado.'));
    const contact = node('div', { class: 'stack' }, field('Endereço ou referência', fields.address), node('div', { class: 'form-grid' }, field('Telefone', fields.phone), field('WhatsApp', fields.whatsapp)), field('Localização no Google Maps', fields.mapsUrl));
    const channels = node('div', { class: 'stack' }, field('Site', fields.website), field('Instagram', fields.instagram), field('Link do motor de reservas', fields.reservationUrl, 'Endereço público para encaminhar o visitante ao seu sistema. Este link não conecta uma API nem confirma reservas pelo bot.'));
    const notes = node('div', { class: 'stack' }, field('Orientações de atendimento', fields.serviceNotes, 'Informações privadas da sua equipe e do atendimento da empresa. Este texto não entra no guia público de Pirenópolis.'));
    const form = guidedForm([{ label: 'Seu negócio', panel: about }, { label: 'Contato', panel: contact }, { label: 'Canais', panel: channels }, { label: 'Atendimento', panel: notes }], 'Salvar perfil', async () => {
      await api('/tenants/' + ids(tenant.id) + '/profile', { method: 'PUT', data: { ...Object.fromEntries(Object.entries(fields).map(([key, control]) => [key, control.value.trim()])), expectedVersion: existing?.version || '' } });
      closeDialog(); if (state.selected === tenant.id) { navigate('perfil'); toast('Perfil salvo. Você pode enviá-lo para revisão.'); }
    }, initialStep);
    openDialog(existing ? 'Editar seu estabelecimento' : 'Apresente seu estabelecimento', form, tenant.name);
  }
  async function submitProfile(tenantId, control) {
    control.disabled = true;
    try { await api('/tenants/' + ids(tenantId) + '/profile/submit', { method: 'POST', data: {} }); if (state.selected === tenantId) await renderPage(); toast('Informações enviadas para revisão.'); }
    catch (error) { showError(error); }
    finally { control.disabled = false; }
  }
  const subscriptionStatuses = { not_configured: ['Não vinculada', ''], pending: ['Pendente', 'amber'], paid: ['Pagamento informado', 'green'], overdue: ['Em atraso', 'red'], inactive: ['Inativa', ''], requires_review: ['Revisar vínculo', 'amber'] };
  const money = cents => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format((Number.isSafeInteger(cents) ? cents : 0) / 100);
  const hasBillingPlan = subscription => Boolean(subscription?.planName || subscription?.createdAt);
  const shortDate = value => { if (!value) return 'Não informado'; const date = new Date(/^\d{4}-\d{2}-\d{2}$/.test(value) ? value + 'T12:00:00' : value); return Number.isFinite(date.getTime()) ? date.toLocaleDateString('pt-BR') : 'Não informado'; };
  function subscriptionTag(subscription) {
    if (subscription?.status === 'paid') return subscription.environment === 'sandbox' ? tag('Pagamento de teste', 'amber') : subscription.paymentConfirmed === true ? tag('Pagamento confirmado', 'green') : tag('Revisar pagamento', 'amber');
    const [label, style] = subscriptionStatuses[subscription?.status] || subscriptionStatuses.not_configured; return tag(label, style);
  }
  function billingPage(data) {
    const subscriptions = Array.isArray(data.subscriptions) ? data.subscriptions : [];
    state.billingSubscriptions = subscriptions;
    const byTenant = new Map(subscriptions.map(entry => [entry.tenantId, entry]));
    const query = node('input', { type: 'search', placeholder: 'Buscar cliente ou plano', 'aria-label': 'Buscar cliente ou plano' });
    const status = select([['', 'Todas as situações'], ...Object.entries(subscriptionStatuses).map(([id, [label]]) => [id, label])], ''); status.setAttribute('aria-label', 'Situação da assinatura');
    const grid = node('div', { class: 'grid-two billing-grid' });
    const draw = () => {
      const term = query.value.trim().toLocaleLowerCase('pt-BR');
      const tenants = state.tenants.filter(tenant => {
        const subscription = byTenant.get(tenant.id);
        return (!status.value || (subscription?.status || 'not_configured') === status.value) && (!term || (tenant.name + ' ' + (subscription?.planName || '')).toLocaleLowerCase('pt-BR').includes(term));
      });
      grid.replaceChildren(...tenants.map(tenant => subscriptionCard(tenant, byTenant.get(tenant.id), true, data.provider)));
      if (!tenants.length) grid.append(empty('Nenhum cliente nesta seleção.', 'Ajuste os filtros para visualizar as mensalidades.', 'clients'));
    };
    query.addEventListener('input', draw); status.addEventListener('change', draw); draw();
    const management = node('div', {}, financeNavigation('financeiro'),
      !data.provider?.configured ? node('div', { class: 'notice' }, 'A conexão iPag da plataforma ainda está em preparação. Os planos podem ser cadastrados; a sincronização depende das credenciais no servidor.') : null,
      node('div', { class: 'billing-toolbar' }, query, status), grid,
      node('p', { class: 'field-note billing-footnote' }, 'Estas são as mensalidades de uso do Piritur. Os recebimentos das reservas de cada estabelecimento são gerenciados nas suas próprias integrações.'));
    return platformAdminPage('financeiro', management);
  }
  function financeNavigation(active) {
    return node('nav', { class: 'finance-navigation', 'aria-label': 'Áreas do Financeiro' }, [['financeiro', 'Mensalidades'], ['boletos', 'Boletos']].map(([page, label]) => button(label, () => navigate(page), 'secondary', { class: 'button finance-tab' + (active === page ? ' active' : ''), ...(active === page ? { 'aria-current': 'page' } : {}) })));
  }
  function boletosPage(data) {
    if (!window.PiriturBoletos) return empty('Atualize a central.', 'Atualize a página para carregar a gestão de boletos.', 'clock', button('Atualizar página', () => location.reload(), 'primary'));
    return window.PiriturBoletos.create({ ...data, api, tenants: state.tenants, selectedTenant: state.selected, subscriptions: state.billingSubscriptions, navigation: financeNavigation('boletos'), dialog: { open: openDialog, close: closeDialog }, toast,
      demo: state.session?.demo === true, isCurrent: () => state.page === 'boletos' && isSuper(), onSaved: async () => { window.PiriturAdmin?.clearCache(); if (state.page === 'boletos') await renderPage(); },
      openCRM: id => { state.selected = id; navigate('crm'); }
    });
  }
  function subscriptionCard(tenant, subscription, admin = false, provider) {
    if (!hasBillingPlan(subscription)) subscription = null;
    const details = node('dl', { class: 'subscription-details' }, node('div', {}, node('dt', {}, 'Plano'), node('dd', {}, subscription?.planName || 'Ainda não definido')), node('div', {}, node('dt', {}, 'Próximo vencimento'), node('dd', {}, shortDate(subscription?.nextDueDate))));
    const invoice = subscription?.lastInvoice;
    if (invoice) details.append(node('div', {}, node('dt', {}, 'Última fatura'), node('dd', {}, shortDate(invoice.dueDate) + (Number.isSafeInteger(invoice.amountCents) ? ' · ' + money(invoice.amountCents) : ''))));
    const syncedAt = typeof subscription?.lastSync === 'string' ? subscription.lastSync : subscription?.lastSync?.at || subscription?.lastSync?.checkedAt;
    const actions = node('div', { class: 'subscription-actions' });
    if (admin) actions.append(button(subscription ? 'Gerenciar plano' : 'Configurar plano', () => openBilling(tenant, subscription), 'secondary small'), button('Sincronizar iPag', event => syncBilling(tenant.id, event.currentTarget), 'secondary small', { disabled: !subscription?.externalSubscriptionId || provider?.configured === false }));
    else if (subscription?.paymentUrl && !['requires_review', 'inactive'].includes(subscription.status)) actions.append(officialLink('Ver pagamento na iPag', subscription.paymentUrl, ['ipag.com.br']));
    return node('article', { class: 'card subscription-card' }, node('div', { class: 'card-heading' }, node('div', {}, node('p', { class: 'eyebrow' }, 'MENSALIDADE PIRITUR'), node('h2', {}, tenant.name)), subscriptionTag(subscription)), node('p', { class: 'subscription-amount' }, Number.isSafeInteger(subscription?.amountCents) ? money(subscription.amountCents) : 'Plano a definir', Number.isSafeInteger(subscription?.amountCents) ? node('small', {}, '/ mês') : null), details,
      node('div', { class: 'subscription-meta' }, tag(subscription?.environment === 'production' ? 'Produção' : subscription ? 'Sandbox' : 'Sem vínculo'), node('span', {}, syncedAt ? 'Consultado em ' + shortDate(syncedAt) : 'Ainda não sincronizada')), subscription?.lastSync?.status === 'failed' ? node('p', { class: 'form-error spaced' }, subscription.lastSync.message || 'Não foi possível concluir a última sincronização.') : null, actions);
  }
  function subscriptionPage(subscription) {
    const tenant = selectedTenant();
    return node('div', {}, heading('SUA ASSINATURA', 'Seu plano na PirIA.', 'Acompanhe sua mensalidade e os dados da última consulta de pagamento.'), subscriptionCard(tenant, subscription), !hasBillingPlan(subscription) ? node('div', { class: 'notice spaced' }, 'A equipe PirIA está preparando seu plano. O cadastro da mensalidade não bloqueia automaticamente seu acesso.') : node('p', { class: 'field-note spaced' }, 'A situação corresponde à última consulta da iPag. Para ajustes no plano, fale com a equipe PirIA.'));
  }
  function openBilling(existingTenant, existing) {
    if (!isSuper()) return;
    const choices = existingTenant ? [existingTenant] : state.tenants.filter(item => !state.billingSubscriptions.some(entry => entry.tenantId === item.id && hasBillingPlan(entry)));
    if (!choices.length) { toast('Os clientes já têm um plano cadastrado. Use Gerenciar plano no cartão da empresa.'); return; }
    const tenant = select(choices.map(item => [item.id, item.name]), existingTenant?.id || (choices.some(item => item.id === state.selected) ? state.selected : choices[0]?.id) || ''); tenant.disabled = Boolean(existingTenant);
    const plan = node('input', { required: true, maxLength: 120, value: existing?.planName || '', placeholder: 'Ex.: PirIA Parceiro' });
    const amount = node('input', { type: 'number', required: true, min: '0', max: '1000000', step: '0.01', inputMode: 'decimal', value: Number.isSafeInteger(existing?.amountCents) ? (existing.amountCents / 100).toFixed(2) : '', placeholder: '0,00' });
    const environment = select([['sandbox', 'Sandbox · testes'], ['production', 'Produção']], existing?.environment || 'sandbox');
    const externalFields = Object.fromEntries([['externalSubscriptionId', 'ID da assinatura'], ['externalCustomerId', 'ID do cliente iPag'], ['externalPlanId', 'ID do plano iPag']].map(([key, label]) => [key, { label, input: node('input', { maxLength: 20, inputMode: 'numeric', pattern: '[1-9][0-9]{0,19}', value: existing?.[key] || '', placeholder: 'Identificador numérico' }) }]));
    const requireExternalCustomer = () => { externalFields.externalCustomerId.input.required = Boolean(externalFields.externalSubscriptionId.input.value.trim()); };
    externalFields.externalSubscriptionId.input.addEventListener('input', requireExternalCustomer); requireExternalCustomer();
    const info = node('div', { class: 'stack' }, field('Cliente da PirIA', tenant), field('Nome do plano', plan), field('Mensalidade (R$)', amount), node('div', { class: 'notice' }, 'O valor é registrado para a gestão do plano. Salvar este formulário não cria uma cobrança ou assinatura na iPag.'));
    const integration = node('div', { class: 'stack' }, field('Ambiente iPag', environment), ...Object.values(externalFields).map(({ label, input }) => field(label, input)), node('p', { class: 'field-note' }, 'Use os identificadores da assinatura já existente na conta iPag da plataforma. As credenciais ficam somente no servidor.'));
    const form = guidedForm([{ label: 'Plano mensal', panel: info }, { label: 'Vínculo iPag', panel: integration }], 'Salvar mensalidade', async () => {
      const numeric = Number(amount.value);
      const amountCents = Math.round(numeric * 100);
      if (!Number.isFinite(numeric) || !Number.isSafeInteger(amountCents) || amountCents < 0) throw new Error('Informe uma mensalidade válida em reais.');
      await api('/admin/tenants/' + ids(tenant.value) + '/billing', { method: 'PUT', data: { planName: plan.value.trim(), amountCents, environment: environment.value, ...Object.fromEntries(Object.entries(externalFields).map(([key, entry]) => [key, entry.input.value.trim()])) } });
      window.PiriturAdmin?.clearCache(); closeDialog(); if (state.page === 'financeiro') await renderPage(); toast('Mensalidade salva. Sincronize para consultar a situação na iPag.');
    });
    openDialog(existing ? 'Gerenciar mensalidade' : 'Vincular mensalidade', form, 'ASSINATURAS DA PIRIA');
  }
  async function syncBilling(tenantId, control) {
    control.disabled = true;
    try { await api('/admin/tenants/' + ids(tenantId) + '/billing/sync', { method: 'POST', data: {} }); window.PiriturAdmin?.clearCache(); await renderPage(); toast('Consulta iPag concluída. Confira a situação da assinatura.'); }
    catch (error) { showError(error); }
    finally { control.disabled = false; }
  }
  function catalog(kind) { const value = state.tenantState?.tenant?.id === state.selected ? state.tenantState?.providers?.[kind] : null; return Array.isArray(value) ? value : Array.isArray(state.providers?.[kind]) ? state.providers[kind] : []; }
  function providerDefinition(kind, id) {
    const spec = catalog(kind).find(item => item.id === id); if (!spec) return null;
    const base = providers[id] || {};
    return { ...base, ...spec, id, name: spec.label || base.name || id, initial: base.initial || (spec.label || id).slice(0, 2), kind, fields: spec.fields?.length ? spec.fields.map(f => [f.name, f.label, f.multiline ? 'textarea' : f.required ? 'required' : 'optional', f.required]) : undefined };
  }
  function savedIntegration(kind, id) { return (state.tenantState?.integrations || []).find(item => item.provider === id && item.kind === kind); }
  function providerSupportsMode(provider, mode) { return Array.isArray(provider?.verticals) ? provider.verticals.includes(mode) : mode === 'hospedagem'; }
  function integrationList(tenant) { return (tenant.pmsProviders || []).map(id => ({ id, provider: providerDefinition('pms', id), saved: savedIntegration('pms', id) })).filter(item => item.provider && providerSupportsMode(item.provider, tenant.mode)); }
  function paymentOptions(tenant) { return catalog('payments').filter(item => item.released === true && (tenant.paymentProviders || []).includes(item.id)).map(item => providerDefinition('payments', item.id)); }
  function integrationStatus(saved) {
    if (!saved) return tag('Não configurado');
    const status = saved.status || saved.lastTest?.status;
    if (['verified', 'ready', 'passed'].includes(status)) return tag('Conexão verificada', 'green');
    if (['failed', 'error'].includes(status)) return tag('Falha na verificação', 'red');
    if (status === 'not_implemented' || status === 'unavailable') return tag('Conector em preparação', 'amber');
    return tag('Aguardando verificação', 'amber');
  }
  function integrationsPage() {
    const tenant = selectedTenant();
    if (!tenant) return node('div', {}, heading('INTEGRAÇÕES COM CONTROLE', 'Cada empresa, suas conexões.', 'Escolha um cliente para acompanhar seu banco e as integrações liberadas.'), state.tenants.length ? node('div', { class: 'grid-two' }, state.tenants.map(t => node('section', { class: 'card' }, node('div', { class: 'card-heading' }, node('div', {}, node('h2', {}, t.name), node('p', {}, t.paymentProvider ? 'Banco selecionado: ' + (providers[t.paymentProvider]?.name || t.paymentProvider) : 'Nenhum banco selecionado')), statusTag(t.status)), button('Gerenciar integrações', () => { state.selected = t.id; navigate('integracoes'); }, 'secondary small')))) : empty('Primeiro, cadastre um cliente.', 'O administrador libera os provedores permitidos no cadastro de cada empresa.', 'plug', button('Adicionar cliente', () => openTenant(), 'primary')));
    const list = integrationList(tenant);
    const output = node('div', {}, heading('CADA EMPRESA, SUAS CONEXÕES', 'Integrações de ' + tenant.name + '.', 'Recebimentos da empresa e conexões com seus sistemas de reserva.'), tenant.status === 'suspended' ? node('div', { class: 'notice' }, 'Este cliente está suspenso. As operações continuam bloqueadas no servidor.') : null,
      ['vagafogo','serra_do_jua'].includes(tenant.externalCheckout?.provider) ? externalCheckoutPanel(tenant) : tenant.modules?.checkout ? paymentPanel(tenant) : node('div', { class: 'notice' }, 'Este cliente utiliza atendimento sem checkout. Não é necessário vincular uma conta bancária.'));
    if (list.length) {
      output.append(section('Sistemas de reserva', 'Hospedagem, passeios e experiências conforme o provedor'), node('div', { class: 'grid-three' }, list.map(({ id, provider, saved }) => {
        const last = saved?.lastTest?.checkedAt || saved?.lastTest?.at || saved?.testedAt || saved?.lastCheckedAt;
        const detail = node('div', { class: 'integration-detail' }, node('div', {}, node('span', {}, 'Ambiente'), node('strong', {}, saved?.environment === 'production' ? 'Produção' : saved ? 'Sandbox' : 'Não selecionado')), node('div', {}, node('span', {}, 'Credenciais'), node('strong', {}, saved ? 'Cadastradas · protegidas' : 'Não cadastradas')), node('div', {}, node('span', {}, 'Última verificação'), node('strong', {}, last && Number.isFinite(Date.parse(last)) ? new Date(last).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) : 'Ainda não realizada')));
        const actions = canManageTenant() ? node('div', { class: 'integration-actions' }, provider.fields ? button(saved ? 'Atualizar credenciais' : 'Configurar', () => openCredentials(tenant.id, id, saved, provider), 'secondary small') : tag('Acesso do fornecedor necessário'), button('Testar conexão', event => testIntegration(tenant.id, provider.kind, id, event.currentTarget), 'secondary small', { disabled: !saved }), officialLink('Documentação do fornecedor', provider.documentation?.url || provider.documentation?.partnerUrl, ['paytour.com.br', 'hsystem.com.br', 'hospedin.com', 'hospedin.com.br', 'todeferias.com', 'todeferias.com.br', 'omnibees.com', 'cloudbeds.com', 'artaxnet.com'])) : node('div', { class: 'integration-actions' }, tag('Acesso de consulta'));
        const testError = saved?.lastTest?.error?.message;
        return node('article', { class: 'card integration-card' }, node('div', { class: 'integration-logo' }, provider.initial), node('div', { class: 'card-heading' }, node('h3', {}, provider.name), integrationStatus(saved)), node('p', { class: 'provider-type' }, 'SISTEMA DE RESERVAS'), node('p', {}, provider.documentation?.note || provider.description || 'Conexão com o sistema utilizado pela empresa.'), detail, node('p', { class: 'field-note' }, 'O teste verifica o acesso disponível. Criar reservas depende da implementação e homologação do fluxo completo.'), typeof testError === 'string' ? node('p', { class: 'form-error integration-issue' }, testError) : null, actions);
      })));
    }
    return output;
  }
  function checkoutPage() {
    const tenant = selectedTenant();
    if (tenant?.externalCheckout?.provider === 'serra_do_jua') return node('div', {}, heading('RESERVAS DO SERRA DO JUÁ', 'Preparado para receber.', 'Acompanhe a conexão da pousada e as etapas para liberar reservas comerciais.'), externalCheckoutPanel(tenant));
    if (tenant?.externalCheckout?.provider === 'vagafogo') return node('div', {}, heading('EXPERIÊNCIAS DA VAGAFOGO', 'Da descoberta à reserva.', 'Catálogo, agenda e checkout oficial conectados ao PiriTur e à PirIA.'), externalCheckoutPanel(tenant));
    if (!tenant || !tenant.modules?.checkout) return empty('Checkout não liberado.', 'O administrador geral gerencia os módulos disponíveis para cada cliente.', 'lock');
    return node('div', {}, heading('RECEBIMENTOS NO LUGAR CERTO', 'Checkout da sua empresa.', 'Vincule uma conta própria e acompanhe a preparação do recebimento.'), paymentPanel(tenant), node('div', { class: 'notice spaced' }, node('strong', {}, 'Conexão bancária e vendas são etapas diferentes. '), 'O checkout e a confirmação de pagamentos continuam sujeitos à implementação e homologação do fluxo completo. Uma conexão verificada não libera cobranças automaticamente.'));
  }
  function externalCheckoutPanel(tenant) {
    if(tenant.externalCheckout?.provider==='serra_do_jua') {
      const data=state.externalCheckout;
      return node('section',{class:'card integration-card'},node('div',{class:'card-heading'},node('h2',{},'Serra do Juá · Artax e checkout próprio'),tag(data?.connected?'Conexão verificada':'Aguardando consulta',data?.connected?'green':'amber')),node('p',{},data?.notice||'As fotos e informações da pousada estão disponíveis. A conexão de reservas aguarda consulta.'),node('div',{class:'integration-detail'},node('div',{},node('span',{},'Acomodações comerciais'),node('strong',{},Number.isInteger(data?.commercialRoomCount)?String(data.commercialRoomCount):'Aguardando consulta')),node('div',{},node('span',{},'Reservas pela PirIA'),node('strong',{},'Aguardando cadastro e validação')),node('div',{},node('span',{},'Recebimento'),node('strong',{},'Checkout Cielo da pousada'))),node('div',{class:'integration-actions'},officialLink('Abrir site da pousada','https://serra-do-ju-production.up.railway.app/',['serra-do-ju-production.up.railway.app']),button('Consultar conexão novamente',renderPage,'secondary small')));
    }
    const data = state.externalCheckout;
    const enabled = tenant.externalCheckout?.enabled === true;
    const actions = node('div', { class: 'integration-actions' }, officialLink('Abrir checkout oficial', 'https://vagafogo.com.br/reservar?utm_source=piritur&utm_medium=referral&utm_campaign=experiencias', ['vagafogo.com.br']), button('Consultar conexão novamente', renderPage, 'secondary small'));
    if (isSuper()) actions.append(button(enabled ? 'Desativar conexão' : 'Ativar conexão', async event => {
      const control = event.currentTarget; control.disabled = true;
      try { await api('/admin/tenants/' + ids(tenant.id) + '/external-checkout', { method: 'PUT', data: { provider: 'vagafogo', enabled: !enabled } }); await refreshSession(); await renderPage(); }
      catch (error) { showError(error); control.disabled = false; }
    }, 'secondary small'));
    const panel = node('section', { class: 'card integration-card' }, node('div', { class: 'card-heading' }, node('div', {}, node('p', { class: 'provider-type' }, 'CHECKOUT OFICIAL · VAGAFOGO'), node('h2', {}, 'Experiências conectadas')), tag(data?.connected ? 'Conexão consultada' : enabled ? 'Aguardando consulta' : 'Desativado', data?.connected ? 'green' : 'amber')),
      node('p', {}, 'O PiriTur apresenta as experiências e a PirIA consulta os valores por categoria e as vagas para a data escolhida. O visitante conclui seus dados e o pagamento diretamente na Vagafogo.'),
      node('div', { class: 'integration-detail' }, node('div', {}, node('span', {}, 'Disponibilidade'), node('strong', {}, 'Agenda oficial da Vagafogo')), node('div', {}, node('span', {}, 'Recebimento'), node('strong', {}, 'Checkout existente da empresa')), node('div', {}, node('span', {}, 'Confirmação'), node('strong', {}, 'Sistema da Vagafogo após pagamento'))), actions);
    if (data?.connected && Array.isArray(data.offers)) {
      const adult = data.types?.find(t => /adulto/i.test(t.name));
      panel.append(section('Catálogo ao vivo', 'Valores consultados no sistema da empresa'), node('div', { class: 'grid-three' }, data.offers.map(o => node('article', { class: 'card' }, node('h3', {}, o.name), node('p', {}, o.description || (o.type === 'combo' ? 'Experiências combinadas' : 'Visita à Vagafogo')), adult && Number.isInteger(o.prices?.[adult.id]) ? node('strong', {}, money(o.prices[adult.id]) + ' por adulto') : null, node('small', {}, 'Outras categorias e condições no checkout.')))), node('p', { class: 'field-note' }, 'Última consulta: ' + new Date(data.checkedAt).toLocaleString('pt-BR') + '. Valores e vagas podem mudar.'));
    } else if (data?.temporarilyUnavailable) panel.append(node('p', { class: 'form-error' }, 'Não foi possível consultar a agenda e o catálogo agora. O checkout oficial continua disponível no link acima.'));
    panel.append(node('p', { class: 'field-note' }, 'As vendas e confirmações ficam no sistema da Vagafogo. Esta conexão não importa pagamentos, não envia cobranças pelo painel e não altera o fluxo financeiro da empresa.'));
    return panel;
  }
  function officialLink(label, value, domains = ['asaas.com', 'itau.com.br', 'ipag.com.br']) {
    try { const url = new URL(value); if (url.protocol !== 'https:' || url.username || url.password || url.port && url.port !== '443' || !domains.some(domain => url.hostname === domain || url.hostname.endsWith('.' + domain))) return null; return node('a', { class: 'button secondary small', href: url.href, target: '_blank', rel: 'noopener noreferrer' }, label, node('span', { 'aria-hidden': 'true' }, '↗')); }
    catch { return null; }
  }
  function publicBusinessLink(label, value) {
    try { const url = new URL(value); if (url.protocol !== 'https:' || url.username || url.password || url.port && url.port !== '443' || !url.hostname.includes('.') || /^[\d.]+$/.test(url.hostname) || url.hostname.includes(':') || /\.(local|internal|localhost)$/.test(url.hostname)) return null; return node('a', { class: 'button secondary small', href: url.href, target: '_blank', rel: 'noopener noreferrer' }, label, node('span', { 'aria-hidden': 'true' }, '↗')); }
    catch { return null; }
  }
  function bankSteps(items, fallback) { const steps = Array.isArray(items) && items.length ? items.filter(item => typeof item === 'string').slice(0, 8) : fallback; return node('ol', { class: 'bank-instructions' }, steps.map(item => node('li', {}, item))); }
  function startPaymentWizard(tenant, step = 1) {
    const accountType = state.tenantState?.paymentOnboarding?.accountType;
    state.paymentWizard = { tenantId: tenant.id, step, provider: step === 1 ? '' : tenant.paymentProvider || '', accountType: ['new', 'existing'].includes(accountType) ? accountType : '' };
    renderPage();
  }
  function paymentProgress(step) { return node('ol', { class: 'payment-progress', 'aria-label': 'Etapas da conexão bancária' }, ['Escolher', 'Conta', 'Conectar'].map((label, index) => node('li', { class: index + 1 === step ? 'current' : index + 1 < step ? 'complete' : '', ...(index + 1 === step ? { 'aria-current': 'step' } : {}) }, node('span', { class: 'step-number' }, index + 1 < step ? icon('check') : index + 1), node('span', {}, label)))); }
  function paymentPanel(tenant) {
    const current = tenant.paymentProvider ? providerDefinition('payments', tenant.paymentProvider) : null;
    let flow = state.paymentWizard?.tenantId === tenant.id ? state.paymentWizard : null;
    if (!tenant.paymentProvider && !flow && canManageTenant()) { flow = { tenantId: tenant.id, step: 1, provider: '', accountType: '' }; state.paymentWizard = flow; }
    const choices = paymentOptions(tenant);
    const output = node('section', { class: 'payment-section' });
    if (!canManageTenant()) return node('section', { class: 'card bank-readonly' }, node('div', { class: 'card-heading' }, node('div', {}, node('p', { class: 'eyebrow' }, 'BANCO DA EMPRESA'), node('h2', {}, current?.name || 'Nenhum banco selecionado')), icon('card')), node('p', {}, 'A configuração da conta e a liberação de vendas são gerenciadas pelo administrador da empresa.'), tag(tenant.salesEnabled ? 'Vendas liberadas' : 'Vendas bloqueadas', tenant.salesEnabled ? 'green' : 'amber'));
    if (flow && flow.step > 1 && !choices.some(item => item.id === flow.provider)) { flow.step = 1; flow.provider = ''; flow.accountType = ''; }
    if (flow) {
      const panel = node('section', { class: 'card payment-wizard' }, node('div', { class: 'card-heading' }, node('div', {}, node('p', { class: 'eyebrow' }, tenant.paymentProvider ? 'ALTERAR CONEXÃO BANCÁRIA' : 'COMECE PELO RECEBIMENTO'), node('h2', {}, 'Sua conta, suas vendas.'), node('p', {}, 'Escolha um banco e siga o caminho da sua empresa.')), tag('1 banco selecionado por cliente')),
        paymentProgress(flow.step));
      if (flow.step === 1) {
        panel.append(node('div', { class: 'bank-step-heading' }, node('h3', {}, 'Qual banco você quer vincular?'), node('p', {}, 'Estas são as opções liberadas para a empresa. A seleção só será salva na próxima etapa.')));
        if (!choices.length) panel.append(empty('Nenhum banco disponível.', 'O administrador geral precisa liberar um provedor de pagamento para esta empresa.', 'card', isSuper() ? button('Configurar cliente', () => openTenant(tenant), 'secondary') : null));
        else {
          const next = button('Continuar', () => { flow.step = 2; renderPage(); }, 'primary', { disabled: !flow.provider });
          const grid = node('div', { class: 'bank-choice-grid', role: 'group', 'aria-label': 'Banco para recebimentos' });
          for (const provider of choices) {
            const input = node('input', { type: 'radio', name: 'payment-provider', value: provider.id, checked: provider.id === flow.provider });
            const option = node('label', { class: 'bank-option' + (input.checked ? ' selected' : '') }, input, node('span', { class: 'bank-emblem', 'aria-hidden': 'true' }, provider.initial), node('span', { class: 'bank-option-copy' }, node('strong', {}, provider.name), node('span', {}, provider.description || 'Receba pela conta da empresa.')));
            input.addEventListener('change', () => { flow.provider = provider.id; flow.accountType = ''; next.disabled = false; for (const item of grid.querySelectorAll('.bank-option')) item.classList.toggle('selected', !!item.querySelector('input')?.checked); }); grid.append(option);
          }
          panel.append(grid, node('div', { class: 'bank-actions' }, tenant.paymentProvider ? button('Manter banco atual', () => { state.paymentWizard = null; renderPage(); }) : null, next));
        }
      } else if (flow.step === 2) panel.append(paymentAccountStep(tenant, flow));
      else panel.append(paymentConnectionStep(tenant, flow));
      output.append(panel);
    } else if (tenant.paymentProvider) output.append(paymentBankSummary(tenant, current));
    output.append(node('div', { class: 'readiness' }, node('div', {}, node('h3', {}, tenant.salesEnabled ? 'Vendas liberadas.' : 'Vendas ainda bloqueadas.'), node('p', {}, tenant.salesEnabled ? 'A autorização pertence ao banco e às verificações vigentes desta empresa.' : 'Verificar a conexão é o primeiro passo. O fluxo de cobrança e confirmação também precisa estar implementado e homologado.')), button('Verificar liberação de vendas', () => enableSales(tenant.id), 'secondary', { disabled: !!tenant.salesEnabled || !tenant.paymentProvider })));
    return output;
  }
  function paymentAccountStep(tenant, flow) {
    const provider = providerDefinition('payments', flow.provider), onboarding = provider?.onboarding || {};
    const output = node('div', {}, node('div', { class: 'bank-step-heading' }, node('h3', {}, 'Como deseja usar o ' + provider.name + '?'), node('p', {}, 'Você pode abrir uma conta no site oficial ou vincular uma conta que já utiliza.')));
    const group = node('div', { class: 'bank-account-grid', role: 'group', 'aria-label': 'Situação da conta bancária' });
    for (const [value, label, description, glyph] of [['new', 'Quero abrir uma conta', 'Veja as orientações e abra no ambiente oficial do banco.', 'plus'], ['existing', 'Já tenho uma conta', 'Vincule suas credenciais de integração.', 'check']]) {
      const input = node('input', { type: 'radio', name: 'payment-account-type', value, checked: flow.accountType === value });
      input.addEventListener('change', () => { flow.accountType = value; renderPage(); });
      group.append(node('label', { class: 'account-option' + (input.checked ? ' selected' : '') }, input, node('span', { class: 'account-option-icon' }, icon(glyph)), node('span', {}, node('strong', {}, label), node('small', {}, description))));
    }
    output.append(group);
    if (flow.accountType === 'new') output.append(node('div', { class: 'bank-account-guide' }, node('h3', {}, 'Abra sua conta no ambiente oficial.'), bankSteps(onboarding.newAccountSteps, ['Abra o cadastro oficial do banco.', 'Conclua a análise e habilite os produtos necessários.', 'Depois de aprovada, gere as credenciais de integração da conta.']), node('div', { class: 'bank-guide-links' }, officialLink('Abrir cadastro no ' + provider.name, onboarding.signupUrl)), node('p', { class: 'field-note' }, 'A PirIA não abre nem aprova a conta por este formulário. O cadastro e a análise acontecem diretamente com o fornecedor.')));
    else if (flow.accountType === 'existing') output.append(node('div', { class: 'bank-account-guide' }, node('h3', {}, 'Prepare o acesso de integração.'), bankSteps(onboarding.existingAccountSteps, ['Entre no ambiente oficial da sua conta.', 'Confirme que a integração desejada está habilitada.', 'Tenha em mãos as credenciais de API do ambiente escolhido.']), node('div', { class: 'bank-guide-links' }, officialLink('Como obter as credenciais', onboarding.credentialGuideUrl)), node('p', { class: 'field-note' }, 'Use somente credenciais de API. A PirIA não solicita a senha do internet banking.')));
    const error = feedback(), next = button(flow.accountType === 'new' ? 'Já abri minha conta, quero conectar' : 'Vincular esta conta', event => {
      const changesBank = tenant.paymentProvider && tenant.paymentProvider !== flow.provider;
      if (changesBank) confirmBankChange(tenant, flow); else savePaymentSelection(tenant, flow, error, event.currentTarget, false);
    }, 'primary', { disabled: !flow.accountType });
    output.append(error, node('div', { class: 'bank-actions' }, button('Voltar', () => { flow.step = 1; renderPage(); }), next));
    return output;
  }
  async function savePaymentSelection(tenant, flow, errorElement, control, confirmChange) {
    if (control.disabled) return; control.disabled = true; errorElement.hidden = true;
    try { await api('/tenants/' + ids(tenant.id) + '/payments/provider', { method: 'POST', data: { provider: flow.provider, accountType: flow.accountType, ...(confirmChange ? { confirmChange: true } : {}) } }); flow.step = 3; state.paymentWizard = flow; if ($('editor-dialog').open) closeDialog(); await refreshSession(); await renderPage(); toast('Banco selecionado. Agora conecte as credenciais da empresa.'); }
    catch (error) { errorElement.textContent = error.message; errorElement.hidden = false; }
    finally { control.disabled = false; }
  }
  function confirmBankChange(tenant, flow) {
    const oldName = providerDefinition('payments', tenant.paymentProvider)?.name || providers[tenant.paymentProvider]?.name || tenant.paymentProvider;
    const newName = providerDefinition('payments', flow.provider)?.name || flow.provider;
    const error = feedback();
    const confirm = button('Confirmar troca para ' + newName, event => savePaymentSelection(tenant, flow, error, event.currentTarget, true), 'primary');
    openDialog('Trocar o banco desta empresa?', node('div', { class: 'stack' }, node('div', { class: 'bank-change-summary' }, node('div', {}, node('span', {}, 'Banco atual'), node('strong', {}, oldName)), node('span', { class: 'bank-change-arrow', 'aria-hidden': 'true' }, '→'), node('div', {}, node('span', {}, 'Novo banco'), node('strong', {}, newName))), node('p', { class: 'bank-change-copy' }, 'As credenciais anteriores são preservadas. A troca exige configurar e testar novamente o banco escolhido antes da liberação de novas vendas.'), error, node('div', { class: 'dialog-actions' }, button('Cancelar troca', closeDialog), confirm)), 'CONFIRME A ALTERAÇÃO');
  }
  function paymentBankSummary(tenant, provider) {
    const saved = savedIntegration('payments', tenant.paymentProvider), accountType = state.tenantState?.paymentOnboarding?.accountType;
    const available = provider?.released === true && paymentOptions(tenant).some(item => item.id === tenant.paymentProvider);
    return node('section', { class: 'card bank-current' }, node('div', { class: 'card-heading' }, node('div', { class: 'bank-current-brand' }, node('span', { class: 'bank-emblem', 'aria-hidden': 'true' }, provider?.initial || 'B'), node('div', {}, node('p', { class: 'eyebrow' }, 'BANCO SELECIONADO'), node('h2', {}, provider?.name || providers[tenant.paymentProvider]?.name || tenant.paymentProvider))), integrationStatus(saved)),
      node('div', { class: 'bank-current-details' }, node('div', {}, node('span', {}, 'Caminho escolhido'), node('strong', {}, accountType === 'new' ? 'Nova conta · cadastro externo' : accountType === 'existing' ? 'Vincular conta existente' : 'Aguardando seleção')), node('div', {}, node('span', {}, 'Ambiente da conexão'), node('strong', {}, saved?.environment === 'production' ? 'Produção' : saved ? 'Sandbox' : 'Não configurado')), node('div', {}, node('span', {}, 'Recebimentos'), node('strong', {}, tenant.salesEnabled ? 'Liberados' : 'Bloqueados'))),
      !available ? node('p', { class: 'form-error' }, 'Este banco não está disponível para novas configurações. Consulte o administrador geral antes de alterar a conexão.') : null,
      saved?.lastTest?.error?.message ? node('p', { class: 'form-error integration-issue' }, saved.lastTest.error.message) : null,
      node('div', { class: 'bank-actions' }, button('Trocar banco', () => startPaymentWizard(tenant, 1), 'secondary'), button(saved ? 'Atualizar credenciais' : 'Conectar minha conta', () => startPaymentWizard(tenant, accountType ? 3 : 2), 'secondary', { disabled: !available }), button('Testar conexão', event => testIntegration(tenant.id, 'payments', tenant.paymentProvider, event.currentTarget), 'primary', { disabled: !saved || !available })));
  }
  function paymentConnectionStep(tenant, flow) {
    const provider = providerDefinition('payments', flow.provider), saved = savedIntegration('payments', flow.provider);
    const output = node('div', {}, node('div', { class: 'bank-step-heading' }, node('h3', {}, 'Conecte sua conta ' + provider.name + '.'), node('p', {}, 'Cadastre as credenciais e verifique a conexão. O banco selecionado será o único utilizado em novas vendas.')),
      node('div', { class: 'bank-connection-context' }, tag(provider.name), tag(flow.accountType === 'new' ? 'Nova conta · cadastro externo' : 'Conta existente'), integrationStatus(saved)),
      node('div', { class: 'bank-guide-links' }, officialLink('Orientações de integração', provider.onboarding?.credentialGuideUrl)));
    if (!provider.fields?.length) return node('div', {}, output, node('div', { class: 'notice' }, 'O formato das credenciais deste provedor ainda depende de documentação e liberação.'), button('Voltar', () => { flow.step = 2; renderPage(); }));
    const environments = Array.isArray(provider.environments) ? provider.environments.filter(value => ['sandbox', 'production'].includes(value)) : [];
    const environmentOptions = environments.map(value => [value, value === 'production' ? 'Produção' : 'Sandbox · testes']);
    const environment = select(environments.length === 1 ? environmentOptions : [['', 'Selecione o ambiente'], ...environmentOptions], saved?.environment && environments.includes(saved.environment) ? saved.environment : environments.length === 1 ? environments[0] : ''); environment.required = true;
    const controls = {}, grid = node('div', { class: 'bank-credential-grid' });
    for (const [key, label, type, required] of provider.fields) {
      const multiline = type === 'textarea';
      const input = multiline ? node('textarea', { required: required !== false, rows: 5, maxLength: 20000, class: 'credential-area', autocomplete: 'off', spellcheck: false, placeholder: label }) : node('input', { required: required !== false && type !== 'optional', type: 'password', maxLength: 4000, autocomplete: 'new-password', placeholder: label });
      controls[key] = input; grid.append(node('div', { class: multiline ? 'span-two' : '' }, field(label, input, required === false || type === 'optional' ? 'Opcional, conforme a configuração da conta.' : null)));
    }
    const error = feedback();
    const form = node('form', { class: 'stack' }, node('div', { class: 'credential-note' }, 'Informe somente os dados de API da sua empresa. As credenciais são protegidas no servidor e não são exibidas novamente. Atualizar o conjunto exige um novo teste.'), field('Ambiente da conexão', environment), grid, error,
      node('div', { class: 'bank-actions' }, button('Voltar', () => { flow.step = 2; renderPage(); }), node('button', { type: 'submit', class: 'button primary' }, saved ? 'Atualizar credenciais' : 'Salvar credenciais')));
    form.addEventListener('submit', event => { event.preventDefault(); submitAction(form, error, async () => { const secret = Object.fromEntries(Object.entries(controls).map(([key, control]) => [key, control.value.trim()])); try { await api('/tenants/' + ids(tenant.id) + '/integrations/payments/' + ids(flow.provider), { method: 'PUT', data: { environment: environment.value, credentials: secret } }); for (const control of Object.values(controls)) control.value = ''; state.paymentWizard = null; await renderPage(); toast('Credenciais salvas. Faça o teste de conexão antes de prosseguir.'); } finally { for (const key of Object.keys(secret)) delete secret[key]; } }); });
    output.append(form);
    if (saved) output.append(node('div', { class: 'bank-test-strip' }, node('div', {}, node('strong', {}, 'Verifique o acesso ao banco.'), node('p', {}, 'O teste de conexão não cria cobrança nem comprova que as vendas estejam homologadas.')), button('Testar conexão', event => testIntegration(tenant.id, 'payments', flow.provider, event.currentTarget), 'secondary')));
    return output;
  }
  function modulePage() { return empty('Escolha uma área do menu.', 'Selecione o estabelecimento e abra uma das áreas disponíveis para o seu perfil.', 'clients'); }
  function field(label, control, note) { return node('label', {}, label, control, note ? node('span', { class: 'field-note' }, note) : null); }
  function select(options, selected) { const el = node('select', {}); for (const [value, name] of options) el.append(node('option', { value }, name)); el.value = selected; return el; }
  function checkbox(label, checked = false, disabled = false) { const input = node('input', { type: 'checkbox', checked, disabled }); return { input, label: node('label', { class: 'checkbox-label module-checkbox' }, input, label) }; }
  function openDialog(title, body, eyebrow = 'GESTÃO DA PLATAFORMA') { $('dialog-title').textContent = title; $('dialog-eyebrow').textContent = eyebrow; $('dialog-body').replaceChildren(body); $('editor-dialog').showModal(); }
  function closeDialog() { $('editor-dialog').close(); $('dialog-body').replaceChildren(); }
  function feedback() { return node('p', { class: 'form-error', role: 'alert', hidden: true }); }
  async function submitAction(form, errorElement, action) {
    const submit = form.querySelector('button[type="submit"]'); if (submit?.disabled) return;
    errorElement.hidden = true; if (submit) submit.disabled = true;
    try { await action(); } catch (error) { errorElement.textContent = error.message; errorElement.hidden = false; } finally { if (submit) submit.disabled = false; }
  }
  function formActions(label) { return node('div', { class: 'dialog-actions' }, button('Cancelar', closeDialog), node('button', { class: 'button primary', type: 'submit' }, label)); }
  function guidedForm(steps, submitLabel, action, initialStep = 0) {
    let current = 0;
    const error = feedback(), progress = node('ol', { class: 'client-wizard-progress' + (steps.length > 3 ? ' four-steps' : ''), 'aria-label': 'Etapas do formulário' });
    const form = node('form', { class: 'stack client-wizard', noValidate: true });
    const previous = button('Voltar', () => show(current - 1));
    const next = button('Continuar', () => { if (validStep(current)) show(current + 1); }, 'primary');
    const save = node('button', { type: 'submit', class: 'button primary' }, submitLabel);
    const validStep = index => {
      const invalid = [...steps[index].panel.querySelectorAll('input,select,textarea')].find(control => !control.disabled && !control.checkValidity());
      if (!invalid) return true;
      show(index, false); invalid.reportValidity(); return false;
    };
    function show(index, focus = true) {
      current = Math.max(0, Math.min(index, steps.length - 1)); error.hidden = true;
      steps.forEach((step, i) => { step.panel.hidden = i !== current; });
      progress.replaceChildren(...steps.map((step, i) => node('li', { class: i === current ? 'current' : i < current ? 'complete' : '', ...(i === current ? { 'aria-current': 'step' } : {}) }, node('span', {}, i < current ? icon('check') : i + 1), node('strong', {}, step.label))));
      previous.hidden = current === 0; next.hidden = current === steps.length - 1; save.hidden = current !== steps.length - 1;
      $('editor-dialog').scrollTop = 0;
      if (focus) steps[current].panel.querySelector('input:not(:disabled),select:not(:disabled),textarea:not(:disabled)')?.focus();
    }
    form.append(progress, ...steps.map(step => { step.panel.classList.add('client-wizard-panel'); return step.panel; }), error, node('div', { class: 'client-wizard-actions' }, button('Cancelar', closeDialog), node('div', {}, previous, next, save)));
    form.addEventListener('submit', event => {
      event.preventDefault();
      if (current < steps.length - 1) { if (validStep(current)) show(current + 1); return; }
      if (!steps.every((step, i) => validStep(i))) return;
      submitAction(form, error, action);
    });
    show(initialStep, false); return form;
  }
  async function openTenant(existing) {
    if (!isSuper()) return;
    if (existing && (!Array.isArray(existing.paymentProviders) || !Array.isArray(existing.pmsProviders))) {
      try { const data = await api('/tenants/' + ids(existing.id) + '/state'); existing = data.tenant; }
      catch (error) { showError(error); return; }
    }
    const name = node('input', { required: true, maxLength: 120, value: existing?.name || '', placeholder: 'Nome da empresa' });
    const mode = select(tenantModes, existing?.mode || 'atendimento');
    const status = select([['active', 'Ativo'], ['suspended', 'Suspenso']], existing?.status || 'active');
    const moduleInputs = {}, paymentInputs = {}, pmsInputs = {};
    const moduleGrid = node('div', { class: 'checkbox-grid' });
    for (const [key, label] of Object.entries(modules)) { const core = coreModules.includes(key); const box = checkbox(label, existing ? !!existing.modules?.[key] : core, core); if (core) box.label.append(node('span', { class: 'core-label' }, 'Base')); moduleInputs[key] = box.input; moduleGrid.append(box.label); }
    const paymentGrid = node('div', { class: 'checkbox-grid' }), pmsGrid = node('div', { class: 'checkbox-grid' });
    const possibleProviders = [...catalog('payments').filter(provider => provider.released === true).map(provider => ({ ...provider, kind: 'payments' })), ...catalog('pms').map(provider => ({ ...provider, kind: 'pms' }))];
    for (const provider of possibleProviders) { const key = provider.id, payment = provider.kind === 'payments'; const checked = (payment ? existing?.paymentProviders : existing?.pmsProviders)?.includes(key); const box = checkbox(provider.label || providers[key]?.name || key, !!checked); (payment ? paymentInputs : pmsInputs)[key] = box.input; (payment ? paymentGrid : pmsGrid).append(box.label); }
    if (!Object.keys(paymentInputs).length) paymentGrid.append(node('p', { class: 'field-note' }, 'Não há bancos liberados no catálogo da plataforma.'));
    function syncProviders() {
      for (const input of Object.values(paymentInputs)) { input.disabled = !moduleInputs.checkout.checked; if (input.disabled) input.checked = false; }
      let visibleProviders = 0;
      for (const [id, input] of Object.entries(pmsInputs)) {
        const provider = possibleProviders.find(item => item.kind === 'pms' && item.id === id);
        const supported = providerSupportsMode(provider, mode.value);
        input.closest('label').hidden = !supported; if (supported) visibleProviders++;
        input.disabled = !supported || !moduleInputs.reservas.checked || mode.value === 'hospedagem' && !moduleInputs.propriedades.checked;
        if (input.disabled) input.checked = false;
      }
      pmsEmpty.hidden = visibleProviders > 0;
    }
    const pmsEmpty = node('p', { class: 'field-note' }, 'Ainda não há conector de reservas preparado para este perfil. O atendimento e o perfil da empresa podem ser usados conforme os módulos liberados.'); pmsGrid.append(pmsEmpty);
    moduleInputs.propriedades.addEventListener('change', () => { if (mode.value === 'hospedagem' && !moduleInputs.propriedades.checked) { moduleInputs.reservas.checked = false; moduleInputs.checkout.checked = false; } syncProviders(); });
    moduleInputs.reservas.addEventListener('change', () => { if (mode.value === 'hospedagem') { if (moduleInputs.reservas.checked) moduleInputs.propriedades.checked = true; else moduleInputs.checkout.checked = false; } syncProviders(); });
    moduleInputs.checkout.addEventListener('change', () => { if (moduleInputs.checkout.checked && mode.value === 'hospedagem') { moduleInputs.propriedades.checked = true; moduleInputs.reservas.checked = true; } syncProviders(); });
    mode.addEventListener('change', () => { const reservations = ['hospedagem', 'experiencias'].includes(mode.value); moduleInputs.propriedades.checked = mode.value === 'hospedagem'; moduleInputs.reservas.checked = reservations; if (!reservations) { moduleInputs.checkout.checked = false; for (const input of [...Object.values(paymentInputs), ...Object.values(pmsInputs)]) input.checked = false; } syncProviders(); });
    syncProviders();
    const identity = node('div', { class: 'stack' }, field('Nome do cliente', name), field('Perfil da operação', mode), field('Status do cliente', status));
    const permissions = node('fieldset', { class: 'form-section' }, node('legend', {}, 'Módulos liberados'), node('p', {}, 'Escolha o que a empresa poderá usar. Reservas e checkout dependem dos conectores disponíveis.'), moduleGrid);
    const connections = node('div', { class: 'stack' }, node('fieldset', { class: 'form-section' }, node('legend', {}, 'Recebimentos da empresa'), node('p', {}, 'Bancos disponíveis para as vendas do estabelecimento. A mensalidade do Piritur é gerenciada em Financeiro.'), paymentGrid), node('fieldset', { class: 'form-section' }, node('legend', {}, 'Sistemas de reserva permitidos'), node('p', {}, 'As opções seguem o perfil da operação. Habilite reservas para escolher; a liberação não substitui a homologação.'), pmsGrid));
    const form = guidedForm([{ label: 'Empresa', panel: identity }, { label: 'Módulos', panel: permissions }, { label: 'Conexões', panel: connections }], existing ? 'Salvar configurações' : 'Criar cliente', async () => {
      const data = { name: name.value.trim(), mode: mode.value, status: status.value, modules: Object.fromEntries(Object.entries(moduleInputs).map(([key, input]) => [key, input.checked])), paymentProviders: Object.keys(paymentInputs).filter(key => paymentInputs[key].checked), pmsProviders: Object.keys(pmsInputs).filter(key => pmsInputs[key].checked) };
      await api(existing ? '/admin/tenants/' + ids(existing.id) : '/admin/tenants', { method: existing ? 'PATCH' : 'POST', data });
      closeDialog(); await refreshSession(); await renderPage(); toast(existing ? 'Configurações do cliente atualizadas.' : 'Cliente criado. Configure os acessos e integrações.');
    }); openDialog(existing ? 'Configurar cliente' : 'Adicionar cliente', form);
  }
  function openUser(existing) {
    if (!isSuper()) return;
    const uid = node('input', { required: true, maxLength: 128, value: existing?.uid || '', readOnly: !!existing, placeholder: 'UID da conta no Firebase' });
    const email = node('input', { type: 'email', required: true, maxLength: 254, value: existing?.email || '', placeholder: 'pessoa@empresa.com.br' });
    const status = select([['active', 'Ativo'], ['suspended', 'Suspenso']], existing?.status || 'active');
    const members = {}, memberList = node('div', {});
    for (const tenant of state.tenants) { members[tenant.id] = select([['', 'Sem acesso'], ['admin', 'Administrador'], ['operator', 'Operador']], existing?.memberships?.[tenant.id] || ''); memberList.append(node('label', { class: 'form-member-row' }, node('span', {}, tenant.name), members[tenant.id])); }
    const error = feedback();
    const form = node('form', { class: 'stack' }, node('div', { class: 'credential-note' }, 'Use o UID de uma conta existente no Firebase Authentication. Os acessos são liberados aqui, sem cadastrar ou exibir senhas. O administrador geral é definido na configuração segura do servidor.'), field('UID do Firebase', uid), field('E-mail da conta', email), field('Status', status), node('fieldset', { class: 'form-section' }, node('legend', {}, 'Acesso por cliente'), node('p', {}, 'Administradores gerenciam a empresa; operadores acessam o atendimento autorizado. O papel de administrador geral não é atribuído por este formulário.'), state.tenants.length ? memberList : node('p', { class: 'field-note' }, 'Cadastre um cliente para vincular a equipe.')), error, formActions('Salvar acesso'));
    form.addEventListener('submit', event => { event.preventDefault(); submitAction(form, error, async () => { await api('/admin/users/' + ids(uid.value.trim()), { method: 'PUT', data: { email: email.value.trim(), status: status.value, memberships: Object.fromEntries(Object.entries(members).filter(([, control]) => control.value).map(([key, control]) => [key, control.value])) } }); closeDialog(); await refreshSession(); await renderPage(); toast('Acesso do usuário atualizado.'); }); });
    openDialog(existing ? 'Editar acesso' : 'Vincular usuário', form);
  }
  function openCredentials(tenantId, providerId, saved, catalogProvider) {
    const provider = catalogProvider || providers[providerId]; if (!provider?.fields || !canManageTenant()) return;
    const environments = Array.isArray(provider.environments) && provider.environments.length ? provider.environments : ['sandbox', 'production'];
    const environment = select(environments.map(value => [value, value === 'production' ? 'Produção' : 'Sandbox · testes']), environments.includes(saved?.environment) ? saved.environment : environments[0]);
    const fields = {};
    const credentials = node('div', { class: 'stack' });
    for (const [key, label, type, required] of provider.fields) {
      fields[key] = type === 'textarea' ? node('textarea', { required: required !== false, rows: 5, maxLength: 20000, class: 'credential-area', autocomplete: 'off', spellcheck: false, placeholder: label }) : node('input', { required: required !== false && type !== 'optional', type: 'password', maxLength: 4000, autocomplete: 'new-password', placeholder: label });
      credentials.append(field(label, fields[key]));
    }
    const error = feedback();
    const form = node('form', { class: 'stack' }, node('div', { class: 'credential-note' }, 'As credenciais pertencem somente a este cliente. Elas são enviadas ao servidor para armazenamento protegido e nunca são exibidas novamente. Uma atualização exige informar o conjunto completo e refazer as verificações.'), field('Ambiente da integração', environment), credentials, node('p', { class: 'field-note' }, 'Salvar não ativa o conector nem autoriza cobranças. A integração continua bloqueada até os testes e a homologação.'), error, formActions('Salvar credenciais'));
    form.addEventListener('submit', event => { event.preventDefault(); submitAction(form, error, async () => { const secret = Object.fromEntries(Object.entries(fields).map(([key, control]) => [key, control.value.trim()])); try { await api('/tenants/' + ids(tenantId) + '/integrations/' + ids(provider.kind, providerId), { method: 'PUT', data: { environment: environment.value, credentials: secret } }); for (const control of Object.values(fields)) control.value = ''; closeDialog(); await renderPage(); toast('Credenciais salvas. A integração aguarda verificação.'); } finally { for (const key of Object.keys(secret)) delete secret[key]; } }); });
    openDialog('Configurar ' + provider.name, form, 'INTEGRAÇÃO DO CLIENTE');
  }
  async function testIntegration(tenantId, kind, providerId, control) {
    control.disabled = true; hideError();
    try { const result = await api('/tenants/' + ids(tenantId) + '/integrations/' + ids(kind, providerId) + '/test', { method: 'POST', data: {} }); await renderPage(); if (result.integration?.status === 'failed') { const message = result.integration?.lastTest?.error?.message || 'A integração não passou na verificação. As vendas continuam bloqueadas.'; showError(new Error(message)); toast(message, true); } else toast('Verificação concluída. Consulte o estado da integração.'); }
    catch (error) { showError(error); toast(error.message, true); }
    finally { control.disabled = false; }
  }
  async function enableSales(tenantId) {
    hideError();
    try { await api('/tenants/' + ids(tenantId) + '/sales/enable', { method: 'POST', data: {} }); await refreshSession(); await renderPage(); toast('Liberação de vendas verificada pelo servidor.'); }
    catch (error) { showError(error); }
  }
  $('login-form').addEventListener('submit', async event => {
    event.preventDefault(); const submit = $('login-form').querySelector('button[type="submit"]'); submit.disabled = true; $('login-error').hidden = true;
    try { await api('/auth/login', { method: 'POST', data: { email: $('login-email').value.trim(), password: $('login-password').value }, allowUnauthorized: true }); $('login-password').value = ''; if (await refreshSession()) navigate(isSuper() ? 'overview' : 'atendimento'); }
    catch (error) { $('login-error').textContent = error.message; $('login-error').hidden = false; }
    finally { submit.disabled = false; }
  });
  $('demo-login').addEventListener('click', async () => { const control = $('demo-login'); control.disabled = true; $('login-error').hidden = true; try { await api('/auth/demo', { method: 'POST', data: {} }); if (await refreshSession()) navigate('overview'); } catch (error) { $('login-error').textContent = error.message; $('login-error').hidden = false; } finally { control.disabled = false; } });
  $('password-toggle').append(icon('eye'));
  $('password-toggle').addEventListener('click', () => { const shown = $('login-password').type === 'password'; $('login-password').type = shown ? 'text' : 'password'; $('password-toggle').setAttribute('aria-label', shown ? 'Ocultar senha' : 'Mostrar senha'); $('password-toggle').setAttribute('aria-pressed', String(shown)); $('password-toggle').replaceChildren(icon(shown ? 'eyeOff' : 'eye')); });
  $('logout').append(icon('logout'));
  $('logout').addEventListener('click', async () => { try { await api('/auth/logout', { method: 'POST', data: {} }); showLogin(); await refreshSession(); } catch (error) { showError(error); } });
  $('menu-toggle').append(icon('menu'));
  $('menu-toggle').addEventListener('click', () => { const opened = document.body.classList.toggle('sidebar-open'); $('menu-toggle').setAttribute('aria-expanded', String(opened)); $('nav-shade').hidden = !opened; });
  $('nav-shade').addEventListener('click', () => { document.body.classList.remove('sidebar-open'); $('menu-toggle').setAttribute('aria-expanded', 'false'); $('nav-shade').hidden = true; });
  $('tenant-select').addEventListener('change', () => { state.selected = $('tenant-select').value; state.tenantState = null; state.paymentWizard = null; if (isSuper() && ['overview', 'financeiro', 'relatorios', 'clientes', 'crm', 'cidade', 'usuarios'].includes(state.page)) { navigate(state.page); return; } navigate(state.selected ? (selectedTenant()?.status === 'suspended' && !isSuper() && canManageTenant() ? 'assinatura' : ['integracoes', 'checkout', 'perfil', 'assinatura'].includes(state.page) ? state.page : 'atendimento') : 'overview'); });
  $('dialog-close').addEventListener('click', closeDialog);
  $('editor-dialog').addEventListener('close', () => $('dialog-body').replaceChildren());
  $('dismiss-error').addEventListener('click', hideError);
  $('retry-page').addEventListener('click', renderPage);
  for (const image of document.querySelectorAll('img[data-decoration]')) image.addEventListener('error', () => { image.hidden = true; }, { once: true });
  refreshSession().then(authenticated => { if (authenticated) navigate(isSuper() ? 'overview' : 'atendimento'); }).catch(error => { showLogin(); $('login-error').textContent = error.message; $('login-error').hidden = false; });
})();
