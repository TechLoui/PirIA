import { normalizeBusiness, publicBusiness } from './catalogue.js';
import { assertId, failure, requireSuperadmin, resolveActor } from './policy.js';
import { validateTenantMediaPhotos } from './tenant-media.js';
import { DEFAULT_PANEL_PUBLIC_URL, panelPublicBase } from './panel-address.js';

const plain = value => value && typeof value === 'object' && !Array.isArray(value) && Object.getPrototypeOf(value) === Object.prototype;
const invalid = message => failure(message, 'invalid_profile_publication');
const conflict = message => failure(message, 'profile_version_conflict', 409);
const sourceFields = [['website', 'Site informado pelo estabelecimento'], ['instagram', 'Instagram informado pelo estabelecimento'], ['mapsUrl', 'Localização informada pelo estabelecimento']];
const canonicalId = tenantId => assertId(`tenant-${assertId(tenantId, 'Cliente')}`, 'Empresa');
const timestampIsValid = value => typeof value === 'string' && Number.isFinite(Date.parse(value)) && new Date(value).toISOString() === value;

/** Publication is a reviewed snapshot: saving a later draft leaves it untouched. */
export function createTenantPublicationService({ repository, publicUrl = DEFAULT_PANEL_PUBLIC_URL, now = Date.now } = {}) {
  let origin;
  try { const parsed = panelPublicBase(publicUrl); if (parsed.protocol !== 'https:') throw Error(); origin = parsed.origin; }
  catch { throw Error('Configure a origem HTTPS pública das fotos.'); }

  const access = async (actor, tenantId) => {
    const user = await resolveActor(repository, actor); requireSuperadmin(user);
    canonicalId(tenantId);
    const tenant = await repository.getTenant(tenantId);
    if (!tenant) throw failure('Cliente não encontrado.', 'tenant_not_found', 404);
    return { user, tenant };
  };

  const candidate = (tenant, at) => {
    const profile = tenant.businessProfile;
    if (!profile || typeof profile.version !== 'string' || !profile.version) throw failure('Preencha e envie o perfil do estabelecimento para revisão.', 'profile_not_submitted', 409);
    const date = at.slice(0, 10), seen = new Set();
    const sources = sourceFields.flatMap(([field, title]) => {
      const url = profile[field];
      if (!url || seen.has(url)) return [];
      seen.add(url); return [{ url, title, checkedAt: date }];
    });
    if (!sources.length) throw failure('Informe o site, Instagram ou link do Google Maps do estabelecimento antes de publicar.', 'profile_publication_source_required', 422);
    validateTenantMediaPhotos(tenant.id, profile.photos || [], tenant.mediaFiles || []);
    const photos = (profile.photos || []).map(photo => {
      const managed = /\/api\/piria\/media\//.test(new URL(photo.url).pathname);
      let sourceUrl = photo.sourceUrl;
      if (managed) {
        const row = (tenant.mediaFiles || []).find(item => item.status === 'ready' && item.url === photo.url);
        if (!row || !timestampIsValid(row.rightsConfirmedAt) || Date.parse(row.rightsConfirmedAt) > Date.parse(at) || new URL(row.url).origin !== origin) throw failure('Confirme a autorização de uso da foto na galeria antes de publicar.', 'profile_photo_rights_required', 422);
        sourceUrl = row.url;
      }
      if (typeof photo.attribution !== 'string' || photo.attribution.trim().length < 2) throw failure('Informe o crédito e confira a autorização de cada foto antes de publicar.', 'profile_photo_rights_required', 422);
      return { url: photo.url, caption: photo.caption, sourceUrl, attribution: photo.attribution, reviewStatus: 'approved', displayAllowed: true, provider: 'official_website' };
    });
    const record = normalizeBusiness({
      id: canonicalId(tenant.id), tenantId: tenant.id,
      name: profile.businessName, category: profile.businessCategory, summary: profile.summary, ...(profile.visitorInfo !== undefined ? { visitorInfo: profile.visitorInfo } : {}),
      address: profile.address, website: profile.website, instagram: profile.instagram,
      phone: profile.phone, whatsapp: profile.whatsapp, mapsUrl: profile.mapsUrl, location: profile.location,
      photos, sources, verifiedAt: date, publicationStatus: 'published', partner: false, bookingBenefit: false,...(tenant.partnerContent?.openingStatus?{openingStatus:tenant.partnerContent.openingStatus}:{}),
    }, canonicalId(tenant.id));
    // This trusted marker is not accepted from a catalogue/profile request body.
    return { ...record, profileVersion: profile.version, updatedAt: at };
  };

  const view = (tenant, business) => ({
    tenantId: tenant.id, businessId: canonicalId(tenant.id), profileVersion: tenant.businessProfile.version,
    status: 'published', publishedAt: tenant.businessProfile.publishedAt,
    business: publicBusiness(business),
  });

  return {
    // Internal, pure publication builder shared with the scoped WhatsApp flow.
    buildReviewedBusiness: candidate,
    async getAdmin(actor, tenantId) {
      const { tenant } = await access(actor, tenantId), at = new Date(now()).toISOString();
      const blockers = [];
      if (tenant.status !== 'active') blockers.push({ code: 'tenant_suspended', message: 'Ative o cliente antes de publicar seu perfil.' });
      if (tenant.businessProfile?.status !== 'submitted') blockers.push({ code: 'profile_not_submitted', message: 'O estabelecimento precisa enviar o perfil para revisão.' });
      let business = null;
      try { business = publicBusiness(candidate(tenant, at)); }
      catch (error) { if (!error?.status) throw error; blockers.push({ code: error.code, message: error.message }); }
      return { tenantId, businessId: canonicalId(tenantId), profileVersion: tenant.businessProfile?.version || '', status: tenant.businessProfile?.status || 'empty', canPublish: blockers.length === 0, blockers, business };
    },

    async publishAdmin(actor, tenantId, raw) {
      const { user } = await access(actor, tenantId);
      if (!plain(raw) || Object.keys(raw).some(key => !['confirm', 'expectedVersion'].includes(key)) || raw.confirm !== true) throw invalid('Confirme a revisão das informações e a autorização de uso das fotos antes de publicar.');
      if (typeof raw.expectedVersion !== 'string' || !raw.expectedVersion || raw.expectedVersion.length > 128) throw conflict('Atualize a revisão antes de publicar.');
      const at = new Date(now()).toISOString();
      // The repository re-reads the persisted administrator, submitted version
      // and canonical catalogue document inside the same transaction.
      const result = await repository.publishTenantProfile(tenantId, {
        actorUid: user.uid, expectedVersion: raw.expectedVersion,
        build(tenant) {
          const business = { ...candidate(tenant, at), createdAt: tenant.cataloguePublishedAt || at, updatedBy: user.uid };
          return {
            business,
            tenant: { ...tenant, catalogueBusinessId: business.id, cataloguePublishedAt: tenant.cataloguePublishedAt || at, businessProfile: { ...tenant.businessProfile, status: 'published', publishedAt: at, publishedBy: user.uid, reviewedAt: at, reviewedBy: user.uid }, updatedAt: at },
          };
        },
      });
      if (repository.appendAudit) {
        try { await repository.appendAudit({ actorUid: user.uid, tenantId, businessId: result.business.id, profileVersion: raw.expectedVersion, action: 'tenant.profile_published', at }); }
        catch { /* A persisted publication is not repeated because audit acknowledgement failed. */ }
      }
      return view(result.tenant, result.business);
    },
  };
}
