export const AIRBNB_LISTING_ID = '1765367590957213895';
export const AIRBNB_LISTING_URL = `https://www.airbnb.com.br/rooms/${AIRBNB_LISTING_ID}`;
const MAX_HTML_BYTES = 3 * 1024 * 1024;
const failure = (message, code, status = 503, extra = {}) => Object.assign(new Error(message), { status, code, ...extra });

const entities = value => String(value).replace(/&(?:amp|quot|apos|lt|gt|#\d+|#x[0-9a-f]+);/gi, entity => {
  const plain = { '&amp;': '&', '&quot;': '"', '&apos;': "'", '&lt;': '<', '&gt;': '>' }[entity.toLowerCase()];
  if (plain) return plain;
  const number = entity[2].toLowerCase() === 'x' ? parseInt(entity.slice(3, -1), 16) : parseInt(entity.slice(2, -1), 10);
  return Number.isInteger(number) && number > 0 && number <= 0x10ffff ? String.fromCodePoint(number) : '';
});

function attributes(tag) {
  const result = {};
  const pattern = /(?:^|\s)([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/g;
  for (const match of tag.matchAll(pattern)) result[match[1].toLowerCase()] = entities(match[2] ?? match[3] ?? match[4]);
  return result;
}

function safePhoto(raw) {
  const value = typeof raw === 'string' ? raw : raw?.url || raw?.contentUrl;
  if (typeof value !== 'string' || value.length > 2000) return null;
  try {
    const url = new URL(entities(value));
    if (url.protocol !== 'https:' || url.hostname !== 'a0.muscache.com' || url.username || url.password || url.port) return null;
    if (!url.pathname.startsWith(`/im/pictures/hosting/Hosting-${AIRBNB_LISTING_ID}/`)) return null;
    if (!/\.(?:jpe?g|png|webp)$/i.test(url.pathname)) return null;
    // One stable image URL per original photo; remove tracking/format selectors.
    url.search = '';
    url.hash = '';
    return url.toString();
  } catch { return null; }
}

function jsonLdObjects(value, depth = 0) {
  if (!value || typeof value !== 'object' || depth > 12) return [];
  if (Array.isArray(value)) return value.slice(0, 100).flatMap(item => jsonLdObjects(item, depth + 1));
  return [value, ...(Array.isArray(value['@graph']) ? jsonLdObjects(value['@graph'], depth + 1) : [])];
}

/**
 * Parse only public metadata. Never execute scripts, replay private APIs, infer a
 * nightly rate, or treat a teaser/Offer/aggregatePrice as a dated checkout total.
 * Airbnb is used exclusively for photos. Rates are sourced from Artax.
 */
export function parseAirbnbPublicPage(html) {
  if (typeof html !== 'string' || Buffer.byteLength(html) > MAX_HTML_BYTES) {
    throw failure('A página pública do Airbnb está fora do formato suportado.', 'AIRBNB_INVALID_PAGE');
  }
  const metadata = {};
  for (const match of html.matchAll(/<meta\b[^>]*>/gi)) {
    const attrs = attributes(match[0]);
    if (attrs.property || attrs.name) metadata[attrs.property || attrs.name] = attrs.content;
  }
  const objects = [];
  for (const match of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi)) {
    if (attributes(match[1]).type?.toLowerCase() !== 'application/ld+json') continue;
    try { objects.push(...jsonLdObjects(JSON.parse(match[2]))); } catch { /* Malformed metadata is not trusted. */ }
  }
  const listing = objects.find(item => {
    const types = Array.isArray(item['@type']) ? item['@type'] : [item['@type']];
    return types.some(type => ['VacationRental', 'LodgingBusiness', 'Product'].includes(type)) && /^Casa Elizabeth\b/i.test(item.name || '');
  });
  const h1 = entities((html.match(/<h1\b[^>]*>([\s\S]*?)<\/h1\s*>/i)?.[1] || '').replace(/<[^>]*>/g, '')).trim();
  const title = listing?.name || (/^Casa Elizabeth\b/i.test(h1) ? h1 : '');
  if (!title) throw failure('Não foi possível verificar o anúncio da Casa Elizabeth na página pública.', 'AIRBNB_LISTING_MISMATCH');
  if (listing?.identifier) {
    const identifier = typeof listing.identifier === 'string' ? listing.identifier : listing.identifier.value;
    if (identifier) {
      const decoded = /^[A-Za-z0-9+/]+=*$/.test(identifier) ? Buffer.from(identifier, 'base64').toString('utf8') : identifier;
      if (/Listing:|^\d+$/.test(decoded) && !decoded.endsWith(AIRBNB_LISTING_ID)) {
        throw failure('O identificador público não corresponde ao anúncio configurado.', 'AIRBNB_LISTING_MISMATCH');
      }
    }
  }
  const rawImages = listing?.image ? (Array.isArray(listing.image) ? listing.image : [listing.image]) : [];
  const photos = [...new Set([...rawImages, metadata['og:image']].map(safePhoto).filter(Boolean))].slice(0, 12);
  if (!photos.length) throw failure('A página pública não forneceu fotos verificáveis deste anúncio.', 'AIRBNB_PHOTOS_UNAVAILABLE');
  return {
    listingId: AIRBNB_LISTING_ID,
    title: String(title).slice(0, 180),
    sourceUrl: AIRBNB_LISTING_URL,
    photos,
    usage: 'photos_only'
  };
}

async function boundedHtml(response) {
  const declared = Number(response.headers?.get?.('content-length'));
  if (declared > MAX_HTML_BYTES) throw failure('Resposta pública muito grande.', 'AIRBNB_INVALID_PAGE');
  if (!response.body?.getReader) {
    const html = await response.text();
    if (Buffer.byteLength(html) > MAX_HTML_BYTES) throw failure('Resposta pública muito grande.', 'AIRBNB_INVALID_PAGE');
    return html;
  }
  const reader = response.body.getReader();
  const chunks = [];
  let length = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      length += value.byteLength;
      if (length > MAX_HTML_BYTES) {
        await reader.cancel();
        throw failure('Resposta pública muito grande.', 'AIRBNB_INVALID_PAGE');
      }
      chunks.push(Buffer.from(value));
    }
  } finally { reader.releaseLock(); }
  return Buffer.concat(chunks).toString('utf8');
}

