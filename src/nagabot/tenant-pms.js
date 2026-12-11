import { assertId, failure } from './policy.js';
import {createArtaxContentSource,officialArtaxOrigin,artaxPhotoUrl} from './adapters/artax-content.js';

const DAY = 86400000;
const PROVIDER = 'artax';
const plain = value => value && typeof value === 'object' && !Array.isArray(value) && [Object.prototype, null].includes(Object.getPrototypeOf(value));
const fault = (code, message, status = 503) => failure(message, 'tenant_pms_' + code, status);
const invalidStay = () => fault('invalid_stay', 'Informe entrada, saída, quantidade de adultos e a idade de cada criança. A consulta aceita de 1 a 30 noites.', 422);
const unavailable = () => fault('unavailable', 'Não foi possível confirmar a disponibilidade deste estabelecimento. Continue com a equipe.');
const clean = (value, limit) => typeof value === 'string' ? value.replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, limit) : '';
const dateAt = value => {
  if (typeof value !== 'string' || !/^20\d\d-\d{2}-\d{2}$/.test(value)) return NaN;
  const time = Date.parse(value + 'T00:00:00Z');
  return Number.isFinite(time) && new Date(time).toISOString().slice(0, 10) === value ? time : NaN;
};
const aborted = signal => { if (signal?.aborted) throw fault('timeout', 'A consulta demorou para responder. Confirme a disponibilidade com a equipe.'); };

/** No defaults: missing party sizes or child ages must be clarified with the visitor. */
export function validateTenantPmsStay(raw, timestamp = Date.now()) {
  const fields = ['arrival', 'departure', 'adults', 'kids', 'ages'];
  if (!plain(raw) || Object.keys(raw).length !== fields.length || Object.keys(raw).some(key => !fields.includes(key))) throw invalidStay();
  const first = dateAt(raw.arrival), last = dateAt(raw.departure);
  const today = dateAt(new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(timestamp)));
  if (!Number.isFinite(first) || !Number.isFinite(last) || first < today || last <= first || last - first > 30 * DAY || last > today + 365 * DAY
    || !Number.isInteger(raw.adults) || raw.adults < 1 || raw.adults > 30 || !Number.isInteger(raw.kids) || raw.kids < 0 || raw.kids > 10
    || !Array.isArray(raw.ages) || raw.ages.length !== raw.kids || raw.ages.some(age => !Number.isInteger(age) || age < 0 || age > 17)) throw invalidStay();
  return { arrival: raw.arrival, departure: raw.departure, adults: raw.adults, kids: raw.kids, ages: [...raw.ages] };
}

function publicAvailability(value, tenantId, stay, now) {
  if (!plain(value) || value.tenantId !== tenantId || value.provider !== PROVIDER || value.currency !== 'BRL'
    || value.arrival !== stay.arrival || value.departure !== stay.departure || value.adults !== stay.adults || value.kids !== stay.kids
    || !Array.isArray(value.ages) || JSON.stringify(value.ages) !== JSON.stringify(stay.ages)
    || value.nights !== (dateAt(stay.departure) - dateAt(stay.arrival)) / DAY
    || !Array.isArray(value.rates) || value.rates.length > 200 || typeof value.available !== 'boolean'
    || value.available !== (value.rates.length > 0)) throw unavailable();
  const checked = Date.parse(value.checkedAt), expires = Date.parse(value.expiresAt);
  if (!Number.isFinite(checked) || !Number.isFinite(expires) || checked > now + 1000 || checked < now - 300000 || expires <= now || expires > checked + 300000) throw unavailable();
  const seen = new Set();
  const rates = value.rates.map(rate => {
    const id = key => typeof rate?.[key] === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(rate[key]);
    if (!plain(rate) || !id('roomId') || !id('rateplanId') || !clean(rate.roomName, 160) || !clean(rate.rateplanName, 160)
      || !Number.isSafeInteger(rate.totalCents) || rate.totalCents <= 0 || rate.totalCents > 100000000
      || !Number.isSafeInteger(rate.availableUnits) || rate.availableUnits < 1 || rate.availableUnits > 10000
      || !plain(rate.capacity) || Object.keys(rate.capacity).some(key => !['adults', 'kids'].includes(key))
      || Object.values(rate.capacity).some(n => !Number.isSafeInteger(n) || n < 0 || n > 1000)) throw unavailable();
    const key = rate.roomId + ':' + rate.rateplanId;
    if (seen.has(key)) throw unavailable(); seen.add(key);
    return { roomId: rate.roomId, rateplanId: rate.rateplanId, roomName: clean(rate.roomName, 160), rateplanName: clean(rate.rateplanName, 160),
      totalCents: rate.totalCents, availableUnits: rate.availableUnits, capacity: { ...rate.capacity },
      cancellationPolicy: clean(rate.cancellationPolicy, 500), prepaymentPolicy: clean(rate.prepaymentPolicy, 500) };
  });
  return { tenantId, provider: PROVIDER, readOnly: true, currency: 'BRL', ...stay, nights: value.nights, available: value.available,
    rates: rates.slice(0, 12), totalOffers: rates.length, checkedAt: new Date(checked).toISOString(), expiresAt: new Date(expires).toISOString() };
}

