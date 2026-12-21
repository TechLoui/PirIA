import { lookup } from 'node:dns/promises';
import { request } from 'node:https';
import { checkedUrl, publicAddress } from './catalogue-evidence.js';
import {officialReference} from './official-reference.js';

const defaultFetch = globalThis.fetch;
const fail = () => new Error('CITY_SOURCE_UNAVAILABLE');
export const prefeitura = 'https://pirenopolis.go.gov.br';
export const municipalTourism = 'https://turismo.pirenopolis.go.gov.br';
export const independentGuide = 'https://pirenopolis.tur.br';
export const portalDocuments = Object.freeze({
  [municipalTourism+'/']:'html',
  [municipalTourism+'/about/']:'html',
  [municipalTourism+'/guia-de-viagem/']:'html',
  [municipalTourism+'/wp-sitemap-posts-page-1.xml']:'xml',
  [independentGuide+'/sitemap.xml']:'xml',
  [prefeitura+'/post-sitemap1.xml']:'xml',
  [prefeitura+'/page-sitemap1.xml']:'xml',
  'https://pirenopolis.go.leg.br/post-sitemap1.xml':'xml',
  'https://pirenopolis.go.leg.br/page-sitemap1.xml':'xml',
});
export const gazette = 'https://dom.pirenopolis.go.gov.br';
export const transparency = 'https://acessoainformacao.pirenopolis.go.gov.br';
export const camara = 'https://pirenopolis.go.leg.br';
export const statePortals = Object.freeze({
  turismo:'https://goias.gov.br/turismo',cultura:'https://goias.gov.br/cultura',meioambiente:'https://goias.gov.br/meioambiente'
});
export const officialPublisher = url => Object.values(statePortals).find(base=>url.href.startsWith(base+'/'))||
  ([prefeitura,camara].includes(url.origin)?url.origin:
    url.origin===municipalTourism&&['/','/about/','/guia-de-viagem/'].includes(url.pathname)?municipalTourism:'');
export const citySourceApi = url => !url.username && !url.password && (
  url.origin===gazette && url.pathname==='/api/materias_legacy'
  || [prefeitura,camara].includes(url.origin) && /^\/wp-json\/wp\/v2\/(?:search|posts|[a-z_-]+\/\d+)$/.test(url.pathname)
  || url.origin === camara && url.pathname === '/wp-json/wp/v2/vereador'
  || url.origin === 'https://goias.gov.br' && /^\/(?:turismo|cultura|meioambiente)\/wp-json\/wp\/v2\/posts$/.test(url.pathname)
);

export function officialPage(value, origin) {
  try {
    const url=new URL(value);
    const publisher=officialPublisher(url);
    if (!publisher || origin && origin!==publisher ||
        url.username || url.password || url.search || url.hash || publisher!==municipalTourism && (url.pathname==='/' || url.href===publisher+'/') || /\/(?:wp-|xmlrpc|feed)/i.test(url.pathname) || url.href.length>350) return '';
    return url.href;
  } catch { return ''; }
}

/** Fixed public API hosts only. Pin validated DNS, reject redirects, bound both
 * the full operation and bytes; never forward cookies, auth or visitor URLs. */
