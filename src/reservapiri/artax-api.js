import { createHash } from 'node:crypto';
import qs from 'qs';
import { todayInSaoPaulo } from './catalog.js';
import { policyDisplayFields } from './policy-language.js';

export const ARTAX_API_BASE = 'https://artaxnet.com/pms-api/v1';
const DAY = 86400000, MAX_BODY = 2 * 1024 * 1024, budgets = new Map();
const clean = (value, max = 300) => typeof value === 'string' ? value.trim().slice(0, max) : '';
const folded = value => clean(value).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const fail = (message, code = 'ARTAX_API_UNAVAILABLE', status = 503, extra = {}) => Object.assign(new Error(message), { code, status, ...extra });
const statusMessages = Object.freeze({
  ARTAX_API_AUTH_FAILED: 'O Artax não autorizou a chave desta propriedade. Confira a credencial e suas permissões.',
  ARTAX_API_RATE_LIMITED: 'O limite de consultas do Artax foi atingido. Aguarde antes de tentar novamente.',
  ARTAX_API_BUSY: 'O Artax está temporariamente ocupado. Aguarde antes de tentar novamente.',
  ARTAX_API_TIMEOUT: 'O Artax demorou para responder. Tente novamente em instantes.',
  ARTAX_API_INVALID_RESPONSE: 'O Artax retornou uma resposta fora do formato esperado. A equipe deve conferir a integração.',
  ARTAX_API_UPSTREAM_ERROR: 'O Artax não concluiu a consulta. Tente novamente em instantes.',
  ARTAX_API_UNAVAILABLE: 'Não foi possível consultar o Artax. Tente novamente em instantes.'
});
const statusError = (code, at) => {
  const safeCode = Object.hasOwn(statusMessages, code) ? code : 'ARTAX_API_UNAVAILABLE';
  return { code: safeCode, message: statusMessages[safeCode], at };
};
const prefixes = { 'casa-elizabeth': 'ARTAX_ELIZABETH', 'casa-jardim-piri': 'ARTAX_JARDIM_PIRI' };
const knownRooms = {
  'casa-elizabeth': { id: '6819', name: 'Casa Elizabeth', rateplanId: '4534' },
  'casa-jardim-piri': { id: '7296', name: 'Casa Jardim Piri', rateplanId: '4730' }
};

