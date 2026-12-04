import { assertId, failure, requireTenantRole } from './policy.js';

function permitted(tenant, user) {
  if (!user || user.status !== 'active') throw failure('Acesso não autorizado.', 'access_denied', 403);
  requireTenantRole(user, tenant, ['admin']);
  if (tenant.status !== 'active') throw failure('Este cliente está suspenso.', 'tenant_suspended', 403);
}

/** Only this top-level field can be written through the branding transaction. */
export function createMemoryTenantBrandingRecords({ serial, record, tenants, users }) {
  return { updateTenantBranding(tenantId, actorUid, transform) { return serial(async () => {
    assertId(tenantId); assertId(actorUid);
    const tenant = structuredClone(tenants.get(tenantId)), user = structuredClone(users.get(actorUid)); permitted(tenant, user);
    const branding = record(await transform(structuredClone(tenant.branding || {}), { tenant, user }));
    const next = record({ ...tenant, branding }); tenants.set(tenantId, next); return structuredClone(next);
  }); } };
}

export function createFirestoreTenantBrandingRecords({ db, root, record }) {
  return { updateTenantBranding(tenantId, actorUid, transform) { return db.runTransaction(async tx => {
    assertId(tenantId); assertId(actorUid);
    const tenantRef = root.collection('tenants').doc(tenantId);
    const [tenantSnapshot, userSnapshot] = await Promise.all([tx.get(tenantRef), tx.get(root.collection('users').doc(actorUid))]);
    const tenant = tenantSnapshot.exists ? tenantSnapshot.data() : null, user = userSnapshot.exists ? userSnapshot.data() : null; permitted(tenant, user);
    const branding = record(await transform(structuredClone(tenant.branding || {}), { tenant, user })), next = { ...tenant, branding };
    tx.set(tenantRef, record(next)); return next;
  }); } };
}
