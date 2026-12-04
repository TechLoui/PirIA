import { createHash, randomUUID } from 'node:crypto';
import sharp from 'sharp';
import { assertId, failure, requireTenantRole, resolveActor } from './policy.js';
import { tenantMediaObjectPath, createUnavailableTenantMediaStorage } from './adapters/tenant-media-storage.js';
import { DEFAULT_PANEL_PUBLIC_URL, panelApiPath, panelApiUrl, panelPublicBase } from './panel-address.js';

export const TENANT_MEDIA_LIMITS = Object.freeze({ maxPhotos: 12, maxBytes: 8 * 1024 * 1024, maxPixels: 24_000_000, maxEdge: 1600, acceptedMime: ['image/jpeg', 'image/png', 'image/webp'] });
const plain = value => value && typeof value === 'object' && !Array.isArray(value) && Object.getPrototypeOf(value) === Object.prototype;
const invalid = text => failure(text, 'tenant_media_invalid', 422);
const stale = () => failure('O perfil foi atualizado. Recarregue a galeria antes de continuar.', 'tenant_media_version_changed', 409);
const missing = () => failure('Foto não encontrada.', 'tenant_media_not_found', 404);
const unavailable = () => failure('O armazenamento de fotos ainda não está disponível. A gestão precisa concluir sua configuração.', 'tenant_media_storage_unavailable', 503);
const text = (value, maximum, required = false) => { if (typeof value !== 'string' || value.length > maximum || /[\x00-\x1f\x7f]/.test(value) || required && value.trim().length < 2) throw invalid('Confira a legenda e o crédito da foto.'); return value.trim(); };
const uuid = value => typeof value === 'string' && /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(value);
const filesOf = tenant => Array.isArray(tenant.mediaFiles) ? tenant.mediaFiles : [];
const versionOf = tenant => tenant.businessProfile?.version || '';
const photoOf = row => ({ url: row.url, caption: row.caption, sourceUrl: row.url, attribution: row.attribution });
const owned = (tenantId, row) => row && row.tenantId === tenantId && uuid(row.id) && row.objectPath === tenantMediaObjectPath(tenantId, row.id);

/** Reserved URLs are server-owned, including when a client edits its profile directly. */
export function validateTenantMediaPhotos(tenantId, photos, mediaFiles = []) {
  assertId(tenantId, 'Cliente');
  if (!Array.isArray(photos)) throw invalid('Informe uma lista de fotos.');
  for (const photo of photos) {
    if (!plain(photo) || typeof photo.url !== 'string') continue; // The profile normalizer reports ordinary malformed entries.
    let url; try { url = new URL(photo.url); } catch { continue; }
    if (url.pathname.includes('/api/nagabot/')) throw invalid('Use fotos do seu perfil, sem links de áreas privadas.');
    if (!url.pathname.includes('/api/piria/media')) continue;
    const row = mediaFiles.find(item => owned(tenantId, item) && item.status === 'ready' && item.url === photo.url);
    if (!row || url.search || url.hash || url.username || url.password || !url.pathname.endsWith(`/api/piria/media/${tenantId}/${row.id}`) || url.pathname !== new URL(row.url).pathname) throw invalid('Esta foto não pertence à galeria deste estabelecimento.');
  }
  return photos;
}

