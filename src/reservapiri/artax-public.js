import { load } from 'cheerio';
import { catalog, todayInSaoPaulo } from './catalog.js';
import { jardimPiriProperty } from './jardim-piri.js';

const BASE = 'https://casa-elizabeth.artaxnet.com';
const PLAN = 'Casa da Matriz';
export const PUBLIC_ARTAX_PROPERTIES = {
  'casa-elizabeth': { id: 'casa-elizabeth', name: 'Casa Elizabeth', baseUrl: BASE, plan: PLAN, photoUrl: catalog.rooms[0].photoUrl },
  'casa-jardim-piri': { id: 'casa-jardim-piri', name: 'Casa Jardim Piri', baseUrl: 'https://casa-jardim-piri.artaxnet.com', plan: '', photoUrl: jardimPiriProperty.photos[0].url }
};
const sourceFor = id => PUBLIC_ARTAX_PROPERTIES[id] || (() => { throw failure('Esta propriedade ainda não possui uma fonte pública de preços verificada.', 'ARTAX_PUBLIC_NOT_CONFIGURED'); })();
const normalize = text => String(text || '').replace(/\s+/g, ' ').trim();
const folded = text => normalize(text).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const failure = (message, code = 'ARTAX_PUBLIC_UNAVAILABLE', status = 503) => Object.assign(new Error(message), { code, status });
const brDate = value => value.split('-').reverse().join('/');
const notice = 'Valor total exibido no motor público Artax da Casa Elizabeth, sujeito a reconfirmação; checkout direto Agente Zanotto.';

function validatedStay(stay, timestamp, config = sourceFor(stay?.propertyId || 'casa-elizabeth')) {
  const day = value => { if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return NaN; const time = Date.parse(`${value}T00:00:00Z`); return Number.isFinite(time) && new Date(time).toISOString().slice(0, 10) === value ? time : NaN; };
  const first = day(stay?.arrival), last = day(stay?.departure), today = day(todayInSaoPaulo(new Date(timestamp)));
  if (!Number.isFinite(first) || !Number.isFinite(last) || first < today || last <= first || last - first > 30 * 86400000 || last > today + 365 * 86400000) throw failure('Confira as datas de entrada e saída.', 'ARTAX_PUBLIC_INVALID_DATES', 422);
  const adults = stay?.adults, kids = stay?.kids ?? 0, pets = stay?.pets ?? 0;
  if (!Number.isInteger(adults) || adults < 1 || !Number.isInteger(kids) || kids < 0 || adults + kids > 9) throw failure('Informe a quantidade correta de hóspedes, até 9 pessoas.', 'ARTAX_PUBLIC_INVALID_GUESTS', 422);
  if (stay.propertyId && stay.propertyId !== config.id) throw failure('A propriedade da consulta não corresponde à fonte de preços.', 'ARTAX_PUBLIC_SOURCE_MISMATCH', 409);
  if (!Number.isInteger(pets) || pets !== 0) throw failure('Para estadias com animais, consulte a equipe sobre porte, condições e eventual custo.', 'ARTAX_PUBLIC_PETS_REVIEW_REQUIRED', 422);
  const ages = stay?.ages === undefined && kids === 0 ? [] : stay?.ages;
  if (!Array.isArray(ages) || ages.length !== kids || ages.some(age => !Number.isInteger(age) || age < 0 || age > 17)) {
    throw failure('Informe a idade de cada criança, de 0 a 17 anos, para consultar o preço correto no Artax.', 'ARTAX_PUBLIC_CHILD_AGES_REQUIRED', 422);
  }
  return { propertyId: config.id, roomId: stay.roomId || 'casa-inteira', roomName: `${config.name} inteira`, arrival: stay.arrival, departure: stay.departure,
    adults, kids, pets, ages: [...ages], nights: (last - first) / 86400000, photoUrl: config.photoUrl };
}

export function artaxSearchUrl(stay) {
  const config = sourceFor(stay?.propertyId || 'casa-elizabeth'), url = new URL('/search', config.baseUrl);
  for (const [key, value] of Object.entries({ start: stay.arrival, end: stay.departure, adults: stay.adults, kids: stay.kids || 0, pets: 0, multi_url: config.baseUrl })) url.searchParams.set(key, String(value));
  for (const age of stay.ages || []) url.searchParams.append('ages[]', String(age));
  return url.href;
}

