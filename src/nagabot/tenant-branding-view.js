import { tenantMediaObjectPath } from './adapters/tenant-media-storage.js';
import { DEFAULT_PANEL_PUBLIC_URL, panelApiPath, panelApiUrl } from './panel-address.js';

export const brandingUuid = value => typeof value === 'string' && /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(value);
const safeText = value => typeof value === 'string' && value.length >= 2 && value.length <= 500 && !/[\x00-\x1f\x7f]/.test(value);
const generation = value => typeof value === 'string' && /^(?:|\d{1,30})$/.test(value);
export const PUBLIC_BRANDING_FIELDS = Object.freeze(['branding.version', ...['id', 'tenantId', 'version', 'status', 'width', 'height', 'attribution', 'displayTone'].map(key => 'branding.logo.' + key)]);
const visibleLogo = tenant => {
  const branding = tenant?.branding, row = branding?.logo;
  if (!/^[A-Za-z0-9_-]{1,128}$/.test(tenant?.id || '') || !brandingUuid(branding?.version) || !row || row.tenantId !== tenant.id || !brandingUuid(row.id) || row.version !== branding.version || row.status !== 'ready'
    || !Number.isInteger(row.width) || !Number.isInteger(row.height) || row.width < 1 || row.height < 1 || row.width > 1600 || row.height > 1600 || !safeText(row.attribution) || !['light', 'dark'].includes(row.displayTone || 'light')) return null;
  return row;
};
const descriptor = (tenant, row) => ({ id: row.id, url: panelApiUrl(DEFAULT_PANEL_PUBLIC_URL, `/api/piria/branding/${tenant.id}/${row.id}`), width: row.width, height: row.height, attribution: row.attribution, displayTone: row.displayTone || 'light' });

/** The active descriptor must match its owned durable upload receipt. Stored
 * URLs are intentionally ignored; every returned URL is reconstructed. */
export function ownedTenantLogo(tenant) {
  const branding = tenant?.branding, row = visibleLogo(tenant);
  if (!row || row.objectPath !== tenantMediaObjectPath(tenant.id, row.id)
    || !/^[a-f0-9]{64}$/.test(row.sha256 || '') || !Number.isSafeInteger(row.sizeBytes) || row.sizeBytes < 1 || row.sizeBytes > 8 * 1024 * 1024 || !generation(row.generation)
    || !Number.isInteger(row.width) || !Number.isInteger(row.height) || row.width < 1 || row.height < 1 || row.width > 1600 || row.height > 1600 || !safeText(row.attribution) || !brandingUuid(row.owner) || !/^[A-Za-z0-9_-]{1,128}$/.test(row.uploadedBy || '') || typeof row.rightsConfirmedAt !== 'string' || !Number.isFinite(Date.parse(row.rightsConfirmedAt)) || !['light', 'dark'].includes(row.displayTone || 'light')) return null;
  const saved = Array.isArray(branding.history) ? branding.history.find(item => item.id === row.id && item.version === row.version && item.tenantId === tenant.id && item.status === 'ready') : null;
  if (!saved || ['objectPath', 'sha256', 'sizeBytes', 'generation', 'owner', 'uploadedBy', 'width', 'height', 'attribution', 'rightsConfirmedAt', 'displayTone'].some(key => saved[key] !== row[key])) return null;
  return row;
}

export function safeTenantBranding(tenant, publicUrl = DEFAULT_PANEL_PUBLIC_URL) {
  const version = brandingUuid(tenant?.branding?.version) ? tenant.branding.version : '', row = ownedTenantLogo(tenant);
  return { version, logo: row ? { ...descriptor(tenant, row), previewUrl: panelApiPath(publicUrl, `/api/nagabot/tenants/${tenant.id}/branding/${row.id}/content`) } : null };
}

export function publicTenantLogo(tenant) {
  // The catalogue query deliberately projects no blob paths or receipt history.
  // The content endpoint rechecks the complete owned receipt before any bytes.
  const row = visibleLogo(tenant);
  return row ? descriptor(tenant, row) : null;
}

/** A closed second boundary for the public catalogue and its registry cache. */
export function safePublicTenantLogo(raw, tenantId) {
  if (!/^[A-Za-z0-9_-]{1,128}$/.test(tenantId || '') || !raw || !brandingUuid(raw.id) || raw.url !== panelApiUrl(DEFAULT_PANEL_PUBLIC_URL, `/api/piria/branding/${tenantId}/${raw.id}`)
    || !Number.isInteger(raw.width) || !Number.isInteger(raw.height) || raw.width < 1 || raw.height < 1 || raw.width > 1600 || raw.height > 1600 || !safeText(raw.attribution) || !['light', 'dark'].includes(raw.displayTone || 'light')) return null;
  return { id: raw.id, url: raw.url, width: raw.width, height: raw.height, attribution: raw.attribution, displayTone: raw.displayTone || 'light' };
}
