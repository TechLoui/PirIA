import { createHash } from 'node:crypto';
import { validateTenantPmsStay } from '../tenant-pms.js';

const BASE = 'https://artaxnet.com/pms-api/v1';
const MAX_BYTES = 2 * 1024 * 1024;
const plain = value => value && typeof value === 'object' && !Array.isArray(value);
const fail = (code, status = 503) => Object.assign(new Error('Não foi possível confirmar a consulta Artax.'), { code: 'ARTAX_' + code, status });
const text = (value, max = 160) => typeof value === 'string' ? value.replace(/[\x00-\x1f\x7f]/g, '').trim().slice(0, max) : '';
const cents = value => {
  const match = String(value ?? '').match(/^(\d{1,9})(?:\.(\d{1,2}))?$/);
  const amount = match ? Number(match[1]) * 100 + Number((match[2] || '').padEnd(2, '0')) : 0;
  return Number.isSafeInteger(amount) && amount > 0 && amount <= 100000000 ? amount : null;
};
const ident = value => /^[1-9]\d{0,17}$/.test(String(value ?? ''));
function scope(raw) {
  if (!raw || !/^[A-Za-z0-9_-]{1,128}$/.test(raw.tenantId || '') || raw.provider !== 'artax' || raw.environment !== 'production'
    || !plain(raw.credentials) || typeof raw.credentials.apiKey !== 'string' || !/^[A-Za-z0-9._~-]{8,2000}$/.test(raw.credentials.apiKey)) throw fail('INVALID_CONFIGURATION', 422);
  return createHash('sha256').update(JSON.stringify([raw.tenantId, raw.credentialVersion || '', raw.credentials.apiKey])).digest('hex');
}
async function readJson(response) {
  if ([401, 403].includes(response.status)) throw fail('AUTH_FAILED', 422);
  if (response.status === 429) throw fail('RATE_LIMITED', 429);
  if (!response.ok || response.redirected) throw fail('CONNECTION_FAILED');
  if (!/^application\/json(?:\s*;|$)/i.test(response.headers.get('content-type') || '') || Number(response.headers.get('content-length')) > MAX_BYTES || !response.body?.getReader) throw fail('INVALID_RESPONSE', 502);
  const reader = response.body.getReader(), chunks = []; let size = 0;
  try { for (;;) { const {done, value} = await reader.read(); if (done) break; size += value.byteLength; if (size > MAX_BYTES) { void reader.cancel().catch(() => {}); throw fail('INVALID_RESPONSE', 502); } chunks.push(Buffer.from(value)); } }
  finally { reader.releaseLock(); }
  try { return JSON.parse(Buffer.concat(chunks, size).toString('utf8')); } catch { throw fail('INVALID_RESPONSE', 502); }
}
function normalize(data, raw, stay, timestamp) {
  // The PMS serializes an empty map as {"rooms":[]} for some properties.
  // Never turn a nonempty list or an error envelope into an empty quote.
  if (plain(data) && Array.isArray(data.rooms) && data.rooms.length === 0 && Object.keys(data).length === 1) data = {rooms:{}};
  if (!plain(data) || !plain(data.rooms) || Object.keys(data.rooms).length > 200) throw fail('INVALID_RESPONSE', 502);
  const rates = []; let requiresReview = false;
  for (const [roomId, plans] of Object.entries(data.rooms)) {
    if (!ident(roomId) || !plain(plans) || Object.keys(plans).length > 50) throw fail('INVALID_RESPONSE', 502);
    for (const [rateplanId, option] of Object.entries(plans)) {
      if (!ident(rateplanId) || !plain(option) || String(option.room_type_id) !== roomId || String(option.rateplan_id) !== rateplanId
        || !text(option.room_name) || !text(option.rateplan_name) || !Number.isInteger(Number(option.allots)) || Number(option.allots) < 0 || Number(option.allots) > 10000) throw fail('INVALID_RESPONSE', 502);
      if (Number(option.allots) === 0) continue;
      if (/b2b/i.test(option.rateplan_name) || option.taxes && (!Array.isArray(option.taxes) || option.taxes.length)) { requiresReview = true; continue; }
      const totalCents = cents(option.price);
      if (!totalCents || !plain(option.capacity)) throw fail('INVALID_RESPONSE', 502);
      const capacity = {};
      for (const key of ['adults', 'kids']) if (option.capacity[key] !== undefined) {
        const number = Number(option.capacity[key]);
        if (!Number.isInteger(number) || number < 0 || number > 1000) throw fail('INVALID_RESPONSE', 502);
        capacity[key] = number;
      }
      rates.push({roomId, rateplanId, roomName: text(option.room_name), rateplanName: text(option.rateplan_name), totalCents,
        availableUnits: Number(option.allots), capacity, cancellationPolicy: text(option.cancellation_policy, 500), prepaymentPolicy: text(option.prepayment_policy, 500)});
      if (rates.length > 200) throw fail('INVALID_RESPONSE', 502);
    }
  }
  if (!rates.length && requiresReview) throw fail('QUOTE_REVIEW_REQUIRED', 409);
  return {tenantId: raw.tenantId, provider: 'artax', currency: 'BRL', ...stay, nights: (Date.parse(stay.departure) - Date.parse(stay.arrival)) / 86400000,
    available: rates.length > 0, rates, checkedAt: new Date(timestamp).toISOString(), expiresAt: new Date(timestamp + 60000).toISOString()};
}

