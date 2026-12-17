import { reviewIndexChange } from './booking-reviews.js';
import { assertId, failure, requireTenantRole } from './policy.js';

const kinds = new Set(['settings', 'leads', 'conversations', 'properties', 'requests', 'usage', 'receipts', 'profile-revisions', 'whatsapp-auth', 'whatsapp-settings', 'whatsapp-sends', 'booking-notifications']);
const clone = value => value == null ? null : structuredClone(value);
const path = (tenantId, kind, id) => { assertId(tenantId); assertId(id); if (!kinds.has(kind)) throw failure('Coleção inválida.', 'invalid_workspace_collection'); return `${tenantId}/${kind}/${id}`; };
const permitted = (tenant, user, options = {}) => {
  if (!tenant) throw failure('Cliente não encontrado.', 'tenant_not_found', 404);
  if (options.internal === true) { if (tenant.status !== 'active') throw failure('Cliente suspenso.', 'tenant_suspended', 403); return; }
  if (!options.actorUid || user?.uid !== options.actorUid || user.status !== 'active') throw failure('Acesso não autorizado.', 'access_denied', 403);
  requireTenantRole(user, tenant, options.roles || ['admin', 'operator']);
  if (options.module && tenant.modules?.[options.module] !== true && user.platformRole !== 'superadmin') throw failure('Módulo não habilitado.', 'module_disabled', 403);
};
function identity(record, tenantId, id) {
  if (!record || record.id !== id || record.tenantId !== tenantId) throw failure('Registro fora do espaço solicitado.', 'workspace_identity_mismatch', 409);
  return record;
}
const limitValue = options => { const limit = options?.limit ?? 500; if (!Number.isInteger(limit) || limit < 1 || limit > 1000) throw failure('Limite inválido.', 'invalid_limit'); return limit; };
const tooMany = () => failure('Este volume exige paginação antes de consultar o relatório completo.', 'workspace_pagination_required', 503);
const metricFields = Object.freeze({
  leads: ['id', 'tenantId', 'createdAt', 'stage'],
  conversations: ['id', 'tenantId', 'createdAt'],
  properties: ['id', 'tenantId', 'status', 'inventory'],
  requests: ['id', 'tenantId', 'createdAt', 'status'],
  usage: ['id', 'tenantId', 'day', 'count'],
});
const inboxFields = Object.freeze(['id', 'tenantId', 'contactName', 'phone', 'channel', 'status', 'mode', 'lastMessage', 'createdAt', 'updatedAt']);
const projection = (kind, options) => {
  const summary = options?.summary;
  if (summary === undefined || summary === false) return null;
  const fields = summary === true ? metricFields[kind] : summary === 'inbox' && kind === 'conversations' ? inboxFields : null;
  if (!fields) throw failure('Resumo indisponível para esta coleção.', 'invalid_workspace_projection');
  return fields;
};
const project = (value, fields) => fields ? Object.fromEntries(fields.filter(key => Object.hasOwn(value, key)).map(key => [key, clone(value[key])])) : clone(value);
const checkedLease = (value, lease) => {
  if (!lease) return;
  if (!value || value.lease?.owner !== lease.owner || value.lease?.epoch !== lease.epoch || !Number.isFinite(Date.parse(lease.at)) || !Number.isFinite(Date.parse(value.lease?.expiresAt)) || Date.parse(value.lease.expiresAt) <= Date.parse(lease.at)) throw failure('A conexão pertence a outra instância.', 'PLATFORM_WHATSAPP_LEASE_LOST', 409);
};
const bookingNotificationQuery = (options = {}) => {
  if (!options || typeof options !== 'object' || Array.isArray(options) || Object.keys(options).some(key => !['status', 'limit'].includes(key))) throw failure('Consulta de confirmações inválida.', 'invalid_booking_notification_query');
  const { status, limit = 50 } = options;
  if (status !== undefined && !['queued', 'sending', 'sent', 'requires_review', 'cancelled'].includes(status) || !Number.isInteger(limit) || limit < 1 || limit > 50) throw failure('Consulta de confirmações inválida.', 'invalid_booking_notification_query');
  return { status, limit };
};

