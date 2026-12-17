import { createHash, randomUUID } from 'node:crypto';
import { createMemoryPlatformRecords, createFirestorePlatformRecords } from './platform-records.js';
import { createMemoryTenantRecords, createFirestoreTenantRecords } from './tenant-records.js';
import { createMemoryTenantAiBudget, createFirestoreTenantAiBudget } from './tenant-ai-budget.js';
import { createMemoryTenantBrandingRecords, createFirestoreTenantBrandingRecords } from './tenant-branding-records.js';
import { PUBLIC_BRANDING_FIELDS, publicTenantLogo } from './tenant-branding-view.js';
import { createMemoryProfileAiRevisions, createFirestoreProfileAiRevisions } from './profile-ai-revisions-records.js';
import { createMemoryTenantAccessRecords, createFirestoreTenantAccessRecords } from './tenant-access-records.js';
import { createMemoryCatalogueTriageRecords, createFirestoreCatalogueTriageRecords } from './catalogue-triage-records.js';
import { createMemoryAmbassadorRecords, createFirestoreAmbassadorRecords } from './ambassador-records.js';
import { createMemoryCityResearchRecords, createFirestoreCityResearchRecords } from './city-research-records.js';
import { createMemoryPartnerManagementRecords, createFirestorePartnerManagementRecords } from './partner-management-records.js';
import {createMemoryDayWorkRecords, createFirestoreDayWorkRecords} from './day-work-records.js';
import {commercialDate,COMMERCIAL_TRIAL_DAYS} from './commercial-access.js';

const copy = value => value == null ? null : structuredClone(value);
const validId = value => {
  if (typeof value !== 'string' || !/^[A-Za-z0-9_-]{1,128}$/.test(value)) throw Object.assign(new Error('Identificador inválido.'), { status: 422, code: 'INVALID_ID' });
  return value;
};
const conflict = () => Object.assign(new Error('Este cadastro já existe.'), { status: 409, code: 'ALREADY_EXISTS' });
const missing = () => Object.assign(new Error('Cliente não encontrado.'), { status: 404, code: 'TENANT_NOT_FOUND' });
const invalidRecord = () => Object.assign(new Error('Registro inválido para persistência.'), { status: 422, code: 'INVALID_RECORD' });
const publicChatRange = options => {
  const date = value => typeof value === 'string' && /^20\d\d-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value;
  if (!options || Object.keys(options).some(key => !['from', 'to'].includes(key)) || !date(options.from) || !date(options.to) || options.from > options.to || (Date.parse(options.to) - Date.parse(options.from)) / 86400000 >= 366) throw invalidRecord();
  return options;
};
const identityConflict = () => Object.assign(new Error('A identidade deste registro não corresponde ao caminho solicitado.'), { status: 409, code: 'IDENTITY_MISMATCH' });
const plain = value => value && typeof value === 'object' && !Array.isArray(value) && [Object.prototype, null].includes(Object.getPrototypeOf(value));
export const NAGABOT_NAMESPACE = 'nagabot/main';

// Firestore rejects undefined values. Omit optional object fields explicitly;
// undefined array entries, cycles and class instances are invalid domain data.
function record(value) {
  const seen = new Set();
  const visit = item => {
    if (item === null || typeof item === 'string' || typeof item === 'boolean') return item;
    if (typeof item === 'number' && Number.isFinite(item)) return item;
    if (!item || typeof item !== 'object' || seen.has(item) || !Array.isArray(item) && !plain(item)) throw invalidRecord();
    seen.add(item);
    try {
      if (Array.isArray(item)) return [...item].map(entry => { if (entry === undefined) throw invalidRecord(); return visit(entry); });
      return Object.fromEntries(Object.entries(item).filter(([, entry]) => entry !== undefined).map(([name, entry]) => [name, visit(entry)]));
    } finally { seen.delete(item); }
  };
  if (!plain(value)) throw invalidRecord();
  const next = visit(value);
  if (Buffer.byteLength(JSON.stringify(next)) > 900000) throw invalidRecord();
  return next;
}

