import test from 'node:test';
import assert from 'node:assert/strict';
import { createArtaxSource, parseArtaxPublicQuote, artaxSearchUrl } from '../src/reservapiri/artax-public.js';

const timestamp = Date.parse('2026-12-01T15:00:00Z');
const stay = { roomId: 'casa-inteira', arrival: '2026-12-17', departure: '2026-12-20', adults: 2, kids: 0 };
const markup = ({ price = 'R$ 3.328,00', header = 'Preço para 3 diárias (2 Adultos)', arrival = '17/12/2026', departure = '20/12/2026', currency = 'R$ BRL', disabled = '', option = '<option value="1">1</option>', extra = '' } = {}) => `<!doctype html><html><body>
  <button id="CurrencyButton">${currency}</button><span id="dateStart">${arrival}</span><span id="dateEnd">${departure}</span>
  <h1>Casa Elizabeth</h1><h2>${header}</h2>
  <div class="grid grid-cols-1 md:grid-cols-12"><div><p class="font-semibold text-gray-800 text-base">Casa da Matriz</p><p>Cancelamento Gratuito | Confirmação Imediata!</p></div>
    <div><span class="text-xl font-bold text-gray-900">${price}</span>
      <div x-cloak><span class="text-xl font-bold text-gray-900">R$ 4.500,00</span><p>Comparador OTA</p></div></div>
    <div><select ${disabled}><option value="0">0</option>${option}</select></div>
  </div>${extra}</body></html>`;
const parse = (html = markup(), options = {}) => parseArtaxPublicQuote(html, stay, { now: timestamp, ...options });
const response = html => new Response(html, { status: 200, headers: { 'Content-Type': 'text/html; charset=utf-8' } });

test('Artax público lê total do plano Casa da Matriz e ignora comparação OTA escondida', () => {
  const quote = parse();
  assert.equal(quote.source, 'artax');
  assert.equal(quote.totalCents, 332800);
  assert.equal(quote.nightlyCents, 110933);
  assert.equal(quote.nights, 3);
  assert.equal(quote.rateplanName, 'Casa da Matriz');
  assert.equal(quote.arrival, stay.arrival);
  assert.equal(Date.parse(quote.expiresAt) - Date.parse(quote.quotedAt), 300000);
  assert.match(quote.notice, /checkout direto Agente Zanotto/);
  const url = new URL(quote.sourceUrl);
  assert.equal(url.hostname, 'casa-elizabeth.artaxnet.com');
  assert.equal(url.searchParams.get('adults'), '2');
});

test('Artax público rejeita origem, propriedade, parâmetros ou datas exibidas divergentes', () => {
  for (const url of [artaxSearchUrl(stay).replace('casa-elizabeth.artaxnet.com', 'outra.artaxnet.com'), artaxSearchUrl(stay).replace('adults=2', 'adults=3'), artaxSearchUrl(stay).replace('/search?', '/?')]) assert.throws(() => parse(markup(), { url }), { status: 502 });
  assert.throws(() => parse(markup({ arrival: '18/12/2026' })), { code: 'ARTAX_PUBLIC_STAY_MISMATCH' });
  assert.throws(() => parse(markup({ departure: '21/12/2026' })), { code: 'ARTAX_PUBLIC_STAY_MISMATCH' });
  assert.throws(() => parse(markup().replace('<h1>Casa Elizabeth</h1>', '<h1>Casa da Matriz</h1>')), { code: 'ARTAX_PUBLIC_SOURCE_MISMATCH' });
});

test('Artax público exige resumo de noites e ocupação e moeda BRL correspondentes', () => {
  assert.throws(() => parse(markup({ header: 'Preço para 2 diárias (2 Adultos)' })), { code: 'ARTAX_PUBLIC_STAY_MISMATCH' });
  assert.throws(() => parse(markup({ header: 'Preço para 3 diárias (3 Adultos)' })), { code: 'ARTAX_PUBLIC_STAY_MISMATCH' });
  assert.throws(() => parse(markup({ header: 'Preço para 3 diárias (2 Adultos, 1 Criança)' })), { code: 'ARTAX_PUBLIC_STAY_MISMATCH' });
  assert.throws(() => parse(markup({ currency: '$ USD' })), { code: 'ARTAX_PUBLIC_CURRENCY_MISMATCH' });
});

