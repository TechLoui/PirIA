import { normalizeBusiness } from './catalogue.js';
import { RESEARCH_ACTOR, researchFingerprint } from './catalogue-seed.js';
import { hasUsefulCatalogueLocation } from './catalogue-approval.js';

const auditFields = new Set(['createdAt', 'updatedAt', 'updatedBy', 'profileVersion']);
const factFields = ['summary', 'address', 'phone', 'whatsapp', 'website', 'instagram', 'mapsUrl', 'location'];
const identityFields = ['id', 'name', 'category', 'city', 'state'];
const preservedFields = [...identityFields, 'publicationStatus', 'photos', 'verifiedAt', 'tenantId', 'partner', 'bookingBenefit', 'internalNotes', 'googlePlaceId'];
const plain = value => value && typeof value === 'object' && !Array.isArray(value) && [Object.prototype, null].includes(Object.getPrototypeOf(value));
const withoutAudit = value => Object.fromEntries(Object.entries(value).filter(([key]) => !auditFields.has(key)));
const fold = value => String(value ?? '').normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().replace(/\s+/g, ' ').trim();
const empty = value => value === null || value === undefined || typeof value === 'string' && !value.trim();
const vacant = (field, value) => field === 'address' ? !hasUsefulCatalogueLocation(value) : empty(value);
const issue = (field, code) => ({ field, code });
const phone = value => {
  let text = String(value ?? '');
  if (/^https:\/\/wa\.me\//i.test(text)) text = new URL(text).pathname;
  const digits = text.replace(/\D/g, '');
  return digits.startsWith('55') && [12, 13].includes(digits.length) ? digits.slice(2) : digits;
};
const address = value => fold(value)
  .replace(/\b(?:cep\s*)?\d{5}-?\d{3}\b/g, ' ')
  .replace(/\b(?:pirenopolis|goias|go|brasil|brazil)\b/g, ' ')
  .replace(/\b(?:numero|n)\s*[º°.]?\s*(?=\d)/g, ' ')
  .replace(/[^a-z0-9]+/g, ' ')
  .replace(/\b(?:r|rua)\b/g, 'rua').replace(/\b(?:av|avenida)\b/g, 'avenida')
  .replace(/\b(?:rod|rodovia)\b/g, 'rodovia').replace(/\b(?:tv|travessa)\b/g, 'travessa')
  .replace(/\b(?:do|da|dos|das|de)\b/g, ' ').replace(/\b0+(\d+)\b/g, '$1')
  .replace(/\s+/g, ' ').trim();
const canonicalUrl = value => {
  const url = new URL(value);
  url.hash = '';
  url.pathname = url.pathname.replace(/\/+$/, '') || '/';
  return url.href;
};
function same(field, first, second) {
  if (field === 'id') return first === second;
  if (field === 'phone' || field === 'whatsapp') return Boolean(phone(first)) && phone(first) === phone(second);
  if (field === 'address') return address(first) === address(second);
  if (field === 'location') return first?.latitude === second?.latitude && first?.longitude === second?.longitude;
  if (['website', 'instagram', 'mapsUrl'].includes(field)) return canonicalUrl(first) === canonicalUrl(second);
  return fold(first) === fold(second);
}

function mergeSources(base, additions, conflicts) {
  if (!Array.isArray(additions)) throw new TypeError('As fontes propostas devem ser uma lista.');
  const sources = new Map(base.sources.map(source => [source.url, source]));
  for (const item of additions) {
    // Validate each addition without relabeling the date of an existing source.
    const source = normalizeBusiness({ ...base, publicationStatus: 'draft', sources: [item] }, base.id).sources[0];
    if (sources.has(source.url)) continue;
    if (sources.size === 12) { if (!conflicts.some(row => row.code === 'source_limit_reached')) conflicts.push(issue('sources', 'source_limit_reached')); continue; }
    sources.set(source.url, source);
  }
  return [...sources.values()];
}
function mergeTags(base, additions, conflicts) {
  if (!Array.isArray(additions)) throw new TypeError('As características propostas devem ser uma lista.');
  const tags = [...base.tags], seen = new Set(tags.map(fold));
  for (const item of additions) {
    const tag = normalizeBusiness({ ...base, tags: [item] }, base.id).tags[0];
    if (!tag || seen.has(fold(tag))) continue;
    if (tags.length === 16) { if (!conflicts.some(row => row.code === 'tag_limit_reached')) conflicts.push(issue('tags', 'tag_limit_reached')); continue; }
    tags.push(tag); seen.add(fold(tag));
  }
  return tags;
}
function appendResearchNote(base, note, conflicts) {
  if (typeof note !== 'string') throw new TypeError('A nota de pesquisa deve ser um texto.');
  const text = note.trim();
  if (!text) return base.internalNotes;
  const marked = '[Pesquisa complementar]\n' + text;
  if (base.internalNotes.includes(marked)) return base.internalNotes;
  const joined = [base.internalNotes, marked].filter(Boolean).join('\n\n');
  if (joined.length > 2400) { conflicts.push(issue('internalNotes', 'note_limit_reached')); return base.internalNotes; }
  return normalizeBusiness({ ...base, internalNotes: joined }, base.id).internalNotes;
}

/**
 * Plan a complete, conservative research record. No I/O, clock, publication,
 * source verification or database write happens here. Seed/transaction code
 * must still recheck ownership and the current research fingerprint.
 */
export function buildCatalogueResearchPatch(current, proposal, { appendNote = '' } = {}) {
  if (!plain(proposal)) throw new TypeError('A proposta de pesquisa deve ser um objeto.');
  const proposed = withoutAudit(proposal), conflicts = [], ignoredFields = [];
  if (current === null || current === undefined) {
    const photos = proposed.photos ?? [];
    if (!Array.isArray(photos)) throw new TypeError('As fotos propostas devem ser uma lista.');
    for (const field of ['partner', 'bookingBenefit', 'tenantId', 'publicationStatus', 'verifiedAt']) {
      if (Object.hasOwn(proposed, field) && ![false, null, '', 'draft'].includes(proposed[field])) ignoredFields.push(field);
    }
    if (photos.some(photo => photo?.reviewStatus === 'approved' || photo?.displayAllowed === true)) ignoredFields.push('photos.approval');
    let record = normalizeBusiness({ ...proposed, partner: false, bookingBenefit: false, tenantId: null,
      publicationStatus: 'draft', verifiedAt: '', photos: photos.map(photo => ({ ...photo, reviewStatus: 'pending', displayAllowed: false })) }, proposed.id);
    record = normalizeBusiness({ ...record, internalNotes: appendResearchNote(record, appendNote, conflicts) }, record.id);
    return { record, changed: true, preserve: false, conflicts, ignoredFields };
  }
  if (!plain(current)) throw new TypeError('O cadastro atual deve ser um objeto.');
  const base = normalizeBusiness(withoutAudit(current), current.id);
  const protectedRecord = base.publicationStatus === 'archived' || Boolean(base.tenantId || base.partner || base.bookingBenefit)
    || Boolean(current.updatedBy && current.updatedBy !== RESEARCH_ACTOR);
  if (protectedRecord) return { record: base, changed: false, preserve: true, conflicts: [issue('record', 'protected_record')], ignoredFields };
  for (const field of identityFields) {
    if (Object.hasOwn(proposed, field) && !same(field, base[field], proposed[field])) conflicts.push(issue(field, 'identity_conflict'));
  }
  if (conflicts.length) return { record: base, changed: false, preserve: true, conflicts, ignoredFields };

  // Let the schema reject unknown fields and malformed proposed facts, while
  // never allowing proposed status, photographs or commercial fields to win.
  const validation = { ...base, ...proposed };
  for (const field of preservedFields) {
    if (Object.hasOwn(proposed, field) && JSON.stringify(proposed[field]) !== JSON.stringify(base[field])) ignoredFields.push(field);
    validation[field] = base[field];
  }
  validation.sources = base.sources; validation.tags = base.tags;
  const normalized = normalizeBusiness(validation, base.id), next = structuredClone(base);
  for (const field of factFields) {
    if (!Object.hasOwn(proposed, field) || vacant(field, normalized[field])) continue;
    if (vacant(field, base[field])) next[field] = structuredClone(normalized[field]);
    else if (!same(field, base[field], normalized[field])) conflicts.push(issue(field, 'fact_conflict'));
  }
  next.sources = mergeSources(base, proposed.sources ?? [], conflicts);
  next.tags = mergeTags(base, proposed.tags ?? [], conflicts);
  next.internalNotes = appendResearchNote(base, appendNote, conflicts);
  const record = normalizeBusiness(next, base.id);
  return { record, changed: researchFingerprint(record) !== researchFingerprint(base), preserve: false, conflicts, ignoredFields };
}
