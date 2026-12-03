import test from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { createMemoryRepository, createFirestoreRepository } from '../src/nagabot/repository.js';
import { createVault } from '../src/nagabot/vault.js';
import { createClientRegistrationService } from '../src/nagabot/client-registration.js';
import { createTenantAccessIdentityAdapter } from '../src/nagabot/auth.js';
import { createTenantAccessService, tenantAccessUid } from '../src/nagabot/tenant-access.js';

function firestore() {
  const records = new Map();
  const snapshot = path => ({ id: path.split('/').at(-1), exists: records.has(path), data: () => structuredClone(records.get(path)) });
  const document = path => ({ path, id: path.split('/').at(-1), collection: name => collection(`${path}/${name}`), async get() { return snapshot(path); }, async create(value) { if (records.has(path)) throw Object.assign(Error('exists'), { code: 6 }); records.set(path, structuredClone(value)); } });
  const collection = (path, max = Infinity, fields) => ({ path, doc: id => document(`${path}/${id}`), limit: value => collection(path, value, fields), select: (...value) => collection(path, max, value), async get() { const docs = [...records.keys()].filter(key => key.startsWith(path + '/') && key.split('/').length === path.split('/').length + 1).slice(0, max).map(key => { const value = snapshot(key); return fields ? { ...value, data: () => Object.fromEntries(fields.filter(field => Object.hasOwn(value.data(), field)).map(field => [field, value.data()[field]])) } : value; }); return { docs, size: docs.length }; } });
  let queue = Promise.resolve();
  const db = { collection, runTransaction(work) { const run = queue.then(async () => { let wrote = false; const writes = []; const value = await work({ async get(ref) { assert.equal(wrote, false, 'transaction reads precede writes'); return ref.get(); }, set(ref, value) { wrote = true; writes.push([ref.path, structuredClone(value)]); } }); for (const [path, value] of writes) records.set(path, value); return value; }); queue = run.catch(() => {}); return run; } };
  return { db, records };
}
const registrationData = () => ({ businessName: 'Negócio de teste', personType: 'pf', legalName: 'Pessoa de teste', document: '52998224725', contactName: 'Responsável de teste', email: 'responsavel@example.test', phone: '+55 62 99999-9999', billingAddress: { street: 'Rua de teste', number: '10', district: 'Centro', city: 'Pirenópolis', state: 'GO', zipcode: '72980000', complement: '' }, businessCategory: 'hospedagem', summary: '', website: '', instagram: '', acceptedPrivacy: true });
const token = link => new URLSearchParams(new URL(link).hash.slice(1)).values().next().value;
function firebase(now) {
  const users = new Map(), calls = []; let mode = '';
  const missing = () => Object.assign(Error('private provider error'), { code: 'auth/user-not-found' });
  return { users, calls, mode: value => { mode = value; }, sdk: {
    async getUser(uid) { calls.push('getUser'); if (!users.has(uid)) throw missing(); return structuredClone(users.get(uid)); },
    async getUserByEmail(email) { calls.push('getUserByEmail'); const value = [...users.values()].find(user => user.email === email); if (!value) throw missing(); return structuredClone(value); },
    async createUser(input) {
      calls.push('createUser'); assert.equal(typeof input.password, 'string'); assert.equal(input.emailVerified, false); assert.equal(input.disabled, false);
      if (mode === 'timeout-before') throw Error('private network timeout');
      if (users.has(input.uid) || [...users.values()].some(user => user.email === input.email)) throw Object.assign(Error('private collision'), { code: 'auth/email-already-exists' });
      const user = { uid: input.uid, email: input.email, disabled: false, metadata: { creationTime: new Date(now()).toUTCString() }, passwordHash: 'must-not-escape', customClaims: { private: true } }; users.set(input.uid, user);
      if (mode === 'timeout-after') throw Error('private network timeout'); return structuredClone(user);
    },
    async updateUser() { throw Error('existing passwords must never be updated'); },
  } };
}
async function fixture(repository = createMemoryRepository(), publicUrl = 'https://painel.example.test') {
  let time = Date.parse('2026-12-03T12:00:00.000Z'); const now = () => time;
  await repository.putUser('root', { status: 'active', platformRole: 'superadmin', memberships: {} });
  await repository.putUser('other', { status: 'active', platformRole: null, memberships: {} });
  const vault = createVault({ masterKey: randomBytes(32) }), registration = createClientRegistrationService({ repository, vault, publicUrl: 'https://piritur.com.br', now });
  const form = await registration.createAdmin('root', { businessName: 'Negócio de teste' }); await registration.submitPublic(token(form.registrationUrl), registrationData());
  const approved = await registration.approveAdmin('root', form.invitation.id, { confirm: true });
  const provider = firebase(now), auth = { accessIdentity: createTenantAccessIdentityAdapter({ firebaseAuth: provider.sdk, now }) }, audit = [], append = repository.appendAudit.bind(repository);
  repository.appendAudit = async value => { audit.push(value); await append(value); };
  const service = createTenantAccessService({ repository, auth, publicUrl, now });
  return { repository, vault, registration, provider, auth, audit, service, now, advance: ms => { time += ms; }, tenantId: approved.tenantId };
}