function tenantRecord(value, id) {
  if (!plain(value) || value.id !== validId(id) || value.tenantId !== undefined && value.tenantId !== id) throw identityConflict();
  return value;
}
function userRecord(value, uid) {
  if (!plain(value) || value.uid !== validId(uid) || value.id !== undefined && value.id !== uid) throw identityConflict();
  return value;
}
function integrationRecord(value, tid, kind, provider, previous) {
  validId(tid); validId(kind); validId(provider);
  if (!plain(value) || value.tenantId !== tid || value.kind !== kind || value.provider !== provider || previous && value.id !== previous.id) throw identityConflict();
  validId(value.id);
  return value;
}
function businessRecord(value, id) {
  if (!plain(value) || value.id !== validId(id)) throw identityConflict();
  return value;
}
const crmFields = ['id', 'tenantId', 'personType', 'legalName', 'contactName', 'email', 'phone', 'billingAddress', 'stage', 'partnerStatus', 'isFeatured', 'paymentMethod', 'nextContactDate', 'notes', 'commercialStartDate', 'commercialPaidUntil', 'commercialPaymentNote', 'trialStartedAt', 'trialEndsAt', 'documentMasked', 'documentVersion', 'sealedDocument', 'createdAt', 'updatedAt', 'updatedBy'];
function crmRecord(value, id) {
  if (!plain(value) || value.id !== validId(id) || value.tenantId !== id) throw identityConflict();
  if (Object.keys(value).some(key => !crmFields.includes(key))) throw invalidRecord();
  if (!['pf', 'pj'].includes(value.personType) || !['lead', 'contacted', 'proposal', 'active', 'paused'].includes(value.stage) || !['inactive', 'active'].includes(value.partnerStatus) || typeof value.isFeatured !== 'boolean' || value.isFeatured && value.partnerStatus !== 'active' || !['boleto', 'pix', 'credit_card', 'not_defined'].includes(value.paymentMethod)) throw invalidRecord();
  const sizes = { legalName: 160, contactName: 120, email: 254, phone: 13, nextContactDate: 10, notes: 2000 };
  if (Object.entries(sizes).some(([key, max]) => typeof value[key] !== 'string' || value[key].length > max)) throw invalidRecord();
  if (value.commercialStartDate !== undefined && !billingDate(value.commercialStartDate)) throw invalidRecord();
  if (value.commercialPaidUntil !== undefined && value.commercialPaidUntil !== '' && !commercialDate(value.commercialPaidUntil) || value.commercialPaymentNote !== undefined && (typeof value.commercialPaymentNote !== 'string' || value.commercialPaymentNote.length > 500) || value.commercialPaidUntil && !value.commercialPaymentNote?.trim()) throw invalidRecord();
  if (value.trialStartedAt !== undefined || value.trialEndsAt !== undefined) {
    if (!observedDate(value.trialStartedAt) || !observedDate(value.trialEndsAt) || Date.parse(value.trialEndsAt) - Date.parse(value.trialStartedAt) !== COMMERCIAL_TRIAL_DAYS * 86400000) throw invalidRecord();
  }
  if (value.billingAddress !== undefined) {
    const address = value.billingAddress, limits = { street: 120, number: 20, district: 80, city: 100, state: 2, zipcode: 8, complement: 80 };
    if (!plain(address) || Object.keys(address).some(key => !Object.hasOwn(limits, key)) || Object.entries(limits).some(([key, max]) => typeof address[key] !== 'string' || address[key].length > max)) throw invalidRecord();
  }
  if (value.sealedDocument) {
    const wire = value.sealedDocument;
    if (!plain(wire) || Object.keys(wire).some(key => !['schema', 'algorithm', 'iv', 'tag', 'ciphertext'].includes(key)) || wire.schema !== 1 || wire.algorithm !== 'aes-256-gcm' || ![wire.iv, wire.tag, wire.ciphertext].every(item => typeof item === 'string' && /^[A-Za-z0-9+/]+={0,2}$/.test(item)) || Buffer.from(wire.iv, 'base64').length !== 12 || Buffer.from(wire.tag, 'base64').length !== 16 || wire.ciphertext.length > 512) throw invalidRecord();
    validId(value.documentVersion);
    if (!(value.personType === 'pf' ? /^\*\*\*\.\*\*\*\.\*\*\*-\d{2}$/ : /^\*\*\.\*\*\*\.\*\*\*\/\*\*\*\*-\d{2}$/).test(value.documentMasked)) throw invalidRecord();
  } else if (value.sealedDocument !== null || value.documentVersion !== '' || value.documentMasked !== '') throw invalidRecord();
  return value;
}
function publicPartnerRecord(value, id) {
  if (!plain(value) || value.id !== validId(id) || value.tenantId !== id || !['inactive', 'active'].includes(value.partnerStatus) || typeof value.isFeatured !== 'boolean') throw identityConflict();
  return { tenantId: id, partnerStatus: value.partnerStatus, isFeatured: value.isFeatured, ...(value.commercialPaidUntil?{commercialPaidUntil:value.commercialPaidUntil}:{}), ...(value.trialStartedAt?{trialStartedAt:value.trialStartedAt,trialEndsAt:value.trialEndsAt}:{}) };
}
const prospectFields = ['id', 'name', 'personType', 'contactName', 'email', 'phone', 'stage', 'nextContactAt', 'notes', 'contactHistory', 'contactHistoryCount', 'lastContact', 'source', 'sourceKey', 'createdAt', 'updatedAt', 'createdBy', 'updatedBy'];
const prospectWithSummary = value => ({ ...value, contactHistoryCount: value.contactHistory?.length, lastContact: value.contactHistory?.at(-1) || null });
const prospectMissing = () => Object.assign(new Error('Contato em prospecção não encontrado.'), { status: 404, code: 'crm_prospect_not_found' });
const prospectContactAt = value => value === '' || typeof value === 'string' && /^20\d{2}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d$/.test(value) && billingDate(value.slice(0, 10));
const prospectActor = (actor, uid) => { if (!actor || actor.uid !== uid || actor.status !== 'active' || actor.platformRole !== 'superadmin') throw Object.assign(new Error('Esta ação exige o administrador geral.'), { status: 403, code: 'superadmin_required' }); };
function prospectRecord(value, id, previous) {
  if (!plain(value) || value.id !== validId(id) || Object.keys(value).some(key => !prospectFields.includes(key))) throw identityConflict();
  if (!['not_defined', 'pf', 'pj'].includes(value.personType) || !['lead', 'contacted', 'proposal', 'paused', 'won', 'lost'].includes(value.stage) || !['manual', 'partner_referral', 'user_list_2026-12-03'].includes(value.source)) throw invalidRecord();
  const sizes = { name: 160, contactName: 120, email: 254, phone: 13, nextContactAt: 16, notes: 2000, sourceKey: 128 };
  if (Object.entries(sizes).some(([key, max]) => typeof value[key] !== 'string' || value[key].length > max || /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(value[key])) || !value.name.trim() || !Array.isArray(value.contactHistory) || value.contactHistory.length > 100 || !observedDate(value.createdAt) || !observedDate(value.updatedAt)) throw invalidRecord();
  if (value.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.email) || value.phone && !/^\d{10,13}$/.test(value.phone) || value.nextContactAt && (!/^20\d{2}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d$/.test(value.nextContactAt) || !billingDate(value.nextContactAt.slice(0, 10)))) throw invalidRecord();
  validId(value.createdBy); validId(value.updatedBy);
  if (value.source === 'partner_referral') validId(value.sourceKey);
  if (value.source === 'user_list_2026-12-03' && value.sourceKey !== value.id || value.source === 'manual' && value.sourceKey !== '') throw invalidRecord();
  if (value.contactHistoryCount !== value.contactHistory.length || JSON.stringify(value.lastContact) !== JSON.stringify(value.contactHistory.at(-1) || null)) throw invalidRecord();
  for (const contact of value.contactHistory) {
    if (!plain(contact) || Object.keys(contact).some(key => !['id', 'note', 'outcome', 'nextContactAt', 'at', 'actorUid'].includes(key)) || typeof contact.note !== 'string' || contact.note.trim().length < 5 || contact.note.length > 2000 || /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(contact.note) || !['contacted', 'no_answer', 'rescheduled', 'declined'].includes(contact.outcome) || !observedDate(contact.at) || contact.nextContactAt !== undefined && !prospectContactAt(contact.nextContactAt)) throw invalidRecord();
    validId(contact.id); validId(contact.actorUid);
  }
  if (previous && (['id', 'source', 'sourceKey', 'createdAt', 'createdBy'].some(key => value[key] !== previous[key]) || value.contactHistory.length < previous.contactHistory.length || previous.contactHistory.some((entry, index) => JSON.stringify(entry) !== JSON.stringify(value.contactHistory[index])))) throw identityConflict();
  return value;
}
function prospectSummaryRecord(value, id) {
  if (!plain(value) || Object.hasOwn(value, 'contactHistory') || !Number.isSafeInteger(value.contactHistoryCount) || value.contactHistoryCount < 0 || value.contactHistoryCount > 100 || Boolean(value.lastContact) !== (value.contactHistoryCount > 0)) throw invalidRecord();
  const history = value.lastContact ? [value.lastContact] : [];
  // Validate projected identity/contact fields and the final entry, without loading
  // all historical notes for every row on the pipeline screen.
  prospectRecord({ ...value, contactHistory: history, contactHistoryCount: history.length }, id);
  return { ...value, contactHistory: history };
}
const prospectSummary = value => Object.fromEntries(Object.entries(value).filter(([key]) => key !== 'contactHistory'));
function subscriptionRecord(value, id) {
  if (!plain(value) || value.tenantId !== validId(id) || value.provider !== 'ipag' || !['sandbox', 'production'].includes(value.environment)) throw identityConflict();
  if (value.externalSubscriptionId && (typeof value.externalSubscriptionId !== 'string' || !/^\d{1,30}$/.test(value.externalSubscriptionId))) throw invalidRecord();
  return value;
}
const billingBindingKey = value => value.externalSubscriptionId ? value.environment + '-' + value.externalSubscriptionId : null;
const billingLinked = () => Object.assign(new Error('Esta assinatura iPag já está vinculada a outro cliente.'), { status: 409, code: 'billing_subscription_already_linked' });
const invoiceStatuses = ['pending', 'paid', 'overdue', 'refunded', 'partially_refunded', 'cancelled', 'failed', 'requires_review'];
const numericReference = value => typeof value === 'string' && /^[1-9]\d{0,19}$/.test(value);
const billingDate = value => value === '' || typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value;
const observedDate = value => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(value) && Number.isFinite(Date.parse(value)) && new Date(value).toISOString() === value;
const billingEventKey = value => createHash('sha256').update(JSON.stringify(['ipag', value.environment, value.tenantId, value.externalSubscriptionId, value.invoice.number])).digest('hex');
function billingEventRecord(value, documentId) {
  if (!plain(value) || value.provider !== 'ipag' || !['sandbox', 'production'].includes(value.environment) || value.source !== 'subscription_sync' || typeof value.configMatched !== 'boolean') throw invalidRecord();
  validId(value.tenantId);
  if (!numericReference(value.externalSubscriptionId) || !numericReference(value.externalCustomerId) || value.externalPlanId !== '' && !numericReference(value.externalPlanId) || !observedDate(value.observedAt)) throw invalidRecord();
  const invoice = value.invoice;
  if (!plain(invoice) || !Number.isSafeInteger(invoice.number) || invoice.number < 1 || !invoiceStatuses.includes(invoice.status) || invoice.currency !== 'BRL' || !billingDate(invoice.dueDate) || !billingDate(invoice.paidAt) || invoice.transactionId !== '' && !numericReference(invoice.transactionId)) throw invalidRecord();
  if (![invoice.amountCents, invoice.paidAmountCents].every(amount => Number.isSafeInteger(amount) && amount >= 0 && amount <= 100_000_000)) throw invalidRecord();
  // Persist a closed schema, never a provider body, CPF, card data or free text.
  const next = { id: billingEventKey(value), tenantId: value.tenantId, provider: 'ipag', environment: value.environment,
    externalSubscriptionId: value.externalSubscriptionId, externalCustomerId: value.externalCustomerId, externalPlanId: value.externalPlanId,
    source: 'subscription_sync', configMatched: value.configMatched,
    invoice: Object.fromEntries(['number', 'status', 'amountCents', 'paidAmountCents', 'currency', 'dueDate', 'paidAt', 'transactionId'].map(key => [key, invoice[key]])),
    firstObservedAt: value.firstObservedAt ?? value.observedAt, observedAt: value.observedAt };
  if (!observedDate(next.firstObservedAt) || next.firstObservedAt > next.observedAt) throw invalidRecord();
  if (value.id !== undefined && value.id !== next.id || documentId !== undefined && documentId !== next.id) throw identityConflict();
  return next;
}
function billingEventOptions({ tenantId, limit = 1000 } = {}) {
  if (tenantId !== undefined) validId(tenantId);
  if (!Number.isInteger(limit) || limit < 1 || limit > 5000) throw invalidRecord();
  return { tenantId, limit };
}
const paginationRequired = () => Object.assign(new Error('Este volume exige paginação antes da consulta.'), { status: 503, code: 'PAGINATION_REQUIRED' });
function mergeBillingEvent(previous, value) {
  const next = billingEventRecord(value);
  if (!previous) return next;
  const current = billingEventRecord(previous, next.id);
  if (current.externalCustomerId !== next.externalCustomerId) throw identityConflict();
  // A slower concurrent sync must not overwrite an observation from the future.
  if (current.observedAt > next.observedAt) return current;
  return { ...next, firstObservedAt: current.firstObservedAt };
}

