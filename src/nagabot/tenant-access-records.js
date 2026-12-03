const copy = value => value == null ? null : structuredClone(value);
const plain = value => value && typeof value === 'object' && !Array.isArray(value) && [Object.prototype, null].includes(Object.getPrototypeOf(value));
const fault = (message, code = 'INVALID_RECORD', status = 422) => Object.assign(new Error(message), { code, status });
const identity = () => fault('A identidade do acesso não corresponde ao cadastro.', 'IDENTITY_MISMATCH', 409);
const missing = () => fault('Cliente não encontrado.', 'tenant_not_found', 404);
const iso = value => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(value) && Number.isFinite(Date.parse(value)) && new Date(value).toISOString() === value;
const canonical = value => Array.isArray(value) ? value.map(canonical) : plain(value) ? Object.fromEntries(Object.keys(value).sort().map(key => [key, canonical(value[key])])) : value;
const same = (one, two) => JSON.stringify(canonical(one)) === JSON.stringify(canonical(two));
const fields = ['id','tokenHash','tenantId','registrationId','uid','email','emailMasked','businessName','name','crmUpdatedAt','status','createdAt','updatedAt','createdBy','expiresAt','claimId','claimUntil','providerAttemptedAt','providerCreatedAt','activatedAt','revokedAt','lastError'];
const immutable = ['id','tokenHash','tenantId','registrationId','uid','email','emailMasked','businessName','name','crmUpdatedAt','createdAt','createdBy','expiresAt'];
const states = { invited: ['invited','provisioning','revoked'], provisioning: ['provisioning','activated','requires_review','blocked'], requires_review: ['requires_review','provisioning','revoked'], blocked: ['blocked','revoked'], activated: ['activated'], revoked: ['revoked'] };
const errors = ['','identity_lookup_unavailable','existing_account','identity_not_confirmed','identity_creation_uncertain','activation_finalize_uncertain','replaced','revoked'];

export function validateTenantAccessInvite(value, id, validId, previous) {
  if (!plain(value) || value.id !== validId(id) || !/^[a-f0-9]{64}$/.test(id) || value.tokenHash !== id || Object.keys(value).length !== fields.length || Object.keys(value).some(key => !fields.includes(key))) throw fault('Convite de acesso inválido.');
  for (const key of ['tenantId','registrationId','uid','createdBy']) validId(value[key]);
  if (!Object.hasOwn(states, value.status) || !errors.includes(value.lastError) || typeof value.email !== 'string' || value.email.length > 254 || value.email !== value.email.trim().toLowerCase() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.email) || value.emailMasked !== value.email.slice(0, 1) + '***@' + value.email.split('@').at(-1)) throw fault('Identidade do convite inválida.');
  if (typeof value.businessName !== 'string' || value.businessName.length < 2 || value.businessName.length > 160 || typeof value.name !== 'string' || !value.name || value.name.length > 120 || /[\x00-\x1f\x7f]/.test(value.businessName + value.name)) throw fault('Identificação do responsável inválida.');
  for (const key of ['createdAt','updatedAt','expiresAt','crmUpdatedAt']) if (!iso(value[key])) throw fault('Data do acesso inválida.');
  if (value.updatedAt < value.createdAt || value.expiresAt <= value.createdAt) throw fault('Prazo do acesso inválido.');
  for (const key of ['providerAttemptedAt','providerCreatedAt','activatedAt','revokedAt','claimUntil']) if (value[key] !== '' && !iso(value[key])) throw fault('Estado do acesso inválido.');
  if (value.providerAttemptedAt && value.providerAttemptedAt < value.createdAt || value.activatedAt && value.activatedAt < value.providerAttemptedAt || value.revokedAt && value.revokedAt < value.createdAt) throw fault('Sequência do acesso inválida.');
  if (value.status === 'provisioning') { validId(value.claimId); if (!value.claimUntil || value.claimUntil <= value.updatedAt) throw fault('Reserva da ativação inválida.'); }
  else if (value.claimId !== '' || value.claimUntil !== '') throw fault('Reserva da ativação inválida.');
  if (value.status === 'activated') { if (!value.providerAttemptedAt || !value.providerCreatedAt || !value.activatedAt || value.revokedAt || value.lastError) throw fault('Ativação incompleta.'); }
  else if (value.providerCreatedAt !== '' || value.activatedAt !== '') throw fault('Ativação incompleta.');
  if (value.status === 'revoked' ? !value.revokedAt : value.revokedAt !== '') throw fault('Revogação inválida.');
  if (previous) {
    if (immutable.some(key => value[key] !== previous[key]) || !states[previous.status]?.includes(value.status) || value.updatedAt < previous.updatedAt || previous.providerAttemptedAt && value.providerAttemptedAt !== previous.providerAttemptedAt) throw identity();
    if (['activated','revoked'].includes(previous.status) && !same(value, previous)) throw identity();
  }
  return value;
}

