import { randomUUID } from 'node:crypto';

const copy = value => value == null ? null : structuredClone(value);
const validId = value => {
  if (typeof value !== 'string' || !/^[A-Za-z0-9_-]{1,128}$/.test(value)) throw Object.assign(new Error('Identificador inválido.'), { status: 422, code: 'INVALID_ID' });
  return value;
};
const conflict = () => Object.assign(new Error('Este cadastro já existe.'), { status: 409, code: 'ALREADY_EXISTS' });
const missing = () => Object.assign(new Error('Cliente não encontrado.'), { status: 404, code: 'TENANT_NOT_FOUND' });

/** Only for explicit local demonstration/tests. No disk or external services. */
export function createMemoryRepository() {
  const tenants = new Map(), users = new Map(), integrations = new Map(), audit = [], revocations = new Map();
  let queue = Promise.resolve();
  const serial = work => { const next = queue.then(work); queue = next.catch(() => {}); return next; };
  const key = (tenantId, kind, provider) => [tenantId, kind, provider].map(validId).join('/');
  return {
    provider: 'memory-demo',
    async getTenant(id) { return copy(tenants.get(validId(id))); },
    async listTenants() { return [...tenants.values()].map(copy); },
    createTenant(value) { return serial(() => { const id = validId(value.id); if (tenants.has(id)) throw conflict(); tenants.set(id, copy(value)); return copy(value); }); },
    updateTenant(id, fn) { return serial(async () => { validId(id); if (!tenants.has(id)) throw missing(); const next = await fn(copy(tenants.get(id))); if (next.id !== id) throw new Error('Tenant identity cannot change'); tenants.set(id, copy(next)); return copy(next); }); },
    async getUser(uid) { return copy(users.get(validId(uid))); },
    async listUsers() { return [...users.values()].map(copy); },
    async putUser(uid, value) { validId(uid); users.set(uid, copy({ ...value, uid })); return copy(users.get(uid)); },
    async getIntegration(tid, kind, provider) { return copy(integrations.get(key(tid, kind, provider))); },
    async listIntegrations(tid) { validId(tid); return [...integrations.entries()].filter(([id]) => id.startsWith(tid + '/')).map(([, value]) => copy(value)); },
    async putIntegration(tid, kind, provider, value) { integrations.set(key(tid, kind, provider), copy(value)); return copy(value); },
    async appendAudit(value) { audit.push(copy({ ...value, id: randomUUID() })); },
    async revokeSession(digest, expiresAt) { revocations.set(validId(digest), expiresAt); },
    async isSessionRevoked(digest) { return revocations.has(validId(digest)); },
    async close() {},
  };
}

/** All access is server-side; no shared agenteZanotto namespace. */
export function createFirestoreRepository(db) {
  const root = db.collection('nagabot').doc('main');
  const tenant = id => root.collection('tenants').doc(validId(id));
  const user = uid => root.collection('users').doc(validId(uid));
  const integration = (tid, kind, provider) => tenant(tid).collection('integrations').doc(`${validId(kind)}_${validId(provider)}`);
  const read = async ref => { const doc = await ref.get(); return doc.exists ? doc.data() : null; };
  const list = async ref => { const result = await ref.limit(501).get(); if (result.size > 500) throw Object.assign(new Error('Este volume exige paginação antes da consulta.'), { status: 503, code: 'PAGINATION_REQUIRED' }); return result.docs.map(doc => doc.data()); };
  return {
    provider: 'firestore',
    getTenant: id => read(tenant(id)), listTenants: () => list(root.collection('tenants')),
    async createTenant(value) { try { await tenant(value.id).create(value); return value; } catch (error) { if (error.code === 6 || error.code === 'already-exists') throw conflict(); throw error; } },
    async updateTenant(id, fn) { return db.runTransaction(async tx => { const ref = tenant(id), snapshot = await tx.get(ref); if (!snapshot.exists) throw missing(); const next = await fn(snapshot.data()); if (next.id !== id) throw new Error('Tenant identity cannot change'); tx.set(ref, next); return next; }); },
    getUser: uid => read(user(uid)), listUsers: () => list(root.collection('users')),
    async putUser(uid, value) { const record = { ...value, uid: validId(uid) }; await user(uid).set(record); return record; },
    getIntegration: (tid, kind, provider) => read(integration(tid, kind, provider)),
    listIntegrations: tid => list(tenant(tid).collection('integrations')),
    async putIntegration(tid, kind, provider, value) { await integration(tid, kind, provider).set(value); return value; },
    async appendAudit(value) { await root.collection('audit').doc(randomUUID()).create({ ...value, at: new Date().toISOString() }); },
    async revokeSession(digest, expiresAt) { await root.collection('authSessionRevocations').doc(validId(digest)).set({ expiresAt }); },
    async isSessionRevoked(digest) { return (await root.collection('authSessionRevocations').doc(validId(digest)).get()).exists; },
    async close() {},
  };
}
