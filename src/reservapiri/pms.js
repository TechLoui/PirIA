import { createHash } from 'node:crypto';
import { createArtaxApi, artaxCredentialStatus } from './artax-api.js';

const fail = message => Object.assign(new Error(message), { code: 'ARTAX_PMS_INVALID_BOOKING', status: 409 });
const clean = (value, max = 200) => typeof value === 'string' ? value.trim().slice(0, max) : '';

/**
 * Writes are opt-in per property and require durable persistence. The available
 * Artax contract does not guarantee idempotency: ambiguous POSTs are never retried.
 */
export function createPms({ propertyResolver, credentialResolver, env = process.env, clients, clientFactory = createArtaxApi, save, now = Date.now } = {}) {
  const ownClients = new Map(), inFlight = new Map();
  const credentialsFor = id => credentialResolver?.(id) || {};
  const persist = async booking => { if (save) await save(booking); };
  const clientFor = propertyId => {
    const injected = clients instanceof Map ? clients.get(propertyId) : clients?.[propertyId];
    if (injected) return injected;
    const credentials = credentialsFor(propertyId), signature = createHash('sha256').update(JSON.stringify([credentials, artaxCredentialStatus(propertyId, env, credentials)])).digest('hex');
    if (ownClients.get(propertyId)?.signature !== signature) ownClients.set(propertyId, { signature, client: clientFactory({ propertyId, credentials, env, now }) });
    return ownClients.get(propertyId).client;
  };
  const pending = message => ({ status: 'pending_api', bookingId: null, message });
  async function create(booking) {
    if (booking.payment?.status !== 'paid') throw fail('Pagamento ainda não confirmado.');
    const propertyId = booking.propertyId || booking.property?.id || booking.quote?.propertyId;
    if (booking.mode === 'demo') return { status: 'simulated', bookingId: `DEMO-${booking.id}`, propertyId: propertyId || null, message: 'Registro de demonstração local. Nenhuma reserva enviada ao Artax.' };
    if (!propertyId) return pending('Confirme a propriedade desta reserva antes de enviar ao Artax.');
    const prior = booking.artax;
    if (prior?.propertyId && prior.propertyId !== propertyId) throw fail('O envio anterior está associado a outra propriedade.');
    if (prior?.status === 'confirmed' && prior.bookingId) return prior;
    if (prior?.writeAttempted || ['submitting', 'review'].includes(prior?.status)) {
      booking.artax = { ...prior, status: 'review', propertyId, manualReview: true, message: 'Já houve uma tentativa de envio. Confira no Artax antes de qualquer nova tentativa.' };
      try { await persist(booking); } catch { booking.artax.persistenceWarning = true; }
      return booking.artax;
    }
    const status = artaxCredentialStatus(propertyId, env, credentialsFor(propertyId));
    if (!status.configured || !status.writeEnabled) return pending(status.configured ? 'API configurada; envio de reservas desativado nesta propriedade.' : 'A chave Artax desta propriedade ainda não está configurada.');
    if (typeof save !== 'function') return pending('O envio ao Artax exige persistência configurada antes de ser habilitado.');
    const property = await propertyResolver?.(propertyId) || booking.property;
    if (!property || property.id !== propertyId || property.enabled === false) throw fail('A propriedade desta reserva precisa ser validada antes do envio.');
    const quote = booking.quote || {};
    if (quote.propertyId !== propertyId || quote.source !== 'artax' || quote.sourceType !== 'api' || !/^\d+$/.test(String(quote.artaxRoomId)) || !Number.isSafeInteger(Number(quote.artaxRateplanId))) throw fail('A reserva precisa de uma cotação autenticada da API Artax desta propriedade.');
    if (!Number.isSafeInteger(quote.totalCents) || booking.payment.amountCents !== quote.totalCents) throw fail('O pagamento confirmado não corresponde ao total da reserva.');
    const guest = booking.guest || {};
    if (!clean(guest.name) || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(guest.email || '') || !/^[1-9]\d{9,14}$/.test(guest.phone || '')) throw fail('Complete os dados do responsável antes de enviar a reserva.');
    const client = clientFor(propertyId); client.clearCache?.();
    const current = await client.getQuote(quote, property);
    if (current.propertyId !== propertyId || current.artaxRoomId !== quote.artaxRoomId || current.artaxRateplanId !== quote.artaxRateplanId || current.totalCents !== quote.totalCents
      || current.arrival !== quote.arrival || current.departure !== quote.departure || current.adults !== quote.adults || current.kids !== quote.kids || JSON.stringify(current.ages || []) !== JSON.stringify(quote.ages || [])
      || (current.cancellationPolicy || '') !== (quote.cancellationPolicy || '') || (current.prepaymentPolicy || '') !== (quote.prepaymentPolicy || '')) {
      booking.artax = { status: 'review', bookingId: null, propertyId, manualReview: true, message: 'O preço, a acomodação ou a tarifa mudou após o pagamento. A equipe precisa concluir a reserva.' };
      await persist(booking); return booking.artax;
    }
    const [firstName, ...otherNames] = clean(guest.name).split(/\s+/);
    const person = { first_name: firstName, last_name: otherNames.join(' '), email: clean(guest.email), phone: guest.phone, type: 'guest' };
    if (guest.document) person.document = clean(guest.document, 40);
    if (guest.documentType) person.document_type = clean(guest.documentType, 30);
    const payload = { arrival_date: quote.arrival, departure_date: quote.departure, rateplan_id: quote.artaxRateplanId, status: 2,
      comment: `Agente Zanotto | referência ${clean(booking.id, 80)} | pagamento ${booking.payment.method === 'pix' ? 'Pix' : 'cartão'} confirmado | referência bancária ${clean(booking.payment.txid || booking.payment.tid, 100)}`,
      guest: person, room_units: { [quote.artaxRoomId]: { rateplan_id: quote.artaxRateplanId, price: (quote.totalCents / 100).toFixed(2), adults: quote.adults, kids: quote.kids, ages: quote.ages || [], guests: [person] } } };
    booking.artax = { status: 'submitting', bookingId: null, propertyId, writeAttempted: true, attemptedAt: new Date(now()).toISOString(), requestReference: booking.id };
    await persist(booking);
    try {
      const result = await client.createBooking(payload);
      booking.artax = { ...booking.artax, status: 'confirmed', bookingId: String(result.booking_id), confirmedAt: new Date(now()).toISOString(), paymentRegistration: 'not_sent', message: 'Reserva criada no Artax. O pagamento foi identificado no comentário; lançamento financeiro separado não foi enviado.' };
    } catch {
      booking.artax = { ...booking.artax, status: 'review', manualReview: true, message: 'O resultado do envio precisa ser conferido no Artax. Nenhuma nova tentativa será feita automaticamente.' };
    }
    try { await persist(booking); }
    catch { booking.artax = { ...booking.artax, persistenceWarning: true }; }
    return booking.artax;
  }
  return {
    get integration() { return this.getStatus(); },
    getStatus(propertyId) {
      const properties = (propertyId ? [propertyId] : [...new Set(['casa-elizabeth', 'casa-jardim-piri', ...ownClients.keys()])]).map(id => { const status = artaxCredentialStatus(id, env, credentialsFor(id)); return { ...status, writesReady: Boolean(status.configured && status.writeEnabled && save) }; });
      return { status: properties.some(property => property.writesReady && property.configured) ? 'configured' : 'pending', label: 'Artax por propriedade · gravação depende de habilitação explícita', properties };
    },
    async createReservation(booking) {
      const key = `${booking.propertyId || booking.property?.id || booking.quote?.propertyId || ''}:${booking.id}`;
      if (inFlight.has(key)) return inFlight.get(key);
      const work = create(booking); inFlight.set(key, work);
      try { return await work; } finally { inFlight.delete(key); }
    },
    invalidateProperty(id) { ownClients.get(id)?.client.clearCache?.(); ownClients.delete(id); },
    async close() { await Promise.allSettled([...inFlight.values()]); await Promise.all([...ownClients.values()].map(entry => entry.client.close?.())); }
  };
}