/** Decode first, reject animation/oversized pixels, then re-encode without source metadata. */
export async function processTenantMediaImage({ base64, mime } = {}, { lossless = false } = {}) {
  if (!TENANT_MEDIA_LIMITS.acceptedMime.includes(mime) || typeof base64 !== 'string' || !base64.length || base64.length % 4 !== 0 || base64.length > Math.ceil(TENANT_MEDIA_LIMITS.maxBytes / 3) * 4 || !/^[A-Za-z0-9+/]+={0,2}$/.test(base64)) throw invalid('Escolha uma foto JPEG, PNG ou WebP com até 8 MB.');
  const input = Buffer.from(base64, 'base64');
  if (!input.length || input.length > TENANT_MEDIA_LIMITS.maxBytes || input.toString('base64') !== base64) throw invalid('O arquivo da foto é inválido ou ultrapassa 8 MB.');
  try {
    const options = { limitInputPixels: TENANT_MEDIA_LIMITS.maxPixels, limitInputChannels: 4, failOn: 'warning', sequentialRead: true };
    const metadata = await sharp(input, options).metadata(), expected = { 'image/jpeg': 'jpeg', 'image/png': 'png', 'image/webp': 'webp' }[mime];
    if (metadata.format !== expected || !Number.isInteger(metadata.width) || !Number.isInteger(metadata.height) || metadata.width < 1 || metadata.height < 1 || metadata.width * metadata.height > TENANT_MEDIA_LIMITS.maxPixels || metadata.pages && metadata.pages > 1) throw invalid('A foto precisa ser uma imagem estática de até 24 megapixels.');
    const { data, info } = await sharp(input, options).rotate().resize({ width: TENANT_MEDIA_LIMITS.maxEdge, height: TENANT_MEDIA_LIMITS.maxEdge, fit: 'inside', withoutEnlargement: true }).webp({ quality: lossless === true ? 100 : 82, lossless: lossless === true, effort: 4 }).timeout({ seconds: 8 }).toBuffer({ resolveWithObject: true });
    if (!data.length || data.length > TENANT_MEDIA_LIMITS.maxBytes || info.format !== 'webp') throw invalid('Não foi possível preparar esta foto.');
    return { bytes: data, width: info.width, height: info.height, sha256: createHash('sha256').update(data).digest('hex') };
  } catch (error) { if (error?.code === 'tenant_media_invalid') throw error; throw invalid('A imagem não pôde ser lida. Escolha uma foto JPEG, PNG ou WebP válida de até 24 megapixels.'); }
}

