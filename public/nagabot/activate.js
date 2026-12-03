(() => {
  'use strict';
  const root = document.getElementById('activation-root');
  if (!root) return;
  const panelPaths = typeof window !== 'undefined' ? window.PiriturPanelPaths : undefined;
  const token = new URLSearchParams(location.hash.slice(1)).get('acesso') || '';
  const endpoint = document.body.dataset.activationApi || '/api/piria/access-activation';
  const node = (tag, attributes = {}, ...children) => {
    const element = document.createElement(tag);
    for (const [key, value] of Object.entries(attributes)) {
      if (key.startsWith('on') && typeof value === 'function') element.addEventListener(key.slice(2).toLowerCase(), value);
      else if (key === 'class') element.className = value;
      else if (key in element && !key.startsWith('aria-')) element[key] = value;
      else element.setAttribute(key, value);
    }
    for (const child of children.flat()) if (child != null) element.append(child instanceof Node ? child : document.createTextNode(String(child)));
    return element;
  };
  let busy = false;
  const loginHref = value => { const home = panelPaths?.page('/') || '/'; try { const url = new URL(value, location.href); if (url.origin === location.origin && url.pathname === home && !url.search && !url.hash) return url.href; } catch {} return home; };
  async function request(data) {
    let response;
    try { response = await fetch(panelPaths?.api(endpoint) || endpoint, { method: data ? 'POST' : 'GET', credentials: 'omit', cache: 'no-store', redirect: 'error', referrerPolicy: 'no-referrer', headers: { Accept: 'application/json', 'X-Access-Token': token, ...(data ? { 'Content-Type': 'application/json' } : {}) }, ...(data ? { body: JSON.stringify(data) } : {}), signal: AbortSignal.timeout(22000) }); }
    catch { throw Object.assign(new Error('A conexão foi interrompida. Verifique a ativação antes de tentar outra senha.'), { code: 'access_activation_requires_review' }); }
    let value;
    try { value = await response.json(); } catch { throw Object.assign(new Error('Não recebemos uma confirmação. Verifique o estado da ativação.'), { code: 'access_activation_requires_review' }); }
    if (!response.ok) throw Object.assign(new Error(typeof value?.error === 'string' ? value.error : 'Não foi possível concluir seu acesso.'), { code: value?.code, status: response.status });
    return value;
  }
  function result(title, description, { success = false, email = '', loginUrl = '/', recover = false, refresh = false } = {}) {
    const card = node('section', { class: 'activation-card activation-result' }, node('div', { class: 'activation-symbol', 'aria-hidden': 'true' }, success ? '✓' : '!'), node('h1', { tabIndex: -1 }, title), node('p', {}, description));
    if (email) card.append(node('div', { class: 'activation-business' }, node('span', {}, 'Seu e-mail de acesso'), node('strong', {}, email)));
    if (success) card.append(node('a', { class: 'activation-button', href: loginHref(loginUrl) }, 'Entrar no meu painel'));
    else if (recover) card.append(node('button', { class: 'activation-button', type: 'button', onClick: verify }, 'Verificar ativação'));
    else if (refresh) card.append(node('button', { class: 'activation-button', type: 'button', onClick: load }, 'Atualizar estado'));
    root.replaceChildren(card); card.querySelector('h1')?.focus({ preventScroll: true });
  }
  function showStatus(value) {
    const status = value?.invitation?.status;
    if (status === 'activated') { result('Seu acesso está pronto.', 'Entre com o e-mail do cadastro e a senha que você criou.', { success: true, loginUrl: value.loginUrl }); return true; }
    if (status === 'processing') { result('Estamos conferindo seu acesso.', 'Sua solicitação já chegou. Aguarde um instante antes de verificar novamente.', { recover: value.canRecover, refresh: !value.canRecover }); return true; }
    if (status === 'requires_review') { result('Vamos conferir a ativação.', 'Verifique se o acesso já foi criado. Sua senha não será alterada nessa conferência.', { recover: value.canRecover, refresh: !value.canRecover }); return true; }
    if (['expired','unavailable'].includes(status)) { result(status === 'expired' ? 'Este link expirou.' : 'Este link não está disponível.', 'Fale com a equipe do PiriTur para continuar seu acesso.'); return true; }
    return false;
  }
  async function verify() {
    if (busy) return; busy = true;
    root.querySelectorAll('button').forEach(button => { button.disabled = true; button.textContent = 'Conferindo…'; });
    try { const value = await request({ recover: true }); result('Seu acesso está pronto.', 'Use seu e-mail e a senha que você definiu para entrar.', { success: true, email: value.email || '', loginUrl: value.loginUrl }); }
    catch (error) {
      if (error.code === 'invalid_access_activation') { busy = false; await load(); return; }
      result(error.code === 'access_activation_existing_account' ? 'Você já tem uma conta.' : 'A ativação precisa de conferência.', error.message, { recover: ['access_activation_requires_review','access_activation_processing'].includes(error.code) });
    } finally { busy = false; }
  }
  function form(value) {
    const password = node('input', { type: 'password', name: 'password', autoComplete: 'new-password', minLength: 8, maxLength: 128, required: true });
    const confirm = node('input', { type: 'password', name: 'passwordConfirmation', autoComplete: 'new-password', minLength: 8, maxLength: 128, required: true });
    const control = (label, input) => {
      const button = node('button', { type: 'button', 'aria-label': 'Mostrar ' + label.toLowerCase(), onClick: () => { const visible = input.type === 'password'; input.type = visible ? 'text' : 'password'; button.textContent = visible ? 'Ocultar' : 'Mostrar'; button.setAttribute('aria-label', (visible ? 'Ocultar ' : 'Mostrar ') + label.toLowerCase()); } }, 'Mostrar');
      return node('label', { class: 'activation-field' }, label, node('div', { class: 'activation-password' }, input, button));
    };
    const error = node('p', { class: 'activation-error', role: 'alert', hidden: true });
    const button = node('button', { class: 'activation-button', type: 'submit' }, 'Criar meu acesso');
    const element = node('form', { class: 'activation-form' }, control('Crie sua senha', password), node('p', { class: 'activation-tip' }, 'Use pelo menos 8 caracteres.'), control('Repita a senha', confirm), error, button);
    element.addEventListener('submit', async event => {
      event.preventDefault(); if (busy || !element.reportValidity()) return;
      if (password.value !== confirm.value) { error.textContent = 'As duas senhas precisam ser iguais.'; error.hidden = false; confirm.focus(); return; }
      busy = true; button.disabled = true; button.textContent = 'Criando seu acesso…'; error.hidden = true;
      try { const value = await request({ password: password.value }); password.value = ''; confirm.value = ''; result('Seu acesso está pronto.', 'Entre com seu e-mail e a senha que você acabou de criar.', { success: true, email: value.email || '', loginUrl: value.loginUrl }); }
      catch (issue) {
        password.value = ''; confirm.value = '';
        if (['access_activation_requires_review','access_activation_processing'].includes(issue.code)) result('Vamos conferir seu acesso.', issue.message, { recover: true });
        else if (issue.code === 'access_activation_existing_account') result('Você já tem uma conta.', issue.message);
        else { error.textContent = issue.message; error.hidden = false; }
      } finally { busy = false; button.disabled = false; button.textContent = 'Criar meu acesso'; }
    });
    root.replaceChildren(node('section', { class: 'activation-card' }, node('div', { class: 'activation-symbol', 'aria-hidden': 'true' }, node('img', { src: panelPaths?.asset('/assets/icons/users.webp') || '/assets/icons/users.webp', alt: '' })), node('p', { class: 'activation-kicker' }, 'SEU ESPAÇO NO PIRITUR'), node('h1', {}, 'Seu negócio. Seu painel.'), node('div', { class: 'activation-business' }, node('strong', {}, value.invitation.businessName), node('span', {}, value.emailMasked)), element));
  }
  async function load() {
    if (busy) return;
    if (!/^[A-Za-z0-9_-]{43}$/.test(token)) { result('Abra seu link de acesso.', 'Use o convite enviado pela equipe do PiriTur para criar sua senha.'); return; }
    busy = true;
    try { const value = await request(); if (!showStatus(value)) form(value); }
    catch (error) { result('Não conseguimos abrir seu acesso.', error.message, { refresh: error.status !== 404 && error.status !== 410 }); }
    finally { busy = false; }
  }
  void load();
})();
