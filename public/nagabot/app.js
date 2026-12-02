(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const apiRoot = '/api/nagabot';
  const state = { session: null, tenants: [], selected: '', page: 'overview', ticket: 0, tenantState: null, users: [] };
  const modules = { atendimento: 'Atendimento', whatsapp: 'WhatsApp', ia: 'Inteligência artificial', leads: 'Leads', relatorios: 'Relatórios', propriedades: 'Propriedades', reservas: 'Reservas', checkout: 'Checkout' };
  const coreModules = ['atendimento', 'whatsapp', 'ia', 'leads', 'relatorios'];
  const providers = {
    asaas: { name: 'Asaas', initial: 'A', kind: 'payments', description: 'Pix e cartão pelo provedor selecionado pelo cliente.', fields: [['apiKey', 'Chave da API']] },
    itau: { name: 'Itaú', initial: 'I', kind: 'payments', description: 'Pix com credenciais e certificado próprios da empresa.', fields: [['clientId', 'Client ID'], ['clientSecret', 'Client secret'], ['pixKey', 'Chave Pix'], ['certificatePem', 'Certificado PEM', 'textarea'], ['privateKeyPem', 'Chave privada PEM', 'textarea']] },
    ipag: { name: 'iPag', initial: 'i', kind: 'payments', description: 'Integração sujeita à documentação e habilitação da conta.' },
    hospedin: { name: 'Hospedin', initial: 'H', kind: 'pms', description: 'Disponibilidade, tarifas e reservas conforme as permissões da conta.' },
    artax: { name: 'Artax', initial: 'Ar', kind: 'pms', description: 'Consulta de hospedagem e registro de reserva após confirmação.', fields: [['apiKey', 'Chave da API'], ['publicKey', 'Chave pública', 'optional']] },
    to_de_ferias: { name: 'Tô de Férias', initial: 'Tf', kind: 'pms', description: 'Aguardando documentação e liberação de integração do fornecedor.' },
    hsystem: { name: 'HSystem', initial: 'Hs', kind: 'pms', description: 'Aguardando documentação e liberação de integração do fornecedor.' }
  };
  const navItems = {
    overview: ['Visão geral', 'overview'], clientes: ['Clientes', 'clients'], usuarios: ['Usuários', 'users'], integracoes: ['Integrações', 'plug'],
    atendimento: ['Atendimento', 'chat'], leads: ['Leads', 'contacts'], ia: ['Inteligência artificial', 'brain'], whatsapp: ['WhatsApp', 'phone'], propriedades: ['Propriedades', 'home'], reservas: ['Reservas', 'calendar'], checkout: ['Checkout', 'card'], relatorios: ['Relatórios', 'chart']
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
    if (!generatedIcons.has(name)) return vectorIcon(name);
    const image = document.createElement('img');
    image.className = 'icon nav-art'; image.src = '/assets/icons/' + name + '.webp'; image.alt = ''; image.setAttribute('aria-hidden', 'true'); image.decoding = 'async'; image.width = 40; image.height = 40;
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
    try { response = await fetch(apiRoot + path, { method, credentials: 'same-origin', redirect: 'error', headers: { Accept: 'application/json', ...(data !== undefined ? { 'Content-Type': 'application/json' } : {}) }, ...(data !== undefined ? { body: JSON.stringify(data) } : {}), signal: AbortSignal.timeout(25000) }); }
    catch { throw new Error('Não foi possível conectar à central. Confira a conexão e tente novamente.'); }
    let value; try { value = await response.json(); } catch { throw new Error('A central não retornou uma resposta válida. Tente novamente.'); }
    if (!response.ok) {
      if (response.status === 401 && !allowUnauthorized) showLogin();
      const error = new Error(typeof value?.error === 'string' ? value.error : 'Não foi possível concluir esta operação.'); error.status = response.status; error.code = value?.code; throw error;
    }
    return value;
  }
  function showLogin() { state.session = null; if ($('editor-dialog').open) closeDialog(); $('app-view').hidden = true; $('login-view').hidden = false; $('initial-loading').hidden = true; document.body.classList.remove('sidebar-open'); }
  async function refreshSession() {
    const session = await api('/session', { allowUnauthorized: true });
    $('demo-entry').hidden = !session.demo;
    if (!session.authenticated) { showLogin(); return false; }
    state.session = session; state.tenants = Array.isArray(session.tenants) ? session.tenants : [];
    if (state.selected && !selectedTenant()) state.selected = '';
    if (!isSuper() && !state.selected) state.selected = state.tenants[0]?.id || '';
    $('initial-loading').hidden = true; $('login-view').hidden = true; $('app-view').hidden = false; $('demo-banner').hidden = !session.demo;
    const email = session.user?.email || 'Equipe Nagabot'; $('user-label').textContent = email; $('user-label').title = email; $('user-avatar').textContent = email.slice(0, 1).toUpperCase(); $('user-role').textContent = isSuper() ? 'Administrador geral' : 'Equipe do cliente';
    renderChrome(); return true;
  }
  function renderChrome() {
    const tenant = selectedTenant(); $('sidebar-context').textContent = tenant?.name || 'Gestão da plataforma'; $('scope-label').textContent = tenant ? 'ESPAÇO DO CLIENTE' : 'GESTÃO DA PLATAFORMA';
    const picker = $('tenant-select'); picker.replaceChildren();
    if (isSuper()) picker.append(node('option', { value: '' }, 'Todos os clientes'));
    for (const t of state.tenants) picker.append(node('option', { value: t.id }, t.name + (t.status === 'suspended' ? ' · suspenso' : '')));
    if (!isSuper() && !state.tenants.length) picker.append(node('option', { value: '' }, 'Sem espaço liberado'));
    picker.value = state.selected;
    const nav = $('navigation'); nav.replaceChildren();
    function group(label, pages) {
      const block = node('div', { class: 'nav-group' }, node('p', { class: 'nav-label' }, label));
      for (const page of pages) { const [name, glyph] = navItems[page]; block.append(node('button', { class: 'nav-button' + (state.page === page ? ' active' : ''), type: 'button', onClick: () => navigate(page), ...(state.page === page ? { 'aria-current': 'page' } : {}) }, icon(glyph), node('span', {}, name))); }
      nav.append(block);
    }
    if (isSuper()) group('Administração', ['overview', 'clientes', 'usuarios', 'integracoes']);
    if (tenant) {
      group('O dia a dia', ['atendimento', 'leads', 'ia', 'whatsapp'].filter(key => tenant.modules?.[key]));
      const business = ['propriedades', 'reservas', 'checkout', 'relatorios'].filter(key => tenant.modules?.[key]); if (business.length) group('Gestão do cliente', business);
      if (!isSuper() && canManageTenant()) group('Configurações', ['integracoes']);
    }
    $('breadcrumb').textContent = navItems[state.page]?.[0] || 'Visão geral';
  }
  function navigate(page) { state.page = page; document.body.classList.remove('sidebar-open'); $('menu-toggle').setAttribute('aria-expanded', 'false'); $('nav-shade').hidden = true; renderChrome(); renderPage(); }
  function heading(eyebrow, title, description, actions = []) { return node('div', { class: 'page-heading' }, node('div', {}, node('p', { class: 'eyebrow' }, eyebrow), node('h1', {}, title), node('p', {}, description)), actions.length ? node('div', { class: 'heading-actions' }, actions) : null); }
  function empty(title, description, glyph, action) { return node('div', { class: 'empty-state' }, node('div', { class: 'empty-icon' }, icon(glyph)), node('h2', {}, title), node('p', {}, description), action || null); }
  function section(title, subtitle = '') { return node('div', { class: 'section-title' }, node('h2', {}, title), subtitle ? node('p', {}, subtitle) : null); }
  function statusTag(status) { return status === 'active' ? tag('Ativo', 'green') : status === 'suspended' ? tag('Suspenso', 'red') : tag('Em preparação'); }
  async function renderPage() {
    const ticket = ++state.ticket; const main = $('page-content'); main.replaceChildren(node('div', { class: 'loading-content', role: 'status' }, node('span', { class: 'loading-dot' }), 'Carregando sua central…')); hideError();
    try {
      let content;
      if (state.page === 'overview') content = overviewPage();
      else if (state.page === 'clientes') { const data = await api('/admin/tenants'); if (ticket !== state.ticket) return; state.tenants = data.tenants || []; renderChrome(); content = clientsPage(); }
      else if (state.page === 'usuarios') { const data = await api('/admin/users'); if (ticket !== state.ticket) return; state.users = data.users || []; content = usersPage(); }
      else if (state.page === 'integracoes') {
        if (state.selected) { state.tenantState = await api('/tenants/' + ids(state.selected) + '/state'); if (ticket !== state.ticket) return; const tenant = state.tenantState.tenant; if (tenant) { const at = state.tenants.findIndex(t => t.id === tenant.id); if (at >= 0) state.tenants[at] = tenant; renderChrome(); } }
        content = integrationsPage();
      } else content = modulePage(state.page);
      if (ticket !== state.ticket || !state.session) return;
      main.replaceChildren(content);
    } catch (error) { if (ticket !== state.ticket || !state.session) return; main.replaceChildren(empty('Não foi possível carregar.', 'A central encontrou uma falha ao consultar os dados. Tente novamente em instantes.', 'clock', button('Tentar novamente', renderPage))); showError(error); }
  }
  function overviewPage() {
    const tenants = state.tenants, active = tenants.filter(t => t.status === 'active').length, checkout = tenants.filter(t => t.modules?.checkout).length;
    const metric = (label, count, note) => node('div', { class: 'metric' }, node('p', {}, label), node('strong', {}, count), node('small', {}, note));
    return node('div', {}, heading('CONTROLE PARA CRESCER, CUIDADO PARA ATENDER', 'Uma central. Muitas possibilidades.', 'Gerencie os clientes e libere a experiência certa para cada operação.', [button('Adicionar cliente', () => openTenant(), 'primary')]),
      node('div', { class: 'metrics' }, metric('Clientes cadastrados', tenants.length, 'Espaços separados por empresa'), metric('Clientes ativos', active, 'Acesso liberado na plataforma'), metric('Módulo de checkout', checkout, 'Liberação de módulo, sem indicar vendas ativas')),
      node('div', { class: 'grid-two' }, node('section', { class: 'card' }, node('div', { class: 'card-heading' }, node('div', {}, node('h2', {}, 'Cada cliente, seu espaço.'), node('p', {}, 'Permissões alinhadas ao que a empresa precisa.')), icon('clients')), node('p', {}, 'Atendimento por WhatsApp para quem precisa conversar. Propriedades, reservas e checkout somente para os clientes que você habilitar.'), button('Gerenciar clientes', () => navigate('clientes'), 'secondary small')),
        node('section', { class: 'card' }, node('div', { class: 'card-heading' }, node('div', {}, node('h2', {}, 'Conectar, verificar, liberar.'), node('p', {}, 'Integrações com etapas claras antes das vendas.')), icon('plug')), node('p', {}, 'Cada empresa usa suas próprias credenciais. Uma chave cadastrada não libera vendas: a integração precisa estar implementada e passar pelas verificações exigidas.'), button('Ver integrações', () => navigate('integracoes'), 'secondary small'))),
      section('Seus clientes', 'Espaços de trabalho'), tenants.length ? node('div', { class: 'grid-three' }, tenants.slice(0, 6).map(t => tenantCard(t))) : empty('Seu próximo cliente começa aqui.', 'Cadastre a empresa e escolha os módulos disponíveis. Você pode começar apenas com atendimento.', 'clients', button('Criar primeiro cliente', () => openTenant(), 'primary')),
      node('div', { class: 'notice spaced' }, node('strong', {}, 'Fundação multiusuário em preparação. '), 'A gestão de clientes e permissões já tem seu espaço. Os conectores de WhatsApp, IA, pagamentos e hospedagem serão ativados após a adaptação e validação de cada integração.'));
  }
  function tenantCard(t) {
    const enabled = Object.entries(modules).filter(([key]) => t.modules?.[key]);
    return node('article', { class: 'card tenant-card' }, node('div', { class: 'tenant-card-top' }, node('span', { class: 'tenant-monogram' }, t.name?.slice(0, 2).toUpperCase() || 'N'), statusTag(t.status)), node('h2', {}, t.name), node('p', { class: 'tenant-mode' }, t.mode === 'hospedagem' ? 'Atendimento e hospedagem' : 'Atendimento ao cliente'), node('div', { class: 'tag-list' }, enabled.map(([, name]) => tag(name))), node('div', { class: 'tenant-card-bottom' }, button('Abrir espaço', () => { state.selected = t.id; navigate('atendimento'); }, 'secondary small'), isSuper() ? node('button', { type: 'button', class: 'text-button', onClick: () => openTenant(t) }, 'Configurar') : null));
  }
  function clientsPage() {
    return node('div', {}, heading('CADA OPERAÇÃO TEM O SEU JEITO', 'Clientes da plataforma.', 'Escolha quem pode acessar e o que cada empresa pode usar.', [button('Adicionar cliente', () => openTenant(), 'primary')]), state.tenants.length ? node('div', { class: 'grid-two' }, state.tenants.map(tenantCard)) : empty('Nenhum cliente cadastrado.', 'Comece com o nome da empresa e os módulos que deseja liberar.', 'clients', button('Adicionar cliente', () => openTenant(), 'primary')));
  }
  function usersPage() {
    const rows = state.users.map(user => node('tr', {}, node('td', {}, node('strong', {}, user.email || 'Usuário sem e-mail'), node('small', {}, user.uid)), node('td', {}, user.platformRole === 'superadmin' ? 'Administrador geral' : 'Equipe do cliente'), node('td', {}, Object.entries(user.memberships || {}).length + ' espaço(s)'), node('td', {}, statusTag(user.status)), node('td', {}, button('Editar acesso', () => openUser(user), 'secondary small'))));
    return node('div', {}, heading('AS PESSOAS POR TRÁS DAS CONVERSAS', 'Acessos bem cuidados.', 'Vincule usuários existentes no Firebase e defina seus espaços de trabalho.', [button('Vincular usuário', () => openUser(), 'primary')]), node('div', { class: 'notice' }, 'As contas de acesso são gerenciadas no Firebase Authentication. Aqui, o administrador geral autoriza o UID e escolhe o papel em cada empresa. Nenhuma senha é cadastrada neste formulário.'), state.users.length ? node('section', { class: 'card' }, node('div', { class: 'table-scroll' }, node('table', {}, node('thead', {}, node('tr', {}, ['Usuário', 'Papel', 'Empresas', 'Status', ''].map(t => node('th', {}, t)))), node('tbody', {}, rows)))) : empty('Ainda não há usuários vinculados.', 'Após criar a conta no Firebase, informe o UID para conceder acesso à plataforma.', 'users', button('Vincular usuário', () => openUser(), 'primary')));
  }
  function integrationList(tenant) {
    const allowed = [...(tenant.paymentProviders || []), ...(tenant.pmsProviders || [])];
    return allowed.filter(id => providers[id]).map(id => {
      let provider = providers[id];
      const catalog = state.tenantState?.providers;
      const spec = catalog?.[provider.kind]?.find(item => item.id === id);
      if (spec) provider = { ...provider, name: spec.label || provider.name, fields: spec.fields?.length ? spec.fields.map(f => [f.name, f.label, f.multiline ? 'textarea' : f.required ? 'required' : 'optional', f.required]) : undefined };
      const saved = (state.tenantState?.integrations || []).find(item => (item.provider === id || item.id === id) && (!item.kind || item.kind === provider.kind));
      return { id, provider, saved };
    });
  }
  function integrationStatus(saved) {
    if (!saved) return tag('Não configurado');
    const status = saved.status || saved.lastTest?.status;
    if (['verified', 'ready', 'passed'].includes(status)) return tag('Verificado', 'green');
    if (['failed', 'error'].includes(status)) return tag('Falha na verificação', 'red');
    if (status === 'not_implemented' || status === 'unavailable') return tag('Conector em preparação', 'amber');
    return tag('Aguardando verificação', 'amber');
  }
  function integrationsPage() {
    const tenant = selectedTenant();
    if (!tenant) return node('div', {}, heading('INTEGRAÇÕES COM CONTROLE', 'Cada empresa, suas conexões.', 'Escolha um cliente no seletor acima para gerenciar seus provedores.'), state.tenants.length ? node('div', { class: 'grid-two' }, state.tenants.map(t => node('section', { class: 'card' }, node('div', { class: 'card-heading' }, node('div', {}, node('h2', {}, t.name), node('p', {}, (t.paymentProviders?.length || 0) + ' provedor(es) de pagamento · ' + (t.pmsProviders?.length || 0) + ' de hospedagem')), statusTag(t.status)), button('Gerenciar integrações', () => { state.selected = t.id; navigate('integracoes'); }, 'secondary small')))) : empty('Primeiro, cadastre um cliente.', 'O administrador libera os provedores permitidos no cadastro de cada empresa.', 'plug', button('Adicionar cliente', () => openTenant(), 'primary')));
    const list = integrationList(tenant);
    const groups = [ ['payments', 'Meios de pagamento', 'Credenciais próprias de cada empresa'], ['pms', 'Sistemas de hospedagem', 'Disponibilidade, tarifas e reservas'] ];
    const output = node('div', {}, heading('CONECTAR COM RESPONSABILIDADE', 'Integrações de ' + tenant.name + '.', 'Somente os provedores liberados pelo administrador aparecem neste espaço.'), node('div', { class: 'notice' }, node('strong', {}, 'Cadastro não significa ativação. '), 'Os conectores desta nova plataforma ainda estão em adaptação. O teste deve validar as permissões necessárias; vendas permanecem bloqueadas até a implementação e homologação do fluxo.'),
      tenant.modules?.checkout ? node('div', { class: 'readiness' }, node('div', {}, node('h3', {}, tenant.salesEnabled ? 'Vendas liberadas para este cliente.' : 'Vendas aguardando liberação.'), node('p', {}, tenant.salesEnabled ? 'A autorização é controlada pelo servidor e vinculada às verificações da integração.' : 'Salvar uma credencial não autoriza cobranças. O servidor confere o conector, as permissões e os testes antes de liberar.')), canManageTenant() ? button('Verificar liberação de vendas', () => enableSales(tenant.id), 'secondary', { disabled: !!tenant.salesEnabled }) : tag('Gerenciado pelo administrador')) : node('div', { class: 'notice' }, 'Este cliente utiliza atendimento sem checkout. Pagamentos e vendas não estão liberados.'));
    for (const [kind, title, subtitle] of groups) {
      const entries = list.filter(item => item.provider.kind === kind); if (!entries.length) continue;
      output.append(section(title, subtitle), node('div', { class: 'grid-three' }, entries.map(({ id, provider, saved }) => {
        const last = saved?.lastTest?.checkedAt || saved?.lastTest?.at || saved?.testedAt || saved?.lastCheckedAt;
        const detail = node('div', { class: 'integration-detail' }, node('div', {}, node('span', {}, 'Ambiente'), node('strong', {}, saved?.environment === 'production' ? 'Produção' : saved ? 'Sandbox' : 'Não selecionado')), node('div', {}, node('span', {}, 'Credenciais'), node('strong', {}, saved ? 'Cadastradas · protegidas' : 'Não cadastradas')), node('div', {}, node('span', {}, 'Última verificação'), node('strong', {}, last && Number.isFinite(Date.parse(last)) ? new Date(last).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) : 'Ainda não realizada')));
        const actions = canManageTenant() ? node('div', { class: 'integration-actions' }, provider.fields ? button(saved ? 'Atualizar credenciais' : 'Configurar', () => openCredentials(tenant.id, id, saved, provider), 'secondary small') : tag('Aguardando contrato da API'), button('Testar conexão', event => testIntegration(tenant.id, provider.kind, id, event.currentTarget), 'secondary small', { disabled: !saved })) : node('div', { class: 'integration-actions' }, tag('Acesso de consulta'));
        const testError = saved?.lastTest?.error?.message;
        return node('article', { class: 'card integration-card' }, node('div', { class: 'integration-logo' }, provider.initial), node('div', { class: 'card-heading' }, node('h3', {}, provider.name), integrationStatus(saved)), node('p', { class: 'provider-type' }, kind === 'payments' ? 'MEIO DE PAGAMENTO' : 'SISTEMA DE HOSPEDAGEM'), node('p', {}, provider.description), detail, typeof testError === 'string' ? node('p', { class: 'form-error integration-issue' }, testError) : null, actions);
      })));
    }
    if (!list.length) output.append(empty('Nenhum provedor liberado.', 'O administrador geral pode escolher os bancos e sistemas disponíveis na configuração deste cliente.', 'plug', isSuper() ? button('Configurar cliente', () => openTenant(tenant), 'secondary') : null));
    return output;
  }
  const moduleNotes = {
    atendimento: ['O cuidado começa na conversa.', 'Os atendimentos deste cliente aparecerão aqui quando o conector de WhatsApp estiver adaptado e ativado.', 'Conector por cliente', 'Histórico e atendimento humano isolados'],
    leads: ['Cada contato tem sua história.', 'Os leads serão registrados neste espaço a partir dos atendimentos da empresa.', 'Captura de contatos por empresa', 'Responsáveis e acompanhamento isolados'],
    ia: ['Uma voz que combina com a empresa.', 'A configuração de personalidade e conhecimento será vinculada exclusivamente a este cliente.', 'Briefing e base de conhecimento próprios', 'Credenciais e limites de uso por empresa'],
    whatsapp: ['Conecte a empresa às conversas.', 'O WhatsApp terá sua própria sessão para este cliente. O pareamento por QR Code será liberado após a adaptação do conector multiusuário.', 'Sessão de WhatsApp isolada', 'Pausa de respostas sem desconectar'],
    propriedades: ['Cada lugar, bem apresentado.', 'As propriedades, fotos e regras serão cadastradas somente neste espaço, sem dados do projeto original.', 'Cadastro e fotos por cliente', 'Integração de hospedagem autorizada'],
    reservas: ['Da primeira dúvida à próxima estadia.', 'O fluxo de reserva será ativado após validar consulta de disponibilidade, tarifas e criação de reserva no sistema escolhido.', 'Disponibilidade e tarifa autoritativas', 'Registro no PMS após pagamento confirmado'],
    checkout: ['Pagamento com o caminho certo.', 'O checkout do Nagabot será vinculado ao provedor escolhido e testado por este cliente.', 'Credenciais próprias e webhook validado', 'Confirmação autoritativa e proteção contra duplicidade'],
    relatorios: ['Clareza para cuidar da operação.', 'Os relatórios deste cliente serão preenchidos pelos eventos reais de atendimento e vendas.', 'Métricas baseadas em eventos reais', 'Consultas restritas à empresa']
  };
  function modulePage(key) {
    const tenant = selectedTenant();
    if (!tenant) return empty('Escolha um espaço de trabalho.', 'Selecione o cliente no topo para acessar os módulos liberados para a empresa.', 'clients');
    if (!tenant.modules?.[key]) return empty('Este módulo não está liberado.', 'O administrador geral gerencia os módulos disponíveis para cada cliente.', 'lock');
    const [title, description, first, second] = moduleNotes[key] || moduleNotes.atendimento;
    return node('div', { class: 'module-state' }, heading(tenant.name, title, 'Espaço exclusivo da empresa · ' + (modules[key] || 'Atendimento')), tenant.status === 'suspended' ? node('div', { class: 'notice' }, 'Este cliente está suspenso. O servidor mantém os acessos e operações bloqueados.') : null,
      node('div', { class: 'empty-state' }, node('div', { class: 'empty-icon' }, icon(navItems[key]?.[1] || 'clock')), tag('Aguardando ativação do módulo', 'amber'), node('h2', { class: 'module-title' }, 'Tudo no espaço certo.'), node('p', {}, description), node('ul', { class: 'module-checklist' }, node('li', { class: 'done' }, icon('check'), 'Módulo autorizado para este cliente'), node('li', {}, icon('clock'), first), node('li', {}, icon('clock'), second))),
      key === 'checkout' && canManageTenant() ? node('div', { class: 'spaced' }, button('Gerenciar integrações', () => navigate('integracoes'), 'secondary')) : null);
  }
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
  async function openTenant(existing) {
    if (!isSuper()) return;
    if (existing && (!Array.isArray(existing.paymentProviders) || !Array.isArray(existing.pmsProviders))) {
      try { const data = await api('/tenants/' + ids(existing.id) + '/state'); existing = data.tenant; }
      catch (error) { showError(error); return; }
    }
    const name = node('input', { required: true, maxLength: 120, value: existing?.name || '', placeholder: 'Nome da empresa' });
    const mode = select([['atendimento', 'Somente atendimento'], ['hospedagem', 'Atendimento e hospedagem']], existing?.mode || 'atendimento');
    const status = select([['active', 'Ativo'], ['suspended', 'Suspenso']], existing?.status || 'active');
    const moduleInputs = {}, paymentInputs = {}, pmsInputs = {};
    const moduleGrid = node('div', { class: 'checkbox-grid' });
    for (const [key, label] of Object.entries(modules)) { const core = coreModules.includes(key); const box = checkbox(label, existing ? !!existing.modules?.[key] : core, core); if (core) box.label.append(node('span', { class: 'core-label' }, 'Base')); moduleInputs[key] = box.input; moduleGrid.append(box.label); }
    const paymentGrid = node('div', { class: 'checkbox-grid' }), pmsGrid = node('div', { class: 'checkbox-grid' });
    for (const [key, provider] of Object.entries(providers)) { const payment = provider.kind === 'payments'; const checked = (payment ? existing?.paymentProviders : existing?.pmsProviders)?.includes(key); const box = checkbox(provider.name, !!checked); (payment ? paymentInputs : pmsInputs)[key] = box.input; (payment ? paymentGrid : pmsGrid).append(box.label); }
    function syncProviders() {
      for (const input of Object.values(paymentInputs)) { input.disabled = !moduleInputs.checkout.checked; if (input.disabled) input.checked = false; }
      for (const input of Object.values(pmsInputs)) { input.disabled = !moduleInputs.propriedades.checked || !moduleInputs.reservas.checked; if (input.disabled) input.checked = false; }
    }
    moduleInputs.propriedades.addEventListener('change', () => { if (!moduleInputs.propriedades.checked) { moduleInputs.reservas.checked = false; if (mode.value === 'hospedagem') moduleInputs.checkout.checked = false; } syncProviders(); });
    moduleInputs.reservas.addEventListener('change', () => { if (moduleInputs.reservas.checked) moduleInputs.propriedades.checked = true; else if (mode.value === 'hospedagem') moduleInputs.checkout.checked = false; syncProviders(); });
    moduleInputs.checkout.addEventListener('change', () => { if (moduleInputs.checkout.checked && mode.value === 'hospedagem') { moduleInputs.propriedades.checked = true; moduleInputs.reservas.checked = true; } syncProviders(); });
    mode.addEventListener('change', () => { const lodging = mode.value === 'hospedagem'; moduleInputs.propriedades.checked = lodging; moduleInputs.reservas.checked = lodging; if (!lodging) { moduleInputs.checkout.checked = false; for (const input of [...Object.values(paymentInputs), ...Object.values(pmsInputs)]) input.checked = false; } syncProviders(); });
    syncProviders();
    const error = feedback();
    const form = node('form', { class: 'stack' }, node('div', { class: 'form-grid' }, node('div', { class: 'span-two' }, field('Nome do cliente', name)), field('Perfil da operação', mode), field('Status do cliente', status)),
      node('fieldset', { class: 'form-section' }, node('legend', {}, 'Módulos liberados'), node('p', {}, 'O perfil de atendimento começa sem propriedades, reservas ou checkout. A autorização é aplicada também no servidor.'), moduleGrid),
      node('fieldset', { class: 'form-section' }, node('legend', {}, 'Provedores de pagamento permitidos'), node('p', {}, 'Habilite checkout para escolher os provedores. A seleção permite configurar a integração, sem ativar vendas.'), paymentGrid),
      node('fieldset', { class: 'form-section' }, node('legend', {}, 'Sistemas de hospedagem permitidos'), node('p', {}, 'Habilite propriedades e reservas para escolher os sistemas.'), pmsGrid), error, formActions(existing ? 'Salvar configurações' : 'Criar cliente'));
    form.addEventListener('submit', event => { event.preventDefault(); submitAction(form, error, async () => {
      const data = { name: name.value.trim(), mode: mode.value, status: status.value, modules: Object.fromEntries(Object.entries(moduleInputs).map(([key, input]) => [key, input.checked])), paymentProviders: Object.keys(paymentInputs).filter(key => paymentInputs[key].checked), pmsProviders: Object.keys(pmsInputs).filter(key => pmsInputs[key].checked) };
      await api(existing ? '/admin/tenants/' + ids(existing.id) : '/admin/tenants', { method: existing ? 'PATCH' : 'POST', data });
      closeDialog(); await refreshSession(); await renderPage(); toast(existing ? 'Configurações do cliente atualizadas.' : 'Cliente criado. Configure os acessos e integrações.');
    }); }); openDialog(existing ? 'Configurar cliente' : 'Adicionar cliente', form);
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
    const environment = select([['sandbox', 'Sandbox · testes'], ['production', 'Produção']], saved?.environment || 'sandbox');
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
  $('tenant-select').addEventListener('change', () => { state.selected = $('tenant-select').value; state.tenantState = null; navigate(state.selected ? (state.page === 'integracoes' ? 'integracoes' : 'atendimento') : 'overview'); });
  $('dialog-close').addEventListener('click', closeDialog);
  $('editor-dialog').addEventListener('close', () => $('dialog-body').replaceChildren());
  $('dismiss-error').addEventListener('click', hideError);
  $('retry-page').addEventListener('click', renderPage);
  for (const image of document.querySelectorAll('img[data-decoration]')) image.addEventListener('error', () => { image.hidden = true; }, { once: true });
  refreshSession().then(authenticated => { if (authenticated) navigate(isSuper() ? 'overview' : 'atendimento'); }).catch(error => { showLogin(); $('login-error').textContent = error.message; $('login-error').hidden = false; });
})();
