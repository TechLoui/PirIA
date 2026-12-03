import { readFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { assertId, failure, requireSuperadmin, resolveActor } from './policy.js';
import { CRM_COMMERCIAL_POLICY } from './crm.js';

const initial = JSON.parse(readFileSync(new URL('../../data/piritur-prospects-initial.json', import.meta.url), 'utf8'));
const plain = value => value && typeof value === 'object' && !Array.isArray(value) && Object.getPrototypeOf(value) === Object.prototype;
const editable = ['name', 'personType', 'contactName', 'email', 'phone', 'stage', 'nextContactAt', 'notes'];
const invalid = message => failure(message || 'Confira os dados do contato em prospecção.', 'invalid_crm_prospect');
const text = (value, max) => { if (typeof value !== 'string' || value.length > max || /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(value)) throw invalid(); return value.trim(); };
const choice = (value, options) => { if (!options.includes(value)) throw invalid(); return value; };
export function validCrmContactAt(value) {
  if (value === '') return true;
  if (typeof value !== 'string' || !/^20\d{2}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d$/.test(value)) return false;
  const day = value.slice(0, 10);
  // Store the wall clock agreed with the customer in São Paulo, not the host's timezone.
  return Number.isFinite(Date.parse(day)) && new Date(day).toISOString().slice(0, 10) === day;
}
function normalize(raw, previous) {
  if (!plain(raw) || Object.keys(raw).some(key => !editable.includes(key))) throw invalid('Informe somente os campos do contato em prospecção.');
  const value = { ...previous };
  for (const [key, max] of [['name', 160], ['contactName', 120], ['email', 254], ['notes', 2000]]) if (raw[key] !== undefined) value[key] = text(raw[key], max);
  if (!value.name) throw invalid('Informe o nome do contato ou do negócio.');
  if (value.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.email)) throw invalid('Informe um e-mail válido.');
  if (raw.phone !== undefined) {
    if (typeof raw.phone !== 'string' || raw.phone.length > 32 || /[^\d+().\s-]/.test(raw.phone)) throw invalid('Confira o telefone com DDD.');
    value.phone = raw.phone.replace(/\D/g, '');
    if (value.phone && !/^\d{10,13}$/.test(value.phone)) throw invalid('Confira o telefone com DDD.');
  }
  if (raw.personType !== undefined) value.personType = choice(raw.personType, ['not_defined', 'pf', 'pj']);
  if (raw.stage !== undefined) value.stage = choice(raw.stage, ['lead', 'contacted', 'proposal', 'paused', 'won', 'lost']);
  if (raw.nextContactAt !== undefined) {
    if (!validCrmContactAt(raw.nextContactAt)) throw invalid('Informe uma data e hora válidas para o retorno, no horário de São Paulo.');
    value.nextContactAt = raw.nextContactAt;
  }
  return value;
}
const output = (value, complete = true) => ({ ...Object.fromEntries(['id', 'name', 'personType', 'contactName', 'email', 'phone', 'stage', 'nextContactAt', 'notes', 'contactHistory', 'contactHistoryCount', 'source', 'createdAt', 'updatedAt'].map(key => [key, value[key]])), contactHistoryComplete: complete });
const defaults = (id, name, user, at, source = 'manual') => ({ id, name, personType: 'not_defined', contactName: '', email: '', phone: '', stage: 'lead', nextContactAt: '', notes: '', contactHistory: [], source, sourceKey: source === 'manual' ? '' : id, createdAt: at, updatedAt: at, createdBy: user.uid, updatedBy: user.uid });

