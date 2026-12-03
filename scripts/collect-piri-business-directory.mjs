import { readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { load } from 'cheerio';
import { normalizeBusiness } from '../src/nagabot/catalogue.js';

const records = [];
for (const section of ['comercio', 'turismo']) {
  const source = `https://piriservicos.com.br/${section}`;
  let html;
  if (process.argv.includes('--cached')) html = await readFile(new URL(`../output/research-lote3/piri-${section}.html`, import.meta.url), 'utf8');
  else { const response = await fetch(source, { signal: AbortSignal.timeout(18000), redirect: 'error' }); if (!response.ok) throw new Error('Fonte indisponível: ' + response.status); html = await response.text(); }
  if (Buffer.byteLength(html) > 2_000_000) throw new Error('Página maior que o limite da coleta.');
  const $ = load(html);
  for (const card of $('.company-card').toArray()) {
    const name = $(card).find('h3.card-name').text().trim(), subcategory = $(card).find('.card-subcategoria').text().replace(/\s+em Pirenópolis$/, '').trim();
    if (!name || name.length > 160) throw new Error('Nome inesperado; revise a estrutura da fonte.');
    const contact = $(card).find('a.contact-link[href^="https://wa.me/"]').first();
    const digits = (contact.attr('href') || '').match(/^https:\/\/wa\.me\/(\d{7,15})(?:\?|$)/)?.[1] || '';
    const category = section === 'turismo' ? /pousada|hospedagem|hotel/i.test(subcategory + name) ? 'hospedagem' : /confeitaria|sushi|hamburgueria|alimenta|restaurante/i.test(subcategory + name) ? 'gastronomia' : 'passeios' : /loca|funer|imobili|cerimonial|eventos|terr[ae]planagem|pneus|automotivo/i.test(subcategory + name) ? 'servicos' : 'compras';
    const id = 'pserv-' + createHash('sha256').update(name.toLowerCase()).digest('hex').slice(0, 20);
    records.push(normalizeBusiness({ id, name, category, summary: '', city: 'Pirenópolis', state: 'GO', phone: contact.text().trim(), whatsapp: digits ? '+' + digits : '', photos: [],
      sources: [{ url: source, title: 'Piri Serviços — listagem pública de empresas', checkedAt: '2026-12-02' }], verifiedAt: '', publicationStatus: 'draft', partner: false, bookingBenefit: false,
      tags: [subcategory.slice(0, 60), 'cadastro em diretório'].filter(Boolean), internalNotes: 'Empresa descoberta em diretório comercial. Confirmar endereço, canais e funcionamento. Os selos de parceria/avaliações do site de origem não representam vínculo ou avaliação da PirIA. Logotipos e links temporários de imagens não foram importados.' }, id));
  }
}
if (records.length < 20 || new Set(records.map(record => record.id)).size !== records.length) throw new Error('Volume ou identidade inesperados na fonte.');
await writeFile(new URL('../data/pirenopolis/piriservicos-candidates.json', import.meta.url), JSON.stringify(records, null, 2) + '\n');
console.log(JSON.stringify({ records: records.length, published: 0, importedRatings: 0, importedImages: 0, externalRequests: process.argv.includes('--cached') ? 0 : 2 }));
