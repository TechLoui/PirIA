(() => {
  'use strict';

  const stages = [['lead', 'Novo contato'], ['contacted', 'Em conversa'], ['proposal', 'Proposta'], ['active', 'Cliente ativo'], ['paused', 'Pausado']];
  const paymentMethods = [['not_defined', 'Não definida'], ['boleto', 'Boleto'], ['pix', 'Pix'], ['credit_card', 'Cartão de crédito']];
  const stageLabel = value => stages.find(([id]) => id === value)?.[1] || 'Novo contato';
  const paymentLabel = value => paymentMethods.find(([id]) => id === value)?.[1] || 'Não definida';
  const normalized = value => String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('pt-BR');
  const today = () => { const parts = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date()).map(part => [part.type, part.value])); return `${parts.year}-${parts.month}-${parts.day}`; };
  const dateLabel = value => /^\d{4}-\d{2}-\d{2}$/.test(value || '') ? new Date(value + 'T12:00:00').toLocaleDateString('pt-BR') : 'Sem data marcada';
  const money = cents => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(cents / 100);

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
  const button = (label, onClick, primary = false) => el('button', { class: 'button ' + (primary ? 'primary' : 'secondary'), type: 'button', onClick }, label);
  const field = (label, control, note) => el('label', {}, label, control, note ? el('span', { class: 'field-note' }, note) : null);
  function select(options, value) { const control = el('select', {}, options.map(([key, text]) => el('option', { value: key }, text))); control.value = value; return control; }
  const badge = (label, style = '') => el('span', { class: 'crm-badge ' + style }, label);
  const fact = (label, value, className = '') => el('div', { class: className }, el('dt', {}, label), el('dd', {}, value));
  const art = name => window.PiriturIcons?.has(name) ? window.PiriturIcons.create(name, 'crm-art') : null;

  function create({ profiles = [], api, dialog, onSaved, addClient, openBilling, selectedTenant = '', clearScope, isCurrent = () => true, toast, initialView = 'clients', onViewChange = () => {} }) {
    const allProfiles = Array.isArray(profiles) ? profiles : [];
    const scoped = selectedTenant ? allProfiles.filter(profile => profile.tenantId === selectedTenant) : allProfiles;
    const currentDay = today();
    let stage = '';
    const root = el('div', { class: 'crm-page' });
    const query = el('input', { type: 'search', placeholder: 'Nome, contato, e-mail ou telefone', maxLength: 160 });
    const personType = select([['', 'PF e PJ'], ['pf', 'Pessoa física'], ['pj', 'Pessoa jurídica']], '');
    const partnership = select([['', 'Todas as parcerias'], ['active', 'Parceiros ativos'], ['inactive', 'Sem parceria ativa'], ['featured', 'Em destaque']], '');
    const followUp = select([['', 'Todos os contatos'], ['due', 'Hoje e atrasados'], ['scheduled', 'Contato agendado'], ['none', 'Sem próximo contato']], '');
    const extraFiltersLabel = el('summary', {}, 'Mais filtros');
    const extraFilters = el('details', { class: 'crm-extra-filters' }, extraFiltersLabel, el('div', { class: 'crm-advanced-controls' }, field('Tipo de cadastro', personType), field('Parceria', partnership), field('Próximo contato', followUp)));
    const cards = el('div', { class: 'crm-grid' });
    const result = el('p', { class: 'crm-result', role: 'status', 'aria-live': 'polite' });
    const pipeline = el('div', { class: 'crm-pipeline', role: 'group', 'aria-label': 'Filtrar etapa do relacionamento' });
    const stageButtons = [['', 'Todos'], ...stages].map(([key, label]) => {
      const count = key ? scoped.filter(profile => profile.stage === key).length : scoped.length;
      const control = el('button', { type: 'button', class: 'crm-stage' + (key === stage ? ' selected' : ''), 'aria-pressed': key === stage ? 'true' : 'false', onClick: () => {
        stage = key;
        stageButtons.forEach(([value, item]) => { item.classList.toggle('selected', value === stage); item.setAttribute('aria-pressed', String(value === stage)); });
        draw();
      } }, el('span', {}, label), el('strong', {}, count));
      return [key, control];
    });
    pipeline.append(...stageButtons.map(([, control]) => control));

    const metrics = [
      ['Relacionamentos', scoped.length, 'Pessoas e empresas cadastradas'],
      ['Próximos contatos', scoped.filter(profile => profile.nextContactDate && profile.nextContactDate <= currentDay).length, 'Agendados para hoje ou atrasados'],
      ['Parceiros ativos', scoped.filter(profile => profile.partnerStatus === 'active').length, 'Parceria comercial em atividade'],
      ['Selecionados para destaque', scoped.filter(profile => profile.partnerStatus === 'active' && profile.isFeatured).length, 'Publicação depende da ficha vinculada e ativa']
    ];
    root.append(
      el('div', { class: 'crm-heading' }, el('div', {}, el('p', { class: 'eyebrow' }, 'RELACIONAMENTO · PIRITUR'), el('h1', {}, 'Clientes e parceiros'), el('p', {}, 'Acompanhe as parcerias e o próximo passo de cada contato.')), button('Cadastrar cliente', addClient, true)),
      el('div', { class: 'crm-metrics' }, metrics.map(([label, total, note], index) => el('div', { class: 'crm-metric' }, el('div', { class: 'crm-metric-heading' }, el('p', {}, label), art(['clients', 'calendar', 'crm', 'city'][index])), el('strong', {}, total), el('span', {}, note)))),
      ...(selectedTenant ? [el('div', { class: 'crm-scope' }, el('span', {}, 'Espaço selecionado: ', el('strong', {}, scoped[0]?.tenantName || 'cliente')), button('Ver todos os clientes', clearScope))] : []),
      el('section', { class: 'crm-workspace', 'aria-labelledby': 'crm-pipeline-title' }, el('div', { class: 'crm-section-heading' }, el('div', {}, el('h2', { id: 'crm-pipeline-title' }, 'Seu fluxo de relacionamento'), el('p', {}, 'Escolha uma etapa para acompanhar os clientes.')), el('span', { class: 'crm-private-note' }, 'Uso interno da administração')), pipeline,
        el('div', { class: 'crm-toolbar' }, field('Buscar relacionamento', query), extraFilters),
        el('div', { class: 'crm-results-bar' }, result, button('Limpar filtros', () => {
          query.value = ''; personType.value = ''; partnership.value = ''; followUp.value = ''; stage = '';
          stageButtons.forEach(([key, item]) => { item.classList.toggle('selected', !key); item.setAttribute('aria-pressed', String(!key)); });
          draw(); query.focus();
        })), cards),
      el('p', { class: 'crm-footnote' }, 'A preferência de pagamento é apenas uma informação de cadastro. Planos, vencimentos e cobranças são gerenciados no Financeiro.')
    );

    function draw() {
      const activeFilters = [personType.value, partnership.value, followUp.value].filter(Boolean).length;
      extraFiltersLabel.textContent = activeFilters ? 'Mais filtros · ' + activeFilters + (activeFilters === 1 ? ' ativo' : ' ativos') : 'Mais filtros';
      const term = normalized(query.value.trim());
      const matches = scoped.filter(profile => {
        const search = [profile.tenantName, profile.legalName, profile.contactName, profile.email, profile.phone].map(normalized).join(' ');
        const phoneTerm = query.value.replace(/\D/g, '');
        const phoneMatch = phoneTerm.length >= 3 && /^[\d+().\s-]+$/.test(query.value) && String(profile.phone || '').replace(/\D/g, '').includes(phoneTerm);
        return (!term || search.includes(term) || phoneMatch) && (!stage || profile.stage === stage) && (!personType.value || profile.personType === personType.value)
          && (!partnership.value || (partnership.value === 'featured' ? profile.partnerStatus === 'active' && profile.isFeatured : profile.partnerStatus === partnership.value))
          && (!followUp.value || (followUp.value === 'due' ? profile.nextContactDate && profile.nextContactDate <= currentDay : followUp.value === 'scheduled' ? !!profile.nextContactDate : !profile.nextContactDate));
      }).sort((a, b) => (a.nextContactDate || '9999').localeCompare(b.nextContactDate || '9999') || String(a.tenantName).localeCompare(String(b.tenantName), 'pt-BR'));
      result.textContent = `${matches.length} ${matches.length === 1 ? 'relacionamento' : 'relacionamentos'}${stage ? ' · ' + stageLabel(stage) : ''}`;
      cards.replaceChildren(...matches.map(profile => card(profile)));
      if (!matches.length) cards.append(el('div', { class: 'crm-empty' }, el('h3', {}, scoped.length ? 'Nenhum relacionamento nesta seleção' : 'Comece pelo cadastro de um cliente'), el('p', {}, scoped.length ? 'Ajuste as etapas ou limpe os filtros para encontrar o cliente.' : 'Depois do cadastro, organize os contatos, o estágio comercial e as informações da parceria.'), !scoped.length ? button('Cadastrar cliente', addClient, true) : null));
    }

    function card(profile) {
      const due = profile.nextContactDate && profile.nextContactDate < currentDay;
      const dueToday = profile.nextContactDate === currentDay;
      const edit = button('Editar relacionamento', async () => {
        edit.disabled = true;
        try {
          const data = await api('/admin/tenants/' + encodeURIComponent(profile.tenantId) + '/crm');
          if (isCurrent() && currentView === 'clients') openEditor(data.profile || profile);
        } catch (error) { toast(error.message, true); }
        finally { edit.disabled = false; }
      }, true);
      return el('article', { class: 'crm-client-card' + (due ? ' is-overdue' : '') },
        el('div', { class: 'crm-card-heading' }, el('span', { class: 'crm-avatar', 'aria-hidden': 'true' }, art(profile.personType === 'pf' ? 'users' : 'clients') || String(profile.tenantName || 'C').trim().slice(0, 2).toLocaleUpperCase('pt-BR')), el('div', {}, el('h3', {}, profile.tenantName || profile.legalName), el('p', {}, profile.personType === 'pf' ? 'Pessoa física' : 'Pessoa jurídica', profile.legalName && profile.legalName !== profile.tenantName ? ' · ' + profile.legalName : ''))),
        el('div', { class: 'crm-card-badges' }, badge(stageLabel(profile.stage), 'stage-' + profile.stage), badge(profile.partnerStatus === 'active' ? 'Parceiro ativo' : 'Sem parceria ativa', profile.partnerStatus === 'active' ? 'partner' : ''), profile.partnerStatus === 'active' && profile.isFeatured ? badge('Destaque no início', 'featured') : null),
        profile.contactName || profile.phone || profile.email ? el('div', { class: 'crm-contact-brief' }, profile.contactName ? el('strong', {}, profile.contactName) : null, el('span', {}, profile.phone || profile.email || '')) : null,
        profile.nextContactDate ? el('div', { class: 'crm-next-contact' + (due ? ' overdue' : dueToday ? ' today' : '') }, art('calendar'), el('span', {}, due ? 'Contato atrasado' : dueToday ? 'Contato hoje' : 'Próximo contato'), el('strong', {}, dateLabel(profile.nextContactDate))) : null,
        el('div', { class: 'crm-commercial-summary' }, el('div', {}, el('span', {}, 'Proposta mensal'), el('strong', {}, money(profile.commercialTerms?.amountCents || (profile.personType === 'pf' ? 3000 : 6000)) + ' / mês'))),
        el('details', { class: 'crm-client-details' }, el('summary', {}, 'Contato e condições'), el('dl', { class: 'crm-contact-facts' }, fact('Contato', profile.contactName || 'Não informado'), fact('E-mail', profile.email || 'Não informado'), fact('Telefone', profile.phone || 'Não informado'), fact('Próximo contato', dateLabel(profile.nextContactDate))), el('div', { class: 'crm-payment-preference' }, el('span', {}, 'Pagamento preferido'), el('strong', {}, paymentLabel(profile.paymentMethod))), el('p', { class: 'crm-review-note' }, 'Proposta para os primeiros 12 meses. ', profile.commercialTerms?.reviewDate ? (profile.commercialTerms.reviewRequired ? 'Revisão pendente desde ' : 'Revisão em ') + dateLabel(profile.commercialTerms.reviewDate) : 'A data de adesão define a revisão anual.')),
        el('div', { class: 'crm-card-actions' }, edit, button('Gerenciar assinatura', () => openBilling(profile.tenantId)))
      );
    }

    function openEditor(profile) {
      const controls = {
        personType: select([['pj', 'Pessoa jurídica (PJ)'], ['pf', 'Pessoa física (PF)']], profile.personType || 'pj'),
        legalName: el('input', { value: profile.legalName || profile.tenantName || '', required: true, maxLength: 160, autocomplete: 'organization' }),
        document: el('input', { value: '', maxLength: 18, autocomplete: 'off', spellcheck: false, autocapitalize: 'characters' }),
        removeDocument: el('input', { type: 'checkbox', checked: false }),
        contactName: el('input', { value: profile.contactName || '', maxLength: 120, autocomplete: 'name' }),
        email: el('input', { type: 'email', value: profile.email || '', maxLength: 254, autocomplete: 'email', pattern: '[^\\s@]+@[^\\s@]+\\.[^\\s@]+', placeholder: 'contato@empresa.com.br' }),
        phone: el('input', { type: 'tel', value: profile.phone || '', maxLength: 32, autocomplete: 'tel', placeholder: '(62) 99999-9999' }),
        stage: select(stages, profile.stage || 'lead'),
        nextContactDate: el('input', { type: 'date', value: profile.nextContactDate || '', min: '2000-01-01', max: '2100-12-31' }),
        commercialStartDate: el('input', { type: 'date', value: profile.commercialStartDate || '', min: '2000-01-01', max: '2099-12-31' }),
        notes: el('textarea', { rows: 5, maxLength: 2000, value: profile.notes || '', placeholder: 'Contexto da conversa, necessidades do cliente e próximo passo.' }),
        partnerStatus: select([['inactive', 'Sem parceria ativa'], ['active', 'Parceiro ativo']], profile.partnerStatus || 'inactive'),
        isFeatured: el('input', { type: 'checkbox', checked: profile.isFeatured === true && profile.partnerStatus === 'active' }),
        paymentMethod: select(paymentMethods, profile.paymentMethod || 'not_defined'),
        startTrial:el('input',{type:'checkbox',disabled:Boolean(profile.trialStartedAt)}),
        commercialPaidUntil:el('input',{type:'date',value:profile.commercialPaidUntil||'',min:'2000-01-01',max:'2099-12-31'}),
        commercialPaymentNote:el('textarea',{rows:2,maxLength:500,value:profile.commercialPaymentNote||'',placeholder:'Referência do pagamento já conferido pela administração.'})
      };
      const savedAddress = profile.billingAddress && typeof profile.billingAddress === 'object' ? profile.billingAddress : {};
      const addressControls = Object.fromEntries([
        ['street', { maxLength: 120, autocomplete: 'address-line1', placeholder: 'Rua, avenida ou logradouro' }],
        ['number', { maxLength: 20, placeholder: 'Número ou S/N' }],
        ['complement', { maxLength: 80, autocomplete: 'address-line2', placeholder: 'Apartamento, sala, lote…' }],
        ['district', { maxLength: 80, placeholder: 'Bairro' }],
        ['city', { maxLength: 100, autocomplete: 'address-level2', placeholder: 'Cidade' }],
        ['state', { maxLength: 2, minLength: 2, autocomplete: 'address-level1', placeholder: 'GO', pattern: '(?:AC|AL|AP|AM|BA|CE|DF|ES|GO|MA|MT|MS|MG|PA|PB|PR|PE|PI|RJ|RN|RS|RO|RR|SC|SP|SE|TO)' }],
        ['zipcode', { maxLength: 9, autocomplete: 'postal-code', inputMode: 'numeric', placeholder: '00000-000', pattern: '[0-9]{5}-?[0-9]{3}' }]
      ].map(([key, attributes]) => [key, el('input', { value: typeof savedAddress[key] === 'string' ? savedAddress[key] : '', ...attributes })]));
      const addressValues = () => Object.fromEntries(Object.entries(addressControls).map(([key, control]) => [key, key === 'zipcode' ? control.value.replace(/\D/g, '') : key === 'state' ? control.value.trim().toUpperCase() : control.value.trim()]));
      const initialAddress = JSON.stringify(addressValues());
      addressControls.state.addEventListener('input', () => { addressControls.state.value = addressControls.state.value.toUpperCase(); });
      addressControls.zipcode.addEventListener('input', () => { addressControls.zipcode.value = addressControls.zipcode.value.replace(/[^\d-]/g, ''); });
      const nameText = el('span');
      const documentText = el('span');
      const documentNote = el('span', { class: 'field-note' });
      const clearDocument = el('label', { class: 'crm-checkbox', hidden: !profile.documentConfigured }, controls.removeDocument, 'Remover o documento salvo');
      function syncDocument() {
        const isPF = controls.personType.value === 'pf';
        nameText.textContent = isPF ? 'Nome completo' : 'Razão social';
        documentText.textContent = (isPF ? 'CPF' : 'CNPJ') + ' (opcional)';
        controls.legalName.autocomplete = isPF ? 'name' : 'organization';
        controls.document.inputMode = isPF ? 'numeric' : 'text';
        controls.document.placeholder = controls.personType.value === profile.personType && profile.documentConfigured ? profile.documentMasked : isPF ? '000.000.000-00' : '00.AAA.000/AAAA-00';
        documentNote.textContent = profile.documentConfigured ? 'O documento salvo aparece apenas mascarado. Deixe em branco para mantê-lo ou marque a opção de remoção.' : 'Informe somente se necessário para o cadastro. O documento será exibido mascarado.';
        if (!isPF) documentNote.textContent += ' CNPJ aceita letras e números.';
        controls.document.disabled = controls.removeDocument.checked;
        const documentValue = controls.document.value.replace(/[.\-/\s]/g, '');
        const validDocument = isPF ? /^\d{11}$/.test(documentValue) : /^[A-Za-z0-9]{12}\d{2}$/.test(documentValue);
        const typeChanged = profile.documentConfigured && controls.personType.value !== profile.personType;
        const error = !controls.removeDocument.checked && (controls.document.value.trim() && !validDocument ? isPF ? 'Informe um CPF com 11 dígitos.' : 'Informe um CNPJ com 12 letras ou números e 2 dígitos finais.' : typeChanged && !documentValue ? 'Ao alterar PF ou PJ, informe o novo documento ou remova o documento salvo.' : '');
        controls.document.setCustomValidity(error);
      }
      controls.personType.addEventListener('change', syncDocument);
      controls.document.addEventListener('input', syncDocument);
      controls.removeDocument.addEventListener('change', syncDocument);
      const syncPhone = () => { const value = controls.phone.value.trim(); controls.phone.setCustomValidity(value && (/[^\d+().\s-]/.test(value) || !/^\d{11,13}$/.test(value.replace(/\D/g, ''))) ? 'Informe DDD e telefone com 11 a 13 dígitos. Para telefone fixo, inclua o código 55.' : ''); };
      const syncName = () => controls.legalName.setCustomValidity(controls.legalName.value.trim() ? '' : 'Informe o nome completo ou a razão social.');
      controls.phone.addEventListener('input', syncPhone);
      controls.legalName.addEventListener('input', syncName);
      const syncPartnership = () => { controls.isFeatured.disabled = controls.partnerStatus.value !== 'active'; if (controls.isFeatured.disabled) controls.isFeatured.checked = false; };
      controls.partnerStatus.addEventListener('change', syncPartnership);
      syncDocument(); syncPartnership(); syncPhone(); syncName();
      const identity = el('div', { class: 'stack' }, el('p', { class: 'crm-step-intro' }, 'Confira quem é o cliente e como falar com ele.'), field('Tipo de cadastro', controls.personType), field(nameText, controls.legalName), el('label', {}, documentText, controls.document, documentNote), clearDocument, field('Pessoa de contato', controls.contactName), el('div', { class: 'form-grid' }, field('E-mail', controls.email), field('Telefone', controls.phone, 'DDD e número. Para telefone fixo, inclua 55.')));
      const address = el('div', { class: 'stack' }, el('p', { class: 'crm-step-intro' }, 'Informe o endereço usado na cobrança. Você pode concluir o CRM com estes campos em branco; a emissão de boleto exige o endereço completo.'), field('Rua ou avenida (opcional)', addressControls.street), el('div', { class: 'form-grid' }, field('Número (opcional)', addressControls.number), field('Complemento (opcional)', addressControls.complement)), field('Bairro (opcional)', addressControls.district), field('Cidade (opcional)', addressControls.city), el('div', { class: 'form-grid crm-address-short' }, field('UF (opcional)', addressControls.state, 'Sigla do estado, com duas letras.'), field('CEP (opcional)', addressControls.zipcode, '8 dígitos.')));
      const offer = el('div', { class: 'crm-billing-note' });
      const updateOffer = () => offer.replaceChildren(el('strong', {}, `${money(controls.personType.value === 'pf' ? 3000 : 6000)} / mês nos primeiros 12 meses`), el('p', {}, 'Condição comercial de referência. Após um ano da adesão, revise os resultados antes de definir novas condições. Não há cobrança por clique automática e esta edição não altera a assinatura.'));
      controls.personType.addEventListener('change', updateOffer); updateOffer();
      const commercial = el('div', { class: 'stack' }, el('p', { class: 'crm-step-intro' }, 'Defina o momento da relação e o próximo passo da conversa.'), field('Etapa do relacionamento', controls.stage), field('Próximo contato', controls.nextContactDate, 'Deixe em branco se ainda não houver uma data combinada.'), field('Data de adesão (opcional)', controls.commercialStartDate, 'A revisão comercial será marcada para 12 meses depois. Preencha somente quando a adesão estiver definida.'), offer, field('Notas internas', controls.notes, 'Registre apenas o necessário para acompanhar o relacionamento.'));
      const partnershipPanel = el('div', { class: 'stack' }, el('p', { class: 'crm-step-intro' }, 'Organize a parceria e a preferência de pagamento.'), field('Situação da parceria', controls.partnerStatus), el('label', { class: 'crm-checkbox crm-featured-choice' }, controls.isFeatured, el('span', {}, el('strong', {}, 'Destacar na página inicial'), el('small', {}, 'Disponível para parceiros ativos.'))), field('Forma de pagamento preferida', controls.paymentMethod), el('div', { class: 'crm-billing-note' }, el('strong', {}, 'Este cadastro não gera cobrança.'), el('p', {}, 'Boleto, Pix e cartão são preferências. Gerencie o plano, a assinatura e os vencimentos na área Financeiro.')));
      partnershipPanel.append(el('div',{class:'crm-billing-note'},el('strong',{},'Visibilidade no guia e na PirIA'),el('p',{},'Aparece durante os 15 dias de teste ou enquanto o pagamento estiver válido. Ativar a parceria não comprova pagamento.'),profile.trialStartedAt?el('p',{},'Teste iniciado em '+new Date(profile.trialStartedAt).toLocaleDateString('pt-BR')+' · termina em '+new Date(profile.trialEndsAt).toLocaleString('pt-BR')):field('Iniciar teste de 15 dias',controls.startTrial,'Exige cliente ativo, parceria ativa e perfil revisado publicado. O teste pode ser concedido uma única vez.'),field('Pagamento conferido até',controls.commercialPaidUntil,'Preencha somente após conferir o pagamento. Não gera cobrança nem modifica a assinatura.'),field('Referência da conferência',controls.commercialPaymentNote)));
      const form = dialog.guidedForm([{ label: 'Cadastro', panel: identity }, { label: 'Endereço de cobrança', panel: address }, { label: 'Comercial', panel: commercial }, { label: 'Parceria', panel: partnershipPanel }], 'Salvar relacionamento', async () => {
        const data = Object.fromEntries(['personType', 'legalName', 'contactName', 'email', 'phone', 'stage', 'nextContactDate', 'commercialStartDate', 'notes', 'partnerStatus', 'paymentMethod'].map(key => [key, controls[key].value.trim()]));
        data.isFeatured = controls.partnerStatus.value === 'active' && controls.isFeatured.checked;
        if(controls.startTrial.checked&&!controls.startTrial.disabled)data.startTrial=true;
        data.commercialPaidUntil=controls.commercialPaidUntil.value;
        data.commercialPaymentNote=controls.commercialPaymentNote.value.trim();
        const billingAddress = addressValues();
        if (JSON.stringify(billingAddress) !== initialAddress) data.billingAddress = billingAddress;
        if (controls.removeDocument.checked) data.document = '';
        else if (controls.document.value.trim()) data.document = controls.document.value.trim();
        await api('/admin/tenants/' + encodeURIComponent(profile.tenantId) + '/crm', { method: 'PUT', data });
        if (!isCurrent()) return;
        dialog.close();
        await onSaved();
        toast('Relacionamento atualizado.');
      });
      form.classList.add('crm-wizard');
      dialog.open('Editar relacionamento', form, profile.tenantName || 'CRM · PIRITUR');
      controls.personType.focus();
    }

    query.addEventListener('input', draw);
    [personType, partnership, followUp].forEach(control => control.addEventListener('change', draw));
    draw();
    const shell = el('div', { class: 'crm-shell' });
    const navigation = el('nav', { class: 'crm-view-nav', 'aria-label': 'Áreas do CRM' });
    const content = el('div', { class: 'crm-view-content' });
    let currentView = ['clients', 'prospects', 'returns'].includes(initialView) ? initialView : 'clients', prospects;
    const controls = [['clients', 'Clientes'], ['prospects', 'Prospecção'], ['returns', 'Retornos']].map(([key, title]) => {
      const control = button(title, () => showView(key));
      navigation.append(control); return [key, control];
    });
    function showView(value) {
      currentView = value; onViewChange(value);
      controls.forEach(([key, control]) => { control.classList.toggle('selected', key === value); control.setAttribute('aria-pressed', String(key === value)); });
      if (value === 'clients') content.replaceChildren(root);
      else if (window.PiriturProspects) {
        prospects ||= window.PiriturProspects.create({ api, dialog, toast, isCurrent: () => isCurrent() && currentView !== 'clients' });
        content.replaceChildren(prospects.element); prospects.setMode(value);
      } else content.replaceChildren(el('div', { class: 'crm-empty' }, el('h3', {}, 'Atualize a central'), el('p', {}, 'Atualize a página para carregar a área de prospecção.')));
    }
    shell.append(navigation, content); showView(currentView); return shell;
  }

  window.PiriturCRM = Object.freeze({ create });
})();
