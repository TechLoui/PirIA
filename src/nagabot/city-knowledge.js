import { readFileSync } from 'node:fs';

const seed = JSON.parse(readFileSync(new URL('../../data/pirenopolis/city-knowledge.json', import.meta.url), 'utf8'));
const fold = value => String(value || '').normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const stop = new Set('a as ao aos com como da das de do dos e em eu me na nas no nos o os para pelo pela por qual quais que quem quero saber sobre um uma mais conte cidade piri pirenopolis historia historico cultura cultural'.split(' '));
const terms = value => [...new Set(fold(value).split(' ').filter(word => word.length >= 3 && !stop.has(word)))];
const day = timestamp => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(timestamp));
const validDate = value => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value;
const project = ({ id, title, content, source, validUntil }) => ({ id, title, content, source, validUntil });

/** Versioned editorial references plus freshly approved ambassador contributions.
 * No browsing of visitor URLs, background training or commercial publication.
 */
export function createCityKnowledge({ ambassadors, records = seed.records, now = Date.now } = {}) {
  const ids = new Set();
  for (const row of records) {
    if (!row || !/^city-[a-z0-9-]{1,100}$/.test(row.id) || ids.has(row.id) || typeof row.title !== 'string' || !row.title || typeof row.content !== 'string' || !row.content || row.content.length > 3000 || !Array.isArray(row.keywords) || row.keywords.some(word => typeof word !== 'string' || !word.trim()) || typeof row.source !== 'string' || row.source.length > 500 || !row.source.includes('https://') || !validDate(row.checkedAt) || !validDate(row.validUntil) || row.checkedAt > row.validUntil) throw new Error('CITY_KNOWLEDGE_INVALID');
    ids.add(row.id);
  }
  const references = structuredClone(records);
  return {
    async publicKnowledge({ query = '', limit = 4 } = {}) {
      if (typeof query !== 'string' || query.length > 1000 || !Number.isInteger(limit) || limit < 1 || limit > 4) throw new Error('CITY_KNOWLEDGE_INPUT_INVALID');
      const today = day(now()), queryFold = fold(query), words = terms(query);
      // Every call re-reads approval, revocation and expiry from the owning store.
      const contributed = typeof ambassadors?.publicKnowledge === 'function' ? await ambassadors.publicKnowledge({ query, limit, now: now() }) : [];
      if (!Array.isArray(contributed) || contributed.length > limit) throw new Error('CITY_KNOWLEDGE_UNAVAILABLE');
      const generic = /\b(?:historia|origem|cultura|curiosidades|tradicoes)\b/.test(queryFold) && /\b(?:piri|pirenopolis|cidade)\b/.test(queryFold);
      const score = row => {
        const titleWords = terms(row.title), keys = row.keywords.map(fold);
        const phrase = keys.reduce((best, key) => ` ${queryFold} `.includes(` ${key} `) ? Math.max(best, key.split(' ').length * 8) : best, 0);
        const overlap = words.reduce((sum, word) => sum + (titleWords.includes(word) ? 5 : 0) + (keys.some(key => key.split(' ').includes(word)) ? 3 : 0), 0);
        return phrase + overlap + (generic && row.overview === true ? 4 : 0);
      };
      const ranked = references.filter(row => row.checkedAt <= today && row.validUntil >= today).map(row => ({ row, score: score(row) })).filter(value => value.score > 0).sort((a, b) => b.score - a.score || a.row.id.localeCompare(b.row.id));
      const curated=ranked.filter(value=>value.score>=(ranked[0]?.score||0)*.2);
      // A relevant local contribution retains a slot; it never changes a
      // researched reference in place. The prompt can surface disagreement.
      const result = curated.slice(0, Math.max(0, limit - Math.min(contributed.length, 1))).map(({ row }) => project(row));
      for (const row of contributed) if (result.length < limit && !result.some(value => value.id === row.id) && validDate(row.validUntil) && row.validUntil >= today) result.push(row);
      return result;
    },
  };
}