// The local charge key is independent of the provider reference. It remains
// reserved after an uncertain response, including across processes/restarts.
const boletoKey = value => createHash('sha256').update(JSON.stringify([value.tenantId, value.period, value.environment])).digest('hex');
const canonical = value => Array.isArray(value) ? value.map(canonical) : plain(value) ? Object.fromEntries(Object.keys(value).sort().map(key => [key, canonical(value[key])])) : value;
export const platformBoletoProfileHash = (tenant, crm) => createHash('sha256').update(JSON.stringify(canonical([tenant, crm]))).digest('hex');
const boletoStatuses = ['draft', 'issuing', 'pending', 'requires_review', 'needs_reconciliation', 'paid', 'cancelled', 'failed', 'disputed'];
const boletoFields = ['id', 'tenantId', 'tenantName', 'provider', 'environment', 'period', 'amountCents', 'dueDate', 'description', 'reference', 'documentMasked', 'customerVersion', 'sealedCustomer', 'profileHash', 'configHash', 'status', 'expiresAt', 'createdAt', 'updatedAt', 'createdBy', 'issuedBy', 'lastErrorCode', 'result', 'reconciliation', 'reconciliationAttempt'];
const boletoImmutable = ['id', 'tenantId', 'tenantName', 'provider', 'environment', 'period', 'amountCents', 'dueDate', 'description', 'reference', 'documentMasked', 'customerVersion', 'sealedCustomer', 'profileHash', 'configHash', 'expiresAt', 'createdAt', 'createdBy'];
function boletoRecord(value, id = value?.id, previous) {
  if (!plain(value) || value.id !== validId(id) || Object.keys(value).some(key => !boletoFields.includes(key))) throw invalidRecord();
  validId(value.tenantId); validId(value.createdBy); validId(value.customerVersion);
  if (value.issuedBy !== null) validId(value.issuedBy);
  if (value.provider !== 'ipag' || !['sandbox', 'production'].includes(value.environment) || !/^20\d{2}-(?:0[1-9]|1[0-2])$/.test(value.period) || !Number.isSafeInteger(value.amountCents) || value.amountCents < 1 || value.amountCents > 100_000_000 || !billingDate(value.dueDate) || !value.dueDate || !boletoStatuses.includes(value.status)) throw invalidRecord();
  if (typeof value.tenantName !== 'string' || value.tenantName.length > 160 || typeof value.description !== 'string' || value.description.length < 1 || value.description.length > 160 || /[\x00-\x1f\x7f]/.test(value.description) || typeof value.reference !== 'string' || !/^[a-f0-9]{16}$/.test(value.reference)) throw invalidRecord();
  if (!['profileHash', 'configHash'].every(key => typeof value[key] === 'string' && /^[a-f0-9]{64}$/.test(value[key])) || !['expiresAt', 'createdAt', 'updatedAt'].every(key => observedDate(value[key])) || !['', 'boleto_issue_rejected', 'boleto_reconciliation_required'].includes(value.lastErrorCode)) throw invalidRecord();
  if (typeof value.documentMasked !== 'string' || !/^(?:\*\*\*\.\*\*\*\.\*\*\*-|\*\*\.\*\*\*\.\*\*\*\/\*\*\*\*-)\d{2}$/.test(value.documentMasked)) throw invalidRecord();
  const wire = value.sealedCustomer;
  if (!plain(wire) || Object.keys(wire).some(key => !['schema', 'algorithm', 'iv', 'tag', 'ciphertext'].includes(key)) || wire.schema !== 1 || wire.algorithm !== 'aes-256-gcm' || ![wire.iv, wire.tag, wire.ciphertext].every(item => typeof item === 'string' && /^[A-Za-z0-9+/]+={0,2}$/.test(item)) || Buffer.from(wire.iv, 'base64').length !== 12 || Buffer.from(wire.tag, 'base64').length !== 16 || wire.ciphertext.length > 16000) throw invalidRecord();
  if (value.result !== null) {
    const result = value.result, fields = ['externalId', 'paymentUrl', 'digitableLine', 'barcode'];
    if (!plain(result) || Object.keys(result).some(key => !fields.includes(key)) || fields.some(key => typeof result[key] !== 'string') || !/^[1-9]\d{0,29}$/.test(result.externalId) || result.paymentUrl.length > 2048 || !/^\d{0,60}$/.test(result.digitableLine) || !/^\d{0,60}$/.test(result.barcode)) throw invalidRecord();
    if (result.paymentUrl) { let url; try { url = new URL(result.paymentUrl); } catch { throw invalidRecord(); } if (url.protocol !== 'https:' || url.username || url.password) throw invalidRecord(); }
  }
  if (value.reconciliation !== undefined && value.reconciliation !== null) {
    const item = value.reconciliation, fields = ['at', 'source', 'statusCode', 'capturedAmountCents', 'paymentConfirmed', 'providerUpdatedAt', 'lastCallbackHash', 'firstPaymentConfirmedAt'];
    if (!plain(item) || Object.keys(item).some(key => !fields.includes(key)) || !observedDate(item.at) || !['admin', 'callback'].includes(item.source) || !Number.isInteger(item.statusCode) || item.statusCode < 1 || item.statusCode > 99 || !Number.isSafeInteger(item.capturedAmountCents) || item.capturedAmountCents < 0 || item.capturedAmountCents > 100_000_000 || typeof item.paymentConfirmed !== 'boolean' || typeof item.providerUpdatedAt !== 'string' || item.providerUpdatedAt !== '' && !/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(item.providerUpdatedAt) || typeof item.lastCallbackHash !== 'string' || !/^(?:[a-f0-9]{64})?$/.test(item.lastCallbackHash)) throw invalidRecord();
    if (item.paymentConfirmed && (value.environment !== 'production' || value.status !== 'paid' || item.statusCode !== 8 || item.capturedAmountCents !== value.amountCents)) throw invalidRecord();
    if (item.firstPaymentConfirmedAt !== undefined && item.firstPaymentConfirmedAt !== '' && !observedDate(item.firstPaymentConfirmedAt)) throw invalidRecord();
  }
  if (value.status === 'paid' && (!value.reconciliation || value.reconciliation.statusCode !== 8 || value.reconciliation.capturedAmountCents !== value.amountCents)) throw invalidRecord();
  if (value.reconciliationAttempt !== undefined && value.reconciliationAttempt !== null) {
    const item = value.reconciliationAttempt;
    if (!plain(item) || Object.keys(item).some(key => !['token', 'at'].includes(key)) || !observedDate(item.at) || typeof item.token !== 'string' || item.token !== '' && !/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(item.token)) throw invalidRecord();
  }
  if (previous && boletoImmutable.some(key => JSON.stringify(canonical(previous[key])) !== JSON.stringify(canonical(value[key])))) throw identityConflict();
  return value;
}
function reserveBoleto(current, { at, actorUid, profileHash }, tenantValue, crmValue, actor) {
  if (current.status !== 'draft') return false;
  if (!actor || actor.uid !== actorUid || actor.status !== 'active' || actor.platformRole !== 'superadmin') throw Object.assign(new Error('Esta ação exige o administrador geral.'), { status: 403, code: 'superadmin_required' });
  if (!observedDate(at) || current.expiresAt <= at) throw Object.assign(new Error('A prévia expirou. Gere uma nova prévia.'), { status: 422, code: 'boleto_preview_expired' });
  if (current.profileHash !== profileHash || current.profileHash !== platformBoletoProfileHash(tenantValue, crmValue)) throw Object.assign(new Error('O cadastro foi alterado. Gere uma nova prévia.'), { status: 422, code: 'boleto_preview_changed' });
  return true;
}
function finishBoleto(previous, fn) {
  if (previous.status !== 'issuing') return previous;
  const next = record(fn(copy(previous))); boletoRecord(next, previous.id, previous);
  if (!['draft', 'pending', 'requires_review', 'needs_reconciliation'].includes(next.status)) throw invalidRecord();
  return next;
}
function updateBoleto(previous, fn) {
  if (previous.status === 'draft') throw Object.assign(new Error('Emita o boleto antes de consultar a transação.'), { status: 409, code: 'boleto_not_issued' });
  const next = record(fn(copy(previous)));
  if (next.status === 'draft' || next.issuedBy !== previous.issuedBy) throw identityConflict();
  boletoRecord(next, previous.id, previous);
  return next;
}
function boletoReference(reference, environment) {
  if (typeof reference !== 'string' || !/^[a-f0-9]{16}$/.test(reference) || !['sandbox', 'production'].includes(environment)) throw invalidRecord();
}

