import { failure } from './policy.js';
import { normalizeBusinessLocation, normalizeMapsUrl } from './catalogue.js';

// Deliberately no wildcard, photos, reviews, prices, opening hours or contact
// fields. Searches are explicit admin previews, never part of public reads.
// https://developers.google.com/maps/documentation/places/web-service/text-search
// https://developers.google.com/maps/documentation/places/web-service/policies
export const PLACES_SEARCH_FIELD_MASK = 'places.id,places.displayName,places.formattedAddress,places.location,places.googleMapsUri';
const endpoint = 'https://places.googleapis.com/v1/places:searchText';
const docsUrl = 'https://developers.google.com/maps/documentation/places/web-service/text-search';
const maxBytes = 256 * 1024;
const error = (code, message, status = 502) => failure(message, code, status);
const invalidResponse = () => error('PLACES_INVALID_RESPONSE', 'O Google Places retornou uma resposta inválida.');
const budgetInvalid = () => error('PLACES_BUDGET_UNAVAILABLE', 'O controle persistente de consultas do Google Places não está disponível.', 503);

/** A persisted UTC-day counter makes deployment/restart unable to reset usage. */
export function createFirestorePlacesBudget(db) {
  if (!db || typeof db.runTransaction !== 'function' || db.projectId === 'grupo-zanotto') throw budgetInvalid();
  return Object.freeze({
    durable: true,
    async reserve({ now, limit, minimumIntervalMs }) {
      if (!Number.isFinite(now) || !Number.isInteger(limit) || limit < 1 || limit > 100 || !Number.isInteger(minimumIntervalMs) || minimumIntervalMs < 1000) throw budgetInvalid();
      const day = new Date(now).toISOString().slice(0, 10);
      const ref = db.collection('nagabot').doc('main').collection('usage').doc(`google_places_${day}`);
      return db.runTransaction(async transaction => {
        const snapshot = await transaction.get(ref), previous = snapshot.exists ? snapshot.data() : { count: 0, lastRequestAt: null };
        if (!Number.isInteger(previous.count) || previous.count < 0 || previous.lastRequestAt !== null && !Number.isFinite(previous.lastRequestAt)) throw budgetInvalid();
        if (previous.count >= limit) throw error('PLACES_DAILY_BUDGET_REACHED', 'O limite diário de consultas do Google Places foi atingido.', 429);
        if (previous.lastRequestAt !== null && now - previous.lastRequestAt < minimumIntervalMs) throw error('PLACES_COOLDOWN', 'Aguarde antes de consultar o Google Places novamente.', 429);
        const next = { day, count: previous.count + 1, lastRequestAt: now };
        transaction.set(ref, next);
        return { used: next.count, remaining: limit - next.count, day };
      });
    },
  });
}

async function readJson(response) {
  const type = response.headers.get('content-type') || '', length = response.headers.get('content-length');
  if (!/^application\/json(?:\s*;|$)/i.test(type) || length !== null && (!/^\d+$/.test(length) || Number(length) > maxBytes) || !response.body?.getReader) throw invalidResponse();
  const reader = response.body.getReader(), chunks = []; let bytes = 0;
  try {
    for (;;) {
      const { value, done } = await reader.read(); if (done) break;
      bytes += value.byteLength; if (bytes > maxBytes) throw invalidResponse(); chunks.push(Buffer.from(value));
    }
  } finally { reader.releaseLock(); }
  try { return JSON.parse(Buffer.concat(chunks, bytes).toString('utf8')); } catch { throw invalidResponse(); }
}

/**
 * Optional, disabled by default. A key AND a durable request budget are required.
 * Returns short-lived preview data only. No writes, auto-import, pagination,
 * retries, scraping or permanent Google photo resource storage are performed.
 */