/** Parse only visible public price markup, excluding modal OTA comparisons and script state. */
export function parseArtaxPublicQuote(html, stay, { url = artaxSearchUrl(stay), now = Date.now(), propertyId = stay?.propertyId || 'casa-elizabeth' } = {}) {
  const config = sourceFor(propertyId), valid = validatedStay(stay, now, config);
  const source = new URL(url);
  if (source.origin !== config.baseUrl || source.pathname !== '/search') throw failure('A consulta não pertence ao motor público da propriedade selecionada.', 'ARTAX_PUBLIC_SOURCE_MISMATCH', 502);
  for (const [key, expected] of Object.entries({ start: valid.arrival, end: valid.departure, adults: valid.adults, kids: valid.kids })) {
    if (source.searchParams.get(key) !== String(expected)) throw failure('O período ou a ocupação retornados pelo motor não correspondem à consulta.', 'ARTAX_PUBLIC_STAY_MISMATCH', 502);
  }
  const sourceAges = source.searchParams.getAll('ages[]');
  if (sourceAges.length !== valid.ages.length || sourceAges.some((age, index) => age !== String(valid.ages[index]))) throw failure('As idades consultadas não correspondem às crianças informadas.', 'ARTAX_PUBLIC_STAY_MISMATCH', 502);
  if (typeof html !== 'string' || html.length > 3_000_000) throw failure('A resposta do motor público não pôde ser validada.');
  const $ = load(html);
  $('script,style,template,noscript,[x-cloak],[hidden],[aria-hidden="true"]').remove();
  $('[style]').each((_, element) => { if (/display\s*:\s*none/i.test($(element).attr('style'))) $(element).remove(); });
  const pageText = folded($('body').text());
  if (/verifique.*(?:humano|pessoa)|captcha|access denied|acesso negado|faca login para continuar|sign in to continue/.test(pageText)) throw failure('O motor público solicitou uma verificação. Consulte a central de reservas.', 'ARTAX_PUBLIC_VERIFICATION_REQUIRED');
  if (!$('h1').toArray().some(element => folded($(element).text()) === folded(config.name))) throw failure('A propriedade exibida não corresponde à selecionada.', 'ARTAX_PUBLIC_SOURCE_MISMATCH', 502);
  if (normalize($('#dateStart').text()) !== brDate(valid.arrival) || normalize($('#dateEnd').text()) !== brDate(valid.departure)) throw failure('As datas exibidas no motor não correspondem à consulta.', 'ARTAX_PUBLIC_STAY_MISMATCH', 502);
  if (!/\bBRL\b/.test(normalize($('#CurrencyButton').text()))) throw failure('Não foi possível confirmar o preço em reais.', 'ARTAX_PUBLIC_CURRENCY_MISMATCH', 502);
  if (/nenhum quarto disponivel|nao encontramos acomodacoes/.test(pageText)) throw failure(`O motor da ${config.name} não retornou acomodação para essas datas e hóspedes. Confira o período e as idades das crianças.`, 'ARTAX_PUBLIC_NO_AVAILABILITY', 409);
  const headings = $('h2').map((_, element) => normalize($(element).text())).get();
  const summary = headings.filter(text => /^pre[cç]o para\s+\d+\s+di[aá]rias?/i.test(text));
  if (summary.length !== 1) throw failure('Não foi possível identificar o total da estadia no motor público.', 'ARTAX_PUBLIC_PRICE_MISSING', 502);
  const normalizedSummary = folded(summary[0]);
  const nights = Number(normalizedSummary.match(/^preco para\s+(\d+)\s+diarias?/)?.[1]);
  const adults = Number(normalizedSummary.match(/\b(\d+)\s+adultos?/)?.[1]);
  const childMatch = normalizedSummary.match(/\b(\d+)\s+criancas?/);
  const kids = childMatch ? Number(childMatch[1]) : 0;
  if (nights !== valid.nights || adults !== valid.adults || kids !== valid.kids) throw failure('O total exibido corresponde a outro período ou ocupação.', 'ARTAX_PUBLIC_STAY_MISMATCH', 502);
  const names = $('p.font-semibold.text-gray-800.text-base').filter((_, element) => normalize($(element).text()) === config.plan);
  if (names.length !== 1) throw failure('A tarifa da propriedade não foi identificada de forma única.', 'ARTAX_PUBLIC_PRICE_MISSING', 502);
  const row = names.first().closest('div.grid.grid-cols-1');
  const prices = row.find('span.text-xl.font-bold.text-gray-900').filter((_, element) => !$(element).closest('del,s').length);
  if (prices.length !== 1) throw failure('Não foi possível identificar uma tarifa única para a casa.', 'ARTAX_PUBLIC_PRICE_MISSING', 502);
  const price = normalize(prices.first().text()).match(/^R\$\s*((?:\d{1,3}(?:\.\d{3})+|\d+)),(\d{2})$/);
  const totalCents = price ? Number(price[1].replace(/\./g, '')) * 100 + Number(price[2]) : NaN;
  if (!Number.isSafeInteger(totalCents) || totalCents <= 0) throw failure('A tarifa pública não pôde ser validada em reais.', 'ARTAX_PUBLIC_PRICE_MISSING', 502);
  const selects = row.find('select').filter((_, select) => !$(select).is('[disabled]') && $(select).find('option[value="1"]:not([disabled])').length === 1);
  if (selects.length !== 1) throw failure('O motor não permite selecionar a casa para esse período.', 'ARTAX_PUBLIC_NO_AVAILABILITY', 409);
  return { ...valid, totalCents, nightlyCents: Math.round(totalCents / valid.nights), source: 'artax', sourceUrl: source.href,
    quotedAt: new Date(now).toISOString(), expiresAt: new Date(now + 5 * 60_000).toISOString(), sourceType: 'public', rateplanName: config.plan || null, notice: notice.replaceAll('Casa Elizabeth', config.name) };
}

