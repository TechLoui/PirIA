import { readFile, writeFile } from 'node:fs/promises';
import { normalizeBusiness } from '../src/nagabot/catalogue.js';

// Editorial decisions for this dated batch. No network requests or database writes.
const directory = new URL('../data/pirenopolis/', import.meta.url);
const read = async name => JSON.parse(await readFile(new URL(name, directory), 'utf8'));
const inputs = ['lote6-hospedagem-research.json', 'lote6-gastronomia-research.json', 'lote6-cultura-research.json'];
const research = (await Promise.all(inputs.map(read))).flat();
const base = (await read('businesses.json')).businesses;
const byId = new Map(base.map(row => [row.id, row]));
const held = new Set(['Chalés Holanda', 'Sky Piri', '88 Woodshop', 'Roteiro de Charme Piri']);
const primaryNew = new Set(['Baru Hotel Spa', 'Olho do Dragão Mountain House']);
const slug = value => value.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const newRecords = [], patches = [];
for (const row of research) {
  const existing = row.idExisting ? byId.get(row.idExisting) : null;
  if (row.idExisting && !existing) throw Error('Unknown research target: ' + row.idExisting);
  const sources = row.sources.map(source => ({ ...source, checkedAt: '2026-12-09' }));
  if (!sources.length) throw Error('Research source missing: ' + row.name);
  let address = row.address || '';
  if (row.name === 'Marco Zero Alimentos Saudáveis') address = 'Nas dependências da Academia Oficina do Corpo, Pirenópolis – GO; endereço da unidade a confirmar';
  const note = [row.evidenceNotes, ...(row.uncertainties || []).map(value => 'Pendente: ' + value)].join('\n').slice(0, 1500);
  // Do not infer that a domain listed in an old guide was accessible today.
  const website = row.name === 'Cactos Gastrobar' ? '' : row.website || '';
  if (existing) {
    const proposal = { id: existing.id, name: existing.name, category: existing.category, summary: row.summary, sources, tags: row.tags };
    for (const [field, value] of Object.entries({ address, website, instagram: row.instagram, phone: row.phone, whatsapp: row.whatsapp })) if (value) proposal[field] = value;
    patches.push({ proposal, appendNote: 'Pesquisa de 09/12/2026. ' + note, replaceGenericSummary: true });
  } else {
    const documented = primaryNew.has(row.name);
    const hold = held.has(row.name);
    const summary = row.summary + (!documented && !hold ? ' Informações de fonte pública; confirme funcionamento e condições com o estabelecimento.' : '');
    newRecords.push(normalizeBusiness({ id: 'research6-' + slug(row.name), name: row.name, category: row.category, summary, address, website,
      instagram: row.instagram || '', phone: row.phone || '', whatsapp: row.whatsapp || '', tags: row.tags, sources,
      verificationStatus: documented ? 'documented' : 'unverified', verifiedAt: documented ? '2026-12-09' : '',
      publicationStatus: hold ? 'draft' : 'published', photos: [], partner: false, bookingBenefit: false, tenantId: null,
      internalNotes: 'Pesquisa de 09/12/2026. ' + note }, 'research6-' + slug(row.name)));
  }
}
if (new Set([...newRecords.map(row => row.id), ...patches.map(row => row.proposal.id)]).size !== research.length) throw Error('Duplicate batch identity');
await writeFile(new URL('lote6-new-records.json', directory), JSON.stringify(newRecords, null, 2) + '\n');
await writeFile(new URL('lote6-existing-patches.json', directory), JSON.stringify(patches, null, 2) + '\n');
console.log(JSON.stringify({ researched: research.length, new: newRecords.length, newPublished: newRecords.filter(row => row.publicationStatus === 'published').length,
  heldDraft: newRecords.filter(row => row.publicationStatus === 'draft').length, existingProposals: patches.length, externalRequests: 0, databaseWrites: 0 }));