test('activation and successful login URLs retain the public panel subdirectory', async () => {
  const env = await fixture(createMemoryRepository(), 'https://piritur.com.br/painel');
  const invite = await env.service.createAdmin('root', env.tenantId, { confirm: true });
  assert.equal(new URL(invite.activationUrl).pathname, '/painel/ativar/');
  const preview = await env.service.getPublic(token(invite.activationUrl));
  assert.equal(preview.loginUrl, 'https://piritur.com.br/painel/');
  const activated = await env.service.activatePublic(token(invite.activationUrl), { password: 'SenhaDeTeste2027!' });
  assert.equal(activated.loginUrl, 'https://piritur.com.br/painel/');
});

test('access link is a one-time-returned fragment for the approved CRM contact, without provider creation or passwords', async () => {
  for (const repository of [createMemoryRepository(), createFirestoreRepository(firestore().db)]) {
    const env = await fixture(repository), value = await env.service.createAdmin('root', env.tenantId, { confirm: true });
    assert.equal(new URL(value.activationUrl).pathname, '/ativar/'); assert.equal(new URL(value.activationUrl).search, ''); assert.match(token(value.activationUrl), /^[A-Za-z0-9_-]{43}$/);
    const stored = await repository.getTenantAccessInvite(value.invitation.id); assert.equal(stored.uid, tenantAccessUid(env.tenantId, (await repository.getTenant(env.tenantId)).registrationId));
    assert.equal(JSON.stringify(stored).includes(token(value.activationUrl)), false); assert.deepEqual(env.provider.calls, []);
    const safe = await env.service.getPublic(token(value.activationUrl)); assert.equal(safe.emailMasked, 'r***@example.test'); assert.equal(safe.invitation.status, 'invited'); assert.equal(JSON.stringify(safe).includes(stored.email), false); assert.deepEqual(env.provider.calls, []);
    assert.equal(JSON.stringify(await env.service.getAdmin('root', env.tenantId)).includes(token(value.activationUrl)), false);
    await assert.rejects(env.service.createAdmin('root', env.tenantId, { confirm: true, email: 'arbitrary@example.test' }), { code: 'invalid_access_activation' });
    await assert.rejects(env.service.getPublic(value.invitation.id), { status: 404 });
    for (const work of [() => env.service.createAdmin({ uid: 'other', platformRole: 'superadmin' }, env.tenantId, { confirm: true }), () => env.service.getAdmin('other', env.tenantId)]) await assert.rejects(work(), { status: 403 });
  }
});

