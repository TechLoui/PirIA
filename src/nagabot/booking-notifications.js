import { createHash, randomUUID } from 'node:crypto';
import { assertId, failure, requireTenantRole, resolveActor } from './policy.js';

export const DEFAULT_BOOKING_CONFIRMATION_TEMPLATE = 'Olá, {nome}! Sua reserva na {pousada} está confirmada.\n\nReserva: {codigo_reserva}\nEntrada: {entrada}\nSaída: {saida}\nAcomodação: {acomodacao}\n\nEsperamos você!';
const variables = new Set(['nome', 'pousada', 'codigo_reserva', 'entrada', 'saida', 'acomodacao']);
const statuses = new Set(['queued', 'sending', 'sent', 'requires_review', 'cancelled']);
const kind = 'booking-notifications';
const hash = value => createHash('sha256').update(value).digest('hex');
const invalid = () => failure('Confira os dados confirmados da reserva.', 'booking_notification_invalid_booking', 422);
const unavailable = () => failure('A consulta oficial de reservas ainda não está configurada.', 'booking_notification_source_unavailable', 503);
const reasons = Object.freeze({
  booking_changed: 'Os dados da reserva mudaram. Confira antes de enviar.',
  booking_not_confirmed: 'A reserva não está mais confirmada no sistema oficial.',
  booking_scope_mismatch: 'A consulta não confirmou a reserva desta hospedagem.',
  booking_invalid: 'O sistema oficial não retornou os dados necessários para confirmar a reserva.',
  configuration_changed: 'O modelo de confirmação mudou. Confira antes de enviar.',
  delivery_uncertain: 'O envio não foi confirmado. Confira a conversa antes de repetir.',
  interrupted_delivery: 'Um envio foi interrompido. Confira a conversa antes de repetir.',
});