export const readCitySourceJson = (value, options) => readCitySource(value, false, options);
const suppliedPage=Symbol('ambassador-publication');
export function materialUrl(value){
  const url=checkedUrl(value);
  if(url.search||url.href.length>420||/[%](?:25|2f|5c|0a|0d)|\/(?:wp-admin|wp-login|wp-json|xmlrpc|login|logout|admin|api|private|auth|oauth|user|conta|token)(?:[./-]|$)/i.test(url.pathname))throw fail();
  return url;
}
export function readOfficialMaterial(value,options){
  const url=materialUrl(value);
  if(!officialReference(url.href))throw fail();
  return readCitySource(url.href,suppliedPage,options);
}
// Only these pre-reviewed documents may be fetched. A discovered link never
// expands the allowlist, and reading a sitemap never makes it a factual source.
export function readPortalDocument(value,options) {
  if(!Object.hasOwn(portalDocuments,value))throw fail();
  return readCitySource(value,portalDocuments[value],options);
}
export const readCouncilHome = options => readCitySource(camara+'/', true, options);
export const readCouncilBoard = options => readCitySource(camara+'/mesa-diretora/', true, options);
// Only the public expense search accepts a form. No visitor text is forwarded.
export function readCitySpending({action,number,from,to},options){
  if(number?!/^[1-9]\d{0,8}$/.test(number):action!=='PROMOCAO DO NATAL DO CERRADO')throw fail();
  if(![from,to].every(x=>/^\d{2}\/\d{2}\/20\d{2}$/.test(x)))throw fail();
  const body=new URLSearchParams({acao:'empenhos',...(number?{numero:number}:{id_orgao:'18',dp_acao:action}),data_inicio:from,data_fim:to}).toString();
  return readCitySource(transparency+'/api/centi',false,options,body);
}
async function readCitySource(value, format, { fetchImpl = defaultFetch, resolveHost = host => lookup(host, { all: true, verbatim: true }), signal, timeoutMs = 4000 } = {}, form = '') {
  const url = checkedUrl(value);
  const material=format===suppliedPage,portal=typeof format==='string',xml=format==='xml',html=format===true||format==='html';
  if(portal&&portalDocuments[url.href]!==format)throw fail();
  if (!material && !form && !portal && (html ? ![camara+'/mesa-diretora/',camara+'/'].includes(url.href) : !citySourceApi(url))) throw fail();
  const controller = new AbortController();
  const abort = () => controller.abort();
  signal?.addEventListener('abort', abort, { once: true });
  if (signal?.aborted) controller.abort();
  let timer;
  const work = async () => {
    const addresses = await resolveHost(url.hostname);
    if (controller.signal.aborted || !Array.isArray(addresses) || !addresses.length || addresses.some(item => !publicAddress(item.address))) throw fail();
    const headers = { Accept: xml ? 'application/xml, text/xml' : html ? 'text/html' : 'application/json', 'Accept-Encoding': 'identity', 'User-Agent': 'PiriTur-References/1.0 (+https://piritur.com.br)' };
    const method=form?'POST':'GET';
    if(material)headers.Accept='text/html, application/pdf';
    if(form)Object.assign(headers,{
      'X-NucleoGov-Services':'true','Content-Type':'application/x-www-form-urlencoded; charset=UTF-8',
      Accept:'application/json, text/javascript, */*; q=0.01','X-Requested-With':'XMLHttpRequest',
      Referer:transparency+'/transparencia/cntdespesas','Content-Length':String(Buffer.byteLength(form))
    });
    let response;
    if (fetchImpl !== defaultFetch) response = await fetchImpl(url.href, { method,...(form?{body:form}:{}), redirect: 'error', credentials: 'omit', signal: controller.signal, headers });
    else {
      const selected = addresses.find(item => item.family === 4) || addresses[0];
      response = await new Promise((resolve, reject) => {
        const req = request(url, { method, headers, signal: controller.signal, lookup(_host, options, callback) { callback(null, ...(options?.all ? [[selected]] : [selected.address, selected.family])); } }, res => resolve({ status: res.statusCode, headers: { get: key => res.headers[key.toLowerCase()] }, body: res }));
        req.on('error', reject); req.end(form||undefined);
      });
    }
    const type = String(response.headers?.get('content-type') || '');
    const pdf=material&&/^application\/pdf\b/i.test(type);
    const max = pdf?5*1024*1024:xml ? 1024 * 1024 : 512 * 1024;
    const discard = async () => { response.body?.destroy?.(); await response.body?.cancel?.().catch(() => {}); };
    if (response.status !== 200 || !pdf&&!(xml ? /^(?:application|text)\/xml\b/i : html||material ? /^text\/html\b/i : form ? /^(?:application|text)\/json\b/i : /^application\/(?:[a-z.+-]*\+)?json\b/i).test(type) || Number(response.headers?.get('content-length')) > max) { await discard(); throw fail(); }
    const chunks = []; let bytes = 0;
    const take = chunk => { if (controller.signal.aborted) throw fail(); const part = Buffer.from(chunk); bytes += part.length; if (bytes > max) throw fail(); chunks.push(part); };
    try {
      if (response.body?.[Symbol.asyncIterator]) for await (const chunk of response.body) take(chunk);
      else take(await response.text());
      if(material)return {pdf,bytes:Buffer.concat(chunks)};
      const content=Buffer.concat(chunks).toString('utf8');
      return html || xml ? content : JSON.parse(content);
    } catch { await discard(); throw fail(); }
  };
  try { return await Promise.race([work(), new Promise((_, reject) => { timer = setTimeout(() => { controller.abort(); reject(fail()); }, Math.max(50, Math.min(6500, timeoutMs))); })]); }
  finally { clearTimeout(timer); controller.abort(); signal?.removeEventListener('abort', abort); }
}