test('activation creates one new Firebase identity and atomically binds only the intended tenant as admin', async () => {
  for (const repository of [createMemoryRepository(), createFirestoreRepository(firestore().db)]) {
    const env = await fixture(repository), invite = await env.service.createAdmin('root', env.tenantId, { confirm: true }), body = { password: 'SenhaDeTeste2027!' };
    const result = await env.service.activatePublic(token(invite.activationUrl), body); assert.equal(result.activated, true); assert.equal(body.password, undefined);
    const stored = await repository.getTenantAccessInvite(invite.invitation.id), user = await repository.getUser(stored.uid), tenant = await repository.getTenant(env.tenantId);
    assert.equal(stored.status, 'activated'); assert.equal(tenant.accessStatus, 'active'); assert.equal(tenant.accessUid, user.uid); assert.equal(user.platformRole, null); assert.deepEqual(user.memberships, { [env.tenantId]: 'admin' });
    assert.equal(env.provider.calls.filter(value => value === 'createUser').length, 1);
    await env.service.activatePublic(token(invite.activationUrl), { password: 'OutraSenhaSemReset' }); assert.equal(env.provider.calls.filter(value => value === 'createUser').length, 1);
    for (const value of [stored, user, tenant, env.audit]) assert.equal(JSON.stringify(value).includes('SenhaDeTeste2027!'), false);
    assert.equal(JSON.stringify(user).includes('passwordHash'), false); assert.equal((await repository.listPlatformBoletos()).length, 0);
  }
});

test('parallel activations reserve one attempt and do not race different passwords into the provider', async () => {
  const env = await fixture(), invite = await env.service.createAdmin('root', env.tenantId, { confirm: true });
  const attempts = await Promise.allSettled([env.service.activatePublic(token(invite.activationUrl), { password: 'PrimeiraSenha2027' }), env.service.activatePublic(token(invite.activationUrl), { password: 'SegundaSenha2027' })]);
  assert.ok(attempts.some(value => value.status === 'fulfilled')); assert.equal(env.provider.calls.filter(value => value === 'createUser').length, 1);
  assert.equal((await env.repository.getTenantAccessInvite(invite.invitation.id)).status, 'activated');
});

test('existing email and deterministic UID collisions are blocked without taking ownership or resetting an account', async () => {
  for (const byUid of [false, true]) {
    const env = await fixture(), invite = await env.service.createAdmin('root', env.tenantId, { confirm: true }), record = await env.repository.getTenantAccessInvite(invite.invitation.id);
    const uid = byUid ? record.uid : 'existing-owner'; env.provider.users.set(uid, { uid, email: record.email, disabled: false, metadata: { creationTime: 'Wed, 02 Dec 2026 12:00:00 GMT' } });
    await assert.rejects(env.service.activatePublic(token(invite.activationUrl), { password: 'NaoPodeResetar2027' }), { code: 'access_activation_existing_account' });
    assert.equal(env.provider.calls.filter(value => value === 'createUser').length, 0); assert.equal(await env.repository.getUser(record.uid), null); assert.equal((await env.repository.getTenant(env.tenantId)).accessStatus, 'invited');
    assert.equal(env.provider.users.get(uid).email, record.email);
  }
});

test('ambiguous provider success recovers after restart without a password, second create or membership duplication', async () => {
  const wire = firestore(), env = await fixture(createFirestoreRepository(wire.db)), invite = await env.service.createAdmin('root', env.tenantId, { confirm: true });
  env.provider.mode('timeout-after');
  await assert.rejects(env.service.activatePublic(token(invite.activationUrl), { password: 'SenhaPrivada2027' }), { code: 'access_activation_requires_review' });
  const before = await env.repository.getTenantAccessInvite(invite.invitation.id); assert.equal(before.status, 'requires_review'); assert.ok(before.providerAttemptedAt); assert.equal(await env.repository.getUser(before.uid), null);
  const restarted = createTenantAccessService({ repository: createFirestoreRepository(wire.db), auth: env.auth, publicUrl: 'https://painel.example.test', now: env.now });
  const result = await restarted.activatePublic(token(invite.activationUrl), { recover: true }); assert.equal(result.activated, true); assert.equal(env.provider.calls.filter(value => value === 'createUser').length, 1);
  assert.equal((await env.repository.getTenantAccessInvite(invite.invitation.id)).status, 'activated');
  assert.equal([...wire.records.values()].some(value => JSON.stringify(value).includes('SenhaPrivada2027')), false);
});