export function validateBookingConfirmationTemplate(value) {
  if (typeof value !== 'string' || !value.trim() || value.length > 1800 || /[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(value)) throw failure('Informe um modelo de até 1.800 caracteres.', 'booking_notification_invalid_template');
  const used = new Set();
  const remainder = value.replace(/\{([^{}]+)\}/g, (_match, name) => {
    if (!variables.has(name)) throw failure('Use somente as variáveis disponíveis no modelo.', 'booking_notification_invalid_template');
    used.add(name); return '';
  });
  if (/[{}]/.test(remainder) || ['codigo_reserva', 'entrada', 'saida'].some(name => !used.has(name))) throw failure('Inclua o código da reserva e as datas de entrada e saída usando as variáveis disponíveis.', 'booking_notification_invalid_template');
  return value.trim();
}

const cleanText = (value, max) => {
  if (typeof value !== 'string' || !value.trim() || value.length > max || /[\x00-\x1f\x7f{}]/.test(value)) throw invalid();
  return value.trim();
};
const phoneOf = value => {
  // The verified PMS read must provide a country code. Never infer a country,
  // substitute a callback phone, or accept group/JID recipients.
  if (typeof value !== 'string' || value.length > 32 || !/^\+[\d() .-]+$/.test(value)) throw invalid();
  const digits = value.replace(/\D/g, ''); if (!/^[1-9]\d{7,14}$/.test(digits)) throw invalid();
  return '+' + digits;
};
const dateOf = value => {
  if (typeof value !== 'string' || !/^20\d\d-\d\d-\d\d$/.test(value) || !Number.isFinite(Date.parse(value)) || new Date(value).toISOString().slice(0, 10) !== value) throw invalid();
  return value;
};
const assertTenant = tenant => {
  if (!tenant || tenant.status !== 'active') throw failure('Hospedagem inativa.', 'tenant_suspended', 403);
  if (tenant.mode !== 'hospedagem') throw failure('Confirmações exigem uma hospedagem.', 'booking_notification_tenant_mode', 403);
  if (['whatsapp', 'atendimento', 'reservas'].some(module => tenant.modules?.[module] !== true)) throw failure('Habilite atendimento, reservas e WhatsApp para esta hospedagem.', 'module_disabled', 403);
  return tenant;
};
const bookingOf = (value, tid, bid) => {
  if (!value || typeof value !== 'object' || value.tenantId !== tid || value.bookingId !== bid) throw failure('Reserva fora da hospedagem solicitada.', 'booking_notification_scope_mismatch', 409);
  if (typeof value.status !== 'string' || value.status !== 'confirmed') return null;
  const arrival = dateOf(value.arrival), departure = dateOf(value.departure);
  if (departure <= arrival) throw invalid();
  return { tenantId: tid, bookingId: bid, guestName: cleanText(value.guestName, 160), phone: phoneOf(value.phone), arrival, departure, roomName: cleanText(value.roomName, 160) };
};
const fingerprint = booking => hash(JSON.stringify(booking));
const jobId = (tid, bid) => hash(JSON.stringify(['booking_confirmation', tid, bid]));
const checkJob = (value, tid) => {
  if (!value || value.tenantId !== tid || !statuses.has(value.status) || value.id !== jobId(tid, assertId(value.bookingId))) throw failure('Confirmação fora da hospedagem solicitada.', 'booking_notification_scope_mismatch', 409);
  return value;
};
const safe = value => ({
  id: value.id, status: value.status, bookingCode: value.bookingId,
  phoneMasked: typeof value.booking?.phone === 'string' ? value.booking.phone.replace(/\d(?=\d{4})/g, '•') : '',
  createdAt: value.createdAt, sentAt: value.sentAt || '', lastError: reasons[value.reason] || '',
});

/** Internal reference intake only. An authenticated source adapter must supply
 * verifyBooking using an authoritative read scoped to its own tenant PMS.
 * This module deliberately defines no external callback or Artax status map. */
export function createTenantBookingNotifications({ repository, whatsapp, verifyBooking, now = Date.now } = {}) {
  const at = () => new Date(now()).toISOString();
  const configured = typeof verifyBooking === 'function';
  const tenantFor = async tid => assertTenant(await repository.getTenant(assertId(tid)));
  const configuration = async tid => {
    const settings = await repository.getTenantWorkspaceRecord(tid, 'settings', 'main');
    const raw = settings?.bookingNotifications || {};
    const template = validateBookingConfirmationTemplate(raw.template ?? DEFAULT_BOOKING_CONFIRMATION_TEMPLATE);
    if (raw.version !== undefined && raw.version !== '' && (typeof raw.version !== 'string' || !/^[A-Za-z0-9_-]{1,128}$/.test(raw.version))) throw failure('Versão de modelo inválida.', 'booking_notification_invalid_template');
    return { enabled: raw.enabled === true, template, fingerprint: hash(JSON.stringify([template, raw.version || ''])) };
  };
  const update = (tid, id, work) => repository.updateTenantWorkspaceRecord(tid, kind, id, (previous, context) => {
    assertTenant(context.tenant); if (previous) checkJob(previous, tid);
    return work(previous);
  }, { internal: true });
  const changed = (value, status, reason, extra = {}) => ({ ...value, status, reason, ...extra, updatedAt: at(), history: [...(value.history || []).slice(-19), { status, reason, at: at() }] });
  const verify = async (tid, bid) => {
    if (!configured) throw unavailable();
    let response;
    try { response = await verifyBooking({ tenantId: tid, bookingId: bid }); }
    catch { throw unavailable(); }
    return bookingOf(response, tid, bid);
  };
  const connected = async tid => typeof whatsapp?.status === 'function' && (await whatsapp.status(tid))?.status === 'connected' && typeof whatsapp?.sendText === 'function';
  const appendConversation = async (tid, job) => {
    const cid = 'wa-' + hash(job.booking.phone.slice(1));
    const settings = await repository.getTenantWorkspaceRecord(tid, 'settings', 'main');
    await repository.updateTenantWorkspaceRecord(tid, 'conversations', cid, (previous, { tenant }) => {
      if (tenant.modules?.atendimento !== true || tenant.modules?.whatsapp !== true) throw failure('Canal não habilitado.', 'module_disabled', 403);
      const current = previous || { id: cid, tenantId: tid, contactName: job.booking.guestName, phone: job.booking.phone, email: '', channel: 'whatsapp', status: 'open', mode: tenant.modules?.ia === true && settings?.ai?.enabled === true ? 'assistant' : 'human', messages: [], notes: [], receipts: {}, createdAt: job.sentAt, createdBy: 'booking-notifications' };
      if (current.channel !== 'whatsapp' || phoneOf(current.phone) !== job.booking.phone || !Array.isArray(current.messages) || current.messages.length >= 100 || current.messages.some(message => message.id === 'booking-' + job.id)) return current;
      return { ...current, messages: [...current.messages, { id: 'booking-' + job.id, role: 'assistant', source: 'booking_confirmation', text: job.text, at: job.sentAt, delivery: 'sent' }], lastMessage: job.text, updatedAt: at(), updatedBy: 'booking-notifications' };
    }, { internal: true });
  };

  return {
    status: () => ({ configured }),
    async confirmReference(input) {
      if (!input || typeof input !== 'object' || Array.isArray(input) || Object.keys(input).some(key => !['tenantId', 'bookingId'].includes(key))) throw failure('Informe somente a referência da reserva.', 'booking_notification_invalid_reference');
      const tid = assertId(input.tenantId), bid = assertId(input.bookingId);
      if (!configured) throw unavailable();
      let tenant = await tenantFor(tid), config = await configuration(tid);
      if (!config.enabled) return { queued: false, reason: 'disabled' };
      const booking = await verify(tid, bid);
      if (!booking) return { queued: false, reason: 'booking_not_confirmed' };
      // Re-read after the PMS request, so a pause while it was in flight wins.
      tenant = await tenantFor(tid); config = await configuration(tid);
      if (!config.enabled) return { queued: false, reason: 'disabled' };
      const values = { nome: booking.guestName, pousada: cleanText(tenant.businessProfile?.businessName || tenant.name, 160), codigo_reserva: bid, entrada: booking.arrival.split('-').reverse().join('/'), saida: booking.departure.split('-').reverse().join('/'), acomodacao: booking.roomName };
      const text = config.template.replace(/\{([^{}]+)\}/g, (_match, name) => values[name]);
      if (text.length > 6000) throw invalid();
      const id = jobId(tid, bid); let created = false;
      const job = await update(tid, id, previous => {
        created = false; if (previous) return previous;
        created = true;
        return { id, tenantId: tid, bookingId: bid, status: 'queued', booking, bookingFingerprint: fingerprint(booking), templateFingerprint: config.fingerprint, text, idempotencyKey: 'booking-confirmation-' + id, createdAt: at(), updatedAt: at(), history: [{ status: 'queued', reason: 'verified_confirmation', at: at() }] };
      });
      return { queued: created, notification: safe(job) };
    },
    async dispatchPending(tid) {
      assertId(tid); if (!configured) throw unavailable();
      await tenantFor(tid);
      const result = { processed: 0, sent: 0, requiresReview: 0, cancelled: 0 };
      if (!(await configuration(tid)).enabled || !await connected(tid)) return result;
      // Interrupted claims are never reclaimed for delivery. After ten minutes
      // they become an explicit review item, including after a process crash.
      const interrupted = await repository.listTenantBookingNotificationRecords(tid, { status: 'sending', limit: 10 });
      for (const job of interrupted) if (Number.isFinite(Date.parse(job.claimedAt)) && now() - Date.parse(job.claimedAt) >= 600000) {
        await update(tid, job.id, current => current.status === 'sending' && current.claimToken === job.claimToken ? changed(current, 'requires_review', 'interrupted_delivery') : current);
      }
      const jobs = await repository.listTenantBookingNotificationRecords(tid, { status: 'queued', limit: 10 });
      for (const raw of jobs) {
        const job = checkJob(raw, tid);
        await tenantFor(tid);
        let config = await configuration(tid);
        if (!config.enabled || !await connected(tid)) break;
        let verified, reason;
        try { verified = await verify(tid, job.bookingId); }
        catch (error) {
          if (error.code === 'booking_notification_scope_mismatch') reason = 'booking_scope_mismatch';
          else if (error.code === 'booking_notification_invalid_booking') reason = 'booking_invalid';
          else continue; // A failed read cannot authorize delivery.
        }
        if (!reason && !verified) reason = 'booking_not_confirmed';
        if (!reason && fingerprint(verified) !== job.bookingFingerprint) reason = 'booking_changed';
        await tenantFor(tid); config = await configuration(tid);
        if (!config.enabled || !await connected(tid)) break;
        if (!reason && config.fingerprint !== job.templateFingerprint) reason = 'configuration_changed';
        if (reason) {
          const target = reason === 'booking_not_confirmed' ? 'cancelled' : 'requires_review'; let revised = false;
          await update(tid, job.id, current => { revised = false; if (current.status !== 'queued') return current; revised = true; return changed(current, target, reason); });
          if (revised) { result.processed++; result[target === 'cancelled' ? 'cancelled' : 'requiresReview']++; }
          continue;
        }
        const token = randomUUID(); let claimed = false;
        const reserved = await update(tid, job.id, current => {
          claimed = false; if (current.status !== 'queued') return current;
          claimed = true; return changed(current, 'sending', '', { claimToken: token, claimedAt: at() });
        });
        if (!claimed) continue;
        result.processed++;
        // These are the last checks before transport I/O. A known disconnection
        // is safe to leave queued; once sendText is invoked, no automatic retry.
        try {
          await tenantFor(tid); const latest = await configuration(tid);
          if (!latest.enabled || !await connected(tid)) {
            await update(tid, job.id, current => current.status === 'sending' && current.claimToken === token ? changed(current, 'queued', '') : current); continue;
          }
          if (latest.fingerprint !== job.templateFingerprint) {
            await update(tid, job.id, current => current.status === 'sending' && current.claimToken === token ? changed(current, 'requires_review', 'configuration_changed') : current); result.requiresReview++; continue;
          }
        } catch (error) {
          // No transport call occurred. The durable claim remains non-retryable
          // if a suspended tenant prevents a safe state update.
          throw error;
        }
        let accepted;
        try {
          accepted = await whatsapp.sendText(tid, { to: reserved.booking.phone, text: reserved.text, idempotencyKey: reserved.idempotencyKey });
          if (accepted?.accepted !== true || typeof accepted.messageId !== 'string' || !/^[A-Za-z0-9_-]{1,200}$/.test(accepted.messageId)) throw Error('unconfirmed');
          const sent = await update(tid, job.id, current => current.status === 'sending' && current.claimToken === token ? changed(current, 'sent', '', { sentAt: at(), messageId: accepted.messageId, delivery: { status: 'sent', text: current.text, phone: current.booking.phone, at: at() } }) : current);
          if (sent.status === 'sent') { result.sent++; await appendConversation(tid, sent).catch(() => {}); }
        } catch {
          try {
            await update(tid, job.id, current => current.status === 'sending' && current.claimToken === token ? changed(current, 'requires_review', 'delivery_uncertain') : current);
          } catch { throw failure('O estado do envio precisa de conferência antes de continuar.', 'booking_notification_persistence_unavailable', 503); }
          result.requiresReview++;
        }
      }
      return result;
    },
    async list(actor, tid) {
      assertId(tid); const user = await resolveActor(repository, actor), tenant = await repository.getTenant(tid);
      if (!tenant) throw failure('Hospedagem não encontrada.', 'tenant_not_found', 404);
      requireTenantRole(user, tenant, ['admin', 'operator']);
      if (tenant.status !== 'active') throw failure('Hospedagem inativa.', 'tenant_suspended', 403);
      const records = await repository.listTenantBookingNotificationRecords(tid, { limit: 50 });
      return { notifications: records.map(value => safe(checkJob(value, tid))) };
    },
  };
}