export function createGooglePlacesAdapter({ apiKey = '', budgetStore, dailyRequestLimit = 10, minimumIntervalMs = 15000, fetchImpl = fetch, now = Date.now, timeoutMs = 10000 } = {}) {
  if (typeof apiKey !== 'string' || apiKey && !/^[\x21-\x7e]{8,1024}$/.test(apiKey) || !Number.isInteger(dailyRequestLimit) || dailyRequestLimit < 1 || dailyRequestLimit > 100 || !Number.isInteger(minimumIntervalMs) || minimumIntervalMs < 1000 || minimumIntervalMs > 3600000 || !Number.isInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > 15000 || typeof fetchImpl !== 'function') throw error('PLACES_INVALID_CONFIGURATION', 'Confira a configuração do Google Places e seus limites.', 422);
  const ready = Boolean(apiKey && budgetStore?.durable === true && typeof budgetStore.reserve === 'function');
  return Object.freeze({
    status() {
      return { id: 'google_places', configured: Boolean(apiKey), ready, status: !apiKey ? 'missing_api_key' : !ready ? 'missing_daily_budget' : 'ready', dailyRequestLimit, minimumIntervalMs, maxResults: 5, mode: 'transient_preview', fieldMask: PLACES_SEARCH_FIELD_MASK, docsUrl };
    },
    async search(raw) {
      if (!raw || typeof raw !== 'object' || Array.isArray(raw) || Object.keys(raw).some(key => !['q', 'pageSize'].includes(key)) || typeof raw.q !== 'string' || raw.q.trim().length < 2 || raw.q.length > 160 || /[\u0000-\u001f]/.test(raw.q) || raw.pageSize !== undefined && (!Number.isInteger(raw.pageSize) || raw.pageSize < 1 || raw.pageSize > 5)) throw error('PLACES_INVALID_SEARCH', 'Informe uma busca e até cinco resultados por consulta.', 422);
      if (!apiKey) throw error('PLACES_NOT_CONFIGURED', 'O Google Places ainda não foi configurado. Nenhuma consulta foi realizada.', 503);
      if (!ready) throw budgetInvalid();
      // Reserve before HTTP, including failed calls; upstream failures may bill.
      const startedAt = now();
      let budget;
      try { budget = await budgetStore.reserve({ now: startedAt, limit: dailyRequestLimit, minimumIntervalMs }); }
      catch (cause) {
        if (['PLACES_DAILY_BUDGET_REACHED', 'PLACES_COOLDOWN', 'PLACES_BUDGET_UNAVAILABLE'].includes(cause?.code)) throw cause;
        throw budgetInvalid();
      }
      const controller = new AbortController(), timedOut = error('PLACES_TIMEOUT', 'O Google Places demorou para responder. Tente novamente mais tarde.', 504);
      let timer;
      const deadline = new Promise((_, reject) => { timer = setTimeout(() => { reject(timedOut); controller.abort(); }, timeoutMs); });
      try {
        const work = async () => {
          const response = await fetchImpl(endpoint, {
            method: 'POST', redirect: 'error', signal: controller.signal,
            headers: { Accept: 'application/json', 'Content-Type': 'application/json', 'X-Goog-Api-Key': apiKey, 'X-Goog-FieldMask': PLACES_SEARCH_FIELD_MASK },
            body: JSON.stringify({ textQuery: `${raw.q.trim()} em Pirenópolis, Goiás, Brasil`, pageSize: raw.pageSize ?? 5, languageCode: 'pt-BR', regionCode: 'BR', locationRestriction: { rectangle: { low: { latitude: -16.2, longitude: -49.5 }, high: { latitude: -15.3, longitude: -48.4 } } } }),
          });
          if (response.status === 401 || response.status === 403) throw error('PLACES_AUTH_FAILED', 'O Google Places não autorizou a credencial ou o projeto.', 422);
          if (response.status === 429) throw error('PLACES_UPSTREAM_LIMIT', 'O limite do Google Places foi atingido. A consulta não será repetida automaticamente.', 503);
          if (response.status !== 200 || response.redirected === true) throw error('PLACES_REQUEST_FAILED', 'Não foi possível consultar o Google Places.');
          const data = await readJson(response);
          if (!data || typeof data !== 'object' || Array.isArray(data) || data.places !== undefined && (!Array.isArray(data.places) || data.places.length > 20)) throw invalidResponse();
          const results = [];
          for (const place of data.places || []) {
            if (!place || typeof place !== 'object' || typeof place.id !== 'string' || !/^[A-Za-z0-9_-]{5,255}$/.test(place.id) || typeof place.displayName?.text !== 'string' || place.displayName.text.length > 200 || typeof place.formattedAddress !== 'string' || place.formattedAddress.length > 500) throw invalidResponse();
            let location, mapsUrl;
            try { location = normalizeBusinessLocation(place.location); mapsUrl = normalizeMapsUrl(place.googleMapsUri); } catch { continue; }
            // The restriction is a proximity guard; named queries can still
            // match neighbours. The address must explicitly name this city.
            if (!location || !mapsUrl || !/piren[oó]polis/i.test(place.formattedAddress)) continue;
            results.push({ googlePlaceId: place.id, name: place.displayName.text, address: place.formattedAddress, location, mapsUrl });
            if (results.length >= (raw.pageSize ?? 5)) break;
          }
          return { provider: 'google_places', results, attribution: 'Google Maps', transient: true, retrievedAt: new Date(startedAt).toISOString(), budget: { used: budget.used, remaining: budget.remaining, day: budget.day } };
        };
        return await Promise.race([work(), deadline]);
      } catch (cause) {
        if (/^PLACES_[A-Z_]+$/.test(cause?.code || '')) throw cause;
        if (cause?.name === 'AbortError' || cause?.name === 'TimeoutError') throw timedOut;
        throw error('PLACES_REQUEST_FAILED', 'Não foi possível consultar o Google Places.');
      } finally { clearTimeout(timer); controller.abort(); }
    },
  });
}

/** Configuration alone performs no Google request or Firestore read/write. */
export function createConfiguredGooglePlacesAdapter({ env = {}, demo = false, db, fetchImpl = fetch } = {}) {
  // Local demonstrations never accept a real key, budget or production limits.
  if (demo) return createGooglePlacesAdapter({ fetchImpl });
  const numberOption = (name, fallback) => {
    const value = env[name];
    if (value === undefined || value === '') return fallback;
    if (typeof value !== 'string' || !/^[1-9]\d{0,9}$/.test(value)) throw error('PLACES_INVALID_CONFIGURATION', 'Confira a configuração do Google Places e seus limites.', 422);
    return Number(value);
  };
  const apiKey = env.NAGABOT_GOOGLE_PLACES_API_KEY ?? '';
  return createGooglePlacesAdapter({
    apiKey,
    dailyRequestLimit: numberOption('NAGABOT_GOOGLE_PLACES_DAILY_LIMIT', 10),
    minimumIntervalMs: numberOption('NAGABOT_GOOGLE_PLACES_MIN_INTERVAL_MS', 15000),
    ...(apiKey && db ? { budgetStore: createFirestorePlacesBudget(db) } : {}),
    fetchImpl,
  });
}
