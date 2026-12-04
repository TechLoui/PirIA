import {assertId, failure, requireTenantRole, resolveActor} from './policy.js';
import {ownedTenantLogo} from './tenant-branding-view.js';

const ids = new Set(['logo', 'photos', 'official-channel', 'review-information']);
const actions = new Set(['branding', 'media', 'profile', 'ai']);
const invalid = () => failure('Confira o item e confirme a revisão.', 'onboarding_invalid');
const requestsOf = tenant => (Array.isArray(tenant.onboardingRequests) ? tenant.onboardingRequests : []).filter(row => row && ids.has(row.id) && ['pending', 'resolved'].includes(row.status) && typeof row.label === 'string' && row.label.length <= 120 && typeof row.details === 'string' && row.details.length <= 1200 && actions.has(row.action));
const officialChannel = profile => [profile?.website, profile?.instagram].some(value => {try {const url = new URL(value); return url.protocol === 'https:' && !url.username && !url.password;} catch {return false;}});
const state = tenant => {
  const profile = tenant.businessProfile || {}, rows = requestsOf(tenant);
    return {requests: rows.filter(row => row.status === 'pending' && !(row.id === 'photos' && profile.photos?.length) && !(row.id === 'logo' && ownedTenantLogo(tenant))).map(({id,label,details,action}) => ({id,label,details,action})),
    profile: {photos: structuredClone(profile.photos || []), website: profile.website || '', instagram: profile.instagram || ''}, profileVersion: profile.version || '',
    officialChannelConfirmed: rows.some(row => row.id === 'official-channel' && row.status === 'resolved' && row.completedAt) && officialChannel(profile)};
};

export function createTenantOnboardingService({repository, now = Date.now}) {
  const access = async (actor, tenantId) => { assertId(tenantId); const user = await resolveActor(repository, actor), tenant = await repository.getTenant(tenantId); requireTenantRole(user, tenant, ['admin']); return {user, tenant}; };
  return {
    async get(actor, tenantId) {const {tenant} = await access(actor, tenantId); return state(tenant);},
    async acknowledge(actor, tenantId, requestId, raw) {
      const {user} = await access(actor, tenantId);
      if (!ids.has(requestId) || !raw || typeof raw !== 'object' || Array.isArray(raw) || raw.confirm !== true || typeof raw.expectedVersion !== 'string' || raw.expectedVersion.length > 128 || Object.keys(raw).some(key => !['confirm','expectedVersion'].includes(key))) throw invalid();
      const at = new Date(now()).toISOString();
      const updated = await repository.updateTenant(tenantId, current => {
        requireTenantRole(user, current, ['admin']);
        if ((current.businessProfile?.version || '') !== raw.expectedVersion) throw failure('As informações mudaram. Atualize antes de confirmar.', 'profile_version_changed', 409);
        const row = requestsOf(current).find(value => value.id === requestId);
        if (!row) throw failure('Este item não está disponível no seu cadastro.', 'onboarding_request_not_found', 404);
        if (requestId === 'photos' && !current.businessProfile?.photos?.length) throw failure('Envie ao menos uma foto antes de concluir este item.', 'onboarding_photos_required');
        if (requestId === 'logo' && !ownedTenantLogo(current)) throw failure('Envie a logo oficial antes de concluir este item.', 'onboarding_logo_required');
        if (requestId === 'official-channel' && !officialChannel(current.businessProfile)) throw failure('Informe o site ou Instagram oficial antes de confirmar.', 'onboarding_channel_required');
        if (row.status === 'resolved') return current;
        return {...current, onboardingRequests: current.onboardingRequests.map(value => value.id === requestId ? {...value, status: 'resolved', completedAt: at, completedBy: user.uid} : value), updatedAt: at};
      });
      await repository.appendAudit({actorUid: user.uid, tenantId, action: 'tenant.onboarding_acknowledged', requestId, at}).catch(() => {});
      return state(updated);
    },
  };
}