function resolvedCredentials(propertyId, env, credentials = {}) {
  const prefix = prefixes[propertyId];
  const own = field => Object.prototype.hasOwnProperty.call(credentials, field);
  return { apiKey: clean(own('apiKey') ? credentials.apiKey : prefix && env[`${prefix}_API_KEY`], 2000), publicKey: clean(own('publicKey') ? credentials.publicKey : prefix && env[`${prefix}_PUBLIC_KEY`], 2000),
    writeEnabled: typeof credentials.writeEnabled === 'boolean' ? credentials.writeEnabled : Boolean(prefix && env[`${prefix}_PMS_WRITE_ENABLED`] === 'true'),
    roomId: clean(credentials.roomId || prefix && env[`${prefix}_ROOM_ID`]), rateplanId: clean(credentials.rateplanId || prefix && env[`${prefix}_RATEPLAN_ID`]) };
}
export function artaxCredentialStatus(propertyId, env = process.env, credentials = {}) {
  const resolved = resolvedCredentials(propertyId, env, credentials);
  return { propertyId, configured: Boolean(resolved.apiKey), publicKeyConfigured: Boolean(resolved.publicKey), writeEnabled: resolved.writeEnabled };
}
const dateValue = value => {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return NaN;
  const time = Date.parse(`${value}T00:00:00Z`);
  return Number.isFinite(time) && new Date(time).toISOString().slice(0, 10) === value ? time : NaN;
};
export function validateArtaxStay(stay, property, timestamp = Date.now()) {
  const { arrival, departure, adults, kids = 0 } = stay || {};
  const first = dateValue(arrival), last = dateValue(departure), today = dateValue(todayInSaoPaulo(new Date(timestamp)));
  if (!Number.isFinite(first) || !Number.isFinite(last) || first < today || last <= first || last - first > 30 * DAY || last > today + 365 * DAY) throw fail('Confira as datas: a estadia deve ter entre 1 e 30 noites e ocorrer em até 365 dias.', 'ARTAX_API_INVALID_DATES', 422);
  const capacity = Number(property?.capacity) || 9;
  if (!Number.isInteger(adults) || adults < 1 || !Number.isInteger(kids) || kids < 0 || adults + kids > capacity) throw fail(`Informe a quantidade correta de hóspedes, respeitando o limite de ${capacity} pessoas.`, 'ARTAX_API_INVALID_GUESTS', 422);
  const ages = kids === 0 && stay.ages === undefined ? [] : stay.ages;
  if (!Array.isArray(ages) || ages.length !== kids || ages.some(age => !Number.isInteger(age) || age < 0 || age > 17)) throw fail('Informe a idade de cada criança, de 0 a 17 anos.', 'ARTAX_API_CHILD_AGES_REQUIRED', 422);
  if (stay.propertyId && property?.id && stay.propertyId !== property.id) throw fail('A propriedade da consulta não corresponde à selecionada.', 'ARTAX_API_PROPERTY_MISMATCH', 409);
  if (!Number.isInteger(stay.pets ?? 0) || (stay.pets ?? 0) !== 0) throw fail('Para estadias com animais, confirme com a equipe as condições e eventual custo antes da cotação.', 'ARTAX_API_PETS_REVIEW_REQUIRED', 422);
  return { propertyId: property?.id || stay.propertyId, roomId: stay.roomId || 'casa-inteira', arrival, departure, adults, kids, pets: 0, ages: [...ages], nights: (last - first) / DAY };
}
function decimalCents(value) {
  const text = typeof value === 'number' && Number.isFinite(value) ? String(value) : typeof value === 'string' ? value.trim() : '';
  const match = text.match(/^(\d+)(?:\.(\d{1,2}))?$/);
  if (!match) return null;
  const amount = Number(match[1]) * 100 + Number((match[2] || '').padEnd(2, '0'));
  return Number.isSafeInteger(amount) && amount > 0 ? amount : null;
}
const safeImage = value => {
  if (typeof value !== 'string') return null;
  try { const url = new URL(value); return url.protocol === 'https:' && !url.username && !url.password && !url.port && ['artaxnet-assets.s3.amazonaws.com', 'a0.muscache.com', 'casa-elizabeth.artaxnet.com', 'casa-jardim-piri.artaxnet.com'].includes(url.hostname) ? url.href : null; } catch { return null; }
};
async function readJson(response) {
  if (Number(response.headers?.get?.('content-length')) > MAX_BODY) throw fail('A resposta do Artax excedeu o tamanho permitido.', 'ARTAX_API_INVALID_RESPONSE', 502);
  let text;
  if (response.body?.getReader) {
    const reader = response.body.getReader(), chunks = []; let total = 0;
    try { while (true) { const { done, value } = await reader.read(); if (done) break; total += value.byteLength; if (total > MAX_BODY) { await reader.cancel(); throw fail('Resposta Artax fora do formato suportado.', 'ARTAX_API_INVALID_RESPONSE', 502); } chunks.push(Buffer.from(value)); } text = Buffer.concat(chunks).toString('utf8'); } finally { reader.releaseLock(); }
  } else text = await response.text();
  if (Buffer.byteLength(text) > MAX_BODY) throw fail('Resposta Artax fora do formato suportado.', 'ARTAX_API_INVALID_RESPONSE', 502);
  try { return text ? JSON.parse(text) : {}; } catch { throw fail('O Artax não retornou JSON válido.', 'ARTAX_API_INVALID_RESPONSE', 502); }
}