/** Tenant-specific Bearer API. Only GET availability exists here; no global keys,
 * booking writes, payments or fallback to another property's engine. */
export function createArtaxAdapter({fetchImpl = fetch, now = Date.now, timeoutMs = 12000, minIntervalMs = 2000} = {}) {
  if (typeof fetchImpl !== 'function' || !Number.isInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > 15000 || !Number.isInteger(minIntervalMs) || minIntervalMs < 0 || minIntervalMs > 3000) throw fail('INVALID_CONFIGURATION', 422);
  const scopes = new Map();
  async function getAvailability(raw) {
    const key = scope(raw), stay = validateTenantPmsStay(Object.fromEntries(['arrival', 'departure', 'adults', 'kids', 'ages'].map(field => [field, raw[field]])), now());
    if (raw.signal?.aborted) throw fail('TIMEOUT', 504);
    let state = scopes.get(key);
    if (!state) { if (scopes.size >= 100) throw fail('BUSY', 429); state = {cache: new Map(), pending: new Map(), active: false, nextAt: 0, blockedUntil: 0}; scopes.set(key, state); }
    const cacheKey = JSON.stringify(stay), cached = state.cache.get(cacheKey);
    if (cached && Date.parse(cached.expiresAt) > now()) return structuredClone(cached);
    state.cache.delete(cacheKey);
    // An aborted caller must not receive another visitor's pending result.
    if (state.pending.has(cacheKey) && !raw.signal) return structuredClone(await state.pending.get(cacheKey));
    if (state.active || state.nextAt > now() || state.blockedUntil > now()) throw fail('RATE_LIMITED', 429);
    state.active = true; state.nextAt = now() + minIntervalMs;
    const controller = new AbortController(), abort = () => controller.abort(); raw.signal?.addEventListener('abort', abort, {once: true});
    let timer;
    const work = (async () => {
      const url = new URL(BASE + '/rooms/availability');
      for (const [field, value] of Object.entries({arrival_date: stay.arrival, departure_date: stay.departure, adults: stay.adults, kids: stay.kids})) url.searchParams.set(field, value);
      stay.ages.forEach((age, index) => url.searchParams.set('ages[' + index + ']', age));
      try {
        const response = await fetchImpl(url.href, {method: 'GET', redirect: 'error', signal: controller.signal, headers: {Authorization: 'Bearer ' + raw.credentials.apiKey, Accept: 'application/json'}});
        if ([401, 403, 429].includes(response.status)) {
          const retry = response.headers.get('retry-after'), seconds = Number(retry), date = Date.parse(retry);
          state.blockedUntil = now() + Math.min(86400000, Math.max(response.status === 429 ? 60000 : 300000, Number.isFinite(seconds) && seconds > 0 ? seconds * 1000 : Number.isFinite(date) ? date - now() : 0));
        }
        const data = await readJson(response);
        if (controller.signal.aborted) throw fail('TIMEOUT', 504);
        const value = normalize(data, raw, stay, now());
        state.cache.set(cacheKey, value); while (state.cache.size > 20) state.cache.delete(state.cache.keys().next().value);
        return value;
      } catch (error) {
        if (/^ARTAX_/.test(error?.code || '')) throw error;
        throw fail(controller.signal.aborted ? 'TIMEOUT' : 'CONNECTION_FAILED', controller.signal.aborted ? 504 : 503);
      }
    })();
    const deadline = new Promise((_, reject) => { timer = setTimeout(() => { controller.abort(); reject(fail('TIMEOUT', 504)); }, timeoutMs); });
    const pending = Promise.race([work, deadline]); state.pending.set(cacheKey, pending);
    try { return structuredClone(await pending); }
    finally {clearTimeout(timer); raw.signal?.removeEventListener('abort', abort); state.pending.delete(cacheKey); state.active = false; controller.abort();}
  }
  return Object.freeze({salesReady: false, getAvailability,
    async test(raw) {
      if (raw?.kind !== 'pms') throw fail('INVALID_CONFIGURATION', 422);
      scope(raw);
      const today = new Intl.DateTimeFormat('en-CA', {timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit'}).format(new Date(now()));
      const arrival = new Date(Date.parse(today + 'T00:00:00Z') + 86400000).toISOString().slice(0, 10), departure = new Date(Date.parse(arrival) + 86400000).toISOString().slice(0, 10);
      await getAvailability({...raw, arrival, departure, adults: 1, kids: 0, ages: []});
      return {verified: true, homologated: true, capabilities: ['availability', 'quote']};
    },
  });
}