/** Only for explicit local demonstration/tests. No disk or external services. */
export function createMemoryRepository() {
  const tenants = new Map(), users = new Map(), integrations = new Map(), businesses = new Map(), audit = [], revocations = new Map();
  const subscriptions = new Map(), billingBindings = new Map(), billingEvents = new Map(), tenantCrm = new Map(), boletos = new Map(), boletoBindings = new Map(), prospects = new Map();
  let queue = Promise.resolve();
  const serial = work => { const next = queue.then(work); queue = next.catch(() => {}); return next; };
  const key = (tenantId, kind, provider) => [tenantId, kind, provider].map(validId).join('/');
  const updateSubscription = (id, fn) => serial(async () => {
    validId(id);
    const previous = subscriptions.has(id) ? subscriptionRecord(copy(subscriptions.get(id)), id) : null;
    const next = record(await fn(previous)); subscriptionRecord(next, id);
    const binding = billingBindingKey(next);
    if (binding && billingBindings.has(binding) && billingBindings.get(binding) !== id) throw billingLinked();
    if (binding) billingBindings.set(binding, id);
    subscriptions.set(id, next); return copy(next);
  });
  const updateCrm = (id, fn) => serial(async () => {
    validId(id); if (!tenants.has(id)) throw missing();
    const previous = tenantCrm.has(id) ? crmRecord(copy(tenantCrm.get(id)), id) : null;
    const next = record(await fn(previous)); crmRecord(next, id);
    if (!previous && tenantCrm.size >= 500) throw paginationRequired();
    tenantCrm.set(id, next); return copy(next);
  });
  const platformRecords = createMemoryPlatformRecords({ serial, record, validId, users, tenants, tenantCrm, tenantRecord, userRecord, crmRecord });
  const workspaceRecords = new Map();
  const partnerRecords = createMemoryPartnerManagementRecords({serial, users, tenants, businesses, tenantCrm});
  return {
    provider: 'memory-demo',
    ...platformRecords,
    ...createMemoryCatalogueTriageRecords({ serial, users, businesses }),
    ...createMemoryAmbassadorRecords({ serial, users }),
    ...createMemoryCityResearchRecords({ serial, users }),
    ...partnerRecords,
    ...createMemoryDayWorkRecords({serial, users, tenants, tenantCrm, subscriptions, getManager:partnerRecords.getPartnerManager}),
    ...createMemoryTenantRecords({ serial, record, users, tenants, workspaceRecords }),
    ...createMemoryTenantAiBudget({ serial, record, users, tenants, workspaceRecords }),
    ...createMemoryTenantBrandingRecords({ serial, record, users, tenants }),
    ...createMemoryProfileAiRevisions({ serial, record, users, tenants, workspaceRecords }),
    ...createMemoryTenantAccessRecords({ serial, record, validId, users, tenants, tenantCrm, tenantRecord, userRecord, crmRecord, getRegistration: platformRecords.getClientRegistration }),
    publicChatUsageAvailable: false,
    async listPublicChatUsage(options) { publicChatRange(options); return []; },
    async getTenant(id) { return copy(tenants.get(validId(id))); },
    publishTenantProfile(id, { actorUid, expectedVersion, build }) { return serial(() => {
      validId(id); const actor = users.get(validId(actorUid)); prospectActor(actor, actorUid);
      const current = copy(tenants.get(id)); if (!current) throw missing();
      const previous = businesses.get('tenant-' + id);
      if (current.status !== 'active' || current.businessProfile?.version !== expectedVersion) throw Object.assign(new Error('O perfil foi alterado. Atualize a revisão.'), { status: 409, code: 'profile_version_conflict' });
      if (current.businessProfile.status === 'published' && current.catalogueBusinessId === 'tenant-' + id && previous?.profileVersion === expectedVersion) return { tenant: current, business: copy(previous) };
      if (current.businessProfile.status !== 'submitted') throw Object.assign(new Error('Envie o perfil para revisão antes de publicar.'), { status: 409, code: 'profile_not_submitted' });
      const output = build(current), next = record(output.tenant), publicBusiness = record(output.business);
      tenantRecord(next, id); businessRecord(publicBusiness, 'tenant-' + id);
      if (next.catalogueBusinessId !== publicBusiness.id || publicBusiness.tenantId !== id || publicBusiness.profileVersion !== expectedVersion) throw identityConflict();
      tenants.set(id, next); businesses.set(publicBusiness.id, publicBusiness); return copy({ tenant: next, business: publicBusiness });
    }); },
    async listTenants() { return [...tenants.values()].map(copy); },
    createTenant(value) { return serial(() => { const next = record(value), id = validId(next.id); tenantRecord(next, id); if (tenants.has(id)) throw conflict(); tenants.set(id, next); return copy(next); }); },
    updateTenant(id, fn) { return serial(async () => { validId(id); if (!tenants.has(id)) throw missing(); const current = tenantRecord(copy(tenants.get(id)), id), next = record(await fn(current)); tenantRecord(next, id); tenants.set(id, next); return copy(next); }); },
    async getUser(uid) { return copy(users.get(validId(uid))); },
    async listUsers() { return [...users.values()].map(copy); },
    putUser(uid, value) { return serial(() => { validId(uid); if (value?.uid !== undefined && value.uid !== uid) throw identityConflict(); const next = record({ ...value, uid }); userRecord(next, uid); if (users.has(uid)) userRecord(users.get(uid), uid); users.set(uid, next); return copy(next); }); },
    async getIntegration(tid, kind, provider) { return copy(integrations.get(key(tid, kind, provider))); },
    async listIntegrations(tid) { validId(tid); return [...integrations.entries()].filter(([id]) => id.startsWith(tid + '/')).map(([, value]) => copy(value)); },
    putIntegration(tid, kind, provider, value) { return serial(() => { const id = key(tid, kind, provider), next = record(value), previous = integrations.get(id); if (previous) integrationRecord(previous, tid, kind, provider); integrationRecord(next, tid, kind, provider, previous); integrations.set(id, next); return copy(next); }); },
    async getBusiness(id) { return copy(businesses.get(validId(id))); },
    async listBusinesses() { return [...businesses.values()].map(copy); },
    putBusiness(id, value) { return serial(() => { const next = record(value); businessRecord(next, id); if (businesses.has(id)) businessRecord(businesses.get(id), id); businesses.set(id, next); return copy(next); }); },
    async getTenantCrm(id) { validId(id); const value = tenantCrm.get(id); return value ? copy(crmRecord(value, id)) : null; },
    async listTenantCrm() { if (tenantCrm.size > 500) throw paginationRequired(); return [...tenantCrm.entries()].map(([id, value]) => copy(crmRecord(value, id))); },
    putTenantCrm: (id, value) => updateCrm(id, () => value),
    updateTenantCrm: updateCrm,
    async listCrmProspects() { if (prospects.size > 500) throw paginationRequired(); return [...prospects.entries()].map(([id, value]) => copy(prospectSummaryRecord(prospectSummary(prospectRecord(value, id)), id))); },
    async getCrmProspect(id) { const value = prospects.get(validId(id)); return value ? copy(prospectRecord(value, id)) : null; },
    createCrmProspect(value, { actorUid }) { return serial(() => { prospectActor(users.get(actorUid), actorUid); const next = record(prospectWithSummary(value)); prospectRecord(next, next.id); if (prospects.has(next.id)) throw conflict(); if (prospects.size >= 500) throw paginationRequired(); prospects.set(next.id, next); return copy(next); }); },
    updateCrmProspect(id, fn, { actorUid }) { return serial(async () => { prospectActor(users.get(actorUid), actorUid); const current = prospects.get(validId(id)); if (!current) throw prospectMissing(); prospectRecord(current, id); const next = record(prospectWithSummary(await fn(copy(current)))); prospectRecord(next, id, current); prospects.set(id, next); return copy(next); }); },
    importCrmProspects(values, { actorUid }) { return serial(() => {
      prospectActor(users.get(actorUid), actorUid); const checked = values.map(value => { const next = record(prospectWithSummary(value)); return prospectRecord(next, next.id); });
      const missing = checked.filter(value => !prospects.has(value.id)); if (prospects.size + missing.length > 500) throw paginationRequired();
      for (const value of checked) if (prospects.has(value.id)) { const current = prospectRecord(prospects.get(value.id), value.id); if (current.source !== value.source || current.sourceKey !== value.sourceKey) throw identityConflict(); }
      for (const value of missing) prospects.set(value.id, value);
      return { created: missing.length, existing: checked.length - missing.length, total: checked.length };
    }); },
    async listPublicPartners() {
      if (tenantCrm.size > 500 || tenants.size > 500) throw paginationRequired();
      return [...tenantCrm.entries()].map(([id, value]) => publicPartnerRecord(value, id)).filter(value => value.partnerStatus === 'active' && tenants.get(value.tenantId)?.status === 'active').map(value => { const logo = publicTenantLogo(tenants.get(value.tenantId)); return { ...value, ...(logo ? { logo } : {}) }; });
    },
    async listPublicCommercialAccess() {
      const partners=await this.listPublicPartners();
      return partners.map(value=>{const s=subscriptions.get(value.tenantId);return{...value,...(s?{subscription:{environment:s.environment,status:s.status,paymentConfirmed:s.paymentConfirmed,nextDueDate:s.nextDueDate}}:{})};});
    },
    async getPlatformSubscription(id) { validId(id); const value = subscriptions.get(id); return value ? copy(subscriptionRecord(value, id)) : null; },
    async listPlatformSubscriptions() { return [...subscriptions.entries()].map(([id,value]) => copy(subscriptionRecord(value,id))); },
    putPlatformSubscription: (id, value) => updateSubscription(id, () => value),
    updatePlatformSubscription: updateSubscription,
    upsertPlatformBillingEvent(value) { return serial(() => { const next = billingEventRecord(value), saved = mergeBillingEvent(billingEvents.get(next.id), next); billingEvents.set(saved.id, copy(saved)); return copy(saved); }); },
    async listPlatformBillingEvents(options) {
      const { tenantId, limit } = billingEventOptions(options), values = [...billingEvents.values()].filter(value => tenantId === undefined || value.tenantId === tenantId);
      if (values.length > limit) throw paginationRequired();
      return values.map(value => copy(billingEventRecord(value, value.id))).sort((a, b) => b.observedAt.localeCompare(a.observedAt) || a.id.localeCompare(b.id));
    },
    async getPlatformBoleto(id) { const value = boletos.get(validId(id)); return value ? copy(boletoRecord(value, id)) : null; },
    async findPlatformBoletoByReference(reference, environment) { boletoReference(reference, environment); const values = [...boletos.values()].filter(value => value.reference === reference && value.environment === environment); if (values.length > 1) throw identityConflict(); return values[0] ? copy(boletoRecord(values[0])) : null; },
    async listPlatformBoletos(options) {
      const { tenantId, limit } = billingEventOptions(options), values = [...boletos.values()].filter(value => tenantId === undefined || value.tenantId === tenantId);
      if (values.length > limit) throw paginationRequired();
      return values.map(value => copy(boletoRecord(value))).sort((a, b) => b.createdAt.localeCompare(a.createdAt) || a.id.localeCompare(b.id));
    },
    createPlatformBoleto(value) { return serial(() => { const next = record(value); boletoRecord(next); if (next.status !== 'draft') throw invalidRecord(); if (boletos.has(next.id)) throw conflict(); boletos.set(next.id, next); return copy(next); }); },
    reservePlatformBoleto(id, options) { return serial(() => {
      validId(id); const value = boletos.get(id); if (!value) throw invalidRecord(); const current = boletoRecord(copy(value), id);
      if (!reserveBoleto(current, options, tenants.get(current.tenantId), tenantCrm.get(current.tenantId), users.get(options.actorUid))) return { reserved: false, boleto: current };
      const key = boletoKey(current), binding = boletoBindings.get(key), existing = binding && boletos.get(binding);
      if (existing && existing.status !== 'draft') return { reserved: false, boleto: copy(boletoRecord(existing)) };
      const next = { ...current, status: 'issuing', issuedBy: options.actorUid, updatedAt: options.at, lastErrorCode: '' }; boletoRecord(next, id, current);
      boletoBindings.set(key, id); boletos.set(id, next); return { reserved: true, boleto: copy(next) };
    }); },
    finishPlatformBoleto(id, fn) { return serial(() => { const current = boletos.get(validId(id)); if (!current) throw invalidRecord(); boletoRecord(current, id); const next = finishBoleto(current, fn); boletos.set(id, next); return copy(next); }); },
    updatePlatformBoleto(id, fn) { return serial(() => { const current = boletos.get(validId(id)); if (!current) throw invalidRecord(); boletoRecord(current, id); const next = updateBoleto(current, fn); boletos.set(id, next); return copy(next); }); },
    async appendAudit(value) { audit.push(record({ ...value, id: randomUUID() })); },
    async revokeSession(digest, expiresAt) { revocations.set(validId(digest), expiresAt); },
    async isSessionRevoked(digest) { return revocations.has(validId(digest)); },
    async checkHealth() { return { provider: 'memory-demo', namespace: NAGABOT_NAMESPACE, status: 'ephemeral' }; },
    async close() {},
  };
}

