import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash, randomBytes } from 'node:crypto';
import { createMemoryRepository, createFirestoreRepository } from '../src/nagabot/repository.js';
import { createVault } from '../src/nagabot/vault.js';
import { createClientRegistrationService } from '../src/nagabot/client-registration.js';

function firestoreFixture() {
  const records = new Map();
  const snapshot = path => ({ id: path.split('/').at(-1), exists: records.has(path), data: () => structuredClone(records.get(path)) });
  const document = path => ({ path, id: path.split('/').at(-1), collection: name => collection(`${path}/${name}`), async get() { return snapshot(path); }, async create(value) { if (records.has(path)) throw Object.assign(Error('exists'), { code: 6 }); records.set(path, structuredClone(value)); } });
  const collection = (path, maximum = Infinity, fields) => ({ path, doc: id => document(`${path}/${id}`), limit: value => collection(path, value, fields), select: (...value) => collection(path, maximum, value), async get() { const docs = [...records.keys()].filter(key => key.startsWith(path + '/') && key.split('/').length === path.split('/').length + 1).slice(0, maximum).map(key => { const value = snapshot(key); return fields ? { ...value, data: () => Object.fromEntries(fields.filter(field => Object.hasOwn(value.data(), field)).map(field => [field, value.data()[field]])) } : value; }); return { docs, size: docs.length }; } });
  let queue = Promise.resolve();
  return { records, db: { collection, runTransaction(work) { const run = queue.then(async () => { let wrote = false; const writes = [], value = await work({ async get(ref) { assert.equal(wrote, false, 'all reads precede writes'); return ref.get(); }, set(ref, value) { wrote = true; writes.push([ref.path, structuredClone(value)]); }, create(ref, value) { wrote = true; if (records.has(ref.path)) throw Error('exists'); writes.push([ref.path, structuredClone(value)]); } }); for (const [path, value] of writes) records.set(path, value); return value; }); queue = run.catch(() => {}); return run; } } };
}
const payload = overrides => ({ businessName: 'Negócio de teste', personType: 'pf', legalName: 'Pessoa de teste', document: '529.982.247-25', contactName: 'Responsável de teste', email: 'responsavel@example.test', phone: '+55 (62) 99999-9999', billingAddress: { street: 'Rua de teste', number: '10', district: 'Centro', city: 'Pirenópolis', state: 'go', zipcode: '72980-000', complement: '' }, businessCategory: 'hospedagem', summary: 'Um estabelecimento de teste, sem publicação automática.', website: 'https://example.test/negocio', instagram: 'https://www.instagram.com/negocioteste/', acceptedPrivacy: true, ...overrides });
const tokenOf = value => new URLSearchParams(new URL(value.registrationUrl).hash.slice(1)).get('convite');
async function fixture(repository = createMemoryRepository()) {
  await repository.putUser('root', { status: 'active', platformRole: 'superadmin', memberships: {} });
  await repository.putUser('other', { status: 'active', platformRole: 'tenant', memberships: {} });
  const audit = [], append = repository.appendAudit.bind(repository);
  repository.appendAudit = async value => { audit.push(value); await append(value); };
  const vault = createVault({ masterKey: randomBytes(32) });
  let at = Date.parse('2026-12-03T12:00:00.000Z');
  const service = createClientRegistrationService({ repository, vault, publicUrl: 'https://piritur.com.br', now: () => at });
  return { repository, service, vault, audit, advance: days => { at += days * 86400000; } };
}