export function createAirbnbSource({ fetchImpl = fetch, timeoutMs = 10000, cacheTtlMs = 30000, now = Date.now } = {}) {
  const cache = new Map();
  const pending = new Map();
  const timeout = Math.max(1000, Math.min(Number(timeoutMs) || 10000, 30000));
  const ttl = Math.max(0, Math.min(Number(cacheTtlMs) || 0, 60000));
  async function page(sourceUrl) {
    const hit = cache.get(sourceUrl);
    if (hit && hit.expiresAt > now()) return structuredClone(hit.value);
    if (pending.has(sourceUrl)) return structuredClone(await pending.get(sourceUrl));
    const work = (async () => {
      let response;
      try {
        response = await fetchImpl(sourceUrl, { method: 'GET', redirect: 'error', signal: AbortSignal.timeout(timeout), headers: { Accept: 'text/html', 'Accept-Language': 'pt-BR,pt;q=0.9' } });
      } catch {
        throw failure('Não foi possível ler a página pública do Airbnb. Tente novamente ou confira o anúncio.', 'AIRBNB_SOURCE_UNAVAILABLE', 503, { sourceUrl });
      }
      if (!response.ok) throw failure('A consulta pública do Airbnb está indisponível; nenhuma tarifa foi importada.', 'AIRBNB_ACCESS_UNAVAILABLE', 503, { sourceUrl });
      const contentType = response.headers?.get?.('content-type');
      if (contentType && !/^text\/html\b/i.test(contentType)) throw failure('A resposta pública do Airbnb não é uma página HTML.', 'AIRBNB_INVALID_PAGE');
      const parsed = parseAirbnbPublicPage(await boundedHtml(response));
      const result = { ...parsed, sourceUrl, fetchedAt: new Date(now()).toISOString() };
      cache.set(sourceUrl, { value: result, expiresAt: now() + ttl });
      if (cache.size > 8) cache.delete(cache.keys().next().value);
      return result;
    })();
    pending.set(sourceUrl, work);
    try { return structuredClone(await work); } finally { pending.delete(sourceUrl); }
  }
  return {
    // Only this fixed, user-supplied listing can be fetched. No arbitrary URLs.
    getListing() { return page(AIRBNB_LISTING_URL); },
    clearCache() { cache.clear(); }
  };
}
