(() => {
  'use strict';

  const labels = { pending: 'Aguardando revisão', approved: 'Aprovada', rejected: 'Rejeitada' };
  const text = value => typeof value === 'string' || typeof value === 'number' ? String(value) : '';
  const date = value => {
    if (!value) return 'Não informada';
    if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)) {
      const day = new Date(value + 'T12:00:00-03:00');
      return Number.isFinite(day.getTime()) ? new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', dateStyle: 'short' }).format(day) : 'Não informada';
    }
    const parsed = new Date(value);
    return Number.isFinite(parsed.getTime())
      ? new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', dateStyle: 'short', timeStyle: 'short' }).format(parsed)
      : 'Não informada';
  };
  const sourceText = source => typeof source === 'string' ? source : [source?.label || source?.name || source?.type, source?.url || source?.reference].map(text).filter(Boolean).join(' · ');
  const validityIssue = item => {
    if (!sourceText(item.source).trim()) return 'Fonte não informada. Solicite uma contribuição com a origem da informação.';
    if (typeof item.validUntil !== 'string') return 'Validade não informada. Solicite uma contribuição com data de validade futura.';
    if (!/^\d{4}-\d{2}-\d{2}$/.test(item.validUntil)) {
      const timestamp = Date.parse(item.validUntil);
      if (!/^\d{4}-\d{2}-\d{2}T/.test(item.validUntil) || !Number.isFinite(timestamp)) return 'Validade não informada. Solicite uma contribuição com data de validade futura.';
      return timestamp <= Date.now() ? 'Validade vencida. Solicite uma contribuição atualizada antes de aprovar.' : '';
    }
    const calendarDay = new Date(item.validUntil + 'T12:00:00.000Z');
    if (!Number.isFinite(calendarDay.getTime()) || calendarDay.toISOString().slice(0, 10) !== item.validUntil) return 'Validade inválida. Solicite uma contribuição com data de validade futura.';
    const parts = new Intl.DateTimeFormat('en-US', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date());
    const part = type => parts.find(value => value.type === type)?.value || '';
    return item.validUntil < part('year') + '-' + part('month') + '-' + part('day') ? 'Validade vencida. Solicite uma contribuição atualizada antes de aprovar.' : '';
  };
  const revision = item => {
    const valid = value => Number.isSafeInteger(value) && value >= 0 || typeof value === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(value);
    return valid(item.revision) ? item.revision : valid(item.draftRevision) ? item.draftRevision : null;
  };

  function el(tag, attrs = {}, ...children) {
    const node = document.createElement(tag);
    for (const [key, value] of Object.entries(attrs)) {
      if (key.startsWith('on') && typeof value === 'function') node.addEventListener(key.slice(2).toLowerCase(), value);
      else if (key === 'class') node.className = value;
      else if (value !== undefined && value !== null && value !== false) {
        if (key in node && !key.startsWith('aria-') && !key.startsWith('data-')) node[key] = value;
        else node.setAttribute(key, value === true ? '' : String(value));
      }
    }
    for (const child of children.flat(Infinity)) {
      if (child !== null && child !== undefined && child !== false) node.append(child instanceof Node ? child : document.createTextNode(String(child)));
    }
    return node;
  }
  const button = (label, action, kind = 'secondary') => el('button', { type: 'button', class: 'button ' + kind, onClick: action }, label);
  const badge = (label, kind = '') => el('span', { class: 'amb-badge ' + kind }, label);
  const fact = (label, value) => el('div', {}, el('dt', {}, label), el('dd', {}, text(value) || 'Não informado'));
  const field = (label, control, note) => el('label', { class: 'amb-field' }, label, control, note ? el('small', {}, note) : null);
  const empty = (title, copy) => el('div', { class: 'amb-empty' }, el('h3', {}, title), el('p', {}, copy));

  function create({ api, dialog, toast, isCurrent = () => true }) {
    let ambassadors = [], contributions = [], loading = false, mutating = false, disposed = false, hasLoaded = false, tab = 'pending', dialogTicket = 0;
    const current = () => !disposed && isCurrent();
    const refresh = button('Atualizar', () => load());
    const authorize = button('Autorizar embaixador', () => editAmbassador(), 'primary');
    const error = el('div', { class: 'amb-error', hidden: true, role: 'alert' });
    const summary = el('div', { class: 'amb-summary' });
    const accessList = el('div', { class: 'amb-access-list' });
    const reviewList = el('div', { class: 'amb-review-list' });
    const tabs = el('div', { class: 'amb-tabs', 'aria-label': 'Situação das contribuições' });
    const accessCount = el('p', { class: 'amb-count' });
    const reviewCount = el('p', { class: 'amb-count', role: 'status' });
    const root = el('div', { class: 'ambassadors-page' },
      el('div', { class: 'amb-heading' }, el('div', {}, el('p', { class: 'eyebrow' }, 'CURADORIA · PIRIA'), el('h1', {}, 'Embaixadores de Piri'), el('p', {}, 'Organize os números autorizados e confira as informações enviadas à PirIA.')), refresh),
      el('p', { class: 'amb-notice' }, 'Conversa normal não alimenta a base. Só envios confirmados seguem à revisão. No WhatsApp, use /menu para ver os comandos, /material para enviar textos, PDFs e sites e /minhas para corrigir as próprias fichas.'),
      error, summary,
      el('div', { class: 'amb-layout' },
        el('section', { class: 'amb-section amb-access', 'aria-labelledby': 'amb-access-title' }, el('div', { class: 'amb-section-heading' }, el('div', {}, el('h2', { id: 'amb-access-title' }, 'Quem pode contribuir'), accessCount), authorize), accessList),
        el('section', { class: 'amb-section amb-review', 'aria-labelledby': 'amb-review-title' }, el('div', { class: 'amb-section-heading' }, el('div', {}, el('h2', { id: 'amb-review-title' }, 'Informações para conferir'), el('p', {}, 'A autorização para contribuir não permite aprovar informações.'))), tabs, reviewCount, reviewList)));

    function updateButtons() {
      refresh.disabled = loading || mutating;
      authorize.disabled = loading || mutating;
      for (const control of accessList.querySelectorAll('button')) control.disabled = loading || mutating;
      for (const control of reviewList.querySelectorAll('button')) control.disabled = loading || mutating;
    }
    function showFailure(failure) {
      if (!current()) return;
      error.replaceChildren(el('span', {}, failure?.message || 'Não foi possível carregar os embaixadores.'), button('Tentar novamente', () => load()));
      error.hidden = false;
    }
    async function load() {
      if (!current() || loading) return;
      loading = true; error.hidden = true; root.setAttribute('aria-busy', 'true'); updateButtons();
      try {
        const result = await api('/admin/ambassadors');
        if (!current()) return;
        if (!Array.isArray(result?.ambassadors) || !Array.isArray(result?.contributions)) throw new Error('A lista não pôde ser confirmada. Atualize para tentar novamente.');
        ambassadors = result.ambassadors; contributions = result.contributions; hasLoaded = true; draw();
      } catch (failure) {
        showFailure(failure);
        if (!hasLoaded && current()) { accessList.replaceChildren(empty('Lista indisponível.', 'Atualize para consultar os números autorizados.')); reviewList.replaceChildren(empty('Revisão indisponível.', 'Nenhuma alteração foi feita.')); }
      } finally {
        loading = false;
        if (current()) { root.setAttribute('aria-busy', 'false'); updateButtons(); }
      }
    }
    function metric(label, value, copy) { return el('article', { class: 'amb-metric' }, el('span', {}, label), el('strong', {}, value), el('small', {}, copy)); }
    function draw() {
      if (!current()) return;
      const active = ambassadors.filter(item => item.active === true).length;
      const pending = contributions.filter(item => item.status === 'pending').length;
      summary.replaceChildren(metric('Autorizados', active, 'Números que podem contribuir'), metric('Para revisar', pending, 'Envios aguardando uma decisão'), metric('Revisadas', contributions.filter(item => ['approved', 'rejected'].includes(item.status)).length, 'Decisões registradas pela gestão'));
      accessCount.textContent = active + ' autorizado(s) · ' + (ambassadors.length - active) + ' revogado(s)';
      accessList.replaceChildren(...[...ambassadors].sort((a, b) => Number(b.active === true) - Number(a.active === true) || text(a.name).localeCompare(text(b.name), 'pt-BR')).map(item => {
        const editing = button(item.active === true ? 'Editar' : 'Reautorizar', () => editAmbassador(item));
        return el('article', { class: 'amb-person', 'data-ambassador-id': item.id },
          el('div', { class: 'amb-person-head' }, el('div', {}, el('h3', {}, text(item.name) || 'Embaixador'), el('p', { class: 'amb-phone' }, text(item.phone) || 'Número não informado')), badge(item.active === true ? 'Autorizado' : 'Revogado', item.active === true ? 'success' : 'neutral')),
          el('div', { class: 'amb-actions' }, editing, item.active === true ? button('Revogar acesso', () => revokeAmbassador(item), 'secondary danger') : null));
      }));
      if (!ambassadors.length) accessList.append(empty('Nenhum embaixador autorizado.', 'Autorize um número de WhatsApp para começar a receber contribuições.'));
      drawReviews(); updateButtons();
    }
    function drawReviews() {
      if (!current()) return;
      const pendingCount = contributions.filter(item => item.status === 'pending').length;
      const historyCount = contributions.filter(item => ['approved', 'rejected'].includes(item.status)).length;
      tabs.replaceChildren(...[['pending', 'Pendentes', pendingCount], ['history', 'Histórico', historyCount]].map(([value, label, count]) => el('button', { type: 'button', class: 'amb-tab' + (tab === value ? ' selected' : ''), 'aria-pressed': String(tab === value), onClick: () => { tab = value; drawReviews(); updateButtons(); } }, label, el('span', {}, count))));
      const records = contributions.filter(item => tab === 'pending' ? item.status === 'pending' : ['approved', 'rejected'].includes(item.status)).sort((a, b) => text(b.submittedAt || b.createdAt).localeCompare(text(a.submittedAt || a.createdAt)));
      reviewCount.textContent = records.length + (records.length === 1 ? ' contribuição' : ' contribuições');
      reviewList.replaceChildren(...records.map(item => el('article', { class: 'amb-contribution', 'data-contribution-id': item.id },
        el('div', { class: 'amb-contribution-heading' }, el('h3', {}, text(item.title) || 'Contribuição sem título'), badge(labels[item.status] || 'Conferir', item.status === 'approved' ? 'success' : item.status === 'rejected' ? 'neutral' : 'pending')),
        el('p', { class: 'amb-byline' }, 'Enviada por ' + (text(item.authorName) || 'Embaixador') + ' · ' + date(item.submittedAt || item.createdAt)),
        el('p', { class: 'amb-excerpt' }, text(item.content)),
        el('dl', { class: 'amb-facts' }, fact('Categoria', text(item.category) || 'Informações locais'), fact('Fonte', sourceText(item.source)), fact('Válida até', date(item.validUntil))),
        validityIssue(item) ? el('p', { class: 'amb-warning' }, validityIssue(item)) : null,
        button(item.status === 'pending' ? 'Conferir contribuição' : 'Ver decisão', () => viewContribution(item), item.status === 'pending' ? 'primary' : 'secondary'))));
      if (!records.length) reviewList.append(empty(tab === 'pending' ? 'Tudo conferido por aqui.' : 'Nenhuma decisão registrada.', tab === 'pending' ? 'Os próximos envios confirmados pelos embaixadores aparecerão nesta fila.' : 'As contribuições aprovadas ou rejeitadas aparecerão no histórico.'));
    }
    function openOwned(title, body, eyebrow) {
      const ticket = ++dialogTicket;
      dialog.open(title, body, eyebrow);
      return () => current() && ticket === dialogTicket && body.isConnected;
    }
    function closeOwned(valid) { if (valid()) { dialogTicket++; dialog.close(); } }
    function mutationError(failure, target) {
      const conflict = failure?.status === 409 || failure?.statusCode === 409;
      target.textContent = conflict ? 'Este registro mudou em outra sessão. Feche e atualize a lista antes de conferir novamente.' : failure?.message || 'Não foi possível salvar. Confira e tente novamente.';
      target.hidden = false;
      return conflict;
    }
    function editAmbassador(item) {
      if (!current() || loading || mutating) return;
      const existing = Boolean(item), expectedRevision = existing ? revision(item) : null;
      const name = el('input', { type: 'text', name: 'name', value: text(item?.name), required: true, maxLength: 120, autocomplete: 'name' });
      const phone = el('input', { type: 'tel', name: 'phone', value: text(item?.phone), required: true, maxLength: 24, inputMode: 'tel', autocomplete: 'tel', readOnly: existing, placeholder: '+55 62 99999-9999' });
      const failure = el('p', { class: 'amb-dialog-error', hidden: true, role: 'alert' });
      const cancel = button('Cancelar', () => { if (!pending) closeOwned(valid); });
      const submit = el('button', { type: 'submit', class: 'button primary' }, item?.active === true ? 'Salvar embaixador' : 'Autorizar embaixador');
      let pending = false, terminal = false;
      const form = el('form', { class: 'stack amb-dialog' },
        field('Nome do embaixador', name), field('WhatsApp com DDI e DDD', phone, existing ? 'Para outro número, autorize um novo embaixador.' : 'A autorização será vinculada a este número, e não ao nome exibido no WhatsApp.'),
        el('p', { class: 'amb-notice' }, 'Este acesso permite enviar contribuições para revisão. Não concede administração nem publica informações automaticamente.'), failure, el('div', { class: 'dialog-actions' }, cancel, submit));
      const valid = openOwned(existing ? 'Conferir embaixador' : 'Autorizar embaixador', form, 'ACESSO · WHATSAPP');
      if (existing && expectedRevision === null) { submit.disabled = true; terminal = true; failure.textContent = 'Atualize a lista para conferir a versão deste cadastro.'; failure.hidden = false; }
      form.addEventListener('submit', async event => {
        event.preventDefault();
        if (!valid() || pending || terminal || mutating || !form.reportValidity()) return;
        if (!name.value.trim()) { failure.textContent = 'Informe o nome do embaixador.'; failure.hidden = false; name.focus(); return; }
        pending = true; mutating = true; submit.disabled = true; cancel.disabled = true; failure.hidden = true; updateButtons();
        try {
          await api('/admin/ambassadors', { method: 'POST', data: { ...(existing ? { id: item.id, expectedRevision } : {}), name: name.value.trim(), phone: phone.value.trim(), active: true } });
          if (!valid()) return;
          closeOwned(valid); toast(item?.active === true ? 'Embaixador atualizado.' : 'Embaixador autorizado.'); await load();
        } catch (error) { if (valid()) terminal = mutationError(error, failure); }
        finally { pending = false; mutating = false; if (valid()) { submit.disabled = terminal; cancel.disabled = false; } if (current()) updateButtons(); }
      });
      name.focus();
    }
    function revokeAmbassador(item) {
      if (!current() || loading || mutating) return;
      let pending = false, terminal = false;
      const expectedRevision = revision(item);
      const failure = el('p', { class: 'amb-dialog-error', hidden: true, role: 'alert' });
      const cancel = button('Voltar', () => { if (!pending) closeOwned(valid); });
      const confirm = button('Confirmar revogação', async () => {
        if (!valid() || pending || terminal || mutating || expectedRevision === null) return;
        pending = true; mutating = true; confirm.disabled = true; cancel.disabled = true; failure.hidden = true; updateButtons();
        try {
          await api('/admin/ambassadors', { method: 'POST', data: { id: item.id, name: text(item.name), phone: text(item.phone), active: false, expectedRevision } });
          if (!valid()) return;
          closeOwned(valid); toast('Acesso do embaixador revogado.'); await load();
        } catch (error) { if (valid()) terminal = mutationError(error, failure); }
        finally { pending = false; mutating = false; if (valid()) { confirm.disabled = terminal; cancel.disabled = false; } if (current()) updateButtons(); }
      }, 'primary');
      const body = el('div', { class: 'stack amb-dialog' }, el('p', {}, 'Revogar o acesso de ' + text(item.name) + '?'), el('dl', { class: 'amb-facts' }, fact('WhatsApp', item.phone)), el('p', {}, 'Este número deixará de poder enviar novas contribuições como embaixador. A conversa comum e o histórico permanecem separados desse acesso.'), failure, el('div', { class: 'dialog-actions' }, cancel, confirm));
      const valid = openOwned('Revogar acesso do embaixador?', body, 'CONFERIR · ACESSO');
      if (expectedRevision === null) { terminal = true; confirm.disabled = true; failure.textContent = 'Atualize a lista para conferir a versão deste cadastro.'; failure.hidden = false; }
    }
    function viewContribution(item) {
      if (!current() || loading || mutating) return;
      let pending = false, terminal = false;
      const expectedRevision = revision(item);
      const note = el('textarea', { name: 'note', rows: 3, maxLength: 1000, placeholder: 'Registre o motivo da decisão ou o que precisa ser corrigido.' });
      const failure = el('p', { class: 'amb-dialog-error', hidden: true, role: 'alert' });
      const close = button('Fechar', () => { if (!pending) closeOwned(valid); });
      const actions = el('div', { class: 'dialog-actions' }, close);
      const body = el('div', { class: 'stack amb-dialog' }, badge(labels[item.status] || 'Conferir', item.status === 'approved' ? 'success' : item.status === 'pending' ? 'pending' : 'neutral'),
        el('dl', { class: 'amb-facts' }, fact('Enviado por', item.authorName), fact('Recebido em', date(item.submittedAt || item.createdAt)), fact('Categoria', text(item.category) || 'Informações locais'), fact('Fonte', sourceText(item.source)), fact('Válida até', date(item.validUntil))),
        el('div', { class: 'amb-full-content' }, el('h3', {}, text(item.title) || 'Contribuição'), el('p', {}, text(item.content))));
      const controls = [];
      async function review(decision) {
        if (!valid() || pending || terminal || mutating || expectedRevision === null || item.status !== 'pending') return;
        if (decision === 'rejected' && !note.value.trim()) { note.setAttribute('aria-invalid', 'true'); failure.textContent = 'Explique o motivo da rejeição para orientar a correção.'; failure.hidden = false; note.focus(); return; }
        if (decision === 'approved' && validityIssue(item)) return;
        note.removeAttribute('aria-invalid'); pending = true; mutating = true; failure.hidden = true; close.disabled = true; note.disabled = true; controls.forEach(control => { control.disabled = true; }); updateButtons();
        try {
          await api('/admin/ambassadors/contributions/' + encodeURIComponent(text(item.id)) + '/review', { method: 'POST', data: { decision, note: note.value.trim(), expectedRevision } });
          if (!valid()) return;
          closeOwned(valid); toast(decision === 'approved' ? 'Contribuição aprovada.' : 'Contribuição rejeitada.'); await load();
        } catch (error) { if (valid()) terminal = mutationError(error, failure); }
        finally {
          pending = false; mutating = false;
          if (valid()) { close.disabled = false; note.disabled = terminal; controls.forEach(control => { control.disabled = terminal || control.dataset.decision === 'approved' && Boolean(validityIssue(item)); }); }
          if (current()) updateButtons();
        }
      }
      if (item.status === 'pending') {
        body.append(field('Observação da revisão', note, 'Obrigatória ao rejeitar. A revisão registra a decisão sobre este envio.'));
        const reject = button('Rejeitar contribuição', () => review('rejected'));
        const approve = button('Aprovar contribuição', () => review('approved'), 'primary'); approve.dataset.decision = 'approved';
        controls.push(reject, approve); actions.append(reject, approve);
        if (validityIssue(item)) { approve.disabled = true; body.append(el('p', { class: 'amb-warning' }, validityIssue(item))); }
        if (expectedRevision === null) { terminal = true; controls.forEach(control => { control.disabled = true; }); body.append(el('p', { class: 'amb-warning' }, 'Atualize a lista para conferir a versão deste envio.')); }
      } else {
        body.append(el('dl', { class: 'amb-facts' }, fact('Decisão', labels[item.status]), fact('Revisado em', date(item.reviewedAt)), fact('Responsável pela revisão', item.reviewerName || item.reviewedBy), fact('Observação', item.reviewNote || item.note)));
      }
      body.append(failure, actions);
      const valid = openOwned(item.status === 'pending' ? 'Conferir contribuição' : 'Decisão registrada', body, 'CURADORIA · CONTEÚDO LOCAL');
    }

    root.dispose = () => { disposed = true; dialogTicket++; };
    accessList.append(el('p', { class: 'amb-loading', role: 'status' }, 'Carregando embaixadores…'));
    reviewList.append(el('p', { class: 'amb-loading', role: 'status' }, 'Carregando contribuições…'));
    load();
    return root;
  }
  window.PiriaAmbassadors = Object.freeze({ create });
})();
