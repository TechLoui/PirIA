import { planReview, requestForPanel } from './booking-reviews.js';
import { createHash, randomUUID } from 'node:crypto';
import { assertId, failure, requireTenantRole, resolveActor } from './policy.js';
import { BUSINESS_ACCOUNT_RECORD, tenantWhatsAppPolicy, requirePartnerWhatsApp } from './tenant-whatsapp-policy.js';
import { validateTenantPmsStay } from './tenant-pms.js';
import { artaxReservationView } from './artax-reservation-view.js';

const plain = value => value && typeof value === 'object' && !Array.isArray(value) && Object.getPrototypeOf(value) === Object.prototype;
const invalid = message => failure(message, 'workspace_invalid_input');
const fields = (raw, keys) => { if (!plain(raw) || Object.keys(raw).some(key => !keys.includes(key))) throw invalid('Informe somente os campos deste formulário.'); return raw; };
function text(raw, key, max, required = false, fallback = '') {
  const value = raw[key] === undefined ? fallback : raw[key];
  if (typeof value !== 'string' || value.length > max || /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(value) || required && !value.trim()) throw invalid(`Confira o campo ${key}.`);
  return value.trim();
}
const oneOf = (value, choices) => { if (!choices.includes(value)) throw invalid('Situação inválida.'); return value; };
const integer = (value, min, max) => { if (!Number.isSafeInteger(value) || value < min || value > max) throw invalid('Quantidade fora do limite permitido.'); return value; };
const date = value => { if (typeof value !== 'string' || !/^20\d\d-\d{2}-\d{2}$/.test(value) || !Number.isFinite(Date.parse(value)) || new Date(value).toISOString().slice(0, 10) !== value) throw invalid('Confira as datas informadas.'); return value; };
const contactAt = value => { if (!value) return ''; if (typeof value !== 'string' || value.length > 30) throw invalid('Data do próximo contato inválida.'); const parsed = new Date(/^20\d\d-\d\d-\d\dT\d\d:\d\d$/.test(value) ? value + ':00-03:00' : value); if (!Number.isFinite(parsed.getTime())) throw invalid('Data do próximo contato inválida.'); return parsed.toISOString(); };
const hash = value => createHash('sha256').update(value).digest('hex');
function contact(raw) {
  const phone = text(raw, 'phone', 32), email = text(raw, 'email', 254).toLowerCase();
  if (phone && (!/^[+()\d .-]+$/.test(phone) || phone.replace(/\D/g, '').length < 8) || email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw invalid('Informe um telefone ou e-mail válido.');
  return { phone, email };
}
export const defaultTenantWorkspaceSettings = () => ({ ai: { enabled: false, languages: ['pt-BR', 'en', 'es'], handoffText: 'Vou encaminhar sua conversa para a equipe. Ela continuará o atendimento por aqui.', dailyLimit: 20 } });
const defaults = defaultTenantWorkspaceSettings;
const missing = () => failure('Registro não encontrado neste cliente.', 'workspace_record_not_found', 404);
const history = (previous, item) => { const list = previous || []; if (list.length >= 100) throw failure('O histórico atingiu o limite. Abra um novo acompanhamento para preservar os registros.', 'workspace_history_limit', 409); return [...list, item]; };
const safeConversation = (value, detailed = true) => {
  const { receipts, whatsappJid, ...safe } = value;
  const phoneMasked = safe.phone ? safe.phone.replace(/\d(?=\d{4})/g, '•') : '';
  if (!detailed) { delete safe.messages; delete safe.notes; delete safe.phone; delete safe.email; }
  return { ...safe, phoneMasked, canReply: safe.status === 'open' && (safe.channel === 'manual' || safe.mode === 'human') };
};

export function createTenantWorkspaceService({ repository, ai, pms, experiences, whatsapp, now = Date.now }) {
  const at = () => new Date(now()).toISOString();
  const access = async (actor, tid, module, admin = false) => {
    assertId(tid); const user = await resolveActor(repository, actor), tenant = await repository.getTenant(tid);
    requireTenantRole(user, tenant, admin ? ['admin'] : ['admin', 'operator']);
    if (module && tenant.modules?.[module] !== true && user.platformRole !== 'superadmin') throw failure('Este módulo não está habilitado.', 'module_disabled', 403);
    return { user, tenant };
  };
  const update = (user, tid, kind, id, module, fn, admin = false) => repository.updateTenantWorkspaceRecord(tid, kind, id, fn, { actorUid: user.uid, module, roles: admin ? ['admin'] : ['admin', 'operator'] });
  const read = async (tid, kind, id) => { assertId(id); const value = await repository.getTenantWorkspaceRecord(tid, kind, id); if (!value) throw missing(); return value; };
  const list = (tid, kind, summary) => repository.listTenantWorkspaceRecords(tid, kind, { limit: 1000, ...(summary ? { summary } : {}) });
  const readiness = async tenant => {
    const settings = await repository.getTenantWorkspaceRecord(tenant.id, 'settings', 'main') || defaults();
    const connection = tenant.status === 'active' && tenant.modules?.whatsapp === true && whatsapp?.status ? await whatsapp.status(tenant.id) : { configured: false, status: 'not_configured' };
    const policy = connection.policy || (tenant.status === 'active' && tenant.modules?.whatsapp === true ? await tenantWhatsAppPolicy(repository, tenant.id) : { partnerActive: false, businessAccountRequired: true, businessAccountConfirmed: false });
    const agentReady = ai?.status?.().configured === true && settings.ai.enabled === true && connection.status === 'connected' && policy.partnerActive && policy.businessAccountConfirmed;
    const aiState = { configured: ai?.status?.().configured === true, enabled: settings.ai.enabled, ready: agentReady, reason: !ai?.status?.().configured ? 'Configure o provedor privado da assistente.' : settings.ai.enabled && !agentReady ? 'O atendimento automático aguarda a parceria ativa e a conexão do WhatsApp Business confirmada pelo responsável.' : '' };
    const whatsappState = { configured: connection.configured === true, status: connection.status, policy };
    const availability = pms?.readiness ? await pms.readiness(tenant.id) : { available: false };
    const experience = tenant.externalCheckout?.provider === 'vagafogo' && experiences?.describe ? (await experiences.describe(['tenant-' + tenant.id]))[0] : null;
    if (experience) return {
      ai: aiState,
      whatsapp: whatsappState,
      booking: { mode: 'live_experiences', url: experience.checkoutUrl, liveInventory: true, readOnly: true, provider: 'vagafogo' },
      checkout: { available: true, mode: 'external_checkout', url: experience.checkoutUrl, provider: 'vagafogo', reason: 'Consulta de catálogo e agenda. Pagamento e confirmação no checkout oficial da Vagafogo.' },
    };
    return { ai: aiState, whatsapp: whatsappState, booking: { mode: availability.available ? 'live_quotes' : tenant.businessProfile?.reservationUrl ? 'external_link' : 'manual_requests', url: tenant.businessProfile?.reservationUrl || '', liveInventory: availability.available === true, readOnly: true, provider: availability.available ? availability.provider : null }, checkout: { available: false, reason: 'A emissão depende de uma integração homologada e liberada para o estabelecimento.' } };
  };
  const entity = (tid, id, user) => ({ id, tenantId: tid, createdAt: at(), updatedAt: at(), createdBy: user.uid, updatedBy: user.uid });
  const service = {
    async settings(actor, tid) { const { tenant } = await access(actor, tid, 'ia'); return { settings: await repository.getTenantWorkspaceRecord(tid, 'settings', 'main') || defaults(), readiness: await readiness(tenant) }; },
    async saveSettings(actor, tid, raw) {
      const { user } = await access(actor, tid, 'ia', true); fields(raw, ['ai']); fields(raw.ai, ['enabled', 'languages', 'handoffText', 'dailyLimit']);
      if (typeof raw.ai.enabled !== 'boolean' || !Array.isArray(raw.ai.languages) || !raw.ai.languages.length || raw.ai.languages.length > 3 || new Set(raw.ai.languages).size !== raw.ai.languages.length || raw.ai.languages.some(value => !['pt-BR', 'en', 'es'].includes(value))) throw invalid('Confira os idiomas e a ativação da assistente.');
      const config = { enabled: raw.ai.enabled, languages: raw.ai.languages, handoffText: text(raw.ai, 'handoffText', 2000), dailyLimit: integer(raw.ai.dailyLimit, 1, 100) };
      return { settings: await update(user, tid, 'settings', 'main', 'ia', previous => ({ ...entity(tid, 'main', user), ...previous, ai: config, updatedAt: at(), updatedBy: user.uid }), true) };
    },
    async listLeads(actor, tid) { await access(actor, tid, 'leads'); return { leads: await list(tid, 'leads') }; },
    async getLead(actor, tid, id) { await access(actor, tid, 'leads'); return { lead: await read(tid, 'leads', id) }; },
    async createLead(actor, tid, raw) {
      const { user } = await access(actor, tid, 'leads'); fields(raw, ['name', 'email', 'phone', 'stage', 'nextContactAt', 'notes']);
      const name = text(raw, 'name', 160, true), contacts = contact(raw), stage = oneOf(raw.stage || 'new', ['new', 'contacted', 'qualified', 'won', 'lost']), note = text(raw, 'notes', 2000), id = randomUUID();
      return { lead: await update(user, tid, 'leads', id, 'leads', () => ({ ...entity(tid, id, user), name, ...contacts, stage, nextContactAt: contactAt(raw.nextContactAt), notes: note, history: note ? [{ id: randomUUID(), note, at: at(), actorUid: user.uid }] : [] })) };
    },
    async saveLead(actor, tid, id, raw) {
      const { user } = await access(actor, tid, 'leads'); fields(raw, ['name', 'email', 'phone', 'stage', 'nextContactAt', 'notes']);
      return { lead: await update(user, tid, 'leads', id, 'leads', previous => {
        if (!previous) throw missing(); const merged = { ...previous, ...raw }, name = text(merged, 'name', 160, true), contacts = contact(merged), stage = oneOf(merged.stage, ['new', 'contacted', 'qualified', 'won', 'lost']);
        return { ...previous, name, ...contacts, stage, nextContactAt: contactAt(merged.nextContactAt), notes: text(merged, 'notes', 2000), history: stage !== previous.stage ? history(previous.history, { id: randomUUID(), note: `Situação: ${stage}`, at: at(), actorUid: user.uid }) : previous.history, updatedAt: at(), updatedBy: user.uid };
      }) };
    },
    async noteLead(actor, tid, id, raw) {
      const { user } = await access(actor, tid, 'leads'); fields(raw, ['note', 'nextContactAt']); const note = text(raw, 'note', 2000, true);
      return { lead: await update(user, tid, 'leads', id, 'leads', previous => { if (!previous) throw missing(); return { ...previous, history: history(previous.history, { id: randomUUID(), note, at: at(), actorUid: user.uid }), ...(raw.nextContactAt !== undefined ? { nextContactAt: contactAt(raw.nextContactAt) } : {}), updatedAt: at(), updatedBy: user.uid }; }) };
    },
    async listConversations(actor, tid) { await access(actor, tid, 'atendimento'); return { conversations: (await list(tid, 'conversations', 'inbox')).map(value => safeConversation(value, false)) }; },
    async getConversation(actor, tid, id) { await access(actor, tid, 'atendimento'); return { conversation: safeConversation(await read(tid, 'conversations', id)) }; },
    async createConversation(actor, tid, raw) {
      const { user } = await access(actor, tid, 'atendimento'); fields(raw, ['contactName', 'phone', 'email', 'channel', 'initialMessage']); if (raw.channel !== undefined && raw.channel !== 'manual') throw invalid('Use a conexão do WhatsApp para iniciar conversas externas.');
      const name = text(raw, 'contactName', 160, true), contacts = contact(raw), initial = text(raw, 'initialMessage', 2000), id = randomUUID();
      const conversation = await update(user, tid, 'conversations', id, 'atendimento', () => ({ ...entity(tid, id, user), contactName: name, ...contacts, channel: 'manual', status: 'open', mode: 'human', messages: initial ? [{ id: randomUUID(), role: 'user', text: initial, at: at(), delivery: 'recorded' }] : [], notes: [], receipts: {}, lastMessage: initial }));
      return { conversation: safeConversation(conversation) };
    },
    async message(actor, tid, id, raw) {
      const { user } = await access(actor, tid, 'atendimento'); fields(raw, ['text', 'requestId']); const content = text(raw, 'text', 2000, true), requestId = assertId(raw.requestId), messageId = hash(requestId), fingerprint = hash(content); let send = false;
      const reserved = await update(user, tid, 'conversations', id, 'atendimento', previous => {
        send = false; if (!previous) throw missing();
        const existing = previous.messages.find(message => message.id === messageId); if (existing) { if (existing.fingerprint !== fingerprint) throw failure('Esta tentativa já pertence a outra mensagem.', 'request_id_conflict', 409); return previous; }
        if (previous.status !== 'open' || previous.channel === 'whatsapp' && previous.mode !== 'human') throw failure('Assuma a conversa antes de responder.', 'conversation_not_writable', 409);
        if (previous.messages.length >= 100) throw failure('Esta conversa atingiu o limite de mensagens.', 'conversation_message_limit', 409);
        send = previous.channel === 'whatsapp';
        return { ...previous, messages: [...previous.messages, { id: messageId, role: 'operator', text: content, at: at(), actorUid: user.uid, fingerprint, delivery: send ? 'sending' : 'recorded' }], lastMessage: content, updatedAt: at(), updatedBy: user.uid };
      });
      if (send) {
        let delivered = false;
        try { if (!whatsapp?.sendText) throw failure('WhatsApp não conectado.', 'whatsapp_unavailable', 503); await whatsapp.sendText(tid, { to: reserved.phone, text: content, idempotencyKey: `${id}-${messageId}` }); delivered = true; }
        catch { /* An uncertain delivery is retained. Retrying the same request must never resend it. */ }
        const saved = await update(user, tid, 'conversations', id, 'atendimento', previous => ({ ...previous, messages: previous.messages.map(message => message.id === messageId ? { ...message, delivery: delivered ? 'sent' : 'requires_review' } : message) }));
        return { conversation: safeConversation(saved), message: saved.messages.find(message => message.id === messageId) };
      }
      return { conversation: safeConversation(reserved), message: reserved.messages.find(message => message.id === messageId) };
    },
    async handoff(actor, tid, id, raw) { const { user } = await access(actor, tid, 'atendimento'); fields(raw, ['mode']); const mode = oneOf(raw.mode, ['human', 'assistant']); return { conversation: safeConversation(await update(user, tid, 'conversations', id, 'atendimento', previous => { if (!previous || previous.status !== 'open') throw missing(); return { ...previous, mode, updatedAt: at(), updatedBy: user.uid }; })) }; },
    async closeConversation(actor, tid, id, raw) { const { user } = await access(actor, tid, 'atendimento'); fields(raw, ['confirm']); if (raw.confirm !== true) throw invalid('Confirme o encerramento.'); return { conversation: safeConversation(await update(user, tid, 'conversations', id, 'atendimento', previous => { if (!previous) throw missing(); return { ...previous, status: 'closed', closedAt: at(), updatedAt: at(), updatedBy: user.uid }; })) }; },
    async noteConversation(actor, tid, id, raw) { const { user } = await access(actor, tid, 'atendimento'); fields(raw, ['note']); const note = text(raw, 'note', 2000, true); return { conversation: safeConversation(await update(user, tid, 'conversations', id, 'atendimento', previous => { if (!previous) throw missing(); return { ...previous, notes: history(previous.notes, { id: randomUUID(), note, at: at(), actorUid: user.uid }), updatedAt: at(), updatedBy: user.uid }; })) }; },
    async listProperties(actor, tid) { await access(actor, tid, 'propriedades'); return { properties: await list(tid, 'properties') }; },
    async saveProperty(actor, tid, id, raw) {
      const { user } = await access(actor, tid, 'propriedades', true); fields(raw, ['name', 'category', 'capacity', 'inventory', 'services']); const creating = !id; id ||= randomUUID();
      if (!Array.isArray(raw.services) || raw.services.length > 30 || raw.services.some(value => typeof value !== 'string' || value.length > 160 || !value.trim() || /[\x00-\x1f]/.test(value))) throw invalid('Informe até 30 serviços ou comodidades.');
      const values = { name: text(raw, 'name', 160, true), category: text(raw, 'category', 160), capacity: integer(raw.capacity, 1, 500), inventory: integer(raw.inventory, 0, 10000), services: raw.services.map(value => value.trim()) };
      return { property: await update(user, tid, 'properties', id, 'propriedades', previous => { if (!previous && !creating) throw missing(); return { ...entity(tid, id, user), ...previous, ...values, status: previous?.status || 'active', inventorySource: 'manual', updatedAt: at(), updatedBy: user.uid }; }, true) };
    },
    async archiveProperty(actor, tid, id, raw) { const { user } = await access(actor, tid, 'propriedades', true); fields(raw, ['confirm']); if (raw.confirm !== true) throw invalid('Confirme o arquivamento.'); return { property: await update(user, tid, 'properties', id, 'propriedades', previous => { if (!previous) throw missing(); return { ...previous, status: 'archived', updatedAt: at(), updatedBy: user.uid }; }, true) }; },
    async listRequests(actor, tid) { await access(actor, tid, 'reservas'); return { requests: (await list(tid, 'requests')).map(request=>requestForPanel(request,now())) }; },
    async createRequest(actor, tid, raw) {
      const { user, tenant } = await access(actor, tid, 'reservas'); fields(raw, ['guestName', 'email', 'phone', 'checkIn', 'checkOut', 'guests', 'propertyId', 'leadId', 'notes']);
      const checkIn = date(raw.checkIn), checkOut = date(raw.checkOut); if (checkOut < checkIn || (checkOut === checkIn && !['experiencias','gastronomia'].includes(tenant.mode))) throw invalid('Confira a data de saída para este tipo de reserva.');
      const propertyId = raw.propertyId ? assertId(raw.propertyId) : '', leadId = raw.leadId ? assertId(raw.leadId) : '';
      if (propertyId && (await read(tid, 'properties', propertyId)).status !== 'active') throw invalid('Escolha uma acomodação ativa.'); if (leadId) await read(tid, 'leads', leadId);
      const id = randomUUID(), values = { guestName: text(raw, 'guestName', 160, true), ...contact(raw), checkIn, checkOut, guests: integer(raw.guests, 1, 500), propertyId, leadId, notes: text(raw, 'notes', 2000) };
      return { request: await update(user, tid, 'requests', id, 'reservas', () => ({ ...entity(tid, id, user), ...values, status: 'requested', externalReference: '', providerConfirmed: false, history: [] })) };
    },
    async saveRequest(actor, tid, id, raw) {
      const { user } = await access(actor, tid, 'reservas'); fields(raw, ['status', 'externalReference', 'notes', 'reviewAuthorized']); const status = oneOf(raw.status, ['requested', 'contacted', 'confirmed_externally', 'cancelled']), reference = text(raw, 'externalReference', 160);
      if (status === 'confirmed_externally' && reference.length < 3) throw invalid('Informe a referência da reserva confirmada no sistema externo.');
      if (raw.reviewAuthorized === true && (await repository.getTenantCrm(tid))?.partnerStatus !== 'active') throw invalid('Para solicitar avaliações, a parceria deve estar ativa.');
      const updated = await update(user, tid, 'requests', id, 'reservas', previous => {
        if (!previous) throw missing();
        const next = { ...previous, status, externalReference: status === 'confirmed_externally' ? reference : previous.externalReference, notes: text(raw, 'notes', 2000, false, previous.notes), providerConfirmed: false, history: history(previous.history, { id: randomUUID(), status, at: at(), actorUid: user.uid }), updatedAt: at(), updatedBy: user.uid };
        next.review = planReview(previous, next, raw.reviewAuthorized, user.uid, now());
        return next;
      });
      return {request: requestForPanel(updated,now())};
    },
    async dashboard(actor, tid, query = {}) {
      const { tenant } = await access(actor, tid); fields(query, ['from', 'to']);
      const formatter = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' });
      const today = formatter.format(new Date(now()));
      const from = date(query.from || today.slice(0, 7) + '-01'), to = date(query.to || today); if (from > to || (Date.parse(to) - Date.parse(from)) / 86400000 > 365) throw invalid('Escolha um período de até 366 dias.');
      const [leads, conversations, requests, properties, usage] = await Promise.all(['leads', 'conversations', 'requests', 'properties', 'usage'].map(kind => list(tid, kind, true)));
      const day = value => formatter.format(new Date(value));
      const inside = value => value?.createdAt && day(value.createdAt) >= from && day(value.createdAt) <= to;
      const selectedLeads = leads.filter(inside), selectedConversations = conversations.filter(inside), selectedRequests = requests.filter(inside), series = [], totals = new Map();
      for (const [key, records] of [['leads', selectedLeads], ['conversations', selectedConversations], ['requests', selectedRequests]]) for (const value of records) { const current = day(value.createdAt), bucket = totals.get(current) || {}; bucket[key] = (bucket[key] || 0) + 1; totals.set(current, bucket); }
      const usageByDay = new Map(usage.map(value => [value.day, value.count]));
      for (let cursor = Date.parse(from); cursor <= Date.parse(to); cursor += 86400000) {
        const current = new Date(cursor).toISOString().slice(0, 10), bucket = totals.get(current) || {}; series.push({ date: current, leads: bucket.leads || 0, conversations: bucket.conversations || 0, requests: bucket.requests || 0, aiRequests: usageByDay.get(current) || 0 });
      }
      return { tenant: { id: tenant.id, name: tenant.name }, period: { from, to, timeZone: 'America/Sao_Paulo' }, metrics: { leads: selectedLeads.length, conversations: selectedConversations.length, openRequests: selectedRequests.filter(value => ['requested', 'contacted'].includes(value.status)).length, confirmedExternalRequests: selectedRequests.filter(value => value.status === 'confirmed_externally').length, properties: properties.filter(value => value.status === 'active').length, manualInventory: properties.filter(value => value.status === 'active').reduce((sum, value) => sum + value.inventory, 0) }, series, readiness: await readiness(tenant), leadStages: Object.fromEntries(['new', 'contacted', 'qualified', 'won', 'lost'].map(stage => [stage, selectedLeads.filter(value => value.stage === stage).length])), generatedAt: at() };
    },
    async preview(actor, tid, raw) {
      const { user, tenant } = await access(actor, tid, 'ia', true); fields(raw, ['message', 'requestId', 'history']);
      const history=raw.history===undefined?[]:raw.history;
      if(!Array.isArray(history)||history.length>6||history.some(item=>!plain(item)||Object.keys(item).some(key=>!['role','content'].includes(key))||!['user','assistant'].includes(item.role)||typeof item.content!=='string'||item.content.length>2000)||history.reduce((sum,item)=>sum+item.content.length,0)>8000)throw invalid('Confira o histórico da prévia.');
      if (!ai?.preview) throw failure('Assistente não configurada.', 'tenant_ai_unavailable', 503);
      return ai.preview({ user, tenant, message: text(raw, 'message', 1000, true), requestId: assertId(raw.requestId), history });
    },
    async bookingQuote(actor,tid,raw) {
      await access(actor,tid,'reservas',true);
      const stay=validateTenantPmsStay(fields(raw,['arrival','departure','adults','kids','ages']),now());
      if(!pms?.getAvailability)throw failure('A consulta ao motor ainda não está disponível.','tenant_pms_unavailable',503);
      const quote=await pms.getAvailability({tenantId:tid,...stay});
      const {tenant}=await access(actor,tid,'reservas',true);
      const booking=artaxReservationView(quote,tenant.businessProfile);
      if(!booking)throw failure('O motor oficial deste estabelecimento precisa ser conferido.','tenant_pms_unavailable',503);
      return {booking};
    },
    async whatsappStatus(actor, tid) { await access(actor, tid, 'whatsapp'); const connection = whatsapp?.status ? await whatsapp.status(tid) : { configured: false, status: 'not_configured', qrDataUrl: null, phoneMasked: '', lastError: 'Conexão por cliente aguardando habilitação.' }, policy = connection.policy || await tenantWhatsAppPolicy(repository, tid); return { connection: { ...connection, ...(!policy.partnerActive || !policy.businessAccountConfirmed ? { qrDataUrl: null } : {}), policy } }; },
    async connectWhatsApp(actor, tid, raw, disconnect = false) {
      const { user } = await access(actor, tid, 'whatsapp', true); fields(raw, disconnect ? ['confirm'] : ['confirm', 'businessAccount']);
      if (raw.confirm !== true) throw invalid('Confirme a alteração da conexão.');
      if (!whatsapp) throw failure('Conexão por cliente indisponível.', 'tenant_whatsapp_unavailable', 503);
      if (!disconnect) {
        requirePartnerWhatsApp(await tenantWhatsAppPolicy(repository, tid), false);
        if (raw.businessAccount !== true) throw failure('O agente exige WhatsApp Business. Confirme o aplicativo utilizado pelo número da empresa.', 'tenant_whatsapp_business_required', 422);
        await update(user, tid, 'whatsapp-settings', BUSINESS_ACCOUNT_RECORD, 'whatsapp', previous => ({ ...entity(tid, BUSINESS_ACCOUNT_RECORD, user), ...previous, accountType: 'whatsapp_business', confirmedAt: at(), confirmedBy: user.uid, updatedAt: at(), updatedBy: user.uid }), true);
      }
      await whatsapp[disconnect ? 'disconnect' : 'connect'](tid); return service.whatsappStatus(actor, tid);
    },
  };
  return service;
}