test('Artax público inclui ages[] de cada criança e valida idade e ocupação correspondentes', () => {
  const withChild = { ...stay, kids: 1, ages: [7] };
  const quote = parseArtaxPublicQuote(markup({ header: 'Preço para 3 diárias (2 Adultos, 1 Criança)' }), withChild, { now: timestamp });
  assert.deepEqual(quote.ages, [7]);
  assert.deepEqual(new URL(quote.sourceUrl).searchParams.getAll('ages[]'), ['7']);
  assert.equal(quote.totalCents, 332800);
  assert.throws(() => parseArtaxPublicQuote(markup({ header: 'Preço para 3 diárias (2 Adultos, 1 Criança)' }), withChild, { now: timestamp, url: artaxSearchUrl({ ...withChild, ages: [8] }) }), { code: 'ARTAX_PUBLIC_STAY_MISMATCH' });
  for (const ages of [undefined, [], [18], [-1], [7.5], ['7'], [7, 8]]) assert.throws(() => parseArtaxPublicQuote(markup(), { ...withChild, ages }, { now: timestamp }), { code: 'ARTAX_PUBLIC_CHILD_AGES_REQUIRED' });
  const twoChildren = { ...stay, kids: 2, ages: [0, 17] };
  assert.deepEqual(new URL(artaxSearchUrl(twoChildren)).searchParams.getAll('ages[]'), ['0', '17']);
});

test('Artax público não compartilha cache entre idades de crianças diferentes', async () => {
  let calls = 0;
  const source = createArtaxSource({ now: () => timestamp, fetchImpl: async () => { calls++; return response(markup({ header: 'Preço para 3 diárias (2 Adultos, 1 Criança)' })); } });
  try {
    await source.getQuote({ ...stay, kids: 1, ages: [7] });
    await source.getQuote({ ...stay, kids: 1, ages: [8] });
    await source.getQuote({ ...stay, kids: 1, ages: [7] });
    assert.equal(calls, 2);
    await assert.rejects(source.getQuote({ ...stay, kids: 1 }), { code: 'ARTAX_PUBLIC_CHILD_AGES_REQUIRED' });
    assert.equal(calls, 2, 'Missing ages must fail before fetching any tariff');
  } finally { await source.close(); }
});

test('Artax público exige seleção da casa disponível e não usa valores sem centavos', () => {
  assert.throws(() => parse(markup({ disabled: 'disabled' })), { code: 'ARTAX_PUBLIC_NO_AVAILABILITY' });
  assert.throws(() => parse(markup({ option: '<option value="1" disabled>1</option>' })), { code: 'ARTAX_PUBLIC_NO_AVAILABILITY' });
  assert.throws(() => parse(markup({ option: '' })), { code: 'ARTAX_PUBLIC_NO_AVAILABILITY' });
  for (const price of ['R$ 0,00', 'R$ 3.328', '$ 3.328,00', 'R$ 3.328,001', 'R$ 3.328,00 por diária']) assert.throws(() => parse(markup({ price })), { code: 'ARTAX_PUBLIC_PRICE_MISSING' });
});

test('Artax público falha seguro em indisponibilidade ou verificação e nunca usa tarifa antiga', () => {
  assert.throws(() => parse(markup({ extra: '<p>Nenhum quarto disponível</p>' })), { code: 'ARTAX_PUBLIC_NO_AVAILABILITY' });
  assert.throws(() => parse(markup({ extra: '<p>Verifique se você é humano</p>' })), { code: 'ARTAX_PUBLIC_VERIFICATION_REQUIRED' });
  assert.throws(() => parse(markup().replace('Casa da Matriz', 'Outro Plano')), { code: 'ARTAX_PUBLIC_PRICE_MISSING' });
  assert.throws(() => parse(markup().replace('Preço para 3 diárias (2 Adultos)', '')), { code: 'ARTAX_PUBLIC_PRICE_MISSING' });
});

