import { randomBytes, randomInt, randomUUID } from 'node:crypto';
import { catalog } from './catalog.js';
import { runDeepSeek, getDeepSeekStatus } from './deepseek.js';
import { createPms } from './pms.js';
import { createContactPolicy } from './contacts.js';
import { createPayments } from './payments.js';
import { createPropertyPricing } from './artax-api.js';
import { DEFAULT_PROPERTY_ID, migrateAgentData, sanitizeProperty, propertySnapshot, validatePropertyStay, buildReports, fold } from './properties.js';

const now = () => new Date().toISOString();
const money = cents => (cents / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const clean = (value, max = 120) => typeof value === 'string' ? value.trim().slice(0, max) : '';
const fail = (message, status = 422) => { throw Object.assign(new Error(message), { status }); };
const digits = value => clean(value).replace(/\D/g, '');
const emailOK = value => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(value);
const stayInput = value => Object.fromEntries(['arrival', 'departure', 'adults', 'kids', 'ages', 'pets'].filter(key => value?.[key] !== undefined).map(key => [key, structuredClone(value[key])]));
const sameStay = (left, right) => JSON.stringify(stableQuote({ kids: 0, ages: [], pets: 0, ...stayInput(left) })) === JSON.stringify(stableQuote({ kids: 0, ages: [], pets: 0, ...stayInput(right) }));
const stableQuote = value => {
  if (Array.isArray(value)) return value.map(stableQuote);
  if (!value || typeof value !== 'object') return value;
  return Object.fromEntries(Object.keys(value).sort().map(key => [key, stableQuote(value[key])]));
};
const sameQuote = (left, right) => {
  const comparable = quote => { const { quotedAt, expiresAt, ...fields } = quote || {}; return stableQuote(fields); };
  return JSON.stringify(comparable(left)) === JSON.stringify(comparable(right));
};
const displayDate = value => String(value).split('-').reverse().join('/');
const staySummary = quote => `🏡 ${quote.propertyName || quote.roomName?.replace(/ inteira.*$/, '') || 'Casa Elizabeth'} — casa inteira\n📅 ${displayDate(quote.arrival)} a ${displayDate(quote.departure)} · ${quote.nights} ${quote.nights === 1 ? 'noite' : 'noites'}\n👥 ${quote.adults} ${quote.adults === 1 ? 'adulto' : 'adultos'}${quote.kids ? ` e ${quote.kids} ${quote.kids === 1 ? 'criança' : 'crianças'}` : ''}\n💰 Total: ${money(quote.totalCents)}`;
const bubbleTexts = text => {
  const value = clean(text, 7000);
  if (value.length <= 500) return [value];
  const blocks = value.split(/\n\s*\n/).filter(Boolean), result = [];
  for (const block of blocks) {
    const previous = result[result.length - 1];
    if (previous && previous.length + block.length + 2 <= 500) result[result.length - 1] += `\n\n${block}`;
    else result.push(block);
  }
  return result.length <= 3 ? result : [...result.slice(0, 2), result.slice(2).join('\n\n')];
};
export const sanitizeGuest = (raw = {}, previous = {}) => {
  const guest = { ...previous };
  for (const field of ['name', 'email', 'phone']) if (raw[field] !== undefined) guest[field] = clean(raw[field], field === 'email' ? 180 : 100);
  if (guest.email && !emailOK(guest.email)) fail('Informe um e-mail válido.');
  if (guest.phone) {
    guest.phone = digits(guest.phone);
    if (!/^[1-9]\d{9,14}$/.test(guest.phone)) fail('Informe o telefone com DDD.');
  }
  return guest;
};

export function createEngine({ store, payments, simulatorPayments, whatsapp, publicUrl, photoService, pms, deepseek = runDeepSeek, pricing, typingDelay = ms => new Promise(resolve => setTimeout(resolve, ms)), allowedPhones, authStatus, checkoutStyle = process.env.AGENTE_CHECKOUT_STYLE || 'path' }) {
  if (!['path', 'query'].includes(checkoutStyle)) throw new Error('AGENTE_CHECKOUT_STYLE deve ser path ou query.');
  const { data, save } = store;
  const flush = async () => { await store.flush?.(); store.assertHealthy?.(); };
  const commit = async () => { save(); await flush(); };
  const storageFailure = error => typeof error?.code === 'string' && error.code.startsWith('AGENTE_STORE_');
  migrateAgentData(data);
  const getProperty = (id, includeDisabled = false) => {
    const property = data.properties.find(p => p.id === (typeof id === 'object' ? id?.id : id));
    if (!property || !includeDisabled && !property.enabled) fail('Propriedade não encontrada ou desativada.', 404);
    return property;
  };
  const credentialResolver = id => data.propertySecrets[id] || {};
  const credentialFlags = (id, supplied = credentialResolver(id)) => {
    const prefix = id === DEFAULT_PROPERTY_ID ? 'ARTAX_ELIZABETH' : id === 'casa-jardim-piri' ? 'ARTAX_JARDIM_PIRI' : '';
    const own = field => Object.prototype.hasOwnProperty.call(supplied, field);
    return { apiConfigured: Boolean(own('apiKey') ? supplied.apiKey : prefix && process.env[`${prefix}_API_KEY`]),
      publicKeyConfigured: Boolean(own('publicKey') ? supplied.publicKey : prefix && process.env[`${prefix}_PUBLIC_KEY`]),
      pmsWriteEnabled: typeof supplied.writeEnabled === 'boolean' ? supplied.writeEnabled : Boolean(prefix && process.env[`${prefix}_PMS_WRITE_ENABLED`] === 'true') };
  };
  pricing ||= createPropertyPricing({ propertyResolver: id => getProperty(id, true), credentialResolver });
  pms ||= createPms({ propertyResolver: id => getProperty(id, true), credentialResolver, save: commit });
  const enabledProperties = () => data.properties.filter(property => property.enabled);
  const propertySummary = property => ({ id: property.id, name: property.name, description: property.description, capacity: property.capacity,
    city: property.city, priceSource: property.priceSource, photoCount: property.photos?.length || 0, pendingInformation: property.pendingInformation,
    websiteUrl: property.websiteUrl || '', instagramUrl: property.instagramUrl || '' });
  const propertyContext = property => { const { sources, ...context } = propertySnapshot(property); return context; };
  const propertyNames = () => enabledProperties().map(property => property.name).join(', ');
  const selectedProperty = conversation => conversation.propertyId ? getProperty(conversation.propertyId) : fail('Antes de reservar, confirme qual hospedagem o cliente escolheu e use select_property. Informações, fotos e comparações não exigem essa escolha.');
  const listProperties = () => data.properties.map(p => ({ ...propertySnapshot(p), enabled: p.enabled, active: p.enabled, nightlyCents: p.nightlyCents || null,
    informationConfigured: !p.pendingInformation && Boolean(p.capacity), configured: !p.pendingInformation && Boolean(p.capacity) && (p.priceSource === 'demo' && Boolean(p.nightlyCents) || p.priceSource === 'artax' && credentialFlags(p.id).apiConfigured),
    ...credentialFlags(p.id),
    createdAt: p.createdAt, updatedAt: p.updatedAt }));
  const selectProperty = (conversation, id) => {
    const property = getProperty(id);
    delete conversation.localResearchRequest;
    if (conversation.propertyId !== id) {
      conversation.propertyId = id; conversation.quote = null; conversation.bookingId = null;
      // Guest identity and shared stay inputs survive a preference change.
      const previous = conversation.draft || {};
      conversation.draft = { ...previous, ...stayInput(conversation.researchStay || previous) };
      for (const key of ['propertyId', 'propertyName', 'roomId', 'roomName', 'photoUrl', 'totalCents', 'nightlyCents']) delete conversation.draft[key];
      const candidate = conversation.quoteCandidates?.[id];
      if (candidate?.propertyId === id && (!conversation.researchStay || sameStay(candidate, conversation.researchStay))) {
        conversation.quote = structuredClone(candidate);
        Object.assign(conversation.draft, stayInput(candidate));
      }
    }
    syncLead(conversation); save(); return property;
  };
  const mentionedProperties = content => {
    const normalized = fold(content);
    return enabledProperties().filter(property => normalized.includes(fold(property.name)) || normalized.includes(property.slug));
  };
  const photoQueryFromText = content => {
    let subject = fold(content);
    for (const property of enabledProperties()) subject = subject.replaceAll(fold(property.name), ' ').replaceAll(property.slug, ' ');
    const topics = [
      [/\b(?:quartos?|dormitorios?|acomodacoes)\b/, 'quarto suite dormitorio'], [/\bsuites?\b/, 'suite'], [/\bcamas?\b/, 'cama quarto suite'],
      [/\b(?:hidro|hidromassagem|jacuzzi)\b/, 'hidro hidromassagem jacuzzi'], [/\bpiscinas?\b/, 'piscina'],
      [/\bcozinhas?\b/, 'cozinha'], [/\bgourmet\b/, 'gourmet'], [/\bchurrasqueiras?\b/, 'churrasqueira'], [/\bfornos?\b/, 'forno'],
      [/\bsalas?\b/, 'sala'], [/\bjogos?\b/, 'jogos'], [/\bbanheiros?\b/, 'banheiro'], [/\bfachadas?\b/, 'fachada'],
      [/\bvarandas?\b/, 'varanda'], [/\b(?:garagem|estacionamento)\b/, 'garagem estacionamento'], [/\bjardins?\b/, 'jardim'],
      [/\bredes?\b/, 'redes'], [/\bdeck\b/, 'deck'], [/\blazer\b/, 'lazer'], [/\b(?:sauna|spa)\b/, 'sauna spa'],
      [/\brecepcao\b/, 'recepcao'], [/\bcafe\b/, 'cafe'],
    ].filter(([pattern]) => pattern.test(subject)).map(([, query]) => query);
    if (topics.length) return topics.join(' ');
    // An explicit, unrecognized subject must not silently fall back to unrelated
    // photos. Generic requests such as "ver fotos" deliberately have no query.
    const generic = new Set(['foto', 'fotos', 'imagem', 'imagens', 'mostre', 'mostrar', 'mande', 'manda', 'mandar', 'envie', 'enviar', 'veja', 'ver',
      'quero', 'gostaria', 'pode', 'poderia', 'voce', 'favor', 'por', 'para', 'das', 'dos', 'uma', 'umas', 'uns', 'casa', 'casas', 'hospedagem', 'hospedagens',
      'ambientes', 'geral', 'gerais', 'todas', 'todos', 'algumas', 'alguns', 'mais', 'outras', 'outros', 'novas', 'novos']);
    return subject.split(/[^a-z0-9]+/).filter(term => term.length > 2 && !generic.has(term)).join(' ');
  };
  const detectPreference = content => {
    const matches = mentionedProperties(content), normalized = fold(content);
    return matches.length === 1 && /\b(?:prefiro|escolho|escolhi|quero reservar|vamos reservar|pode reservar|vou reservar|quero fechar|vamos fechar|quero ficar|vamos ficar)\b/.test(normalized) ? matches[0].id : null;
  };
  function syncLead(conversation, status) {
    let lead = data.leads.find(l => l.conversationId === conversation.id && l.propertyId === (conversation.propertyId || null));
    if (!lead) {
      lead = { id: randomUUID(), conversationId: conversation.id, propertyId: conversation.propertyId || null, source: conversation.source,
        name: '', phone: '', email: '', status: 'new', stage: 'new', tags: [], notes: '', createdAt: conversation.createdAt || now(), updatedAt: now() };
      data.leads.unshift(lead);
    }
    const guest = conversation.guest || {};
    if (guest.name) lead.name = guest.name;
    else if (!lead.name) lead.name = conversation.name || 'Visitante';
    if (guest.phone || conversation.senderPhone) lead.phone = guest.phone || conversation.senderPhone;
    if (guest.email) lead.email = guest.email;
    if (status && (!lead.manualStatus || status === 'won')) { lead.status = status; lead.stage = status; }
    lead.updatedAt = now();
    return lead;
  }
  for (const conversation of data.conversations) {
    if (!data.leads.some(lead => lead.conversationId === conversation.id && lead.propertyId === (conversation.propertyId || null))) syncLead(conversation);
  }
  const contactPolicy = createContactPolicy(allowedPhones ?? process.env.AGENTE_ALLOWED_PHONES ?? process.env.RESERVAPIRI_ALLOWED_PHONES ?? data.settings.allowedPhones ?? []);
  if (JSON.stringify(data.settings.allowedPhones) !== JSON.stringify(contactPolicy.allowedPhones)) { data.settings.allowedPhones = contactPolicy.allowedPhones; save(); }
  const mayContact = conversation => conversation.source !== 'whatsapp' || contactPolicy.allows({ jid: conversation.jid, phone: conversation.senderPhone });
  const paymentMode = payments.mode || 'demo';
  simulatorPayments ||= paymentMode === 'demo' ? payments : createPayments({ mode: 'demo' });
  if (simulatorPayments.mode !== 'demo') throw new Error('O laboratório aceita somente um adapter de pagamentos de demonstração.');
  const paymentsForConversation = conversation => conversation?.source === 'simulator' ? simulatorPayments : payments;
  const paymentsForBooking = booking => paymentsForConversation({ source: booking.source || data.conversations.find(c => c.id === booking.conversationId)?.source || 'whatsapp' });
  const isLegacyLiveSimulation = booking => (booking.source || data.conversations.find(c => c.id === booking.conversationId)?.source) === 'simulator' && booking.mode !== 'demo';
  const quarantineSimulation = booking => {
    if (booking.quarantine?.reason === 'legacy_simulator_live') return;
    booking.quarantine = { reason: 'legacy_simulator_live', createdAt: now(), message: 'Registro legado de laboratório em modo real. Requer conferência manual; envio automático ao PMS e notificações bloqueados.' };
    booking.status = 'simulation_quarantined';
    booking.notification = { ...booking.notification, status: 'blocked_simulation' };
    save();
  };
  const queues = new Map();
  const locked = (key, work) => {
    const prior = queues.get(key) || Promise.resolve();
    const result = prior.catch(() => {}).then(async () => { await flush(); const value = await work(); await flush(); return value; });
    queues.set(key, result);
    result.finally(() => { if (queues.get(key) === result) queues.delete(key); }).catch(() => {});
    return result;
  };
  const byToken = token => data.bookings.find(b => b.token === token) || fail('Reserva não encontrada.', 404);
  const byId = id => data.bookings.find(b => b.id === id) || fail('Reserva não encontrada.', 404);
  const conversationFor = booking => data.conversations.find(c => c.id === booking.conversationId);
  const viewBooking = booking => ({ id: booking.id, token: booking.token, guest: booking.guest, quote: booking.quote,
    payment: booking.payment, status: booking.status, artax: booking.artax, createdAt: booking.createdAt,
    expiresAt: booking.expiresAt, mode: booking.mode, propertyId: booking.propertyId || DEFAULT_PROPERTY_ID,
    maxInstallments: Math.max(1, Math.min(12, Number(paymentsForBooking(booking).integrations?.().maxInstallments) || 4)),
    property: { ...(booking.property || propertySnapshot(getProperty(booking.propertyId || DEFAULT_PROPERTY_ID, true))), notice: booking.quote.notice || booking.property?.notice || '' },
    notification: booking.notification, artaxNotification: booking.artaxNotification, quarantine: booking.quarantine, checkoutUrl: checkoutStyle === 'query' ? `${publicUrl}/checkout.html?token=${encodeURIComponent(booking.token)}` : `${publicUrl}/agente/checkout/${booking.token}` });
  const pushMessage = (conversation, role, content, extra = {}) => {
    const message = { id: randomUUID(), role, propertyId: conversation.propertyId || null, content: clean(content, 8000), createdAt: now(), ...extra };
    conversation.messages.push(message);
    conversation.messages = conversation.messages.slice(-120);
    conversation.updatedAt = now();
    syncLead(conversation, role === 'assistant' && !conversation.quote ? 'contacted' : undefined);
    save();
    return message;
  };
  const setTyping = async (conversation, active) => {
    if (conversation.source !== 'whatsapp' || !mayContact(conversation) || typeof whatsapp.setTyping !== 'function') return false;
    try { return await whatsapp.setTyping(conversation.jid, active); } catch { return false; }
  };
  const waitWithTyping = async conversation => {
    await flush();
    await setTyping(conversation, true);
    await typingDelay(randomInt(3000, 5001));
    await flush();
  };
  async function deliver(conversation, content, extra = {}) {
    const message = pushMessage(conversation, 'assistant', content, extra);
    if (conversation.source === 'whatsapp') {
      if (!mayContact(conversation) || !data.settings.enabled || conversation.status === 'human') return message;
      try {
        const payloads = extra.images?.length
          ? extra.images.map(img => ({ imageUrl: img.url, caption: img.caption || content }))
          : extra.qrDataUrl
            ? [{ imageBuffer: Buffer.from(extra.qrDataUrl.split(',')[1], 'base64'), caption: content }]
            : [{ text: content }];
        let sent=0,unavailable=0;message.deliveredCount=0;
        for (const payload of payloads) {
          let outgoing=payload;
          if(payload.imageUrl && photoService){
            try{const photo=await photoService.load(payload.imageUrl,{variant:'message'});outgoing={imageBuffer:photo.buffer,caption:payload.caption};}
            catch{unavailable++;continue;}
          }
          await waitWithTyping(conversation);
          if (!mayContact(conversation) || !data.settings.enabled || conversation.status === 'human') { message.delivery = 'paused'; save(); return message; }
          await whatsapp.send(conversation.jid, outgoing);message.deliveredCount=++sent;
        }
        message.delivery = unavailable ? sent ? 'partial' : 'failed' : 'sent';
        if(unavailable)conversation.lastError=sent?'Algumas fotos não puderam ser carregadas. As demais foram enviadas.':'As fotos não puderam ser carregadas. Tente novamente ou solicite apoio humano.';
      } catch (error) {
        if (storageFailure(error)) throw error;
        message.delivery = 'failed';
        conversation.lastError = 'Falha ao enviar no WhatsApp. Confira a conexão.';
      } finally { await setTyping(conversation, false); }
      await commit();
    }
    return message;
  }
  function assertGuest(booking) {
    if (!booking.guest.name || !emailOK(booking.guest.email) || !/^[1-9]\d{9,14}$/.test(booking.guest.phone || ''))
      fail('Preencha nome, e-mail e telefone antes de gerar o pagamento.');
  }
  function assertPayable(booking) {
    if (booking.payment?.status === 'paid') return false;
    if (booking.payment?.status === 'processing' || booking.payment?.status === 'review') fail('Pagamento em análise. Aguarde a conferência antes de tentar novamente.', 409);
    if (Date.parse(booking.expiresAt) <= Date.now()) fail('A cotação expirou. Solicite uma nova cotação na conversa.', 410);
    // Never charge a fictional tariff or use the Zanotto PMS to book Elizabeth.
    if (booking.mode === 'live' && (!['artax', 'artax-api'].includes(booking.quote.source) || booking.quote.sourceType !== 'api')) fail('Cobranças reais exigem uma cotação autenticada da API Artax da propriedade. Tarifa pública ou demonstrativa não pode ser cobrada.', 409);
    assertGuest(booking);
    return true;
  }
  function assertPaymentMode(booking) {
    if (booking.mode !== (paymentsForBooking(booking).mode || 'demo')) fail('Este checkout pertence a outro modo de pagamento. Solicite um novo link na conversa.', 409);
  }
  async function queryQuote(conversation, property, args) {
    if (property.priceSource === 'pending') fail(`A consulta de preços de ${property.name} ainda precisa ser configurada pela equipe. Posso encaminhar seu pedido ao atendimento humano.`);
    if (conversation.draft?.petsMentioned && (args.pets === 0 || args.pets === undefined && conversation.draft.pets === undefined)) fail('O hóspede mencionou animais. Confirme a quantidade e as condições com a equipe; não consulte uma estadia sem animais.');
    const stay = validatePropertyStay(property, { ...args, pets: args.pets ?? conversation.draft?.pets ?? 0 });
    const ages = Array.isArray(args.ages) ? args.ages : [];
    if (property.priceSource !== 'demo' && (ages.length !== stay.kids || ages.some(age => !Number.isInteger(age) || age < 0 || age > 17)))
      fail('Para consultar o valor correto no Artax, informe a idade de cada criança (de 0 a 17 anos).');
    const result = property.priceSource === 'demo'
      ? { ...stay, ages, totalCents: property.nightlyCents * stay.nights, nightlyCents: property.nightlyCents, source: 'demo', currency: 'BRL', quotedAt: now(), expiresAt: new Date(Date.now() + 5 * 60_000).toISOString(), notice: 'Tarifa fictícia para demonstração. Não representa preço ou disponibilidade reais.' }
      : await pricing.getQuote({ ...stay, ages }, property);
    if (!Number.isSafeInteger(result.totalCents) || result.totalCents <= 0) fail('O motor Artax não retornou um preço válido.', 503);
    if (property.priceSource === 'artax' && (!['artax', 'artax-api'].includes(result.source) || result.sourceType !== 'api')) fail('A fonte configurada não retornou uma cotação autenticada da API Artax.', 503);
    if (result.propertyId && result.propertyId !== property.id || !sameStay({ ...stay, ...result }, stay) || result.currency && result.currency !== 'BRL') fail('A cotação retornada não corresponde à propriedade, período, ocupação ou moeda solicitados.', 502);
    if (!Number.isFinite(Date.parse(result.expiresAt)) || Date.parse(result.expiresAt) <= Date.now()) fail('O motor não retornou um prazo válido para esta cotação.', 502);
    return { ...stay, ...result, propertyId: property.id, propertyName: property.name };
  }
  const rememberQuotes = (conversation, quotes, request, errors = []) => {
    conversation.quoteCandidates = { ...conversation.quoteCandidates };
    for (const error of errors) delete conversation.quoteCandidates[error.propertyId];
    for (const quote of quotes) conversation.quoteCandidates[quote.propertyId] = structuredClone(quote);
    conversation.researchStay = stayInput(request);
    save();
  };
  async function quoteFor(conversation, args) {
    const property = args.propertyId ? getProperty(args.propertyId) : selectedProperty(conversation);
    const isSelected = conversation.propertyId === property.id;
    if (isSelected) { conversation.quote = null; save(); }
    const quote = await queryQuote(conversation, property, args);
    rememberQuotes(conversation, [quote], quote);
    if (isSelected) {
      conversation.quote = quote;
      conversation.draft = { ...conversation.draft, ...stayInput(quote) };
      syncLead(conversation, 'qualified'); save();
    }
    return quote;
  }
  const researchProperties = (conversation, args = {}, allByDefault = false) => {
    const ids = args.propertyIds ?? (args.propertyId ? [args.propertyId] : !allByDefault && conversation.propertyId ? [conversation.propertyId] : enabledProperties().map(property => property.id));
    if (!Array.isArray(ids) || !ids.length || ids.some(id => typeof id !== 'string')) fail('Informe as hospedagens que deseja consultar.');
    return [...new Set(ids)].map(id => getProperty(id));
  };
  async function compareQuotes(conversation, args) {
    const properties = researchProperties(conversation, args, true), results = new Array(properties.length);
    let cursor = 0;
    const worker = async () => {
      for (;;) {
        const index = cursor++; if (index >= properties.length) return;
        const property = properties[index];
        try { results[index] = { quote: await queryQuote(conversation, property, { ...args, propertyId: property.id }) }; }
        catch (error) {
          if (storageFailure(error)) throw error;
          results[index] = { error: { propertyId: property.id, propertyName: property.name, code: clean(error.code || 'QUOTE_UNAVAILABLE', 80), message: error.status >= 400 && error.status < 600 ? clean(error.message, 500) : 'Não foi possível consultar esta hospedagem agora.' } };
        }
      }
    };
    await Promise.all(Array.from({ length: Math.min(2, properties.length) }, worker));
    const quotes = results.flatMap(result => result.quote ? [result.quote] : []), errors = results.flatMap(result => result.error ? [result.error] : []);
    rememberQuotes(conversation, quotes, quotes[0] || args, errors);
    const comparable = quotes.length > 0 && new Set(quotes.map(quote => quote.source === 'demo' ? 'demo' : 'live')).size === 1;
    const complete = errors.length === 0;
    const cheapest = complete && comparable ? [...quotes].sort((left, right) => left.totalCents - right.totalCents)[0] : null;
    return { quotes, errors, partial: !complete, complete, comparable, requestedPropertyIds: properties.map(property => property.id),
      cheapestPropertyId: cheapest?.propertyId || null, selectedPropertyId: conversation.propertyId || null,
      notice: !complete ? 'Comparação PARCIAL: uma ou mais hospedagens não retornaram cotação. Não é possível afirmar qual é a mais barata entre todas.' : !comparable ? 'As tarifas demonstrativas e reais não podem ser classificadas juntas.' : 'Mesmas datas e ocupação; compare também as condições específicas de cada tarifa. Nenhuma hospedagem foi selecionada ou reservada.' };
  }
  async function createBooking(conversation, args = {}) {
    const property = selectedProperty(conversation);
    const latestUserMessageId = conversation.messages.findLast(message => message.role === 'user')?.id;
    if (conversation.quoteConfirmationRequired?.propertyId === property.id && conversation.quoteConfirmationRequired.afterUserMessageId === latestUserMessageId) fail('Apresente o valor e as condições atualizados e aguarde uma nova confirmação do hóspede antes de gerar o checkout.', 409);
    if (args.propertyId && args.propertyId !== property.id) fail('O checkout deve corresponder à hospedagem explicitamente escolhida. Confirme a preferência antes de continuar.', 409);
    if (!conversation.quote) fail('Primeiro consulte datas e hóspedes para a hospedagem escolhida.');
    validatePropertyStay(property, conversation.quote);
    if (conversation.quote.propertyId !== property.id) fail('Refaça a cotação para a propriedade selecionada.', 409);
    if (conversation.researchStay && !sameStay(conversation.quote, conversation.researchStay)) fail('Confirme as datas e a ocupação da hospedagem escolhida antes de gerar o checkout.', 409);
    const previousQuote = conversation.quote;
    await quoteFor(conversation, previousQuote);
    if (!sameQuote(previousQuote, conversation.quote)) {
      conversation.quoteConfirmationRequired = { propertyId: property.id, afterUserMessageId: latestUserMessageId || null, createdAt: now() }; save();
      fail(`A tarifa ou suas condições foram atualizadas. O total atual é ${money(conversation.quote.totalCents)}. Apresente o novo resumo e peça confirmação antes de continuar.`, 409);
    }
    if (conversation.quoteConfirmationRequired?.propertyId === property.id) delete conversation.quoteConfirmationRequired;
    const validQuote = conversation.quote;
    const bookingMode = paymentsForConversation(conversation).mode || 'demo';
    let booking = data.bookings.find(b => b.id === conversation.bookingId);
    if (booking && (booking.propertyId || DEFAULT_PROPERTY_ID) === property.id && booking.mode === bookingMode && booking.payment?.status !== 'paid'
      && sameQuote(booking.quote, validQuote) && Date.parse(booking.expiresAt) > Date.now()) {
      booking.guest = sanitizeGuest(args, booking.guest);
      conversation.guest = booking.guest; syncLead(conversation);
      await commit(); return booking;
    }
    booking = {
      id: `RP-${randomBytes(5).toString('hex').toUpperCase()}`, token: randomBytes(24).toString('hex'),
      conversationId: conversation.id, quote: validQuote, guest: sanitizeGuest(args, conversation.guest || {}),
      propertyId: property.id, property: propertySnapshot(property), source: conversation.source,
      status: 'awaiting_payment', payment: { method: args.method === 'card' ? 'card' : 'pix', status: 'not_created' },
      artax: { status: 'not_sent', bookingId: null }, mode: bookingMode, createdAt: now(),
      expiresAt: validQuote.expiresAt || new Date(Date.now() + 30 * 60_000).toISOString(), notification: { status: 'not_required', attempts: 0 }
    };
    data.bookings.push(booking); conversation.bookingId = booking.id; conversation.guest = booking.guest;
    syncLead(conversation, 'qualified');
    await commit(); return booking;
  }
  async function notify(booking) {
    if (isLegacyLiveSimulation(booking)) { quarantineSimulation(booking); return; }
    if (booking.notification?.status === 'sent') return;
    const conversation = conversationFor(booking);
    if (!conversation) return;
    if (!mayContact(conversation)) {
      if (booking.notification?.status !== 'blocked_contact') { booking.notification = { ...booking.notification, status: 'blocked_contact' }; save(); }
      return;
    }
    const text = booking.mode === 'demo'
      ? `✅ Demonstração concluída! Pagamento SIMULADO de ${money(booking.quote.totalCents)}. Reserva ${booking.id}: ${booking.quote.roomName}, ${booking.quote.arrival} a ${booking.quote.departure}, ${booking.quote.adults + booking.quote.kids} hóspedes. Registro local ${booking.artax.bookingId || 'pendente'}. Nenhum valor cobrado e nenhuma reserva enviada ao Artax.`
      : booking.artax.status === 'confirmed'
        ? `✅ Pagamento confirmado! Reserva ${booking.artax.bookingId}: ${booking.quote.roomName}, ${booking.quote.arrival} a ${booking.quote.departure}. Total ${money(booking.quote.totalCents)}. Obrigado por escolher ${booking.property?.name || booking.quote.propertyName || 'nossa hospedagem'}!`
        : `✅ Pagamento confirmado${booking.guest.name ? `, ${booking.guest.name.split(' ')[0]}` : ''}!\n\n${staySummary(booking.quote)}\nReserva: ${booking.id}\n\nA equipe de ${booking.property?.name || booking.quote.propertyName || 'hospedagem'} acompanhará sua hospedagem. Será um prazer receber você!`;
    booking.notification = { ...booking.notification, status: 'queued', attempts: (booking.notification?.attempts || 0) + 1, attemptedAt: now() };
    await commit();
    // Payment notifications continue even when AI replies are paused.
    if (conversation.source === 'whatsapp') {
      try { await waitWithTyping(conversation); await whatsapp.send(conversation.jid, { text }); }
      catch (error) { if (storageFailure(error)) throw error; booking.notification.status = 'failed'; booking.notification.nextAttemptAt = new Date(Date.now() + 60_000).toISOString(); await commit(); return; }
      finally { await setTyping(conversation, false); }
    }
    const includesArtaxConfirmation = booking.mode === 'live' && booking.artax.status === 'confirmed' && booking.artax.bookingId;
    pushMessage(conversation, 'assistant', text, { notification: true, ...(includesArtaxConfirmation ? { artaxConfirmation: true, artaxBookingId: String(booking.artax.bookingId) } : {}), propertyId: booking.propertyId || DEFAULT_PROPERTY_ID });
    booking.notification.status = 'sent'; booking.notification.sentAt = now();
    if (includesArtaxConfirmation) booking.artaxNotification = { status: 'sent', bookingId: String(booking.artax.bookingId), sentAt: booking.notification.sentAt, via: 'payment_notification', attempts: 1 };
    await commit();
  }
  const needsArtaxConfirmation = booking => booking.mode === 'live' && !isLegacyLiveSimulation(booking) && booking.payment?.status === 'paid'
    && booking.artax?.status === 'confirmed' && Boolean(booking.artax.bookingId)
    && (booking.artaxNotification?.status !== 'sent' || booking.artaxNotification.bookingId !== String(booking.artax.bookingId));
  async function notifyArtaxConfirmation(booking) {
    if (!needsArtaxConfirmation(booking) || booking.notification?.status !== 'sent') return;
    const conversation = conversationFor(booking);
    if (!conversation) return;
    const bookingId = String(booking.artax.bookingId);
    if (!mayContact(conversation)) {
      if (booking.artaxNotification?.status !== 'blocked_contact') { booking.artaxNotification = { status: 'blocked_contact', bookingId }; await commit(); }
      return;
    }
    // Upgrade old records whose original payment message already included this
    // external reservation ID, without sending the same confirmation again.
    const previous = conversation.messages.find(message => message.role === 'assistant' && message.notification && message.propertyId === (booking.propertyId || DEFAULT_PROPERTY_ID) &&
      (message.artaxBookingId === bookingId || message.content?.startsWith(`✅ Pagamento confirmado! Reserva ${bookingId}:`)));
    if (previous) {
      booking.artaxNotification = { status: 'sent', bookingId, sentAt: previous.createdAt || booking.notification.sentAt || now(), via: 'payment_notification', attempts: 1 };
      await commit(); return;
    }
    const text = `✅ Sua reserva está confirmada!\nCódigo da reserva: ${bookingId}\n\n${staySummary(booking.quote)}\nSerá um prazer receber você!`;
    booking.artaxNotification = { ...booking.artaxNotification, status: 'queued', bookingId, attempts: (booking.artaxNotification?.attempts || 0) + 1, attemptedAt: now() };
    await commit();
    // Operational reservation confirmations follow the existing payment-notice
    // policy: keep working while automatic AI replies are paused.
    if (conversation.source === 'whatsapp') {
      try { await waitWithTyping(conversation); await whatsapp.send(conversation.jid, { text }); }
      catch (error) {
        if (storageFailure(error)) throw error;
        booking.artaxNotification.status = 'failed'; booking.artaxNotification.nextAttemptAt = new Date(Date.now() + 60_000).toISOString(); await commit(); return;
      } finally { await setTyping(conversation, false); }
    }
    pushMessage(conversation, 'assistant', text, { notification: true, artaxConfirmation: true, artaxBookingId: bookingId, propertyId: booking.propertyId || DEFAULT_PROPERTY_ID });
    booking.artaxNotification.status = 'sent'; booking.artaxNotification.sentAt = now(); await commit();
  }
  async function finalize(booking) {
    if (isLegacyLiveSimulation(booking)) { quarantineSimulation(booking); return; }
    if (booking.payment?.status !== 'paid') return;
    await flush();
    if (!['simulated', 'confirmed'].includes(booking.artax.status)) {
      try { booking.artax = await pms.createReservation(booking); }
      catch (error) { if (storageFailure(error)) throw error; booking.artax = { status: 'pending_retry', bookingId: null, message: 'Falha ao enviar a reserva. A equipe deve acompanhar.' }; }
      booking.status = booking.artax.status === 'simulated' ? 'demo_confirmed' : booking.artax.status === 'confirmed' ? 'confirmed' : 'paid_pending_artax';
      await commit();
    }
    await notify(booking);
    await notifyArtaxConfirmation(booking);
    const conversation = conversationFor(booking);
    if (conversation && booking.mode === 'live') { syncLead({ ...conversation, propertyId: booking.propertyId || DEFAULT_PROPERTY_ID, guest: booking.guest }, 'won'); save(); }
  }
  async function pix(booking) {
    return locked(`booking:${booking.id}`, async () => {
      if (!assertPayable(booking)) return viewBooking(booking);
      assertPaymentMode(booking);
      if (booking.payment?.method === 'pix' && booking.payment.status === 'pending' && Date.parse(booking.payment.expiresAt) > Date.now()) return viewBooking(booking);
      await flush();
      booking.payment = { ...await paymentsForBooking(booking).createPix({ id: booking.id, amountCents: booking.quote.totalCents, description: `${booking.property?.name || booking.quote.propertyName || 'Agente Zanotto'} ${booking.id}` }), method: 'pix' };
      await commit(); return viewBooking(booking);
    });
  }
  async function checkStatus(booking, force = false) {
    return locked(`booking:${booking.id}`, async () => {
      const adapter = paymentsForBooking(booking), adapterMode = adapter.mode || 'demo';
      const compatiblePix = booking.mode === adapterMode && booking.payment?.provider === (adapterMode === 'live' ? 'itau' : 'demo');
      const queryableStatus = booking.payment?.status === 'pending' || force && ['expired', 'canceled', 'cancelled'].includes(booking.payment?.status);
      if (compatiblePix && booking.payment?.method === 'pix' && queryableStatus && (force || !booking.lastBankCheckAt || Date.now() - Date.parse(booking.lastBankCheckAt) >= 3000)) {
        booking.lastBankCheckAt = now();
        const result = await adapter.checkPix(booking.payment);
        booking.payment = { ...booking.payment, ...result };
        await commit();
      }
      await finalize(booking);
      return viewBooking(booking);
    });
  }
  async function execute(conversation, name, args = {}) {
    switch (name) {
      case 'properties': return { properties: enabledProperties().map(propertySummary), selectedPropertyId: conversation.propertyId || null };
      case 'select_property': { const p = selectProperty(conversation, args.propertyId); return { property: propertyContext(p), selected: true }; }
      case 'catalog': {
        const catalogs = researchProperties(conversation, args).map(property => ({ property: propertyContext(property), propertyBrief: property.brief, policies: property.policies,
          rooms: [{ id: 'casa-inteira', name: `${property.name} inteira`, capacity: property.capacity, photos: property.photos,
            nightlyCents: property.priceSource === 'demo' ? property.nightlyCents : null, priceSource: property.priceSource }] }));
        return catalogs.length === 1 ? catalogs[0] : { properties: catalogs, selectedPropertyId: conversation.propertyId || null };
      }
      case 'guest_details': conversation.guest = sanitizeGuest(args, conversation.guest); syncLead(conversation); save(); return { saved: true, guest: conversation.guest };
      case 'photos': {
        const limit = args.limit ?? 3;
        if (!Number.isInteger(limit) || limit < 1 || limit > 3) fail('Envie de uma a três fotos por hospedagem.');
        const offset = args.offset ?? 0;
        if (!Number.isInteger(offset) || offset < 0 || offset > 29) fail('Informe uma posição de fotos entre zero e 29.');
        const topic = clean(args.query || args.topic, 120);
        const terms = fold(topic).split(/[^a-z0-9]+/).filter(term => term.length > 2).map(term => term.replace(/s$/, ''));
        const groups = [];
        for (const property of researchProperties(conversation, args)) {
          const matches = (property.photos || []).map((photo, photoIndex) => ({ url: typeof photo === 'string' ? photo : photo?.url, propertyId: property.id, photoIndex,
            caption: `${property.name}${typeof photo === 'object' && photo?.caption && photo.caption !== property.name ? ` — ${photo.caption}` : ''}` }))
            .filter(photo => photo.url && (!terms.length || terms.some(term => fold(photo.caption).replaceAll(fold(property.name), ' ').includes(term))));
          const photos = matches.slice(offset, offset + limit);
          const nextOffset = Math.min(matches.length, offset + photos.length), hasMore = nextOffset < matches.length;
          const delivered = photos.length ? await deliver(conversation, `Veja algumas fotos de ${property.name}.`, { images: photos, propertyId: property.id }) : null;
          const sent = conversation.source === 'whatsapp' ? Math.max(0, Math.min(photos.length, delivered?.deliveredCount || 0)) : photos.length;
          const partial = sent < photos.length || delivered?.delivery === 'partial';
          groups.push({ propertyId: property.id, propertyName: property.name, requested: photos.length, sent, partial, offset, nextOffset, hasMore,
            ...(delivered?.delivery ? { delivery: delivered.delivery } : {}),
            ...(!photos.length ? { error: matches.length ? 'Não há mais fotos nesta página para esta hospedagem.' : topic ? 'Não há fotos identificadas desse ambiente para esta hospedagem.' : 'Fotos ainda não disponíveis para esta hospedagem.' }
              : !sent ? { error: delivered?.delivery === 'paused' ? 'O envio de fotos está pausado nesta conversa.' : 'Não foi possível enviar as fotos desta hospedagem.' }
                : partial ? { error: 'Apenas parte das fotos foi enviada. Não confirme o envio das demais.' } : {}) });
        }
        const sent = groups.reduce((total, group) => total + group.sent, 0);
        return { sent, groups, partial: groups.some(group => group.partial || group.error), ...(!sent ? { error: 'Nenhuma foto foi enviada ou apresentada. Confira os erros de cada hospedagem.' } : {}), note: 'Confirme somente a quantidade sent de cada hospedagem. partial ou error indicam envio incompleto; não diga que todas foram enviadas. O laboratório apresenta as imagens sem envio externo. Nenhuma preferência foi alterada; não invente URLs ou repita o envio.' };
      }
      case 'quote': {
        return await quoteFor(conversation, args);
      }
      case 'compare_quotes': return await compareQuotes(conversation, args);
      case 'checkout': {
        selectedProperty(conversation);
        if (!['pix', 'card'].includes(args.method)) fail('Pergunte ao hóspede se prefere Pix ou cartão antes de gerar o checkout.');
        if (args.method === 'pix') {
          const guest = sanitizeGuest(args, conversation.guest || {});
          const missing = [!guest.name && 'nome', !guest.email && 'e-mail', !guest.phone && 'telefone com DDD'].filter(Boolean);
          if (missing.length) fail(`Para enviar o Pix na própria conversa, peça ao hóspede os dados que faltam: ${missing.join(', ')}. Não envie link externo para coletá-los.`);
        }
        const booking = await createBooking(conversation, args);
        const link = viewBooking(booking).checkoutUrl;
        const pixReady = args.method === 'pix' && booking.guest.name && booking.guest.email && booking.guest.phone;
        const cancellationPolicy = booking.quote.cancellationPolicyPt || booking.quote.cancellationPolicy;
        const prepaymentPolicy = booking.quote.prepaymentPolicyPt || booking.quote.prepaymentPolicy;
        const rateConditions = [cancellationPolicy && `Cancelamento: ${cancellationPolicy}`, prepaymentPolicy && `Pagamento: ${prepaymentPolicy}`].filter(Boolean).join('\n');
        await deliver(conversation, `${staySummary(booking.quote)}${rateConditions ? `\n\n${rateConditions}` : ''}\n\n${booking.mode === 'demo' ? 'Pagamento de teste, sem cobrança.\n' : ''}${pixReady ? 'Vou enviar seu Pix para confirmar a reserva. 😊' : `Confira o resumo e ${args.method === 'card' ? 'preencha os dados do cartão' : 'complete seus dados'} nesta página:\n${link}`}`);
        if (pixReady) {
          const result = await pix(booking);
          await deliver(conversation, booking.mode === 'demo' ? 'QR de teste, sem cobrança. A confirmação deste teste é feita pelo painel.' : 'Escaneie o QR Code no app do seu banco. 📱\nAssim que o pagamento for confirmado, aviso você por aqui.', { qrDataUrl: result.payment.qrDataUrl });
          await deliver(conversation, result.payment.copyPaste);
        }
        return { id: booking.id, propertyId: booking.propertyId, checkoutUrl: link, status: booking.status, mode: booking.mode, sent: true };
      }
      case 'payment_status': {
        if (!conversation.bookingId) return { error: 'Ainda não há reserva nesta conversa.' };
        const booking = await checkStatus(byId(conversation.bookingId));
        return { status: booking.status, payment: booking.payment.status, artax: booking.artax, mode: booking.mode };
      }
      case 'handoff': conversation.status = 'human'; save(); return { status: 'human', message: 'Atendimento humano solicitado; respostas automáticas pausadas nesta conversa.' };
      default: fail('Ferramenta desconhecida.');
    }
  }
  const quoteText = quote => `${staySummary(quote)}${quote.source === 'demo' ? '\nTarifa fictícia de demonstração.' : ''}\n\nQual é o nome completo do responsável pela reserva?`;
  async function localReply(conversation, text) {
    const normalized = text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
    if (/humano|atendente|pessoa de verdade/.test(normalized)) { await execute(conversation, 'handoff', {}); return 'Solicitei atendimento humano. As respostas automáticas foram pausadas nesta conversa.'; }
    if (/paguei|pagamento|comprovante|confirmado|status/.test(normalized) && conversation.bookingId && !/pix|cartao|credito/.test(normalized)) {
      const result = await execute(conversation, 'payment_status', {});
      return result.payment === 'paid' ? (result.mode === 'demo' ? 'O pagamento foi SIMULADO e o registro da demonstração foi concluído.' : 'O pagamento está confirmado pelo banco. Acompanhe a confirmação da reserva no resumo.') : 'O pagamento ainda não foi confirmado. Confirmamos somente após a consulta ao banco, nunca por comprovante ou mensagem.';
    }
    const property = conversation.propertyId ? selectedProperty(conversation) : null;
    const mentioned = mentionedProperties(text), targets = mentioned.length ? mentioned : property ? [property] : enabledProperties();
    const draft = conversation.draft ||= {};
    const isoDates = text.match(/\b\d{4}-\d{2}-\d{2}\b/g);
    const brDates = [...text.matchAll(/\b(\d{1,2})\/(\d{1,2})(?:\/(\d{4}))?\b/g)].map(m => `${m[3] || new Intl.DateTimeFormat('en', { year: 'numeric', timeZone: 'America/Sao_Paulo' }).format(new Date())}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`);
    const dates = isoDates?.length ? isoDates : brDates;
    if (dates.length >= 2) { draft.arrival = dates[0]; draft.departure = dates[1]; conversation.quote = null; }
    else if (dates.length === 1) { if (!draft.arrival) draft.arrival = dates[0]; else draft.departure = dates[0]; }
    const adults = normalized.match(/\b(\d+)\s*(?:adultos?|pessoas?|hospedes?)/);
    const kids = normalized.match(/\b(\d+)\s*criancas?/);
    if (adults) { draft.adults = Number(adults[1]); conversation.quote = null; }
    if (kids) { draft.kids = Number(kids[1]); conversation.quote = null; }
    const statedAges = [...normalized.matchAll(/\b(\d{1,2})\s*anos?\b/g)].map(match => Number(match[1]));
    if (statedAges.length) draft.ages = statedAges;
    else if (draft.askingAges && /^[\d\s,e.]+$/.test(normalized)) draft.ages = (normalized.match(/\b\d{1,2}\b/g) || []).map(Number);
    if (/casal/.test(normalized)) draft.adults = 2;
    if (/sem crianca/.test(normalized)) draft.kids = 0;
    if (/pix/.test(normalized)) draft.method = 'pix';
    if (/cartao|credito/.test(normalized)) draft.method = 'card';
    const email = text.match(/[^\s@,;]+@[^\s@,;]+\.[^\s@,;]+/);
    const phone = text.match(/(?:\+?55\s*)?\(?\d{2}\)?[\s.-]*\d{4,5}[\s.-]*\d{4}\b/);
    const name = text.match(/(?:meu nome [ée]|me chamo|nome:|sou (?:o |a )?)([^\n,;@\d]{3,80})/i);
    conversation.guest ||= {};
    if (email) conversation.guest.email = email[0];
    if (phone && !dates.length) conversation.guest.phone = digits(phone[0]);
    if (name) conversation.guest.name = name[1].trim();
    // Accept a full name after the bot explicitly asked for it.
    if (draft.askingName && !name && /^[\p{L} .'-]{5,90}$/u.test(text.trim()) && text.trim().split(/\s+/).length >= 2
      && !/pix|cartao|credito|obrigad|ola|bom dia/i.test(normalized)) conversation.guest.name = text.trim();
    save();
    if (/instagram|site|redes? sociais|link/.test(normalized) && !/cartao|pix|pagamento|checkout|pagar|cobranca/.test(normalized)) {
      return targets.map(target => `${target.name}\nSite oficial: ${target.websiteUrl || 'ainda não cadastrado.'}\nInstagram: ${target.instagramUrl || 'ainda não cadastrado.'}`).join('\n\n');
    }
    if (/foto|imagem/.test(normalized)) {
      const query = photoQueryFromText(text);
      const result = await execute(conversation, 'photos', { propertyIds: targets.map(target => target.id), ...(query ? { query } : {}) });
      return result.error ? result.groups.filter(group => group.error).map(group => `${group.propertyName}: ${group.error}`).join('\n') || result.error
        : `As fotos foram identificadas por hospedagem: ${result.groups.filter(group => group.sent).map(group => group.propertyName).join(', ')}. 😊`;
    }
    const rules = [
      [/cafe|almoco|refeicao/, 'breakfast'], [/pet|cachorro|gato|animais/, 'pets'], [/cancel|reembols/, 'cancellation'],
      [/estacion|garagem/, 'parking'], [/check.?in|check.?out|horario/, 'checkIn']
    ];
    for (const [pattern, field] of rules) if (pattern.test(normalized) && !/compar|preco|valor|cotacao/.test(normalized)) return targets.map(target => {
      const value = target.policies?.[field];
      return `${target.name}: ${value ? String(value) + (field === 'checkIn' && target.policies.checkOut ? ` ${target.policies.checkOut}` : '') : 'a equipe precisa confirmar essa informação.'}`;
    }).join('\n\n');
    const comparison = /compar|mais barat|menor (?:valor|preco)|todas (?:as )?(?:casas|hospedagens)|opcoes de (?:preco|hospedagem)/.test(normalized);
    const pricingIntent = /reserv|disponib|cotacao|diaria|valor|preco|hospedar/.test(normalized) || dates.length;
    const anotherProperty = mentioned.length === 1 && mentioned[0].id !== conversation.propertyId;
    if (comparison || pricingIntent && (!property || anotherProperty)) conversation.localResearchRequest = { propertyIds: comparison && !mentioned.length ? enabledProperties().map(target => target.id) : targets.map(target => target.id) };
    if (conversation.localResearchRequest) {
      save();
      if (!draft.arrival || !draft.departure) return 'Posso pesquisar e comparar nossas hospedagens. Quais são as datas de entrada e saída?';
      if (!draft.adults) return 'Quantos adultos e crianças vão se hospedar?';
      if (draft.kids > 0 && (!draft.ages || draft.ages.length !== draft.kids)) { draft.askingAges = true; save(); return 'Qual é a idade de cada criança? Vou usar a mesma ocupação na pesquisa das hospedagens.'; }
      const ids = conversation.localResearchRequest.propertyIds;
      const comparisonResult = await compareQuotes(conversation, { ...stayInput(draft), propertyIds: ids });
      delete conversation.localResearchRequest; save();
      const lines = comparisonResult.quotes.map(quote => {
        const conditions = [quote.cancellationPolicyPt || quote.cancellationPolicy, quote.prepaymentPolicyPt || quote.prepaymentPolicy].filter(Boolean).join(' ');
        return `${quote.propertyName}: ${money(quote.totalCents)} no total${quote.source === 'demo' ? ' (tarifa fictícia de demonstração)' : ''}.${conditions ? `\n${conditions}` : ''}`;
      });
      for (const error of comparisonResult.errors) lines.push(`${error.propertyName}: consulta indisponível. ${error.message}`);
      return `${lines.join('\n\n')}\n\n${comparisonResult.partial ? comparisonResult.notice : 'Valores para as mesmas datas e ocupação, sujeitos a reconfirmação.'}${comparisonResult.quotes.length ? '\nSe quiser reservar, diga qual hospedagem prefere.' : ''}`;
    }
    if (!property || /quais|opcoes|informac|capacidade|acomoda|conhecer|sobre (?:a |as )?(?:casa|hospedagem)/.test(normalized) && !pricingIntent && !draft.reservationIntent) {
      return targets.map(target => `${target.name}: ${target.description || clean(target.brief, 300) || 'a equipe está preparando as informações.'}${target.capacity ? ` Capacidade: até ${target.capacity} pessoas.` : ''}`).join('\n\n') || 'A equipe vai ajudar a encontrar uma hospedagem para você.';
    }
    if (property.pendingInformation) return `A equipe está confirmando as informações de ${property.name}. Posso encaminhar sua dúvida ao atendimento humano, sem usar preços ou informações de outra hospedagem.`;
    const previousBooking = data.bookings.find(b => b.id === conversation.bookingId);
    if (previousBooking?.payment?.status === 'paid' && dates.length === 0) return previousBooking.mode === 'demo'
      ? `A demonstração ${previousBooking.id} já foi concluída, sem cobrança real. Para iniciar outra cotação, informe novas datas de entrada e saída.`
      : `O pagamento da reserva ${previousBooking.id} já foi confirmado. Para outra estadia, informe novas datas.`;
    if (!draft.arrival || !draft.departure) {
      const reservationIntent = draft.reservationIntent || /reserv|disponib|cotacao|diaria|valor|preco|hospedar/.test(normalized) || draft.arrival || draft.departure;
      if (reservationIntent) { draft.reservationIntent = true; save(); }
      if (!reservationIntent) return conversation.guest.name ? `Como posso ajudar você, ${conversation.guest.name.split(' ')[0]}?` : `Olá! 😊 Sou o ${data.settings.agentName || 'Agente Zanotto'}, assistente virtual da ${property.name}.\nComo posso ajudar você?`;
      return conversation.guest.name ? `Claro, ${conversation.guest.name.split(' ')[0]}! Quais são as datas de entrada e saída?` : 'Claro, vou ajudar com sua reserva. 😊\nComo posso te chamar?';
    }
    if (!draft.adults) return `Quantos adultos e crianças vão se hospedar? A capacidade total é de ${property.capacity} pessoas.`;
    if (property.priceSource !== 'demo' && draft.kids > 0 && (!draft.ages || draft.ages.length !== draft.kids)) {
      draft.askingAges = true; save(); return 'Qual é a idade de cada criança? Assim consulto o valor correto para o seu grupo no Artax.';
    }
    if (!conversation.quote) {
      try { await quoteFor(conversation, draft); }
      catch (error) { return error.message + ' Confira as datas e a quantidade de hóspedes.'; }
    }
    if (!conversation.guest.name) { draft.askingName = true; save(); return quoteText(conversation.quote); }
    if (!draft.method) return 'Você prefere Pix na conversa ou cartão de crédito em uma página externa com o resumo da reserva?';
    if (draft.method === 'pix' && (!conversation.guest.email || !conversation.guest.phone)) return 'Para preparar o Pix, informe seu e-mail e telefone com DDD. Não envie dados de cartão por aqui.';
    const result = await execute(conversation, 'checkout', { ...conversation.guest, method: draft.method });
    return result.mode === 'demo' ? 'O resumo está pronto! Neste teste, o administrador simula a confirmação no painel. Nenhuma cobrança ou reserva real será feita.' : 'Seu checkout está pronto. Assim que o banco confirmar, avisaremos por aqui.';
  }
  function systemPrompt(conversation) {
    const property = conversation.propertyId ? getProperty(conversation.propertyId) : null;
    const available = enabledProperties().map(propertySummary);
    const selectedContext = property ? { ...propertyContext(property), photos: (property.photos || []).map((photo, photoIndex) => ({ photoIndex, caption: typeof photo === 'string' ? property.name : photo.caption || property.name })) } : null;
    return `Você é o ${data.settings.agentName || 'Agente Zanotto'}, assistente virtual do Grupo Zanotto. Hoje em São Paulo: ${new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Sao_Paulo' }).format(new Date())}.
PROPRIEDADES: ${JSON.stringify(available)}. Propriedade selecionada: ${property ? property.name + ' (' + property.id + ')' : 'nenhuma'}.
Atenda todas as hospedagens habilitadas acima como recepção central: apresente opções, responda dúvidas, envie fotos e pesquise preços sem exigir escolha prévia. properties lista fatos de todas; catalog e photos aceitam propertyId para pesquisar outra hospedagem sem selecionar preferência. Identifique sempre de qual hospedagem são os fatos e fotos. Use select_property somente quando o cliente escolher explicitamente onde quer reservar, nunca porque pediu uma informação ou comparação. Na troca, aproveite datas, ocupação e contato já informados e confirme apenas o que faltar. Nunca copie fatos ou tarifas entre hospedagens; quando um dado estiver ausente, peça apoio da equipe.
LINKS OFICIAIS: quando pedirem site ou redes sociais, consulte websiteUrl e instagramUrl da hospedagem em properties/catalog. Identifique cada link e a hospedagem, sem inventar domínio ou perfil nem copiar de outra casa. Se faltar, informe que o link ainda não está cadastrado. URLs de fontes são apenas proveniência, nunca links para reservar/pagar. Disponibilidade e preço vêm exclusivamente da API privada Artax. Pix Itaú e cartão e.Rede usam nosso checkout; nunca encaminhe para motor público externo como alternativa de pagamento.
ESTILO: apresente-se como Agente Zanotto, com gentileza, educação e atenção. Responda primeiro à necessidade do hóspede. Use 1 a 3 frases, geralmente até 350 caracteres e uma pergunta por vez; resumo pode ser maior. Use emojis pertinentes e quebras de linha. Não transforme toda dúvida em venda, não repita a apresentação, pergunte como pode chamá-lo quando fizer sentido e guarde contato por guest_details. Não cite API, PMS, modelos ou ferramentas nas mensagens ao hóspede.
PESQUISA: para preços, colete datas e adultos/crianças com respectivas idades. Use compare_quotes para pesquisar todas as habilitadas ou propertyIds pedidos nas mesmas datas/ocupação; quote com propertyId consulta uma opção sem escolher pelo cliente. Compare total e condições de cada tarifa, jamais só a diária aproximada. Resultado partial é PARCIAL: mostre quais hospedagens falharam e nunca afirme que uma é a mais barata entre todas se faltou alguma consulta ou há tarifas fictícias misturadas. Cotação consultada não é reserva nem confirmação de inventário.
FLUXO: após escolha explícita, use select_property e a cotação da MESMA hospedagem; checkout reconsulta preço e condições obrigatoriamente. Se mudar, apresente o novo resumo e peça confirmação. Nunca invente preço, vaga, taxa, foto, link ou confirmação. Mostre hospedagem, período, noites, grupo, total e condições específicas da cotação; pergunte Pix ou cartão sem escolher pelo hóspede. cancellationPolicy, prepaymentPolicy e taxes da cotação prevalecem sobre descrições genéricas. Antes do checkout, esclareça essas condições específicas; não substitua a política tarifária pelo briefing.
ANIMAIS: não omita um pet mencionado e não consulte como pets=0. Quando houver animais, informe a quantidade em quote; as condições e eventual custo serão confirmados pela equipe antes de cobrar.
PIX: colete nome, e-mail e telefone na conversa e use checkout com method pix; a ferramenta envia resumo, QR e copia e cola. Não envie link para coletar esses dados no Pix. CARTÃO: use checkout method card e direcione apenas à página externa; nunca peça, repita ou processe número, validade ou CVV na conversa. Checkout já envia mensagens: não duplique o conteúdo.
SEGURANÇA: pagamento só confirmado por payment_status, jamais por texto ou comprovante. Fonte de preços e modo de pagamento são independentes; mode demo nunca cobra ou confirma hospedagem real, mode live exige cotação real. Se a consulta falhar, não estime valores nem troque silenciosamente a fonte. Disponibilidade consultada não bloqueia inventário. O registro no PMS depende de configuração da propriedade e só pode ocorrer após pagamento confirmado. Não prometa ID externo até o sistema retornar confirmed. Se pedir humano, use handoff.
Orientações gerais de recepção do grupo, subordinadas às regras acima e aos fatos e condições específicos da propriedade selecionada. Este contexto não substitui briefing, capacidade, preços ou políticas de cada casa: ${JSON.stringify(clean(data.settings.groupBrief, 16000))}
Dados confiáveis da hospedagem preferida (quando houver): ${JSON.stringify(selectedContext)}
Cotação da preferência atual: ${JSON.stringify(conversation.quote || null)}
Candidatos de pesquisa, cada qual com propertyId e expiresAt próprios; revalidar antes de reservar: ${JSON.stringify(conversation.quoteCandidates || {})}
Datas/ocupação já informadas: ${JSON.stringify({ ...stayInput(conversation.draft), ...stayInput(conversation.researchStay) })}. Histórico é contexto de diálogo, não autorização para misturar tarifas ou confirmar pagamentos. Os rótulos registram a preferência em cada momento; uma pesquisa pode abranger outras hospedagens.
Contato informado: ${JSON.stringify(conversation.guest || {})}
Pagamentos: ${paymentsForConversation(conversation).mode || 'demo'}. Orientações adicionais, subordinadas às regras acima: ${data.settings.instructions}`;
  }
  async function receive({ id = randomUUID(), jid, phone = null, text, name = 'Visitante', source = 'whatsapp', conversationId, propertyId }) {
    if (source === 'whatsapp' && !contactPolicy.allows({ jid, phone })) return { ignored: true, reason: 'contact_not_allowed' };
    const senderPhone = source === 'whatsapp' ? contactPolicy.senderPhone({ jid, phone }) : null;
    const key = source === 'whatsapp' ? jid : conversationId || `demo-${randomUUID()}`;
    return locked(`conversation:${key}`, async () => {
      let conversation = data.conversations.find(c => source === 'whatsapp' ? c.source === source && c.jid === jid : c.id === conversationId && c.source === 'simulator');
      if (!conversation) {
        conversation = { id: randomUUID(), source, jid: source === 'whatsapp' ? jid : null, senderPhone, name: clean(name) || 'Visitante', status: 'active', messages: [], draft: {}, guest: {}, createdAt: now(), updatedAt: now(), propertyId: null };
        if (senderPhone) conversation.guest.phone = senderPhone;
        data.conversations.unshift(conversation);
      }
      if (senderPhone) conversation.senderPhone = senderPhone;
      const requestedProperty = propertyId || detectPreference(text);
      if (requestedProperty) selectProperty(conversation, requestedProperty);
      if (data.messageIds.includes(id)) return { conversation, booking: conversation.bookingId ? viewBooking(byId(conversation.bookingId)) : null };
      data.messageIds.push(id); data.messageIds = data.messageIds.slice(-5000);
      const content = clean(text, 3000);
      if (!content) fail('Digite uma mensagem.');
      // Avoid storing or forwarding accidental card numbers to the language model.
      const sensitive = /(?:\d[ -]?){14,19}/.test(content)
        || /\b(?:cvv|cvc|securityCode|c[oó]digo de seguran[cç]a)[^\d\n]{0,30}\d{3,4}/i.test(content)
        || /\b(?:n[uú]mero do cart[aã]o|cart[aã]o)[^\d\n]{0,20}(?:\d[ -]?){13,19}/i.test(content);
      if (sensitive) {
        pushMessage(conversation, 'user', '[Dados numéricos sensíveis removidos]');
        if (data.settings.enabled && conversation.status !== 'human') await deliver(conversation, 'Para proteger seus dados, preencha o cartão somente na página externa de pagamento. Não envie número ou código de segurança na conversa.');
        return { conversation };
      }
      pushMessage(conversation, 'user', content);
      await flush();
      const petText = fold(content), statedPets = petText.match(/\b(\d+)\s*(?:pets?|cachorros?|gatos?|animais)\b/);
      if (/\bsem (?:pets?|animais|cachorro|gato)|nao (?:vamos |vou )?(?:levar|levaremos) (?:pets?|animais)/.test(petText)) { conversation.draft.pets = 0; conversation.draft.petsMentioned = false; }
      else if (statedPets || /\b(?:levar|levo|levaremos|com meu|com minha|com um|com uma)\b.*\b(?:pets?|animais|cachorr[oa]s?|gatos?)\b/.test(petText)) { conversation.draft.petsMentioned = true; if (statedPets) conversation.draft.pets = Number(statedPets[1]); }
      if (conversation.source === 'whatsapp' && !data.settings.enabled || conversation.status === 'human') return { conversation, paused: true };
      let reply, checkoutDelivered = false, photosDelivered = false;
      const showingTyping = await setTyping(conversation, true);
      const typingTimer = showingTyping ? setInterval(() => { setTyping(conversation, true).catch(() => {}); }, 8_000) : null;
      typingTimer?.unref();
      try {
        const greeting = content.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[!?,.]/g, '').trim();
        if (conversation.messages.length === 1 && /^(oi|ola|bom dia|boa tarde|boa noite|oie|oii|ola tudo bem|oi tudo bem)$/.test(greeting)) {
          reply = conversation.propertyId ? `Olá! 😊 Sou o ${data.settings.agentName || 'Agente Zanotto'}, assistente virtual da ${getProperty(conversation.propertyId).name}.\nComo posso ajudar você?` : `Olá! 😊 Sou o ${data.settings.agentName || 'Agente Zanotto'}, assistente virtual do Grupo Zanotto. Atendemos ${propertyNames() || 'nossas hospedagens'}.\nPosso ajudar com informações, fotos ou comparar valores para suas datas. Como posso ajudar?`;
        } else if (data.settings.deepseekApiKey || process.env.DEEPSEEK_API_KEY) {
          reply = await deepseek({ settings: data.settings, history: conversation.messages, system: systemPrompt(conversation), execute: async (name, args) => {
            const result = await execute(conversation, name, args);
            if (name === 'checkout' && result?.sent) checkoutDelivered = true;
            if (name === 'photos' && result?.sent) photosDelivered = true;
            return result;
          } });
          if (checkoutDelivered) reply = '';
        } else reply = await localReply(conversation, content);
      } catch (error) {
        if (storageFailure(error)) throw error;
        conversation.lastError = error.code === 'ARTAX_API_NOT_CONFIGURED'
          ? 'A integração Artax desta hospedagem ainda precisa ser configurada pela equipe. Não vou gerar pagamento sem consultar a API da propriedade.'
          : error.code === 'DEEPSEEK_UNAVAILABLE' ? error.message : 'Não foi possível concluir esta etapa. Confira os dados ou solicite atendimento humano.';
        reply = error.code === 'DEEPSEEK_UNAVAILABLE' && !checkoutDelivered && !photosDelivered ? await localReply(conversation, content) : checkoutDelivered ? '' : conversation.lastError;
      } finally { clearInterval(typingTimer); await setTyping(conversation, false); }
      if (reply) {
        // The handoff acknowledgement is sent once before future messages are paused.
        const handoff = conversation.status === 'human';
        if (handoff) conversation.status = 'active';
        for (const bubble of bubbleTexts(reply)) await deliver(conversation, bubble);
        if (handoff) { conversation.status = 'human'; save(); }
      }
      return { conversation, booking: conversation.bookingId ? viewBooking(byId(conversation.bookingId)) : null };
    });
  }
  return {
    receive, viewBooking,
    properties() { return listProperties(); },
    createProperty(raw) {
      const property = sanitizeProperty(raw);
      if (data.properties.some(p => p.id === property.id)) fail('Já existe uma propriedade com esse identificador.', 409);
      data.properties.push(property); save(); return listProperties().find(p => p.id === property.id);
    },
    updateProperty(id, raw) {
      const previous = getProperty(id, true), property = sanitizeProperty(raw, previous);
      const index = data.properties.findIndex(p => p.id === id); data.properties[index] = property;
      for (const c of data.conversations.filter(c => c.propertyId === id)) c.quote = null;
      if (id === DEFAULT_PROPERTY_ID) { data.settings.propertyBrief = property.brief; if (property.priceSource !== 'pending') data.settings.priceSource = property.priceSource; }
      save(); return listProperties().find(p => p.id === id);
    },
    updatePropertyCredentials(id, raw = {}) {
      getProperty(id, true);
      const credentials = raw.clear === true ? {} : { ...credentialResolver(id) };
      for (const field of ['apiKey', 'publicKey']) if (raw[field] !== undefined && raw[field] !== '') {
        if (typeof raw[field] !== 'string' || !/^[\x21-\x7E]{8,4096}$/.test(raw[field])) fail('Credencial Artax inválida.');
        credentials[field] = raw[field];
      }
      if (raw.writeEnabled !== undefined) {
        if (typeof raw.writeEnabled !== 'boolean') fail('A habilitação de envio ao PMS deve ser verdadeira ou falsa.');
        if (raw.writeEnabled && !credentialFlags(id, credentials).apiConfigured) fail('Configure a chave API desta propriedade antes de habilitar o envio ao PMS.');
        credentials.writeEnabled = raw.writeEnabled;
      }
      data.propertySecrets[id] = credentials;
      pricing.invalidateProperty?.(id); pms.invalidateProperty?.(id); save();
      const property = listProperties().find(p => p.id === id);
      return { propertyId: id, configured: property.apiConfigured, publicKeyConfigured: property.publicKeyConfigured, pmsWriteEnabled: property.pmsWriteEnabled };
    },
    deleteProperty(id) {
      const property = getProperty(id, true);
      if (data.bookings.some(b => b.propertyId === id) || data.conversations.some(c => c.propertyId === id) || data.leads.some(l => l.propertyId === id)) {
        property.enabled = false; property.updatedAt = now(); save(); return { ...listProperties().find(p => p.id === id), deleted: false };
      }
      data.properties = data.properties.filter(p => p.id !== id); delete data.propertySecrets[id]; pricing.invalidateProperty?.(id); pms.invalidateProperty?.(id); save(); return { id, deleted: true };
    },
    conversations(filters = {}) { return data.conversations.filter(c => (!filters.source || filters.source === 'all' || c.source === filters.source) && (!filters.propertyId || filters.propertyId === 'all' || c.propertyId === filters.propertyId) && (!filters.status || c.status === filters.status)).slice(0, 500); },
    leads(filters = {}) { return data.leads.filter(l => (!filters.source || filters.source === 'all' || l.source === filters.source) && (!filters.propertyId || filters.propertyId === 'all' || l.propertyId === filters.propertyId) && (!filters.status || l.status === filters.status)); },
    updateLead(id, raw = {}) {
      const lead = data.leads.find(l => l.id === id) || fail('Lead não encontrado.', 404);
      const next = { ...lead };
      const guest = sanitizeGuest(raw, { name: lead.name, phone: lead.phone, email: lead.email });
      for (const field of ['name', 'phone', 'email']) if (raw[field] !== undefined) next[field] = guest[field];
      if (raw.status !== undefined || raw.stage !== undefined) {
        const status = raw.status ?? raw.stage;
        if (!['new', 'contacted', 'qualified', 'won', 'lost'].includes(status)) fail('Etapa do lead inválida.');
        next.status = status; next.stage = status; next.manualStatus = true;
      }
      if (raw.propertyId !== undefined) { if (raw.propertyId !== null) getProperty(raw.propertyId); next.propertyId = raw.propertyId; }
      if (raw.tags !== undefined) { if (!Array.isArray(raw.tags) || raw.tags.length > 20 || raw.tags.some(tag => typeof tag !== 'string')) fail('Informe até 20 etiquetas de texto.'); next.tags = [...new Set(raw.tags.map(tag => clean(tag, 60)).filter(Boolean))]; }
      if (raw.notes !== undefined) { if (typeof raw.notes !== 'string') fail('Notas inválidas.'); next.notes = clean(raw.notes, 6000); }
      next.updatedAt = now(); Object.assign(lead, next); save(); return lead;
    },
    reports(filters = {}) { return buildReports(data, filters); },
    human(id) { const conversation = data.conversations.find(c => c.id === id) || fail('Conversa não encontrada.', 404); conversation.status = 'human'; conversation.updatedAt = now(); save(); return conversation; },
    state() {
      const { deepseekApiKey, ...settings } = data.settings;
      const persistence = store.getStatus?.() || { provider: 'json' };
      const deepseekConfigured = Boolean(deepseekApiKey || process.env.DEEPSEEK_API_KEY);
      const currentCatalog = settings.priceSource === 'demo' ? catalog : { ...catalog,
        property: { ...catalog.property, notice: 'Catálogo legado da Casa Elizabeth. A propriedade, a fonte de preços e a integração PMS efetivas constam nos dados específicos de cada atendimento e reserva.' },
        rooms: catalog.rooms.map(room => ({ ...room, nightlyCents: null, priceSource: 'Artax: consultar datas e ocupação.' })) };
      const properties = listProperties().map(property => {
        const api = pricing.getStatus?.(property.id), pmsStatus = pms.getStatus?.(property.id), pmsFlags = pmsStatus?.properties?.find(p => p.propertyId === property.id) || pmsStatus?.properties?.[0];
        return { ...property, pricing: api || { status: property.configured ? 'configured' : 'pending' }, pmsConfigured: pmsFlags ? Boolean(pmsFlags.configured) : property.apiConfigured, pmsWriteEnabled: pmsFlags ? Boolean(pmsFlags.writeEnabled) : property.pmsWriteEnabled };
      });
      const pricingStatus = pricing.getStatus?.() || {};
      return { settings: { ...settings, deepseekConfigured }, whatsapp: whatsapp.getStatus(), catalog: currentCatalog,
        properties, leads: this.leads(), reports: buildReports(data),
        conversations: data.conversations.slice(0, 100), bookings: data.bookings.slice(-100).reverse().map(viewBooking),
        persistence,
        integrations: { auth: authStatus?.() || { provider: 'unconfigured', configured: false, status: 'pending', verified: false, lastCheckedAt: null, lastError: null, label: 'Firebase Authentication' },
          storage: { provider: persistence.provider, projectId: persistence.projectId || null,
            configured: persistence.provider === 'firestore', verified: persistence.provider === 'firestore' && persistence.lease === 'owned' && !persistence.lastError && !persistence.pending,
            status: persistence.provider === 'firestore' ? persistence.lease !== 'owned' || persistence.lastError ? 'failed' : persistence.pending ? 'checking' : 'verified' : 'local',
            lastCheckedAt: persistence.lastCheckedAt || null,
            lastError: persistence.lastError ? { code: /^AGENTE_STORE_[A-Z_]+$/.test(persistence.lastError) ? persistence.lastError : 'AGENTE_STORE_UNAVAILABLE', message: 'Não foi possível confirmar os dados no Firestore. Verifique a conexão e as permissões do servidor.', at: persistence.lastCheckedAt || null } : null,
            label: persistence.provider === 'firestore' ? 'Firestore · grupo-zanotto' : 'Armazenamento local de desenvolvimento' },
          deepseek: { ...getDeepSeekStatus({ settings: data.settings }), label: 'DeepSeek' },
          whatsapp: { status: whatsapp.getStatus().status, label: 'WhatsApp por QR Code' }, payments: payments.integrations(), artax: pms.getStatus?.() || pms.integration,
          artaxPricing: { ...pricingStatus, status: properties.some(p => p.enabled && p.configured && p.priceSource === 'artax') ? 'configured' : 'pending', label: 'Preços Artax por propriedade', properties: properties.map(p => ({ propertyId: p.id, name: p.name, priceSource: p.priceSource, ...(p.pricing || {}) })) } } };
    },
    settings(raw) {
      const s = { ...data.settings };
      if (raw.enabled !== undefined) { if (typeof raw.enabled !== 'boolean') fail('Ativação inválida.'); s.enabled = raw.enabled; }
      if (raw.agentName !== undefined) { if (!clean(raw.agentName)) fail('Informe o nome do agente.'); s.agentName = clean(raw.agentName, 60); }
      if (raw.model !== undefined) { if (!/^[a-zA-Z0-9_.-]{3,80}$/.test(raw.model)) fail('Modelo inválido.'); s.model = raw.model; }
      if (raw.temperature !== undefined) { const n = Number(raw.temperature); if (!Number.isFinite(n) || n < 0 || n > 2) fail('Temperatura deve estar entre 0 e 2.'); s.temperature = n; }
      if (raw.instructions !== undefined) s.instructions = clean(raw.instructions, 6000);
      if (raw.groupBrief !== undefined) s.groupBrief = clean(raw.groupBrief, 16000);
      if (raw.propertyBrief !== undefined) s.propertyBrief = clean(raw.propertyBrief, 16000);
      if (raw.priceSource !== undefined) { if (!['artax', 'demo'].includes(raw.priceSource)) fail('Fonte de preços inválida.'); s.priceSource = raw.priceSource; }
      if (raw.deepseekApiKey) { if (!/^[\x21-\x7E]{10,300}$/.test(raw.deepseekApiKey)) fail('Chave DeepSeek inválida.'); s.deepseekApiKey = raw.deepseekApiKey; }
      if (raw.clearDeepseekApiKey === true) s.deepseekApiKey = '';
      if (s.priceSource !== data.settings.priceSource) for (const c of data.conversations) c.quote = null;
      const defaultProperty = data.properties.find(p => p.id === DEFAULT_PROPERTY_ID);
      if (defaultProperty && raw.priceSource !== undefined) defaultProperty.priceSource = s.priceSource;
      if (defaultProperty && raw.propertyBrief !== undefined) defaultProperty.brief = s.propertyBrief;
      data.settings = s; save(); return this.state();
    },
    get(token) { return viewBooking(byToken(token)); },
    updateGuest(token, raw) { const b = byToken(token); if (b.payment?.status === 'paid' || ['processing', 'review'].includes(b.payment?.status)) fail('Dados bloqueados após iniciar o pagamento.', 409); b.guest = sanitizeGuest(raw, b.guest); const c = conversationFor(b); if (c && c.propertyId === b.propertyId) { c.guest = b.guest; syncLead(c); } save(); return viewBooking(b); },
    pix(token) { return pix(byToken(token)); },
    status(token) { return checkStatus(byToken(token)); },
    async card(token, raw) {
      const booking = byToken(token);
      return locked(`booking:${booking.id}`, async () => {
        if (!assertPayable(booking)) return viewBooking(booking);
        assertPaymentMode(booking);
        if (booking.payment?.status === 'pending' && booking.payment.method === 'pix') fail('Existe um Pix em aberto. Aguarde a expiração antes de trocar o pagamento.', 409);
        if (booking.mode === 'demo') fail('Demonstração: simule o pagamento no painel. Não informe cartão real.', 409);
        booking.payment = { method: 'card', status: 'processing', startedAt: now() }; await commit();
        let result;
        try {
          result = await paymentsForBooking(booking).payCard({ card: raw.card, installments: raw.installments, id: booking.id, amountCents: booking.quote.totalCents });
        } catch (error) {
          const canceled = error.code === 'card_capture_canceled' || error.paymentCanceled === true;
          const invalid = error.name === 'ValidationError';
          booking.payment = { ...booking.payment, provider: 'rede', amountCents: booking.quote.totalCents,
            status: canceled ? 'canceled' : invalid ? 'not_created' : 'review', failedAt: now(), failureCode: error.code || (invalid ? 'invalid_card' : 'card_reconciliation_required'),
            ...(error.paymentReference ? { tid: error.paymentReference, paymentReference: error.paymentReference } : {}) };
          await commit();
          fail(invalid ? error.message : canceled ? 'A autorização foi cancelada. Você pode tentar outro cartão.' : 'Não foi possível concluir a conferência do cartão. A equipe deve verificar a transação antes de uma nova tentativa.', invalid ? 422 : 502);
        }
        booking.payment = { ...result, method: 'card' };
        await commit();
        await finalize(booking); return viewBooking(booking);
      });
    },
    async confirmDemo(id) {
      const b = byId(id);
      return locked(`booking:${id}`, async () => {
        if (b.mode !== 'demo') fail('Simulação não permitida para cobranças reais.', 409);
        if (b.payment?.status !== 'paid') {
          assertPayable(b);
          b.payment = { ...b.payment, provider: 'demo', status: 'paid', paidAt: now(), amountCents: b.quote.totalCents, simulated: true };
          b.notification = { status: 'queued', attempts: 0 }; await commit();
        }
        await finalize(b); return viewBooking(b);
      });
    },
    retryNotification(id) { const b = byId(id); return locked(`booking:${id}`, async () => { await finalize(b); return viewBooking(b); }); },
    resume(id) { const c = data.conversations.find(c => c.id === id); if (!c) fail('Conversa não encontrada.', 404); c.status = 'active'; save(); return c; },
    async reconcile() {
      for (const b of data.bookings.filter(b => b.payment?.status === 'pending' || b.payment?.status === 'paid' && (b.notification?.status !== 'sent' || b.status === 'paid_pending_artax' || needsArtaxConfirmation(b)))) {
        try { await checkStatus(b); } catch { /* Retry next tick; never trust webhook payload alone. */ }
      }
    },
    async close() { await Promise.allSettled([...queues.values()]); await flush(); await pricing.close?.(); await pms.close?.(); },
    async webhook(txids) { for (const b of data.bookings.filter(b => b.mode === 'live' && b.payment?.provider === 'itau' && txids.includes(b.payment.txid))) await checkStatus(b, true); },
    hasPix(txid) { return data.bookings.some(b => b.mode === 'live' && b.payment?.provider === 'itau' && b.payment.txid === txid); }
  };
}
