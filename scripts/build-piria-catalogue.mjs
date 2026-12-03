import { readFile, writeFile } from 'node:fs/promises';
import { assembleCatalogue } from '../src/nagabot/catalogue-import.js';

const dir = new URL('../data/pirenopolis/', import.meta.url);
const json = async name => JSON.parse(await readFile(new URL(name, dir), 'utf8'));
const manifest = await json('catalogue-inputs.json');
const curated = (await Promise.all(manifest.curated.map(json))).flat();
const candidates = (await Promise.all(manifest.candidates.map(json))).flat();
const enrichments = (await Promise.all(manifest.enrichments.map(json))).flat();
const revisions = (await Promise.all(manifest.revisions.map(json))).flat();
const partnerships = await json('partnerships.json');
const aliases = await json('aliases.json');
const { businesses, report } = assembleCatalogue({ curated, candidates, enrichments, revisions, partnerships, aliases });
const verifiedAt = businesses.map(record => record.verifiedAt).sort().at(-1);
await writeFile(new URL('businesses.json', dir), JSON.stringify({ city: 'Pirenópolis', state: 'GO', verifiedAt, businesses }, null, 2) + '\n');
await writeFile(new URL('import-report.json', dir), JSON.stringify(report, null, 2) + '\n');
console.log(JSON.stringify({ ...report, duplicates: undefined, possibleBranches: report.possibleBranches.length, remoteWrites: 0 }));
