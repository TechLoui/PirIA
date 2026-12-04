(() => {
  'use strict';
  const endpoint = '/api/nagabot/admin/catalogue/triage';
  const queues = [['ready', 'Prontos', 'Aprovados para o guia'], ['incomplete', 'Completar', 'Informações a completar'], ['review', 'Revisão', 'Casos com dúvida']];
  const categories = { hospedagem: 'Hospedagem', gastronomia: 'Gastronomia', passeios: 'Passeios', compras: 'Compras', servicos: 'Serviços' };
  const number = value => Number.isSafeInteger(value) && value >= 0 ? value : 0;
  const format = value => number(value).toLocaleString('pt-BR');
  function el(tag, attrs = {}, ...children) {
    const node = document.createElement(tag);
    for (const [key, value] of Object.entries(attrs)) {
      if (key.startsWith('on') && typeof value === 'function') node.addEventListener(key.slice(2).toLowerCase(), value);
      else if (key === 'class') node.className = value;
      else if (value !== undefined && value !== null && value !== false) {
        if (key in node && !key.startsWith('aria-')) node[key] = value;
        else node.setAttribute(key, value === true ? '' : String(value));
      }
    }
    for (const child of children.flat(Infinity)) if (child !== null && child !== undefined && child !== false) node.append(child instanceof Node ? child : document.createTextNode(String(child)));
    return node;
  }
  const button = (label, action, className = 'secondary', attrs = {}) => el('button', { type: 'button', class: 'button ' + className, onClick: action, ...attrs }, label);
  function create({ request, onApplied = async () => {}, onOpen, isCurrent = () => true } = {}) {
    if (typeof request !== 'function') throw Error('Configure a consulta da triagem.');
    let status = 'incomplete', page = 1, pages = 1, ticket = 0, hasLoaded = false, posting = false, needsRefresh = false;
    let run = null, timer, polls = 0, gone = false, networkEnabled = true;
    const observedRuns = new Set(), notifiedRuns = new Set();
    const root = el('section', { class: 'city-triage', 'aria-label': 'Triagem automática dos locais' });
    const error = el('div', { class: 'city-triage-error', role: 'alert', hidden: true });
    const message = el('p', { class: 'city-triage-message', role: 'status', 'aria-live': 'polite' });
    const availability = el('p', { class: 'city-triage-availability', role: 'status', hidden: true }, 'A checagem das fontes aguarda ativação. A triagem dos dados já está disponível.');
    const cards = el('div', { class: 'city-triage-cards', role: 'group', 'aria-label': 'Filtrar fila da triagem' });
    const list = el('div', { class: 'city-triage-list' });
    const pager = el('nav', { class: 'city-triage-pagination', 'aria-label': 'Páginas da triagem' });
    const heading = el('h3', { class: 'city-triage-queue-title' }, 'Informações a completar');
    const count = el('span', { class: 'city-triage-queue-count' }, 'Consultando…');
    const process = button('Processar próximo lote', () => start(), 'primary city-triage-process', { disabled: true });
    const refresh = button('Atualizar fila', () => { polls = 0; load(); }, 'secondary city-triage-refresh');
    const controls = queues.map(([value, label, note]) => {
      const total = el('strong', { class: 'city-triage-total', 'aria-hidden': 'true' }, '—');
      const control = el('button', { type: 'button', class: 'city-triage-card city-triage-card--' + value, 'data-triage-status': value, 'aria-pressed': String(value === status), onClick: () => select(value) }, el('span', { class: 'city-triage-label' }, label), total, el('span', { class: 'city-triage-card-note' }, note));
      cards.append(control); return { value, label, total, control };
    });
    root.append(el('div', { class: 'city-triage-heading' }, el('div', {}, el('p', { class: 'eyebrow' }, 'CONHECIMENTO DA PIRIA'), el('h2', {}, 'Triagem automática'), el('p', { class: 'city-triage-intro' }, 'O sistema completa o que falta e publica os locais comprovados. Você confere os casos com dúvida.')), el('div', { class: 'city-triage-actions' }, process, refresh)), cards,
      el('p', { class: 'city-triage-note' }, 'A aprovação libera a presença no guia. Parcerias, assinaturas e reservas têm configuração própria. Fotos são opcionais.'),
      availability, message, error, el('div', { class: 'city-triage-queue-heading' }, heading, count), list, pager,
      el('p', { class: 'city-triage-footnote' }, 'Lotes de até 20 cadastros, com consultas limitadas e reaproveitamento das fontes já conferidas. Navegar pelos filtros não consulta IA, Maps ou Artax.'));

    const connected = () => !gone && isCurrent() && root.isConnected;
    const busy = () => posting || run?.status === 'running';
    function updateProcess() { process.disabled = !hasLoaded || busy() || needsRefresh || !networkEnabled; process.textContent = busy() ? 'Processando lote…' : 'Processar próximo lote'; }
    function clearTimer() { if (timer !== undefined) { clearTimeout(timer); timer = undefined; } }
    function fail(failure, uncertain = false) {
      const text = uncertain ? 'Não foi possível confirmar o lote. Atualize a fila antes de processar novamente.' : failure?.message || 'Não foi possível consultar a triagem.';
      error.replaceChildren(el('span', {}, text), button('Atualizar fila', () => { polls = 0; load(); }, 'secondary'));
      error.hidden = false;
    }
    function select(value) {
      if (status === value) return;
      status = value; page = 1; polls = 0;
      for (const item of controls) { item.control.setAttribute('aria-pressed', String(item.value === status)); item.control.classList.toggle('is-selected', item.value === status); }
      load();
    }
    function summary(value = {}) {
      networkEnabled = value.networkEnabled !== false;
      availability.hidden = networkEnabled;
      for (const item of controls) {
        item.total.textContent = format(value[item.value]);
        item.control.setAttribute('aria-label', item.label + ': ' + format(value[item.value]) + ' cadastros');
        item.control.setAttribute('aria-pressed', String(item.value === status));
        item.control.classList.toggle('is-selected', item.value === status);
      }
    }
    function runMessage() {
      if (!run) { message.textContent = ''; return; }
      if (run.status === 'running') message.textContent = 'Conferindo o lote · ' + format(run.checked) + ' cadastros · ' + format(run.evidenceRequests) + ' consultas às fontes';
      else if (run.status === 'complete') message.textContent = 'Lote concluído · ' + format(run.checked) + ' cadastros · ' + format(run.approved) + ' aprovados · ' + format(run.evidenceRequests) + ' consultas às fontes';
      else if (run.status === 'failed') message.textContent = 'O lote foi interrompido. Os resultados confirmados foram preservados. Atualize a fila para conferir.';
      else message.textContent = '';
    }
    async function acceptRun(value) {
      run = value && typeof value === 'object' && typeof value.id === 'string' && ['running', 'complete', 'failed'].includes(value.status) ? value : null;
      if (run?.status === 'running') observedRuns.add(run.id);
      runMessage(); updateProcess();
      if (run && run.status !== 'running' && observedRuns.has(run.id) && !notifiedRuns.has(run.id) && connected()) {
        notifiedRuns.add(run.id);
        try { await onApplied(); } catch { if (connected()) fail({ message: 'Triagem concluída. Atualize os totais do catálogo para conferir o resultado.' }); }
      }
    }
    function schedule() {
      clearTimer();
      if (!connected() || document.hidden || run?.status !== 'running') return;
      if (polls >= 100) { message.textContent = 'A conclusão do lote ainda não foi confirmada. Use Atualizar fila para conferir.'; return; }
      timer = setTimeout(() => { timer = undefined; if (!connected() || document.hidden) return; polls++; load(true); }, 3000);
    }
    function renderRows(value) {
      const records = Array.isArray(value.records) ? value.records.slice(0, 12) : [];
      pages = Math.max(1, number(value.pages));
      const selected = queues.find(item => item[0] === status);
      heading.textContent = selected?.[2] || 'Cadastros';
      count.textContent = format(value.total) + (number(value.total) === 1 ? ' cadastro' : ' cadastros');
      list.replaceChildren(...records.map(record => {
        const reasons = Array.isArray(record.reasons) ? record.reasons.slice(0, 4).map(reason => typeof reason?.label === 'string' ? reason.label : '').filter(Boolean) : [];
        const details = reasons.length ? el('ul', { class: 'city-triage-reasons' }, reasons.map(reason => el('li', {}, reason))) : el('p', { class: 'city-triage-record-note' }, status === 'ready' ? 'Requisitos mínimos atendidos.' : 'Aguardando conferência das informações.');
        const applied = typeof record.appliedAt === 'string' && Number.isFinite(Date.parse(record.appliedAt));
        return el('article', { class: 'city-triage-record' }, el('div', { class: 'city-triage-record-body' }, el('span', { class: 'city-triage-category' }, categories[record.category] || 'Local'), el('h4', {}, typeof record.name === 'string' ? record.name : 'Cadastro'), applied ? el('span', { class: 'city-triage-published' }, 'Publicado automaticamente') : null, details),
          typeof onOpen === 'function' && typeof record.id === 'string' ? button('Ver cadastro', () => onOpen(record.id), 'secondary small') : null);
      }));
      if (!records.length) list.append(el('p', { class: 'city-triage-empty' }, 'Nenhum cadastro nesta fila.'));
      pager.replaceChildren(button('Anterior', () => { if (page <= 1) return; page--; load(); }, 'secondary small', { disabled: page <= 1 }), el('span', {}, 'Página ' + page + ' de ' + pages), button('Próxima', () => { if (page >= pages) return; page++; load(); }, 'secondary small', { disabled: page >= pages }));
    }
    async function load(quiet = false) {
      const current = ++ticket; clearTimer();
      root.setAttribute('aria-busy', 'true');
      if (!quiet) error.hidden = true;
      for (const control of pager.querySelectorAll('button')) control.disabled = true;
      try {
        const query = new URLSearchParams({ status, page: String(page), pageSize: '12' });
        const value = await request(endpoint + '?' + query);
        if (current !== ticket || gone || !isCurrent()) return;
        hasLoaded = true; needsRefresh = false; error.hidden = true;
        summary(value.summary); renderRows(value);
        await acceptRun(value.run);
      } catch (failure) { if (current === ticket && !gone && isCurrent()) { fail(failure); count.textContent = 'Consulta indisponível'; } }
      finally { if (current === ticket && !gone) { root.setAttribute('aria-busy', 'false'); updateProcess(); schedule(); } }
    }
    async function start() {
      if (!hasLoaded || busy() || needsRefresh || !networkEnabled || !connected()) return;
      posting = true; ticket++; clearTimer(); error.hidden = true; updateProcess();
      try {
        const value = await request(endpoint + '/run', { method: 'POST', body: JSON.stringify({ limit: 20 }) });
        if (!connected()) return;
        summary(value.summary);
        await acceptRun(value.run);
        if (!run || run.status !== 'running' && !notifiedRuns.has(run.id)) { if (run) notifiedRuns.add(run.id); await onApplied(); }
        polls = 0; await load();
      } catch (failure) { if (connected()) { needsRefresh = true; fail(failure, true); } }
      finally { posting = false; if (!gone) { updateProcess(); schedule(); } }
    }
    function visibility() {
      if (!root.isConnected || !isCurrent()) { gone = true; clearTimer(); document.removeEventListener?.('visibilitychange', visibility); return; }
      if (document.hidden) clearTimer(); else if (run?.status === 'running') { polls = 0; load(true); }
    }
    document.addEventListener?.('visibilitychange', visibility);
    load();
    return root;
  }
  window.PiriaCatalogueTriage = Object.freeze({ create });
})();