test('an uncertain request without a confirmed account never retries create or changes the password', async () => {
  const env = await fixture(), invite = await env.service.createAdmin('root', env.tenantId, { confirm: true }); env.provider.mode('timeout-before');
  await assert.rejects(env.service.activatePublic(token(invite.activationUrl), { password: 'SenhaDeTeste2027' }), { code: 'access_activation_requires_review' });
  for (const input of [{ recover: true }, { password: 'OutraSenha2027' }]) await assert.rejects(env.service.activatePublic(token(invite.activationUrl), input), { code: 'access_activation_requires_review' });
  assert.equal(env.provider.calls.filter(value => value === 'createUser').length, 1); assert.equal((await env.repository.getTenantAccessInvite(invite.invitation.id)).status, 'requires_review');
  await assert.rejects(env.service.createAdmin('root', env.tenantId, { confirm: true }), { code: 'access_activation_requires_review' });
});

test('failure before the atomic finalize leaves no local membership and recovers the existing provider identity', async () => {
  const env = await fixture(), invite = await env.service.createAdmin('root', env.tenantId, { confirm: true }), original = env.repository.transactTenantAccessInvite.bind(env.repository); let fail = true;
  env.repository.transactTenantAccessInvite = (id, options) => original(id, { ...options, build: async ctx => { const value = await options.build(ctx); if (value.user && fail) { fail = false; throw Error('simulated persistence failure'); } return value; } });
  await assert.rejects(env.service.activatePublic(token(invite.activationUrl), { password: 'SenhaDeTeste2027' }), { code: 'access_activation_requires_review' });
  const stored = await env.repository.getTenantAccessInvite(invite.invitation.id); assert.equal(await env.repository.getUser(stored.uid), null); assert.equal((await env.repository.getTenant(env.tenantId)).accessStatus, 'invited');
  assert.equal((await env.service.activatePublic(token(invite.activationUrl), { recover: true })).activated, true); assert.equal(env.provider.calls.filter(value => value === 'createUser').length, 1);
});

test('expired, replaced and revoked invites cannot provision; CRM changes require a newly confirmed link', async () => {
  const env = await fixture(), first = await env.service.createAdmin('root', env.tenantId, { confirm: true }), second = await env.service.createAdmin('root', env.tenantId, { confirm: true });
  assert.equal((await env.repository.getTenantAccessInvite(first.invitation.id)).status, 'revoked'); assert.equal((await env.service.getPublic(token(first.activationUrl))).invitation.status, 'unavailable');
  await assert.rejects(env.service.activatePublic(token(first.activationUrl), { password: 'SenhaDeTeste2027' }), { status: 409 });
  await env.service.revokeAdmin('root', env.tenantId, second.invitation.id, { confirm: true }); assert.equal((await env.repository.getTenant(env.tenantId)).accessStatus, 'pending_access');
  const third = await env.service.createAdmin('root', env.tenantId, { confirm: true }); env.advance(8 * 86400000);
  assert.equal((await env.service.getPublic(token(third.activationUrl))).invitation.status, 'expired'); await assert.rejects(env.service.activatePublic(token(third.activationUrl), { password: 'SenhaDeTeste2027' }), { status: 410 });
  const fourth = await env.service.createAdmin('root', env.tenantId, { confirm: true }); env.advance(1000); await env.repository.updateTenantCrm(env.tenantId, value => ({ ...value, email: 'changed@example.test', updatedAt: new Date(env.now()).toISOString() }));
  await assert.rejects(env.service.activatePublic(token(fourth.activationUrl), { password: 'SenhaDeTeste2027' }), { code: 'access_invite_stale' }); assert.deepEqual(env.provider.calls, []);
});

test('invalid activation fields, suspended tenants and privileged local UID collisions fail before provider creation', async () => {
  const env = await fixture(), invite = await env.service.createAdmin('root', env.tenantId, { confirm: true });
  for (const input of [{ password: 'curta' }, { password: 'SenhaDeTeste2027', email: 'other@example.test' }, { password: 'SenhaDeTeste2027', uid: 'root' }, { password: 'SenhaDeTeste2027', recover: true }, { recover: true }, {}]) await assert.rejects(env.service.activatePublic(token(invite.activationUrl), input), { code: 'invalid_access_activation' });
  assert.deepEqual(env.provider.calls, []);
  const value = await env.repository.getTenantAccessInvite(invite.invitation.id); await env.repository.putUser(value.uid, { email: value.email, status: 'active', platformRole: 'superadmin', memberships: {} });
  await assert.rejects(env.service.activatePublic(token(invite.activationUrl), { password: 'SenhaDeTeste2027' }), { code: 'access_activation_existing_account' }); assert.deepEqual(env.provider.calls, []);
  await env.repository.updateTenant(env.tenantId, tenant => ({ ...tenant, status: 'suspended' }));
  await assert.rejects(env.service.activatePublic(token(invite.activationUrl), { password: 'SenhaDeTeste2027' }), { code: 'access_tenant_not_approved' });
  assert.equal((await env.service.getPublic(token(invite.activationUrl))).invitation.status, 'unavailable');
});

