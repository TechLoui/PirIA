import { readFile, writeFile } from 'node:fs/promises';
import { assembleCatalogue } from '../src/nagabot/catalogue-import.js';

const dir = new URL('../data/pirenopolis/', import.meta.url);
const json = async name => JSON.parse(await readFile(new URL(name, dir), 'utf8'));
const sources = ['hospedagem.json', 'gastronomia-passeios.json', 'hospedagem-lote2.json', 'comercio-gastronomia-lote2.json', 'compras-lote3.json', 'servicos-lote3.json', 'passeios-cultura-lote3.json'];
const curated = (await Promise.all(sources.map(json))).flat();
const candidates = (await Promise.all(['directory-candidates.json', 'guide-candidates.json', 'cartografia-candidates.json', 'piriservicos-candidates.json'].map(json))).flat();
const enrichments = (await Promise.all(['enrichment-lote1.json', 'enrichment-hospedagem.json', 'enrichment-lote3-fotos.json'].map(json))).flat();
const partnerships = await json('partnerships.json');
const aliases = await json('aliases.json');
const { businesses, report } = assembleCatalogue({ curated, candidates, enrichments, partnerships, aliases });
const verifiedAt = businesses.map(record => record.verifiedAt).sort().at(-1);
await writeFile(new URL('businesses.json', dir), JSON.stringify({ city: 'Pirenópolis', state: 'GO', verifiedAt, businesses }, null, 2) + '\n');
await writeFile(new URL('import-report.json', dir), JSON.stringify(report, null, 2) + '\n');
console.log(JSON.stringify({ ...report, duplicates: undefined, possibleBranches: report.possibleBranches.length, remoteWrites: 0 }));
