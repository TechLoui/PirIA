import { lookup } from 'node:dns/promises';
import { request } from 'node:https';
import { checkedUrl, publicAddress } from './catalogue-evidence.js';

const defaultFetch = globalThis.fetch;
const fail = () => new Error('CITY_SOURCE_UNAVAILABLE');
export const prefeitura = 'https://pirenopolis.go.gov.br';
export const camara = 'https://pirenopolis.go.leg.br';
export const statePortals = Object.freeze({
  turismo:'https://goias.gov.br/turismo',cultura:'https://goias.gov.br/cultura',meioambiente:'https://goias.gov.br/meioambiente'
});
export const officialPublisher = url => Object.values(statePortals).find(base=>url.href.startsWith(base+'/'))||
  ([prefeitura,camara].includes(url.origin)?url.origin:'');
export const citySourceApi = url => !url.username && !url.password && (
  [prefeitura,camara].includes(url.origin) && /^\/wp-json\/wp\/v2\/(?:search|posts|[a-z_-]+\/\d+)$/.test(url.pathname)
  || url.origin === camara && url.pathname === '/wp-json/wp/v2/vereador'
  || url.origin === 'https://goias.gov.br' && /^\/(?:turismo|cultura|meioambiente)\/wp-json\/wp\/v2\/posts$/.test(url.pathname)
);

export function officialPage(value, origin) {
  try {
    const url=new URL(value);
    const publisher=officialPublisher(url);
    if (!publisher || origin && origin!==publisher ||
        url.username || url.password || url.search || url.hash || url.pathname==='/' ||
        url.href===publisher+'/' || /\/(?:wp-|xmlrpc|feed)/i.test(url.pathname) || url.href.length>350) return '';
    return url.href;
  } catch { return ''; }
}

/** Fixed public API hosts only. Pin validated DNS, reject redirects, bound both
 * the full operation and bytes; never forward cookies, auth or visitor URLs. */
export const readCitySourceJson = (value, options) => readCitySource(value, false, options);
export const readCouncilHome = options => readCitySource(camara+'/', true, options);
export const readCouncilBoard = options => readCitySource(camara+'/mesa-diretora/', true, options);
async function readCitySource(value, html, { fetchImpl = defaultFetch, resolveHost = host => lookup(host, { all: true, verbatim: true }), signal, timeoutMs = 4000 } = {}) {
  const url = checkedUrl(value);
  if (html ? ![camara+'/mesa-diretora/',camara+'/'].includes(url.href) : !citySourceApi(url)) throw fail();
  const controller = new AbortController();
  const abort = () => controller.abort();
  signal?.addEventListener('abort', abort, { once: true });
  if (signal?.aborted) controller.abort();
  let timer;
  const work = async () => {
    const addresses = await resolveHost(url.hostname);
    if (controller.signal.aborted || !Array.isArray(addresses) || !addresses.length || addresses.some(item => !publicAddress(item.address))) throw fail();
    const headers = { Accept: html ? 'text/html' : 'application/json', 'Accept-Encoding': 'identity', 'User-Agent': 'PiriTur-References/1.0 (+https://piritur.com.br)' };
    let response;
    if (fetchImpl !== defaultFetch) response = await fetchImpl(url.href, { method: 'GET', redirect: 'error', credentials: 'omit', signal: controller.signal, headers });
    else {
      const selected = addresses.find(item => item.family === 4) || addresses[0];
      response = await new Promise((resolve, reject) => {
        const req = request(url, { method: 'GET', headers, signal: controller.signal, lookup(_host, options, callback) { callback(null, ...(options?.all ? [[selected]] : [selected.address, selected.family])); } }, res => resolve({ status: res.statusCode, headers: { get: key => res.headers[key.toLowerCase()] }, body: res }));
        req.on('error', reject); req.end();
      });
    }
    const max = 512 * 1024, type = String(response.headers?.get('content-type') || '');
    const discard = async () => { response.body?.destroy?.(); await response.body?.cancel?.().catch(() => {}); };
    if (response.status !== 200 || !(html ? /^text\/html\b/i : /^application\/(?:[a-z.+-]*\+)?json\b/i).test(type) || Number(response.headers?.get('content-length')) > max) { await discard(); throw fail(); }
    const chunks = []; let bytes = 0;
    const take = chunk => { if (controller.signal.aborted) throw fail(); const part = Buffer.from(chunk); bytes += part.length; if (bytes > max) throw fail(); chunks.push(part); };
    try {
      if (response.body?.[Symbol.asyncIterator]) for await (const chunk of response.body) take(chunk);
      else take(await response.text());
      const content=Buffer.concat(chunks).toString('utf8');
      return html ? content : JSON.parse(content);
    } catch { await discard(); throw fail(); }
  };
  try { return await Promise.race([work(), new Promise((_, reject) => { timer = setTimeout(() => { controller.abort(); reject(fail()); }, Math.max(50, Math.min(6500, timeoutMs))); })]); }
  finally { clearTimeout(timer); controller.abort(); signal?.removeEventListener('abort', abort); }
}
