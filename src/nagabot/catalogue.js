import { readFile } from 'node:fs/promises';
import { safePublicTenantLogo } from './tenant-branding-view.js';
import { isIP } from 'node:net';
import { assertId, failure, requireSuperadmin, resolveActor } from './policy.js';
import {commercialAccess} from './commercial-access.js';
import {normalizeOpeningStatus,visibleOpeningStatus} from './opening-status.js';

export const BUSINESS_CATEGORIES = Object.freeze([
  { id: 'hospedagem', label: 'Pousadas e hotéis' },
  { id: 'gastronomia', label: 'Restaurantes e cafés' },
  { id: 'passeios', label: 'Passeios e natureza' },
  { id: 'compras', label: 'Compras e artesanato' },
  { id: 'servicos', label: 'Serviços' },
]);
const categories = new Set(BUSINESS_CATEGORIES.map(item => item.id));
const plain = value => value && typeof value === 'object' && !Array.isArray(value) && [Object.prototype, null].includes(Object.getPrototypeOf(value));
const bad = message => failure(message, 'invalid_business');
const string = (value, max, label, fallback = '') => {
  if (value === undefined || value === null) return fallback;
  if (typeof value !== 'string' || value.trim().length > max || /[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(value)) throw bad(`${label} inválido.`);
  return value.trim();
};
const url = (value, label = 'Endereço', required = false) => {
  const text = string(value, 2048, label);
  if (!text && !required) return '';
  let parsed;
  try { parsed = new URL(text); } catch { throw bad(`${label}: informe uma URL HTTPS válida.`); }
  if (parsed.protocol !== 'https:' || parsed.username || parsed.password || isIP(parsed.hostname.replace(/^\[|\]$/g, '')) || !parsed.hostname.includes('.') || /\.(localhost|local|internal)$/.test(parsed.hostname)) throw bad(`${label}: informe uma URL HTTPS pública.`);
  return parsed.href;
};
const date = (value, label, required = false) => {
  const text = string(value, 10, label);
  if (!text && !required) return '';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text) || !Number.isFinite(Date.parse(text)) || new Date(text).toISOString().slice(0, 10) !== text) throw bad(`${label} inválida.`);
  return text;
};
const strict = (value, keys, label) => { if (!plain(value) || Object.keys(value).some(key => !keys.includes(key))) throw bad(`${label} contém campos inválidos.`); };

// Approximate proximity guard, not a municipal boundary. The source coordinates
// refer to the city seat (15°51'09" S, 48°57'33" W) in the municipal technical report:
// https://pirenopolis.go.gov.br/wp-content/uploads/2022/08/Relatorio-da-Leitura-Tecnica_PIRENOPOLIS_V03_compressed.pdf
export const PIRENOPOLIS_CENTER = Object.freeze({ latitude: -15.8525, longitude: -48.9591666667 });
export function normalizeBusinessLocation(raw) {
  if (raw === undefined || raw === null) return null;
  strict(raw, ['latitude', 'longitude'], 'A localização');
  const { latitude, longitude } = raw;
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude) || Math.abs(latitude) > 90 || Math.abs(longitude) > 180) throw bad('Informe latitude e longitude numéricas válidas.');
  const radians = degrees => degrees * Math.PI / 180;
  const distance = 6371 * 2 * Math.asin(Math.min(1, Math.sqrt(Math.sin(radians(latitude - PIRENOPOLIS_CENTER.latitude) / 2) ** 2 + Math.cos(radians(PIRENOPOLIS_CENTER.latitude)) * Math.cos(radians(latitude)) * Math.sin(radians(longitude - PIRENOPOLIS_CENTER.longitude) / 2) ** 2)));
  if (distance > 60) throw bad('A localização deve estar na região de Pirenópolis. Confira as coordenadas na fonte oficial.');
  return { latitude, longitude };
}
export function normalizeMapsUrl(raw) {
  const value = url(raw, 'Google Maps');
  if (!value) return '';
  const parsed = new URL(value), host = parsed.hostname;
  const allowed = ['google.com', 'www.google.com', 'google.com.br', 'www.google.com.br'].includes(host) && /^\/maps(?:\/|$)/.test(parsed.pathname)
    || host === 'maps.google.com' && (parsed.pathname === '/' || /^\/maps(?:\/|$)/.test(parsed.pathname))
    || host === 'maps.app.goo.gl' && /^\/[A-Za-z0-9_-]+\/?$/.test(parsed.pathname)
    || host === 'g.page' && /^\/[A-Za-z0-9_-]+\/?$/.test(parsed.pathname)
    || host === 'goo.gl' && /^\/maps\/[A-Za-z0-9_-]+\/?$/.test(parsed.pathname);
  if (!allowed) throw bad('Informe um link válido do Google Maps.');
  return value;
}

