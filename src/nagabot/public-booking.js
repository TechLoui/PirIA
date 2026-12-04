import { isIP } from 'node:net';
import { failure } from './policy.js';
import { validateTenantPmsStay } from './tenant-pms.js';

const CACHE_MS = 60000, CACHE_ENTRIES = 256;
const plain = value => value && typeof value === 'object' && !Array.isArray(value) && [Object.prototype, null].includes(Object.getPrototypeOf(value));
const validId = value => typeof value === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(value);
const businessIdValid = value => validId(value) && value.startsWith('tenant-') && validId(value.slice(7));
const clean = (value, max) => typeof value === 'string' ? value.replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, max) : '';
const invalid = () => failure('Informe o estabelecimento e os dados completos da estadia.', 'public_booking_invalid_request', 422);
const unavailable = () => failure('Não foi possível confirmar a disponibilidade deste estabelecimento. Consulte o canal oficial.', 'public_booking_unavailable', 503);
const aborted = signal => { if (signal?.aborted) throw unavailable(); };

function publicHttps(value) {
  if (typeof value !== 'string' || !value || value.length > 2048 || /[\u0000-\u0020\u007f\\]/.test(value)) return null;
  try {
    const url = new URL(value), host = url.hostname;
    if (url.protocol !== 'https:' || url.username || url.password || url.port || !host.includes('.') || host.endsWith('.')
      || isIP(host.replace(/^\[|\]$/g, '')) || !/^[a-z0-9.-]+$/.test(host)
      || /(?:^|\.)(?:localhost|local|internal|lan|home|arpa|intranet|localdomain|invalid|onion)$/.test(host)) return null;
    return url;
  } catch { return null; }
}

// The reviewed official host grants only itself and its children. We never
// guess a registrable parent (for example, com.br) or trust a motor's own host.
function reservationLink(profile) {
  const official = publicHttps(profile.website), motor = publicHttps(profile.reservationUrl);
  if (!official || !motor) return '';
  const host = official.hostname.replace(/^www\./, '');
  return motor.origin === official.origin || motor.hostname === host || motor.hostname.endsWith('.' + host) ? motor.href : '';
}

function availabilityView(value, tenantId, stay, timestamp) {
  const nights = (Date.parse(stay.departure) - Date.parse(stay.arrival)) / 86400000;
  if (!plain(value) || value.tenantId !== tenantId || value.provider !== 'artax' || value.currency !== 'BRL' || value.readOnly !== true
    || ['arrival', 'departure', 'adults', 'kids'].some(key => value[key] !== stay[key]) || JSON.stringify(value.ages) !== JSON.stringify(stay.ages)
    || value.nights !== nights || typeof value.available !== 'boolean' || !Array.isArray(value.rates) || value.rates.length > 12
    || value.available !== (value.rates.length > 0) || !Number.isSafeInteger(value.totalOffers) || value.totalOffers < value.rates.length || value.totalOffers > 200) throw unavailable();
  const checked = Date.parse(value.checkedAt), expires = Date.parse(value.expiresAt);
  if (!Number.isFinite(checked) || !Number.isFinite(expires) || checked > timestamp + 1000 || checked < timestamp - 300000 || expires <= timestamp || expires > checked + 300000) throw unavailable();
  const seen = new Set();
  const rates = value.rates.map(rate => {
    if (!plain(rate) || !validId(rate.roomId) || !validId(rate.rateplanId) || !clean(rate.roomName, 160) || !clean(rate.rateplanName, 160)
      || !Number.isSafeInteger(rate.totalCents) || rate.totalCents < 1 || rate.totalCents > 100000000
      || !Number.isSafeInteger(rate.availableUnits) || rate.availableUnits < 1 || rate.availableUnits > 10000 || !plain(rate.capacity)) throw unavailable();
    const capacity = {};
    for (const key of ['adults', 'kids']) if (rate.capacity[key] !== undefined) {
      if (!Number.isSafeInteger(rate.capacity[key]) || rate.capacity[key] < 0 || rate.capacity[key] > 1000) throw unavailable();
      capacity[key] = rate.capacity[key];
    }
    const key = rate.roomId + ':' + rate.rateplanId;
    if (seen.has(key)) throw unavailable(); seen.add(key);
    return { roomId: rate.roomId, rateplanId: rate.rateplanId, roomName: clean(rate.roomName, 160), rateplanName: clean(rate.rateplanName, 160),
      totalCents: rate.totalCents, availableUnits: rate.availableUnits, capacity,
      cancellationPolicy: clean(rate.cancellationPolicy, 500), prepaymentPolicy: clean(rate.prepaymentPolicy, 500) };
  });
  return { provider: 'artax', readOnly: true, currency: 'BRL', ...stay, nights, available: value.available,
    rates: rates.slice(0, 4), totalOffers: value.totalOffers, checkedAt: new Date(checked).toISOString(), expiresAt: new Date(expires).toISOString() };
}