test('Firebase adapter exposes a closed identity and demo never stores or mutates a chosen password', async () => {
  const now = () => Date.parse('2026-12-03T12:00:00Z'), provider = firebase(now), adapter = createTenantAccessIdentityAdapter({ firebaseAuth: provider.sdk, now });
  const result = await adapter.create({ uid: 'new-unit-user', email: 'person@example.test', password: 'SenhaDeTeste2027', name: 'Pessoa' });
  assert.deepEqual(Object.keys(result).sort(), ['created','createdAt','disabled','email','found','uid']); assert.equal(JSON.stringify(result).includes('must-not-escape'), false);
  const demo = createTenantAccessIdentityAdapter({ demo: true, now }); await demo.create({ uid: 'demo-unit-user', email: 'demo@example.test', password: 'SenhaDeTeste2027', name: 'Pessoa' });
  const inspected = await demo.inspect({ uid: 'demo-unit-user', email: 'demo@example.test' }); assert.equal(inspected.found, true); assert.equal(JSON.stringify(inspected).includes('SenhaDeTeste2027'), false);
  await assert.rejects(demo.create({ uid: 'demo-unit-user', email: 'demo@example.test', password: 'OutraSenha2027', name: 'Pessoa' }), { code: 'access_identity_conflict' });
});

test('expired process claims recover a confirmed creation without passwords and reject identities predating the recorded attempt', async () => {
  for (const staleIdentity of [false, true]) {
    const env = await fixture(), invite = await env.service.createAdmin('root', env.tenantId, { confirm: true }), saved = await env.repository.getTenantAccessInvite(invite.invitation.id);
    await env.repository.transactTenantAccessInvite(saved.id, { tenantId: saved.tenantId, uid: saved.uid, build: ctx => ({ invitation: { ...ctx.invitation, status: 'provisioning', claimId: 'crashed-process', claimUntil: new Date(env.now() + 120000).toISOString(), providerAttemptedAt: new Date(env.now()).toISOString() } }) });
    env.provider.users.set(saved.uid, { uid: saved.uid, email: saved.email, disabled: false, metadata: { creationTime: new Date(env.now() - (staleIdentity ? 86400000 : 0)).toUTCString() } });
    env.advance(120001);
    assert.equal((await env.service.getPublic(token(invite.activationUrl))).canRecover, true);
    if (staleIdentity) { await assert.rejects(env.service.activatePublic(token(invite.activationUrl), { recover: true }), { code: 'access_activation_requires_review' }); assert.equal(await env.repository.getUser(saved.uid), null); }
    else assert.equal((await env.service.activatePublic(token(invite.activationUrl), { recover: true })).activated, true);
    assert.equal(env.provider.calls.filter(value => value === 'createUser').length, 0);
  }
});

test('a crash before any provider mutation permits a fresh password after the claim expires', async () => {
  const env = await fixture(), invite = await env.service.createAdmin('root', env.tenantId, { confirm: true }), saved = await env.repository.getTenantAccessInvite(invite.invitation.id);
  await env.repository.transactTenantAccessInvite(saved.id, { tenantId: saved.tenantId, uid: saved.uid, build: ctx => ({ invitation: { ...ctx.invitation, status: 'provisioning', claimId: 'crashed-before-provider', claimUntil: new Date(env.now() + 120000).toISOString() } }) });
  env.advance(120001); assert.equal((await env.service.getPublic(token(invite.activationUrl))).invitation.status, 'invited');
  assert.equal((await env.service.activatePublic(token(invite.activationUrl), { password: 'SenhaNova2027' })).activated, true); assert.equal(env.provider.calls.filter(value => value === 'createUser').length, 1);
});
