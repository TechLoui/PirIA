import { assertId } from './policy.js';
import { applyStoredProfileRevision } from './profile-ai-revisions-policy.js';

export function createMemoryProfileAiRevisions({ serial, record, users, tenants, workspaceRecords }) {
  return { applyProfileAiRevision(input) { return serial(() => {
    const { tenantId, previewId, actorUid } = input;
    assertId(tenantId); assertId(previewId); assertId(actorUid);
    const key = `${tenantId}/profile-revisions/${previewId}`;
    const result = applyStoredProfileRevision({ ...input, tenant: structuredClone(tenants.get(tenantId)), user: structuredClone(users.get(actorUid)), preview: structuredClone(workspaceRecords.get(key)) });
    const nextTenant = record(result.tenant), nextPreview = record(result.preview);
    tenants.set(tenantId, nextTenant); workspaceRecords.set(key, nextPreview);
    return { profile: structuredClone(result.profile), revisionId: previewId };
  }); } };
}

export function createFirestoreProfileAiRevisions({ db, root, record }) {
  return { applyProfileAiRevision(input) { return db.runTransaction(async tx => {
    const { tenantId, previewId, actorUid } = input;
    assertId(tenantId); assertId(previewId); assertId(actorUid);
    const tenantRef = root.collection('tenants').doc(tenantId), previewRef = tenantRef.collection('workspace_profile-revisions').doc(previewId);
    const [tenant, user, preview] = await Promise.all([tx.get(tenantRef), tx.get(root.collection('users').doc(actorUid)), tx.get(previewRef)]);
    const result = applyStoredProfileRevision({ ...input, tenant: tenant.exists ? tenant.data() : null, user: user.exists ? user.data() : null, preview: preview.exists ? preview.data() : null });
    tx.set(tenantRef, record(result.tenant)); tx.set(previewRef, record(result.preview));
    return { profile: result.profile, revisionId: previewId };
  }); } };
}
