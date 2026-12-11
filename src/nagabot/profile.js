import { randomUUID } from 'node:crypto';
import { normalizeBusiness } from './catalogue.js';
import { assertId, failure, requireTenantRole, resolveActor } from './policy.js';
import { validateTenantMediaPhotos } from './tenant-media.js';

const keys = ['businessName', 'businessCategory', 'summary', 'address', 'website', 'instagram', 'phone', 'whatsapp', 'mapsUrl', 'location', 'photos', 'serviceNotes', 'reservationUrl', 'visitorInfo'];
const plain = value => value && typeof value === 'object' && !Array.isArray(value) && Object.getPrototypeOf(value) === Object.prototype;
const invalid = message => failure(message, 'invalid_business_profile');
export function normalizeTenantProfile(raw, tenantId) {
  assertId(tenantId, 'Cliente');
  if (!plain(raw) || Object.keys(raw).some(key => !keys.includes(key))) throw invalid('Informe somente os dados do estabelecimento.');
  if (raw.photos !== undefined && (!Array.isArray(raw.photos) || raw.photos.some(photo => !plain(photo) || Object.keys(photo).some(key => !['url','caption','sourceUrl','attribution'].includes(key))))) throw invalid('As fotos devem conter apenas imagem, legenda, fonte e crédito.');
  const business = normalizeBusiness({ id: tenantId, name: raw.businessName, category: raw.businessCategory, summary: raw.summary, ...(raw.visitorInfo !== undefined ? { visitorInfo: raw.visitorInfo } : {}), address: raw.address, website: raw.website, instagram: raw.instagram, phone: raw.phone, whatsapp: raw.whatsapp, mapsUrl: raw.mapsUrl, location: raw.location,
    photos: (raw.photos || []).map(photo => ({ ...photo, reviewStatus: 'pending', displayAllowed: false })), publicationStatus: 'draft', partner: false, bookingBenefit: false, sources: [] }, tenantId);
  if (raw.serviceNotes !== undefined && (typeof raw.serviceNotes !== 'string' || raw.serviceNotes.length > 8000 || /[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(raw.serviceNotes))) throw invalid('As orientações de atendimento devem ter até 8.000 caracteres.');
  const reservationUrl = normalizeBusiness({ id: tenantId, name: business.name, category: business.category, website: raw.reservationUrl }, tenantId).website;
  return { businessName: business.name, businessCategory: business.category, summary: business.summary, address: business.address, website: business.website, instagram: business.instagram, phone: business.phone, whatsapp: business.whatsapp, mapsUrl: business.mapsUrl, location: business.location, reservationUrl,
    ...(business.visitorInfo !== undefined ? { visitorInfo: business.visitorInfo } : {}), photos: business.photos.map(({url,caption,sourceUrl,attribution})=>({url,caption,sourceUrl,attribution})), serviceNotes: (raw.serviceNotes || '').trim() };
}

export function createTenantProfileService({ repository, now = Date.now }) {
  const access = async (actor, tenantId) => {
    const user = await resolveActor(repository, actor); assertId(tenantId, 'Cliente');
    const tenant = await repository.getTenant(tenantId); requireTenantRole(user, tenant, ['admin']);
    return { user, tenant };
  };
  const audit = (user, tenantId, action) => repository.appendAudit({ actorUid: user.uid, tenantId, action, at: new Date(now()).toISOString() });
  return {
    async get(actor, tenantId) { const { tenant } = await access(actor, tenantId); return structuredClone(tenant.businessProfile || null); },
    async save(actor, tenantId, raw) {
      const { user } = await access(actor, tenantId), at = new Date(now()).toISOString();
      if (!plain(raw)) throw invalid('Informe os dados do estabelecimento.');
      const { expectedVersion, ...changes } = raw;
      const updated = await repository.updateTenant(tenantId, current => {
        requireTenantRole(user, current, ['admin']);
        if (expectedVersion !== undefined && (typeof expectedVersion !== 'string' || expectedVersion !== (current.businessProfile?.version || ''))) throw failure('O perfil foi atualizado. Recarregue antes de salvar.', 'profile_version_changed', 409);
        const existing = Object.fromEntries(keys.filter(key => current.businessProfile?.[key] !== undefined).map(key => [key, current.businessProfile[key]]));
        const merged = { ...existing, ...changes };
        validateTenantMediaPhotos(tenantId, merged.photos || [], current.mediaFiles || []);
        const fields = normalizeTenantProfile(merged, tenantId);
        return { ...current, businessProfile: { ...fields, status: 'draft', version: randomUUID(), submittedAt: null, createdAt: current.businessProfile?.createdAt || at, updatedAt: at, updatedBy: user.uid }, updatedAt: at };
      });
      await audit(user, tenantId, 'tenant.profile_saved'); return structuredClone(updated.businessProfile);
    },
    async submit(actor, tenantId) {
      const { user } = await access(actor, tenantId), at = new Date(now()).toISOString();
      const updated = await repository.updateTenant(tenantId, current => {
        requireTenantRole(user, current, ['admin']);
        const profile = current.businessProfile;
        if (!profile || profile.summary.length < 10 || ![profile.address, profile.website, profile.instagram, profile.phone, profile.whatsapp].some(Boolean)) throw invalid('Preencha o resumo e ao menos um endereço ou canal de contato antes de enviar.');
        return { ...current, businessProfile: { ...profile, status: 'submitted', submittedAt: at, updatedAt: at }, updatedAt: at };
      });
      await audit(user, tenantId, 'tenant.profile_submitted'); return structuredClone(updated.businessProfile);
    },
  };
}