test('invitation link is returned once, stores only a token hash and creates no customer or billing', async () => {
  for (const repository of [createMemoryRepository(), createFirestoreRepository(firestoreFixture().db)]) {
    const { service, audit } = await fixture(repository);
    const invitation = await service.createAdmin('root', { businessName: 'Casa de teste' });
    const token = tokenOf(invitation), id = invitation.invitation.id;
    assert.match(token, /^[A-Za-z0-9_-]{43}$/); assert.equal(id, createHash('sha256').update(token).digest('hex'));
    assert.equal(new URL(invitation.registrationUrl).pathname, '/cadastro/'); assert.equal(new URL(invitation.registrationUrl).search, '');
    const stored = await repository.getClientRegistration(id);
    assert.equal(stored.tokenHash, id); assert.equal(JSON.stringify(stored).includes(token), false);
    assert.equal(stored.sealedSubmission, null); assert.equal(stored.status, 'invited');
    const listing = await service.listAdmin('root'); assert.equal(listing.invitations.length, 1); assert.equal(JSON.stringify(listing).includes(token), false);
    const publicView = await service.getPublic(token);
    assert.deepEqual(Object.keys(publicView.invitation).sort(), ['businessName', 'expiresAt', 'id', 'status']);
    assert.equal(publicView.commercialPolicy.generalAmountCents, 6000); assert.equal(publicView.commercialPolicy.personAmountCents, 3000);
    assert.equal((await repository.listTenants()).length, 0); assert.equal((await repository.listPlatformBoletos()).length, 0); assert.equal((await repository.listPlatformSubscriptions()).length, 0);
    assert.equal(JSON.stringify(audit).includes(token), false);
    await assert.rejects(service.getPublic(id), { status: 404 });
  }
});

test('submission seals private fields and public replay never returns submitted data', async () => {
  const { service, repository, vault, audit } = await fixture();
  const invitation = await service.createAdmin('root', { businessName: 'Teste' }), token = tokenOf(invitation), data = payload();
  const submitted = await service.submitPublic(token, data);
  assert.equal(submitted.received, true); assert.equal(submitted.invitation.status, 'submitted');
  const stored = await repository.getClientRegistration(invitation.invitation.id), serialized = JSON.stringify(stored);
  for (const secret of ['52998224725', data.email, data.contactName, data.billingAddress.street, token]) assert.equal(serialized.includes(secret), false);
  const opened = vault.open(stored.sealedSubmission, { tenantId: stored.tenantId, kind: 'payments', provider: 'client-registration', environment: 'sandbox', version: stored.submissionVersion });
  assert.equal(opened.document, '52998224725'); assert.equal(opened.phone, '5562999999999'); assert.equal(opened.billingAddress.state, 'GO');
  assert.throws(() => vault.open(stored.sealedSubmission, { tenantId: stored.tenantId, kind: 'payments', provider: 'crm-document', environment: 'sandbox', version: stored.submissionVersion }), { code: 'vault_integrity_failed' });
  const detail = await service.getAdmin('root', stored.id);
  assert.equal(detail.submission.email, data.email); assert.equal(detail.submission.documentMasked, '***.***.***-25'); assert.equal(detail.submission.document, undefined);
  for (const result of [await service.getPublic(token), await service.submitPublic(token, payload())]) {
    const wire = JSON.stringify(result); assert.equal(wire.includes(data.email), false); assert.equal(wire.includes('52998224725'), false); assert.equal(wire.includes('sealed'), false);
  }
  assert.equal((await repository.getClientRegistration(stored.id)).submissionVersion, stored.submissionVersion);
  assert.equal(JSON.stringify(audit).includes(data.email), false); assert.equal((await repository.listTenants()).length, 0);
});

test('parallel submissions are idempotent and differing replays cannot replace private details', async () => {
  for (const repository of [createMemoryRepository(), createFirestoreRepository(firestoreFixture().db)]) {
    const { service } = await fixture(repository), invitation = await service.createAdmin('root', { businessName: 'Concorrência' }), token = tokenOf(invitation);
    const submissions = await Promise.all([service.submitPublic(token, payload()), service.submitPublic(token, payload())]);
    assert.ok(submissions.every(value => value.received));
    const before = await repository.getClientRegistration(invitation.invitation.id);
    await assert.rejects(service.submitPublic(token, payload({ email: 'outro@example.test' })), { status: 409, code: 'registration_already_submitted' });
    assert.deepEqual(await repository.getClientRegistration(before.id), before);
    const second = await service.createAdmin('root', { businessName: 'Mais concorrência' }), secondToken = tokenOf(second);
    const differing = await Promise.allSettled([service.submitPublic(secondToken, payload()), service.submitPublic(secondToken, payload({ businessName: 'Outro nome' }))]);
    assert.equal(differing.filter(value => value.status === 'fulfilled').length, 1); assert.equal(differing.filter(value => value.status === 'rejected').length, 1);
  }
});

