import { load } from 'cheerio';
import { writeFile } from 'node:fs/promises';

// A single official municipal directory, collected explicitly. No Maps API,
// credentials, booking/Artax requests, or repeated background crawling.
const source = 'https://pirenopolis.go.gov.br/hospedagem/';
const checkedAt = '2026-12-02';
const response = await fetch(source, { signal: AbortSignal.timeout(18000), redirect: 'error' });
if (!response.ok) throw new Error('A listagem municipal não respondeu: ' + response.status);
const html = await response.text();
if (Buffer.byteLength(html) > 3_000_000) throw new Error('Página maior que o limite da coleta.');
const $ = load(html), table = $('table').filter((_, table) => $(table).find('th').first().text().trim() === 'LOCAL').first();
if (!table.length) throw new Error('O formato da listagem mudou; revise o coletor antes de continuar.');
const tidy = value => value.replace(/\s+/g, ' ').trim();
const slug = value => value.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const records = table.find('tr').toArray().flatMap(row => {
  const cells = $(row).find('td').toArray().map(cell => tidy($(cell).text()));
  if (cells.length !== 3 || !cells[0]) return [];
  const [name, address, phone] = cells;
  return [{ id: 'diretorio-' + slug(name).slice(0, 112), name, category: 'hospedagem', summary: '', address, city: 'Pirenópolis', state: 'GO', phone,
    photos: [], sources: [{ url: source, title: 'Prefeitura de Pirenópolis — listagem de hospedagens', checkedAt }], verifiedAt: '', publicationStatus: 'draft', partner: false, bookingBenefit: false, tags: ['listagem municipal'],
    internalNotes: 'Candidato da listagem municipal. Conferir situação atual, canais oficiais, Maps, briefing e fotos antes de publicar. A consulta ao diretório não confirma funcionamento atual.' }];
});
if (records.length < 150 || new Set(records.map(record => record.id)).size !== records.length) throw new Error('Volume ou identificadores inesperados: revise a fonte.');
await writeFile(new URL('../data/pirenopolis/directory-candidates.json', import.meta.url), JSON.stringify(records, null, 2) + '\n');
console.log(JSON.stringify({ source, records: records.length, publicationStatus: 'draft', externalRequests: 1 }));