/** Modern property-specific Bearer authentication. No global/legacy fallback. */
export function createArtaxApi({ propertyId, credentials = {}, env = process.env, fetchImpl = fetch, now = Date.now, timeoutMs = 15000, cacheMs = 15000, minIntervalMs = 2000 } = {}) {
  if (typeof propertyId !== 'string' || !/^[a-z0-9][a-z0-9-]{2,79}$/.test(propertyId)) throw fail('Essa propriedade ainda não tem uma integração Artax cadastrada.', 'ARTAX_API_NOT_CONFIGURED');
  const privateCredentials = resolvedCredentials(propertyId, env, credentials), apiKey = privateCredentials.apiKey;
  const fingerprint = createHash('sha256').update(JSON.stringify([ARTAX_API_BASE, apiKey])).digest('hex');
  if (!budgets.has(fingerprint)) budgets.set(fingerprint, { tail: Promise.resolve(), nextAt: 0, blockedUntil: 0, pending: 0 });
  const budget = budgets.get(fingerprint), cache = new Map(), pending = new Map();
  let lastError = null, lastCheckedAt = null;
  const recordFailure = error => { lastCheckedAt = new Date(now()).toISOString(); lastError = statusError(error?.code, lastCheckedAt); };
  async function request(method, endpoint, { query, form } = {}) {
    if (!apiKey) throw fail('Configure a chave Artax específica desta propriedade.', 'ARTAX_API_NOT_CONFIGURED');
    if (method !== 'GET' && !privateCredentials.writeEnabled) throw fail('O envio ao Artax está desativado nesta propriedade.', 'ARTAX_PMS_WRITE_DISABLED', 409);
    const allowed = method === 'GET' ? ['/rooms/availability', '/housekeeping', '/payment-methods'].includes(endpoint) || /^\/booking\/\d+$/.test(endpoint) : method === 'POST' && endpoint === '/booking/create';
    if (!allowed) throw fail('Operação Artax não suportada.', 'ARTAX_API_OPERATION_NOT_ALLOWED', 422);
    if (budget.pending >= 12 || budget.blockedUntil > now() + 15000) throw fail('O Artax está temporariamente ocupado. Aguarde antes de tentar novamente.', 'ARTAX_API_BUSY');
    const url = new URL(ARTAX_API_BASE + endpoint);
    if (query) for (const [name, value] of Object.entries(query)) {
      if (Array.isArray(value)) value.forEach((item, index) => url.searchParams.append(`${name}[${index}]`, String(item)));
      else if (value !== undefined && value !== null) url.searchParams.set(name, String(value));
    }
    const prior = budget.tail; let release;
    budget.tail = new Promise(resolve => { release = resolve; }); budget.pending++;
    try {
      await prior;
      const delay = Math.max(budget.nextAt, budget.blockedUntil) - now();
      if (delay > 15000) throw fail('O Artax está temporariamente ocupado. Aguarde antes de tentar novamente.', 'ARTAX_API_BUSY');
      if (delay > 0) await new Promise(resolve => setTimeout(resolve, delay));
      budget.nextAt = now() + Math.max(0, minIntervalMs);
      let response;
      try { response = await fetchImpl(url.href, { method, redirect: 'error', signal: AbortSignal.timeout(Math.max(1000, Math.min(timeoutMs, 30000))), headers: { Authorization: `Bearer ${apiKey}`, Accept: 'application/json', ...(form ? { 'Content-Type': 'application/x-www-form-urlencoded' } : {}) }, ...(form ? { body: qs.stringify(form, { arrayFormat: 'indices' }) } : {}) }); }
      catch (error) { throw fail(method === 'GET' ? 'Não foi possível consultar o Artax. Tente novamente em instantes.' : 'O resultado do envio é incerto. A equipe precisa conferir antes de tentar novamente.', method === 'GET' ? ['AbortError', 'TimeoutError'].includes(error?.name) ? 'ARTAX_API_TIMEOUT' : 'ARTAX_API_UNAVAILABLE' : 'ARTAX_PMS_RESULT_UNKNOWN', 503, { outcomeUnknown: method !== 'GET' }); }
      if (!response.ok) {
        if ([401, 403].includes(response.status)) budget.blockedUntil = now() + 300000;
        if (response.status === 429) {
          const retry = response.headers?.get?.('retry-after'), seconds = Number(retry), deadline = Date.parse(retry);
          budget.blockedUntil = now() + Math.max(60000, Number.isFinite(seconds) && seconds > 0 ? seconds * 1000 : Number.isFinite(deadline) ? deadline - now() : 60000);
        }
        // Never expose upstream error bodies: they can contain credentials or PII.
        throw fail([401, 403].includes(response.status) ? 'O Artax não autorizou a chave desta propriedade.' : response.status === 429 ? 'O limite de consultas do Artax foi atingido. Aguarde um instante.' : 'O Artax não concluiu a operação.', [401, 403].includes(response.status) ? 'ARTAX_API_AUTH_FAILED' : response.status === 429 ? 'ARTAX_API_RATE_LIMITED' : 'ARTAX_API_UPSTREAM_ERROR', 503, { upstreamStatus: response.status, outcomeUnknown: method !== 'GET' && response.status >= 500 });
      }
      const result = await readJson(response);
      if (method === 'GET') { lastError = null; lastCheckedAt = new Date(now()).toISOString(); }
      return result;
    } catch (error) { if (method === 'GET') recordFailure(error); throw error; }
    finally { budget.pending--; release(); }
  }
  async function availability(stay, property = {}) {
    if (stay?.propertyId && stay.propertyId !== propertyId || property.id && property.id !== propertyId) throw fail('A propriedade não corresponde à chave Artax.', 'ARTAX_API_PROPERTY_MISMATCH', 409);
    const valid = validateArtaxStay({ ...stay, propertyId }, { ...property, id: propertyId }, now());
    const key = JSON.stringify([valid.arrival, valid.departure, valid.adults, valid.kids, valid.ages]), hit = cache.get(key);
    if (hit && hit.until > now()) return structuredClone(hit.value);
    if (pending.has(key)) return structuredClone(await pending.get(key));
    const work = request('GET', '/rooms/availability', { query: { arrival_date: valid.arrival, departure_date: valid.departure, adults: valid.adults, kids: valid.kids, ages: valid.ages } }).then(data => {
      if (!data || typeof data.rooms !== 'object' || data.rooms === null || Array.isArray(data.rooms)) {
        const error = fail('A disponibilidade retornada não pôde ser validada.', 'ARTAX_API_INVALID_RESPONSE', 502); recordFailure(error); throw error;
      }
      cache.set(key, { until: now() + Math.max(0, Math.min(30000, cacheMs)), value: data }); if (cache.size > 100) cache.delete(cache.keys().next().value); return data;
    });
    pending.set(key, work); try { return structuredClone(await work); } finally { pending.delete(key); }
  }
  function options(data, property = {}) {
    const known = knownRooms[propertyId], roomId = privateCredentials.roomId || known?.id, expectedName = known?.name || property.name, result = [];
    for (const [id, plans] of Object.entries(data.rooms || {})) {
      if (roomId && String(id) !== roomId) continue;
      for (const [planId, option] of Object.entries(plans || {})) {
        if (!option || typeof option !== 'object' || /b2b/i.test(option.rateplan_name || '') || expectedName && folded(option.room_name) !== folded(expectedName)) continue;
        const actualRoomId = String(option.room_type_id || id), actualPlanId = String(option.rateplan_id || planId);
        if (actualRoomId !== String(id) || actualPlanId !== String(planId) || !/^\d+$/.test(actualRoomId) || !/^\d+$/.test(actualPlanId)) continue;
        const totalCents = decimalCents(option.price);
        if (!totalCents || !Number.isInteger(Number(option.allots)) || Number(option.allots) < 1) continue;
        if (option.taxes && (!Array.isArray(option.taxes) || option.taxes.length)) throw fail('Esta tarifa inclui taxas que precisam ser conferidas pela equipe.', 'ARTAX_API_TAX_REVIEW_REQUIRED', 409);
        result.push({ artaxRoomId: actualRoomId, artaxRateplanId: Number(actualPlanId), roomName: clean(option.room_name), rateplanName: clean(option.rateplan_name), totalCents, capacity: option.capacity || {}, allots: Number(option.allots), photoUrl: safeImage(option.main_image), cancellationPolicy: clean(option.cancellation_policy, 2000), prepaymentPolicy: clean(option.prepayment_policy, 2000), prePayment: option.pre_payment, taxes: [] });
      }
    }
    return result;
  }
  return {
    propertyId,
    getStatus() { return { propertyId, provider: 'artax', configured: Boolean(apiKey), publicKeyConfigured: Boolean(privateCredentials.publicKey), writeEnabled: privateCredentials.writeEnabled, source: 'artax-api',
      status: !apiKey ? 'pending' : lastError ? 'failed' : lastCheckedAt ? 'verified' : 'not_checked', providerStatus: !apiKey ? 'pending' : lastError ? 'unavailable' : 'configured',
      verified: Boolean(apiKey && lastCheckedAt && !lastError), lastError: lastError ? { ...lastError } : null, lastCheckedAt, verificationScope: 'read_access', bookingCreationVerified: false }; },
    checkAvailability: availability,
    async getCatalog(stay, property = {}) { return { propertyId, propertyName: property.name || knownRooms[propertyId]?.name, rooms: options(await availability(stay, property), property) }; },
    async getQuote(stay, property = {}) {
      if (stay?.propertyId && stay.propertyId !== propertyId || property.id && property.id !== propertyId) throw fail('A propriedade não corresponde à chave Artax.', 'ARTAX_API_PROPERTY_MISMATCH', 409);
      const valid = validateArtaxStay({ ...stay, propertyId }, { ...property, id: propertyId }, now());
      const candidates = options(await availability(valid, property), property).filter(option => (!option.capacity.adults || valid.adults <= Number(option.capacity.adults)) && (!Number.isFinite(Number(option.capacity.kids)) || valid.kids <= Number(option.capacity.kids)));
      const preferredPlan = privateCredentials.rateplanId || knownRooms[propertyId]?.rateplanId;
      const matching = preferredPlan ? candidates.filter(option => String(option.artaxRateplanId) === preferredPlan) : candidates;
      matching.sort((a, b) => a.totalCents - b.totalCents); const selected = matching[0];
      if (!selected) throw fail('A propriedade não retornou uma tarifa disponível para estas datas e hóspedes.', 'ARTAX_API_NO_AVAILABILITY', 409);
      const photo = property.photos?.[0];
      return { ...valid, ...selected, ...policyDisplayFields(selected), propertyName: property.name || selected.roomName, nightlyCents: Math.round(selected.totalCents / valid.nights), photoUrl: selected.photoUrl || safeImage(typeof photo === 'string' ? photo : photo?.url), source: 'artax', sourceType: 'api', currency: 'BRL', sourceUrl: `${ARTAX_API_BASE}/rooms/availability`, quotedAt: new Date(now()).toISOString(), expiresAt: new Date(now() + 5 * 60000).toISOString(), notice: 'Total consultado na API Artax da própria propriedade. Disponibilidade e condições devem ser reconfirmadas antes da reserva.' };
    },
    async createBooking(payload) {
      const result = await request('POST', '/booking/create', { form: payload });
      if (!Number.isSafeInteger(Number(result.booking_id)) || Number(result.booking_id) <= 0) throw fail('O Artax não retornou o identificador da reserva. Confira o envio antes de repetir.', 'ARTAX_PMS_RESULT_UNKNOWN', 503, { outcomeUnknown: true });
      cache.clear(); return { booking_id: String(result.booking_id) };
    },
    getBooking(id) { if (!/^\d+$/.test(String(id))) throw fail('Identificador de reserva inválido.', 'ARTAX_API_INVALID_ID', 422); return request('GET', `/booking/${id}`); },
    listPaymentMethods() { return request('GET', '/payment-methods'); },
    getHousekeeping() { return request('GET', '/housekeeping'); },
    clearCache() { cache.clear(); },
    async close() { await budget.tail; cache.clear(); }
  };
}

