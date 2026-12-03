import test from 'node:test';
import assert from 'node:assert/strict';
import { createFirestoreRepository, createMemoryRepository, NAGABOT_NAMESPACE } from '../src/nagabot/repository.js';
import { validateNagabotFirebaseConfig } from '../src/nagabot/firebase.js';

const clone = value => value == null ? value : structuredClone(value);
function fakeFirestore() {
  const records = new Map(), accesses = [];
  const snapshot = path => ({ id: path.split('/').at(-1), exists: records.has(path), data: () => clone(records.get(path)) });
  const validateWire = value => {
    if (value === undefined) throw Error('Firestore mock rejects undefined');
    if (value && typeof value === 'object') for (const entry of Object.values(value)) validateWire(entry);
  };
  const document = path => ({
    id: path.split('/').at(-1), path, collection: name => collection(`${path}/${name}`),
    async get() { accesses.push({ type: 'get', path }); return snapshot(path); },
    async create(value) { accesses.push({ type: 'create', path }); if (records.has(path)) throw Object.assign(Error('exists'), { code: 6 }); validateWire(value); records.set(path, clone(value)); },
    async set(value) { accesses.push({ type: 'set', path }); validateWire(value); records.set(path, clone(value)); },
  });
  const collection = (path, limit = Infinity) => ({
    path, doc: id => document(`${path}/${id}`), limit: n => collection(path, n),
    async get() { accesses.push({ type: 'list', path }); const docs = [...records.keys()].filter(id => id.startsWith(path + '/') && id.split('/').length === path.split('/').length + 1).slice(0, limit).map(snapshot); return { size: docs.length, docs }; },
  });
  const db = {
    projectId: 'fut-ia-97aeb', collection,
    async runTransaction(fn) {
      const writes = [], result = await fn({ get: ref => ref.get(), set: (ref, value) => { validateWire(value); writes.push([ref, clone(value)]); } });
      for (const [ref, value] of writes) { accesses.push({ type: 'transaction.set', path: ref.path }); records.set(ref.path, value); }
      return result;
    },
  };
  return { db, records, accesses };
}

test('Firebase aceita o projeto Naga Sistemas explicitamente configurado sem usar credenciais ou rede', () => {
  assert.equal(validateNagabotFirebaseConfig({ NAGABOT_FIREBASE_PROJECT_ID: 'fut-ia-97aeb' }).projectId, 'fut-ia-97aeb');
  assert.throws(() => validateNagabotFirebaseConfig({}), /explicitamente/);
  assert.throws(() => validateNagabotFirebaseConfig({ NAGABOT_FIREBASE_PROJECT_ID: 'grupo-zanotto' }), /preservado/);
  assert.throws(() => validateNagabotFirebaseConfig({ NAGABOT_FIREBASE_PROJECT_ID: 'fut-ia-97aeb', NAGABOT_FIREBASE_SERVICE_ACCOUNT_JSON: '{"project_id":"other-test-project"}' }), /não pertence/);
  assert.throws(() => validateNagabotFirebaseConfig({ NAGABOT_FIREBASE_PROJECT_ID: 'fut-ia-97aeb', FIRESTORE_EMULATOR_HOST: 'localhost:8080' }), /Emuladores/);
  assert.throws(() => createFirestoreRepository({ projectId: 'grupo-zanotto' }), { code: 'FIREBASE_PROJECT_INVALID' });
});

test('Firestore permanece inteiramente em nagabot/main e não lê ou altera os outros sistemas do projeto compartilhado', async () => {
  const { db, records, accesses } = fakeFirestore(), repository = createFirestoreRepository(db);
  const unrelated = { 'otherApp/main': { active: true }, 'agenteZanotto/main': { untouched: 'yes' }, 'users/shared': { name: 'Example' } };
  for (const [path, data] of Object.entries(unrelated)) records.set(path, clone(data));
  await repository.createTenant({ id: 'tenant-a', name: 'Cliente A' });
  await repository.createTenant({ id: 'tenant-b', name: 'Cliente B' });
  await repository.putUser('user-a', { uid: 'user-a', status: 'active', memberships: { 'tenant-a': 'admin' } });
  await repository.putIntegration('tenant-a', 'payments', 'asaas', { id: 'conn-a', tenantId: 'tenant-a', kind: 'payments', provider: 'asaas', sealedCredentials: { ciphertext: 'dummy-ciphertext' } });
  await repository.appendAudit({ action: 'test', actorUid: 'user-a', tenantId: 'tenant-a' });
  await repository.revokeSession('abcd', '2030-01-01T00:00:00.000Z');
  assert.equal((await repository.getTenant('tenant-a')).name, 'Cliente A');
  assert.equal((await repository.getUser('user-a')).uid, 'user-a');
  assert.equal((await repository.getIntegration('tenant-a', 'payments', 'asaas')).id, 'conn-a');
  assert.deepEqual(await repository.listIntegrations('tenant-b'), []);
  assert.equal((await repository.listTenants()).length, 2); assert.equal((await repository.listUsers()).length, 1);
  assert.equal(await repository.isSessionRevoked('abcd'), true);
  assert.deepEqual(await repository.checkHealth(), { provider: 'firestore', namespace: NAGABOT_NAMESPACE, status: 'available' });
  assert.ok(accesses.length > 0); assert.ok(accesses.every(entry => entry.path === 'nagabot/main' || entry.path.startsWith('nagabot/main/')));
  for (const [path, data] of Object.entries(unrelated)) assert.deepEqual(records.get(path), data);
});

