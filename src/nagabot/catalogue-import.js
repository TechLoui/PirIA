import { normalizeBusiness } from './catalogue.js';

const identity = business => business.category + ':' + business.name.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase()
  .replace(/\s*(?:[-–|]\s*)?pirenopolis(?:\s*[-/]\s*go|\s+go)?\s*$/, '')
  .replace(/\b(?:pousada|pousadas|hotel|hoteis|restaurante|restaurantes|cachoeira|cachoeiras|parque|santuario|do|da|dos|das|de|e|a|o)\b/g, '').replace(/[^a-z0-9]/g, '');
const sources = (first = [], second = []) => {
  const result = new Map();
  for (const item of [...first, ...second]) if (!result.has(item.url) || item.checkedAt > result.get(item.url).checkedAt) result.set(item.url, item);
  return [...result.values()].slice(0, 12);
};
const mergePhotos = (first = [], second = []) => {
  const result = new Map(first.map(photo => [photo.url, photo]));
  for (const photo of second) if (result.get(photo.url)?.reviewStatus !== 'approved') result.set(photo.url, photo);
  return [...result.values()].slice(0, 12);
};
const addressParts = value => {
  const text = (value || '').normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().replace(/\bgo[- ]?\d+\b/g, '').replace(/\bcep\s*\d{5}-?\d{3}\b/g, '');
  const numbers = [...text.matchAll(/\d+/g)].map(match => String(Number(match[0])));
  const numericStreet = text.match(/^\s*(?:rua|r\.?)\s+(\d+)\b/);
  const words = text.split(/\d/)[0].replace(/\b(?:rua|r|avenida|av|rodovia|rod|travessa|tv|prefeito|pref|doutor|dr|professor|prof|do|da|dos|das|de|centro|historico|bairro|quadra|qd|lote|lt)\b/g, '').match(/[a-z]{3,}/g) || [];
  if (numericStreet) words.push('numericstreet' + Number(numericStreet[1]));
  return { number: numbers[numericStreet ? 1 : 0], words, street: /^\s*(?:rua|r\.?|avenida|av\.?|rodovia|rod\.?|travessa|tv\.?|estrada)\s/.test(text) };
};
// A repeated brand may describe a second branch or conflicting source facts.
// Preserve both for review when numbered addresses disagree; names alone do
// not authorize discarding a different location.
const addressConflict = (a, b) => {
  const first = addressParts(a.address), second = addressParts(b.address);
  const differentStreets = first.words.length && second.words.length && !first.words.some(word => second.words.includes(word));
  return Boolean(first.number && second.number && first.number !== second.number || differentStreets && (first.number && second.number || first.street && second.street));
};
const addressMatch = (a, b) => {
  if (!a.address || !b.address || addressConflict(a, b)) return false;
  const first = addressParts(a.address), second = addressParts(b.address);
  const sharedStreet = first.words.some(word => second.words.includes(word));
  return Boolean(first.number && second.number && first.number === second.number && (sharedStreet || !first.words.length && !second.words.length) || !first.number && !second.number && sharedStreet);
};

