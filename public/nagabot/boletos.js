(() => {
  'use strict';

  const money = value => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format((Number.isSafeInteger(value) ? value : 0) / 100);
  const day = () => { const parts = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date()).map(part => [part.type, part.value])); return `${parts.year}-${parts.month}-${parts.day}`; };
  const lastDueDay = () => new Date(Date.parse(day()) + 180 * 86400000).toISOString().slice(0, 10);
  const dateLabel = value => /^\d{4}-\d{2}-\d{2}$/.test(value || '') ? new Date(value + 'T12:00:00').toLocaleDateString('pt-BR') : 'Não informado';
  const environmentLabel = value => value === 'production' ? 'Produção' : 'Sandbox · teste';
  const statusOptions = [['draft', 'Prévia salva'], ['pending', 'Aguardando pagamento'], ['issuing', 'Emissão em andamento'], ['needs_reconciliation', 'Conferir emissão na iPag'], ['requires_review', 'Conferir pagamento na iPag'], ['failed', 'Pagamento recusado'], ['paid', 'Pagamento informado'], ['cancelled', 'Cancelado'], ['disputed', 'Pagamento em contestação'], ['expired', 'Expirado']];
  const needsReview = record => ['needs_reconciliation', 'issuing', 'requires_review'].includes(record.status);
  function statusLabel(record) {
    if (record.status === 'paid') return record.environment === 'sandbox' ? 'Pagamento de teste' : record.paymentConfirmed === true ? 'Pagamento confirmado' : 'Conferir pagamento';
    if (record.status === 'draft' && record.expiresAt && Date.parse(record.expiresAt) <= Date.now()) return 'Prévia expirada';
    return statusOptions.find(([key]) => key === record.status)?.[1] || 'Conferir situação';
  }
  function el(tag, attributes = {}, ...children) {
    const element = document.createElement(tag);
    for (const [key, value] of Object.entries(attributes)) {
      if (key.startsWith('on') && typeof value === 'function') element.addEventListener(key.slice(2).toLowerCase(), value);
      else if (key === 'class') element.className = value;
      else if (value !== undefined && value !== null && value !== false) {
        if (key in element && !key.startsWith('aria-')) element[key] = value;
        else element.setAttribute(key, value === true ? '' : String(value));
      }
    }
    for (const child of children.flat(Infinity)) if (child !== undefined && child !== null && child !== false) element.append(child instanceof Node ? child : document.createTextNode(String(child)));
    return element;
  }
  const button = (label, onClick, primary = false) => el('button', { type: 'button', class: 'button ' + (primary ? 'primary' : 'secondary'), onClick }, label);
  const field = (label, control, note) => el('label', {}, label, control, note ? el('span', { class: 'field-note' }, note) : null);
  const fact = (label, value) => el('div', {}, el('dt', {}, label), el('dd', {}, value || 'Não informado'));
  const badge = (label, kind = '') => el('span', { class: 'boleto-badge ' + kind }, label);
  function select(options, value) { const result = el('select', {}, options.map(([key, label]) => el('option', { value: key }, label))); result.value = value; return result; }
  function paymentLink(value) {
    try {
      const url = new URL(value);
      if (url.protocol === 'https:' && !url.username && !url.password && (!url.port || url.port === '443') && (url.hostname === 'ipag.com.br' || url.hostname.endsWith('.ipag.com.br'))) return el('a', { class: 'button secondary', href: url.href, target: '_blank', rel: 'noopener noreferrer' }, 'Abrir boleto na iPag ↗');
    } catch { /* An absent or invalid link is never navigable. */ }
    return null;
  }
  function disabledReason(provider, demo) {
    if (demo) return 'A demonstração permite preparar prévias. A emissão está indisponível e nenhuma cobrança externa será criada.';
    if (provider?.configured !== true) return provider?.disabledReason || 'Configure as credenciais iPag da plataforma no servidor para emitir boletos.';
    if (provider?.issueEnabled !== true && provider?.issuanceAvailable !== true) return provider?.disabledReason || 'A emissão de boletos ainda não foi habilitada no servidor.';
    if (provider.environment === 'production' && provider.liveEnabled !== true) return provider?.disabledReason || 'A emissão em produção depende de liberação explícita no servidor.';
    return '';
  }

  function create({ boletos = [], provider = {}, tenants = [], subscriptions = [], api, navigation, dialog, toast, onSaved, openCRM, selectedTenant = '', demo = false, isCurrent = () => true }) {
    const records = Array.isArray(boletos) ? boletos : [];
    const scoped = selectedTenant ? records.filter(record => record.tenantId === selectedTenant) : records;
    const client = select([['', 'Todos os clientes'], ...tenants.map(tenant => [tenant.id, tenant.name])], selectedTenant);
    const period = el('input', { type: 'month', min: '2000-01', max: '2100-12', 'aria-label': 'Competência do boleto' });
    const status = select([['', 'Todas as situações'], ...statusOptions], '');
    const cards = el('div', { class: 'boleto-grid' });
    const count = el('p', { class: 'boleto-count', role: 'status', 'aria-live': 'polite' });
    const reason = disabledReason(provider, demo);
    const metric = (label, value, note) => el('article', { class: 'boleto-metric' }, el('p', {}, label), el('strong', {}, value), el('span', {}, note));
    const root = el('div', { class: 'boletos-page' },
      el('div', { class: 'boletos-heading' }, el('div', {}, el('p', { class: 'eyebrow' }, 'FINANCEIRO · PIRITUR'), el('h1', {}, 'Boletos'), el('p', {}, 'Prepare, confira e emita uma cobrança por cliente e competência.')), button('Preparar boleto', () => openWizard(), true)),
      navigation,
      el('div', { class: 'boleto-provider-note', role: 'note' }, badge(environmentLabel(provider.environment), provider.environment === 'production' ? 'production' : 'test'), el('div', {}, el('strong', {}, reason ? 'Emissão indisponível' : 'Emissão manual disponível'), el('p', {}, reason || 'Cada emissão exige uma prévia e sua confirmação. Não há cobrança automática.'))),
      el('div', { class: 'boleto-metrics' }, metric('Prévias salvas', scoped.filter(record => record.status === 'draft').length, 'Ainda não são boletos emitidos'), metric('Aguardando pagamento', scoped.filter(record => record.status === 'pending').length, 'Emissão não confirma recebimento'), metric('Conferência necessária', scoped.filter(needsReview).length, 'Consulte a iPag antes de nova emissão')),
      el('section', { class: 'boleto-workspace', 'aria-labelledby': 'boleto-list-title' }, el('h2', { id: 'boleto-list-title' }, 'Cobranças preparadas e emitidas'), el('div', { class: 'boleto-toolbar' }, field('Cliente', client), field('Competência', period), field('Situação', status)), el('div', { class: 'boleto-results' }, count, button('Limpar filtros', () => { client.value = ''; period.value = ''; status.value = ''; draw(); })), cards),
      el('p', { class: 'boleto-footnote' }, 'Os boletos são cobranças avulsas da plataforma. O pagamento só pode ser confirmado por retorno e conferência do provedor. Boletos de teste não representam recebimento real.')
    );

    function details(record) {
      const output = el('div', { class: 'boleto-payment-actions' });
      if (record.status !== 'draft' && provider.manualReconciliationAvailable === true) {
        const sync = button('Conferir na iPag', async () => {
          if (!isCurrent() || sync.disabled) return;
          sync.disabled = true; sync.textContent = 'Conferindo…';
          try {
            await api('/admin/tenants/' + encodeURIComponent(record.tenantId) + '/boletos/' + encodeURIComponent(record.id) + '/sync', { method: 'POST', data: {} });
            toast('Situação conferida na iPag.'); await onSaved();
          } catch (error) { toast(error.message || 'Não foi possível conferir agora.', true); }
          finally { sync.disabled = false; sync.textContent = 'Conferir na iPag'; }
        });
        output.append(sync);
      }
      if (needsReview(record)) return output;
      const link = paymentLink(record.paymentUrl);
      if (link && record.status !== 'draft' && !needsReview(record)) output.append(link);
      if (typeof record.digitableLine === 'string' && record.digitableLine.trim()) {
        const line = el('input', { type: 'text', readOnly: true, value: record.digitableLine, 'aria-label': 'Linha digitável do boleto', class: 'boleto-digitable-line', onFocus: event => event.currentTarget.select() });
        const copy = button('Copiar linha digitável', async () => {
          if (!navigator.clipboard?.writeText) { line.focus(); line.select(); toast('Selecione e copie a linha digitável neste campo.'); return; }
          copy.disabled = true;
          try { await navigator.clipboard.writeText(record.digitableLine); toast('Linha digitável copiada.'); }
          catch { line.focus(); line.select(); toast('Selecione e copie a linha digitável neste campo.'); }
          finally { copy.disabled = false; }
        });
        output.append(field('Linha digitável', line), copy);
      }
      return output;
    }
    function draw() {
      const matches = records.filter(record => (!client.value || record.tenantId === client.value) && (!period.value || record.period === period.value) && (!status.value || record.status === status.value))
        .sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
      count.textContent = `${matches.length} ${matches.length === 1 ? 'cobrança' : 'cobranças'}`;
      cards.replaceChildren(...matches.map(record => el('article', { class: 'boleto-card' },
        el('div', { class: 'boleto-card-heading' }, el('div', {}, el('p', {}, record.period || 'Competência não informada'), el('h3', {}, record.tenantName || tenants.find(tenant => tenant.id === record.tenantId)?.name || 'Cliente')), badge(statusLabel(record), needsReview(record) ? 'attention' : record.status === 'draft' ? 'draft' : '')),
        el('p', { class: 'boleto-amount' }, money(record.amountCents)),
        el('dl', { class: 'boleto-facts' }, fact('Vencimento', dateLabel(record.dueDate)), fact('Descrição', record.description), fact('Ambiente', environmentLabel(record.environment))),
        needsReview(record) ? el('p', { class: 'boleto-reconciliation' }, 'Confira o resultado na iPag. Não prepare outra cobrança desta competência enquanto a emissão estiver em conferência.') : null,
        record.status === 'draft' ? el('div', { class: 'boleto-card-actions' }, button('Revisar prévia', () => openWizard(record))) : details(record)
      )));
      if (!matches.length) cards.append(el('div', { class: 'boleto-empty' }, el('h3', {}, 'Nenhuma cobrança nesta seleção'), el('p', {}, 'Prepare uma prévia ou ajuste os filtros para encontrar um boleto. A prévia permite conferir os dados antes da emissão.')));
    }

    function openWizard(existing) {
      if (!isCurrent()) return;
      if (!tenants.length) { toast('Cadastre um cliente antes de preparar um boleto.', true); return; }
      let current = 0, preview = null, currentProvider = provider, busy = false, terminal = false;
      const tenant = select(tenants.map(item => [item.id, item.name]), existing?.tenantId || selectedTenant || tenants[0].id);
      const competence = el('input', { type: 'month', required: true, min: '2000-01', max: '2099-12', value: existing?.period || day().slice(0, 7) });
      const amount = el('input', { type: 'number', required: true, min: '0.01', max: '1000000', step: '0.01', inputMode: 'decimal', placeholder: '0,00' });
      const dueDate = el('input', { type: 'date', required: true, min: day(), max: lastDueDay() });
      const description = el('input', { required: true, maxLength: 160, placeholder: 'Ex.: Mensalidade Piritur' });
      const error = el('p', { class: 'form-error', role: 'alert', hidden: true });
      const progress = el('ol', { class: 'client-wizard-progress', 'aria-label': 'Etapas da emissão' });
      const dataPanel = el('div', { class: 'stack client-wizard-panel' }, el('p', { class: 'boleto-step-intro' }, 'Escolha o cliente e os dados desta cobrança. O pagador e o endereço serão conferidos no cadastro do CRM.'), field('Cliente', tenant), el('div', { class: 'form-grid' }, field('Competência', competence, 'Mês de referência da cobrança.'), field('Valor (R$)', amount)), field('Descrição', description), field('Vencimento', dueDate, 'Entre hoje e os próximos 180 dias, no horário de São Paulo.'), el('div', { class: 'boleto-soft-note' }, 'Continuar salva uma prévia para conferência. Nenhum boleto é emitido nesta etapa.'), button('Conferir cadastro no CRM', () => { if (!busy) { dialog.close(); openCRM(tenant.value); } }));
      const reviewPanel = el('div', { class: 'stack client-wizard-panel' });
      const issuePanel = el('div', { class: 'stack client-wizard-panel' });
      const panels = [dataPanel, reviewPanel, issuePanel];
      const cancel = button('Cancelar', () => { if (!busy) dialog.close(); });
      const back = button('Voltar', () => { if (!busy) show(current - 1); });
      const savePreview = button('Concluir com a prévia', () => { if (!busy) { dialog.close(); toast('Prévia salva. Nenhum boleto foi emitido.'); } });
      const next = el('button', { type: 'submit', class: 'button primary' }, 'Conferir prévia');
      const form = el('form', { class: 'stack client-wizard boleto-wizard', noValidate: true }, progress, ...panels, error, el('div', { class: 'client-wizard-actions' }, cancel, el('div', {}, back, savePreview, next)));

      function defaults() {
        const subscription = subscriptions.find(item => item.tenantId === tenant.value);
        amount.value = Number.isSafeInteger(subscription?.amountCents) && subscription.amountCents > 0 ? (subscription.amountCents / 100).toFixed(2) : '';
        dueDate.value = /^\d{4}-\d{2}-\d{2}$/.test(subscription?.nextDueDate || '') && subscription.nextDueDate >= day() && subscription.nextDueDate <= lastDueDay() ? subscription.nextDueDate : day();
        description.value = subscription?.planName ? 'Mensalidade ' + subscription.planName : 'Mensalidade Piritur';
      }
      defaults();
      if (existing) { amount.value = (existing.amountCents / 100).toFixed(2); dueDate.value = existing.dueDate || day(); description.value = existing.description || ''; }
      tenant.addEventListener('change', defaults);
      function setBusy(value) {
        busy = value;
        form.setAttribute('aria-busy', String(value));
        [cancel, back, savePreview, next, tenant, competence, amount, dueDate, description].forEach(control => { control.disabled = value; });
        if (!value && current === 2 && !terminal) next.disabled = Boolean(disabledReason(currentProvider, demo));
      }
      function show(index) {
        current = Math.max(0, Math.min(index, 2)); error.hidden = true;
        panels.forEach((panel, i) => { panel.hidden = i !== current; });
        progress.replaceChildren(...['Dados da cobrança', 'Conferir prévia', 'Emissão'].map((label, i) => el('li', { class: i === current ? 'current' : i < current ? 'complete' : '', ...(i === current ? { 'aria-current': 'step' } : {}) }, el('span', {}, i < current ? '✓' : i + 1), el('strong', {}, label))));
        back.hidden = current === 0 || terminal; savePreview.hidden = current !== 1 || terminal; cancel.hidden = terminal;
        next.textContent = terminal ? 'Concluir' : current === 0 ? 'Conferir prévia' : current === 1 ? 'Continuar para emissão' : preview?.environment === 'production' ? 'Emitir boleto' : 'Emitir boleto de teste';
        next.disabled = current === 2 && !terminal && Boolean(disabledReason(currentProvider, demo));
        if (current === 0) tenant.focus();
        else panels[current].querySelector('h3')?.focus();
      }
      function previewFacts() {
        const address = preview.customer?.address || {};
        return el('dl', { class: 'boleto-preview-facts' }, fact('Cliente', preview.tenantName), fact('Pagador', preview.customer?.name), fact('CPF / CNPJ', preview.customer?.documentMasked), fact('E-mail', preview.customer?.email), fact('Telefone', preview.customer?.phone), fact('Endereço', [address.street, address.number, address.complement, address.district].filter(Boolean).join(', ')), fact('Cidade / UF', [address.city, address.state].filter(Boolean).join(' / ')), fact('CEP', address.zipcode), fact('Competência', preview.period), fact('Valor', money(preview.amountCents)), fact('Descrição', preview.description), fact('Vencimento', dateLabel(preview.dueDate)), fact('Ambiente', environmentLabel(preview.environment)));
      }
      function renderPreview() {
        reviewPanel.replaceChildren(el('h3', { tabIndex: -1 }, 'Confira o pagador e a cobrança'), el('p', { class: 'boleto-step-intro' }, 'Estes dados foram preparados pelo servidor a partir do cadastro salvo.'), previewFacts(), el('p', { class: 'field-note' }, 'A prévia já está salva. Se os dados do pagador precisarem de ajuste, conclua a prévia e atualize o CRM antes de continuar.'), button('Abrir cadastro no CRM', () => { dialog.close(); openCRM(preview.tenantId); }));
        const reason = disabledReason(currentProvider, demo);
        issuePanel.replaceChildren(el('h3', { tabIndex: -1 }, preview.environment === 'production' ? 'Confirmar emissão do boleto' : 'Confirmar boleto de teste'), el('div', { class: 'boleto-confirm-summary' }, badge(environmentLabel(preview.environment), preview.environment === 'production' ? 'production' : 'test'), el('strong', {}, money(preview.amountCents)), el('p', {}, preview.tenantName + ' · ' + preview.period), el('p', {}, 'Vencimento em ' + dateLabel(preview.dueDate))), el('p', { class: 'boleto-step-intro' }, preview.environment === 'production' ? 'Ao confirmar, uma cobrança será criada na conta iPag da plataforma para o pagador conferido na prévia.' : 'Ao confirmar, o servidor solicitará um boleto no ambiente de testes da iPag. Ele não representa uma cobrança ou recebimento real.'), reason ? el('div', { class: 'boleto-soft-note', role: 'status' }, reason) : el('div', { class: 'boleto-soft-note' }, 'A emissão é manual e única para esta competência. Ela não confirma pagamento nem ativa cobranças automáticas.'));
      }
      form.addEventListener('submit', async event => {
        event.preventDefault();
        if (busy) return;
        if (terminal) { dialog.close(); return; }
        if (current === 1) { show(2); return; }
        if (current === 2 && disabledReason(currentProvider, demo)) return;
        error.hidden = true;
        if (current === 0) {
          const invalid = [...dataPanel.querySelectorAll('input,select')].find(control => !control.checkValidity());
          if (invalid) { invalid.reportValidity(); return; }
          const amountCents = Math.round(Number(amount.value) * 100);
          if (!Number.isSafeInteger(amountCents) || amountCents < 1) { error.textContent = 'Informe um valor em reais maior que zero.'; error.hidden = false; return; }
          setBusy(true);
          try {
            const data = await api('/admin/tenants/' + encodeURIComponent(tenant.value) + '/boletos/preview', { method: 'POST', data: { period: competence.value, amountCents, dueDate: dueDate.value, description: description.value.trim() } });
            preview = data.preview; currentProvider = data.provider || provider;
            if (!preview?.id || !['sandbox', 'production'].includes(preview.environment) || preview.environment !== currentProvider.environment) throw new Error('A prévia não retornou um ambiente válido. Atualize a lista para conferir.');
            renderPreview(); show(1); await onSaved();
          } catch (caught) { error.textContent = caught.message || 'Não foi possível preparar a prévia.'; error.hidden = false; }
          finally { setBusy(false); }
          return;
        }
        setBusy(true);
        try {
          if (!preview || !Number.isFinite(Date.parse(preview.expiresAt)) || Date.parse(preview.expiresAt) <= Date.now()) throw new Error('A prévia expirou. Conclua esta tela e prepare uma nova prévia para conferir os dados atuais.');
          const data = await api('/admin/tenants/' + encodeURIComponent(preview.tenantId) + '/boletos/' + encodeURIComponent(preview.id) + '/issue', { method: 'POST', data: { confirm: true } });
          const record = data.boleto;
          if (!record?.id) throw new Error('A emissão não retornou uma confirmação válida.');
          terminal = true;
          const reconciliation = needsReview(record);
          issuePanel.replaceChildren(el('h3', { tabIndex: -1 }, reconciliation ? 'Confira a emissão na iPag' : record.environment === 'sandbox' ? 'Boleto de teste preparado' : 'Boleto emitido'), badge(statusLabel(record), reconciliation ? 'attention' : ''), el('p', { class: 'boleto-step-intro' }, reconciliation ? 'O resultado precisa de conferência no provedor. Não emita novamente esta competência.' : 'A emissão não confirma pagamento. Acompanhe a situação pela lista e pela iPag.'), el('dl', { class: 'boleto-preview-facts' }, fact('Cliente', record.tenantName || preview.tenantName), fact('Valor', money(record.amountCents)), fact('Vencimento', dateLabel(record.dueDate || preview.dueDate)), fact('Ambiente', environmentLabel(record.environment))), details(record));
          show(2);
        } catch (caught) {
          terminal = true;
          issuePanel.replaceChildren(el('h3', { tabIndex: -1 }, 'Confira o resultado antes de emitir novamente'), el('p', { class: 'form-error', role: 'alert' }, caught.message || 'Não foi possível confirmar a emissão.'), el('div', { class: 'boleto-soft-note' }, 'A lista será atualizada. Se a situação estiver em conferência, consulte a iPag antes de preparar outra cobrança da mesma competência. Esta tela não tentará emitir novamente.'));
          show(2);
        } finally {
          setBusy(false);
          try { await onSaved(); } catch { toast('Atualize a lista para consultar o resultado da emissão.', true); }
        }
      });
      show(0); dialog.open('Preparar boleto', form, 'FINANCEIRO · EMISSÃO MANUAL'); tenant.focus();
    }

    [client, period, status].forEach(control => control.addEventListener('change', draw));
    draw();
    return root;
  }

  window.PiriturBoletos = Object.freeze({ create });
})();