test('approval is atomic and idempotent with a separate CRM document context and pending access', async () => {
  for (const repository of [createMemoryRepository(), createFirestoreRepository(firestoreFixture().db)]) {
    const { service, vault } = await fixture(repository), invitation = await service.createAdmin('root', { businessName: 'Cadastro' }), token = tokenOf(invitation);
    await service.submitPublic(token, payload());
    const approvals = await Promise.all([service.approveAdmin('root', invitation.invitation.id, { confirm: true }), service.approveAdmin('root', invitation.invitation.id, { confirm: true })]);
    assert.equal(approvals[0].tenantId, approvals[1].tenantId); assert.equal((await repository.listTenants()).length, 1);
    const tenant = await repository.getTenant(approvals[0].tenantId), crm = await repository.getTenantCrm(tenant.id);
    assert.equal(tenant.accessStatus, 'pending_access'); assert.equal(tenant.mode, 'hospedagem'); assert.equal(tenant.modules.checkout, false); assert.equal(tenant.salesEnabled, false); assert.deepEqual(tenant.paymentProviders, []); assert.deepEqual(tenant.pmsProviders, []);
    assert.equal(crm.stage, 'proposal'); assert.equal(crm.partnerStatus, 'inactive'); assert.equal(crm.isFeatured, false); assert.equal(crm.commercialStartDate, '');
    assert.equal(vault.open(crm.sealedDocument, { tenantId: tenant.id, kind: 'payments', provider: 'crm-document', environment: 'sandbox', version: crm.documentVersion }).document, '52998224725');
    assert.equal((await repository.listUsers()).length, 2); assert.equal((await repository.listPlatformBoletos()).length, 0); assert.equal((await repository.listPlatformSubscriptions()).length, 0); assert.deepEqual(await repository.listPublicPartners(), []);
    await assert.rejects(service.revokeAdmin('root', invitation.invitation.id, { confirm: true }), { code: 'registration_already_approved' });
  }
});

test('expiration, revocation and confirmation checks fail before another mutation', async () => {
  const { service, repository, advance } = await fixture();
  const expires = await service.createAdmin('root', { businessName: 'Expira', expiresInDays: 1 }); advance(1);
  assert.equal((await service.getPublic(tokenOf(expires))).invitation.status, 'expired');
  await assert.rejects(service.submitPublic(tokenOf(expires), payload()), { code: 'registration_expired', status: 410 });
  assert.equal((await repository.getClientRegistration(expires.invitation.id)).sealedSubmission, null);
  const revoked = await service.createAdmin('root', { businessName: 'Revogado' });
  await assert.rejects(service.revokeAdmin('root', revoked.invitation.id, { confirm: false }), { code: 'invalid_client_registration' });
  await service.revokeAdmin('root', revoked.invitation.id, { confirm: true });
  await assert.rejects(service.submitPublic(tokenOf(revoked), payload()), { code: 'registration_unavailable' });
  await assert.rejects(service.approveAdmin('root', revoked.invitation.id, { confirm: true }), { code: 'registration_not_submitted' });
  const submitted = await service.createAdmin('root', { businessName: 'Enviado', expiresInDays: 1 });
  await service.submitPublic(tokenOf(submitted), payload()); advance(2);
  assert.equal((await service.getPublic(tokenOf(submitted))).invitation.status, 'submitted');
  await assert.rejects(service.approveAdmin('root', submitted.invitation.id, { confirm: true, status: 'active' }), { code: 'invalid_client_registration' });
  assert.equal((await service.approveAdmin('root', submitted.invitation.id, { confirm: true })).invitation.status, 'approved');
});

test('strict validation rejects incomplete, injected or non-public marketing data without retaining it', async () => {
  const { service, repository } = await fixture(), invitation = await service.createAdmin('root', { businessName: 'Validação' }), token = tokenOf(invitation);
  for (const overrides of [{ acceptedPrivacy: false }, { acceptedPrivacy: 'true' }, { document: '00000000000' }, { document: '52998224726' }, { personType: 'pj' }, { email: 'invalido' }, { phone: '+1 212 555 5555' }, { phone: 'abc' }, { billingAddress: { street: 'Rua' } }, { legalName: 'x'.repeat(81) }, { businessCategory: 'outro' }, { website: 'https://127.0.0.1/a' }, { website: 'javascript:alert(1)' }, { instagram: 'https://user:password@example.test/' }, { summary: 'Texto\u0000inválido' }, { tenantId: 'injetado' }, { paymentAmount: 1 }, { password: 'senha' }]) await assert.rejects(service.submitPublic(token, payload(overrides)));
  assert.equal((await repository.getClientRegistration(invitation.invitation.id)).status, 'invited');
  for (const invalidToken of [undefined, '', 'x', 'x'.repeat(64), 'a'.repeat(44), 'a'.repeat(43)]) await assert.rejects(service.getPublic(invalidToken), { status: 404 });
  await assert.rejects(service.createAdmin('root', { businessName: 'Nome', expiresInDays: 31 }));
  await assert.rejects(service.createAdmin('root', { businessName: 'Nome', token: 'injetado' }));
});

