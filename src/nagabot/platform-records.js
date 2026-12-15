// Private platform records. Domain services validate content; these boundaries
// enforce identity, authorization and atomic lifecycle changes on every write.
const clone = value => value == null ? null : structuredClone(value);
const plain = value => value && typeof value === 'object' && !Array.isArray(value) && [Object.prototype, null].includes(Object.getPrototypeOf(value));
const failure = (message, code, status) => Object.assign(new Error(message), { code, status });
const invalid = () => failure('Registro inválido para persistência.', 'INVALID_RECORD', 422);
const missing = () => failure('Cadastro não disponível.', 'registration_unavailable', 404);
const conflict = () => failure('Este cadastro já existe.', 'ALREADY_EXISTS', 409);
const identity = () => failure('A identidade do cadastro não corresponde ao registro.', 'IDENTITY_MISMATCH', 409);
const pagination = () => failure('Este volume exige paginação antes da consulta.', 'PAGINATION_REQUIRED', 503);
const iso = value => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(value) && Number.isFinite(Date.parse(value)) && new Date(value).toISOString() === value;
const actor = (value, uid) => { if (!value || value.uid !== uid || value.status !== 'active' || value.platformRole !== 'superadmin') throw failure('Esta ação exige o administrador geral.', 'superadmin_required', 403); };
const COMMUNICATION_KINDS = new Set(['templates', 'previews', 'outbox', 'settings', 'whatsapp-auth']);
const kindOf = kind => { if (!COMMUNICATION_KINDS.has(kind)) throw invalid(); return kind; };
const limitOf = limit => { if (!Number.isInteger(limit) || limit < 1 || limit > 1000) throw invalid(); return limit; };
const checkLease = (saved, lease) => {
  if (!lease) return;
  if (!saved || !iso(lease.at) || saved.lease?.owner !== lease.owner || saved.lease?.epoch !== lease.epoch || !iso(saved.lease?.expiresAt) || saved.lease.expiresAt <= lease.at) throw failure('A sessão pertence a outra instância ou perdeu sua reserva.', 'PLATFORM_WHATSAPP_LEASE_LOST', 409);
};
const registrationFields = ['id','tokenHash','tenantId','prospectId','businessName','status','expiresAt','createdAt','updatedAt','createdBy','submittedAt','approvedAt','approvedBy','revokedAt','revokedBy','submissionVersion','sealedSubmission','submissionDigest','documentMasked'];
const immutable = ['id','tokenHash','tenantId','prospectId','expiresAt','createdAt','createdBy','phoneVerificationRequired'];
const submittedImmutable = ['businessName','submittedAt','submissionVersion','sealedSubmission','submissionDigest','documentMasked'];
const transition = { invited: ['invited','submitted','revoked'], submitted: ['submitted','approved','revoked'], approved: ['approved'], revoked: ['revoked'] };

