import { load } from 'cheerio';
import { writeFile } from 'node:fs/promises';

const source = 'https://turismo.pirenopolis.go.gov.br/guia-de-viagem/';
const checkedAt = '2026-12-02';
const response = await fetch(source, { signal: AbortSignal.timeout(18000), redirect: 'error' });
if (!response.ok) throw new Error('Guia municipal indisponível: ' + response.status);
const html = await response.text(); if (Buffer.byteLength(html) > 3_000_000) throw new Error('Guia maior que o limite.');
const $ = load(html), tidy = value => value.replace(/\s+/g, ' ').trim();
const slug = value => value.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const draft = (name, category, idPrefix) => ({ id: idPrefix + slug(name).slice(0, 112), name, category, summary: '', city: 'Pirenópolis', state: 'GO', photos: [],
  sources: [{ url: source, title: 'Turismo de Pirenópolis — guia oficial de viagem', checkedAt }], verifiedAt: '', publicationStatus: 'draft', partner: false, bookingBenefit: false, tags: ['listagem municipal'],
  internalNotes: 'Candidato do guia municipal. Conferir situação atual, canais oficiais, briefing e fotos antes de publicar. Sem confirmação presencial ou telefônica.' });

const foodSection = $('#alimentacao').closest('section');
const foodBlocks = foodSection.find('.elementor-widget-container').filter((_, item) => $(item).children('p').text().includes('Endereço'));
if (!foodBlocks.length || !foodSection.find('h2').text().includes('Alimentação')) throw new Error('O formato da seção Alimentação mudou.');
let pending = ''; const food = [];
const foodType = /^(?:à\s*a?\s*la\s*carte|buffet|cafeteria|bar\/|cervejaria\/|churrascaria\/|massas\/|pizzaria\/)/i;
for (const paragraph of foodBlocks.toArray().flatMap(block => $(block).children('p').toArray())) {
  const clone = $(paragraph).clone(); clone.find('br').replaceWith('\n');
  const lines = clone.text().split('\n').map(tidy).filter(Boolean), first = lines[0] || '';
  const combined = lines.join('\n').replace(/E\s*n\s*d\s*e\s*r\s*e\s*ç\s*o\s*:/gi, 'Endereço:');
  if (!/Endereço\s*:/i.test(combined)) {
    const addressWithoutLabel = lines.find(line => /^(?:Rua|R\.)\s/i.test(line));
    if (addressWithoutLabel && (pending || first && !foodType.test(first) && first !== addressWithoutLabel)) { const name = first !== addressWithoutLabel && !foodType.test(first) ? first : pending; food.push({ ...draft(name, 'gastronomia', 'guia-'), address: addressWithoutLabel, phone: combined.match(/Telefone\s*:?\s*([^\n]+)/i)?.[1]?.trim() || '' }); pending = ''; }
    else if (first && !foodType.test(first) && !/^(?:telefone|menu)\b/i.test(first)) pending = first;
    continue;
  }
  if (!foodType.test(first) && !/^Endereço\s*:/i.test(first)) pending = first;
  if (!pending) throw new Error('Restaurante sem nome no diretório; revise o coletor.');
  const address = combined.match(/Endereço\s*:\s*([^\n]+)/i)?.[1]?.split(/Telefone\s*:/i)[0].trim() || '';
  const phone = combined.match(/Telefone\s*:?\s*([^\n]+)/i)?.[1]?.trim() || '';
  food.push({ ...draft(pending, 'gastronomia', 'guia-'), address, phone }); pending = '';
}

const sights = $('a[href]').toArray().flatMap(anchor => {
  const mapsUrl = $(anchor).attr('href'); if (!/^https:\/\/(?:goo\.gl\/maps\/|g\.page\/|maps\.app\.goo\.gl\/)/.test(mapsUrl)) return [];
  const block = $(anchor).parent(), heading = block.prevAll('h4').first(), name = tidy(heading.text()); if (!name) return [];
  const text = heading.nextUntil('h4,h3').text();
  const phone = tidy(text.match(/Contato:\s*([\d ()+/-]{8,60})/)?.[1] || '');
  const group = tidy(heading.prevAll('h3').first().text());
  return [{ ...draft(name, 'passeios', 'mapa-'), mapsUrl, phone, tags: ['listagem municipal', /IGREJAS|MUSEUS/.test(group) ? 'cultura' : 'natureza'] }];
});
const records = [...food, ...sights];
if (food.length < 60 || sights.length < 20 || new Set(records.map(record => record.id)).size !== records.length) throw new Error('Volume inesperado ou nomes duplicados; revise a fonte.');
await writeFile(new URL('../data/pirenopolis/guide-candidates.json', import.meta.url), JSON.stringify(records, null, 2) + '\n');
console.log(JSON.stringify({ source, gastronomy: food.length, maps: sights.length, records: records.length, externalRequests: 1 }));
