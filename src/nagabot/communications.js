import { createHash, randomUUID } from 'node:crypto';
import { assertId, failure, requireSuperadmin, resolveActor } from './policy.js';

const plain = value => value && typeof value === 'object' && !Array.isArray(value);
const invalid = message => failure(message, 'communication_invalid');
const defaults = [
  { id: 'piria-conversa', name: 'PirIA — conversa comercial pelo WhatsApp', kind: 'message', body: 'Olá, {responsavel}! Sou a PirIA, assistente virtual do PiriTur. Podemos montar a apresentação de {empresa} por aqui? Depois da revisão, são 15 dias de teste, sem cobrança automática. Responda SIM para começar ou PARAR se não tiver interesse.' },
  { id: 'mensagem', name: 'Mensagem ao cliente', kind: 'message', body: 'Olá, {responsavel}! Tudo bem? Aqui é a equipe PiriTur. Podemos conversar sobre {empresa}?' },
  { id: 'boleto', name: 'Envio de mensalidade', kind: 'boleto', body: 'Olá, {responsavel}! A mensalidade de {empresa}, referente a {competencia}, está disponível.\nValor: {valor}\nVencimento: {vencimento}\nBoleto: {boleto_link}\n{linha_digitavel}\nSe já efetuou o pagamento, aguarde a confirmação. Equipe PiriTur.' },
  { id: 'cadastro', name: 'Convite para cadastro', kind: 'registration', body: 'Olá, {responsavel}! Complete o cadastro de {empresa} no PiriTur pelo link: {cadastro_link}\nA equipe confere os dados antes de liberar seu espaço.' },
  { id: 'piria-demonstracao', name: 'PirIA — convite para demonstração de 15 dias', kind: 'registration', body: 'Olá, {responsavel}! Sou a PirIA, assistente virtual do PiriTur para quem visita Pirenópolis. A equipe quer apresentar {empresa} em uma demonstração de 15 dias, após revisar seu cadastro.\nPodemos começar? Pelo formulário você informa horários, serviços, diferenciais e fotos autorizadas: {cadastro_link}\nDepois de liberado o teste, você pode pedir a amigos e familiares que me perguntem sobre a empresa. Para continuar aparecendo após o prazo, é preciso aderir à parceria e manter o pagamento em dia. Sem cobrança automática ao iniciar o teste. Se não tiver interesse, é só avisar.' },
];
const variables = ['responsavel', 'empresa', 'valor', 'vencimento', 'competencia', 'boleto_link', 'linha_digitavel', 'cadastro_link'];
const digest = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const message = value => {
  if (typeof value !== 'string' || !value.trim() || value.length > 4000 || /[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(value)) throw invalid('Escreva uma mensagem com até 4.000 caracteres.');
  for (const match of value.matchAll(/\{([^{}]+)\}/g)) if (!variables.includes(match[1])) throw invalid('Use somente as variáveis disponíveis no modelo.');
  if (/[{}]/.test(value.replace(/\{[^{}]+\}/g, ''))) throw invalid('Confira as chaves das variáveis.');
  return value.trim();
};
const phoneOf = value => {
  let phone = String(value || '').replace(/\D/g, '');
  if (/^[1-9]\d{9,10}$/.test(phone)) phone = '55' + phone;
  if (!/^55[1-9]\d{9,10}$/.test(phone)) throw invalid('Preencha um WhatsApp brasileiro com DDD no cadastro do cliente.');
  return phone;
};
const mask = phone => '+55 •• •••••-' + phone.slice(-4);
const money = value => (value / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const day = value => /^\d{4}-\d{2}-\d{2}$/.test(value || '') ? value.split('-').reverse().join('/') : '';
const scheduled = (value, now) => {
  if (!value) return '';
  const normalized = typeof value === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value) ? value + ':00-03:00' : value;
  if (typeof normalized !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?(?:Z|[+-]\d{2}:\d{2})$/.test(normalized) || !Number.isFinite(Date.parse(normalized)) || Date.parse(normalized) < now || Date.parse(normalized) > now + 90 * 86400000) throw invalid('Escolha um horário futuro dentro dos próximos 90 dias.');
  const wallTime = normalized.slice(0, 19), wallDate = new Date(wallTime + 'Z');
  if (!Number.isFinite(wallDate.getTime()) || wallDate.toISOString().slice(0, 19) !== wallTime) throw invalid('Escolha uma data e um horário válidos.');
  return new Date(normalized).toISOString();
};

/** Reviewed messages only. Preview/list/startup never send messages or issue charges. */
export function createPlatformCommunicationsService({ repository, vault, whatsapp, demo = false, now = Date.now, registrationPublicUrl = 'https://piritur.com.br', sendTimeoutMs = 15000 } = {}) {
  if (!Number.isInteger(sendTimeoutMs) || sendTimeoutMs < 1 || sendTimeoutMs > 30000) throw Error('Prazo de envio inválido.');
  const admin = async actor => { const user = await resolveActor(repository, actor); requireSuperadmin(user); return user; };
  const context = value => ({ tenantId: value.scopeId || value.tenantId, kind: 'payments', provider: 'platform-communication', environment: 'production', version: value.id });
  const read = (kind, id) => repository.getPlatformCommunicationRecord(kind, assertId(id));
  const save = (kind, id, fn) => repository.updatePlatformCommunicationRecord(kind, id, fn);
  const timestamp = () => new Date(now()).toISOString();
  const audit = (user, action, value) => repository.appendAudit({ actorUid: user.uid, action, communicationId: value.id, tenantId: value.tenantId || null, at: timestamp() });
  const open = value => vault.open(value.sealedMessage, context(value));
  const view = value => { const payload = open(value); return { id: value.id, tenantId: value.tenantId, tenantName: value.tenantName, kind: value.kind, templateId: value.templateId, recipientMasked: mask(payload.phone), body: payload.body, status: value.status, scheduledAt: value.scheduledAt, createdAt: value.createdAt, sentAt: value.sentAt || '', lastError: value.lastError || '', expiresAt: value.expiresAt || '' }; };
  const templates = async () => { const saved = await repository.listPlatformCommunicationRecords('templates'); return defaults.map(value => ({ ...value, ...saved.find(row => row.id === value.id), variables })); };
  const connection = () => whatsapp?.status?.() || { configured: false, status: 'disconnected', qrDataUrl: '', phoneMasked: '', lastError: '' };
  const source = async (tenantId, boletoId, registrationInviteId, prospectId = '') => {
    const [savedTenant, savedCrm, prospect, boleto, invitation] = await Promise.all([tenantId ? repository.getTenant(tenantId) : null, tenantId ? repository.getTenantCrm(tenantId) : null, prospectId ? repository.getCrmProspect(prospectId) : null, boletoId ? repository.getPlatformBoleto(boletoId) : null, registrationInviteId ? repository.getClientRegistration(registrationInviteId) : null]);
    if (prospectId && (!prospect || prospect.stage === 'lost') || tenantId && (!savedTenant || savedTenant.status !== 'active' || !savedCrm)) throw invalid('Escolha um cliente ou contato em prospecção disponível.');
    const tenant = savedTenant || { id: 'prospect-' + digest(prospectId), name: prospect.name, status: 'active' }, crm = savedCrm || prospect;
    if (boletoId && (!boleto || boleto.tenantId !== tenantId || boleto.environment !== 'production' || boleto.status !== 'pending' || boleto.reconciliation?.paymentConfirmed)) throw invalid('Escolha um boleto de produção emitido e ainda em aberto para este cliente.');
    if (invitation && (invitation.prospectId ? invitation.prospectId !== prospectId : invitation.businessName !== tenant.name)) throw invalid('O convite não pertence ao destinatário escolhido.');
    if (registrationInviteId && (!invitation || invitation.status !== 'invited' || Date.parse(invitation.expiresAt) <= now())) throw invalid('O convite expirou, foi revogado ou já foi preenchido.');
    return { tenant, crm, boleto, invitation, phone: phoneOf(crm.phone), hash: digest([tenant.id, tenant.name, tenant.status, crm.phone, crm.contactName, crm.updatedAt, boleto?.id || '', boleto?.status || '', boleto?.updatedAt || '', invitation?.id || '', invitation?.status || '', invitation?.expiresAt || '']) };
  };
  const ensureFresh = async value => {
    const current = await source(value.tenantId, value.boletoId, value.registrationInviteId, value.prospectId);
    if (current.hash !== value.sourceHash) throw failure('O cadastro ou a cobrança mudou. Prepare e confira uma nova mensagem.', 'communication_preview_changed', 409);
    return current;
  };
  const service = {
    async stateAdmin(actor) {
      await admin(actor);
      const rows = await repository.listPlatformCommunicationRecords('outbox');
      // A process interrupted after reserving a send is uncertain; never repeat it automatically.
      const queue = rows.map(row => ({ ...view(row), ...(row.status === 'sending' && Date.parse(row.updatedAt) < now() - 60000 ? { status: 'needs_review', lastError: 'Envio interrompido: confira a conversa antes de repetir.' } : {}) })).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      return { connection: connection(), templates: await templates(), queue, summary: { queued: queue.filter(row => row.status === 'queued').length, sent: queue.filter(row => row.status === 'sent').length, failed: queue.filter(row => ['failed', 'needs_review'].includes(row.status)).length }, provider: { configured: connection().configured === true, demo }, availableVariables: variables, scheduling: { timeZone: 'America/Sao_Paulo', automatic: !demo } };
    },
    async connectAdmin(actor, raw) { const user = await admin(actor); if (!plain(raw) || raw.confirm !== true || Object.keys(raw).length !== 1) throw invalid('Confirme a conexão com o WhatsApp.'); if (demo || !whatsapp) throw failure('Conexão real indisponível na demonstração.', 'communication_demo_disabled', 409); if (connection().configured !== true) throw failure('Configure a conexão WhatsApp da plataforma antes de conectar.', 'communication_not_configured', 503); await whatsapp.connect(); await audit(user, 'platform_whatsapp.connect_requested', { id: 'platform' }); return { connection: connection() }; },
    async disconnectAdmin(actor, raw) { const user = await admin(actor); if (!plain(raw) || raw.confirm !== true || Object.keys(raw).length !== 1) throw invalid('Confirme a desconexão.'); if (demo || !whatsapp) throw failure('Conexão real indisponível na demonstração.', 'communication_demo_disabled', 409); await whatsapp.disconnect(); await audit(user, 'platform_whatsapp.disconnected', { id: 'platform' }); return { connection: connection() }; },
    async saveTemplateAdmin(actor, id, raw) {
      const user = await admin(actor), preset = defaults.find(value => value.id === id);
      if (!preset || !plain(raw) || Object.keys(raw).some(key => !['name', 'body'].includes(key)) || typeof raw.name !== 'string' || !raw.name.trim() || raw.name.length > 80) throw invalid('Confira o nome e o texto do modelo.');
      const body = message(raw.body);
      if (preset.kind === 'boleto' && !/\{(?:boleto_link|linha_digitavel)\}/.test(body) || preset.kind === 'registration' && !body.includes('{cadastro_link}')) throw invalid('Mantenha a variável de acesso ao boleto ou ao cadastro neste modelo.');
      const value = await save('templates', id, () => ({ id, name: raw.name.trim(), body, kind: preset.kind, updatedAt: timestamp(), updatedBy: user.uid })); await audit(user, 'communication.template_saved', value); return { template: { ...value, variables } };
    },
    async previewAdmin(actor, raw) {
      const user = await admin(actor);
      if (!plain(raw) || Object.keys(raw).some(key => !['tenantId','prospectId','templateId','kind','boletoId','registrationInviteId','registrationUrl','message','scheduledAt'].includes(key)) || Boolean(raw.tenantId) === Boolean(raw.prospectId)) throw invalid('Escolha um único cliente ou contato em prospecção.');
      const template = (await templates()).find(value => value.id === raw.templateId);
      if (!template || raw.kind && raw.kind !== template.kind) throw invalid('Selecione um modelo válido.');
      const tenantId = raw.tenantId ? assertId(raw.tenantId) : '', prospectId = raw.prospectId ? assertId(raw.prospectId) : '', boletoId = raw.boletoId ? assertId(raw.boletoId) : '', registrationInviteId = raw.registrationInviteId ? assertId(raw.registrationInviteId) : '';
      const current = await source(tenantId, boletoId, registrationInviteId, prospectId);
      if (template.kind === 'boleto' && !current.boleto) throw invalid('Selecione o boleto a enviar.');
      let registrationUrl = '';
      if (template.kind === 'registration') {
        let url; try { url = new URL(raw.registrationUrl); } catch { throw invalid('Use o link entregue ao criar o convite.'); }
        const token = url.hash.match(/^#convite=([A-Za-z0-9_-]{43})$/)?.[1];
        if (url.origin !== new URL(registrationPublicUrl).origin || url.pathname !== '/cadastro/' || url.search || !token || !current.invitation || digestToken(token) !== current.invitation.id || current.invitation.status !== 'invited' || Date.parse(current.invitation.expiresAt) <= now()) throw invalid('O convite é inválido, expirou ou já foi preenchido.');
        registrationUrl = url.href;
      }
      const values = { responsavel: current.crm.contactName || current.tenant.name, empresa: current.tenant.name, valor: current.boleto ? money(current.boleto.amountCents) : '', vencimento: day(current.boleto?.dueDate), competencia: current.boleto?.period || '', boleto_link: current.boleto?.result?.paymentUrl || '', linha_digitavel: current.boleto?.result?.digitableLine || '', cadastro_link: registrationUrl };
      const sourceText = message(raw.message === undefined ? template.body : raw.message);
      if (template.kind === 'registration' && !sourceText.includes('{cadastro_link}') || template.kind === 'boleto' && !(sourceText.includes('{boleto_link}') && values.boleto_link || sourceText.includes('{linha_digitavel}') && values.linha_digitavel)) throw invalid('Mantenha uma variável de acesso disponível ao boleto ou ao cadastro nesta mensagem.');
      const body = sourceText.replace(/\{([^{}]+)\}/g, (_, key) => values[key]);
      if (body.length > 4000) throw invalid('A mensagem preenchida ultrapassa 4.000 caracteres. Reduza o texto ou as variáveis repetidas.');
      if (template.kind === 'boleto' && !current.boleto.result?.paymentUrl && !current.boleto.result?.digitableLine) throw invalid('O boleto ainda não possui link ou linha digitável válidos.');
      const id = randomUUID(), value = { id, tenantId, prospectId, scopeId: current.tenant.id, tenantName: current.tenant.name, templateId: template.id, kind: template.kind, boletoId, registrationInviteId, sourceHash: current.hash, status: 'preview', scheduledAt: scheduled(raw.scheduledAt, now()), createdAt: timestamp(), createdBy: user.uid, expiresAt: new Date(now() + 15 * 60000).toISOString() };
      value.sealedMessage = vault.seal({ phone: current.phone, body }, context(value));
      await save('previews', id, () => value); return { preview: view(value), connection: connection() };
    },
    async queueAdmin(actor, raw) {
      const user = await admin(actor);
      if (!plain(raw) || Object.keys(raw).some(key => !['previewId','confirm'].includes(key)) || raw.confirm !== true) throw invalid('Confira a prévia e confirme a inclusão na fila.');
      const preview = await read('previews', raw.previewId);
      if (!preview || preview.createdBy !== user.uid || Date.parse(preview.expiresAt) <= now()) throw failure('A prévia expirou. Prepare novamente.', 'communication_preview_expired', 409);
      await ensureFresh(preview);
      const row = await save('outbox', preview.id, current => current || { ...preview, status: 'queued', queuedAt: timestamp(), updatedAt: timestamp(), sentAt: '', lastError: '', providerMessageId: '' });
      await audit(user, 'communication.queued', row); return { message: view(row) };
    },
    async cancelAdmin(actor, id, raw) {
      const user = await admin(actor); if (!plain(raw) || raw.confirm !== true || Object.keys(raw).length !== 1) throw invalid('Confirme o cancelamento.');
      const row = await save('outbox', assertId(id), current => { if (!current || !['queued','cancelled'].includes(current.status)) throw failure('Esse envio não pode ser cancelado agora.', 'communication_not_cancellable', 409); return { ...current, status: 'cancelled', updatedAt: timestamp() }; }); await audit(user, 'communication.cancelled', row); return { message: view(row) };
    },
    async sendAdmin(actor, id, raw) { const user = await admin(actor); if (!plain(raw) || raw.confirm !== true || Object.keys(raw).length !== 1) throw invalid('Confirme o envio desta mensagem.'); return { message: await send(assertId(id), user.uid) }; },
    async runDue() {
      if (demo || connection().configured !== true || connection().status !== 'connected') return;
      const rows = await repository.listPlatformCommunicationRecords('outbox');
      const due = rows.filter(row => row.status === 'queued' && row.scheduledAt && Date.parse(row.scheduledAt) <= now()).sort((a,b) => a.scheduledAt.localeCompare(b.scheduledAt)).slice(0, 1);
      for (const row of due) {
        try { await send(row.id, row.createdBy); }
        catch (error) {
          if (['communication_preview_changed', 'communication_invalid', 'access_denied', 'superadmin_required'].includes(error?.code)) {
            await save('outbox', row.id, current => current?.status === 'queued' ? { ...current, status: 'failed', updatedAt: timestamp(), lastError: 'O cadastro, a cobrança ou a autorização mudou. Prepare uma nova mensagem.' } : current);
          }
          // Definite stale jobs are terminal; transport uncertainty is never retried.
        }
      }
    },
  };
  async function send(id, actorUid) {
    const user = await admin({ uid: actorUid });
    if (demo || !whatsapp || connection().configured !== true || connection().status !== 'connected') throw failure('Conecte o WhatsApp antes de enviar.', 'communication_not_connected', 409);
    const initial = await read('outbox', id);
    if (!initial) throw failure('Mensagem não encontrada.', 'communication_not_found', 404);
    if (initial.status === 'sent') return view(initial);
    if (initial.status !== 'queued') throw failure('Este envio já foi reservado ou concluído. Confira o histórico.', 'communication_already_reserved', 409);
    if (initial.scheduledAt && Date.parse(initial.scheduledAt) > now()) throw failure('Aguarde o horário agendado para enviar.', 'communication_not_due', 409);
    await ensureFresh(initial);
    await save('settings', 'dispatch', current => {
      if (current?.lastAttemptAt && now() - Date.parse(current.lastAttemptAt) < 10000) throw failure('Aguarde alguns segundos antes do próximo envio.', 'communication_dispatch_cooldown', 429);
      return { id: 'dispatch', lastAttemptAt: timestamp() };
    });
    const owner = randomUUID();
    const claimed = await save('outbox', id, current => { if (current?.status !== 'queued') throw failure('Este envio já foi reservado ou concluído. Confira o histórico.', 'communication_already_reserved', 409); if (current.scheduledAt && Date.parse(current.scheduledAt) > now()) throw failure('Aguarde o horário agendado para enviar.', 'communication_not_due', 409); return { ...current, status: 'sending', sendOwner: owner, updatedAt: timestamp() }; });
    let result, payload;
    try {
      // Repeat the private source and actor checks after the durable claim. An
      // external WhatsApp send cannot be made atomic with CRM writes; this is
      // the final check immediately before transport, not an atomicity claim.
      await ensureFresh(claimed); await admin({ uid: actorUid });
      if (connection().configured !== true || connection().status !== 'connected') throw failure('A conexão foi interrompida.', 'communication_not_connected', 409);
      payload = open(claimed);
    } catch {
      const row = await save('outbox', id, current => current.sendOwner === owner ? { ...current, status: 'failed', updatedAt: timestamp(), lastError: 'O cadastro, a cobrança, a autorização ou a conexão mudou antes do envio. Prepare uma nova mensagem.' } : current);
      await audit(user, 'communication.failed_before_send', row); return view(row);
    }
    let timer;
    try {
      const transport = Promise.resolve().then(() => whatsapp.sendText({ phone: payload.phone, text: payload.body, idempotencyKey: id }));
      result = await Promise.race([transport, new Promise((_, reject) => { timer = setTimeout(() => reject(Error('send deadline')), sendTimeoutMs); })]);
      if (result?.accepted !== true || typeof result.messageId !== 'string' || !result.messageId) throw Error('uncertain');
    } catch {
      const row = await save('outbox', id, current => current.sendOwner === owner ? { ...current, status: 'needs_review', updatedAt: timestamp(), lastError: 'Não foi possível confirmar o envio. Confira a conversa antes de reenviar.' } : current);
      await audit(user, 'communication.send_uncertain', row); return view(row);
    } finally { clearTimeout(timer); }
    const row = await save('outbox', id, current => current.sendOwner === owner ? { ...current, status: 'sent', updatedAt: timestamp(), sentAt: timestamp(), lastError: '', providerMessageId: result.messageId } : current);
    await audit(user, 'communication.sent', row); return view(row);
  }
  return service;
}
const digestToken = token => createHash('sha256').update(token).digest('hex');
