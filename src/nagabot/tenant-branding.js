import { createHash, randomUUID } from 'node:crypto';
import { assertId, failure, requireTenantRole, resolveActor } from './policy.js';
import { processTenantMediaImage, TENANT_MEDIA_LIMITS } from './tenant-media.js';
import { tenantMediaObjectPath, createUnavailableTenantMediaStorage } from './adapters/tenant-media-storage.js';
import { DEFAULT_PANEL_PUBLIC_URL, panelPublicBase, panelApiUrl } from './panel-address.js';
import { brandingUuid, ownedTenantLogo, safeTenantBranding } from './tenant-branding-view.js';

export const TENANT_BRANDING_LIMITS = Object.freeze({ maxBytes: TENANT_MEDIA_LIMITS.maxBytes, maxPixels: TENANT_MEDIA_LIMITS.maxPixels, maxEdge: TENANT_MEDIA_LIMITS.maxEdge, acceptedMime: TENANT_MEDIA_LIMITS.acceptedMime, maxHistory: 20 });
const plain = value => value && typeof value === 'object' && !Array.isArray(value) && Object.getPrototypeOf(value) === Object.prototype;
const invalid = message => failure(message, 'tenant_branding_invalid', 422);
const stale = () => failure('A logo foi atualizada. Recarregue antes de enviar outra imagem.', 'tenant_branding_version_changed', 409);
const missing = () => failure('Logo não encontrada.', 'tenant_branding_not_found', 404);
const unavailable = () => failure('O armazenamento da logo está indisponível. Tente novamente em instantes.', 'tenant_branding_storage_unavailable', 503);
const historyOf = tenant => Array.isArray(tenant?.branding?.history) ? tenant.branding.history : [];
const versionOf = tenant => brandingUuid(tenant?.branding?.version) ? tenant.branding.version : '';
const checkVersion = (tenant, expected) => { if (typeof expected !== 'string' || expected !== versionOf(tenant)) throw stale(); };

/** Logos use their own version/receipts and never enter the property's gallery.
 * All object ACLs remain private; only the application serves approved bytes. */