/** All access is server-side; no shared agenteZanotto namespace. */
export function createFirestoreRepository(db) {
  if (!db || db.projectId === 'grupo-zanotto') throw Object.assign(new Error('Configure o Firestore autorizado para o Nagabot.'), { status: 503, code: 'FIREBASE_PROJECT_INVALID' });
  const root = db.collection('nagabot').doc('main');
  const tenant = id => root.collection('tenants').doc(validId(id));
  const user = uid => root.collection('users').doc(validId(uid));
  const business = id => root.collection('businesses').doc(validId(id));
  const catalogueState = root.collection('catalogueState').doc('main');
  const subscription = id => root.collection('platformSubscriptions').doc(validId(id));
  const crm = id => root.collection('tenantCrm').doc(validId(id));
  const prospect = id => root.collection('crmProspects').doc(validId(id));
  const boleto = id => root.collection('platformBoletos').doc(validId(id));
  const boletoBinding = value => root.collection('platformBoletoBindings').doc(boletoKey(value));
  let catalogueCache;
  const integration = (tid, kind, provider) => tenant(tid).collection('integrations').doc(`${validId(kind)}_${validId(provider)}`);
  const read = async (ref, validate) => { const doc = await ref.get(); return doc.exists ? validate(doc.data(), doc.id) : null; };
  const list = async (ref, validate) => { const result = await ref.limit(501).get(); if (result.size > 500) throw Object.assign(new Error('Este volume exige paginação antes da consulta.'), { status: 503, code: 'PAGINATION_REQUIRED' }); return result.docs.map(doc => validate(doc.data(), doc.id)); };
  const updateSubscription = (id, fn) => db.runTransaction(async tx => {
    const ref = subscription(id), snapshot = await tx.get(ref);
    const previous = snapshot.exists ? subscriptionRecord(snapshot.data(), id) : null;
    const next = record(await fn(previous)); subscriptionRecord(next, id);
    const binding = billingBindingKey(next);
    const bindingRef = binding ? root.collection('platformBillingBindings').doc(binding) : null;
    if (bindingRef) {
      const owner = await tx.get(bindingRef);
      if (owner.exists && owner.data().tenantId !== id) throw billingLinked();
    }
    // Ownership is retained if a subscription is unlinked later: historical
    // invoices must never become visible to a different customer by re-linking.
    if (bindingRef) tx.set(bindingRef, { tenantId: id, provider: 'ipag', environment: next.environment, externalSubscriptionId: next.externalSubscriptionId });
    tx.set(ref, next); return next;
  });
  const updateCrm = (id, fn) => db.runTransaction(async tx => {
    const ref = crm(id), tenantSnapshot = await tx.get(tenant(id)), snapshot = await tx.get(ref);
    if (!tenantSnapshot.exists) throw missing();
    tenantRecord(tenantSnapshot.data(), id);
    const previous = snapshot.exists ? crmRecord(snapshot.data(), id) : null;
    const next = record(await fn(previous)); crmRecord(next, id);
    tx.set(ref, next); return next;
  });
  return {
    provider: 'firestore',
    ...createFirestorePlatformRecords({ db, root, record, validId, tenantRecord, userRecord, crmRecord }),
    ...createFirestoreCatalogueTriageRecords({ db, root }),
    ...createFirestoreAmbassadorRecords({ db, root }),
    ...createFirestoreCityResearchRecords({ db, root }),
    ...createFirestorePartnerManagementRecords({ db, root }),
    ...createFirestoreDayWorkRecords({db, root}),
    ...createFirestoreTenantRecords({ db, root, record }),
    ...createFirestoreTenantAiBudget({ db, root, record }),
    ...createFirestoreTenantBrandingRecords({ db, root, record }),
    ...createFirestoreProfileAiRevisions({ db, root, record }),
    ...createFirestoreTenantAccessRecords({ db, root, record, validId, tenantRecord, userRecord, crmRecord }),
    getTenant: id => read(tenant(id), tenantRecord), listTenants: () => list(root.collection('tenants'), tenantRecord),
    publishTenantProfile(id, { actorUid, expectedVersion, build }) { return db.runTransaction(async tx => {
      const canonical = 'tenant-' + validId(id), reference = business(canonical);
      const [actorSnap, tenantSnap, publicSnap] = await Promise.all([tx.get(user(actorUid)), tx.get(tenant(id)), tx.get(reference)]);
      prospectActor(actorSnap.exists ? actorSnap.data() : null, actorUid);
      if (!tenantSnap.exists) throw missing(); const current = tenantRecord(tenantSnap.data(), id), previous = publicSnap.exists ? businessRecord(publicSnap.data(), canonical) : null;
      if (current.status !== 'active' || current.businessProfile?.version !== expectedVersion) throw Object.assign(new Error('O perfil foi alterado. Atualize a revisão.'), { status: 409, code: 'profile_version_conflict' });
      if (current.businessProfile.status === 'published' && current.catalogueBusinessId === canonical && previous?.profileVersion === expectedVersion) return { tenant: current, business: previous };
      if (current.businessProfile.status !== 'submitted') throw Object.assign(new Error('Envie o perfil para revisão antes de publicar.'), { status: 409, code: 'profile_not_submitted' });
      const output = build(current), next = record(output.tenant), publicBusiness = record(output.business);
      tenantRecord(next, id); businessRecord(publicBusiness, canonical);
      if (next.catalogueBusinessId !== canonical || publicBusiness.tenantId !== id || publicBusiness.profileVersion !== expectedVersion) throw identityConflict();
      tx.set(tenant(id), next); tx.set(reference, publicBusiness); tx.set(catalogueState, { revision: randomUUID(), updatedAt: publicBusiness.updatedAt }); catalogueCache = undefined; return { tenant: next, business: publicBusiness };
    }); },
    async createTenant(value) { const next = record(value); tenantRecord(next, next.id); try { await tenant(next.id).create(next); return next; } catch (error) { if (error.code === 6 || error.code === 'already-exists') throw conflict(); throw error; } },
    async updateTenant(id, fn) { return db.runTransaction(async tx => { const ref = tenant(id), snapshot = await tx.get(ref); if (!snapshot.exists) throw missing(); const current = tenantRecord(snapshot.data(), id), next = record(await fn(current)); tenantRecord(next, id); tx.set(ref, next); return next; }); },
    getUser: uid => read(user(uid), userRecord), listUsers: () => list(root.collection('users'), userRecord),
    async putUser(uid, value) { validId(uid); if (value?.uid !== undefined && value.uid !== uid) throw identityConflict(); const next = record({ ...value, uid }); userRecord(next, uid); return db.runTransaction(async tx => { const ref = user(uid), previous = await tx.get(ref); if (previous.exists) userRecord(previous.data(), uid); tx.set(ref, next); return next; }); },
    getIntegration: (tid, kind, provider) => read(integration(tid, kind, provider), value => integrationRecord(value, tid, kind, provider)),
    listIntegrations: tid => list(tenant(tid).collection('integrations'), (value, id) => { integrationRecord(value, tid, value.kind, value.provider); if (id !== `${value.kind}_${value.provider}`) throw identityConflict(); return value; }),
    async putIntegration(tid, kind, provider, value) { const next = record(value); integrationRecord(next, tid, kind, provider); return db.runTransaction(async tx => { const ref = integration(tid, kind, provider), previous = await tx.get(ref); if (previous.exists) integrationRecord(previous.data(), tid, kind, provider); integrationRecord(next, tid, kind, provider, previous.exists ? previous.data() : null); tx.set(ref, next); return next; }); },
    getBusiness: id => read(business(id), businessRecord),
    async listBusinesses() {
      // Read only catalogue overrides in pages, then share the in-process cache.
      // Bundled research never causes startup writes or overwrites editor changes.
      // A shared revision avoids re-reading thousands of imported documents on
      // every cache expiration. Both the editor and importer update it atomically.
      const before = await catalogueState.get();
      const revision = before.exists ? before.data().revision : null;
      if (revision && catalogueCache?.revision === revision) return copy(catalogueCache.records);
      const result = [];
      let cursor;
      for (;;) {
        let query = root.collection('businesses').orderBy('__name__').limit(250);
        if (cursor) query = query.startAfter(cursor);
        const batch = await query.get();
        result.push(...batch.docs.map(doc => businessRecord(doc.data(), doc.id)));
        if (batch.size < 250) {
          const after = await catalogueState.get();
          if (revision && after.exists && after.data().revision === revision) catalogueCache = { revision, records: copy(result) };
          return result;
        }
        if (result.length >= 10000) throw Object.assign(new Error('O catálogo exige uma consulta indexada para este volume.'), { status: 503, code: 'PAGINATION_REQUIRED' });
        cursor = batch.docs.at(-1);
      }
    },
    async putBusiness(id, value) { const next = record(value); businessRecord(next, id); return db.runTransaction(async tx => { const ref = business(id), previous = await tx.get(ref); if (previous.exists) businessRecord(previous.data(), id); tx.set(ref, next); tx.set(catalogueState, { revision: randomUUID(), updatedAt: new Date().toISOString() }); return next; }); },
    getTenantCrm: id => read(crm(id), crmRecord),
    listTenantCrm: () => list(root.collection('tenantCrm'), crmRecord),
    putTenantCrm: (id, value) => updateCrm(id, () => value),
    updateTenantCrm: updateCrm,
    listCrmProspects: () => list(root.collection('crmProspects').select(...prospectFields.filter(key => key !== 'contactHistory')), prospectSummaryRecord),
    getCrmProspect: id => read(prospect(id), prospectRecord),
    createCrmProspect(value, { actorUid }) { return db.runTransaction(async tx => {
      const next = record(prospectWithSummary(value)); prospectRecord(next, next.id);
      const ref = prospect(next.id), [actor, existing, all] = await Promise.all([tx.get(user(actorUid)), tx.get(ref), tx.get(root.collection('crmProspects').select('id').limit(501))]);
      prospectActor(actor.exists ? userRecord(actor.data(), actorUid) : null, actorUid); if (existing.exists) throw conflict(); if (all.size >= 500) throw paginationRequired();
      tx.set(ref, next); return next;
    }); },
    updateCrmProspect(id, fn, { actorUid }) { return db.runTransaction(async tx => {
      const ref = prospect(id), [actor, saved] = await Promise.all([tx.get(user(actorUid)), tx.get(ref)]);
      prospectActor(actor.exists ? userRecord(actor.data(), actorUid) : null, actorUid); if (!saved.exists) throw prospectMissing();
      const previous = prospectRecord(saved.data(), id), next = record(prospectWithSummary(await fn(copy(previous)))); prospectRecord(next, id, previous); tx.set(ref, next); return next;
    }); },
    importCrmProspects(values, { actorUid }) { return db.runTransaction(async tx => {
      const checked = values.map(value => { const next = record(prospectWithSummary(value)); return prospectRecord(next, next.id); });
      const [actor, all, ...saved] = await Promise.all([tx.get(user(actorUid)), tx.get(root.collection('crmProspects').select('id').limit(501)), ...checked.map(value => tx.get(prospect(value.id)))]);
      prospectActor(actor.exists ? userRecord(actor.data(), actorUid) : null, actorUid);
      const missing = checked.filter((value, index) => !saved[index].exists); if (all.size + missing.length > 500) throw paginationRequired();
      for (let index = 0; index < saved.length; index++) if (saved[index].exists) { const current = prospectRecord(saved[index].data(), checked[index].id); if (current.source !== checked[index].source || current.sourceKey !== checked[index].sourceKey) throw identityConflict(); }
      for (const value of missing) tx.set(prospect(value.id), value);
      return { created: missing.length, existing: checked.length - missing.length, total: checked.length };
    }); },
    async listPublicPartners() {
      // Closed projections keep private CRM documents and contacts out of the public catalogue path.
      const [partners, tenants] = await Promise.all([
        list(root.collection('tenantCrm').select('id', 'tenantId', 'partnerStatus', 'isFeatured', 'commercialPaidUntil', 'trialStartedAt', 'trialEndsAt'), publicPartnerRecord),
        list(root.collection('tenants').select('id', 'status', ...PUBLIC_BRANDING_FIELDS), tenantRecord),
      ]);
      const active = new Map(tenants.filter(value => value.status === 'active').map(value => [value.id, value]));
      return partners.filter(value => value.partnerStatus === 'active' && active.has(value.tenantId)).map(value => { const logo = publicTenantLogo(active.get(value.tenantId)); return { ...value, ...(logo ? { logo } : {}) }; });
    },
    async listPublicCommercialAccess() {
      const partners=await this.listPublicPartners();
      const payments=await root.collection('platformSubscriptions').select('tenantId','environment','status','paymentConfirmed','nextDueDate').limit(501).get();
      if(payments.size>500)throw paginationRequired();
      const byId=new Map(payments.docs.map(doc=>[doc.id,doc.data()]));
      return partners.map(value=>{const s=byId.get(value.tenantId);return{...value,...(s?.tenantId===value.tenantId?{subscription:{environment:s.environment,status:s.status,paymentConfirmed:s.paymentConfirmed,nextDueDate:s.nextDueDate}}:{})};});
    },
    getPlatformSubscription: id => read(subscription(id), subscriptionRecord),
    listPlatformSubscriptions: () => list(root.collection('platformSubscriptions'), subscriptionRecord),
    putPlatformSubscription: (id, value) => updateSubscription(id, () => value),
    updatePlatformSubscription: updateSubscription,
    async upsertPlatformBillingEvent(value) {
      const next = billingEventRecord(value), ref = root.collection('platformBillingEvents').doc(next.id);
      return db.runTransaction(async tx => { const previous = await tx.get(ref), saved = mergeBillingEvent(previous.exists ? previous.data() : null, next); tx.set(ref, saved); return saved; });
    },
    async listPlatformBillingEvents(options) {
      const { tenantId, limit } = billingEventOptions(options);
      let query = root.collection('platformBillingEvents');
      if (tenantId !== undefined) query = query.where('tenantId', '==', tenantId);
      const result = await query.limit(limit + 1).get();
      if (result.size > limit) throw paginationRequired();
      return result.docs.map(doc => billingEventRecord(doc.data(), doc.id)).sort((a, b) => b.observedAt.localeCompare(a.observedAt) || a.id.localeCompare(b.id));
    },
    getPlatformBoleto: id => read(boleto(id), boletoRecord),
    async findPlatformBoletoByReference(reference, environment) {
      boletoReference(reference, environment);
      const result = await root.collection('platformBoletos').where('reference', '==', reference).limit(3).get();
      if (result.size > 2) throw identityConflict();
      const values = result.docs.map(doc => boletoRecord(doc.data(), doc.id)).filter(value => value.environment === environment);
      if (values.length > 1) throw identityConflict();
      return values[0] || null;
    },
    async listPlatformBoletos(options) {
      const { tenantId, limit } = billingEventOptions(options); let query = root.collection('platformBoletos');
      if (tenantId !== undefined) query = query.where('tenantId', '==', tenantId);
      const result = await query.limit(limit + 1).get(); if (result.size > limit) throw paginationRequired();
      return result.docs.map(doc => boletoRecord(doc.data(), doc.id)).sort((a, b) => b.createdAt.localeCompare(a.createdAt) || a.id.localeCompare(b.id));
    },
    createPlatformBoleto(value) {
      const next = record(value); boletoRecord(next); if (next.status !== 'draft') throw invalidRecord();
      return db.runTransaction(async tx => { const ref = boleto(next.id), previous = await tx.get(ref); if (previous.exists) throw conflict(); tx.set(ref, next); return next; });
    },
    reservePlatformBoleto(id, options) {
      return db.runTransaction(async tx => {
        const ref = boleto(id), previous = await tx.get(ref); if (!previous.exists) throw invalidRecord(); const current = boletoRecord(previous.data(), id);
        if (current.status !== 'draft') return { reserved: false, boleto: current };
        // All reads precede writes; no transaction spans a provider request.
        const [tenantSnapshot, crmSnapshot, actorSnapshot, binding] = await Promise.all([tx.get(tenant(current.tenantId)), tx.get(crm(current.tenantId)), tx.get(user(options.actorUid)), tx.get(boletoBinding(current))]);
        if (!reserveBoleto(current, options, tenantSnapshot.exists ? tenantRecord(tenantSnapshot.data(), current.tenantId) : null, crmSnapshot.exists ? crmRecord(crmSnapshot.data(), current.tenantId) : null, actorSnapshot.exists ? userRecord(actorSnapshot.data(), options.actorUid) : null)) return { reserved: false, boleto: current };
        if (binding.exists) {
          const ownerId = validId(binding.data().boletoId), existing = await tx.get(boleto(ownerId));
          if (!existing.exists) throw invalidRecord();
          const owned = boletoRecord(existing.data(), ownerId);
          if (boletoKey(owned) !== boletoKey(current)) throw identityConflict();
          if (owned.status !== 'draft') return { reserved: false, boleto: owned };
        }
        const next = { ...current, status: 'issuing', issuedBy: options.actorUid, updatedAt: options.at, lastErrorCode: '' }; boletoRecord(next, id, current);
        tx.set(boletoBinding(current), { tenantId: current.tenantId, period: current.period, environment: current.environment, boletoId: id }); tx.set(ref, next); return { reserved: true, boleto: next };
      });
    },
    finishPlatformBoleto(id, fn) {
      return db.runTransaction(async tx => { const ref = boleto(id), previous = await tx.get(ref); if (!previous.exists) throw invalidRecord(); const current = boletoRecord(previous.data(), id), next = finishBoleto(current, fn); tx.set(ref, next); return next; });
    },
    updatePlatformBoleto(id, fn) {
      return db.runTransaction(async tx => { const ref = boleto(id), previous = await tx.get(ref); if (!previous.exists) throw invalidRecord(); const current = boletoRecord(previous.data(), id), next = updateBoleto(current, fn); tx.set(ref, next); return next; });
    },
    publicChatUsageAvailable: true,
    async listPublicChatUsage(options) {
      const { from, to } = publicChatRange(options);
      const result = await root.collection('publicChatUsage').where('date', '>=', from).where('date', '<=', to).orderBy('date').select('date', 'requests').limit(366).get();
      return result.docs.map(doc => {
        const value = doc.data();
        if (value.date !== doc.id || value.date < from || value.date > to || !Number.isSafeInteger(value.requests) || value.requests < 0) throw invalidRecord();
        return { date: value.date, requests: value.requests };
      });
    },
    async appendAudit(value) { const id = randomUUID(); await root.collection('audit').doc(id).create(record({ ...value, id, at: new Date().toISOString() })); },
    async revokeSession(digest, expiresAt) { await root.collection('authSessionRevocations').doc(validId(digest)).set({ expiresAt }); },
    async isSessionRevoked(digest) { return (await root.collection('authSessionRevocations').doc(validId(digest)).get()).exists; },
    async checkHealth() { await root.get(); return { provider: 'firestore', namespace: NAGABOT_NAMESPACE, status: 'available' }; },
    async close() {},
  };
}
