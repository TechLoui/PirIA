import { createHash, randomUUID } from 'node:crypto';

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
const crmFields = ['id', 'tenantId', 'personType', 'legalName', 'contactName', 'email', 'phone', 'stage', 'partnerStatus', 'isFeatured', 'paymentMethod', 'nextContactDate', 'notes', 'documentMasked', 'documentVersion', 'sealedDocument', 'createdAt', 'updatedAt', 'updatedBy'];
function crmRecord(value, id) {
  if (!plain(value) || value.id !== validId(id) || value.tenantId !== id) throw identityConflict();
  if (Object.keys(value).some(key => !crmFields.includes(key))) throw invalidRecord();
  if (!['pf', 'pj'].includes(value.personType) || !['lead', 'contacted', 'proposal', 'active', 'paused'].includes(value.stage) || !['inactive', 'active'].includes(value.partnerStatus) || typeof value.isFeatured !== 'boolean' || value.isFeatured && value.partnerStatus !== 'active' || !['boleto', 'pix', 'credit_card', 'not_defined'].includes(value.paymentMethod)) throw invalidRecord();
  const sizes = { legalName: 160, contactName: 120, email: 254, phone: 13, nextContactDate: 10, notes: 2000 };
  if (Object.entries(sizes).some(([key, max]) => typeof value[key] !== 'string' || value[key].length > max)) throw invalidRecord();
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
  return { tenantId: id, partnerStatus: value.partnerStatus, isFeatured: value.isFeatured };
}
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

/** Only for explicit local demonstration/tests. No disk or external services. */
export function createMemoryRepository() {
  const tenants = new Map(), users = new Map(), integrations = new Map(), businesses = new Map(), audit = [], revocations = new Map();
  const subscriptions = new Map(), billingBindings = new Map(), billingEvents = new Map(), tenantCrm = new Map();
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
  return {
    provider: 'memory-demo',
    publicChatUsageAvailable: false,
    async listPublicChatUsage(options) { publicChatRange(options); return []; },
    async getTenant(id) { return copy(tenants.get(validId(id))); },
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
    async listPublicPartners() {
      if (tenantCrm.size > 500 || tenants.size > 500) throw paginationRequired();
      return [...tenantCrm.entries()].map(([id, value]) => publicPartnerRecord(value, id)).filter(value => value.partnerStatus === 'active' && tenants.get(value.tenantId)?.status === 'active');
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
    getTenant: id => read(tenant(id), tenantRecord), listTenants: () => list(root.collection('tenants'), tenantRecord),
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
    async listPublicPartners() {
      // Closed projections keep private CRM documents and contacts out of the public catalogue path.
      const [partners, tenants] = await Promise.all([
        list(root.collection('tenantCrm').select('id', 'tenantId', 'partnerStatus', 'isFeatured'), publicPartnerRecord),
        list(root.collection('tenants').select('id', 'status'), tenantRecord),
      ]);
      const activeIds = new Set(tenants.filter(value => value.status === 'active').map(value => value.id));
      return partners.filter(value => value.partnerStatus === 'active' && activeIds.has(value.tenantId));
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