export function createTenantBrandingService({ repository, storage = createUnavailableTenantMediaStorage(), publicUrl = DEFAULT_PANEL_PUBLIC_URL, now = Date.now, processImage = processTenantMediaImage } = {}) {
  publicUrl = panelPublicBase(publicUrl).href;
  const at = () => new Date(now()).toISOString();
  const access = async (actor, tenantId, edit = false) => {
    const user = await resolveActor(repository, actor); assertId(tenantId, 'Cliente');
    const tenant = await repository.getTenant(tenantId); requireTenantRole(user, tenant, edit ? ['admin'] : ['admin', 'operator']);
    if (edit && tenant.status !== 'active') throw failure('Este cliente está suspenso.', 'tenant_suspended', 403);
    return { tenant, user };
  };
  const state = tenant => ({ branding: safeTenantBranding(tenant, publicUrl), expectedVersion: versionOf(tenant), limits: TENANT_BRANDING_LIMITS, storage: { configured: storage.configured === true, provider: storage.provider || 'firebase', ephemeral: storage.ephemeral === true, reason: storage.reason || '' } });
  const audit = async (user, tenantId, logoId) => { try { await repository.appendAudit({ actorUid: user.uid, tenantId, action: 'tenant.branding_uploaded', logoId, at: at() }); } catch { /* The durable upload acknowledgement takes precedence. */ } };
  const find = (tenant, logoId) => { if (!brandingUuid(logoId)) throw missing(); const row = ownedTenantLogo(tenant); if (!row || row.id !== logoId) throw missing(); return row; };
  const content = async row => {
    if (storage.configured !== true) throw unavailable();
    let bytes; try { bytes = await storage.get({ objectPath: row.objectPath, generation: row.generation }); } catch { throw unavailable(); }
    if (!Buffer.isBuffer(bytes) || bytes.length !== row.sizeBytes || createHash('sha256').update(bytes).digest('hex') !== row.sha256) throw unavailable();
    return { bytes, contentType: 'image/webp', etag: '"' + row.sha256 + '"' };
  };
  return {
    async authorizeUpload(actor, tenantId) { await access(actor, tenantId, true); },
    async get(actor, tenantId) { return state((await access(actor, tenantId)).tenant); },
    async upload(actor, tenantId, raw) {
      const { tenant, user } = await access(actor, tenantId, true);
      if (storage.configured !== true) throw unavailable();
      if (!plain(raw) || Object.keys(raw).some(key => !['base64', 'mime', 'attribution', 'rightsConfirmed', 'expectedVersion', 'displayTone'].includes(key)) || raw.rightsConfirmed !== true || typeof raw.attribution !== 'string' || raw.attribution.trim().length < 2 || raw.attribution.length > 500 || /[\x00-\x1f\x7f]/.test(raw.attribution) || !['light', 'dark'].includes(raw.displayTone ?? 'light')) throw invalid('Informe o crédito e confirme a autorização de uso da logo.');
      checkVersion(tenant, raw.expectedVersion);
      if (historyOf(tenant).length >= TENANT_BRANDING_LIMITS.maxHistory) throw failure('O histórico de logos precisa de manutenção antes de novos envios.', 'tenant_branding_history_limit', 503);
      let image; try { image = await processImage(raw, { lossless: true }); } catch (error) { if (error?.code === 'tenant_media_invalid') throw invalid('Escolha uma logo JPEG, PNG ou WebP estática de até8 MB e24 megapixels.'); throw error; }
      if (!Buffer.isBuffer(image?.bytes) || !image.bytes.length || image.bytes.length > TENANT_BRANDING_LIMITS.maxBytes || !Number.isInteger(image.width) || !Number.isInteger(image.height) || image.width < 1 || image.height < 1 || image.width > TENANT_BRANDING_LIMITS.maxEdge || image.height > TENANT_BRANDING_LIMITS.maxEdge || createHash('sha256').update(image.bytes).digest('hex') !== image.sha256) throw invalid('Não foi possível preparar a logo.');
      const id = randomUUID(), owner = randomUUID(), version = randomUUID(), timestamp = at(), objectPath = tenantMediaObjectPath(tenantId, id);
      const row = { id, tenantId, objectPath, url: panelApiUrl(DEFAULT_PANEL_PUBLIC_URL, `/api/piria/branding/${tenantId}/${id}`), owner, version, status: 'reserved', attribution: raw.attribution.trim(), displayTone: raw.displayTone || 'light', uploadedBy: user.uid, uploadedAt: timestamp, rightsConfirmedAt: timestamp, width: image.width, height: image.height, sizeBytes: image.bytes.length, sha256: image.sha256, generation: '' };
      await repository.updateTenantBranding(tenantId, user.uid, (_branding, current) => {
        checkVersion(current.tenant, raw.expectedVersion);
        const rows = historyOf(current.tenant);
        if (rows.length >= TENANT_BRANDING_LIMITS.maxHistory) throw failure('O histórico de logos precisa de manutenção.', 'tenant_branding_history_limit', 503);
        if (rows.some(item => item.status === 'reserved' && Date.parse(item.uploadedAt) > now() - 5 * 60 * 1000)) throw failure('Já existe uma logo sendo enviada. Aguarde a confirmação.', 'tenant_branding_upload_pending', 409);
        return { ...current.tenant.branding, version: versionOf(current.tenant), logo: current.tenant.branding?.logo || null, history: [...rows.map(item => item.status === 'reserved' ? { ...item, status: 'failed' } : item), row] };
      });
      try {
        const uploaded = await storage.put({ objectPath, bytes: image.bytes });
        if (typeof uploaded?.generation !== 'string' || !/^\d{1,30}$/.test(uploaded.generation)) throw unavailable();
        const updated = await repository.updateTenantBranding(tenantId, user.uid, (_branding, current) => {
          checkVersion(current.tenant, raw.expectedVersion);
          const saved = historyOf(current.tenant).find(item => item.id === id && item.owner === owner && item.status === 'reserved'); if (!saved) throw stale();
          const ready = { ...saved, status: 'ready', generation: uploaded.generation };
          return { ...current.tenant.branding, version, logo: ready, updatedAt: at(), history: historyOf(current.tenant).map(item => item.id === id ? ready : item) };
        });
        await audit(user, tenantId, id); return state(updated);
      } catch (error) {
        // Never delete an old or uncertain blob. A committed acknowledgement can
        // be recovered; a failed reservation remains private and closed.
        try {
          const fresh = await access(actor, tenantId, true), currentLogo = ownedTenantLogo(fresh.tenant);
          if (currentLogo?.id === id && currentLogo.owner === owner && currentLogo.version === version) { await audit(fresh.user, tenantId, id); return state(fresh.tenant); }
        } catch { /* A revoked user must not recover private upload details. */ }
        try { await repository.updateTenant(tenantId, current => ({ ...current, branding: { ...current.branding, history: historyOf(current).map(item => item.id === id && item.owner === owner && item.status === 'reserved' ? { ...item, status: 'failed' } : item) } })); } catch { /* Stale reservations remain closed and expire after five minutes. */ }
        if (error?.status && error.status < 500) throw error;
        throw unavailable();
      }
    },
    async content(actor, tenantId, logoId) { return content(find((await access(actor, tenantId)).tenant, logoId)); },
    async publicContent(tenantId, logoId) {
      assertId(tenantId, 'Cliente');
      const tenant = await repository.getTenant(tenantId); if (!tenant || tenant.status !== 'active') throw missing();
      const row = find(tenant, logoId), partner = await repository.getTenantCrm(tenantId);
      if (partner?.tenantId !== tenantId || partner.partnerStatus !== 'active') throw missing();
      return content(row);
    },
  };
}