test('Artax público deduplica solicitações iguais e preserva cache por no máximo 60 segundos', async () => {
  let time = timestamp, calls = 0;
  const source = createArtaxSource({ now: () => time, cacheMs: 999999, fetchImpl: async (url, options) => {
    calls++;
    assert.equal(options.redirect, 'error');
    assert.ok(options.signal instanceof AbortSignal);
    assert.equal(new URL(url).hostname, 'casa-elizabeth.artaxnet.com');
    return response(markup());
  } });
  try {
    const quotes = await Promise.all([source.getQuote(stay), source.getQuote(stay), source.getQuote(stay)]);
    assert.equal(calls, 1);
    quotes[0].totalCents = 1;
    assert.equal(quotes[1].totalCents, 332800);
    assert.equal((await source.getQuote(stay)).totalCents, 332800);
    assert.equal(calls, 1);
    time += 60001;
    await source.getQuote(stay);
    assert.equal(calls, 2);
    assert.equal(source.getStatus().lastError, null);
  } finally { await source.close(); }
});

test('Artax público valida datas e capacidade antes de qualquer requisição', async () => {
  let calls = 0;
  const source = createArtaxSource({ now: () => timestamp, fetchImpl: async () => { calls++; return response(markup()); } });
  try {
    await assert.rejects(source.getQuote({ ...stay, adults: 10 }), { status: 422 });
    await assert.rejects(source.getQuote({ ...stay, arrival: '2026-02-30' }), { status: 422 });
    assert.equal(calls, 0);
  } finally { await source.close(); }
});

test('Jardim Piri público preserva propriedade e total sem inventar nome de tarifa', async () => {
  const gardenStay = { ...stay, propertyId: 'casa-jardim-piri' };
  const gardenMarkup = markup({ price: 'R$ 2.770,00' }).replaceAll('Casa Elizabeth', 'Casa Jardim Piri').replace('>Casa da Matriz</p>', '></p>');
  const quote = parseArtaxPublicQuote(gardenMarkup, gardenStay, { now: timestamp });
  assert.equal(quote.propertyId, 'casa-jardim-piri'); assert.equal(quote.totalCents, 277000); assert.equal(quote.rateplanName, null);
  assert.equal(new URL(quote.sourceUrl).origin, 'https://casa-jardim-piri.artaxnet.com');
  assert.ok(!quote.roomName.includes('Elizabeth')); assert.equal(quote.sourceType, 'public');
  assert.throws(() => parseArtaxPublicQuote(markup(), gardenStay, { now: timestamp }), { code: 'ARTAX_PUBLIC_SOURCE_MISMATCH' });
});

test('público não descarta pets silenciosamente da cotação', async () => {
  let calls = 0;
  const source = createArtaxSource({ propertyId: 'casa-jardim-piri', now: () => timestamp, fetchImpl: async () => { calls++; return response(markup()); } });
  await assert.rejects(source.getQuote({ ...stay, propertyId: 'casa-jardim-piri', pets: 1 }), { code: 'ARTAX_PUBLIC_PETS_REVIEW_REQUIRED' }); assert.equal(calls, 0);
});

test('Artax público serializa consultas e limita fila sem abrir navegação concorrente', async () => {
  let release;
  const held = new Promise(resolve => { release = resolve; });
  let calls = 0, active = 0, maximum = 0;
  const source = createArtaxSource({ now: () => timestamp, maxQueue: 2, fetchImpl: async () => {
    calls++; active++; maximum = Math.max(maximum, active);
    if (calls === 1) await held;
    active--;
    return response(markup());
  } });
  const first = source.getQuote(stay);
  const next = source.getQuote({ ...stay, arrival: '2026-12-18', departure: '2026-12-21' });
  const rejectNext = assert.rejects(next, { code: 'ARTAX_PUBLIC_STAY_MISMATCH' });
  await assert.rejects(source.getQuote({ ...stay, arrival: '2026-12-19', departure: '2026-12-22' }), { code: 'ARTAX_PUBLIC_BUSY' });
  release();
  await first;
  await rejectNext;
  assert.equal(maximum, 1);
  await source.close();
});

test('Artax público não retorna cache expirado em erro e encerra a fonte', async () => {
  let broken = false, time = timestamp;
  const source = createArtaxSource({ now: () => time, fetchImpl: async () => {
    if (broken) throw new Error('private network internal details');
    return response(markup());
  } });
  await source.getQuote(stay);
  broken = true; time += 60001;
  await assert.rejects(source.getQuote(stay), error => error.code === 'ARTAX_PUBLIC_UNAVAILABLE' && !error.message.includes('private'));
  assert.equal(source.getStatus().status, 'unavailable');
  await source.close();
  assert.equal(source.getStatus().status, 'closed');
  await assert.rejects(source.getQuote(stay), { code: 'ARTAX_PUBLIC_UNAVAILABLE' });
});