/** Explicit public facts only: no credentials, conversations, pricing or inventory. */
export function normalizeBusiness(raw, id) {
  assertId(id, 'Empresa');
  strict(raw, ['id', 'name', 'category', 'summary', 'address', 'city', 'state', 'website', 'instagram', 'phone', 'whatsapp', 'mapsUrl', 'location', 'googlePlaceId', 'photos', 'sources', 'verifiedAt', 'verificationStatus', 'publicationStatus', 'partner', 'bookingBenefit', 'tags', 'tenantId', 'internalNotes', 'visitorInfo','openingStatus'], 'O cadastro');
  if (raw.id !== undefined && raw.id !== id) throw bad('A empresa não corresponde ao identificador solicitado.');
  const name = string(raw.name, 160, 'Nome'), summary = string(raw.summary, 2400, 'Resumo');
  if (name.length < 2 || !categories.has(raw.category)) throw bad('Informe o nome e uma categoria válida.');
  const city = string(raw.city, 80, 'Cidade', 'Pirenópolis'), state = string(raw.state, 2, 'Estado', 'GO');
  if (city !== 'Pirenópolis' || state !== 'GO') throw bad('Este catálogo é exclusivo de Pirenópolis, GO.');
  const publicationStatus = raw.publicationStatus ?? 'draft';
  if (!['draft', 'published', 'archived'].includes(publicationStatus)) throw bad('Situação de publicação inválida.');
  for (const field of ['partner', 'bookingBenefit']) if (raw[field] !== undefined && typeof raw[field] !== 'boolean') throw bad('Benefícios da parceria devem ser marcados como sim ou não.');
  const partner = raw.partner ?? false, bookingBenefit = raw.bookingBenefit ?? false;
  if (bookingBenefit && !partner) throw bad('O benefício de reservas exige uma parceria ativa.');
  const tenantId = raw.tenantId === undefined || raw.tenantId === null || raw.tenantId === '' ? null : assertId(raw.tenantId, 'Cliente vinculado');
  if (!Array.isArray(raw.sources ?? []) || (raw.sources ?? []).length > 12) throw bad('Informe até 12 fontes.');
  const sources = (raw.sources ?? []).map(item => {
    strict(item, ['url', 'title', 'checkedAt'], 'A fonte');
    return { url: url(item.url, 'Fonte', true), title: string(item.title, 200, 'Título da fonte'), checkedAt: date(item.checkedAt, 'Data da consulta', true) };
  });
  const verifiedAt = date(raw.verifiedAt, 'Data da verificação');
  const verificationStatus = raw.verificationStatus;
  if (verificationStatus !== undefined && !['documented', 'unverified'].includes(verificationStatus)) throw bad('Situação da verificação inválida.');
  if (publicationStatus === 'published' && (!sources.length || summary.length < 10)) throw bad('Antes de publicar, informe um resumo e as fontes do cadastro.');
  if (publicationStatus === 'published' && verificationStatus !== 'unverified' && !verifiedAt) throw bad('Antes de publicar como documentado, informe a data da verificação.');
  if (!Array.isArray(raw.photos ?? []) || (raw.photos ?? []).length > 12) throw bad('Informe até 12 fotos.');
  const photos = (raw.photos ?? []).map(item => {
    strict(item, ['url', 'caption', 'sourceUrl', 'attribution', 'reviewStatus', 'displayAllowed', 'provider'], 'A foto');
    const reviewStatus = item.reviewStatus ?? 'pending', displayAllowed = item.displayAllowed ?? false, provider = item.provider ?? 'official_website';
    if (!['pending', 'approved'].includes(reviewStatus) || typeof displayAllowed !== 'boolean' || !['official_website', 'google_places'].includes(provider)) throw bad('Revisão da foto inválida.');
    const attribution = string(item.attribution, 500, 'Crédito da foto');
    if (displayAllowed && (reviewStatus !== 'approved' || attribution.length < 2)) throw bad('A foto deve ser aprovada e conter crédito antes de ser exibida.');
    return { url: url(item.url, 'Foto', true), caption: string(item.caption, 240, 'Legenda'), sourceUrl: url(item.sourceUrl, 'Fonte da foto', true), attribution, reviewStatus, displayAllowed, provider };
  });
  if (!Array.isArray(raw.tags ?? []) || (raw.tags ?? []).length > 16) throw bad('Informe até 16 características.');
  const tags = [...new Set((raw.tags ?? []).map(value => string(value, 60, 'Característica')).filter(Boolean))];
  const phone = string(raw.phone, 60, 'Telefone'), whatsapp = string(raw.whatsapp, 180, 'WhatsApp');
  if (whatsapp && !/^\+?[\d ()-]{7,30}$/.test(whatsapp) && !/^https:\/\/wa\.me\/\d{7,15}\/?$/.test(whatsapp)) throw bad('WhatsApp inválido.');
  const googlePlaceId = string(raw.googlePlaceId, 255, 'Identificador Google Places');
  if (googlePlaceId && !/^[A-Za-z0-9_-]{5,255}$/.test(googlePlaceId)) throw bad('Identificador Google Places inválido.');
  return { id, name, category: raw.category, summary, address: string(raw.address, 400, 'Endereço'), city, state,
    website: url(raw.website, 'Site'), instagram: url(raw.instagram, 'Instagram'), phone, whatsapp,
    mapsUrl: normalizeMapsUrl(raw.mapsUrl), location: normalizeBusinessLocation(raw.location), googlePlaceId,
    photos, sources, verifiedAt, publicationStatus, partner, bookingBenefit, tags, tenantId,
    internalNotes: string(raw.internalNotes, 2400, 'Anotações internas'),
    // Keep legacy normalized objects byte-compatible with their persisted
    // research/triage fingerprints. Publication does not fabricate a visit.
    ...(verificationStatus !== undefined ? { verificationStatus } : {}), ...(raw.visitorInfo !== undefined ? { visitorInfo: string(raw.visitorInfo, 6000, 'Informações para visitantes') } : {}),...(raw.openingStatus!==undefined?{openingStatus:normalizeOpeningStatus(raw.openingStatus)}:{}) };
}