test('persisted roles protect every admin action and are rechecked during writes', async () => {
  for (const repository of [createMemoryRepository(), createFirestoreRepository(firestoreFixture().db)]) {
    const { service } = await fixture(repository), invitation = await service.createAdmin('root', { businessName: 'Protegido' });
    for (const work of [() => service.createAdmin({ uid: 'other', platformRole: 'superadmin' }, { businessName: 'Não permitido' }), () => service.listAdmin('other'), () => service.getAdmin('other', invitation.invitation.id), () => service.revokeAdmin('other', invitation.invitation.id, { confirm: true }), () => service.approveAdmin('other', invitation.invitation.id, { confirm: true })]) await assert.rejects(work(), { status: 403 });
    const original = repository.updateClientRegistration.bind(repository);
    repository.updateClientRegistration = async (...args) => { await repository.putUser('root', { status: 'suspended', platformRole: 'superadmin', memberships: {} }); return original(...args); };
    await assert.rejects(service.revokeAdmin('root', invitation.invitation.id, { confirm: true }), { status: 403 });
    assert.equal((await repository.getClientRegistration(invitation.invitation.id)).status, 'invited');
  }
});

test('approval collision leaves the invitation and CRM unchanged; persisted encryption survives restart', async () => {
  const wire = firestoreFixture(), repository = createFirestoreRepository(wire.db), { service, vault } = await fixture(repository);
  const invitation = await service.createAdmin('root', { businessName: 'Conflito' }), id = invitation.invitation.id;
  await service.submitPublic(tokenOf(invitation), payload());
  const record = await repository.getClientRegistration(id);
  await repository.createTenant({ id: record.tenantId, name: 'Já existe' });
  await assert.rejects(service.approveAdmin('root', id, { confirm: true }), { status: 409 });
  assert.equal((await repository.getClientRegistration(id)).status, 'submitted'); assert.equal(await repository.getTenantCrm(record.tenantId), null);
  const restarted = createClientRegistrationService({ repository: createFirestoreRepository(wire.db), vault, publicUrl: 'https://piritur.com.br' });
  assert.equal((await restarted.getAdmin('root', id)).submission.email, payload().email);
  assert.equal([...wire.records.values()].some(value => JSON.stringify(value).includes('52998224725')), false);
});

test('numeric and alphanumeric CNPJ registrations preserve the selected identity without silently adapting financial capability', async () => {
  const { service, repository, vault } = await fixture();
  for (const document of ['11.222.333/0001-81', '12.abc.345/01de-35']) {
    const invitation = await service.createAdmin('root', { businessName: 'PJ de teste' });
    await service.submitPublic(tokenOf(invitation), payload({ personType: 'pj', document, businessCategory: 'compras' }));
    const approved = await service.approveAdmin('root', invitation.invitation.id, { confirm: true }), crm = await repository.getTenantCrm(approved.tenantId);
    assert.equal(crm.personType, 'pj'); assert.match(crm.documentMasked, /^\*\*\.\*\*\*\.\*\*\*\/\*\*\*\*-/);
    assert.equal(vault.open(crm.sealedDocument, { tenantId: crm.tenantId, kind: 'payments', provider: 'crm-document', environment: 'sandbox', version: crm.documentVersion }).document, document.replace(/[.\-/]/g, '').toUpperCase());
    assert.equal((await repository.getTenant(approved.tenantId)).mode, 'comercio');
  }
  assert.equal((await repository.listPlatformBoletos()).length, 0);
});

