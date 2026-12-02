const $ = (selector) => document.querySelector(selector);
const $$ = (selector) => [...document.querySelectorAll(selector)];
function readCheckoutToken() {
  if (window.agenteDeployment?.checkoutToken) return window.agenteDeployment.checkoutToken(location);
  const query = new URL(`${location.origin}${location.pathname}${location.search || ''}`).searchParams;
  const valid = value => typeof value === 'string' && /^[A-Za-z0-9_-]{1,200}$/.test(value);
  const legacy = location.pathname.match(/^\/(?:(?:agente|reservapiri)\/)?checkout\/([^/]+)\/?$/);
  if (!legacy && !/^\/(?:(?:agente|reservapiri)\/)?checkout\.html$/.test(location.pathname)) return '';
  if (query.has('token')) { const value = query.get('token'); return valid(value) ? value : ''; }
  if (!legacy) return '';
  try { const value = decodeURIComponent(legacy[1]); return valid(value) ? value : ''; } catch { return ''; }
}
const token = readCheckoutToken();
const API = '/api/agente';
const checkoutPath = `/checkout/${encodeURIComponent(token || '')}`;
const apiUrl = path => window.agenteDeployment?.apiUrl(path) || `${API}${path}`;
let booking;
let polling;
let busy = false;
let selectedMethod = 'pix';
let toastTimer;
let currentStep = 1;
let maxStep = 1;
let guestSaved = false;
let summaryExpanded = false;
const money = (value) => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format((Number(value) || 0) / 100);
const dateLabel = (value) => {
  const date = new Date(`${String(value || '').slice(0, 10)}T12:00:00`);
  return Number.isNaN(date.getTime()) ? '—' : date.toLocaleDateString('pt-BR', { day: '2-digit', month: 'short' });
};
function feedback(id, message = '', error = false) {
  const element = document.getElementById(id);
  element.textContent = message;
  element.classList.toggle('error', error);
}
function toast(message) {
  clearTimeout(toastTimer);
  $('#toast').textContent = message;
  $('#toast').hidden = false;
  toastTimer = setTimeout(() => { $('#toast').hidden = true; }, 3500);
}
function safeImage(value) {
  if (!value) return '';
  if (/^data:image\/(png|jpeg|webp);base64,[a-z\d+/=]+$/i.test(value)) return value;
  try { const url = new URL(value, location.origin); return url.protocol === 'https:' || url.origin === location.origin ? url.href : ''; } catch { return ''; }
}
async function request(suffix = '', options = {}) {
  const response = await fetch(apiUrl(`${checkoutPath}${suffix}`), {
    ...options,
    credentials: 'same-origin',
    headers: { Accept: 'application/json', ...(options.body ? { 'Content-Type': 'application/json' } : {}) },
    body: options.body ? JSON.stringify(options.body) : undefined,
    cache: 'no-store',
    referrerPolicy: 'no-referrer',
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(result.error || result.message || 'Não foi possível concluir esta solicitação. Tente novamente.');
  return result.booking || result;
}
function isDemo() { return booking?.mode !== 'live'; }
function isQuarantined() { return ['simulation_quarantined','quarantined','quarantine'].includes(booking?.status) || ['quarantined','quarantine','simulation_quarantined'].includes(booking?.payment?.status); }
function isPaid() { if (isQuarantined()) return false; return ['paid', 'confirmed', 'simulated'].includes(booking?.payment?.status) || ['paid', 'confirmed', 'demo_confirmed', 'payment_confirmed'].includes(booking?.status); }
function isExpired() { return ['expired', 'cancelled', 'canceled'].includes(booking?.status) || ['expired', 'cancelled', 'canceled'].includes(booking?.payment?.status); }
function guestComplete(guest = {}) {
  return String(guest.name || '').trim().length >= 2
    && /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(String(guest.email || '').trim())
    && /^[1-9]\d{9,14}$/.test(String(guest.phone || '').replace(/\D/g, ''));
}
function formGuest() {
  return { name: $('#guest-name').value.trim(), email: $('#guest-email').value.trim(), phone: $('#guest-phone').value.trim() };
}
function validateGuest() {
  const guest = formGuest();
  $('#guest-name').setCustomValidity(guest.name.length >= 2 ? '' : 'Informe o nome completo do responsável.');
  $('#guest-email').setCustomValidity(/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(guest.email) ? '' : 'Informe um e-mail válido.');
  $('#guest-phone').setCustomValidity(/^[1-9]\d{9,14}$/.test(guest.phone.replace(/\D/g, '')) ? '' : 'Informe um WhatsApp com DDD.');
  return $('#guest-form').reportValidity();
}
function selectPayment(method) {
  selectedMethod = method === 'card' ? 'card' : 'pix';
  $$('[data-payment]').forEach((tab) => {
    const active = tab.dataset.payment === selectedMethod;
    tab.classList.toggle('active', active);
    tab.setAttribute('aria-selected', String(active));
    tab.setAttribute('tabindex', active ? '0' : '-1');
  });
  $('#pix-content').hidden = selectedMethod !== 'pix';
  $('#card-content').hidden = selectedMethod !== 'card';
  syncWizard();
}
function showStep(next, focus = true) {
  if (busy || isPaid()) return;
  if (next === 3 && (!guestSaved || !guestComplete(formGuest()))) next = 2;
  currentStep = Math.max(1, Math.min(3, next));
  maxStep = Math.max(maxStep, currentStep);
  summaryExpanded = false;
  syncWizard();
  if (focus) {
    $('#checkout-title').focus({ preventScroll: true });
    window.scrollTo({ top: 0, behavior: 'auto' });
  }
}
function syncWizard() {
  if (!booking) return;
  const paid = isPaid();
  const quarantine = isQuarantined();
  const review = currentStep === 1 || paid || quarantine;
  $('#checkout-grid').classList.toggle('wizard-review', review);
  $('#checkout-grid').classList.toggle('wizard-data', currentStep === 2 && !paid);
  $('#checkout-grid').classList.toggle('wizard-payment', currentStep === 3 && !paid);
  $('#checkout-main').hidden = review;
  $('#guest-card').hidden = currentStep !== 2 || paid;
  $('#payment-card').hidden = currentStep !== 3 || paid;
  $('#checkout-progress').hidden = paid || quarantine;
  $('#review-actions').hidden = currentStep !== 1 || paid || quarantine;
  $('#summary-toggle').hidden = review;
  $('#summary-extra').hidden = !review && !summaryExpanded;
  $('#summary-toggle').setAttribute('aria-expanded', String(review || summaryExpanded));
  $('#summary-toggle').textContent = summaryExpanded ? 'Recolher detalhes' : 'Ver detalhes da estadia';
  $('#summary-continue').textContent = guestSaved ? 'Continuar para pagamento' : 'Continuar para seus dados';
  $$('[data-checkout-step]').forEach((button) => {
    const step = Number(button.dataset.checkoutStep);
    button.disabled = busy || step > maxStep || (step === 3 && !guestSaved);
    button.classList.toggle('completed', step < currentStep);
    if (step === currentStep) button.setAttribute('aria-current', 'step');
    else button.removeAttribute('aria-current');
  });
  const guest = formGuest();
  $('#payment-guest-name').textContent = guest.name || 'Responsável pela estadia';
  $('#payment-guest-contact').textContent = [guest.email, guest.phone].filter(Boolean).join(' · ');
  $('#payment-heading').textContent = selectedMethod === 'card' ? 'Dados do cartão' : 'Pagamento com Pix';
  $('#payment-description').textContent = `Total da estadia: ${money(booking.quote?.totalCents)}.`;
  const title = quarantine ? 'Este teste precisa de revisão.' : paid ? (isDemo() ? 'Demonstração concluída.' : 'Pagamento confirmado.')
    : currentStep === 1 ? 'Confira sua estadia.' : currentStep === 2 ? 'Seus dados para a estadia.'
      : selectedMethod === 'card' ? 'Pague com cartão.' : 'Pague com Pix.';
  $('#checkout-title').textContent = title;
  $('#checkout-step-caption').textContent = paid ? 'TUDO CERTO POR AQUI' : `ETAPA ${currentStep} DE 3`;
  $('#checkout-subtitle').textContent = quarantine ? 'Peça um novo link à equipe para continuar sua estadia.' : paid ? 'Os detalhes da sua estadia estão abaixo.'
    : currentStep === 1 ? 'Confira as datas e o valor antes de continuar.'
      : currentStep === 2 ? 'Revise seus dados uma única vez para seguir ao pagamento.'
        : 'Seus dados já estão preenchidos. É só escolher como pagar.';
}
function setBusy(value) {
  busy = value;
  $('#generate-pix').disabled = value || isPaid() || isExpired() || isQuarantined();
  $('#pay-card').disabled = value || isPaid() || isExpired() || isQuarantined();
  $('#save-guest').disabled = value || isPaid() || isExpired() || isQuarantined();
  $$('#guest-back,#edit-guest,#payment-back,#review-booking,#summary-continue,[data-payment]').forEach((button) => { button.disabled = value; });
  syncWizard();
}
function render(initial = false) {
  const quote = booking.quote || {};
  const guest = booking.guest || {};
  const payment = booking.payment || {};
  const property = typeof booking.property === 'string' ? booking.property : booking.property?.name;
  $('#summary-property').textContent = property || 'Grupo Zanotto';
  $('#summary-photo').alt = property || 'Propriedade do Grupo Zanotto';
  renderConditions(quote, booking.property?.policies || {});
  $('#summary-room').textContent = quote.roomName || 'Estadia no Grupo Zanotto';
  $('#summary-arrival').textContent = dateLabel(quote.arrival);
  $('#summary-departure').textContent = dateLabel(quote.departure);
  const adults = Number(quote.adults) || 0;
  const kids = Number(quote.kids) || 0;
  $('#summary-guests').textContent = `${adults} ${adults === 1 ? 'adulto' : 'adultos'}${kids ? ` + ${kids} ${kids === 1 ? 'criança' : 'crianças'}` : ''}`;
  $('#summary-nights').textContent = `${Number(quote.nights) || 0} ${Number(quote.nights) === 1 ? 'diária' : 'diárias'}`;
  const priceSource = typeof quote.source === 'object' ? quote.source?.provider || quote.source?.name : quote.source;
  $('#summary-nightly').textContent = quote.nightlyCents ? `${money(quote.nightlyCents)} / ${priceSource === 'artax' ? 'noite (média)' : 'noite'}` : 'Incluídas no total';
  $('#summary-total').textContent = money(quote.totalCents);
  $('#summary-price-note').textContent = priceSource === 'demo' ? 'Tarifa fictícia de demonstração · BRL' : 'Valor da estadia para as datas informadas · BRL';
  $('#reservation-reference').textContent = `Referência: ${String(booking.id || '').slice(0, 16)}`;
  const photo = safeImage(quote.photoUrl);
  $('#summary-photo').hidden = !photo;
  if (photo && $('#summary-photo').src !== photo) $('#summary-photo').src = photo;
  $('#checkout-quarantine').hidden = !isQuarantined();
  $('#demo-notice').hidden = !isDemo() || isQuarantined();
  $('#live-notice').hidden = isDemo() || isQuarantined();
  $('#demo-card-placeholder').hidden = !isDemo();
  $('#card-form').hidden = isDemo();
  $('#generate-pix').textContent = isDemo() ? 'Gerar QR de demonstração' : 'Gerar QR Code Pix';
  $('#pay-card').textContent = `Pagar ${money(quote.totalCents)} com cartão`;
  $('#pix-intro').textContent = isDemo() ? 'Veja como o código aparece para o hóspede. Este QR de demonstração não permite pagamentos.' : 'Gere o QR Code para pagar o valor exato da sua estadia.';
  $('#summary-artax-note').textContent = isDemo() ? 'Esta é uma demonstração, sem cobrança e sem confirmação de hospedagem real.' : 'Você recebe a confirmação pelo WhatsApp após o pagamento.';
  if (initial) {
    $('#guest-name').value = guest.name || '';
    $('#guest-email').value = guest.email || '';
    $('#guest-phone').value = guest.phone || '';
    guestSaved = guestComplete(guest);
    currentStep = guestSaved ? 3 : 1;
    maxStep = currentStep;
    selectedMethod = payment.method === 'card' ? 'card' : 'pix';
    const maxInstallments = Math.max(1, Math.min(12, Number(booking.maxInstallments) || 4));
    $('#card-installments').replaceChildren();
    for (let index = 1; index <= maxInstallments; index++) {
      const option = document.createElement('option');
      option.value = String(index);
      option.textContent = index === 1 ? `À vista · ${money(quote.totalCents)}` : `${index}x de ${money(Math.round(quote.totalCents / index))}`;
      $('#card-installments').append(option);
    }
  }
  const paid = isPaid();
  $('#checkout-success').hidden = !paid;
  $('#payment-card').hidden = paid;
  if (paid) {
    $('#success-title').textContent = isDemo() ? 'Simulação de pagamento registrada.' : 'Pagamento confirmado.';
    $('#success-description').textContent = isDemo() ? 'O teste foi concluído. Nenhum valor foi cobrado e este registro não confirma uma hospedagem real.' : `Reserva registrada. A equipe da ${property || 'propriedade'} acompanhará sua hospedagem.`;
    $('#success-artax').textContent = `${isDemo() ? 'Referência da demonstração' : 'Referência da reserva'}: ${booking.id}`;
    $$('#guest-form input').forEach((element) => { element.disabled = true; });
    $('#save-guest').hidden = true;
  }
  const hasPix = payment.method === 'pix' && !!(payment.copyPaste || payment.qrDataUrl);
  $('#pix-before').hidden = hasPix;
  $('#pix-after').hidden = !hasPix;
  if (hasPix) {
    $('#pix-heading').textContent = isDemo() ? 'QR de demonstração' : 'Escaneie para pagar';
    $('#pix-description').textContent = isDemo() ? 'Este código demonstra a experiência. A confirmação do teste é feita no painel pelo administrador.' : 'Abra o app do seu banco e leia o QR Code, ou use o código copia e cola.';
    $('#pix-code').value = payment.copyPaste || '';
    $('#copy-pix').hidden = !payment.copyPaste;
    $('#copy-pix').textContent = isDemo() ? 'Copiar código de demonstração' : 'Copiar código Pix';
    const qr = safeImage(payment.qrDataUrl);
    $('#pix-image').hidden = !qr;
    if (qr && $('#pix-image').src !== qr) $('#pix-image').src = qr;
    $('#pix-image').alt = isDemo() ? 'QR Code de demonstração, sem valor para pagamento' : 'QR Code para pagar a reserva por Pix';
    $('#pix-status').textContent = isExpired() ? 'Código expirado' : isDemo() ? 'Aguardando simulação no painel' : 'Aguardando pagamento';
    updateCountdown();
  }
  if (isExpired()) feedback('payment-feedback', 'Esta cobrança ou reserva expirou. Solicite uma nova cotação na conversa.', true);
  selectPayment(selectedMethod);
  setBusy(busy);
}
function updateCountdown() {
  const expiresAt = booking?.payment?.expiresAt;
  const time = new Date(expiresAt).getTime();
  if (!expiresAt || Number.isNaN(time)) { $('#pix-expiration').textContent = ''; return; }
  const remaining = Math.max(0, Math.ceil((time - Date.now()) / 1000));
  const minutes = Math.floor(remaining / 60);
  const seconds = String(remaining % 60).padStart(2, '0');
  $('#pix-expiration').textContent = remaining ? `Validade do código: ${minutes}:${seconds}` : 'Validade encerrada. Solicite uma nova cotação na conversa.';
}
async function saveGuest(showFeedback = true) {
  if (!validateGuest()) throw new Error('Complete os dados do hóspede antes de continuar.');
  const guest = formGuest();
  const result = await request('/guest', { method: 'PATCH', body: guest });
  if (result.id && result.quote) booking = result;
  else booking.guest = guest;
  guestSaved = true;
  maxStep = 3;
  if (showFeedback) feedback('guest-feedback', 'Dados salvos.');
}
function poll() {
  clearTimeout(polling);
  if (isPaid() || isExpired() || isQuarantined()) return;
  polling = setTimeout(async () => {
    if (!document.hidden && !busy) {
      try { booking = await request('/status'); render(); }
      catch { /* A temporary connection error should not interrupt a guest filling the form. */ }
    }
    poll();
  }, 5000);
}
$('#guest-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  if (busy) return;
  setBusy(true);
  feedback('guest-feedback', 'Salvando…');
  try { await saveGuest(); setBusy(false); showStep(3); }
  catch (error) { feedback('guest-feedback', error.message, true); }
  finally { setBusy(false); }
});
$$('[data-payment]').forEach((button) => button.addEventListener('click', () => {
  selectPayment(button.dataset.payment);
  feedback('payment-feedback');
}));
$$('[data-payment]').forEach((button) => button.addEventListener('keydown', (event) => {
  if (!['ArrowLeft', 'ArrowRight'].includes(event.key)) return;
  event.preventDefault();
  const method = selectedMethod === 'card' ? 'pix' : 'card';
  selectPayment(method);
  document.getElementById(`${method}-tab`).focus();
}));
$$('[data-checkout-step]').forEach((button) => button.addEventListener('click', () => { showStep(Number(button.dataset.checkoutStep)); }));
$('#summary-continue').addEventListener('click', () => { showStep(guestSaved ? 3 : 2); });
$('#guest-back').addEventListener('click', () => { showStep(1); });
$('#edit-guest').addEventListener('click', () => { showStep(2); });
$('#payment-back').addEventListener('click', () => { showStep(2); });
$('#review-booking').addEventListener('click', () => { showStep(1); });
$('#summary-toggle').addEventListener('click', () => { summaryExpanded = !summaryExpanded; syncWizard(); });
$$('#guest-form input').forEach((input) => input.addEventListener('input', () => {
  input.setCustomValidity('');
  guestSaved = false;
  feedback('guest-feedback');
  syncWizard();
}));
$('#generate-pix').addEventListener('click', async () => {
  if (busy || isPaid() || currentStep !== 3) return;
  setBusy(true);
  feedback('payment-feedback', isDemo() ? 'Preparando demonstração…' : 'Preparando cobrança Pix…');
  try {
    if (!guestSaved || !guestComplete(formGuest())) { setBusy(false); showStep(2); throw new Error('Revise seus dados para continuar.'); }
    booking = await request('/pix', { method: 'POST', body: {} });
    render();
    feedback('payment-feedback', isDemo() ? 'QR de demonstração preparado. Nenhum pagamento será cobrado.' : 'Cobrança preparada. A confirmação será atualizada automaticamente.');
    poll();
  } catch (error) { feedback('payment-feedback', error.message, true); }
  finally { setBusy(false); }
});
$('#copy-pix').addEventListener('click', async () => {
  try { await navigator.clipboard.writeText($('#pix-code').value); toast(isDemo() ? 'Código de demonstração copiado.' : 'Código Pix copiado.'); }
  catch { $('#pix-code').focus(); $('#pix-code').select(); toast('Selecione e copie o código exibido.'); }
});
$('#card-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  if (busy || isPaid() || isDemo() || currentStep !== 3) return;
  setBusy(true);
  feedback('payment-feedback', 'Processando o pagamento. Aguarde nesta página…');
  const [month, year] = $('#card-expiry').value.replaceAll(' ', '').split('/');
  try {
    if (!guestSaved || !guestComplete(formGuest())) { setBusy(false); showStep(2); throw new Error('Revise seus dados para continuar.'); }
    const body = { card: { number: $('#card-number').value.replace(/\D/g, ''), holderName: $('#card-holder').value.trim(), expirationMonth: Number(month), expirationYear: year?.length === 2 ? 2000 + Number(year) : Number(year), securityCode: $('#card-cvv').value }, installments: Number($('#card-installments').value) };
    booking = await request('/card', { method: 'POST', body });
    render();
    feedback('payment-feedback', 'Pagamento processado. Confira a confirmação acima.');
    poll();
  } catch (error) { feedback('payment-feedback', error.message, true); }
  finally {
    $('#card-number').value = '';
    $('#card-cvv').value = '';
    $('#card-expiry').value = '';
    setBusy(false);
  }
});
$('#card-number').addEventListener('input', (event) => { event.target.value = event.target.value.replace(/\D/g, '').slice(0, 19).replace(/(.{4})/g, '$1 ').trim(); });
$('#card-expiry').addEventListener('input', (event) => { const value = event.target.value.replace(/\D/g, '').slice(0, 4); event.target.value = value.length > 2 ? `${value.slice(0, 2)}/${value.slice(2)}` : value; });
setInterval(updateCountdown, 1000);
(token ? request() : Promise.reject(new Error('Link de pagamento inválido. Solicite um novo link à equipe.'))).then((result) => {
  booking = result;
  render(true);
  $('#checkout-loading').hidden = true;
  $('#checkout-content').hidden = false;
  poll();
}).catch((error) => {
  $('#checkout-loading').hidden = true;
  $('#checkout-error').hidden = false;
  $('#checkout-error-message').textContent = error.message;
});

function renderConditions(quote, policies) {
  const readable = value => typeof value === 'string' ? value.replace(/<[^>]*>/g, ' ').replace(/\s+/g,' ').trim() : Array.isArray(value) ? value.map(readable).filter(Boolean).join(' · ') : value && typeof value === 'object' ? readable(value.description || value.text || value.name || '') : '';
  const entries = [['Cancelamento', readable(quote.cancellationPolicyPt || quote.cancellationPolicy || policies.cancellation)], ['Pagamento', readable(quote.prepaymentPolicyPt || quote.prepaymentPolicy || policies.prepayment)], ['Taxas', readable(quote.taxes)]].filter(([,text]) => text);
  for (const id of ['conditions-content','summary-conditions']) {
    const target = document.getElementById(id); target.replaceChildren();
    for (const [title,text] of entries) { const p=document.createElement('p'), strong=document.createElement('strong'); strong.textContent=title+': ';p.append(strong,document.createTextNode(text));target.append(p); }
  }
  document.getElementById('checkout-conditions').hidden = entries.length === 0;
  document.getElementById('summary-conditions').hidden = entries.length === 0;
}
