import { randomUUID } from 'node:crypto';
import { officialPage } from './city-source-http.js';
import { failure } from './policy.js';

const copy = value => value == null ? null : structuredClone(value);
const validId = id => typeof id === 'string' && /^[a-f0-9]{64}$/.test(id);
const fail = () => failure('Não foi possível validar a referência pesquisada.', 'CITY_RESEARCH_INVALID', 422);
const iso = value => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(value) && Number.isFinite(Date.parse(value)) && new Date(value).toISOString() === value;
const string = (value, max) => typeof value === 'string' && value.length <= max && !/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(value);
const keys = (value, allowed) => value && Object.getPrototypeOf(value) === Object.prototype && Object.keys(value).every(key => allowed.includes(key));
const recordKeys = ['id','topic','terms','status','facts','checkedAt','expiresAt','revision','reviewedAt','reviewedBy','reviewNote'];
// Legacy secondary sources remain readable for admin audit and revocation only.
export function cityResearchRecord(value, id = value?.id) {
  if (!validId(id) || !keys(value, recordKeys) || value.id !== id || !string(value.topic, 180) || !value.topic || !['active','empty','unavailable','revoked'].includes(value.status) || !Array.isArray(value.facts) || value.facts.length > 3 || !iso(value.checkedAt) || !iso(value.expiresAt) || value.expiresAt <= value.checkedAt || !/^[a-f0-9-]{36}$/.test(value.revision) || value.status === 'active' && !value.facts.length) throw fail();
  for (const fact of value.facts) {
    if (!keys(fact, ['id','title','excerpt','url','sourceKind','sourceVersion','sourceNote']) || !new RegExp('^city-web-' + id + '-[a-f0-9]{12}-[0-2]$').test(fact.id) || !string(fact.title, 180) || !fact.title || !string(fact.excerpt, 1400) || !fact.excerpt || !string(fact.url, 350) || !['institutional','encyclopedia'].includes(fact.sourceKind) || !string(fact.sourceVersion, 100) || fact.sourceNote!==undefined&&!string(fact.sourceNote,350)) throw fail();
    let url; try { url = new URL(fact.url); } catch { throw fail(); }
    if (url.protocol !== 'https:' || url.username || url.password || url.port || url.hash || url.search && !(url.hostname === 'pt.wikipedia.org' && /^\?oldid=\d+$/.test(url.search)) || !(fact.sourceKind === 'institutional' && officialPage(fact.url) || fact.sourceKind === 'encyclopedia' && url.hostname === 'pt.wikipedia.org' && url.pathname.startsWith('/w/index.php'))) throw fail();
  }
  if (value.reviewedAt !== undefined && (!iso(value.reviewedAt) || !string(value.reviewedBy, 128) || !value.reviewedBy || !string(value.reviewNote, 500))) throw fail();
  if (new Set(value.facts.map(fact => fact.id)).size !== value.facts.length) throw fail();
  if(value.terms!==undefined&&(!Array.isArray(value.terms)||value.terms.length>40||value.terms.some(word=>!string(word,80)||!word||!/^[a-z0-9 ]+$/.test(word))))throw fail();
  return value;
}
const admin = (user, uid) => { if (user?.uid !== uid || user.status !== 'active' || user.platformRole !== 'superadmin') throw failure('Esta ação exige o administrador geral.', 'superadmin_required', 403); };
function checkedPage({ cursor = '', limit = 40 } = {}) { if (cursor && !validId(cursor) || !Number.isInteger(limit) || limit < 1 || limit > 100) throw fail(); return { cursor, limit }; }
function revoked(previous, { expectedRevision, note, actorUid }, at) {
  if (!previous) throw failure('Referência não encontrada.', 'CITY_RESEARCH_NOT_FOUND', 404);
  if (previous.revision !== expectedRevision) throw failure('A referência mudou. Atualize e revise novamente.', 'CITY_RESEARCH_CONFLICT', 409);
  if (!string(note, 500) || !note.trim()) throw fail();
  return cityResearchRecord({ ...previous, status: 'revoked', revision: randomUUID(), reviewedAt: at, reviewedBy: actorUid, reviewNote: note.trim() });
}

