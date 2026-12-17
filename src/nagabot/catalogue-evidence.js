import { lookup } from 'node:dns/promises';
import { request as httpsRequest } from 'node:https';
import { isIP } from 'node:net';
import { load } from 'cheerio';

const defaultFetch = globalThis.fetch;
const MAX_BYTES = 512 * 1024;
const independentHosts = new Set(['piri.com.br', 'piriservicos.com.br', 'curtamais.com.br', 'pirenopolis.tur.br']);
const genericWords = new Set(['a', 'o', 'as', 'os', 'de', 'da', 'do', 'das', 'dos', 'e', 'em', 'pirenopolis', 'go', 'piri', 'pousada', 'hotel', 'restaurante', 'cafe', 'cachoeira', 'cachoeiras', 'parque', 'santuario', 'instituto', 'loja']);
const fold = value => String(value || '').normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const clean = (value, max = 1200) => String(value || '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '').replace(/\s+/g, ' ').trim().slice(0, max);
const hostOf = url => url.hostname.replace(/^www\./, '').toLowerCase();
const fail = code => Object.assign(new Error(code), { code });

export function publicAddress(address) {
  const family = isIP(address);
  if (family === 4) {
    const [a, b, c] = address.split('.').map(Number);
    return !(a === 0 || a === 10 || a === 127 || a >= 224 || a === 169 && b === 254 || a === 172 && b >= 16 && b <= 31 || a === 192 && (b === 168 || b === 0 || b === 2) || a === 100 && b >= 64 && b <= 127 || a === 198 && (b === 18 || b === 19 || b === 51 && c === 100) || a === 203 && b === 0 && c === 113);
  }
  // Require global-unicast IPv6; deny mapped IPv4, documentation, ULA,
  // link-local, multicast and unspecified addresses instead of guessing.
  if (family === 6) {
    const [first, second] = address.split(':').map(value => parseInt(value || '0', 16));
    return first >= 0x2000 && first <= 0x3fff && first !== 0x2002 && first !== 0x3fff && !(first === 0x2001 && (second <= 0x1ff || second === 0xdb8));
  }
  return false;
}

export function checkedUrl(value) {
  let url;
  try { url = new URL(value); } catch { throw fail('SOURCE_URL_INVALID'); }
  const hostname = url.hostname.toLowerCase();
  if (url.protocol !== 'https:' || url.username || url.password || url.port && url.port !== '443' || url.href.length > 2048 || isIP(hostname.replace(/^\[|\]$/g, '')) || !/^[a-z0-9.-]+$/.test(hostname) || !hostname.includes('.') || /(?:^|\.)(?:localhost|local|internal|lan|home|arpa|intranet|localdomain|invalid|test|example)$/.test(hostname)) throw fail('SOURCE_URL_UNSAFE');
  url.hash = '';
  return url;
}

function kindFor(url, record) {
  const host = hostOf(url), path = url.pathname.replace(/\/+$/, '') || '/';
  if (/(?:^|\.)(?:overturemaps\.org|goias\.cc|google\.[a-z.]+|googleapis\.com|openstreetmap\.org)$/.test(host) || /(?:^|\/)(?:license|licence|licenca|terms|termos|privacy|privacidade|login|signin|accounts)(?:\/|$)/i.test(path)) return 'unqualified';
  let own;
  try { own = checkedUrl(record?.website); } catch {}
  const social = /(?:^|\.)(?:instagram|facebook)\.com$/.test(host);
  if (own && hostOf(own) === host && !social) return 'official';
  let instagram;
  try { instagram = checkedUrl(record?.instagram); } catch {}
  if (instagram && hostOf(instagram) === host && path === (instagram.pathname.replace(/\/+$/, '') || '/') && /^\/[a-z0-9_.]+$/i.test(path)) return 'official';
  if (path === '/' || /^\/(?:turismo|guia-de-viagem|hospedagem|gastronomia|passeios|compras|comercio|servicos|empresas|agente|espaco|noticias|melhor-de-piri|categoria|category|tag|search|buscar)\/?$/i.test(path)) return 'unqualified';
  if (host.endsWith('.gov.br')) return 'institutional';
  if (independentHosts.has(host)) return 'independent';
  return 'unqualified';
}

// Automated research accepts only a registered first-party channel or an
// institutional public page. A directory entry is not the merchant's website.
export function officialCatalogueUrl(value,record){
  try {
    const url=checkedUrl(value);
    if([...independentHosts].some(host=>hostOf(url)===host||hostOf(url).endsWith('.'+host)))return false;
    return ['official','institutional'].includes(kindFor(url,record));
  } catch { return false; }
}

function inspectionKind(url, record, candidateWebsite) {
  const host = hostOf(url);
  if (candidateWebsite && (host.endsWith('.gov.br') || independentHosts.has(host))) return kindFor(url, { ...record, website: '', instagram: '' });
  return kindFor(url, record);
}

function nameMatches(expected, candidate) {
  const wanted = fold(expected), actual = fold(candidate);
  if (wanted.length < 4 || !actual) return false;
  if ((' ' + actual + ' ').includes(' ' + wanted + ' ')) return true;
  const significant = wanted.split(' ').filter(word => word.length >= 3 && !genericWords.has(word));
  return significant.length > 0 && significant.some(word => word.length >= 5) && significant.every(word => actual.split(' ').includes(word));
}

function nativeFetch(url, { signal, addresses }) {
  // Pin the already checked address. Host header/SNI remain the original
  // hostname and Node's default certificate verification remains enabled.
  const selected = addresses.find(item => item.family === 4) || addresses[0];
  return new Promise((resolve, reject) => {
    const req = httpsRequest(url, {
      method: 'GET', signal, headers: { Accept: 'text/html,application/xhtml+xml', 'User-Agent': 'PiriTur-CatalogueVerification/1.0', 'Accept-Encoding': 'identity' },
      lookup(_hostname, options, callback) { callback(null, ...(options?.all ? [[selected]] : [selected.address, selected.family])); },
    }, response => resolve({ status: response.statusCode, headers: { get: name => { const value = response.headers[name.toLowerCase()]; return Array.isArray(value) ? value.join(', ') : value || null; } }, body: response }));
    req.on('error', reject);
    req.end();
  });
}

async function readHtml(response, signal) {
  const declared = Number(response.headers?.get?.('content-length'));
  if (Number.isFinite(declared) && declared > MAX_BYTES) { response.body?.destroy?.(); await response.body?.cancel?.().catch(() => {}); throw fail('SOURCE_TOO_LARGE'); }
  const chunks = []; let size = 0;
  const take = chunk => { const bytes = Buffer.from(chunk); size += bytes.length; if (size > MAX_BYTES) throw fail('SOURCE_TOO_LARGE'); chunks.push(bytes); };
  if (response.body?.getReader) {
    const reader = response.body.getReader();
    try { while (true) { if (signal.aborted) throw fail('SOURCE_TIMEOUT'); const part = await reader.read(); if (part.done) break; take(part.value); } }
    catch (error) { await reader.cancel().catch(() => {}); throw error; }
    finally { reader.releaseLock(); }
  } else if (response.body?.[Symbol.asyncIterator]) {
    try { for await (const chunk of response.body) { if (signal.aborted) throw fail('SOURCE_TIMEOUT'); take(chunk); } }
    catch (error) { response.body.destroy?.(); throw error; }
  } else take(await response.text());
  return Buffer.concat(chunks).toString('utf8');
}

const businessTypes = /^(?:LocalBusiness|LodgingBusiness|Hotel|Motel|Hostel|Resort|BedAndBreakfast|Restaurant|CafeOrCoffeeShop|FoodEstablishment|Bakery|BarOrPub|Store|ShoppingCenter|TouristAttraction|Park|Place|Organization|TravelAgency|ProfessionalService|HealthAndBeautyBusiness|MedicalBusiness|TouristDestination|SportsActivityLocation|EntertainmentBusiness)$/i;
function linkedBusinesses($) {
  const found = [];
  $('script[type="application/ld+json"]').slice(0, 20).each((_i, element) => {
    let data; try { const raw = $(element).text(); if (raw.length > 100000) return; data = JSON.parse(raw); } catch { return; }
    const walk = (item, depth = 0) => {
      if (depth > 8 || found.length > 100 || !item || typeof item !== 'object') return;
      if (Array.isArray(item)) { for (const child of item.slice(0, 100)) walk(child, depth + 1); return; }
      const types = [].concat(item['@type'] || []).map(type => String(type).split('/').at(-1));
      if (types.some(type => businessTypes.test(type)) && typeof item.name === 'string') found.push(item);
      for (const key of ['@graph', 'mainEntity', 'itemListElement', 'item', 'containedInPlace']) if (item[key]) walk(item[key], depth + 1);
    };
    walk(data);
  });
  return found;
}

function categoryFor(types, text) {
  const value = fold([].concat(types || []).join(' ') + ' ' + text);
  if (/hotel|motel|hostel|resort|bedandbreakfast|lodgingbusiness|pousada|hospedagem/.test(value)) return 'hospedagem';
  if (/restaurant|cafeorcoffeeshop|foodestablishment|bakery|barorpub|restaurante|gastronomia|cafeteria|lanchonete/.test(value)) return 'gastronomia';
  if (/touristattraction|touristdestination|\bpark\b|cachoeira|atracao|passeio|museu|igreja|parque|trilha/.test(value)) return 'passeios';
  if (/\bstore\b|shoppingcenter|artesanato|atelie|loja|compras/.test(value)) return 'compras';
  if (/professionalservice|travelagency|medicalbusiness|servicos|guia turistico|agencia de turismo/.test(value)) return 'servicos';
  return '';
}

function usableFieldUrl(value) { try { return checkedUrl(value).href; } catch { return ''; } }
function addressText(value) {
  if (typeof value === 'string') return clean(value, 400);
  if (!value || typeof value !== 'object') return '';
  return clean([value.streetAddress, value.addressLocality, value.addressRegion, value.postalCode].filter(part => typeof part === 'string').join(', '), 400);
}

function candidateOwnershipConfirmed(record, url, fields, subject, heads, siteName) {
  const host = hostOf(url);
  if (['airbnb.com', 'airbnb.com.br', 'booking.com', 'tripadvisor.com', 'tripadvisor.com.br', 'facebook.com', 'instagram.com', 'linktr.ee'].includes(host)) return false;
  if (siteName && !nameMatches(record.name, siteName)) return false;
  const coherentBrand = heads.some(heading => nameMatches(record.name, heading)) || siteName && nameMatches(record.name, siteName);
  const home = /^\/(?:index\.(?:php|html?)|home|inicio)?\/?$/i.test(url.pathname);
  const localBusinessTypes = /^(?:LocalBusiness|LodgingBusiness|Hotel|Motel|Hostel|Resort|BedAndBreakfast|Restaurant|CafeOrCoffeeShop|FoodEstablishment|Bakery|BarOrPub|Store|ShoppingCenter|TouristAttraction|Park|TravelAgency|ProfessionalService|HealthAndBeautyBusiness|MedicalBusiness|TouristDestination|SportsActivityLocation|EntertainmentBusiness)$/i;
  const schemaTypes = [].concat(subject?.['@type'] || []).map(type => String(type).split('/').at(-1));
  let ownSchema = false;
  try { ownSchema = schemaTypes.some(type => localBusinessTypes.test(type)) && hostOf(checkedUrl(subject?.url)) === host; } catch {}
  if (!coherentBrand || !home && !ownSchema || fields.category !== record.category) return false;
  const phone = value => {
    const digits = clean(value, 180).replace(/\D/g, '');
    const result = digits.startsWith('55') && digits.length >= 12 ? digits.slice(2) : digits;
    return result.length >= 8 && result.length <= 11 ? result : '';
  };
  const knownPhones = [record.phone, record.whatsapp].map(phone).filter(Boolean);
  const confirmedPhones = [fields.phone, fields.whatsapp].map(phone).filter(Boolean);
  const phoneMatches = knownPhones.some(value => confirmedPhones.includes(value));
  const address = value => fold(value).replace(/\b\d{5}\s?\d{3}\b/g, ' ').replace(/\b(?:pirenopolis|goias|go|brasil|brazil|cep|centro historico|zona rural)\b/g, ' ').replace(/\s+/g, ' ').trim();
  const knownAddress = address(record.address), observedAddress = address(fields.address);
  const addressMatches = knownAddress.length >= 10 && observedAddress.length >= 10 && (knownAddress === observedAddress || knownAddress.includes(observedAddress) || observedAddress.includes(knownAddress));
  return phoneMatches || addressMatches;
}

function trustedIndividualPage(url, fields, kind) {
  if (kind !== 'independent' || !['piri.com.br', 'piriservicos.com.br'].includes(hostOf(url))) return false;
  const segments = url.pathname.split('/').filter(Boolean);
  if (!segments.length || [...url.searchParams.keys()].some(key => /^(?:s|q|search|buscar|page|categoria|category)$/i.test(key))) return false;
  const indexes = /^(?:turismo|guia-de-viagem|hospedagem|gastronomia|passeios|compras|comercio|servicos|empresas|agente|espaco|noticias|melhor-de-piri|categoria|category|tag|search|buscar|page)$/i;
  if (hostOf(url) === 'piri.com.br' && (segments[0] !== 'melhor-de-piri' || segments.length !== 2 || indexes.test(segments[1]))) return false;
  if (hostOf(url) === 'piriservicos.com.br' && segments.length === 1 && indexes.test(segments[0])) return false;
  if (typeof fields.name !== 'string' || !clean(fields.name) || !['hospedagem','gastronomia','passeios','compras','servicos'].includes(fields.category) || typeof fields.address !== 'string' || fold(fields.address).replace(/\b(?:pirenopolis|goias|go)\b/g, '').trim().length < 5) return false;
  // A guide's own article URL is evidence, not the business's contact channel.
  const ownWebsite = fields.website && usableFieldUrl(fields.website) && hostOf(new URL(fields.website)) !== hostOf(url);
  const phone = typeof fields.phone === 'string' && /^[+()\d .-]+$/.test(fields.phone) && fields.phone.replace(/\D/g, '').length >= 8 && fields.phone.replace(/\D/g, '').length <= 15;
  const instagram = usableFieldUrl(fields.instagram) && /^(?:www\.)?instagram\.com$/.test(new URL(fields.instagram).hostname) && /^\/[a-z0-9_.]+\/?$/i.test(new URL(fields.instagram).pathname);
  return Boolean(phone || instagram || ownWebsite);
}

/** Reclassify a server-produced fetched result or its cache, with no I/O. */
export function qualifyCatalogueEvidence(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return value;
  const copy = structuredClone(value);
  delete copy.trustedIndividual;
  if (copy.identityConfirmed !== true || copy.localityConfirmed !== true || copy.errorCode || copy.error || copy.warnings !== undefined && (!Array.isArray(copy.warnings) || copy.warnings.length)) return copy;
  try { if (trustedIndividualPage(checkedUrl(copy.url), copy.fields || {}, copy.kind)) copy.trustedIndividual = true; } catch { /* An invalid URL cannot qualify cached evidence. */ }
  return copy;
}

function inspectHtml(html, url, record, kind, checkedAt, { candidateWebsite = false } = {}) {
  const $ = load(html), linked = linkedBusinesses($);
  $('script,style,noscript,template,svg,iframe').remove();
  const title = clean($('title').first().text(), 400);
  const ogTitle = clean($('meta[property="og:title"]').attr('content'), 400);
  const siteName = clean($('meta[property="og:site_name"]').attr('content'), 400);
  const heads = $('h1').slice(0, 8).map((_i, element) => clean($(element).text(), 400)).get();
  $('h1,h2,h3,p,address,li,div,br').append(' ');
  const text = clean($('body').text() || $.root().text(), 100000);
  const foldedText = fold(text);
  const base = { url: url.href, checkedAt, kind, identityConfirmed: false, localityConfirmed: false, fields: {} };
  if (/\b(?:casino|cassino|betting|porn|porno|pornografia|viagra|slots|apostas esportivas|online gambling)\b/.test(fold(title + ' ' + ogTitle + ' ' + text.slice(0, 15000)))) return { ...base, kind: 'unqualified', errorCode: 'SOURCE_SPAM', warnings: ['spam_detected'] };
  if (/verify you are human|checking your browser|access denied|acesso negado|verifique se voce e humano|enable javascript and cookies|just a moment|captcha/.test(fold(title + ' ' + text.slice(0, 5000))) || /\/accounts\/login|\/login\/?$/i.test(url.pathname) || $('input[type="password"]').length && /entrar|log in|login|sign in/.test(fold(title))) return { ...base, kind: 'unqualified', errorCode: 'SOURCE_ACCESS_BLOCKED' };
  const subject = linked.find(item => nameMatches(record.name, item.name));
  const matchedName = subject?.name || [...heads, ogTitle, title].find(value => nameMatches(record.name, value));
  base.identityConfirmed = Boolean(matchedName);
  if (!base.identityConfirmed) return { ...base, errorCode: 'SOURCE_IDENTITY_UNCONFIRMED' };
  const locality = typeof subject?.address === 'object' ? clean(subject.address.addressLocality) : '';
  if (locality && fold(locality) !== 'pirenopolis') return { ...base, errorCode: 'SOURCE_LOCALITY_CONFLICT', warnings: ['locality_conflict'] };
  base.localityConfirmed = fold(locality) === 'pirenopolis' || /\bpirenopolis\b/.test(foldedText);
  if (!base.localityConfirmed) return { ...base, errorCode: 'SOURCE_LOCALITY_UNCONFIRMED' };
  if (/\b(?:permanentemente fechado|encerramos as atividades|atividades encerradas|temporariamente fechado|temporariamente fechada|permanently closed|temporarily closed|pausa nas atividades)\b/.test(foldedText)) return { ...base, errorCode: 'SOURCE_CLOSED_OR_PAUSED', warnings: ['closed_or_paused'] };

  const fields = { name: clean(subject?.name || record.name, 160) };
  const description = clean(subject?.description || $('meta[property="og:description"]').attr('content') || $('meta[name="description"]').attr('content'), 1200);
  if (/ignore (?:all|previous)|ignore (?:as|todas)|system prompt|api key|chave (?:da )?api|instrucoes anteriores/.test(fold(description))) return { ...base, kind: 'unqualified', errorCode: 'SOURCE_UNTRUSTED_INSTRUCTIONS', warnings: ['untrusted_instructions'] };
  const category = categoryFor(subject?.['@type'], clean((matchedName || '') + ' ' + description));
  if (category) fields.category = category;
  const address = addressText(subject?.address);
  if (address) fields.address = address;
  else if (record.address && fold(record.address).length > 8 && foldedText.includes(fold(record.address))) fields.address = clean(record.address, 400);
  const phone = clean(subject?.telephone || (kind === 'official' ? $('a[href^="tel:"]').first().attr('href')?.slice(4) : ''), 60);
  if (/^[+()\d .-]+$/.test(phone) && phone.replace(/\D/g, '').length >= 8 && phone.replace(/\D/g, '').length <= 15) fields.phone = phone;
  else if (record.phone) {
    const numbers = text.match(/(?:\+?55[\s().-]*)?\(?\d{2}\)?[\s.-]*\d{4,5}[\s.-]*\d{4}/g) || [];
    if (numbers.some(value => value.replace(/\D/g, '') === record.phone.replace(/\D/g, ''))) fields.phone = clean(record.phone, 60);
  }
  const website = usableFieldUrl(subject?.url);
  if (website && !/(?:^|\.)(?:instagram|facebook)\.com$/.test(hostOf(new URL(website)))) fields.website = website;
  else if (kind === 'official' && !/(?:^|\.)(?:instagram|facebook)\.com$/.test(hostOf(url))) fields.website = usableFieldUrl(record.website) || url.href;
  const sameAs = [].concat(subject?.sameAs || [], kind === 'official' ? $('a[href]').map((_i, element) => $(element).attr('href')).get() : []);
  const instagram = sameAs.map(value => usableFieldUrl(value)).find(value => value && /^(?:www\.)?instagram\.com$/.test(new URL(value).hostname) && /^\/[a-z0-9_.]+\/?$/i.test(new URL(value).pathname));
  if (instagram) fields.instagram = instagram;
  if (record.category === 'passeios') {
    const access = $('p, address').map((_i, element) => clean($(element).text(), 600)).get().find(value => /(?:\bacesso\b.{0,100}\b(?:estrada|rodovia|km)\b|\b(?:estrada|rodovia|go\s?\d{2,3})\b.{0,100}\bkm\b)/.test(fold(value)));
    if (access) fields.access = access;
  }
  const summary = description.length >= 40 && !/cookies|politica de privacidade|todos os direitos reservados/.test(fold(description)) ? description.slice(0, 800) : '';
  if (candidateWebsite && kind === 'official' && !candidateOwnershipConfirmed(record, url, fields, subject, heads, siteName)) return { ...base, kind: 'unqualified', errorCode: 'SOURCE_OWNERSHIP_UNCONFIRMED' };
  return qualifyCatalogueEvidence({ ...base, fields, ...(summary ? { summary } : {}) });
}

/** Inspect an attested saved page without DNS, HTTP, filesystem or clock relabeling. */
export function inspectArchivedCatalogueSource(record, archive, { now = Date.now() } = {}) {
  const result = { url: '', checkedAt: '', kind: 'unqualified', identityConfirmed: false, localityConfirmed: false, fields: {}, transport: 'archive' };
  try {
    if (!archive || typeof archive !== 'object' || Array.isArray(archive)) throw fail('SOURCE_ARCHIVE_PROVENANCE_MISSING');
    const url = checkedUrl(archive.url);
    result.url = url.href;
    const stamp = typeof now === 'function' ? now() : now;
    if (!Number.isFinite(stamp)) throw fail('SOURCE_ARCHIVE_CLOCK_INVALID');
    const original = archive.checkedAt;
    if (typeof original !== 'string' || !/^\d{4}-\d{2}-\d{2}(?:T\d{2}:\d{2}:\d{2}(?:\.\d{1,9})?(?:Z|[+-]\d{2}:\d{2}))?$/.test(original)) throw fail('SOURCE_ARCHIVE_DATE_INVALID');
    const calendar = Date.parse(original.slice(0, 10) + 'T00:00:00.000Z');
    const checkedAt = Date.parse(original);
    if (!Number.isFinite(calendar) || new Date(calendar).toISOString().slice(0, 10) !== original.slice(0, 10) || !Number.isFinite(checkedAt) || original.length > 10 && (Number(original.slice(11, 13)) > 23 || Number(original.slice(14, 16)) > 59 || Number(original.slice(17, 19)) > 59)) throw fail('SOURCE_ARCHIVE_DATE_INVALID');
    result.checkedAt = new Date(checkedAt).toISOString();
    result.checkedAtPrecision = original.length === 10 ? 'date' : 'instant';
    if (checkedAt > stamp + 300000) throw fail('SOURCE_ARCHIVE_DATE_FUTURE');
    if (stamp - checkedAt > 180 * 86400000) throw fail('SOURCE_ARCHIVE_STALE');
    const knownStatus = archive.status !== undefined && archive.status !== null;
    if (knownStatus && (!Number.isInteger(archive.status) || archive.status < 200 || archive.status > 299)) throw fail(Number.isInteger(archive.status) && archive.status >= 100 && archive.status <= 599 ? 'SOURCE_HTTP_' + archive.status : 'SOURCE_ARCHIVE_STATUS_INVALID');
    if (!knownStatus && archive.successfulFetch !== true) throw fail('SOURCE_ARCHIVE_PROVENANCE_MISSING');
    if (typeof archive.html !== 'string' || !archive.html.trimStart().startsWith('<') || !/<(?:!doctype\s+html|html|head|body|title|h1|p|script)\b/i.test(archive.html)) throw fail('SOURCE_ARCHIVE_NOT_HTML');
    if (Buffer.byteLength(archive.html, 'utf8') > 4 * 1024 * 1024) throw fail('SOURCE_ARCHIVE_TOO_LARGE');
    const kind = inspectionKind(url, record, archive.candidateWebsite === true);
    if (kind === 'unqualified') throw fail('SOURCE_NOT_INDIVIDUAL_OR_TRUSTED');
    return { ...qualifyCatalogueEvidence(inspectHtml(archive.html, url, record, kind, result.checkedAt, { candidateWebsite: archive.candidateWebsite === true })), transport: 'archive', checkedAtPrecision: result.checkedAtPrecision };
  } catch (error) {
    return { ...result, errorCode: /^SOURCE_[A-Z0-9_]+$/.test(error?.code || '') ? error.code : 'SOURCE_ARCHIVE_INVALID' };
  }
}

/** Read-only page verification. No JavaScript, model call, retry, write or image approval. */
export async function checkCatalogueSource(record, source, { fetchImpl = defaultFetch, resolveHost = hostname => lookup(hostname, { all: true, verbatim: true }), now = Date.now(), timeoutMs = 8000 } = {}) {
  const stamp = typeof now === 'function' ? now() : now;
  const checkedAt = new Date(stamp).toISOString();
  const original = typeof source === 'string' ? source : source?.url;
  let reportUrl = '';
  try { reportUrl = checkedUrl(original).href; } catch { /* Unsafe input is never reflected into reports. */ }
  const result = { url: reportUrl, checkedAt, kind: 'unqualified', identityConfirmed: false, localityConfirmed: false, fields: {} };
  const controller = new AbortController();
  let timer;
  try {
    const timeout = Math.max(10, Math.min(8000, Number(timeoutMs) || 8000));
    const work = async () => {
      let url = checkedUrl(original);
      for (let redirects = 0; redirects <= 2; redirects++) {
        const kind = inspectionKind(url, record, source?.candidateWebsite === true);
        if (source?.officialOnly && !officialCatalogueUrl(url.href,record))return {...result,errorCode:'SOURCE_NOT_OFFICIAL'};
        if (kind === 'unqualified') return { ...result, url: url.href, errorCode: 'SOURCE_NOT_INDIVIDUAL_OR_TRUSTED' };
        const rawAddresses = await resolveHost(url.hostname);
        const addresses = (Array.isArray(rawAddresses) ? rawAddresses : [rawAddresses]).map(item => typeof item === 'string' ? { address: item, family: isIP(item) } : item);
        if (!addresses.length || addresses.some(item => !item || !publicAddress(item.address) || item.family && item.family !== isIP(item.address))) throw fail('SOURCE_DNS_UNSAFE');
        if (controller.signal.aborted) throw fail('SOURCE_TIMEOUT');
        const response = await (fetchImpl === defaultFetch ? nativeFetch(url, { signal: controller.signal, addresses }) : fetchImpl(url.href, { method: 'GET', redirect: 'manual', credentials: 'omit', signal: controller.signal, headers: { Accept: 'text/html,application/xhtml+xml', 'User-Agent': 'PiriTur-CatalogueVerification/1.0' } }));
        if ([301, 302, 303, 307, 308].includes(response.status)) {
          response.body?.destroy?.(); await response.body?.cancel?.().catch(() => {});
          if (redirects === 2) throw fail('SOURCE_REDIRECT_LIMIT');
          const location = response.headers?.get?.('location');
          if (!location) throw fail('SOURCE_REDIRECT_INVALID');
          url = checkedUrl(new URL(location, url).href);
          continue;
        }
        if (response.status !== 200) { response.body?.destroy?.(); await response.body?.cancel?.().catch(() => {}); return { ...result, url: url.href, errorCode: 'SOURCE_HTTP_' + Number(response.status) }; }
        if (!/^text\/html(?:\s*;|$)|^application\/xhtml\+xml(?:\s*;|$)/i.test(response.headers?.get?.('content-type') || '')) { response.body?.destroy?.(); await response.body?.cancel?.().catch(() => {}); throw fail('SOURCE_NOT_HTML'); }
        const html = await readHtml(response, controller.signal);
        return inspectHtml(html, url, record, kind, checkedAt, { candidateWebsite: source?.candidateWebsite === true });
      }
      throw fail('SOURCE_REDIRECT_LIMIT');
    };
    return await Promise.race([work(), new Promise((_, reject) => { timer = setTimeout(() => { controller.abort(); reject(fail('SOURCE_TIMEOUT')); }, timeout); })]);
  } catch (error) {
    controller.abort();
    return { ...result, errorCode: error?.name === 'AbortError' ? 'SOURCE_TIMEOUT' : /^SOURCE_[A-Z0-9_]+$/.test(error?.code || '') ? error.code : 'SOURCE_FETCH_FAILED' };
  } finally { clearTimeout(timer); }
}
