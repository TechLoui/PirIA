import { readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { load } from 'cheerio';

const endpoint = 'https://piri.com.br/wp-json/wp/v2/estabelecimento';
const source = 'https://piri.com.br/melhor-de-piri/';
const fields = 'id,link,title,modified,featured_media,_links,_embedded.wp:featuredmedia.source_url,_embedded.wp:featuredmedia.title';
const pageUrl = page => endpoint + '?' + new URLSearchParams({ per_page: '100', page: String(page), context: 'view', _fields: fields, _embed: 'wp:featuredmedia' });
const decode = text => load('<p>' + text + '</p>')('p').text().trim();
async function getPage(page) {
  const response = await fetch(pageUrl(page), { signal: AbortSignal.timeout(25000), redirect: 'error' });
  if (!response.ok) throw new Error('Índice público indisponível: ' + response.status);
  const text = await response.text(); if (Buffer.byteLength(text) > 6_000_000) throw new Error('Resposta maior que o limite de coleta.');
  return { records: JSON.parse(text), total: Number(response.headers.get('x-wp-total')), pages: Number(response.headers.get('x-wp-totalpages')) };
}
const first = await getPage(1);
if (!Number.isInteger(first.pages) || first.pages < 1 || first.pages > 10 || first.total > 1000) throw new Error('Volume do índice mudou; revisar antes de continuar.');
const items = [...first.records];
for (let page = 2; page <= first.pages; page += 2) {
  const batch = await Promise.allSettled([page, page + 1].filter(page => page <= first.pages).map(getPage));
  for (const result of batch) { if (result.status !== 'fulfilled') throw result.reason; items.push(...result.value.records); }
}
if (items.length !== first.total || new Set(items.map(item => item.id)).size !== items.length) throw new Error('Índice incompleto ou repetido.');
let points = [];
try { points = JSON.parse(await readFile(new URL('../output/research-lote3/portal-map-data.json', import.meta.url), 'utf8')).p; } catch (error) { if (error.code !== 'ENOENT') throw error; }
const byUrl = new Map(points.map(point => [point[8], point]));
const records = items.map(item => {
  const point = byUrl.get(item.link);
  const photo = item._embedded?.['wp:featuredmedia']?.[0];
  let editorialImage = null;
  try { const url = new URL(photo?.source_url); if (url.protocol === 'https:' && !/token|signature|credential|x-amz/i.test(url.search)) editorialImage = { url: url.href, sourceUrl: item.link, attribution: 'Portal Piri — referência editorial a conferir', reviewStatus: 'pending', displayAllowed: false }; } catch {}
  return { id: 'piri-' + createHash('sha256').update(item.link).digest('hex').slice(0, 16), sourceRecordId: item.id, sourceUrl: item.link, sourceTitle: decode(item.title?.rendered || ''), sourceCategory: point?.[3] || '',
    proposedLocation: point ? { latitude: point[0], longitude: point[1] } : null, editorialImage,
    status: 'needs_identity_review', checkedAt: '2026-12-02' };
});
await writeFile(new URL('../data/pirenopolis/descobertas-portal-piri.json', import.meta.url), JSON.stringify({ source, endpoint, completePublishedIndex: true, records,
  notes: 'Índice público completo na data da coleta; não é cobertura completa da cidade. Títulos editoriais não viram nomes de empresas automaticamente. Fotografias editoriais ficam separadas das fotos oficiais das fichas; não houve cópia de resenhas, notas, credenciais ou arquivos de imagem.' }, null, 2) + '\n');
console.log(JSON.stringify({ pages: first.pages, discoveredPages: records.length, editorialImageReferences: records.filter(record => record.editorialImage).length, canonicalAutoWrites: 0, downloadedImages: 0 }));