export function createMemoryCityResearchRecords({ serial, users }) {
  const records = new Map();
  return {
    async getCityResearchRecord(id) { if (!validId(id)) throw fail(); return records.has(id) ? copy(cityResearchRecord(records.get(id), id)) : null; },
    async findCityResearchRecords(terms) { if(!Array.isArray(terms)||terms.length>10||terms.some(word=>!string(word,80)))throw fail();return copy([...records.values()].filter(row=>row.status==='active'&&row.terms?.some(word=>terms.includes(word))).slice(0,20)); },
    updateCityResearchRecord(id, fn) { return serial(async () => { if (!validId(id)) throw fail(); const previous = records.has(id) ? copy(cityResearchRecord(records.get(id), id)) : null; const next = cityResearchRecord(await fn(previous), id); if (previous?.status === 'revoked' && JSON.stringify(next) !== JSON.stringify(previous)) throw fail(); records.set(id, copy(next)); return copy(next); }); },
    listCityResearchRecords(options) { return serial(async () => { admin(users.get(options.actorUid), options.actorUid); const { cursor, limit } = checkedPage(options); const rows = [...records.values()].filter(row => row.id > cursor).sort((a,b) => a.id.localeCompare(b.id)).slice(0,limit+1); return { records: copy(rows.slice(0,limit)), cursor: rows.length > limit ? rows[limit-1].id : null }; }); },
    revokeCityResearchRecord(id, options) { return serial(async () => { if (!validId(id)) throw fail(); admin(users.get(options.actorUid), options.actorUid); const next = revoked(records.get(id), options, options.at); records.set(id, next); return copy(next); }); },
  };
}

export function createFirestoreCityResearchRecords({ db, root }) {
  const records = () => root.collection('piriaCityResearch');
  const ref = id => { if (!validId(id)) throw fail(); return records().doc(id); };
  const read = (snapshot, id) => snapshot.exists ? cityResearchRecord(snapshot.data(), id) : null;
  return {
    async getCityResearchRecord(id) { return read(await ref(id).get(), id); },
    async findCityResearchRecords(terms) { if(!Array.isArray(terms)||!terms.length||terms.length>10||terms.some(word=>!string(word,80)))throw fail();const snapshot=await records().where('terms','array-contains-any',terms).limit(20).get();return snapshot.docs.map(doc=>cityResearchRecord(doc.data(),doc.id)); },
    updateCityResearchRecord(id, fn) { return db.runTransaction(async tx => { const target = ref(id), previous = read(await tx.get(target), id), next = cityResearchRecord(await fn(copy(previous)), id); if (previous?.status === 'revoked' && JSON.stringify(next) !== JSON.stringify(previous)) throw fail(); tx.set(target,next); return next; }); },
    listCityResearchRecords(options) { const { cursor, limit } = checkedPage(options); return db.runTransaction(async tx => { const user = await tx.get(root.collection('users').doc(options.actorUid)); admin(user.exists ? user.data() : null, options.actorUid); let query = records().orderBy('__name__'); if(cursor) query=query.startAfter(cursor); const snapshot = await tx.get(query.limit(limit+1)); return { records: snapshot.docs.slice(0,limit).map(doc => cityResearchRecord(doc.data(),doc.id)), cursor: snapshot.size > limit ? snapshot.docs[limit-1].id : null }; }); },
    revokeCityResearchRecord(id, options) { return db.runTransaction(async tx => { const target = ref(id), [user, snapshot] = await Promise.all([tx.get(root.collection('users').doc(options.actorUid)),tx.get(target)]); admin(user.exists ? user.data() : null, options.actorUid); const next = revoked(read(snapshot,id),options,options.at); tx.set(target,next); return next; }); },
  };
}