/** Private commercial contacts; creating a prospect never provisions a paying tenant. */
export function createCrmProspectsService({ repository, now = Date.now } = {}) {
  const admin = async actor => { const user = await resolveActor(repository, actor); requireSuperadmin(user); return user; };
  const storage = () => { if (!['listCrmProspects', 'getCrmProspect', 'createCrmProspect', 'updateCrmProspect', 'importCrmProspects'].every(key => typeof repository?.[key] === 'function')) throw failure('Persistência de prospecção indisponível.', 'crm_prospects_unavailable', 503); };
  const audit = async (user, action, id, at) => { if (repository.appendAudit) await repository.appendAudit({ actorUid: user.uid, action, prospectId: id, at }); };
  return {
    async listAdmin(actor) {
      await admin(actor); storage();
      const rows = await repository.listCrmProspects();
      if (rows.length > 500) throw failure('Este volume exige paginação antes da consulta.', 'PAGINATION_REQUIRED', 503);
      const ids = new Set(rows.map(value => value.id)), missingCount = initial.filter(value => !ids.has(value.id)).length;
      return { prospects: rows.map(value => output(value, false)).sort((a, b) => (a.nextContactAt || '9999').localeCompare(b.nextContactAt || '9999') || a.name.localeCompare(b.name, 'pt-BR')), initialImport: { available: missingCount > 0, count: initial.length, missingCount, names: initial.map(value => value.name) }, commercialPolicy: { ...CRM_COMMERCIAL_POLICY }, timeZone: 'America/Sao_Paulo' };
    },
    async getAdmin(actor, id) {
      await admin(actor); storage(); assertId(id, 'Contato'); const value = await repository.getCrmProspect(id);
      if (!value) throw failure('Contato em prospecção não encontrado.', 'crm_prospect_not_found', 404);
      return output(value);
    },
    async createAdmin(actor, raw) {
      const user = await admin(actor); storage(); const at = new Date(now()).toISOString();
      const value = normalize(raw, defaults(randomUUID(), '', user, at));
      const saved = await repository.createCrmProspect(value, { actorUid: user.uid });
      await audit(user, 'crm.prospect_created', saved.id, at); return output(saved);
    },
    async saveAdmin(actor, id, raw) {
      const user = await admin(actor); storage(); assertId(id, 'Contato'); const at = new Date(now()).toISOString();
      const saved = await repository.updateCrmProspect(id, previous => ({ ...normalize(raw, previous), updatedAt: at, updatedBy: user.uid }), { actorUid: user.uid });
      await audit(user, 'crm.prospect_saved', id, at); return output(saved);
    },
    async importInitialAdmin(actor, raw) {
      const user = await admin(actor); storage();
      if (!plain(raw) || Object.keys(raw).length !== 1 || raw.confirm !== true) throw invalid('Confirme a inclusão da lista inicial de contatos.');
      const at = new Date(now()).toISOString(), values = initial.map(row => defaults(row.id, row.name, user, at, 'user_list_2026-12-03'));
      const result = await repository.importCrmProspects(values, { actorUid: user.uid });
      await audit(user, 'crm.prospects_initial_imported', 'user_list_2026-12-03', at); return result;
    },
    async registerContactAdmin(actor, id, raw) {
      const user = await admin(actor); storage(); assertId(id, 'Contato');
      if (!plain(raw) || Object.keys(raw).some(key => !['note', 'outcome', 'nextContactAt'].includes(key))) throw invalid('Informe somente o resumo, resultado e próximo retorno.');
      const note = text(raw.note, 2000), outcome = choice(raw.outcome, ['contacted', 'no_answer', 'rescheduled', 'declined']);
      if (note.length < 5 || !validCrmContactAt(raw.nextContactAt) || outcome === 'rescheduled' && !raw.nextContactAt) throw invalid('Registre ao menos cinco caracteres e confira o próximo retorno.');
      const at = new Date(now()).toISOString(), entry = { id: randomUUID(), note, outcome, nextContactAt: raw.nextContactAt, at, actorUid: user.uid };
      const saved = await repository.updateCrmProspect(id, previous => {
        if (previous.contactHistory.length >= 100) throw failure('O histórico exige paginação antes de registrar novos contatos.', 'CRM_CONTACT_HISTORY_LIMIT', 503);
        const stage = outcome === 'declined' ? 'lost' : ['lead', 'lost', 'paused'].includes(previous.stage) && ['contacted', 'rescheduled'].includes(outcome) ? 'contacted' : previous.stage;
        return { ...previous, stage, nextContactAt: raw.nextContactAt, contactHistory: [...previous.contactHistory, entry], updatedAt: at, updatedBy: user.uid };
      }, { actorUid: user.uid });
      await audit(user, 'crm.prospect_contact_registered', id, at); return output(saved);
    },
  };
}
