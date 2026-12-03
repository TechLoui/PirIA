import { readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { normalizeBusiness } from '../src/nagabot/catalogue.js';

const endpoint = 'https://goias.cc/api/locais/?cidade=pirenopolis';
const checkedAt = '2026-12-02';
let data;
if (process.argv.includes('--cached')) data = JSON.parse(await readFile(new URL('../output/research-lote3/goias-map-data.json', import.meta.url), 'utf8'));
else {
  const response = await fetch(endpoint, { signal: AbortSignal.timeout(18000), redirect: 'error' });
  if (!response.ok) throw new Error('Fonte cartográfica indisponível: ' + response.status);
  const text = await response.text(); if (Buffer.byteLength(text) > 5_000_000) throw new Error('Fonte maior que o limite.');
  data = JSON.parse(text);
}
if (data.city !== 'pirenopolis' || data.truncated || !Array.isArray(data.features) || data.total !== data.features.length || data.features.length < 800 || data.features.length > 3000) throw new Error('Cidade, volume ou paginação inesperados; revise a fonte.');
const groups = {
  hospedagem: ['hoteis', 'pousadas', 'hostels', 'pensoes-e-hospedarias'],
  gastronomia: ['restaurantes', 'cafeterias', 'bares', 'lanches', 'sorveterias', 'pizzarias', 'acai-e-sucos', 'confeitarias', 'padarias', 'hamburguerias', 'buffets'],
  compras: ['joalherias-e-relojoarias', 'distribuidoras-de-bebidas', 'lojas', 'agropecuarias', 'cosmeticos-e-perfumarias', 'lojas-de-roupas', 'moda-infantil', 'supermercados', 'livrarias', 'floriculturas', 'acougues', 'ferragens-e-ferramentas', 'oticas', 'eletrodomesticos', 'emporios-e-produtos-naturais', 'moveis-e-decoracao', 'calcados', 'lingerie-e-moda-intima', 'autopecas', 'moveis-planejados', 'colchoes', 'materiais-de-construcao', 'bicicletarias', 'lojas-de-veiculos', 'viveiros-e-mudas'],
  passeios: ['cultura', 'parques', 'pracas'],
};
const records = [], origins = [], rejected = [];
for (const feature of data.features) {
  const p = feature.properties;
  if (!p || typeof p.id !== 'string' || typeof p.name !== 'string' || p.name.trim().length < 2) { rejected.push({ reason: 'Identidade ausente' }); continue; }
  const id = 'geo-' + createHash('sha256').update(p.id).digest('hex').slice(0, 20);
  const category = Object.entries(groups).find(([, slugs]) => slugs.includes(p.category_slug))?.[0] || 'servicos';
  const name = p.name.trim().slice(0, 160);
  const license = p.source_license || data.source?.license || 'Licença não informada';
  const attribution = p.source_attribution || data.source?.attribution || 'goiás.cc';
  const phone = typeof p.phone === 'string' && /^\+?[\d ()/;.,-]{6,60}$/.test(p.phone) ? p.phone : '';
  const business = normalizeBusiness({ id, name, category, summary: '', address: typeof p.address === 'string' ? p.address.slice(0, 400) : '', phone,
    city: 'Pirenópolis', state: 'GO', website: '', instagram: '', mapsUrl: '', location: null, photos: [],
    sources: [{ url: endpoint, title: 'goiás.cc — catálogo cartográfico de Pirenópolis', checkedAt },
      ...(typeof p.source_url === 'string' && p.source_url.startsWith('https://') ? [{ url: p.source_url, title: `${attribution} · ${license}`.slice(0, 200), checkedAt }] : [])],
    verifiedAt: '', publicationStatus: 'draft', partner: false, bookingBenefit: false,
    tags: [p.category_name?.slice(0, 60), 'origem cartográfica', 'revisão pendente'].filter(Boolean),
    internalNotes: `Candidato cartográfico sem conferência individual. Confirmar categoria, contato e funcionamento. Site e ponto propostos pelo diretório não foram tratados como canais oficiais ou coordenadas verificadas. Fonte original: ${p.id}. Licença: ${license}. Crédito: ${attribution}.` }, id);
  records.push(business);
  origins.push({ id, sourceRecordId: p.id, name: p.name, proposedCategory: p.category_name, sourceUrl: p.source_url, license, attribution,
    address: p.address || '', phone: p.phone || '', proposedWebsite: p.website || '', proposedLocation: feature.geometry?.coordinates?.length === 2 ? { latitude: feature.geometry.coordinates[1], longitude: feature.geometry.coordinates[0] } : null });
}
if (new Set(records.map(record => record.id)).size !== records.length) throw new Error('Identificadores repetidos na fonte.');
const dir = new URL('../data/pirenopolis/', import.meta.url);
await writeFile(new URL('cartografia-candidates.json', dir), JSON.stringify(records, null, 2) + '\n');
await writeFile(new URL('cartografia-origens.json', dir), JSON.stringify({ source: endpoint, sourceCredits: 'https://goias.cc/creditos/', checkedAt, snapshot: data.source, records: origins, rejected }, null, 2) + '\n');
console.log(JSON.stringify({ collected: records.length, rejected: rejected.length, published: 0, confirmedCoordinatesAdded: 0, externalRequests: process.argv.includes('--cached') ? 0 : 1 }));