/** Never infer commercial readiness from a paid partnership flag. */
import {publicSerraProfile} from './serra-site.js';
export function publicBusiness(business, partnership = null, timestamp=Date.now()) {
  business=publicSerraProfile(business);
  const fields = ['id', 'name', 'category', 'summary', 'address', 'city', 'state', 'website', 'instagram', 'phone', 'whatsapp', 'mapsUrl', 'location', 'googlePlaceId', 'sources', 'verifiedAt', 'partner', 'bookingBenefit', 'tags'];
  // Google photo media is transient and must use the live provider attribution
  // flow before public display. It is never served as a permanently stored URL.
  const photos = business.photos.filter(photo => photo.provider === 'official_website' && photo.reviewStatus === 'approved' && photo.displayAllowed).map(photo => structuredClone(photo));
  const isPartner = partnership?.partnerStatus === 'active';
  const logo = isPartner ? safePublicTenantLogo(partnership.logo, business.tenantId) : null;
  return { ...Object.fromEntries(fields.map(key => [key, structuredClone(business[key])])), ...(typeof business.visitorInfo === 'string' ? { visitorInfo: business.visitorInfo } : {}), photos,
    verificationStatus: business.verificationStatus ?? (business.verifiedAt ? 'documented' : 'unverified'),
    isPartner, isFeatured: isPartner && partnership.isFeatured === true, ...(logo ? { logo } : {}), ...(partnership?.commercialVisibleUntil?{commercialVisibleUntil:partnership.commercialVisibleUntil}:{}),
    bookingStatus: business.partner && business.bookingBenefit ? 'integration_pending' : 'not_enabled',...(visibleOpeningStatus(business.openingStatus,timestamp)?{openingStatus:visibleOpeningStatus(business.openingStatus,timestamp)}:{}) };
}