/** Private records live below the owning tenant, never in a shared global inbox. */
export function createMemoryTenantRecords({ serial, record, users, tenants, workspaceRecords = new Map() }) {
  const records = workspaceRecords, reviews = new Map();
  return {
    async bookingReviewEntry(key) { return clone(reviews.get(key)); },
    async dueBookingReviews(at) {
      return [...reviews].filter(([,row])=>row.dueAt && row.dueAt<=at)
        .sort((a,b)=>a[1].dueAt.localeCompare(b[1].dueAt)).slice(0,25).map(([key,row])=>({key,...row}));
    },
    deferBookingReview(entry, dueAt) {
      return serial(async () => {
        const row = reviews.get(entry.key);
        if (row?.dueAt===entry.dueAt && row.id===entry.id) reviews.set(entry.key,{...row,dueAt});
      });
    },
    async getTenantWorkspaceRecord(tid, kind, id) { const value = records.get(path(tid, kind, id)); return value ? clone(identity(value, tid, id)) : null; },
    async listTenantWorkspaceRecords(tid, kind, options) {
      path(tid, kind, 'list'); const limit = limitValue(options), fields = projection(kind, options);
      const values = [...records.entries()].filter(([key]) => key.startsWith(`${tid}/${kind}/`));
      if (values.length > limit) throw tooMany();
      return values.map(([key, value]) => project(identity(value, tid, key.split('/').at(-1)), fields));
    },
    async listTenantBookingNotificationRecords(tid, options) {
      path(tid, 'booking-notifications', 'list'); const { status, limit } = bookingNotificationQuery(options);
      return [...records.entries()].filter(([key]) => key.startsWith(`${tid}/booking-notifications/`))
        .map(([key, value]) => identity(value, tid, key.split('/').at(-1)))
        .filter(value => status === undefined || value.status === status)
        .sort((a, b) => status === undefined ? String(b.createdAt).localeCompare(String(a.createdAt)) : a.id.localeCompare(b.id))
        .slice(0, limit).map(clone);
    },
    updateTenantWorkspaceRecord(tid, kind, id, fn, options = {}) {
      const key = path(tid, kind, id);
      return serial(async () => {
        const tenant = clone(tenants.get(tid)), user = options.actorUid ? clone(users.get(options.actorUid)) : null;
        permitted(tenant, user, options);
        if (options.lease) checkedLease(records.get(path(tid, options.lease.kind || 'whatsapp-settings', options.lease.id)), options.lease);
        const previous = clone(records.get(key)); if (previous) identity(previous, tid, id);
        const next = identity(record(await fn(previous, { tenant, user })), tid, id);
        const change = kind === 'requests' && reviewIndexChange(previous,next);
        if (change) {
          if (change.key) change.check(reviews.get(change.key));
          if (change.remove) reviews.delete(change.remove);
          if (change.key) reviews.set(change.key,change.entry);
        }
        records.set(key, next); return clone(next);
      });
    },
  };
}

export function createFirestoreTenantRecords({ db, root, record }) {
  const reviews = () => root.collection('bookingReviewIndex');
  const ref = (tid, kind, id) => { path(tid, kind, id); return root.collection('tenants').doc(tid).collection('workspace_' + kind).doc(id); };
  return {
    async bookingReviewEntry(key) { return (await reviews().doc(assertId(key)).get()).data() || null; },
    async dueBookingReviews(at) {
      const rows = await reviews().where('dueAt','<=',at).orderBy('dueAt').limit(25).get();
      return rows.docs.map(row=>({key:row.id,...row.data()}));
    },
    deferBookingReview(entry,dueAt) {
      return db.runTransaction(async tx=>{
        const reference = reviews().doc(assertId(entry.key)), row = (await tx.get(reference)).data();
        if (row?.dueAt===entry.dueAt && row.id===entry.id) tx.set(reference,{...row,dueAt});
      });
    },
    async getTenantWorkspaceRecord(tid, kind, id) { const snap = await ref(tid, kind, id).get(); return snap.exists ? identity(snap.data(), tid, id) : null; },
    async listTenantWorkspaceRecords(tid, kind, options) {
      path(tid, kind, 'list'); const fields = projection(kind, options), limit = limitValue(options);
      let query = root.collection('tenants').doc(tid).collection('workspace_' + kind).limit(limit + 1);
      // Server-side field masks omit transcripts and PII before transfer. The
      // final projection also protects adapters/test doubles lacking select().
      if (fields && typeof query.select === 'function') query = query.select(...fields);
      const result = await query.get();
      if (result.docs.length > limit) throw tooMany(); return result.docs.map(snap => project(identity(snap.data(), tid, snap.id), fields));
    },
    async listTenantBookingNotificationRecords(tid, options) {
      path(tid, 'booking-notifications', 'list'); const { status, limit } = bookingNotificationQuery(options);
      let query = root.collection('tenants').doc(tid).collection('workspace_booking-notifications');
      // A single-field status query bounds dispatch without scanning historical
      // receipts, and avoids a compound-index dependency during deployment.
      query = status === undefined ? query.orderBy('createdAt', 'desc') : query.where('status', '==', status);
      const result = await query.limit(limit).get();
      return result.docs.map(snap => clone(identity(snap.data(), tid, snap.id)));
    },
    updateTenantWorkspaceRecord(tid, kind, id, fn, options = {}) {
      const reference = ref(tid, kind, id); if (options.actorUid) assertId(options.actorUid);
      return db.runTransaction(async tx => {
        const [tenantSnap, userSnap, current, leaseSnap] = await Promise.all([tx.get(root.collection('tenants').doc(tid)), options.actorUid ? tx.get(root.collection('users').doc(options.actorUid)) : null, tx.get(reference), options.lease ? tx.get(ref(tid, options.lease.kind || 'whatsapp-settings', options.lease.id)) : null]);
        const tenant = tenantSnap.exists ? tenantSnap.data() : null, user = userSnap?.exists ? userSnap.data() : null;
        permitted(tenant, user, options);
        if (options.lease) checkedLease(leaseSnap?.exists ? leaseSnap.data() : null, options.lease);
        const previous = current.exists ? identity(current.data(), tid, id) : null;
        const next = identity(record(await fn(clone(previous), { tenant, user })), tid, id);
        const change = kind === 'requests' && reviewIndexChange(previous,next);
        if (change) {
          if (change.key) {
            const index = reviews().doc(change.key);
            change.check((await tx.get(index)).data());
            tx.set(index,change.entry);
          }
          if (change.remove) tx.delete(reviews().doc(change.remove));
        }
        tx.set(reference, next); return next;
      });
    },
  };
}
