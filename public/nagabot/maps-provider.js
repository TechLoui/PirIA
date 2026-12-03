(() => {
  'use strict';
  const el = (tag, attrs = {}, ...children) => {
    const n = document.createElement(tag);
    for (const [key, value] of Object.entries(attrs)) {
      if (key.startsWith('on')) n.addEventListener(key.slice(2).toLowerCase(), value);
      else if (key === 'class') n.className = value;
      else if (value !== false && value !== null && value !== undefined) { if (key in n && !key.startsWith('aria-')) n[key] = value; else n.setAttribute(key, String(value)); }
    }
    for (const child of children.flat(Infinity)) if (child !== false && child !== null && child !== undefined) n.append(child instanceof Node ? child : document.createTextNode(String(child)));
    return n;
  };
  async function request(path, body) {
    const endpoint = '/api/nagabot/admin/catalogue/providers/google-places' + path;
    const response = await fetch(window.PiriturPanelPaths?.api(endpoint) || endpoint, { method: body ? 'POST' : 'GET', credentials: 'same-origin', redirect: 'error', headers: { Accept: 'application/json', ...(body ? { 'Content-Type': 'application/json' } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) });
    const data = await response.json(); if (!response.ok) throw new Error(data.error || 'Não foi possível consultar o provedor.'); return data;
  }
  function create() {
    const details = el('details', { class: 'city-provider card' }, el('summary', {}, 'Coleta pelo Google Maps', el('span', { class: 'tag' }, 'Configuração e consumo')));
    const body = el('div', { class: 'stack city-provider-body' }); details.append(body); let loaded = false;
    const message = el('p', { role: 'status', 'aria-live': 'polite' });
    async function load() {
      body.replaceChildren(el('p', {}, 'Consultando a configuração…'));
      try {
        const { provider } = await request('');
        const q = el('input', { type: 'search', placeholder: 'Ex.: restaurantes, ateliês ou pousadas', required: true, minLength: 2, maxLength: 160, disabled: !provider.ready, 'aria-label': 'Buscar no Google Places' });
        const submit = el('button', { class: 'button primary', type: 'submit', disabled: !provider.ready }, 'Consultar Maps');
        const results = el('div', { class: 'city-provider-results' });
        const form = el('form', { class: 'city-search' }, q, submit);
        form.addEventListener('submit', async event => {
          event.preventDefault(); if (!provider.ready || submit.disabled) return; submit.disabled = true; message.textContent = 'Consultando o Google Maps…';
          try {
            const data = await request('/search', { q: q.value.trim(), pageSize: provider.maxResults });
            results.replaceChildren(...data.results.map(item => el('article', { class: 'city-place-result' }, el('strong', {}, item.name), el('p', {}, item.address), el('a', { href: item.mapsUrl, target: '_blank', rel: 'noopener noreferrer', class: 'text-button' }, 'Ver no Google Maps ↗'))));
            message.textContent = data.results.length + ' resultado(s) · Google Maps · Prévia temporária. Estes dados não foram gravados no catálogo.';
          } catch (error) { message.textContent = error.message; results.replaceChildren(); }
          finally { submit.disabled = false; }
        });
        body.replaceChildren(el('div', { class: 'tag-list' }, el('span', { class: 'tag ' + (provider.ready ? 'green' : 'amber') }, provider.ready ? 'Consulta disponível' : 'Places API não configurada'), el('span', { class: 'tag' }, 'Até ' + provider.dailyRequestLimit + ' consultas / dia'), el('span', { class: 'tag' }, 'Até ' + provider.maxResults + ' resultados / consulta')),
          el('p', {}, provider.ready ? 'Consulte por categoria ou nome. Cada consulta exige um clique; abrir o guia e trocar de aba não aciona o Google.' : 'Os links do Maps e as fichas pesquisadas já podem ser usados. A busca automática depende de um projeto Google Cloud com Places API (New) e chave restrita configurada no servidor.'), form, message, results,
          el('details', { class: 'city-provider-help' }, el('summary', {}, 'O que precisa para ativar'), el('ol', {}, el('li', {}, 'Criar o projeto Google Cloud e ativar Places API (New).'), el('li', {}, 'Configurar faturamento, restrições da chave e controles de orçamento no Google Cloud.'), el('li', {}, 'Adicionar a chave somente nas variáveis privadas do servidor. O navegador não recebe a chave.')), el('a', { href: 'https://developers.google.com/maps/documentation/places/web-service/get-api-key', target: '_blank', rel: 'noopener noreferrer', class: 'text-button' }, 'Documentação oficial ↗')));
        loaded = true;
      } catch (error) { body.replaceChildren(el('p', { class: 'form-error', role: 'alert' }, error.message), el('button', { class: 'button secondary', type: 'button', onClick: load }, 'Tentar novamente')); }
    }
    details.addEventListener('toggle', () => { if (details.open && !loaded) load(); });
    return details;
  }
  window.PiriaMapsProvider = Object.freeze({ create });
})();