/** Curated facts take precedence over directories; no remote writes occur. */
export function assembleCatalogue({ curated, candidates = [], enrichments = [], revisions = [], partnerships = {}, aliases = {} }) {
  const records = new Map(), identities = new Map(), duplicates = [], possibleBranches = [];
  const initialCurated = curated.map(raw => normalizeBusiness(raw, raw.id));
  const preparedCandidates = candidates.map(raw => normalizeBusiness(raw, raw.id));
  for (const patch of enrichments) if (!patch || Object.keys(patch).some(key => !['id', 'mapsUrl', 'location', 'photos', 'sources'].includes(key))) throw new Error('Enriquecimento contém campos não permitidos.');
  const replacements = new Map();
  for (const raw of revisions) {
    if (replacements.has(raw.id)) throw new Error('Revisão pesquisada duplicada: ' + raw.id);
    let previous = initialCurated.find(record => record.id === raw.id) || preparedCandidates.find(record => record.id === raw.id);
    for (const patch of enrichments.filter(patch => patch.id === raw.id)) previous = { ...previous, ...patch, photos: mergePhotos(previous?.photos, patch.photos), sources: sources(previous?.sources, patch.sources) };
    const record = normalizeBusiness({ ...previous, ...raw, sources: sources(raw.sources, previous?.sources), photos: mergePhotos(previous?.photos, raw.photos) }, raw.id);
    replacements.set(record.id, record);
  }
  const preparedCurated = [...initialCurated.filter(record => !replacements.has(record.id)), ...replacements.values()];
  const curatedIds = new Set(preparedCurated.map(record => record.id));
  const knownLocations = new Map(), multipleLocations = new Set();
  for (const record of [...preparedCurated, ...preparedCandidates]) {
    const key = identity(record), peers = knownLocations.get(key) || [];
    if (peers.some(peer => addressConflict(peer, record))) multipleLocations.add(key);
    knownLocations.set(key, [...peers, record]);
  }
  const remember = record => { const key = identity(record); records.set(record.id, record); identities.set(key, [...(identities.get(key) || []), record.id]); };
  for (const record of preparedCurated) {
    const key = identity(record);
    if (records.has(record.id) || (identities.get(key) || []).some(id => !addressConflict(records.get(id), record))) throw new Error('Ficha pesquisada duplicada: ' + record.id);
    remember(record);
  }
  for (const candidate of preparedCandidates) {
    if (candidate.publicationStatus !== 'draft' || candidate.partner || candidate.bookingBenefit || candidate.tenantId) throw new Error('Candidatos de diretórios devem permanecer rascunhos, sem parceria ou vínculo com cliente.');
    const key = identity(candidate), peers = identities.get(key) || [];
    const compatible = peers.filter(id => !addressConflict(records.get(id), candidate));
    const addressed = compatible.filter(id => addressMatch(records.get(id), candidate));
    // Missing addresses cannot pick the first branch, and input order cannot
    // hide a known second location behind an earlier address-less source row.
    const automaticTarget = multipleLocations.has(key) || compatible.length > 1 ? addressed.length === 1 ? addressed[0] : undefined : compatible[0];
    // A reviewed record can correct its source's name, category and location
    // while retaining the canonical ID. Never discard that human curation.
    const sameCuratedId = curatedIds.has(candidate.id), hasAlias = Object.hasOwn(aliases, candidate.id);
    const targetId = sameCuratedId ? candidate.id : hasAlias ? aliases[candidate.id] : automaticTarget;
    if (targetId) {
      const target = records.get(targetId); if (!target) throw new Error('Alias sem destino: ' + candidate.id);
      if (target.category !== candidate.category && !hasAlias && !sameCuratedId) throw new Error('Categoria incompatível no candidato.');
      records.set(targetId, { ...target, ...(!sameCuratedId && !target.mapsUrl && candidate.mapsUrl ? { mapsUrl: candidate.mapsUrl } : {}), sources: sources(target.sources, candidate.sources) });
      duplicates.push({ candidateId: candidate.id, mergedInto: targetId });
    } else {
      if (records.has(candidate.id)) throw new Error('Identificador repetido no diretório: ' + candidate.id);
      if (peers.length || multipleLocations.has(key)) possibleBranches.push({ candidateId: candidate.id, otherIds: [...peers], reason: 'Mesmo nome com endereços divergentes ou localização ambígua; preservar para revisão.' });
      remember(candidate);
    }
  }
  for (const patch of enrichments.filter(patch => !replacements.has(patch.id))) {
    const record = records.get(patch.id); if (!record) throw new Error('Enriquecimento sem ficha: ' + patch.id);
    records.set(patch.id, { ...record, ...patch, sources: sources(record.sources, patch.sources) });
  }
  for (const [id, partnership] of Object.entries(partnerships)) {
    if (!records.has(id)) throw new Error('Parceria sem empresa: ' + id);
    if (!partnership || typeof partnership !== 'object' || Array.isArray(partnership) || Object.keys(partnership).some(key => !['partner', 'bookingBenefit', 'internalNotes'].includes(key))) throw new Error('Parceria contém campos não permitidos.');
    records.set(id, { ...records.get(id), ...partnership });
  }
  const businesses = [...records.values()].map(record => normalizeBusiness(record, record.id)).sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
  if (new Set(businesses.map(record => record.id)).size !== businesses.length) throw new Error('Identificador repetido na base final.');
  const report = {
    total: businesses.length, researchedRevisions: revisions.length, published: businesses.filter(b => b.publicationStatus === 'published').length,
    draft: businesses.filter(b => b.publicationStatus === 'draft').length,
    withMaps: businesses.filter(b => b.mapsUrl).length, withCoordinates: businesses.filter(b => b.location).length,
    photos: businesses.reduce((sum, b) => sum + b.photos.length, 0), photosApproved: businesses.reduce((sum, b) => sum + b.photos.filter(p => p.reviewStatus === 'approved' && p.displayAllowed && p.provider === 'official_website').length, 0),
    categories: Object.fromEntries([...new Set(businesses.map(b => b.category))].map(category => [category, businesses.filter(b => b.category === category).length])),
    mergedDuplicates: duplicates.length, duplicates, possibleBranches,
  };
  return { businesses, report };
}