function checkedBundle(bundle, ctx, options, { record, validId, userRecord, tenantRecord }) {
  if (!plain(bundle) || Object.keys(bundle).some(key => !['invitation','tenant','user','previousInvitation'].includes(key))) throw fault('Transação de acesso inválida.');
  const invitation = validateTenantAccessInvite(record(bundle.invitation), options.id, validId, ctx.invitation);
  if (invitation.tenantId !== options.tenantId || invitation.uid !== options.uid || !ctx.tenant || ctx.tenant.id !== options.tenantId) throw identity();
  if (!ctx.invitation && (!options.actorUid || invitation.createdBy !== options.actorUid || invitation.status !== 'invited')) throw fault('O convite exige o administrador.', 'superadmin_required', 403);
  const result = { invitation };
  if (bundle.tenant) {
    const tenant = record(bundle.tenant); tenantRecord(tenant, options.tenantId);
    const allowed = new Set(['accessStatus','activeAccessInviteId','accessUid','updatedAt']);
    if (!same(Object.fromEntries(Object.entries(tenant).filter(([key]) => !allowed.has(key))), Object.fromEntries(Object.entries(ctx.tenant).filter(([key]) => !allowed.has(key))))) throw identity();
    result.tenant = tenant;
  }
  if (bundle.user) {
    const user = record(bundle.user); userRecord(user, invitation.uid);
    if (invitation.status !== 'activated' || !result.tenant || ctx.tenant.status !== 'active' || ctx.tenant.activeAccessInviteId !== invitation.id || ctx.registration?.status !== 'approved' || ctx.registration.id !== invitation.registrationId || ctx.registration.tenantId !== invitation.tenantId || ctx.crm?.email?.trim().toLowerCase() !== invitation.email || ctx.crm.updatedAt !== invitation.crmUpdatedAt) throw identity();
    if (user.email !== invitation.email || user.status !== 'active' || user.platformRole != null || !plain(user.memberships) || Object.keys(user.memberships).length !== 1 || user.memberships[invitation.tenantId] !== 'admin' || result.tenant.accessStatus !== 'active' || result.tenant.accessUid !== invitation.uid || result.tenant.activeAccessInviteId !== invitation.id) throw identity();
    if (ctx.user && (ctx.user.uid !== user.uid || ctx.user.email?.toLowerCase() !== user.email || ctx.user.status !== 'active' || ctx.user.platformRole != null || !same(ctx.user.memberships, user.memberships))) throw identity();
    result.user = user;
  } else if (invitation.status === 'activated' && ctx.invitation?.status !== 'activated') throw identity();
  if (bundle.previousInvitation) {
    if (!options.actorUid || !ctx.activeInvitation || ctx.activeInvitation.id === options.id || ctx.activeInvitation.providerAttemptedAt || ['activated','provisioning'].includes(ctx.activeInvitation.status)) throw identity();
    const previous = validateTenantAccessInvite(record(bundle.previousInvitation), ctx.activeInvitation.id, validId, ctx.activeInvitation);
    if (previous.status !== 'revoked') throw identity(); result.previousInvitation = previous;
  }
  if (!ctx.invitation && (!result.tenant || result.tenant.activeAccessInviteId !== invitation.id || result.tenant.accessStatus !== 'invited')) throw identity();
  if (!options.actorUid && result.tenant && invitation.status !== 'activated') throw identity();
  return result;
}
const checkActor = (value, uid) => { if (!value || value.uid !== uid || value.status !== 'active' || value.platformRole !== 'superadmin') throw fault('Esta ação exige o administrador geral.', 'superadmin_required', 403); };