/** Read-only bridge for server-selected public catalogue candidates. Caller
 * tenant IDs, editorial partner flags and links never establish authority. */
export function createPublicBookingService({ repository, pms, now = Date.now } = {}) {
  const cache = new Map();
  const snapshot = async businessId => {
    if (!businessIdValid(businessId) || !['getBusiness', 'getTenant', 'getTenantCrm'].every(key => typeof repository?.[key] === 'function')) return null;
    const business = await repository.getBusiness(businessId);
    if (!plain(business) || business.id !== businessId || business.publicationStatus !== 'published' || business.category !== 'hospedagem'
      || !validId(business.tenantId) || businessId !== 'tenant-' + business.tenantId || !clean(business.name, 160)) return null;
    // Resolve from the persisted business binding, never by parsing a public ID.
    const tenantId = business.tenantId;
    const [tenant, crm] = await Promise.all([repository.getTenant(tenantId), repository.getTenantCrm(tenantId)]);
    if (!plain(tenant) || tenant.id !== tenantId || tenant.tenantId !== undefined && tenant.tenantId !== tenantId || tenant.status !== 'active'
      || tenant.catalogueBusinessId !== businessId || !plain(crm) || crm.id !== tenantId || crm.tenantId !== tenantId || crm.partnerStatus !== 'active') return null;
    const profile = tenant.businessProfile;
    if (!plain(profile) || profile.status !== 'published' || !validId(profile.version) || business.profileVersion !== profile.version) return null;
    const reservationUrl = reservationLink(profile);
    return { tenantId, businessId, name: clean(business.name, 160), reservationUrl,
      binding: JSON.stringify([tenantId, businessId, profile.version, profile.website, profile.reservationUrl]) };
  };
  const descriptor = (value, available) => ({ businessId: value.businessId, name: value.name, reservationUrl: value.reservationUrl,
    availabilityQueryAvailable: available === true, confirmationMode: 'external_motor' });
  const ready = async tenantId => {
    if (typeof pms?.readiness !== 'function' || typeof pms?.getAvailability !== 'function') return false;
    try { return (await pms.readiness(tenantId))?.available === true; } catch { return false; }
  };
  const describeOne = async businessId => {
    const previous = cache.get(businessId), timestamp = now();
    if (previous && timestamp >= previous.at && timestamp - previous.at < CACHE_MS) return structuredClone(previous.value);
    let value = null;
    try { const current = await snapshot(businessId); if (current) value = descriptor(current, await ready(current.tenantId)); } catch { /* Missing or inconsistent records confer no public booking capability. */ }
    cache.delete(businessId); cache.set(businessId, { at: timestamp, value });
    while (cache.size > CACHE_ENTRIES) cache.delete(cache.keys().next().value);
    return structuredClone(value);
  };
  return Object.freeze({
    async describe(businessIds) {
      if (!Array.isArray(businessIds) || businessIds.length > 6 || businessIds.some(value => !validId(value))) throw invalid();
      const values = await Promise.all([...new Set(businessIds)].filter(businessIdValid).map(describeOne));
      return values.filter(Boolean);
    },
    async getAvailability(raw) {
      if (!plain(raw) || Object.keys(raw).some(key => !['businessId', 'arrival', 'departure', 'adults', 'kids', 'ages', 'signal'].includes(key)) || !businessIdValid(raw.businessId)) throw invalid();
      const stay = validateTenantPmsStay(Object.fromEntries(['arrival', 'departure', 'adults', 'kids', 'ages'].filter(key => Object.hasOwn(raw, key)).map(key => [key, raw[key]])), now());
      aborted(raw.signal);
      try {
        const before = await snapshot(raw.businessId);
        if (!before || typeof pms?.getAvailability !== 'function') throw unavailable();
        aborted(raw.signal);
        const result = await pms.getAvailability({ tenantId: before.tenantId, ...stay, ...(raw.signal ? { signal: raw.signal } : {}) });
        aborted(raw.signal);
        const after = await snapshot(raw.businessId);
        if (!after || after.binding !== before.binding) throw unavailable();
        aborted(raw.signal);
        return { ...descriptor(after, true), ...availabilityView(result, before.tenantId, stay, now()) };
      } catch (error) {
        if (error?.code === 'tenant_pms_review_required') throw failure('A tarifa exige confirmação do estabelecimento. Não foi confirmada falta de disponibilidade.', 'public_booking_review_required', 409);
        throw unavailable();
      }
    },
  });
}