/** A separate read-only boundary. It exposes no payment or reservation operation. */
export function createTenantPmsService({ repository, vault, adapters = {}, now = Date.now, contentSource=createArtaxContentSource({now}) } = {}) {
  const adapter = adapters.pms?.[PROVIDER] || adapters[PROVIDER] || adapters['pms:' + PROVIDER];
  const snapshot = async tenantId => {
    const tenant = await repository.getTenant(assertId(tenantId));
    if (!tenant || tenant.status !== 'active' || tenant.mode !== 'hospedagem' || tenant.modules?.reservas !== true || tenant.modules?.propriedades !== true
      || !Array.isArray(tenant.pmsProviders) || !tenant.pmsProviders.includes(PROVIDER) || typeof adapter?.getAvailability !== 'function') return null;
    const integration = await repository.getIntegration(tenantId, 'pms', PROVIDER), test = integration?.lastTest;
    if (!integration || integration.tenantId !== tenantId || integration.kind !== 'pms' || integration.provider !== PROVIDER || integration.environment !== 'production'
      || integration.status !== 'verified' || !integration.sealedCredentials || typeof integration.credentialVersion !== 'string'
      || test?.verified !== true || test.credentialVersion !== integration.credentialVersion || !['availability', 'quote'].every(cap => test.capabilities?.includes(cap))) return null;
    return { tenant, integration };
  };
  return {
    async readiness(tenantId) {
      try { return { available: Boolean(await snapshot(tenantId)), provider: PROVIDER, readOnly: true }; }
      catch { return { available: false, provider: PROVIDER, readOnly: true }; }
    },
    async getContent({tenantId,signal}={}) {
      assertId(tenantId);aborted(signal);
      const before=await snapshot(tenantId);if(!before)return null;
      const profile=before.tenant.businessProfile||{};let origin;
      try{origin=officialArtaxOrigin(profile.reservationUrl||profile.website);}catch{return null;}
      const result=await contentSource.getContent({tenantId,sourceUrl:origin,expectedName:profile.businessName||before.tenant.name,credentialVersion:before.integration.credentialVersion,signal});
      const saved=await repository.getTenantWorkspaceRecord(tenantId,'settings','integration-artax-content');
      const checked=Date.parse(saved?.checkedAt),rooms=saved?.provider==='artax'&&saved.sourceUrl===origin+'/'&&checked<=now()&&checked>=now()-7*DAY&&Array.isArray(saved.rooms)?saved.rooms.slice(0,20).map(r=>({name:clean(r.name,160),description:clean(r.description,600),...(Number.isSafeInteger(r.maxGuests)&&r.maxGuests>=1&&r.maxGuests<=100?{maxGuests:r.maxGuests}:{}),amenities:Array.isArray(r.amenities)?r.amenities.slice(0,30).map(v=>clean(v,100)):[],photos:Array.isArray(r.photos)?r.photos.slice(0,2).map(p=>({url:artaxPhotoUrl(p.url,origin),caption:clean(p.caption,240)})).filter(p=>p.url):[]})).filter(r=>r.name):[];
      aborted(signal);const after=await snapshot(tenantId);
      if(!after||after.integration.credentialVersion!==before.integration.credentialVersion||(after.tenant.businessProfile?.reservationUrl||after.tenant.businessProfile?.website)!==(profile.reservationUrl||profile.website))throw unavailable();
      return {...result,...(rooms.length?{rooms,catalogueCheckedAt:saved.checkedAt}:{})};
    },
    async getAvailability({ tenantId, signal, ...raw }) {
      assertId(tenantId); const stay = validateTenantPmsStay(raw, now()); aborted(signal);
      const before = await snapshot(tenantId); if (!before) throw unavailable();
      const { integration } = before;
      const context = { tenantId, kind: 'pms', provider: PROVIDER, environment: integration.environment, version: integration.credentialVersion };
      let result;
      try {
        const credentials = vault.open(integration.sealedCredentials, context); aborted(signal);
        result = await adapter.getAvailability({ tenantId, provider: PROVIDER, environment: integration.environment, credentials,
          credentialVersion: integration.credentialVersion, ...stay, ...(signal ? { signal } : {}) });
      } catch (error) {
        aborted(signal);
        if (error?.code === 'ARTAX_QUOTE_REVIEW_REQUIRED') throw fault('review_required', 'A tarifa exige confirmação da equipe. Não foi confirmada falta de disponibilidade.', 409);
        throw unavailable();
      }
      aborted(signal);
      const after = await snapshot(tenantId);
      if (!after || after.integration.credentialVersion !== integration.credentialVersion) throw unavailable();
      return publicAvailability(result, tenantId, stay, now());
    },
  };
}