export async function loadBundledBusinesses(path = new URL('../../data/pirenopolis/businesses.json', import.meta.url)) {
  let content;
  try { content = await readFile(path, 'utf8'); } catch (error) { if (error.code === 'ENOENT') return []; throw error; }
  const parsed = JSON.parse(content), records = Array.isArray(parsed) ? parsed : parsed.businesses;
  if (!Array.isArray(records) || records.length > 10000) throw bad('Base de empresas inválida.');
  const result = records.map(value => normalizeBusiness(value, value?.id));
  if (new Set(result.map(value => value.id)).size !== result.length) throw bad('A base contém identificadores repetidos.');
  return result;
}

const fold = text => text.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLocaleLowerCase('pt-BR');
export function createCatalogueService({ repository, seed, loadSeed = loadBundledBusinesses, now = Date.now, cacheMs = 60000, commercialOnly = false }) {
  let basePromise, cache, inFlight, generation = 0, partnerCache, partnerFlight;
  const readPartners = async () => {
    if (partnerCache && now() - partnerCache.at < cacheMs) return partnerCache.records;
    if (partnerFlight) return partnerFlight;
    const request = (async () => {
      let records = new Map();
      try {
        const rows = commercialOnly ? await repository.listPublicCommercialAccess?.() : typeof repository.listPublicPartners === 'function' ? await repository.listPublicPartners() : [];
        if (!Array.isArray(rows) || rows.length > 500) throw new Error('invalid_public_partners');
        records = new Map(rows.filter(row => plain(row) && typeof row.tenantId === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(row.tenantId) && row.partnerStatus === 'active')
          .map(row => [row.tenantId, { partnerStatus: 'active', isFeatured: row.isFeatured === true, logo: safePublicTenantLogo(row.logo, row.tenantId), ...(commercialOnly?{commercial:row}:{} ) }]));
      } catch { /* A missing CRM snapshot cannot promote an unconfirmed business. */ }
      partnerCache = { at: now(), records };
      return records;
    })();
    partnerFlight = request;
    try { return await request; } finally { if (partnerFlight === request) partnerFlight = undefined; }
  };
  const eligible = (business, partners) => !commercialOnly || commercialAccess(partners.get(business.tenantId)?.commercial,now()).visibleUntil !== null;
  const publicView = (business, partners) => {
    const partner=partners.get(business.tenantId);
    return publicBusiness(business,partner&&commercialOnly?{...partner,commercialVisibleUntil:commercialAccess(partner.commercial,now()).visibleUntil}:partner,now());
  };
  const loadBase = () => basePromise ??= Promise.resolve(seed ?? loadSeed()).then(records => records.map(value => normalizeBusiness(value, value.id)));
  const read = async () => {
    if (cache && now() - cache.at < cacheMs) return cache.records;
    if (inFlight) return inFlight;
    const version = generation;
    const request = (async () => {
      const [base, overrides] = await Promise.all([loadBase(), repository.listBusinesses()]);
      const records = new Map(base.map(value => [value.id, value]));
      for (const value of overrides) {
        const { createdAt, updatedAt, updatedBy, profileVersion, ...fields } = value;
        records.set(value.id, { ...normalizeBusiness(fields, value.id), ...(createdAt ? { createdAt } : {}), ...(updatedAt ? { updatedAt } : {}), ...(updatedBy ? { updatedBy } : {}) });
      }
      const merged = [...records.values()].sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
      if (version === generation) cache = { at: now(), records: merged };
      return merged;
    })();
    inFlight = request;
    try { return await request; } finally { if (inFlight === request) inFlight = undefined; }
  };
  const admin = async actor => { const user = await resolveActor(repository, actor); requireSuperadmin(user); return user; };
  const list = async (query = {}, privateView = false, partnersOnly = false) => {
    strict(query, ['q', 'category', 'page', 'pageSize', ...(privateView ? ['publicationStatus'] : [])], 'A busca');
    const q = string(query.q, 160, 'Busca');
    const category = query.category || '';
    if (typeof category !== 'string' || category && !categories.has(category)) throw bad('Categoria inválida.');
    const integer = (value, fallback, max) => { if (value === undefined) return fallback; if (!/^[1-9]\d{0,5}$/.test(String(value)) || Number(value) > max) throw bad('Paginação inválida.'); return Number(value); };
    const page = integer(query.page, 1, 100000), pageSize = integer(query.pageSize, 24, 100);
    const status = query.publicationStatus || '';
    if (privateView && !['', 'draft', 'published', 'archived'].includes(status)) throw bad('Situação inválida.');
    const partners = privateView ? null : await readPartners();
    const all = (await read()).filter(value => privateView ? !status || value.publicationStatus === status : value.publicationStatus === 'published' && eligible(value,partners) && (!partnersOnly || partners.has(value.tenantId)));
    const terms = fold(q).split(/\s+/).filter(Boolean);
    const matching = all.filter(value => (!category || value.category === category) && terms.every(term => fold([value.name, value.summary, value.address, value.visitorInfo || '', ...value.tags].join(' ')).includes(term)));
    return { businesses: matching.slice((page - 1) * pageSize, page * pageSize).map(value => privateView ? structuredClone(value) : publicView(value,partners)), total: matching.length, page, pageSize, pages: Math.ceil(matching.length / pageSize), categories: BUSINESS_CATEGORIES.map(item => ({ ...item, count: all.filter(value => value.category === item.id).length })) };
  };
  return {
    invalidate() { generation++; cache = undefined; inFlight = undefined; partnerCache = undefined; partnerFlight = undefined; },
    listPublic: query => list(query),
    // Internal readers share one consistent snapshot instead of scanning the
    // entire city once for each pagination page. This is not an HTTP endpoint.
    async listPublicSnapshot() {
      const [records, partners] = await Promise.all([read(), readPartners()]);
      return records.filter(value => value.publicationStatus === 'published' && eligible(value,partners)).map(value => publicView(value,partners));
    },
    async getPublic(id) {
      assertId(id, 'Empresa');
      const record = (await read()).find(value => value.id === id && value.publicationStatus === 'published');
      if (!record) return null;
      const partners = await readPartners();
      return eligible(record,partners)?publicView(record,partners):null;
    },
    // Partner highlights and the full public city directory have separate routes.
    listPartners: query => list(query, false, true),
    async recordsAdmin(actor) { await admin(actor); return structuredClone(await read()); },
    async summaryAdmin(actor) {
      await admin(actor);
      const records = await read();
      const count = predicate => records.filter(predicate).length;
      const photos = records.flatMap(record => record.photos);
      return {
        total: records.length,
        published: count(record => record.publicationStatus === 'published'),
        draft: count(record => record.publicationStatus === 'draft'),
        archived: count(record => record.publicationStatus === 'archived'),
        withMaps: count(record => Boolean(record.mapsUrl)),
        withCoordinates: count(record => Boolean(record.location)),
        photosPending: photos.filter(photo => photo.reviewStatus === 'pending').length,
        photosApproved: photos.filter(photo => photo.reviewStatus === 'approved' && photo.displayAllowed && photo.provider === 'official_website').length,
        categories: BUSINESS_CATEGORIES.map(category => ({ ...category,
          total: count(record => record.category === category.id),
          published: count(record => record.category === category.id && record.publicationStatus === 'published'),
          draft: count(record => record.category === category.id && record.publicationStatus === 'draft'),
        })),
      };
    },
    async listAdmin(actor, query) { await admin(actor); return list(query, true); },
    async getAdmin(actor, id) { await admin(actor); assertId(id, 'Empresa'); const record = (await read()).find(value => value.id === id); if (!record) throw failure('Empresa não encontrada.', 'business_not_found', 404); return structuredClone(record); },
    async save(actor, id, raw) {
      const user = await admin(actor), record = normalizeBusiness(raw, id);
      if (record.tenantId && !await repository.getTenant(record.tenantId)) throw failure('Cliente vinculado não encontrado.', 'tenant_not_found', 404);
      const previous = await repository.getBusiness(id), at = new Date(now()).toISOString();
      const saved = await repository.putBusiness(id, { ...record, createdAt: previous?.createdAt || at, updatedAt: at, updatedBy: user.uid });
      generation++; cache = undefined; inFlight = undefined;
      await repository.appendAudit({ action: 'catalogue.saved', actorUid: user.uid, businessId: id, publicationStatus: saved.publicationStatus });
      return saved;
    },
  };
}