/** Read-only public HTTP source: no PMS API credentials, booking actions or browser required. */
export function createArtaxSource({ propertyId = 'casa-elizabeth', fetchImpl = fetch, now = Date.now, cacheMs = 60_000, timeoutMs = 20_000, maxQueue = 6 } = {}) {
  const config = sourceFor(propertyId);
  const cache = new Map(), inFlight = new Map();
  let tail = Promise.resolve(), closed = false, lastError = null, lastQuotedAt = null;
  const controllers = new Set();
  async function getQuote(stay) {
    if (closed) throw failure('A fonte pública de preços foi encerrada.');
    const validated = validatedStay(stay, now(), config);
    const key = JSON.stringify([validated.arrival, validated.departure, validated.adults, validated.kids, validated.ages]);
    const cached = cache.get(key);
    if (cached && now() < cached.until) return structuredClone(cached.quote);
    if (inFlight.has(key)) return structuredClone(await inFlight.get(key));
    if (inFlight.size >= maxQueue) throw failure('Há muitas consultas em andamento. Tente novamente em instantes.', 'ARTAX_PUBLIC_BUSY', 429);
    const work = tail.catch(() => {}).then(async () => {
      if (closed) throw failure('A fonte pública de preços foi encerrada.');
      const controller = new AbortController();
      controllers.add(controller);
      const timer = setTimeout(() => controller.abort(), timeoutMs);
      timer.unref?.();
      try {
        const requestedUrl = artaxSearchUrl(validated);
        const response = await fetchImpl(requestedUrl, { signal: controller.signal, redirect: 'error', headers: { Accept: 'text/html', 'Accept-Language': 'pt-BR,pt;q=0.9' } });
        if (!response.ok || !/text\/html/i.test(response.headers.get('content-type') || '')) throw failure(`O motor público da ${config.name} não respondeu à consulta.`);
        const quote = parseArtaxPublicQuote(await response.text(), validated, { url: response.url || requestedUrl, now: now(), propertyId });
        lastError = null; lastQuotedAt = quote.quotedAt;
        cache.set(key, { until: now() + Math.max(0, Math.min(60_000, cacheMs)), quote });
        while (cache.size > 100) cache.delete(cache.keys().next().value);
        return quote;
      } catch (error) {
        const safe = error?.code?.startsWith('ARTAX_PUBLIC_') || error?.code === 'invalid_quote' ? error : failure(`Não foi possível consultar os preços da ${config.name}. Tente novamente ou solicite atendimento humano.`);
        lastError = safe.message;
        throw safe;
      } finally { clearTimeout(timer); controllers.delete(controller); }
    });
    inFlight.set(key, work);
    tail = work.catch(() => {});
    try { return structuredClone(await work); } finally { inFlight.delete(key); }
  }
  return { getQuote,
    getStatus() { return { propertyId: config.id, configured: !closed, status: closed ? 'closed' : lastError ? 'unavailable' : 'configured', source: 'artax', sourceType: 'public', label: `Motor público Artax · ${config.name}`, lastError, lastQuotedAt, pending: inFlight.size }; },
    async close() { closed = true; for (const controller of controllers) controller.abort(); await tail; cache.clear(); }
  };
}
