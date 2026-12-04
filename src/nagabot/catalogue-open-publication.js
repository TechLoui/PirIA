import { normalizeBusiness } from './catalogue.js';
import { catalogueTriageFingerprint } from './catalogue-triage-records.js';
import { assertId } from './policy.js';

const invalid = code => Object.assign(new Error('Plano de publicação informativa inválido.'), { code, status: 422 });
const plain = value => value && typeof value === 'object' && !Array.isArray(value) && [Object.prototype, null].includes(Object.getPrototypeOf(value));
const stripped = value => {
  const { createdAt, updatedAt, updatedBy, profileVersion, ...record } = value;
  return record;
};
const nonempty = (value, limit) => typeof value === 'string' && value.trim().length > 0 && value.length <= limit;
const categoryNames = { hospedagem: 'hospedagem', gastronomia: 'gastronomia', passeios: 'passeios e natureza', compras: 'compras e artesanato', servicos: 'serviços' };
const counts = values => ({ total: values.length, published: values.filter(row => row.publicationStatus === 'published').length,
  draft: values.filter(row => row.publicationStatus === 'draft').length, archived: values.filter(row => row.publicationStatus === 'archived').length });

function proof(value) {
  if (nonempty(value, 8000)) return true;
  if (!plain(value) || !Object.keys(value).length) return false;
  try {
    const serialized = JSON.stringify(value);
    return serialized.length <= 16000 && /[^\s{}\[\]",:]/.test(serialized)
      && Object.values(value).some(item => nonempty(item, 8000) || Array.isArray(item) && item.some(child => nonempty(child, 8000)));
  } catch { return false; }
}

function exclusionsById(exclusions, records) {
  if (!Array.isArray(exclusions) || exclusions.length > 10000) throw invalid('open_catalogue_invalid_exclusions');
  const result = new Map();
  for (const entry of exclusions) {
    if (!plain(entry) || Object.keys(entry).some(key => !['id', 'canonicalId', 'reason', 'evidence'].includes(key))) throw invalid('open_catalogue_invalid_exclusion');
    assertId(entry.id, 'Cadastro excluído');
    if (!records.has(entry.id) || result.has(entry.id) || !nonempty(entry.reason, 2400)
      || !Array.isArray(entry.evidence) || entry.evidence.length < 1 || entry.evidence.length > 24 || !entry.evidence.every(proof)) throw invalid('open_catalogue_invalid_exclusion');
    if (entry.canonicalId !== undefined) {
      assertId(entry.canonicalId, 'Cadastro principal');
      if (!records.has(entry.canonicalId) || entry.canonicalId === entry.id) throw invalid('open_catalogue_invalid_canonical');
    }
    result.set(entry.id, { reason: entry.reason.trim(), ...(entry.canonicalId !== undefined ? { canonicalId: entry.canonicalId } : {}) });
  }
  return result;
}

function linksById(unsafeLinks, records) {
  if (!Array.isArray(unsafeLinks) || unsafeLinks.length > 10000) throw invalid('open_catalogue_invalid_links');
  const result = new Map();
  for (const entry of unsafeLinks) {
    if (!plain(entry) || Object.keys(entry).some(key => !['id', 'field', 'value', 'reason'].includes(key))) throw invalid('open_catalogue_invalid_link');
    assertId(entry.id, 'Cadastro do link');
    if (!records.has(entry.id) || !['website', 'instagram', 'whatsapp', 'source'].includes(entry.field)
      || !nonempty(entry.value, 2048) || !nonempty(entry.reason, 2400)) throw invalid('open_catalogue_invalid_link');
    result.set(entry.id, [...(result.get(entry.id) || []), { field: entry.field, value: entry.value, reason: entry.reason.trim() }]);
  }
  return result;
}

/**
 * Plan only. Explicit exclusions are supplied by the editor; this function
 * does not infer duplicates, verify businesses, fetch sources or write data.
 */
export function planOpenCataloguePublication(records, { exclusions = [], unsafeLinks = [] } = {}) {
  if (!Array.isArray(records) || records.length > 10000 || records.some(row => !plain(row))) throw invalid('open_catalogue_invalid_records');
  const base = records.map(row => normalizeBusiness(stripped(row), row.id));
  const byId = new Map(base.map(row => [row.id, row]));
  if (byId.size !== base.length) throw invalid('open_catalogue_duplicate_id');
  const excluded = exclusionsById(exclusions, byId), links = linksById(unsafeLinks, byId);
  const plans = [], decisions = [];
  const summary = { before: counts(base), after: null, publish: 0, archive: 0, update: 0, unchanged: 0 };
  for (let index = 0; index < base.length; index++) {
    const original = records[index], before = base[index], next = structuredClone(before), exclusion = excluded.get(before.id);
    let action = 'unchanged', reason = before.publicationStatus === 'archived' ? 'Cadastro anteriormente arquivado; preservado.' : 'Cadastro já publicado.';
    if (before.publicationStatus !== 'archived') {
      const removed = [];
      for (const link of links.get(before.id) || []) {
        if (link.field === 'source') {
          const retained = next.sources.filter(source => source.url !== link.value);
          if (retained.length !== next.sources.length) { next.sources = retained; removed.push(link.reason); }
        } else if (original[link.field] === link.value && next[link.field]) { next[link.field] = ''; removed.push(link.reason); }
      }
      if (exclusion) {
        next.publicationStatus = 'archived'; action = 'archive'; reason = exclusion.reason;
      } else if (before.publicationStatus === 'draft') {
        next.publicationStatus = 'published'; next.verificationStatus = 'unverified';
        if (!next.summary) next.summary = `Cadastro de ${next.name} no catálogo de ${categoryNames[next.category]} de Pirenópolis. Informações a confirmar.`;
        action = 'publish'; reason = 'Publicação informativa autorizada, com dados a confirmar.';
      } else if (removed.length) { action = 'update'; reason = 'Links removidos: ' + [...new Set(removed)].join(' '); }
      if (next.publicationStatus === 'published' && !next.sources.length) throw invalid('open_catalogue_sources_required');
    }
    const record = normalizeBusiness(next, before.id);
    plans.push({ id: before.id, action, record, expectedFingerprint: catalogueTriageFingerprint(original),
      expectedOwner: original.updatedBy ?? null, expectedUpdatedAt: original.updatedAt ?? null });
    decisions.push({ id: before.id, action, reason, ...(exclusion?.canonicalId !== undefined ? { canonicalId: exclusion.canonicalId } : {}) });
    summary[action]++;
  }
  summary.after = counts(plans.map(plan => plan.record));
  return { plans, summary, decisions };
}
