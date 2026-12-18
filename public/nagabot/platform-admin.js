(() => {
  'use strict';
  const cached = new Map();
  const storedFilters = new Map();
  const money = cents => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format((Number.isSafeInteger(cents) ? cents : 0) / 100);
  const count = value => new Intl.NumberFormat('pt-BR').format(Number.isSafeInteger(value) ? value : 0);
  const date = value => /^\d{4}-\d{2}-\d{2}$/.test(value || '') ? value.slice(8, 10) + '/' + value.slice(5, 7) : '—';
  const statusLabels = { active: 'Ativo', suspended: 'Suspenso', not_configured: 'Sem plano vinculado', pending: 'Pendente', paid: 'Pagamento informado', overdue: 'Em atraso', inactive: 'Inativa', requires_review: 'Revisar vínculo' };
  function element(tag, attributes = {}, ...children) {
    const el = document.createElement(tag);
    for (const [key, value] of Object.entries(attributes)) {
      if (key.startsWith('on') && typeof value === 'function') el.addEventListener(key.slice(2).toLowerCase(), value);
      else if (key === 'class') el.className = value;
      else if (value !== undefined && value !== null && value !== false) { if (key in el && !key.startsWith('aria-') && key !== 'role') el[key] = value; else el.setAttribute(key, value === true ? '' : String(value)); }
    }
    for (const child of children.flat(Infinity)) if (child !== null && child !== undefined && child !== false) el.append(child instanceof Node ? child : document.createTextNode(String(child)));
    return el;
  }
  const button = (text, action, kind = 'secondary', attributes = {}) => element('button', { type: 'button', class: 'button ' + kind, onClick: action, ...attributes }, text);
  function currentMonth() { const p = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date()); const val = key => p.find(part => part.type === key).value; return { from: val('year') + '-' + val('month') + '-01', to: val('year') + '-' + val('month') + '-' + val('day') }; }
  function rangeValid(from, to) { const a = new Date(from + 'T12:00:00Z'), b = new Date(to + 'T12:00:00Z'); return /^\d{4}-\d{2}-\d{2}$/.test(from) && /^\d{4}-\d{2}-\d{2}$/.test(to) && Number.isFinite(a.getTime()) && Number.isFinite(b.getTime()) && b >= a && (b - a) / 86400000 < 366; }
  function badge(status) { return element('span', { class: 'pa-status ' + (status === 'active' || status === 'paid' ? 'positive' : status === 'overdue' || status === 'suspended' ? 'negative' : '') }, statusLabels[status] || 'A conferir'); }
  function header(page, actions) {
    const titles = { overview: ['PIRITUR · ADMINISTRAÇÃO', 'Visão geral', 'Clientes, atendimentos e resultados da plataforma.'], financeiro: ['GESTÃO DA PLATAFORMA', 'Financeiro', 'Mensalidades, boletos e recebimentos por cliente.'], relatorios: ['GESTÃO DA PLATAFORMA', 'Relatórios', 'Compare os resultados e exporte o período selecionado.'] };
    const [eyebrow, title, lead] = titles[page] || titles.overview;
    const tools = element('div', { class: 'pa-page-actions' });
    if (page === 'overview') tools.append(button('Adicionar cliente', actions.addClient, 'primary'));
    if (page === 'financeiro') tools.append(button('Vincular mensalidade', actions.addBilling, 'primary', { disabled: !actions.hasTenants }));
    if (page === 'relatorios') tools.append(button('Exportar CSV', actions.exportReport, 'primary pa-header-export', { disabled: true }));
    return element('div', { class: 'pa-heading' }, element('div', {}, element('p', { class: 'eyebrow' }, eyebrow), element('h1', {}, title), element('p', {}, lead)), tools);
  }
  function metric(label, value, note, kind = '', icon) {
    const mark = icon ? element('span', { class: 'pa-metric-mark', 'aria-hidden': 'true' }, icon) : null;
    return element('article', { class: 'pa-metric ' + kind }, element('div', { class: 'pa-metric-top' }, element('p', {}, label), mark), element('strong', {}, value), element('small', {}, note));
  }
  function empty(title, description, action) { return element('div', { class: 'pa-empty' }, element('span', { class: 'pa-empty-line', 'aria-hidden': 'true' }), element('h3', {}, title), element('p', {}, description), action || null); }
  function coverage(data) {
    const notes = Array.isArray(data.coverage?.notes) ? data.coverage.notes.filter(note => typeof note === 'string').slice(0, 4) : [];
    if (!notes.length && data.coverage?.billingHistory === false) notes.push('O financeiro reúne os registros observados. O histórico anterior ainda pode estar incompleto.');
    if (!notes.length) return null;
    return element('details', { class: 'pa-coverage' }, element('summary', {}, 'Sobre os dados deste período'), element('div', {}, notes.map(note => element('p', {}, note))));
  }
  function aggregate(series) {
    const safe = (Array.isArray(series) ? series : []).filter(point => /^\d{4}-\d{2}-\d{2}$/.test(point?.date || '')).slice(0, 366);
    const chunk = Math.max(1, Math.ceil(safe.length / 24));
    const grouped = [];
    for (let i = 0; i < safe.length; i += chunk) { const portion = safe.slice(i, i + chunk); grouped.push({ date: portion[0].date, receivedAmount: portion.reduce((sum, value) => sum + (Number.isSafeInteger(value.receivedAmount) ? value.receivedAmount : 0), 0), openAmount: portion.reduce((sum, value) => sum + (Number.isSafeInteger(value.openAmount) ? value.openAmount : 0), 0), chatRequests: portion.reduce((sum, value) => sum + (Number.isSafeInteger(value.chatRequests) ? value.chatRequests : 0), 0) }); }
    return grouped;
  }
  function chart(data, mode = 'money') {
    const chartTitle = mode === 'money' ? 'Movimentação no período' : 'Consultas à PirIA';
    const description = mode === 'money' ? 'Recebimentos e valores em aberto, conforme os registros disponíveis.' : 'Solicitações à PirIA registradas no período selecionado.';
    const card = element('section', { class: 'pa-card pa-chart-card' }, element('div', { class: 'pa-section-heading' }, element('div', {}, element('h2', {}, chartTitle), element('p', {}, description))));
    const points = aggregate(data.series), hasValues = points.some(point => mode === 'money' ? point.receivedAmount || point.openAmount : point.chatRequests);
    if (!hasValues) { card.append(empty(mode === 'money' ? 'Sem movimentações registradas.' : 'As próximas conversas aparecem aqui.', mode === 'money' ? 'Os recebimentos e valores em aberto deste período serão mostrados neste gráfico.' : 'As métricas são preenchidas conforme os atendimentos forem registrados.')); return card; }
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg'); svg.setAttribute('viewBox', '0 0 620 205'); svg.setAttribute('class', 'pa-chart'); svg.setAttribute('role', 'img'); svg.setAttribute('aria-label', description);
    for (let row = 0; row < 5; row++) { const line = document.createElementNS(ns, 'path'); line.setAttribute('d', 'M0 ' + (12 + row * 44) + 'H620'); line.setAttribute('class', 'pa-chart-grid'); svg.append(line); }
    const maximum = Math.max(1, ...points.map(point => mode === 'money' ? Math.max(point.receivedAmount, point.openAmount) : point.chatRequests));
    const slot = 620 / points.length, width = Math.min(20, slot * (mode === 'money' ? .32 : .58));
    points.forEach((point, index) => {
      const values = mode === 'money' ? [['receivedAmount', 'received'], ['openAmount', 'open']] : [['chatRequests', 'received']];
      values.forEach(([key, color], at) => { const height = Math.max(point[key] ? 2 : 0, point[key] / maximum * 170); const bar = document.createElementNS(ns, 'rect'); bar.setAttribute('x', String(index * slot + slot / 2 + (mode === 'money' ? (at ? 1 : -width - 1) : -width / 2))); bar.setAttribute('y', String(187 - height)); bar.setAttribute('width', String(width)); bar.setAttribute('height', String(height)); bar.setAttribute('rx', '3'); bar.setAttribute('class', 'pa-chart-bar ' + color); const title = document.createElementNS(ns, 'title'); title.textContent = date(point.date) + ' · ' + (mode === 'money' ? (at ? 'Em aberto: ' : 'Recebido: ') + money(point[key]) : count(point[key]) + ' conversas'); bar.append(title); svg.append(bar); });
    });
    card.append(svg, element('div', { class: 'pa-chart-dates' }, element('span', {}, date(points[0].date)), element('span', {}, date(points[Math.floor(points.length / 2)].date)), element('span', {}, date(points.at(-1).date))));
    card.append(element('div', { class: 'pa-chart-legend' }, element('span', {}, element('i', { class: 'received' }), mode === 'money' ? 'Recebido' : 'Conversas'), mode === 'money' ? element('span', {}, element('i', { class: 'open' }), 'Em aberto') : null));
    return card;
  }
  function clientsTable(data, actions, report = false) {
    const rows = Array.isArray(data.clients) ? data.clients : [];
    const card = element('section', { class: 'pa-card pa-clients-report' }, element('div', { class: 'pa-section-heading' }, element('div', {}, element('h2', {}, report ? 'Resultado por cliente' : 'Clientes neste período'), element('p', {}, rows.length ? count(rows.length) + (rows.length === 1 ? ' cliente na seleção' : ' clientes na seleção') : 'Sua base de clientes começa aqui.'))));
    if (!rows.length) { card.append(empty('Ainda não há clientes nesta seleção.', 'Cadastre uma empresa ou ajuste o período e o filtro de cliente.', button('Adicionar cliente', actions.addClient, 'primary'))); return card; }
    const table = element('table', { class: 'pa-table', role: 'table' }, element('thead', {}, element('tr', {}, ['Cliente', 'Plano mensal', 'Recebido', 'Em aberto', 'Em atraso', 'Ações'].map(label => element('th', { scope: 'col' }, label)))));
    table.append(element('tbody', {}, rows.map(client => element('tr', {}, element('td', { 'data-label': 'Cliente', class: 'pa-cell-identity' }, element('button', { type: 'button', class: 'pa-client-name', onClick: () => actions.viewClient(client.id) }, client.name || 'Cliente'), badge(client.status)), element('td', { 'data-label': 'Plano mensal' }, element('strong', {}, money(client.monthlyAmount)), element('small', {}, client.planName || 'Plano não definido')), element('td', { 'data-label': 'Recebido', class: 'pa-amount-positive' }, money(client.receivedAmount)), element('td', { 'data-label': 'Em aberto' }, money(client.openAmount)), element('td', { 'data-label': 'Em atraso', class: client.overdueAmount ? 'pa-amount-overdue' : '' }, money(client.overdueAmount)), element('td', { 'data-label': 'Ações', class: 'pa-cell-actions' }, button('Ver relatório', () => actions.reportClient(client.id), 'secondary small'))))));
    card.append(element('div', { class: 'pa-table-scroll' }, table));
    return card;
  }
  function boletoCard(data, actions) {
    const summary = data.boletoSummary || {}, available = summary.available === true;
    const amount = value => available ? money(value) : '—';
    const tile = (label, value, note, kind = '') => element('div', { class: 'pa-boleto-tile ' + kind }, element('p', {}, label), element('strong', {}, value), element('small', {}, note));
    const card = element('section', { class: 'pa-card pa-boletos-card', 'aria-label': 'Boletos conferidos' },
      element('div', { class: 'pa-section-heading' }, element('div', {}, element('h2', {}, 'Boletos conferidos'), element('p', {}, 'Cobranças avulsas da PiriTur, separadas das faturas de assinatura.'))),
      element('div', { class: 'pa-boleto-metrics' },
        tile('Confirmados no período', amount(summary.confirmedAmountCents), available ? count(summary.confirmedCount) + ' com pagamento confirmado em produção' : 'Histórico indisponível', 'confirmed'),
        tile('Em aberto', amount(summary.pendingAmountCents), available ? count(summary.pendingCount) + ' com vencimento neste período' : 'Nenhum valor estimado'),
        tile('Emitidos no recorte', available ? count(summary.issued) : '—', 'Por vencimento ou primeira confirmação')),
      element('details', { class: 'pa-boleto-method' }, element('summary', {}, 'Como os valores são contabilizados'), element('p', { class: 'pa-boleto-basis' }, 'Os confirmados usam a data da primeira conferência no PiriTur, e não a data bancária do pagamento. Testes, cancelados e contestados ficam fora dos totais.')));
    const rows = available && Array.isArray(data.clients) ? data.clients.filter(row => row.boletoSummary?.issued || row.boletoSummary?.confirmedCount || row.boletoSummary?.pendingCount) : [];
    if (rows.length) {
      const table = element('table', { class: 'pa-table pa-boleto-table', role: 'table' }, element('thead', {}, element('tr', {}, ['Cliente', 'Conferidos', 'Em aberto', 'Ações'].map(label => element('th', { scope: 'col' }, label)))));
      table.append(element('tbody', {}, rows.map(row => element('tr', {},
        element('td', { 'data-label': 'Cliente', class: 'pa-cell-identity' }, element('button', { type: 'button', class: 'pa-client-name', onClick: () => actions.viewClient(row.id) }, row.name || 'Cliente')),
        element('td', { 'data-label': 'Conferidos', class: 'pa-amount-positive' }, money(row.boletoSummary.confirmedAmountCents)),
        element('td', { 'data-label': 'Em aberto' }, money(row.boletoSummary.pendingAmountCents)),
        element('td', { 'data-label': 'Ações', class: 'pa-cell-actions' }, button('Ver relatório', () => actions.reportClient(row.id), 'secondary small'))))));
      card.append(element('div', { class: 'pa-table-scroll' }, table));
    }
    return card;
  }
  function csv(data) {
    const escape = value => '"' + String(value ?? '').replace(/^[=+@-]/, text => "'" + text).replace(/"/g, '""') + '"';
    const cash = value => ((Number.isSafeInteger(value) ? value : 0) / 100).toFixed(2).replace('.', ',');
    const rows = [['Cliente', 'Situação', 'Plano', 'Mensalidade BRL', 'Recebido em faturas BRL', 'Em aberto em faturas BRL', 'Em atraso em faturas BRL', 'Boletos confirmados BRL (primeira conferência)', 'Boletos em aberto BRL', 'Boletos confirmados quantidade', 'Locais publicados', 'Período inicial', 'Período final'], ...(data.clients || []).map(client => [client.name, statusLabels[client.status] || client.status, client.planName, cash(client.monthlyAmount), cash(client.receivedAmount), cash(client.openAmount), cash(client.overdueAmount), client.boletoSummary?.available ? cash(client.boletoSummary.confirmedAmountCents) : '', client.boletoSummary?.available ? cash(client.boletoSummary.pendingAmountCents) : '', client.boletoSummary?.available ? client.boletoSummary.confirmedCount : '', client.publishedBusinesses || 0, data.period?.from, data.period?.to])];
    const blob = new Blob(['\uFEFF' + rows.map(row => row.map(escape).join(';')).join('\r\n')], { type: 'text/csv;charset=utf-8' });
    const href = URL.createObjectURL(blob), link = element('a', { href, download: 'piritur-clientes-' + data.period.from + '-' + data.period.to + '.csv' });
    document.body.append(link); link.click(); link.remove(); setTimeout(() => URL.revokeObjectURL(href), 1000);
  }
  function create({ page = 'overview', api, tenants = [], selectedTenant = '', icon, actions = {}, management = null }) {
    let currentReport = null;
    const act = { addClient() {}, addBilling() {}, viewClient() {}, reportClient() {}, openCatalogue() {}, exportReport() { if (currentReport) csv(currentReport); }, hasTenants: tenants.length > 0, ...actions };
    const stored = storedFilters.get(page), initial = { ...currentMonth(), ...(stored || {}), tenantId: selectedTenant || '' };
    if (initial.tenantId && !tenants.some(tenant => tenant.id === initial.tenantId)) initial.tenantId = '';
    const root = element('div', { class: 'pa-page pa-' + page });
    root.append(header(page, act));
    const from = element('input', { type: 'date', value: initial.from, required: true, 'aria-label': 'Data inicial' });
    const to = element('input', { type: 'date', value: initial.to, required: true, 'aria-label': 'Data final' });
    const client = element('select', { 'aria-label': 'Filtrar cliente' }, element('option', { value: '' }, 'Todos os clientes'), tenants.map(tenant => element('option', { value: tenant.id }, tenant.name)));
    client.value = initial.tenantId;
    const apply = element('button', { class: 'button primary pa-filter-apply', type: 'submit' }, 'Aplicar');
    const filter = element('form', { class: 'pa-filters' }, element('label', { class: 'pa-filter-client' }, 'Cliente', client), element('label', {}, 'De', from), element('label', {}, 'Até', to), apply);
    const filterError = element('p', { class: 'pa-filter-error', role: 'alert', hidden: true });
    const setPeriod = period => { from.value = period.from; to.value = period.to; load(true); };
    const previousMonth = () => { const current = currentMonth(), start = new Date(current.from + 'T12:00:00Z'), last = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth(), 0, 12)).toISOString().slice(0, 10); return { from: last.slice(0, 7) + '-01', to: last }; };
    const tools = element('div', { class: 'pa-period-tools' }, element('div', { class: 'pa-period-shortcuts', role: 'group', 'aria-label': 'Períodos rápidos' }, button('Este mês', () => setPeriod(currentMonth()), 'pa-period-button'), button('Mês anterior', () => setPeriod(previousMonth()), 'pa-period-button')), element('p', { class: 'pa-filter-note' }, 'Valores registrados no período.'));
    const dynamic = element('div', { class: 'pa-dynamic', 'aria-busy': 'true' }, element('div', { class: 'pa-loading', role: 'status' }, 'Consultando os registros da plataforma…'));
    const filterSummary = element('span', { class: 'pa-filter-selection' });
    const syncFilterSummary = () => { filterSummary.textContent = (client.value ? tenants.find(tenant => tenant.id === client.value)?.name || 'Cliente' : 'Todos os clientes') + ' · ' + date(from.value) + ' a ' + date(to.value); };
    const filterPanel = element('details', { class: 'pa-filter-panel', open: window.matchMedia?.('(min-width: 761px)').matches ?? true }, element('summary', {}, element('strong', {}, 'Cliente e período'), filterSummary), filter, filterError, tools);
    syncFilterSummary();
    root.append(filterPanel, dynamic);
    let ticket = 0;
    function render(data) {
      syncFilterSummary();
      currentReport = data;
      const exportAction = root.querySelector('.pa-header-export'); if (exportAction) exportAction.disabled = !data.clients?.length;
      const metrics = data.metrics || {}, glyph = name => icon ? icon(name) : null;
      const cards = page === 'overview' ? [metric('Clientes ativos', count(metrics.clientsActive), count(metrics.clientsTotal) + ' cadastrados na plataforma', 'pa-metric-primary', glyph('clients')), metric('Recebido', money(metrics.receivedAmount), 'Pagamentos registrados no período', 'pa-metric-positive', glyph('card')), metric('Em aberto', money(metrics.openAmount), 'Faturas registradas para acompanhamento', '', glyph('calendar')), metric('Em atraso', money(metrics.overdueAmount), 'Valores vencidos nos registros disponíveis', 'pa-metric-warm', glyph('card')), metric('Locais publicados', count(metrics.publishedBusinesses), 'Conteúdo disponível no catálogo da PirIA', '', glyph('home')), metric('Consultas à PirIA', data.coverage?.chatUsage ? count(metrics.chatRequests) : '—', data.coverage?.chatUsage ? 'Solicitações à PirIA neste período' : 'Sem contagem disponível neste recorte', '', glyph('chat'))] : [metric('Recebido', money(metrics.receivedAmount), 'Pagamentos registrados no período', 'pa-metric-primary', glyph('card')), metric('Em aberto', money(metrics.openAmount), 'Faturas registradas para acompanhamento', '', glyph('calendar')), metric('Em atraso', money(metrics.overdueAmount), 'Valores vencidos nos registros disponíveis', 'pa-metric-warm', glyph('card'))];
      const children = [element('div', { class: 'pa-metrics' + (page !== 'overview' ? ' pa-metrics-three' : '') }, cards)];
      const scope = client.value ? tenants.find(tenant => tenant.id === client.value)?.name || 'Cliente selecionado' : 'Todos os clientes';
      children.push(element('div', { class: 'pa-scope-summary' }, element('span', {}, scope), element('span', {}, date(data.period?.from) + ' a ' + date(data.period?.to)), element('span', {}, 'Base mensal contratada: ', element('strong', {}, money(metrics.recurringPlanAmount)))));
      const note = coverage(data); if (note) children.push(note);
      if (page !== 'overview') children.push(boletoCard(data, act));
      if (page === 'overview') {
        children.push(element('div', { class: 'pa-dashboard-grid' }, chart(data), element('section', { class: 'pa-card pa-piria-card' }, element('div', { class: 'pa-piria-brand' }, glyph('brain'), element('p', { class: 'eyebrow' }, 'PIRIA · CONHECIMENTO DA CIDADE')), element('h2', {}, 'Piri na conversa.'), element('p', {}, 'Cuide das informações que orientam cada descoberta.'), element('div', { class: 'pa-piria-total' }, element('strong', {}, count(metrics.publishedBusinesses)), element('span', {}, 'locais na base de conhecimento')), button('Gerenciar a PirIA', act.openCatalogue, 'secondary'))));
      } else if (page === 'relatorios') children.push(element('div', { class: 'pa-dashboard-grid pa-equal-charts' }, chart(data), chart(data, 'chat')));
      else children.push(chart(data));
      if(page==='overview'&&!client.value&&data.qualityToday){
        const q=data.qualityToday;
        const seconds=q.requests?(q.latencyMs/q.requests/1000).toLocaleString('pt-BR',{minimumFractionDigits:1,maximumFractionDigits:1})+' s':'—';
        children.push(element('section',{'aria-label':'Atendimento da PirIA hoje'},
          element('div',{class:'pa-section-heading'},element('div',{},element('h2',{},'PirIA hoje'),element('p',{},'Chat público e WhatsApp em '+date(q.day)+' · Horário de Brasília'))),
          element('div',{class:'pa-metrics pa-quality'},
            metric('Mensagens',count(q.requests),count(q.whatsapp)+' pelo WhatsApp · '+count(q.requests-q.whatsapp)+' pelo site','pa-metric-primary',glyph('brain')),
            metric('Cotações com vagas',count(q.quotes),'Consultas com disponibilidade, sem contar como vendas','pa-metric-positive',glyph('calendar')),
            metric('Tempo médio',seconds,count(q.errors)+' falhas · '+count(q.fallback)+' tentativas com o modelo rápido'),
            metric('Respostas corrigidas',count(q.guarded),count(q.unconfirmed)+' respostas com ressalva de confirmação','pa-metric-warm')),
          element('div',{class:'pa-metrics pa-quality'},
            metric('Parcerias',count(q.partnerQuestions||0),count(q.referrals||0)+' pedidos de indicação'),
            metric('Diárias',count(q.jobs||0),'Perguntas no chat público'),
            metric('Pesquisa na cidade',count(q.research||0),count(q.noEvidence||0)+' sem referência retornada'),
            metric('Etapas de reserva',count(q.bookingSteps||0),count(q.handoffs||0)+' encaminhamentos para finalizar')),
          element('div',{class:'pa-scope-summary'},element('span',{},'Chamadas ao modelo'),element('span',{},'Flash · '+count(q.flash)),element('span',{},'Flash com raciocínio · '+count(q.reasoning)),element('span',{},'Pro · '+count(q.pro)+' respostas de '+count(q.proClaims)+' tentativas (limite '+count(q.proLimit)+')'),element('span',{},count(q.tokens)+' tokens'))));
      }
      children.push(clientsTable(data, act, page === 'relatorios'));
      if (page === 'relatorios') children.push(element('div', { class: 'pa-export' }, element('p', {}, 'Relatório de ' + date(data.period?.from) + ' a ' + date(data.period?.to) + ' · ' + scope), element('div', {}, button('Exportar CSV', () => csv(data), 'primary', { disabled: !data.clients?.length }), button('Imprimir relatório', () => window.print(), 'secondary', { disabled: !data.clients?.length }))));
      if (page === 'financeiro' && management) children.push(element('section', { class: 'pa-management' }, element('div', { class: 'pa-section-heading' }, element('div', {}, element('h2', {}, 'Planos e vínculos iPag'), element('p', {}, 'A configuração do plano e a consulta manual da assinatura de cada cliente.'))), management));
      dynamic.replaceChildren(...children);
    }
    async function load(force = false) {
      if (!rangeValid(from.value, to.value)) { filterError.textContent = 'Escolha datas válidas, com a data final após a inicial e até 366 dias de intervalo.'; filterError.hidden = false; return; }
      const current = ++ticket;
      filterError.hidden = true; apply.disabled = true; dynamic.setAttribute('aria-busy', 'true');
      const exportAction = root.querySelector('.pa-header-export'); if (exportAction) exportAction.disabled = true;
      const selected = { from: from.value, to: to.value, tenantId: client.value };
      storedFilters.set(page, selected);
      const parameters = new URLSearchParams({ from: selected.from, to: selected.to }); if (selected.tenantId) parameters.set('tenantId', selected.tenantId);
      const key = parameters.toString();
      try {
        const entry = cached.get(key), data = !force && entry && Date.now() - entry.at < 30000 ? entry.data : await api('/admin/dashboard?' + key);
        if (!data || !data.metrics || !Array.isArray(data.clients)) throw new Error('Não foi possível interpretar os registros da plataforma.');
        cached.set(key, { at: Date.now(), data }); if (cached.size > 20) cached.delete(cached.keys().next().value);
        if (current !== ticket || !root.isConnected) return;
        render(data);
      } catch (error) {
        if (current !== ticket || !root.isConnected) return;
        filterError.textContent = error.message || 'Não foi possível consultar os registros. Tente novamente.'; filterError.hidden = false;
        if (dynamic.querySelector('.pa-loading')) dynamic.replaceChildren(empty('Os registros não carregaram.', 'Ajuste a seleção ou tente consultar novamente.', button('Tentar novamente', () => load(true), 'primary')));
      } finally { if (current === ticket) { dynamic.setAttribute('aria-busy', 'false'); apply.disabled = false; } }
    }
    filter.addEventListener('submit', event => { event.preventDefault(); load(true); });
    queueMicrotask(() => { if (root.isConnected) load(); });
    return root;
  }
  window.PiriturAdmin = Object.freeze({ create, clearCache() { cached.clear(); storedFilters.clear(); } });
})();