export function validateClientRegistrationRecord(value, id, validId, previous) {
  if (!plain(value) || value.id !== validId(id) || Object.keys(value).length !== registrationFields.length+(Object.hasOwn(value,'phoneVerificationRequired')?1:0) || Object.keys(value).some(key => !registrationFields.includes(key)&&key!=='phoneVerificationRequired') || Object.hasOwn(value,'phoneVerificationRequired')&&value.phoneVerificationRequired!==true) throw invalid();
  if (!/^[a-f0-9]{64}$/.test(value.id) || value.tokenHash !== value.id || typeof value.businessName !== 'string' || value.businessName.trim().length < 2 || value.businessName.length > 160 || /[\x00-\x1f\x7f]/.test(value.businessName)) throw invalid();
  validId(value.tenantId); validId(value.createdBy); if (value.prospectId !== '') validId(value.prospectId);
  if (!Object.hasOwn(transition, value.status) || !['expiresAt','createdAt','updatedAt'].every(key => iso(value[key])) || value.expiresAt <= value.createdAt || value.updatedAt < value.createdAt) throw invalid();
  for (const key of ['submittedAt','approvedAt','revokedAt']) if (value[key] !== '' && (!iso(value[key]) || value[key] < value.createdAt || value[key] > value.updatedAt)) throw invalid();
  const hasSubmission = Boolean(value.sealedSubmission);
  if (hasSubmission) {
    const envelope = value.sealedSubmission;
    if (!plain(envelope) || Object.keys(envelope).length !== 5 || Object.keys(envelope).some(key => !['schema','algorithm','iv','tag','ciphertext'].includes(key)) || envelope.schema !== 1 || envelope.algorithm !== 'aes-256-gcm' || ![envelope.iv,envelope.tag,envelope.ciphertext].every(part => typeof part === 'string' && /^[A-Za-z0-9+/]+={0,2}$/.test(part)) || Buffer.from(envelope.iv, 'base64').length !== 12 || Buffer.from(envelope.tag, 'base64').length !== 16 || envelope.ciphertext.length > 64000 || !value.submittedAt || !/^[a-f0-9]{64}$/.test(value.submissionDigest) || !/^(?:\*\*\*\.\*\*\*\.\*\*\*-|\*\*\.\*\*\*\.\*\*\*\/\*\*\*\*-)\d{2}$/.test(value.documentMasked)) throw invalid();
    validId(value.submissionVersion);
  } else if (value.sealedSubmission !== null || value.submittedAt !== '' || value.submissionVersion !== '' || value.submissionDigest !== '' || value.documentMasked !== '') throw invalid();
  if (['submitted','approved'].includes(value.status) && !hasSubmission || value.status === 'invited' && hasSubmission) throw invalid();
  if (value.status === 'approved') { if (!value.approvedAt || value.approvedAt < value.submittedAt || value.revokedAt !== '' || value.revokedBy !== '') throw invalid(); validId(value.approvedBy); }
  else if (value.approvedAt !== '' || value.approvedBy !== '') throw invalid();
  if (value.status === 'revoked') { if (!value.revokedAt) throw invalid(); validId(value.revokedBy); }
  else if (value.revokedAt !== '' || value.revokedBy !== '') throw invalid();
  if (previous) {
    if (immutable.some(key => value[key] !== previous[key]) || !transition[previous.status]?.includes(value.status) || value.updatedAt < previous.updatedAt) throw identity();
    if (previous.sealedSubmission && submittedImmutable.some(key => JSON.stringify(value[key]) !== JSON.stringify(previous[key]))) throw identity();
    if (['approved','revoked'].includes(previous.status) && JSON.stringify(value) !== JSON.stringify(previous)) throw identity();
  }
  return value;
}

const communicationRecord = (value, id, record, validId) => {
  const checked = record(value);
  if (checked.id !== validId(id)) throw identity();
  return checked;
};

