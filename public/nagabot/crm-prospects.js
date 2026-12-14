(() => {
  'use strict';

  const stages = [['lead', 'Novo contato'], ['contacted', 'Em conversa'], ['proposal', 'Proposta'], ['paused', 'Pausado'], ['won', 'Negócio fechado'], ['lost', 'Sem interesse']];
  const people = [['not_defined', 'Ainda não definido'], ['pj', 'Pessoa jurídica'], ['pf', 'Pessoa física']];
  const outcomes = [['contacted', 'Conversei com o contato'], ['no_answer', 'Sem resposta'], ['rescheduled', 'Retorno combinado'], ['declined', 'Sem interesse']];
  const label = (options, value) => options.find(([key]) => key === value)?.[1] || value || 'Não informado';
  const money = cents => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(cents / 100);
  const fold = value => String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('pt-BR');
  const nowLocal = () => {
    const parts = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date()).map(part => [part.type, part.value]));
    return `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}`;
  };
  const localLabel = value => /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value || '') ? `${value.slice(8, 10)}/${value.slice(5, 7)}/${value.slice(0, 4)} às ${value.slice(11)}` : 'Sem retorno marcado';
  const timestampLabel = value => Number.isFinite(Date.parse(value)) ? new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', dateStyle: 'short', timeStyle: 'short' }).format(new Date(value)) : 'Data não informada';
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
  const button = (text, action, primary = false) => el('button', { type: 'button', class: 'button ' + (primary ? 'primary' : 'secondary'), onClick: action }, text);
  const field = (text, control, note) => el('label', {}, text, control, note ? el('span', { class: 'field-note' }, note) : null);
  function select(options, selected) { const element = el('select', {}, options.map(([value, text]) => el('option', { value }, text))); element.value = selected; return element; }
  const fact = (title, text) => el('div', {}, el('dt', {}, title), el('dd', {}, text || 'Não informado'));
  const badge = (text, kind = '') => el('span', { class: 'crm-badge ' + kind }, text);
  const dateInput = value => el('input', { type: 'datetime-local', value: value || '', min: '2000-01-01T00:00', max: '2099-12-31T23:59', step: 60 });

  function create({ api, dialog, toast, isCurrent = () => true, mode = 'prospects' }) {
    const root = el('div', { class: 'crm-prospects' });
    let records = [], initialImport = {}, policy = {}, busy = false, loaded = false, disposed = false, detailTicket = 0, dialogTicket = 0;
    const current = () => !disposed && isCurrent();
    const toolbarQuery = el('input', { type: 'search', placeholder: 'Nome, contato ou telefone', maxLength: 160 });
    const toolbarStage = select([['', 'Todas as etapas'], ...stages], '');
    const toolbarPerson = select([['', 'Todos os cadastros'], ...people], '');
    const toolbarReturn = select([['', 'Todos os retornos'], ['due', 'Hoje e atrasados'], ['future', 'Próximos dias'], ['none', 'Sem retorno marcado']], '');
    const headingTitle = el('h1');
    const headingCopy = el('p');
    const metrics = el('div', { class: 'crm-metrics prospect-metrics' });
    const policyPanel = el('section', { class: 'prospect-policy', 'aria-label': 'Proposta comercial do primeiro ano' });
    const importButton = button('Importar lista recebida', openImport);
    const addButton = button('Novo contato', () => openEditor(), true);
    const refresh = button('Atualizar', () => load());
    const feedback = el('p', { class: 'prospect-load-status', role: 'status', 'aria-live': 'polite' });
    const result = el('p', { class: 'crm-result', role: 'status', 'aria-live': 'polite' });
    const cards = el('div', { class: 'crm-grid prospect-grid' });
    root.append(el('div', { class: 'crm-heading' }, el('div', {}, el('p', { class: 'eyebrow' }, 'CRM · PROSPECÇÃO'), headingTitle, headingCopy), el('div', { class: 'prospect-heading-actions' }, importButton, addButton)), metrics, policyPanel,
      el('div', { class: 'crm-toolbar prospect-toolbar' }, field('Buscar contato', toolbarQuery), field('Etapa', toolbarStage), field('Cadastro', toolbarPerson), field('Retorno', toolbarReturn)),
      el('div', { class: 'crm-results-bar' }, result, refresh), feedback, cards);

    function paintPolicy() {
      const general = Number.isSafeInteger(policy.generalAmountCents) ? policy.generalAmountCents : 6000;
      const person = Number.isSafeInteger(policy.personAmountCents) ? policy.personAmountCents : 3000;
      policyPanel.replaceChildren(el('div', {}, el('strong', {}, 'Proposta para os primeiros 12 meses'), el('p', {}, 'Mensalidade fixa a partir da adesão. Ao completar um ano, revise os resultados antes de definir novas condições.')),
        el('div', { class: 'prospect-policy-prices' }, el('span', {}, el('strong', {}, money(general)), ' / mês · plano geral'), el('span', {}, el('strong', {}, money(person)), ' / mês · pessoa física')),
        el('small', {}, 'Condição comercial de referência. Não gera cobrança, não altera assinaturas e não ativa cobrança por clique.'));
    }
    function draw() {
      headingTitle.textContent = mode === 'returns' ? 'Cada retorno, na hora certa.' : 'Da primeira conversa à parceria.';
      headingCopy.textContent = mode === 'returns' ? 'Veja os contatos agendados, registre o que foi conversado e combine o próximo passo.' : 'Organize oportunidades e acompanhe a conversa antes de cadastrar um cliente.';
      const clock = nowLocal(), day = clock.slice(0, 10), open = records.filter(record => !['won', 'lost'].includes(record.stage));
      const due = open.filter(record => record.nextContactAt && record.nextContactAt.slice(0, 10) <= day);
      const future = open.filter(record => record.nextContactAt && record.nextContactAt.slice(0, 10) > day);
      metrics.replaceChildren(...[
        ['Em prospecção', open.length, 'Contatos ainda em acompanhamento'], ['Hoje e atrasados', due.length, 'Agenda de retornos em São Paulo'], ['Próximos dias', future.length, 'Conversas já combinadas'], ['Negócios fechados', records.filter(record => record.stage === 'won').length, 'Sem ativação automática de cliente']
      ].map(([title, value, note]) => el('div', { class: 'crm-metric' }, el('p', {}, title), el('strong', {}, value), el('span', {}, note))));
      const term = fold(toolbarQuery.value.trim());
      const found = records.filter(record => {
        const next = record.nextContactAt || '';
        return (mode !== 'returns' || next && !['won', 'lost'].includes(record.stage))
          && (!term || [record.name, record.contactName, record.email, record.phone].some(value => fold(value).includes(term)))
          && (!toolbarStage.value || record.stage === toolbarStage.value)
          && (!toolbarPerson.value || record.personType === toolbarPerson.value)
          && (!toolbarReturn.value || (toolbarReturn.value === 'due' ? next && next.slice(0, 10) <= day : toolbarReturn.value === 'future' ? next && next.slice(0, 10) > day : !next));
      }).sort((a, b) => (a.nextContactAt || '9999').localeCompare(b.nextContactAt || '9999') || String(a.name).localeCompare(String(b.name), 'pt-BR'));
      result.textContent = `${found.length} ${found.length === 1 ? 'contato' : 'contatos'}${mode === 'returns' ? ' com retorno marcado' : ''}`;
      cards.replaceChildren(...found.map(card));
      if (!found.length && loaded) cards.append(el('div', { class: 'crm-empty' }, el('h3', {}, mode === 'returns' ? 'Nenhum retorno nesta seleção' : records.length ? 'Nenhum contato nesta seleção' : 'Sua próxima parceria começa aqui'), el('p', {}, mode === 'returns' ? 'Marque uma data e um horário no contato para ele aparecer nesta agenda.' : records.length ? 'Ajuste os filtros para encontrar uma oportunidade.' : 'Cadastre um contato ou revise a lista recebida para começar.')));
      importButton.hidden = !initialImport.available;
      importButton.disabled = busy;
      addButton.disabled = busy;
      refresh.disabled = busy;
    }
    async function load() {
      if (busy || !current()) return;
      busy = true; root.setAttribute('aria-busy', 'true'); feedback.textContent = loaded ? 'Atualizando contatos…' : 'Carregando contatos…'; draw();
      try {
        const response = await api('/admin/crm/prospects');
        if (!current()) return;
        records = Array.isArray(response.prospects) ? response.prospects : [];
        initialImport = response.initialImport || {}; policy = response.commercialPolicy || {}; loaded = true;
        feedback.textContent = ''; paintPolicy();
      } catch (error) { if (current()) feedback.textContent = error.message || 'Não foi possível carregar os contatos. Use Atualizar para tentar novamente.'; }
      finally { busy = false; root.setAttribute('aria-busy', 'false'); if (current()) draw(); }
    }
    async function saved(message, ticket) {
      if (!current() || ticket !== dialogTicket) return;
      dialog.close(); toast(message); await load();
    }
    function card(record) {
      const day = nowLocal().slice(0, 10), next = record.nextContactAt || '', due = next && next.slice(0, 10) < day, today = next && next.slice(0, 10) === day;
      const latest = Array.isArray(record.contactHistory) ? record.contactHistory.at(-1) : null;
      const details = button('Detalhes', () => openDetails(record, details));
      return el('article', { class: 'crm-client-card prospect-card' },
        el('div', { class: 'crm-card-heading' }, el('span', { class: 'crm-avatar', 'aria-hidden': 'true' }, String(record.name || 'C').slice(0, 2).toLocaleUpperCase('pt-BR')), el('div', {}, el('h3', {}, record.name), el('p', {}, label(people, record.personType)))),
        el('div', { class: 'crm-card-badges' }, badge(label(stages, record.stage), 'stage-' + record.stage)),
        record.contactName || record.email || record.phone ? el('dl', { class: 'crm-contact-facts' }, record.contactName ? fact('Contato', record.contactName) : null, record.email ? fact('E-mail', record.email) : null, record.phone ? fact('Telefone', record.phone) : null) : el('p', { class: 'prospect-no-contact' }, 'Dados de contato ainda não informados.'),
        el('div', { class: 'crm-next-contact' + (due ? ' overdue' : today ? ' today' : '') }, el('span', {}, 'Próximo retorno'), el('strong', {}, localLabel(next)), next ? el('small', {}, (due ? 'Retorno atrasado · ' : today ? 'Agendado para hoje · ' : '') + 'Horário de São Paulo') : null),
        latest ? el('p', { class: 'prospect-latest' }, el('span', {}, 'Último contato · ' + label(outcomes, latest.outcome)), el('strong', {}, latest.note)) : null,
        el('div', { class: 'crm-card-actions prospect-card-actions' }, button('Registrar contato', () => openContact(record), true), details, button('Editar', () => openEditor(record)),record.phone?button('Atendimento com a PirIA',()=>window.PiriturMerchantOnboarding?.open({prospect:record,api,dialog,toast,isCurrent:current})):null));
    }
    function openEditor(record = null) {
      if (!current()) return;
      const ticket = ++dialogTicket;
      const controls = {
        name: el('input', { value: record?.name || '', required: true, maxLength: 160, autocomplete: 'organization' }),
        personType: select(people, record?.personType || 'not_defined'),
        contactName: el('input', { value: record?.contactName || '', maxLength: 120, autocomplete: 'name' }),
        email: el('input', { type: 'email', value: record?.email || '', maxLength: 254, autocomplete: 'email' }),
        phone: el('input', { type: 'tel', value: record?.phone || '', maxLength: 32, autocomplete: 'tel', placeholder: '(62) 99999-9999' }),
        stage: select(stages, record?.stage || 'lead'), nextContactAt: dateInput(record?.nextContactAt),
        notes: el('textarea', { rows: 4, value: record?.notes || '', maxLength: 2000, placeholder: 'Interesses, contexto e próximo passo da conversa.' })
      };
      const nameValid = () => controls.name.setCustomValidity(controls.name.value.trim() ? '' : 'Informe o nome do contato ou do negócio.');
      controls.name.addEventListener('input', nameValid); nameValid();
      const identity = el('div', { class: 'stack' }, field('Nome do negócio ou da pessoa', controls.name), field('Tipo de cadastro', controls.personType), field('Pessoa de contato (opcional)', controls.contactName), el('div', { class: 'form-grid' }, field('E-mail (opcional)', controls.email), field('Telefone (opcional)', controls.phone)));
      const followup = el('div', { class: 'stack' }, field('Etapa da conversa', controls.stage), field('Próximo retorno (opcional)', controls.nextContactAt, 'Data e hora de São Paulo. Deixe em branco se ainda não combinaram um retorno.'), field('Notas internas', controls.notes));
      const review = el('div', { class: 'stack prospect-review' });
      function updateReview() { review.replaceChildren(el('h3', {}, 'Confira antes de salvar'), el('dl', { class: 'prospect-detail-facts' }, fact('Nome', controls.name.value), fact('Cadastro', label(people, controls.personType.value)), fact('Etapa', label(stages, controls.stage.value)), fact('Próximo retorno', localLabel(controls.nextContactAt.value))), el('p', {}, 'Este contato fica somente na prospecção. O cadastro não cria acesso, ativa parceria nem gera cobrança.')); }
      Object.values(controls).forEach(control => { control.addEventListener('input', updateReview); control.addEventListener('change', updateReview); }); updateReview();
      const form = dialog.guidedForm([{ label: 'Contato', panel: identity }, { label: 'Próximo passo', panel: followup }, { label: 'Conferir', panel: review }], 'Salvar contato', async () => {
        if (!current()) return;
        await api('/admin/crm/prospects' + (record ? '/' + encodeURIComponent(record.id) : ''), { method: record ? 'PUT' : 'POST', data: Object.fromEntries(Object.entries(controls).map(([key, control]) => [key, control.value.trim()])) });
        await saved(record ? 'Contato atualizado.' : 'Contato cadastrado na prospecção.', ticket);
      });
      form.classList.add('crm-wizard', 'prospect-wizard'); dialog.open(record ? 'Editar contato' : 'Novo contato', form, 'PROSPECÇÃO · PIRITUR'); controls.name.focus();
    }
    function openContact(record) {
      if (!current()) return;
      const ticket = ++dialogTicket;
      const outcome = select(outcomes, 'contacted'), note = el('textarea', { rows: 4, required: true, minLength: 5, maxLength: 2000, placeholder: 'O que foi conversado? Qual o próximo passo?' }), nextContact = dateInput(record.nextContactAt);
      const summary = el('div', { class: 'stack prospect-review' });
      function sync() {
        nextContact.required = outcome.value === 'rescheduled';
        note.setCustomValidity(note.value.trim().length >= 5 ? '' : 'Descreva o contato com pelo menos 5 caracteres.');
        summary.replaceChildren(el('h3', {}, record.name), el('dl', { class: 'prospect-detail-facts' }, fact('Resultado', label(outcomes, outcome.value)), fact('Próximo retorno', localLabel(nextContact.value))), el('p', { class: 'prospect-note-full' }, note.value || 'Descreva o que foi conversado.'), el('small', {}, 'O registro entra no histórico interno. Nenhuma mensagem é enviada ao contato.'));
      }
      [outcome, note, nextContact].forEach(control => { control.addEventListener('input', sync); control.addEventListener('change', sync); }); sync();
      const conversation = el('div', { class: 'stack' }, field('Como foi o contato?', outcome), field('Resumo da conversa', note));
      const schedule = el('div', { class: 'stack' }, field('Próximo retorno', nextContact, 'Data e hora de São Paulo. Apague a data para concluir sem novo agendamento.'), el('p', { class: 'crm-step-intro' }, 'O resultado e o novo retorno ficam registrados no histórico deste contato.'));
      const form = dialog.guidedForm([{ label: 'Conversa', panel: conversation }, { label: 'Retorno', panel: schedule }, { label: 'Conferir', panel: summary }], 'Registrar contato', async () => {
        if (!current()) return;
        await api('/admin/crm/prospects/' + encodeURIComponent(record.id) + '/contacts', { method: 'POST', data: { outcome: outcome.value, note: note.value.trim(), nextContactAt: nextContact.value } });
        await saved('Contato registrado no histórico.', ticket);
      });
      form.classList.add('crm-wizard', 'prospect-wizard'); dialog.open('Registrar contato', form, record.name); outcome.focus();
    }
    async function openDetails(record, control) {
      if (!current() || control.disabled) return;
      control.disabled = true;
      const ticket = ++detailTicket;
      try {
        const response = await api('/admin/crm/prospects/' + encodeURIComponent(record.id));
        if (!current() || ticket !== detailTicket) return;
        if (!response.prospect || response.prospect.id !== record.id || !Array.isArray(response.prospect.contactHistory)) throw new Error('Não foi possível conferir o histórico deste contato.');
        showDetails(response.prospect);
      } catch (error) { if (current() && ticket === detailTicket) toast(error.message || 'Não foi possível carregar o histórico.', true); }
      finally { control.disabled = false; }
    }
    function showDetails(record) {
      dialogTicket++;
      const history = Array.isArray(record.contactHistory) ? [...record.contactHistory].reverse() : [];
      const content = el('div', { class: 'stack prospect-details' },
        el('dl', { class: 'prospect-detail-facts' }, fact('Cadastro', label(people, record.personType)), fact('Etapa', label(stages, record.stage)), fact('Próximo retorno', localLabel(record.nextContactAt)), fact('Criado em', timestampLabel(record.createdAt))),
        record.notes ? el('section', { class: 'prospect-detail-notes' }, el('h3', {}, 'Notas internas'), el('p', {}, record.notes)) : null,
        el('section', {}, el('h3', {}, 'Histórico de contatos'), history.length ? el('ol', { class: 'prospect-history' }, history.map(item => el('li', {}, el('div', {}, el('strong', {}, label(outcomes, item.outcome)), el('time', { dateTime: item.at }, timestampLabel(item.at))), el('p', {}, item.note), item.nextContactAt ? el('small', { class: 'prospect-history-return' }, 'Retorno combinado: ' + localLabel(item.nextContactAt) + ' · São Paulo') : null))) : el('p', {}, 'Nenhum contato registrado ainda.')),
        el('div', { class: 'dialog-actions' }, button('Fechar', () => dialog.close()), button('Registrar contato', () => { dialog.close(); openContact(record); }, true)));
      dialog.open(record.name, content, 'HISTÓRICO · PROSPECÇÃO');
    }
    function openImport() {
      if (!current() || !initialImport.available) return;
      const ticket = ++dialogTicket;
      const count = Number.isInteger(initialImport.count) ? initialImport.count : 0;
      const names = Array.isArray(initialImport.names) ? initialImport.names : [];
      const error = el('p', { class: 'form-error', role: 'alert', hidden: true });
      let sending = false;
      const cancel = button('Voltar', () => dialog.close());
      const confirm = el('button', { class: 'button primary', type: 'submit' }, 'Importar contatos');
      const form = el('form', { class: 'stack prospect-import' }, el('p', {}, `Revise os ${count} nomes recebidos. Serão criados apenas os contatos desta lista que ainda não foram importados.`), el('ul', { class: 'prospect-import-names' }, names.map(name => el('li', {}, name))),
        el('div', { class: 'crm-billing-note' }, el('strong', {}, 'Somente nomes, na etapa Novo contato.'), el('p', {}, 'Não há telefones inventados, acessos, parceria ativa ou cobrança. Você completa os dados conforme conversar com cada negócio.')), error, el('div', { class: 'dialog-actions' }, cancel, confirm));
      form.addEventListener('submit', async event => {
        event.preventDefault(); if (sending || !current()) return;
        sending = true; confirm.disabled = true; cancel.disabled = true; error.hidden = true;
        try { const response = await api('/admin/crm/prospects/import-initial', { method: 'POST', data: { confirm: true } }); await saved(`${Number.isInteger(response.created) ? response.created : 0} contatos adicionados. Os já importados foram preservados.`, ticket); }
        catch (failure) { if (current() && ticket === dialogTicket) { error.textContent = failure.message; error.hidden = false; } }
        finally { sending = false; confirm.disabled = false; cancel.disabled = false; }
      });
      dialog.open('Importar lista recebida', form, 'CONFERIR · PROSPECÇÃO');
    }
    toolbarQuery.addEventListener('input', draw);
    [toolbarStage, toolbarPerson, toolbarReturn].forEach(control => control.addEventListener('change', draw));
    paintPolicy(); draw();
    return { element: root, setMode(value) { detailTicket++; dialogTicket++; mode = value === 'returns' ? 'returns' : 'prospects'; draw(); if (!loaded && !busy) load(); }, dispose() { detailTicket++; dialogTicket++; disposed = true; } };
  }
  window.PiriturProspects = Object.freeze({ create });
})();
