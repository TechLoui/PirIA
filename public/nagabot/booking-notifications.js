(() => {
  'use strict';
  const MAX_LENGTH = 1800;
  const DEFAULT_TEMPLATE = 'Olá, {nome}! Sua reserva na {pousada} está confirmada.\n\nReserva: {codigo_reserva}\nEntrada: {entrada}\nSaída: {saida}\nAcomodação: {acomodacao}\n\nEsperamos você!';
  const VARIABLES = [['nome', 'Nome do hóspede'], ['pousada', 'Estabelecimento'], ['codigo_reserva', 'Código da reserva'], ['entrada', 'Entrada'], ['saida', 'Saída'], ['acomodacao', 'Acomodação']];
  const REQUIRED = ['codigo_reserva', 'entrada', 'saida'];
  const EXAMPLE = { nome: 'Marina', pousada: 'Pousada do Cerrado', codigo_reserva: 'EXEMPLO-123', entrada: '10/12/2026', saida: '12/12/2026', acomodacao: 'Suíte Jardim' };
  function el(tag, attrs = {}, ...children) {
    const node = document.createElement(tag);
    for (const [key, value] of Object.entries(attrs)) {
      if (key === 'class') node.className = value;
      else if (key.startsWith('on') && typeof value === 'function') node.addEventListener(key.slice(2).toLowerCase(), value);
      else if (key in node && !key.startsWith('aria-') && key !== 'role') node[key] = value;
      else node.setAttribute(key, String(value));
    }
    for (const child of children.flat(Infinity)) if (child !== null && child !== undefined && child !== false) node.append(child instanceof Node ? child : document.createTextNode(String(child)));
    return node;
  }
  const button = (label, action, primary = false, attrs = {}) => el('button', { type: 'button', class: 'button ' + (primary ? 'primary' : 'secondary'), onClick: action, ...attrs }, label);
  const badge = (label, kind = '') => el('span', { class: 'bn-badge ' + kind }, label);
  const instant = value => {
    const date = new Date(value);
    return value && Number.isFinite(date.getTime()) ? new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', dateStyle: 'short', timeStyle: 'short' }).format(date) : 'Data não informada';
  };
  function validation(template) {
    if (!template.trim()) return 'Escreva a mensagem de confirmação.';
    if (template.length > MAX_LENGTH) return 'A mensagem pode ter até 1.800 caracteres.';
    const remaining = template.replace(/\{([^{}]*)\}/g, (token, name) => VARIABLES.some(([key]) => key === name) ? '' : token);
    if (/[{}]/.test(remaining)) return 'Use os campos disponíveis abaixo, sem alterar o texto entre chaves.';
    const missing = REQUIRED.filter(name => !template.includes('{' + name + '}'));
    if (missing.length) return 'Inclua os campos obrigatórios: ' + missing.map(name => '{' + name + '}').join(', ') + '.';
    return '';
  }
  function response(value) {
    if (typeof value?.settings?.template !== 'string' || value.settings.template.length > MAX_LENGTH || typeof value.settings.version !== 'string' || typeof value.settings.enabled !== 'boolean' || typeof value.readiness?.sourceConfigured !== 'boolean' || typeof value.readiness.whatsappConnected !== 'boolean') throw Error('Não foi possível conferir a configuração atual. Tente novamente.');
    return { settings: { ...value.settings }, readiness: { ...value.readiness }, notifications: Array.isArray(value.notifications) ? value.notifications.slice(0, 5) : [] };
  }
  function create({ api, tenant, canEdit = false, isCurrent = () => true, dialog, toast = () => {} }) {
    if (!tenant?.id) return null;
    const tenantId = String(tenant.id), tenantName = String(tenant.name || 'Seu estabelecimento');
    const path = '/tenants/' + encodeURIComponent(tenantId) + '/workspace/booking-notifications';
    let disposed = false, loading = false, loadTicket = 0, editorTicket = 0, data = null, editing = false;
    const active = () => !disposed && isCurrent();
    const card = el('section', { class: 'bn-card', 'aria-label': 'Confirmações de reserva', 'aria-busy': 'true' });
    function pendingReason(readiness) {
      if (!readiness.sourceConfigured) return 'O retorno automático do Artax aguarda configuração. O envio automático permanece bloqueado.';
      if (!readiness.whatsappConnected) return 'Conecte o WhatsApp do estabelecimento para receber as próximas confirmações.';
      return 'A mensagem será usada nas próximas reservas confirmadas pela integração.';
    }
    function draw(failure = '') {
      if (!active()) return;
      const art = window.PiriturIcons?.create('calendar', 'bn-art');
      const heading = el('div', { class: 'bn-heading' }, art || null, el('div', {}, el('p', { class: 'bn-eyebrow' }, 'MENSAGEM AO HÓSPEDE'), el('h2', {}, 'Confirmações de reserva'), el('p', {}, 'Personalize a mensagem que acompanha a confirmação da reserva.')));
      if (canEdit && data && dialog?.open) heading.append(button('Personalizar mensagem', open, false, { class: 'button secondary bn-customize' }));
      card.replaceChildren(heading);
      if (failure) {
        card.append(el('div', { class: 'bn-error', role: 'alert' }, el('p', {}, failure), button('Tentar novamente', load)));
        return;
      }
      if (!data) { card.append(el('p', { class: 'bn-loading', role: 'status' }, 'Conferindo as confirmações de reserva…')); return; }
      const { settings, readiness } = data;
      const status = !readiness.sourceConfigured ? 'Origem Artax pendente' : !readiness.whatsappConnected ? 'WhatsApp desconectado' : settings.enabled ? 'Envio automático habilitado' : 'Envio automático pausado';
      card.append(el('div', { class: 'bn-readiness' }, badge(status, !readiness.sourceConfigured ? 'warm' : settings.enabled && readiness.whatsappConnected ? 'positive' : ''), el('p', {}, pendingReason(readiness))));
      if (data.notifications.length) {
        const statuses = { queued: 'Na fila', pending: 'Aguardando', sending: 'Em processamento', sent: 'Enviada', failed: 'Falha no envio', requires_review: 'Conferir envio', cancelled: 'Cancelada', skipped: 'Não enviada', blocked: 'Envio bloqueado' };
        card.append(el('div', { class: 'bn-history' }, el('h3', {}, 'Últimas confirmações'), el('ul', {}, data.notifications.map(item => {
          const phone = typeof item.phoneMasked === 'string' && /[•●*xX]/.test(item.phoneMasked) && item.phoneMasked.length <= 80 ? item.phoneMasked : 'Número protegido';
          return el('li', {}, el('div', {}, el('strong', {}, String(item.bookingCode || 'Reserva').slice(0, 80)), el('span', {}, phone)), el('div', {}, badge(statuses[item.status] || 'A conferir', item.status === 'sent' ? 'positive' : ['failed', 'requires_review'].includes(item.status) ? 'warm' : ''), el('time', {}, instant(item.sentAt || item.createdAt))));
        }))));
      }
    }
    async function load() {
      if (!active() || loading) return;
      loading = true; const ticket = ++loadTicket; card.setAttribute('aria-busy', 'true');
      try { const result = await api(path); if (!active() || ticket !== loadTicket) return; data = response(result); draw(); }
      catch (failure) { if (active() && ticket === loadTicket) draw(failure.message || 'Não foi possível carregar as confirmações.'); }
      finally { loading = false; if (active() && ticket === loadTicket) card.setAttribute('aria-busy', 'false'); }
    }
    function open() {
      if (!active() || !canEdit || !data || editing || !dialog?.open) return;
      editing = true;
      const ticket = ++editorTicket, baseline = { ...data.settings }, readiness = { ...data.readiness };
      let phase = 0, saving = false, closed = false;
      const template = el('textarea', { class: 'bn-template', value: baseline.template || DEFAULT_TEMPLATE, rows: 7, maxLength: MAX_LENGTH, required: true, 'aria-label': 'Mensagem de confirmação', 'aria-describedby': 'bn-template-help' });
      const counter = el('span', { class: 'bn-counter', 'aria-live': 'off' });
      const error = el('p', { class: 'bn-error', role: 'alert', hidden: true });
      const status = el('p', { class: 'bn-status', role: 'status', hidden: true });
      const progress = el('ol', { class: 'bn-progress', 'aria-label': 'Etapas da mensagem' });
      const chips = VARIABLES.map(([name, label]) => button(label, () => insert(name), false, { class: 'bn-chip', title: 'Inserir {' + name + '}' }));
      const first = el('div', { class: 'bn-step bn-message-step' }, el('h3', {}, 'Como você quer receber seu hóspede?'), el('p', {}, 'Escreva com a voz do seu estabelecimento. Os campos serão preenchidos com os dados da reserva.'), el('label', { class: 'bn-field' }, 'Mensagem de confirmação', template, counter), el('div', { class: 'bn-fields' }, el('p', {}, 'Inserir um campo'), el('div', { class: 'bn-chips' }, chips)), el('p', { class: 'bn-help', id: 'bn-template-help' }, 'Mantenha {codigo_reserva}, {entrada} e {saida}. Use somente informações confirmadas da reserva.'));
      const previewText = el('p', { class: 'bn-preview-text' });
      const enabled = el('input', { type: 'checkbox', checked: readiness.sourceConfigured && baseline.enabled, disabled: !readiness.sourceConfigured, 'aria-describedby': 'bn-activation-help' });
      const second = el('div', { class: 'bn-step bn-preview-step', hidden: true }, el('h3', {}, 'Confira a mensagem'), el('p', {}, 'Esta é uma simulação com dados fictícios.'), el('div', { class: 'bn-preview' }, el('div', { class: 'bn-preview-heading' }, badge('EXEMPLO'), el('span', {}, 'Não enviada')), previewText), el('label', { class: 'bn-enable' }, enabled, el('span', {}, el('strong', {}, 'Enviar automaticamente'), el('small', { id: 'bn-activation-help' }, pendingReason(readiness)))), !readiness.sourceConfigured ? el('p', { class: 'bn-pending-note' }, 'Você pode salvar a mensagem agora. A ativação aguarda o retorno de confirmação do Artax.') : null);
      const cancel = button('Cancelar', () => { if (!saving && inDialog()) { closed = true; editing = false; editorTicket++; dialog.close(); } });
      const back = button('Voltar', () => { if (!saving && inDialog()) { phase = 0; paint(); template.focus({ preventScroll: true }); } });
      const submit = el('button', { type: 'submit', class: 'button primary' }, 'Continuar');
      const form = el('form', { class: 'bn-editor', noValidate: true }, el('div', { class: 'bn-scroll' }, progress, first, second, status, error), el('div', { class: 'bn-actions' }, cancel, el('div', {}, back, submit)));
      const inDialog = () => active() && ticket === editorTicket && !closed && form.isConnected;
      function count() { counter.textContent = template.value.length.toLocaleString('pt-BR') + ' / 1.800'; }
      function showError(message) { error.textContent = message; error.hidden = false; }
      function insert(name) {
        if (saving || !inDialog()) return;
        const token = '{' + name + '}', start = Number.isInteger(template.selectionStart) ? template.selectionStart : template.value.length, end = Number.isInteger(template.selectionEnd) ? template.selectionEnd : start;
        const next = template.value.slice(0, start) + token + template.value.slice(end);
        if (next.length > MAX_LENGTH) { showError('A mensagem pode ter até 1.800 caracteres.'); return; }
        template.value = next; template.focus(); template.setSelectionRange?.(start + token.length, start + token.length); error.hidden = true; count();
      }
      function paint() {
        first.hidden = phase !== 0; second.hidden = phase !== 1; back.hidden = phase === 0;
        submit.textContent = phase === 0 ? 'Continuar' : 'Salvar mensagem'; error.hidden = true;
        progress.replaceChildren(...['Mensagem', 'Prévia'].map((label, index) => el('li', { class: index === phase ? 'current' : index < phase ? 'complete' : '', ...(index === phase ? { 'aria-current': 'step' } : {}) }, el('span', {}, index + 1), label)));
        form.querySelector('.bn-scroll').scrollTop = 0;
      }
      function busy(value) {
        saving = value; form.setAttribute('aria-busy', String(value));
        for (const control of [template, cancel, back, submit, ...chips]) control.disabled = value;
        enabled.disabled = value || !readiness.sourceConfigured;
        status.hidden = !value; status.textContent = value ? 'Salvando a mensagem…' : '';
      }
      template.addEventListener('input', () => { if (inDialog() && !saving) { count(); error.hidden = true; } });
      form.addEventListener('submit', async event => {
        event.preventDefault(); if (saving || !inDialog()) return;
        const problem = validation(template.value);
        if (problem) { if (phase !== 0) { phase = 0; paint(); } showError(problem); template.focus(); return; }
        if (phase === 0) { previewText.textContent = template.value.replace(/\{([^{}]+)\}/g, (_, name) => name === 'pousada' ? tenantName : EXAMPLE[name]); phase = 1; paint(); submit.focus(); return; }
        busy(true); error.hidden = true;
        try {
          const value = await api(path, { method: 'PUT', data: { template: template.value.trim(), expectedVersion: baseline.version, enabled: readiness.sourceConfigured && enabled.checked } });
          if (!inDialog()) return;
          const saved = response(value);
          if (!saved.settings.version || saved.settings.version === baseline.version) throw Error('Não foi possível confirmar o salvamento. Sua mensagem permanece aqui para conferir.');
          data = saved; closed = true; editing = false; editorTicket++; draw(); dialog.close();
          toast(saved.readiness.sourceConfigured ? 'Mensagem de confirmação salva.' : 'Mensagem salva. A ativação aguarda a integração do Artax.');
        } catch (failure) { if (inDialog()) showError(failure.status === 409 || failure.code === 'version_conflict' ? 'A configuração mudou em outra sessão. Copie sua mensagem e reabra o editor após atualizar o painel.' : failure.message || 'Não foi possível salvar. Sua mensagem permanece aqui para tentar novamente.'); }
        finally { if (inDialog()) busy(false); }
      });
      count(); paint(); dialog.open('Mensagem de confirmação', form, tenantName); template.focus({ preventScroll: true });
      const host = document.getElementById?.('editor-dialog');
      host?.addEventListener('close', () => { if (ticket === editorTicket) { closed = true; editing = false; editorTicket++; } }, { once: true });
    }
    card.open = open;
    card.refresh = load;
    card.dispose = () => { disposed = true; loadTicket++; editorTicket++; editing = false; };
    draw(); load(); return card;
  }
  window.PiriturBookingNotifications = Object.freeze({ create });
})();
