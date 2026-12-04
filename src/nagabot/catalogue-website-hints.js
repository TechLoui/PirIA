import { readFile, stat } from 'node:fs/promises';
import { isIP } from 'node:net';

const defaultPath = new URL('../../data/pirenopolis/website-hints.json', import.meta.url);
const fail = () => Object.assign(new Error('As pistas de sites do catálogo são inválidas.'), { code: 'catalogue_hints_invalid' });
const plain = value => value && typeof value === 'object' && !Array.isArray(value);
const date = value => {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}(?:T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2}))?$/.test(value)) return false;
  const day = value.slice(0, 10), parsed = Date.parse(value);
  return Number.isFinite(parsed) && new Date(day).toISOString().slice(0, 10) === day;
};

/** Syntax-only guard. The source checker still verifies DNS, TLS and identity. */
function publicUrl(value, { allowHttp = false } = {}) {
  if (typeof value !== 'string' || value.length > 2048 || /[\u0000-\u0020\u007f]/.test(value)) throw fail();
  let url;
  try { url = new URL(value); } catch { throw fail(); }
  const host = url.hostname.toLowerCase();
  const labels = host.split('.');
  if (!['https:', ...(allowHttp ? ['http:'] : [])].includes(url.protocol)
    || url.username || url.password || url.hash || value.includes('#')
    || url.port || isIP(host.replace(/^\[|\]$/g, '')) || host.length > 253 || labels.length < 2
    || labels.some(label => !/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(label))
    || /(?:^|\.)(?:localhost|local|internal|lan|home|arpa|intranet|localdomain|test|invalid|example|onion)$/.test(host)
    || [...url.searchParams.keys()].some(key => /api.?key|authorization|credential|secret|password|token|signature|x-amz/i.test(key))) throw fail();
  return url;
}

/**
 * Unverified discovery hints only: never mutates a business or establishes an
 * official website. HTTP may propose HTTPS, which still needs a source check.
 */
export async function loadCatalogueWebsiteHints(path = defaultPath) {
  let text;
  try {
    const info = await stat(path);
    if (!info.isFile() || info.size > 8 * 1024 * 1024) throw fail();
    text = await readFile(path, 'utf8');
  } catch (error) {
    if (error.code === 'ENOENT') return new Map();
    throw error;
  }
  let data;
  try { data = JSON.parse(text); } catch { throw fail(); }
  if (!plain(data) || !Array.isArray(data.hints) || data.hints.length > 10000 || !date(data.checkedAt)) throw fail();
  const result = new Map();
  for (const hint of data.hints) {
    if (!plain(hint) || typeof hint.id !== 'string' || !/^[A-Za-z0-9_-]{1,128}$/.test(hint.id) || !date(hint.checkedAt)) throw fail();
    publicUrl(hint.sourceUrl);
    const original = publicUrl(hint.website, { allowHttp: true });
    const candidate = new URL(original);
    candidate.protocol = 'https:';
    const normalized = publicUrl(candidate.href).href;
    if (hint.httpsCandidate !== undefined && publicUrl(hint.httpsCandidate).href !== normalized) throw fail();
    const values = result.get(hint.id) || [];
    if (!values.includes(normalized)) result.set(hint.id, [...values, normalized]);
  }
  return result;
}