export function createMemoryPlatformRecords({ serial, record, validId, users, tenants, tenantCrm, tenantRecord, userRecord, crmRecord }) {
  const registrations = new Map(), communications = new Map();
  const registration = (value, id = value?.id, previous) => validateClientRegistrationRecord(record(value), id, validId, previous);
  const get = id => registrations.get(validId(id));
  const communicationsFor = kind => { kindOf(kind); if (!communications.has(kind)) communications.set(kind, new Map()); return communications.get(kind); };
  const assertAdmin = uid => actor(users.has(validId(uid)) ? userRecord(users.get(uid), uid) : null, uid);
  return {
    async getClientRegistration(id) { const value = get(id); return value ? clone(registration(value, id)) : null; },
    async listClientRegistrations() { if (registrations.size > 500) throw pagination(); return [...registrations.values()].map(value => clone(registration(value))); },
    createClientRegistration(value, { actorUid } = {}) { return serial(() => {
      assertAdmin(actorUid); const next = registration(value); if (next.status !== 'invited' || next.createdBy !== actorUid) throw invalid();
      if (registrations.has(next.id)) throw conflict(); if (registrations.size >= 500) throw pagination(); registrations.set(next.id, next); return clone(next);
    }); },
    updateClientRegistration(id, fn, { actorUid } = {}) { return serial(async () => {
      if (actorUid !== undefined) assertAdmin(actorUid);
      const current = get(id); if (!current) throw missing(); registration(current, id);
      const next = registration(await fn(clone(current)), id, current);
      if (actorUid === undefined && !(current.status === 'invited' && next.status === 'submitted' || JSON.stringify(next) === JSON.stringify(current))) throw invalid();
      if (next.status === 'approved' && current.status !== 'approved') throw invalid();
      registrations.set(id, next); return clone(next);
    }); },
    approveClientRegistration(id, { actorUid, tenantId, build } = {}) { return serial(async () => {
      assertAdmin(actorUid); const current = get(id); if (!current) throw missing(); registration(current, id); validId(tenantId);
      if (current.tenantId !== tenantId) throw identity();
      const existingTenant = tenants.get(tenantId), existingCrm = tenantCrm.get(tenantId);
      if (current.status === 'approved') {
        if (!existingTenant || !existingCrm || existingTenant.registrationId !== id) throw identity();
        return clone(current);
      }
      if (existingTenant || existingCrm) throw failure('O cliente reservado já existe. Confira o cadastro.', 'registration_tenant_conflict', 409);
      const built = await build(clone(current)), next = registration(built?.registration, id, current);
      if (current.status !== 'submitted' || next.status !== 'approved' || next.approvedBy !== actorUid || !built.tenant || !built.crm) throw invalid();
      const checkedTenant = record(built.tenant), checkedCrm = record(built.crm); tenantRecord(checkedTenant, tenantId); crmRecord(checkedCrm, tenantId);
      if (checkedTenant.registrationId !== id || checkedTenant.accessStatus !== 'pending_access' || checkedCrm.partnerStatus !== 'inactive' || checkedCrm.isFeatured !== false || checkedTenant.salesEnabled !== false) throw invalid();
      registrations.set(id, next); tenants.set(tenantId, checkedTenant); tenantCrm.set(tenantId, checkedCrm); return clone(next);
    }); },
    async getPlatformCommunicationRecord(kind, id) { return clone(communicationsFor(kind).get(validId(id))); },
    async listPlatformCommunicationRecords(kind, limit = 200) { const values = [...communicationsFor(kind).values()]; limitOf(limit); if (values.length > limit) throw pagination(); return clone(values); },
    async listPendingRegistrationAccessDeliveries() { return clone([...communicationsFor('settings').values()].filter(row=>row.kind==='registration-access-delivery'&&row.status==='pending').slice(0,4)); },
    updatePlatformCommunicationRecord(kind, id, fn, { lease } = {}) { return serial(async () => {
      if (lease) checkLease(communicationsFor('settings').get(validId(lease.id)), lease);
      const values = communicationsFor(kind); validId(id); const next = communicationRecord(await fn(clone(values.get(id))), id, record, validId); values.set(id, next); return clone(next);
    }); },
  };
}