/** Metadata + profile attachment use the existing tenant transaction; blobs stay private. */
export function createTenantMediaService({ repository, storage = createUnavailableTenantMediaStorage(), publicUrl = DEFAULT_PANEL_PUBLIC_URL, now = Date.now, processImage = processTenantMediaImage, resolvePublishedBusiness } = {}) {
  try { const value = panelPublicBase(publicUrl); if (value.protocol !== 'https:') throw Error(); publicUrl = value.href; } catch { throw Error('Configure a origem HTTPS pública das fotos.'); }
  const timestamp = () => new Date(now()).toISOString();
  const access = async (actor, tenantId, edit = false) => { const user = await resolveActor(repository, actor); assertId(tenantId, 'Cliente'); const tenant = await repository.getTenant(tenantId); requireTenantRole(user, tenant, edit ? ['admin'] : ['admin', 'operator']); return { user, tenant }; };
  const audit = async (user, tenantId, action, mediaId) => {
    if (repository.appendAudit) {
      try { await repository.appendAudit({ actorUid: user.uid, tenantId, action, mediaId, at: timestamp() }); }
      catch { /* A persisted upload/attachment is never repeated because an audit write failed. */ }
    }
  };
  const view = (row, tenant) => ({ id: row.id, url: row.url, previewUrl: panelApiPath(publicUrl, `/api/nagabot/tenants/${tenant.id}/media/${row.id}/content`), caption: row.caption, attribution: row.attribution, width: row.width || 0, height: row.height || 0, sizeBytes: row.sizeBytes || 0, mime: 'image/webp', status: row.status, attached: Boolean(tenant.businessProfile?.photos?.some(photo => photo.url === row.url)), uploadedAt: row.uploadedAt, rightsConfirmedAt: row.rightsConfirmedAt });
  const state = tenant => ({ media: filesOf(tenant).filter(row => owned(tenant.id, row) && row.status === 'ready').map(row => view(row, tenant)), profileVersion: versionOf(tenant), photoCount: tenant.businessProfile?.photos?.length || 0, limits: TENANT_MEDIA_LIMITS, storage: { configured: storage.configured === true, provider: storage.provider || 'firebase', ephemeral: storage.ephemeral === true, reason: storage.reason || '', message: storage.configured === true ? storage.ephemeral ? 'As fotos desta demonstração são temporárias.' : '' : 'O envio de fotos será liberado após a configuração do armazenamento pela gestão.' } });
  const checkVersion = (tenant, expected) => { if (!tenant.businessProfile || typeof expected !== 'string' || !expected || versionOf(tenant) !== expected) throw stale(); };
  const find = (tenant, mediaId) => { if (!uuid(mediaId)) throw missing(); const row = filesOf(tenant).find(value => value.id === mediaId); if (!owned(tenant.id, row) || row.status !== 'ready') throw missing(); return row; };
  const changeProfile = (tenant, photos, user) => ({ ...tenant, businessProfile: { ...tenant.businessProfile, photos, status: 'draft', version: randomUUID(), submittedAt: null, updatedAt: timestamp(), updatedBy: user.uid }, updatedAt: timestamp() });
  const service = {
    async list(actor, tenantId) { const { tenant } = await access(actor, tenantId); return state(tenant); },
    async upload(actor, tenantId, raw) {
      const { tenant } = await access(actor, tenantId, true);
      if (storage.configured !== true) throw unavailable();
      if (!plain(raw) || Object.keys(raw).some(key => !['base64', 'mime', 'caption', 'attribution', 'rightsConfirmed', 'expectedVersion'].includes(key)) || raw.rightsConfirmed !== true) throw invalid('Confirme que você tem autorização para usar a foto.');
      checkVersion(tenant, raw.expectedVersion);
      const caption = text(raw.caption || '', 240), attribution = text(raw.attribution, 500, true), processed = await processImage(raw);
      if (!Buffer.isBuffer(processed?.bytes) || !processed.bytes.length || processed.bytes.length > TENANT_MEDIA_LIMITS.maxBytes || !Number.isInteger(processed.width) || !Number.isInteger(processed.height) || !/^[a-f0-9]{64}$/.test(processed.sha256)) throw invalid('A foto não pôde ser preparada.');
      const id = randomUUID(), owner = randomUUID(), at = timestamp(), objectPath = tenantMediaObjectPath(tenantId, id), url = panelApiUrl(publicUrl, `/api/piria/media/${tenantId}/${id}`);
      const user = (await access(actor, tenantId, true)).user;
      await repository.updateTenant(tenantId, current => {
        requireTenantRole(user, current, ['admin']); checkVersion(current, raw.expectedVersion);
        const rows = filesOf(current), pending = rows.filter(value => value.status === 'reserved').length;
        if ((current.businessProfile.photos?.length || 0) + pending >= TENANT_MEDIA_LIMITS.maxPhotos) throw invalid('A galeria aceita até 12 fotos. Remova uma foto antes de adicionar outra.');
        if (rows.length >= 200) throw failure('O histórico da galeria precisa de manutenção antes de novos envios.', 'tenant_media_history_limit', 503);
        return { ...current, mediaFiles: [...rows, { id, tenantId, objectPath, url, owner, status: 'reserved', caption, attribution, uploadedBy: user.uid, uploadedAt: at, rightsConfirmedAt: at, width: processed.width, height: processed.height, sizeBytes: processed.bytes.length, sha256: processed.sha256, generation: '' }] };
      });
      let uploaded;
      try {
        uploaded = await storage.put({ objectPath, bytes: processed.bytes });
        const finalUser = (await access(actor, tenantId, true)).user;
        const updated = await repository.updateTenant(tenantId, current => {
          requireTenantRole(finalUser, current, ['admin']); checkVersion(current, raw.expectedVersion);
          const row = filesOf(current).find(value => value.id === id && value.owner === owner && value.status === 'reserved'); if (!row) throw stale();
          if ((current.businessProfile.photos?.length || 0) >= TENANT_MEDIA_LIMITS.maxPhotos) throw invalid('A galeria aceita até 12 fotos.');
          const next = changeProfile(current, [...current.businessProfile.photos, photoOf(row)], finalUser);
          return { ...next, mediaFiles: filesOf(current).map(value => value.id === id ? { ...value, status: 'ready', generation: typeof uploaded?.generation === 'string' ? uploaded.generation : '' } : value) };
        });
        await audit(finalUser, tenantId, 'tenant.media_uploaded', id); return { ...state(updated), photo: view(find(updated, id), updated), profile: structuredClone(updated.businessProfile) };
      } catch (error) {
        // A write may have committed before a transport failure. Never delete a
        // ready object on an uncertain acknowledgement; only clean a reservation.
        try {
          const current = await repository.getTenant(tenantId), row = filesOf(current || {}).find(value => value.id === id && value.owner === owner);
          if (row?.status === 'reserved') {
            await repository.updateTenant(tenantId, saved => ({ ...saved, mediaFiles: filesOf(saved).map(value => value.id === id && value.owner === owner && value.status === 'reserved' ? { ...value, status: 'failed' } : value) }));
            try { await storage.remove({ objectPath, generation: uploaded?.generation || '' }); } catch { /* Private orphan cleanup can be reviewed later; it is never attached. */ }
          }
        } catch { /* Durable reservation remains closed until storage is available. */ }
        if (error?.status && error.status < 500) throw error;
        throw unavailable();
      }
    },
    async detach(actor, tenantId, mediaId, raw) { return mutate(actor, tenantId, mediaId, raw, false); },
    async attach(actor, tenantId, mediaId, raw) { return mutate(actor, tenantId, mediaId, raw, true); },
    async content(actor, tenantId, mediaId) { const { tenant } = await access(actor, tenantId), row = find(tenant, mediaId); return content(row); },
    async publicContent(tenantId, mediaId) {
      assertId(tenantId, 'Cliente'); const tenant = await repository.getTenant(tenantId); if (!tenant || tenant.status !== 'active') throw missing(); const row = find(tenant, mediaId);
      const business = resolvePublishedBusiness ? await resolvePublishedBusiness(tenant) : await repository.getBusiness(tenant.catalogueBusinessId || tenantId);
      if (!business || business.tenantId !== tenantId || business.publicationStatus !== 'published' || !business.photos?.some(photo => photo.url === row.url && photo.reviewStatus === 'approved' && photo.displayAllowed === true && (!photo.provider || photo.provider === 'official_website'))) throw missing();
      return content(row);
    },
  };
  async function content(row) { if (storage.configured !== true) throw unavailable(); const bytes = await storage.get({ objectPath: row.objectPath, generation: row.generation }); if (!Buffer.isBuffer(bytes) || bytes.length !== row.sizeBytes || createHash('sha256').update(bytes).digest('hex') !== row.sha256) throw unavailable(); return { bytes, contentType: 'image/webp', etag: '"' + row.sha256 + '"' }; }
  async function mutate(actor, tenantId, mediaId, raw, attach) {
    const { user } = await access(actor, tenantId, true);
    if (!plain(raw) || Object.keys(raw).some(key => !['confirm', 'expectedVersion'].includes(key)) || raw.confirm !== true) throw invalid('Confirme a alteração da galeria.');
    const updated = await repository.updateTenant(tenantId, current => {
      requireTenantRole(user, current, ['admin']); checkVersion(current, raw.expectedVersion); const row = find(current, mediaId), photos = current.businessProfile.photos || [], exists = photos.some(photo => photo.url === row.url);
      if (exists === attach) return current;
      if (attach && photos.length >= TENANT_MEDIA_LIMITS.maxPhotos) throw invalid('A galeria aceita até 12 fotos.');
      return changeProfile(current, attach ? [...photos, photoOf(row)] : photos.filter(photo => photo.url !== row.url), user);
    });
    await audit(user, tenantId, attach ? 'tenant.media_attached' : 'tenant.media_detached', mediaId); return { ...state(updated), profile: structuredClone(updated.businessProfile) };
  }
  return service;
}
