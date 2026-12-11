(() => {
  'use strict';
  const BUSINESS = 'tenant-4967d21b-a24f-4301-adaa-33e957cb6b66';
  const endpoint = '/piria/api/experiences.php';
  const money = value => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(value / 100);
  const el = (tag, cls = '', text = '') => { const n = document.createElement(tag); n.className = cls; n.textContent = text; return n; };
  const official = value => { try { const u = new URL(value); return u.origin === 'https://vagafogo.com.br' && u.pathname === '/reservar' && !u.hash && !u.username && !u.password ? u.href : ''; } catch { return ''; } };
  function link(label, href) { const a = el('a', 'experience-checkout', label); a.href = official(href); a.target = '_blank'; a.rel = 'noopener noreferrer'; a.addEventListener('click',()=>window.PiriturMetrics?.record(BUSINESS,'checkout_click'));return a; }
  function candidate(b) { return b?.id === BUSINESS && b.isPartner === true && b.category === 'passeios' && ['https://vagafogo.com.br/', 'https://www.vagafogo.com.br/'].includes(b.website); }
  function renderQuote(q, host) {
    if (q?.businessId !== BUSINESS || q.provider !== 'vagafogo' || q.currency !== 'BRL' || !Number.isSafeInteger(q.totalCents) || q.totalCents < 0 || !/^\d{4}-\d{2}-\d{2}$/.test(q.date || '')) return '';
    const box = el('section', 'experience-quote');
    box.append(el('span', 'experience-eyebrow', 'Vagafogo · consulta ao vivo'), el('h3', '', q.offer?.name || 'Sua experiência'), el('p', '', q.date.split('-').reverse().join('/') + (q.time ? ' às ' + q.time : '') + ' · ' + q.count + (q.count === 1 ? ' participante' : ' participantes')));
    box.append(el('strong', 'experience-total', money(q.totalCents)), el('small', '', 'Total para os participantes informados'));
    if (q.available && official(q.checkoutUrl)) box.append(link(q.time || !q.times?.length ? 'Continuar no checkout oficial ↗' : 'Escolher horário e continuar ↗', q.checkoutUrl));
    else box.append(el('p', 'experience-unavailable', 'Não há vagas para essa composição na data ou horário escolhido. Experimente outra data.'));
    box.append(el('p', 'experience-fine', 'Valores e vagas desta consulta podem mudar. A Vagafogo confere novamente as condições e confirma a reserva após o pagamento no seu checkout.'));
    host.append(box); return q.businessId;
  }
  function render({ businessId, container }) {
    if (businessId !== BUSINESS) return () => {};
    const root = el('section', 'experience-booking');
    root.append(el('span', 'experience-eyebrow', 'Viva a Vagafogo'), el('h3', '', 'Uma visita, do seu jeito.'), el('p', 'experience-intro', 'Escolha a experiência e planeje seu dia. Consulte valores e vagas antes de continuar para o checkout oficial.'));
    const status = el('p', 'experience-status', 'Consultando o catálogo da Vagafogo…'); status.setAttribute('role', 'status'); root.append(status); container.append(root);
    let disposed = false, generation = 0, currentController;
    async function request(selection) {
      currentController?.abort(); const controller = currentController = new AbortController(); const timeout = setTimeout(() => controller.abort(), 15000);
      try { const r = await fetch(endpoint + (selection ? '' : '?businessId=' + BUSINESS), { method: selection ? 'POST' : 'GET', headers: { Accept: 'application/json', ...(selection ? { 'Content-Type': 'application/json' } : {}) }, ...(selection ? { body: JSON.stringify(selection) } : {}), credentials: 'same-origin', redirect: 'error', signal: controller.signal }); const data = await r.json(); if (!r.ok) throw Error('unavailable'); return data; } finally { clearTimeout(timeout); }
    }
    request().then(data => {
      if (disposed) return;
      if (!Array.isArray(data.types) || !Array.isArray(data.offers) || !data.offers.length) throw Error('empty');
      status.textContent = 'Catálogo atualizado · pagamento direto com a Vagafogo';
      const form = el('form', 'experience-form'), choices = el('fieldset', 'experience-offers'); choices.append(el('legend', '', '1. Escolha sua experiência'));
      const offers = new Map(), quantities = new Map(), ageFields = new Map(); let selected = data.offers.find(o => o.type === 'combo') || data.offers[0];
      const pricing = el('div', 'experience-participants'), controls = el('div', 'experience-visit'), result = el('div', 'experience-result'); result.setAttribute('aria-live', 'polite');
      const dateLabel = el('label', '', 'Data da visita'), date = el('input'); date.type = 'date'; date.required = true; date.min = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date()); dateLabel.append(date);
      const timeLabel = el('label', '', 'Horário'), time = el('select'); timeLabel.hidden = true; timeLabel.append(time);
      const submit = el('button', 'experience-submit', 'Consultar valores e vagas'); submit.type = 'submit'; controls.append(dateLabel, timeLabel, submit);
      function invalidate() { generation++; currentController?.abort(); submit.disabled = false; submit.textContent = 'Consultar valores e vagas'; result.replaceChildren(); time.replaceChildren(); time.required = false; timeLabel.hidden = true; }
      function drawParticipants() {
        pricing.replaceChildren(el('h4', '', '2. Quem vai aproveitar?')); quantities.clear(); ageFields.clear();
        const types = [...data.types].sort((a, b) => Number(/adulto/i.test(b.name)) - Number(/adulto/i.test(a.name)));
        types.forEach((t, index) => {
          const row = el('div', 'experience-person'), info = el('label'), input = el('input'), ages = el('div', 'experience-ages');
          input.type = 'number'; input.min = '0'; input.max = '30'; input.step = '1'; input.value = index === 0 ? '1' : '0'; input.setAttribute('aria-label', 'Quantidade: ' + t.name);
          info.append(el('strong', '', t.name), el('small', '', t.description), el('span', 'experience-unit', money(selected.prices[t.id]) + ' / pessoa'));
          info.append(input); row.append(info, ages); pricing.append(row); quantities.set(t.id, input);
          input.addEventListener('input', () => {
            invalidate(); const previous = [...ages.querySelectorAll('input')].map(n => n.value); ages.replaceChildren(); const fields = [];
            if (t.requiresAge) for (let i = 0; i < Math.min(30, Math.max(0, Number(input.value) || 0)); i++) {
              const label = el('label', '', t.name + ' · idade ' + (i + 1)), age = el('input'); age.type = 'number'; age.required = true; age.min = String(t.minAge ?? 0); age.max = String(t.maxAge ?? 120); age.step = '1'; age.value = previous[i] ?? ''; age.addEventListener('input', invalidate); label.append(age); ages.append(label); fields.push(age);
            }
            ageFields.set(t.id, fields);
          });
        });
      }
      data.offers.forEach(o => {
        const button = el('button', 'experience-offer'); button.type = 'button'; button.setAttribute('aria-pressed', String(o.id === selected.id));
        button.append(el('span', 'experience-offer-mark', o.type === 'combo' ? '✦' : /trilha/i.test(o.name) ? '↟' : '◒'), el('strong', '', o.name), el('small', '', o.description || (/trilha/i.test(o.name) ? 'Natureza e caminhos do Cerrado' : 'Sabores e tempo para aproveitar')));
        button.addEventListener('click', () => { selected = o; invalidate(); offers.forEach((b, id) => b.setAttribute('aria-pressed', String(id === o.id))); drawParticipants(); }); choices.append(button); offers.set(o.id, button);
      });
      drawParticipants(); date.addEventListener('change', () => { time.required = false; invalidate(); }); time.addEventListener('change', () => { generation++; currentController?.abort(); submit.disabled = false; submit.textContent = 'Consultar valores e vagas'; result.replaceChildren(); });
      form.append(choices, pricing, el('h4', '', '3. Quando vamos?'), controls, result, el('p', 'experience-fine', 'Categorias e idades seguem as regras da Vagafogo. Condições especiais serão conferidas no checkout. A consulta não bloqueia vagas.'));
      form.addEventListener('submit', async e => {
        e.preventDefault(); if (!form.reportValidity()) return;
        const participants = Object.fromEntries([...quantities].filter(([, n]) => Number(n.value) > 0).map(([id, n]) => [id, Number(n.value)]));
        const count = Object.values(participants).reduce((a, b) => a + b, 0); if (count < 1 || count > 30) { result.replaceChildren(el('p', 'experience-error', 'Informe de 1 a 30 participantes.')); return; }
        const ages = Object.fromEntries([...ageFields].filter(([, fields]) => fields.length).map(([id, fields]) => [id, fields.map(n => Number(n.value))]));
        const ticket = ++generation; submit.disabled = true; submit.textContent = 'Consultando a agenda…'; result.replaceChildren();
        try {
          const q = await request({ businessId: BUSINESS, offerId: selected.id, offerType: selected.type, date: date.value, time: time.value || '', participants, ages });
          if (disposed || ticket !== generation) return;
          if (q.available && q.times?.length && !time.value) {
            time.replaceChildren(); const placeholder = el('option', '', 'Escolha um horário'); placeholder.value = ''; time.append(placeholder);
            q.times.forEach(t => { const option = el('option', '', t); option.value = t; time.append(option); }); timeLabel.hidden = false; time.required = true;
            result.append(el('p', 'experience-status', 'Total: ' + money(q.totalCents) + '. Escolha um horário e consulte para continuar.')); time.focus();
          } else renderQuote(q, result);
        } catch { if (!disposed && ticket === generation) { result.replaceChildren(el('p', 'experience-error', 'Não conseguimos consultar agora. Tente novamente ou continue diretamente com a Vagafogo.'), link('Abrir checkout oficial ↗', data.checkoutUrl)); } }
        finally { if (!disposed && ticket === generation) { submit.disabled = false; submit.textContent = 'Consultar valores e vagas'; } }
      });
      root.append(form);
    }).catch(() => { if (!disposed) { status.textContent = 'A consulta de vagas está indisponível neste momento.'; root.append(link('Consultar no checkout da Vagafogo ↗', 'https://vagafogo.com.br/reservar?utm_source=piritur&utm_medium=referral&utm_campaign=experiencias')); } });
    return () => { disposed = true; currentController?.abort(); };
  }
  window.PiriturExperiences = { render, renderQuote, candidate };
})();