export function createFirestorePlatformRecords({ db, root, record, validId, tenantRecord, userRecord, crmRecord }) {
  const registrationRef = id => root.collection('clientRegistrations').doc(validId(id));
  const userRef = id => root.collection('users').doc(validId(id));
  const tenantRef = id => root.collection('tenants').doc(validId(id));
  const crmRef = id => root.collection('tenantCrm').doc(validId(id));
  const registration = (value, id = value?.id, previous) => validateClientRegistrationRecord(record(value), id, validId, previous);
  const readActor = (snapshot, uid) => actor(snapshot.exists ? userRecord(snapshot.data(), uid) : null, uid);
  const communicationRef = (kind, id) => root.collection('communications_' + kindOf(kind)).doc(validId(id));
  return {
    async getClientRegistration(id) { const saved = await registrationRef(id).get(); return saved.exists ? registration(saved.data(), id) : null; },
    async listClientRegistrations() { const saved = await root.collection('clientRegistrations').limit(501).get(); if (saved.size > 500) throw pagination(); return saved.docs.map(doc => registration(doc.data(), doc.id)); },
    createClientRegistration(value, { actorUid } = {}) { return db.runTransaction(async tx => {
      const next = registration(value), ref = registrationRef(next.id);
      const [user, existing, all] = await Promise.all([tx.get(userRef(actorUid)), tx.get(ref), tx.get(root.collection('clientRegistrations').select('id').limit(501))]);
      readActor(user, actorUid); if (next.status !== 'invited' || next.createdBy !== actorUid) throw invalid();
      if (existing.exists) throw conflict(); if (all.size >= 500) throw pagination(); tx.set(ref, next); return next;
    }); },
    updateClientRegistration(id, fn, { actorUid } = {}) { return db.runTransaction(async tx => {
      const ref = registrationRef(id), [saved, user] = await Promise.all([tx.get(ref), actorUid === undefined ? null : tx.get(userRef(actorUid))]);
      if (actorUid !== undefined) readActor(user, actorUid); if (!saved.exists) throw missing();
      const current = registration(saved.data(), id), next = registration(await fn(clone(current)), id, current);
      if (actorUid === undefined && !(current.status === 'invited' && next.status === 'submitted' || JSON.stringify(next) === JSON.stringify(current))) throw invalid();
      if (next.status === 'approved' && current.status !== 'approved') throw invalid();
      tx.set(ref, next); return next;
    }); },
    approveClientRegistration(id, { actorUid, tenantId, build } = {}) { return db.runTransaction(async tx => {
      const ref = registrationRef(id), tid = tenantRef(tenantId), cid = crmRef(tenantId);
      const [user, saved, existingTenant, existingCrm] = await Promise.all([tx.get(userRef(actorUid)), tx.get(ref), tx.get(tid), tx.get(cid)]);
      readActor(user, actorUid); if (!saved.exists) throw missing(); const current = registration(saved.data(), id);
      if (current.tenantId !== tenantId) throw identity();
      if (current.status === 'approved') {
        if (!existingTenant.exists || !existingCrm.exists || tenantRecord(existingTenant.data(), tenantId).registrationId !== id) throw identity();
        crmRecord(existingCrm.data(), tenantId); return current;
      }
      if (existingTenant.exists || existingCrm.exists) throw failure('O cliente reservado já existe. Confira o cadastro.', 'registration_tenant_conflict', 409);
      const built = await build(clone(current)), next = registration(built?.registration, id, current);
      if (current.status !== 'submitted' || next.status !== 'approved' || next.approvedBy !== actorUid || !built.tenant || !built.crm) throw invalid();
      const checkedTenant = record(built.tenant), checkedCrm = record(built.crm); tenantRecord(checkedTenant, tenantId); crmRecord(checkedCrm, tenantId);
      if (checkedTenant.registrationId !== id || checkedTenant.accessStatus !== 'pending_access' || checkedCrm.partnerStatus !== 'inactive' || checkedCrm.isFeatured !== false || checkedTenant.salesEnabled !== false) throw invalid();
      tx.set(ref, next); tx.set(tid, checkedTenant); tx.set(cid, checkedCrm); return next;
    }); },
    async getPlatformCommunicationRecord(kind, id) { const saved = await communicationRef(kind, id).get(); return saved.exists ? communicationRecord(saved.data(), id, record, validId) : null; },
    async listPlatformCommunicationRecords(kind, limit = 200) { limitOf(limit); const saved = await root.collection('communications_' + kindOf(kind)).limit(limit + 1).get(); if (saved.size > limit) throw pagination(); return saved.docs.map(doc => communicationRecord(doc.data(), doc.id, record, validId)); },
    async listPendingRegistrationAccessDeliveries() { const saved=await root.collection('communications_settings').where('kind','==','registration-access-delivery').where('status','==','pending').limit(4).get();return saved.docs.map(doc=>communicationRecord(doc.data(),doc.id,record,validId)); },
    updatePlatformCommunicationRecord(kind, id, fn, { lease } = {}) { return db.runTransaction(async tx => {
      const ref = communicationRef(kind, id), [saved, leaseRecord] = await Promise.all([tx.get(ref), lease ? tx.get(communicationRef('settings', lease.id)) : null]);
      if (lease) checkLease(leaseRecord?.exists ? leaseRecord.data() : null, lease);
      const previous = saved.exists ? communicationRecord(saved.data(), id, record, validId) : null;
      const next = communicationRecord(await fn(clone(previous)), id, record, validId); tx.set(ref, next); return next;
    }); },
  };
}
