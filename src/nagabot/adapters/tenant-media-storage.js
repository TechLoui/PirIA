import { createHash } from 'node:crypto';

const MAX_BYTES = 8 * 1024 * 1024;
const pathPattern = /^piritur\/tenants\/[a-f0-9]{64}\/[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}\.webp$/;
const unavailable = () => Object.assign(new Error('O armazenamento de fotos está indisponível.'), { code: 'tenant_media_storage_unavailable', status: 503 });
const deadline = async (work, milliseconds = 10000) => { let timer; try { return await Promise.race([Promise.resolve().then(work), new Promise((_, reject) => { timer = setTimeout(() => reject(unavailable()), milliseconds); })]); } finally { clearTimeout(timer); } };
const pathOf = value => { if (typeof value !== 'string' || !pathPattern.test(value)) throw unavailable(); return value; };
const imageBytes = value => { if (!Buffer.isBuffer(value) || !value.length || value.length > MAX_BYTES || value.toString('ascii', 0, 4) !== 'RIFF' || value.toString('ascii', 8, 12) !== 'WEBP') throw unavailable(); return value; };
export const tenantMediaObjectPath = (tenantId, mediaId) => pathOf(`piritur/tenants/${createHash('sha256').update(tenantId).digest('hex')}/${mediaId}.webp`);

export function createUnavailableTenantMediaStorage(reason = 'bucket_not_configured') {
  return Object.freeze({ configured: false, provider: 'firebase', ephemeral: false, reason, async put() { throw unavailable(); }, async get() { throw unavailable(); }, async remove() { throw unavailable(); } });
}

/** Explicit demo/test storage. No filesystem or cloud access. */
export function createMemoryTenantMediaStorage() {
  const objects = new Map();
  return Object.freeze({ configured: true, provider: 'memory', ephemeral: true, reason: '',
    async put({ objectPath, bytes }) { const path = pathOf(objectPath); imageBytes(bytes); if (objects.has(path)) throw unavailable(); const generation = '1'; objects.set(path, { bytes: Buffer.from(bytes), generation }); return { generation }; },
    async get({ objectPath, generation }) { const value = objects.get(pathOf(objectPath)); if (!value || generation && value.generation !== generation) throw Object.assign(new Error('Foto não encontrada.'), { code: 'tenant_media_not_found', status: 404 }); return Buffer.from(value.bytes); },
    async remove({ objectPath, generation }) { const path = pathOf(objectPath), value = objects.get(path); if (value && (!generation || value.generation === generation)) objects.delete(path); },
  });
}

/** Existing private bucket only; never creates buckets, tokens or public ACLs. */
export async function createFirebaseTenantMediaStorage({ bucket } = {}) {
  if (!bucket || typeof bucket.getMetadata !== 'function' || typeof bucket.file !== 'function') return createUnavailableTenantMediaStorage();
  let metadata;
  try { [metadata] = await deadline(() => bucket.getMetadata()); }
  catch (error) { return createUnavailableTenantMediaStorage(Number(error?.code) === 404 ? 'bucket_not_found' : 'bucket_access_unavailable'); }
  const uniform = metadata?.iamConfiguration?.uniformBucketLevelAccess?.enabled === true;
  let privateBucket = metadata?.iamConfiguration?.publicAccessPrevention === 'enforced';
  if (!privateBucket && typeof bucket.iam?.getPolicy === 'function') {
    try {
      const [policy] = await deadline(() => bucket.iam.getPolicy({ requestedPolicyVersion: 3 }));
      privateBucket = Array.isArray(policy?.bindings)
        && policy.bindings.every(binding => binding && Array.isArray(binding.members) && binding.members.every(member => typeof member === 'string'))
        && !policy.bindings.some(binding => binding.members.some(member => ['allUsers', 'allAuthenticatedUsers'].includes(member)));
    }
    catch { /* A private bucket must be verifiable before accepting uploads. */ }
  }
  if (!privateBucket) return createUnavailableTenantMediaStorage('private_bucket_required');
  return Object.freeze({ configured: true, provider: 'firebase', ephemeral: false, reason: '',
    async put({ objectPath, bytes }) {
      const file = bucket.file(pathOf(objectPath)); imageBytes(bytes);
      try {
        // With fine-grained access, an existing bucket's default object ACL may
        // differ. Override it for each new object without changing bucket IAM.
        const [saved] = await deadline(async () => { await file.save(bytes, { resumable: false, validation: 'crc32c', preconditionOpts: { ifGenerationMatch: 0 }, ...(!uniform ? { predefinedAcl: 'private' } : {}), metadata: { contentType: 'image/webp', cacheControl: 'private, no-store' } }); return file.getMetadata(); }, 12000);
        if (saved.contentType !== 'image/webp' || Number(saved.size) !== bytes.length || typeof saved.generation !== 'string' || !/^\d{1,30}$/.test(saved.generation)) throw unavailable();
        return { generation: saved.generation };
      } catch { throw unavailable(); }
    },
    async get({ objectPath, generation }) {
      const file = bucket.file(pathOf(objectPath), generation ? { generation } : undefined), chunks = []; let size = 0, timer, stream;
      try {
        stream = file.createReadStream({ validation: 'crc32c' });
        timer = setTimeout(() => stream.destroy(unavailable()), 10000);
        for await (const chunk of stream) { size += chunk.length; if (size > MAX_BYTES) { stream.destroy(); throw unavailable(); } chunks.push(Buffer.from(chunk)); }
        return imageBytes(Buffer.concat(chunks, size));
      } catch (error) { if (Number(error?.code) === 404) throw Object.assign(new Error('Foto não encontrada.'), { code: 'tenant_media_not_found', status: 404 }); throw unavailable(); }
      finally { clearTimeout(timer); }
    },
    async remove({ objectPath, generation }) {
      try { await bucket.file(pathOf(objectPath)).delete({ ignoreNotFound: true, ...(generation ? { ifGenerationMatch: generation } : {}) }); }
      catch { throw unavailable(); }
    },
  });
}

export async function createConfiguredTenantMediaStorage({ env = process.env, demo = false, app, bucket } = {}) {
  if (demo) return createMemoryTenantMediaStorage();
  const name = env.NAGABOT_FIREBASE_STORAGE_BUCKET;
  if (typeof name !== 'string' || !/^[a-z0-9][a-z0-9._-]{2,221}[a-z0-9]$/.test(name) || name.includes('..')) return createUnavailableTenantMediaStorage();
  if (bucket && bucket.name !== undefined && bucket.name !== name) return createUnavailableTenantMediaStorage('bucket_identity_mismatch');
  if (!bucket && app) {
    const { getStorage } = await import('firebase-admin/storage');
    bucket = getStorage(app).bucket(name);
  }
  return createFirebaseTenantMediaStorage({ bucket });
}
