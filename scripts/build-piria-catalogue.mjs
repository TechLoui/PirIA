import { readFile, writeFile } from 'node:fs/promises';
import { normalizeBusiness } from '../src/nagabot/catalogue.js';

const dir = new URL('../data/pirenopolis/', import.meta.url);
const json = async name => JSON.parse(await readFile(new URL(name, dir), 'utf8'));
const sources = ['hospedagem.json', 'gastronomia-passeios.json'];
const records = (await Promise.all(sources.map(json))).flat();
const partnerships = await json('partnerships.json');
const businesses = records.map(record => normalizeBusiness({ ...record, ...partnerships[record.id] }, record.id));
if (new Set(businesses.map(record => record.id)).size !== businesses.length) throw new Error('A coleta contém identificadores duplicados.');
for (const id of Object.keys(partnerships)) if (!businesses.some(record => record.id === id)) throw new Error('Parceria sem empresa correspondente: ' + id);
const verifiedAt = businesses.map(record => record.verifiedAt).sort().at(-1);
await writeFile(new URL('businesses.json', dir), JSON.stringify({ city: 'Pirenópolis', state: 'GO', verifiedAt, businesses }, null, 2) + '\n');
console.log(`Base PirIA validada: ${businesses.length} empresas. Nenhum documento remoto foi alterado.`);
