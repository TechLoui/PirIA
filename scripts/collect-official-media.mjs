import { load } from 'cheerio';
import { readFile, writeFile } from 'node:fs/promises';

const dir = new URL('../data/pirenopolis/', import.meta.url);
const inputs = ['hospedagem.json', 'gastronomia-passeios.json'];
const businesses = (await Promise.all(inputs.map(async path => JSON.parse(await readFile(new URL(path, dir), 'utf8'))))).flat();
const enrichments = [], failures = [];
const absolute = (value, base) => { try { const url = new URL(value, base); return url.protocol === 'https:' && !url.username && !url.password ? url.href : null; } catch { return null; } };
const mapUrl = value => { try { const url = new URL(value); return (['maps.app.goo.gl', 'maps.google.com'].includes(url.hostname) || ['google.com', 'www.google.com', 'goo.gl'].includes(url.hostname) && url.pathname.startsWith('/maps')) && url.protocol === 'https:' ? url.href : null; } catch { return null; } };
for (const business of businesses.filter(b => b.website)) {
  try {
    const response = await fetch(business.website, { signal: AbortSignal.timeout(12000), redirect: 'follow' });
    if (!response.ok || !response.headers.get('content-type')?.includes('text/html')) throw new Error('HTTP ' + response.status);
    if (new URL(response.url).hostname.replace(/^www\./, '') !== new URL(business.website).hostname.replace(/^www\./, '')) throw new Error('Redirecionamento para outro domínio: conferir manualmente.');
    const html = await response.text(); if (Buffer.byteLength(html) > 3_000_000) throw new Error('Página maior que o limite.');
    const $ = load(html);
    const mapsUrl = $('a[href]').toArray().map(a => mapUrl(absolute($(a).attr('href'), response.url))).find(Boolean);
    const candidates = [
      { value: $('meta[property="og:image"]').attr('content'), alt: 'Imagem de apresentação de ' + business.name },
      ...$('main img, .gallery img, .elementor img, .galeria img, img[alt]').toArray().map(img => ({ value: $(img).attr('data-src') || $(img).attr('src'), alt: ($(img).attr('alt') || '').trim() }))
    ];
    const seen = new Set();
    const photos = candidates.flatMap(candidate => {
      const url = absolute(candidate.value, response.url);
      if (!url || seen.has(url) || !/\.(?:webp|jpe?g|png)(?:$|\?)/i.test(url) || /logo|favicon|sprite|badge|whatsapp|facebook|instagram|icon|avatar|pagamento|cartao|selo|placeholder/i.test(url + ' ' + candidate.alt)) return [];
      seen.add(url);
      return [{ url, caption: (candidate.alt || 'Foto de ' + business.name).slice(0, 240), sourceUrl: business.website, attribution: business.name + ' · site oficial', reviewStatus: 'pending', displayAllowed: false, provider: 'official_website' }];
    }).slice(0, 3);
    enrichments.push({ id: business.id, ...(mapsUrl ? { mapsUrl } : {}), photos });
  } catch (error) { failures.push({ id: business.id, reason: error.message }); }
}
await writeFile(new URL('enrichment-lote1.json', dir), JSON.stringify(enrichments, null, 2) + '\n');
console.log(JSON.stringify({ businesses: enrichments.length, photos: enrichments.reduce((sum, b) => sum + b.photos.length, 0), maps: enrichments.filter(b => b.mapsUrl).length, failures }));
