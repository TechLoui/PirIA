import test from 'node:test';
import assert from 'node:assert/strict';
import { AIRBNB_LISTING_ID, AIRBNB_LISTING_URL, parseAirbnbPublicPage, createAirbnbSource } from '../src/reservapiri/airbnb.js';

const photo = `https://a0.muscache.com/im/pictures/hosting/Hosting-${AIRBNB_LISTING_ID}/original/photo.jpeg`;
const schema = { '@context': 'https://schema.org', '@type': 'VacationRental', identifier: Buffer.from(`DemandStayListing:${AIRBNB_LISTING_ID}`).toString('base64'), name: 'Casa Elizabeth: piscina, 3 suítes e área gourmet', image: [photo] };
const html = (object = schema, extra = '') => `<html><head><meta property="og:image" content="${photo}?im_w=720&amp;quality=70"><script type="application/ld+json">${JSON.stringify(object)}</script>${extra}</head><body><h1>Casa Elizabeth: piscina, 3 suítes e área gourmet</h1></body></html>`;
const response = body => new Response(body, { status: 200, headers: { 'content-type': 'text/html' } });

test('fonte pública extrai fotos JSON-LD da propriedade e deduplica og:image', () => {
  const result = parseAirbnbPublicPage(html());
  assert.equal(result.listingId, AIRBNB_LISTING_ID);
  assert.equal(result.title, schema.name);
  assert.deepEqual(result.photos, [photo]);
  assert.equal(result.usage, 'photos_only');
  assert.equal(result.quote, undefined);
});

test('nunca considera teaser, preço por noite, Offer ou display total como cotação verificada', () => {
  const result = parseAirbnbPublicPage(html({ ...schema, offers: { '@type': 'Offer', price: '900', priceCurrency: 'BRL' }, priceRange: 'R$ 900 por noite' }, '<script type="application/json">{"structuredDisplayPrice":{"price":"R$ 1800","qualifier":"total"}}</script>'));
  assert.equal(result.quote, undefined);
  assert.equal(result.price, undefined);
});

test('descarta imagens externas, protocolo inseguro e fotos de outros anúncios', () => {
  const result = parseAirbnbPublicPage(html({ ...schema, image: [photo, 'https://evil.test/photo.jpeg', photo.replace('https:', 'http:'), photo.replace(AIRBNB_LISTING_ID, '12345')] }));
  assert.deepEqual(result.photos, [photo]);
});

test('rejeita anúncio com identificador diferente e página de desafio sem metadados', () => {
  assert.throws(() => parseAirbnbPublicPage(html({ ...schema, identifier: Buffer.from('DemandStayListing:12345').toString('base64') })), { status: 503, code: 'AIRBNB_LISTING_MISMATCH' });
  assert.throws(() => parseAirbnbPublicPage('<html><title>Verify you are human</title></html>'), { status: 503 });
});

test('fonte usa somente URL pública fixa, sem cookies nem redirecionamentos', async () => {
  const requests = [];
  const source = createAirbnbSource({ fetchImpl: async (url, options) => { requests.push({ url, options }); return response(html()); } });
  await source.getListing('https://evil.test');
  assert.equal(requests[0].url, AIRBNB_LISTING_URL);
  assert.equal(requests[0].options.redirect, 'error');
  assert.equal(requests[0].options.headers.Cookie, undefined);
  assert.equal(source.getQuote, undefined);
});

test('cache breve deduplica consulta concorrente e expira', async () => {
  let clock = 1000, requests = 0;
  const source = createAirbnbSource({ now: () => clock, cacheTtlMs: 30000, fetchImpl: async () => { requests++; return response(html()); } });
  const [first, second] = await Promise.all([source.getListing(), source.getListing()]);
  assert.equal(requests, 1);
  first.photos.push('mutated');
  assert.deepEqual(second.photos, [photo]);
  await source.getListing();
  assert.equal(requests, 1);
  clock += 30001;
  await source.getListing();
  assert.equal(requests, 2);
});

test('erros de rede e restrição de acesso retornam 503 sem bypass', async () => {
  const denied = createAirbnbSource({ fetchImpl: async () => new Response('Access denied', { status: 403 }) });
  await assert.rejects(denied.getListing(), { status: 503, code: 'AIRBNB_ACCESS_UNAVAILABLE' });
  const offline = createAirbnbSource({ fetchImpl: async () => { throw new Error('offline'); } });
  await assert.rejects(offline.getListing(), { status: 503, code: 'AIRBNB_SOURCE_UNAVAILABLE' });
});

test('resposta enorme é rejeitada antes do parser', async () => {
  const source = createAirbnbSource({ fetchImpl: async () => new Response('ignored', { headers: { 'content-type': 'text/html', 'content-length': String(4 * 1024 * 1024) } }) });
  await assert.rejects(source.getListing(), { status: 503, code: 'AIRBNB_INVALID_PAGE' });
});