test('generic communication records keep namespaced identity and serialize concurrent updates without silent truncation', async () => {
  for (const repository of [createMemoryRepository(), createFirestoreRepository(firestoreFixture().db)]) {
    await repository.updatePlatformCommunicationRecord('outbox', 'message-one', () => ({ id: 'message-one', recipients: [] }));
    await Promise.all([
      repository.updatePlatformCommunicationRecord('outbox', 'message-one', previous => ({ ...previous, recipients: [...previous.recipients, 'first'] })),
      repository.updatePlatformCommunicationRecord('outbox', 'message-one', previous => ({ ...previous, recipients: [...previous.recipients, 'second'] })),
    ]);
    const stored = await repository.getPlatformCommunicationRecord('outbox', 'message-one'); assert.deepEqual(stored.recipients, ['first', 'second']);
    stored.recipients.push('unpersisted'); assert.equal((await repository.getPlatformCommunicationRecord('outbox', 'message-one')).recipients.length, 2);
    await repository.updatePlatformCommunicationRecord('templates', 'message-one', () => ({ id: 'message-one', body: 'Independent kind' }));
    assert.equal((await repository.getPlatformCommunicationRecord('templates', 'message-one')).body, 'Independent kind');
    await repository.updatePlatformCommunicationRecord('outbox', 'message-two', () => ({ id: 'message-two', recipients: [] }));
    await assert.rejects(repository.listPlatformCommunicationRecords('outbox', 1), { code: 'PAGINATION_REQUIRED' });
    assert.equal((await repository.listPlatformCommunicationRecords('outbox', 2)).length, 2);
    await assert.rejects(repository.updatePlatformCommunicationRecord('outbox', 'message-one', () => ({ id: 'message-other' })), { code: 'IDENTITY_MISMATCH' });
    await assert.rejects(repository.updatePlatformCommunicationRecord('unknown', 'message-one', () => ({ id: 'message-one' })), { code: 'INVALID_RECORD' });
    await assert.rejects(repository.updatePlatformCommunicationRecord('settings', '../escape', () => ({ id: '../escape' })), { status: 422 });
    await assert.rejects(repository.updatePlatformCommunicationRecord('settings', 'oversized', () => ({ id: 'oversized', body: 'x'.repeat(900000) })), { code: 'INVALID_RECORD' });
    assert.equal(await repository.getPlatformCommunicationRecord('settings', 'oversized'), null);
  }
});

test('communication lease fencing is checked atomically against the active owner and epoch in both stores', async () => {
  for (const repository of [createMemoryRepository(), createFirestoreRepository(firestoreFixture().db)]) {
    const at = '2026-12-03T12:00:00.000Z', expiresAt = '2026-12-03T12:01:00.000Z';
    await repository.updatePlatformCommunicationRecord('settings', 'lease', () => ({ id: 'lease', lease: { owner: 'one', epoch: 1, expiresAt } }));
    const guard = { lease: { id: 'lease', owner: 'one', epoch: 1, at } };
    await repository.updatePlatformCommunicationRecord('whatsapp-auth', 'private-auth', () => ({ id: 'private-auth', value: 'first' }), guard);
    await repository.updatePlatformCommunicationRecord('settings', 'lease', previous => ({ ...previous, lease: { owner: 'two', epoch: 2, expiresAt } }));
    await assert.rejects(repository.updatePlatformCommunicationRecord('whatsapp-auth', 'private-auth', previous => ({ ...previous, value: 'stale' }), guard), { code: 'PLATFORM_WHATSAPP_LEASE_LOST' });
    assert.equal((await repository.getPlatformCommunicationRecord('whatsapp-auth', 'private-auth')).value, 'first');
    await assert.rejects(repository.updatePlatformCommunicationRecord('whatsapp-auth', 'private-auth', previous => ({ ...previous, value: 'expired' }), { lease: { id: 'lease', owner: 'two', epoch: 2, at: '2026-12-03T12:01:00.000Z' } }), { code: 'PLATFORM_WHATSAPP_LEASE_LOST' });
    await repository.updatePlatformCommunicationRecord('whatsapp-auth', 'private-auth', previous => ({ ...previous, value: 'current' }), { lease: { id: 'lease', owner: 'two', epoch: 2, at } });
    assert.equal((await repository.getPlatformCommunicationRecord('whatsapp-auth', 'private-auth')).value, 'current');
  }
});