export function createMemoryTenantAccessRecords({ serial, record, validId, users, tenants, tenantCrm, userRecord, tenantRecord, crmRecord, getRegistration }) {
  const invites = new Map();
  const invite = (value, id = value?.id) => value ? validateTenantAccessInvite(record(value), id, validId) : null;
  return {
    async getTenantAccessInvite(id) { return copy(invite(invites.get(validId(id)), id)); },
    transactTenantAccessInvite(id, { actorUid, tenantId, uid, build }) { return serial(async () => {
      validId(id); validId(tenantId); validId(uid);
      const actor = actorUid ? users.get(validId(actorUid)) : null; if (actorUid) checkActor(actor ? userRecord(actor, actorUid) : null, actorUid);
      const tenant = tenants.get(tenantId); if (!tenant) throw missing(); tenantRecord(tenant, tenantId);
      const crm = tenantCrm.get(tenantId); if (crm) crmRecord(crm, tenantId);
      const registration = tenant.registrationId ? await getRegistration(tenant.registrationId) : null;
      const current = invite(invites.get(id), id), activeInvitation = tenant.activeAccessInviteId ? invite(invites.get(tenant.activeAccessInviteId), tenant.activeAccessInviteId) : null;
      if (current && (current.tenantId !== tenantId || current.uid !== uid)) throw identity();
      const user = users.get(uid); if (user) userRecord(user, uid);
      const ctx = copy({ invitation: current, tenant, crm: crm || null, registration, user: user || null, activeInvitation, actor });
      const result = checkedBundle(await build(copy(ctx)), ctx, { id, actorUid, tenantId, uid }, { record, validId, userRecord, tenantRecord });
      invites.set(id, result.invitation); if (result.previousInvitation) invites.set(result.previousInvitation.id, result.previousInvitation); if (result.tenant) tenants.set(tenantId, result.tenant); if (result.user) users.set(uid, result.user);
      return copy(result.invitation);
    }); },
  };
}

export function createFirestoreTenantAccessRecords({ db, root, record, validId, userRecord, tenantRecord, crmRecord }) {
  const ref = id => root.collection('tenantAccessInvites').doc(validId(id));
  const tenantRef = id => root.collection('tenants').doc(validId(id));
  const userRef = id => root.collection('users').doc(validId(id));
  const invite = (snapshot, id = snapshot.id) => snapshot.exists ? validateTenantAccessInvite(record(snapshot.data()), id, validId) : null;
  return {
    async getTenantAccessInvite(id) { return invite(await ref(id).get(), id); },
    transactTenantAccessInvite(id, { actorUid, tenantId, uid, build }) { return db.runTransaction(async tx => {
      validId(id); validId(tenantId); validId(uid);
      const tid = tenantRef(tenantId), savedTenant = await tx.get(tid); if (!savedTenant.exists) throw missing();
      const tenant = tenantRecord(savedTenant.data(), tenantId);
      const [savedInvite, savedCrm, savedUser, savedActor, savedRegistration, savedActive] = await Promise.all([
        tx.get(ref(id)), tx.get(root.collection('tenantCrm').doc(tenantId)), tx.get(userRef(uid)), actorUid ? tx.get(userRef(actorUid)) : null,
        tenant.registrationId ? tx.get(root.collection('clientRegistrations').doc(validId(tenant.registrationId))) : null,
        tenant.activeAccessInviteId ? tx.get(ref(tenant.activeAccessInviteId)) : null,
      ]);
      const actor = savedActor?.exists ? userRecord(savedActor.data(), actorUid) : null; if (actorUid) checkActor(actor, actorUid);
      const current = invite(savedInvite, id), crm = savedCrm.exists ? crmRecord(savedCrm.data(), tenantId) : null, user = savedUser.exists ? userRecord(savedUser.data(), uid) : null;
      if (current && (current.tenantId !== tenantId || current.uid !== uid)) throw identity();
      const ctx = copy({ invitation: current, tenant, crm, registration: savedRegistration?.exists ? savedRegistration.data() : null, user, actor, activeInvitation: savedActive ? invite(savedActive, tenant.activeAccessInviteId) : null });
      const result = checkedBundle(await build(copy(ctx)), ctx, { id, actorUid, tenantId, uid }, { record, validId, userRecord, tenantRecord });
      tx.set(ref(id), result.invitation); if (result.previousInvitation) tx.set(ref(result.previousInvitation.id), result.previousInvitation); if (result.tenant) tx.set(tid, result.tenant); if (result.user) tx.set(userRef(uid), result.user);
      return result.invitation;
    }); },
  };
}
