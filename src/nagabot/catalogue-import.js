import { normalizeBusiness } from './catalogue.js';

const identity = business => business.category + ':' + business.name.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase()
  .replace(/\b(?:pousada|pousadas|hotel|hoteis|restaurante|restaurantes|cachoeira|cachoeiras|parque|santuario|do|da|dos|das|de|e|a|o)\b/g, '').replace(/[^a-z0-9]/g, '');
const sources = (first = [], second = []) => [...new Map([...first, ...second].map(item => [item.url, item])).values()].slice(0, 12);

/** Curated facts take precedence over directories; no remote writes occur. */
export function assembleCatalogue({ curated, candidates = [], enrichments = [], partnerships = {}, aliases = {} }) {
  const records = new Map(), identities = new Map(), duplicates = [];
  for (const raw of curated) {
    const record = normalizeBusiness(raw, raw.id), key = identity(record);
    if (records.has(record.id) || identities.has(key)) throw new Error('Ficha pesquisada duplicada: ' + record.id);
    records.set(record.id, record); identities.set(key, record.id);
  }
  for (const raw of candidates) {
    const candidate = normalizeBusiness(raw, raw.id);
    if (candidate.publicationStatus !== 'draft' || candidate.partner || candidate.bookingBenefit || candidate.tenantId) throw new Error('Candidatos de diretórios devem permanecer rascunhos, sem parceria ou vínculo com cliente.');
    const hasAlias = Object.hasOwn(aliases, candidate.id), targetId = hasAlias ? aliases[candidate.id] : identities.get(identity(candidate));
    if (targetId) {
      const target = records.get(targetId); if (!target) throw new Error('Alias sem destino: ' + candidate.id);
      if (target.category !== candidate.category && !hasAlias) throw new Error('Categoria incompatível no candidato.');
      records.set(targetId, { ...target, ...(!target.mapsUrl && candidate.mapsUrl ? { mapsUrl: candidate.mapsUrl } : {}), sources: sources(target.sources, candidate.sources) });
      duplicates.push({ candidateId: candidate.id, mergedInto: targetId });
    } else {
      if (records.has(candidate.id)) throw new Error('Identificador repetido no diretório: ' + candidate.id);
      records.set(candidate.id, candidate); identities.set(identity(candidate), candidate.id);
    }
  }
  for (const patch of enrichments) {
    if (!patch || Object.keys(patch).some(key => !['id', 'mapsUrl', 'location', 'photos', 'sources'].includes(key))) throw new Error('Enriquecimento contém campos não permitidos.');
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
    total: businesses.length, published: businesses.filter(b => b.publicationStatus === 'published').length,
    draft: businesses.filter(b => b.publicationStatus === 'draft').length,
    withMaps: businesses.filter(b => b.mapsUrl).length, withCoordinates: businesses.filter(b => b.location).length,
    photos: businesses.reduce((sum, b) => sum + b.photos.length, 0), photosApproved: businesses.reduce((sum, b) => sum + b.photos.filter(p => p.reviewStatus === 'approved' && p.displayAllowed && p.provider === 'official_website').length, 0),
    categories: Object.fromEntries([...new Set(businesses.map(b => b.category))].map(category => [category, businesses.filter(b => b.category === category).length])),
    mergedDuplicates: duplicates.length, duplicates,
  };
  return { businesses, report };
}