test('identidades de tenant, usuário e conexão não podem mudar ou contrariar o caminho', async () => {
  for (const repository of [createMemoryRepository(), createFirestoreRepository(fakeFirestore().db)]) {
    await repository.createTenant({ id: 'tenant-a', name: 'Cliente A' });
    await assert.rejects(() => repository.updateTenant('tenant-a', value => ({ ...value, id: 'tenant-b' })), { code: 'IDENTITY_MISMATCH' });
    await repository.putUser('user-a', { uid: 'user-a', id: 'user-a', status: 'active' });
    await assert.rejects(() => repository.putUser('user-a', { uid: 'user-b', status: 'active' }), { code: 'IDENTITY_MISMATCH' });
    await assert.rejects(() => repository.putUser('user-a', { uid: 'user-a', id: 'user-b' }), { code: 'IDENTITY_MISMATCH' });
    const integration = { id: 'conn-a', tenantId: 'tenant-a', kind: 'payments', provider: 'asaas' };
    await repository.putIntegration('tenant-a', 'payments', 'asaas', integration);
    for (const patch of [{ tenantId: 'tenant-b' }, { kind: 'pms' }, { provider: 'itau' }, { id: 'conn-b' }]) await assert.rejects(() => repository.putIntegration('tenant-a', 'payments', 'asaas', { ...integration, ...patch }), { code: 'IDENTITY_MISMATCH' });
    assert.equal((await repository.getTenant('tenant-a')).id, 'tenant-a'); assert.equal((await repository.getUser('user-a')).uid, 'user-a');
    assert.equal((await repository.getIntegration('tenant-a', 'payments', 'asaas')).id, 'conn-a');
    await assert.rejects(async () => repository.getTenant('../otherApp'), { code: 'INVALID_ID' });
  }
});

test('campos opcionais undefined são removidos antes do Firestore, arrays inválidos não gravam', async () => {
  const { db, records } = fakeFirestore(), repository = createFirestoreRepository(db);
  const created = await repository.createTenant({ id: 'tenant-a', name: 'Cliente A', optional: undefined, metadata: { source: 'test', optional: undefined } });
  assert.equal(Object.hasOwn(created, 'optional'), false); assert.deepEqual(created.metadata, { source: 'test' });
  await repository.putUser('user-a', { uid: 'user-a', email: undefined, memberships: {} });
  await repository.appendAudit({ action: 'test', actorUid: 'user-a', metadata: { optional: undefined } });
  assert.deepEqual((await repository.getUser('user-a')).memberships, {});
  const audit = [...records.entries()].find(([path]) => path.startsWith('nagabot/main/audit/'))[1]; assert.deepEqual(audit.metadata, {});
  const before = structuredClone([...records.entries()]);
  await assert.rejects(() => repository.updateTenant('tenant-a', value => ({ ...value, values: [undefined] })), { code: 'INVALID_RECORD' });
  const cyclic = {}; cyclic.self = cyclic;
  await assert.rejects(() => repository.updateTenant('tenant-a', value => ({ ...value, cyclic })), { code: 'INVALID_RECORD' });
  assert.deepEqual([...records.entries()], before);
});

test('limite de consulta não trunca silenciosamente e registros existentes inconsistentes não são sobrescritos', async () => {
  const { db, records } = fakeFirestore(), repository = createFirestoreRepository(db);
  for (let index = 0; index < 501; index++) records.set(`nagabot/main/tenants/t${index}`, { id: `t${index}` });
  await assert.rejects(() => repository.listTenants(), { code: 'PAGINATION_REQUIRED' });
  records.set('nagabot/main/users/user-a', { uid: 'user-b', status: 'active' });
  await assert.rejects(() => repository.getUser('user-a'), { code: 'IDENTITY_MISMATCH' });
  await assert.rejects(() => repository.putUser('user-a', { uid: 'user-a', status: 'active' }), { code: 'IDENTITY_MISMATCH' });
  assert.equal(records.get('nagabot/main/users/user-a').uid, 'user-b');
  records.set('nagabot/main/tenants/tenant-a/integrations/payments_asaas', { id: 'conn-a', tenantId: 'tenant-b', kind: 'payments', provider: 'asaas' });
  await assert.rejects(() => repository.listIntegrations('tenant-a'), { code: 'IDENTITY_MISMATCH' });
});

test('assinatura da plataforma mantém identidade e vínculo exclusivo histórico fora das integrações de hóspedes', async () => {
  const fixture = fakeFirestore();
  for (const repository of [createMemoryRepository(), createFirestoreRepository(fixture.db)]) {
    const a = { tenantId:'a',provider:'ipag',environment:'production',externalSubscriptionId:'123',amountCents:10000 };
    await repository.putPlatformSubscription('a',a);
    await assert.rejects(repository.putPlatformSubscription('b',{...a,tenantId:'b'}),{code:'billing_subscription_already_linked'});
    await repository.putPlatformSubscription('b',{...a,tenantId:'b',environment:'sandbox'});
    await assert.rejects(repository.updatePlatformSubscription('a',current=>({...current,tenantId:'b'})),{code:'IDENTITY_MISMATCH'});
    await repository.updatePlatformSubscription('a',current=>({...current,externalSubscriptionId:'456'}));
    await assert.rejects(repository.putPlatformSubscription('c',{...a,tenantId:'c'}),{code:'billing_subscription_already_linked'});
    assert.equal((await repository.getPlatformSubscription('a')).externalSubscriptionId,'456');
    assert.equal((await repository.listPlatformSubscriptions()).length,2);
  }
  assert.ok(fixture.accesses.every(a=>/^nagabot\/main\/(platformSubscriptions|platformBillingBindings)(?:\/|$)/.test(a.path)));
});