/** Route by property; a failed configured API never falls back to another source. */
export function createPropertyPricing({ propertyResolver, credentialResolver, env = process.env, fetchImpl = fetch, now = Date.now, clientFactory = createArtaxApi } = {}) {
  const clients = new Map();
  const credentialsFor = id => credentialResolver?.(id) || {};
  const clientFor = id => {
    const credentials = credentialsFor(id), signature = createHash('sha256').update(JSON.stringify(resolvedCredentials(id, env, credentials))).digest('hex');
    if (clients.get(id)?.signature !== signature) clients.set(id, { signature, client: clientFactory({ propertyId: id, credentials, env, fetchImpl, now }) });
    return clients.get(id).client;
  };
  return {
    async getQuote(stay, supplied) {
      const property = supplied || await propertyResolver?.(stay?.propertyId);
      if (!property?.id || property.enabled === false) throw fail('Selecione uma propriedade disponível para consultar.', 'ARTAX_API_PROPERTY_NOT_SELECTED', 422);
      if (stay.propertyId && stay.propertyId !== property.id) throw fail('A propriedade informada não corresponde à consulta.', 'ARTAX_API_PROPERTY_MISMATCH', 409);
      if (artaxCredentialStatus(property.id, env, credentialsFor(property.id)).configured) return clientFor(property.id).getQuote({ ...stay, propertyId: property.id }, property);
      throw fail('A API Artax desta propriedade ainda não está configurada. A equipe precisa concluir a integração antes de cotar ou gerar pagamento.', 'ARTAX_API_NOT_CONFIGURED');
    },
    getStatus(propertyId) {
      const status = id => {
        const flags = artaxCredentialStatus(id, env, credentialsFor(id));
        const raw = flags.configured && clients.has(id) ? clientFor(id).getStatus() : {};
        const checkedAt = raw.lastCheckedAt && Number.isFinite(Date.parse(raw.lastCheckedAt)) ? new Date(raw.lastCheckedAt).toISOString() : null;
        const error = flags.configured && raw.lastError ? statusError(raw.lastError.code || raw.lastError, checkedAt || new Date(now()).toISOString()) : null;
        return { ...flags, apiConfigured: flags.configured, provider: 'artax', source: 'artax-api',
          status: !flags.configured ? 'pending' : error ? 'failed' : raw.verified ? 'verified' : 'not_checked',
          providerStatus: !flags.configured ? 'pending' : error ? 'unavailable' : 'configured', verified: Boolean(flags.configured && raw.verified && !error),
          lastCheckedAt: flags.configured ? checkedAt : null, lastError: error, verificationScope: 'read_access', bookingCreationVerified: false };
      };
      return propertyId ? status(propertyId) : { source: 'artax', label: 'API Artax por propriedade', properties: [...new Set([...Object.keys(prefixes), ...clients.keys()])].map(status) };
    },
    getClient: clientFor,
    invalidateProperty(id) { clients.get(id)?.client.clearCache?.(); clients.delete(id); },
    async close() { await Promise.all([...clients.values()].map(entry => entry.client.close?.())); }
  };
}
