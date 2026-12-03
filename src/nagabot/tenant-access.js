import { createHash, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import { assertId, failure, requireSuperadmin, resolveActor } from './policy.js';
import { panelPublicBase } from './panel-address.js';

const plain = value => value && typeof value === 'object' && !Array.isArray(value) && Object.getPrototypeOf(value) === Object.prototype;
const hash = value => createHash('sha256').update(value).digest('hex');
const unavailable = () => failure('Este link de acesso não está disponível. Fale com a equipe.', 'access_invite_unavailable', 404);
const invalid = message => failure(message, 'invalid_access_activation', 422);
const processing = () => failure('A ativação está sendo conferida. Aguarde antes de verificar novamente.', 'access_activation_processing', 409);
const review = () => failure('A criação do acesso precisa de conferência. Verifique a ativação sem definir outra senha.', 'access_activation_requires_review', 409);
const existing = () => failure('Este e-mail já possui uma conta. Entre com ela e solicite o vínculo à equipe.', 'access_activation_existing_account', 409);
const tokenId = token => {
  if (typeof token !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(token) || Buffer.from(token, 'base64url').length !== 32 || Buffer.from(token, 'base64url').toString('base64url') !== token) throw unavailable();
  return hash(token);
};
const sameHash = (one, two) => typeof one === 'string' && typeof two === 'string' && /^[a-f0-9]{64}$/.test(one) && /^[a-f0-9]{64}$/.test(two) && timingSafeEqual(Buffer.from(one, 'hex'), Buffer.from(two, 'hex'));
const mask = email => email.slice(0, 1) + '***@' + email.split('@').at(-1);
export const tenantAccessUid = (tenantId, registrationId) => 'piritur_' + hash(JSON.stringify(['tenant-access-v1', assertId(tenantId), assertId(registrationId)]));
export const TENANT_ACCESS_PASSWORD_POLICY = Object.freeze({ minLength: 8, maxLength: 128 });

/** Invitation activation creates a new identity only; existing accounts are never taken over. */
export function createTenantAccessService({ repository, auth, publicUrl, now = Date.now, claimMs = 120000 } = {}) {
  let base;
  try { base = panelPublicBase(publicUrl); } catch { throw Error('Configure o endereço público da ativação.'); }
  if (base.username || base.password || base.protocol !== 'https:' && !(base.protocol === 'http:' && ['localhost','127.0.0.1','[::1]'].includes(base.hostname)) || !Number.isInteger(claimMs) || claimMs < 1000 || claimMs > 300000) throw Error('A ativação exige um endereço seguro e prazo válido.');
  const identity = auth?.accessIdentity || auth;
  const configured = Boolean(identity?.configured !== false && typeof identity?.inspect === 'function' && typeof identity?.create === 'function');
  const at = () => new Date(now()).toISOString();
  const loginUrl = base.href;
  const admin = async actor => { const user = await resolveActor(repository, actor); requireSuperadmin(user); return user; };
  const storage = () => { if (!repository?.getTenantAccessInvite || !repository?.transactTenantAccessInvite) throw failure('Persistência de acesso indisponível.', 'tenant_access_storage_unavailable', 503); };
  const audit = (value, action, actorUid) => repository.appendAudit({ action, tenantId: value.tenantId, accessInviteId: value.id, ...(actorUid ? { actorUid } : {}), at: at() });
  const publicView = (value, usable = true) => ({ invitation: { businessName: value.businessName, status: !usable || ['blocked','revoked'].includes(value.status) ? 'unavailable' : value.status === 'activated' ? 'activated' : Date.parse(value.expiresAt) <= now() ? 'expired' : !value.providerAttemptedAt && (value.status === 'requires_review' || value.status === 'provisioning' && Date.parse(value.claimUntil) <= now()) ? 'invited' : value.status === 'provisioning' ? 'processing' : value.status,
    expiresAt: value.expiresAt }, emailMasked: value.emailMasked, loginUrl, passwordPolicy: { ...TENANT_ACCESS_PASSWORD_POLICY },
    canRecover: usable && Boolean(value.providerAttemptedAt) && (value.status === 'requires_review' || value.status === 'provisioning' && Date.parse(value.claimUntil) <= now()) });
  const adminView = value => ({ id: value.id, tenantId: value.tenantId, businessName: value.businessName, emailMasked: value.emailMasked, status: value.status, createdAt: value.createdAt, expiresAt: value.expiresAt, activatedAt: value.activatedAt, lastError: value.lastError });
  const read = async token => { storage(); const id = tokenId(token), value = await repository.getTenantAccessInvite(id); if (!value || !sameHash(value.tokenHash, id)) throw unavailable(); return value; };
  const eligible = (ctx, value, { creating = false } = {}) => {
    const { tenant, crm, registration } = ctx;
    if (!tenant || tenant.status !== 'active' || !registration || registration.status !== 'approved' || registration.tenantId !== tenant.id || registration.id !== tenant.registrationId) throw failure('O cliente precisa estar aprovado e ativo para liberar acesso.', 'access_tenant_not_approved', 409);
    const email = String(crm?.email || '').trim().toLowerCase();
    if (!crm || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !crm.updatedAt) throw failure('Confira o e-mail do responsável no cadastro do cliente.', 'access_email_required', 422);
    if (value && (value.tenantId !== tenant.id || value.registrationId !== registration.id || value.uid !== tenantAccessUid(tenant.id, registration.id) || value.email !== email || value.crmUpdatedAt !== crm.updatedAt || !creating && tenant.activeAccessInviteId !== value.id)) throw failure('O cadastro mudou depois deste convite. Solicite um novo link à equipe.', 'access_invite_stale', 409);
    return email;
  };
  const transaction = (value, build, actorUid) => repository.transactTenantAccessInvite(value.id, { tenantId: value.tenantId, uid: value.uid, ...(actorUid ? { actorUid } : {}), build });
  const assertClaim = (ctx, value, claimId) => {
    eligible(ctx, value);
    if (value.status !== 'provisioning' || value.claimId !== claimId || Date.parse(value.claimUntil) <= now()) throw processing();
  };
  const mark = (value, claimId, status, code) => transaction(value, ctx => {
    const current = ctx.invitation;
    if (!current || current.status === 'activated') return { invitation: current };
    if (current.claimId !== claimId || current.status !== 'provisioning') return { invitation: current };
    return { invitation: { ...current, status, claimId: '', claimUntil: '', updatedAt: at(), lastError: code } };
  });
  const completed = value => ({ activated: true, loginUrl, email: value.email });
  const finalize = (value, claimId, remote) => transaction(value, ctx => {
    const current = ctx.invitation;
    if (current?.status === 'activated') return { invitation: current };
    assertClaim(ctx, current, claimId);
    const started = Date.parse(current.providerAttemptedAt), created = Date.parse(remote?.createdAt);
    if (!remote?.found || remote.uid !== current.uid || remote.email !== current.email || remote.disabled || !Number.isFinite(started) || !Number.isFinite(created) || created < started - 1000 || created > now() + 5000) throw review();
    const previous = ctx.user;
    if (previous && (previous.uid !== current.uid || previous.email?.toLowerCase() !== current.email || previous.status !== 'active' || previous.platformRole != null || Object.keys(previous.memberships || {}).length !== 1 || previous.memberships?.[current.tenantId] !== 'admin')) throw existing();
    const timestamp = at();
    const user = previous || { id: current.uid, uid: current.uid, email: current.email, name: current.name, status: 'active', platformRole: null, memberships: { [current.tenantId]: 'admin' }, createdAt: timestamp, updatedAt: timestamp };
    return { invitation: { ...current, status: 'activated', claimId: '', claimUntil: '', providerCreatedAt: new Date(created).toISOString(), activatedAt: timestamp, updatedAt: timestamp, lastError: '' },
      tenant: { ...ctx.tenant, accessStatus: 'active', accessUid: current.uid, activeAccessInviteId: current.id, updatedAt: timestamp }, user };
  });
  return {
    configured,
    async createAdmin(actor, tenantId, raw) {
      const user = await admin(actor); storage(); assertId(tenantId, 'Cliente');
      if (!configured) throw failure('A criação de acessos ainda não está configurada.', 'access_identity_not_configured', 503);
      if (!plain(raw) || raw.confirm !== true || Object.keys(raw).some(key => !['email','confirm'].includes(key))) throw invalid('Confirme a geração do link de acesso.');
      const tenant = await repository.getTenant(tenantId);
      if (!tenant?.registrationId) throw failure('Aprove o cadastro do cliente antes de gerar seu acesso.', 'access_tenant_not_approved', 409);
      const token = randomBytes(32).toString('base64url'), id = tokenId(token), uid = tenantAccessUid(tenantId, tenant.registrationId);
      const value = await repository.transactTenantAccessInvite(id, { actorUid: user.uid, tenantId, uid, build(ctx) {
        const email = eligible(ctx, null, { creating: true });
        if (raw.email !== undefined && (typeof raw.email !== 'string' || raw.email.trim().toLowerCase() !== email)) throw invalid('O e-mail deve ser o mesmo responsável conferido no CRM.');
        if (ctx.tenant.accessStatus === 'active' || ctx.tenant.accessUid || ctx.user) throw failure('Este cliente já tem acesso. Gerencie a conta existente.', 'access_already_active', 409);
        if (ctx.invitation) throw failure('Este convite já existe.', 'access_invite_conflict', 409);
        const previous = ctx.activeInvitation;
        if (previous && (['activated','provisioning'].includes(previous.status) || previous.providerAttemptedAt)) throw failure('Confira a ativação anterior antes de gerar outro link.', 'access_activation_requires_review', 409);
        const timestamp = at(), invitation = { id, tokenHash: id, tenantId, registrationId: ctx.registration.id, uid, email, emailMasked: mask(email), businessName: ctx.tenant.name, name: ctx.crm.contactName || ctx.crm.legalName || ctx.tenant.name, crmUpdatedAt: ctx.crm.updatedAt,
          status: 'invited', createdAt: timestamp, updatedAt: timestamp, createdBy: user.uid, expiresAt: new Date(now() + 7 * 86400000).toISOString(), claimId: '', claimUntil: '', providerAttemptedAt: '', providerCreatedAt: '', activatedAt: '', revokedAt: '', lastError: '' };
        return { invitation, tenant: { ...ctx.tenant, activeAccessInviteId: id, accessStatus: 'invited', updatedAt: timestamp },
          ...(previous && previous.status !== 'revoked' ? { previousInvitation: { ...previous, status: 'revoked', revokedAt: timestamp, updatedAt: timestamp, claimId: '', claimUntil: '', lastError: 'replaced' } } : {}) };
      } });
      await audit(value, 'tenant.access_invited', user.uid);
      const url = new URL('ativar/', base); url.hash = 'acesso=' + token;
      return { invitation: adminView(value), activationUrl: url.href };
    },
    async getAdmin(actor, tenantId) {
      await admin(actor); storage(); assertId(tenantId, 'Cliente');
      const tenant = await repository.getTenant(tenantId);
      if (!tenant) throw unavailable();
      const value = tenant.activeAccessInviteId ? await repository.getTenantAccessInvite(tenant.activeAccessInviteId) : null;
      return { invitation: value ? adminView(value) : null, accessStatus: tenant.accessStatus || 'pending_access', configured };
    },
    async getPublic(token) {
      const value = await read(token), tenant = await repository.getTenant(value.tenantId);
      return publicView(value, Boolean(tenant?.status === 'active' && tenant.activeAccessInviteId === value.id));
    },
    async activatePublic(token, raw) {
      const initial = await read(token);
      if (!plain(raw) || Object.keys(raw).some(key => !['password','recover'].includes(key)) || Object.hasOwn(raw, 'recover') && (raw.recover !== true || Object.hasOwn(raw, 'password')) || !Object.hasOwn(raw, 'password') && raw.recover !== true) throw invalid('Informe apenas sua nova senha ou solicite a conferência da ativação.');
      let password = raw.password;
      if (Object.hasOwn(raw, 'password')) delete raw.password;
      if (initial.status === 'activated') return completed(initial);
      if (!configured) throw failure('A criação de acessos ainda não está configurada.', 'access_identity_not_configured', 503);
      if (!initial.providerAttemptedAt && (raw.recover === true || typeof password !== 'string' || password.length < 8 || password.length > 128 || Buffer.byteLength(password) > 256 || /[\x00-\x1f\x7f]/.test(password))) throw invalid('Crie uma senha de 8 a 128 caracteres.');
      const claimId = randomUUID();
      let claimed;
      try {
        claimed = await transaction(initial, ctx => {
          const current = ctx.invitation; eligible(ctx, current);
          if (current.status === 'activated') return { invitation: current };
          if (ctx.user) throw existing();
          if (['revoked','blocked'].includes(current.status)) throw unavailable();
          if (Date.parse(current.expiresAt) <= now()) throw failure('Este link expirou. Solicite um novo à equipe.', 'access_invite_expired', 410);
          if (current.status === 'provisioning' && Date.parse(current.claimUntil) > now()) throw processing();
          if (!['invited','provisioning','requires_review'].includes(current.status)) throw unavailable();
          if (!current.providerAttemptedAt && raw.recover === true) throw invalid('Defina a senha para iniciar seu acesso.');
          return { invitation: { ...current, status: 'provisioning', claimId, claimUntil: new Date(now() + claimMs).toISOString(), updatedAt: at(), lastError: '' } };
        });
        if (claimed.status === 'activated') return completed(claimed);
        let remote;
        try { remote = await identity.inspect({ uid: claimed.uid, email: claimed.email }); }
        catch { await mark(claimed, claimId, 'requires_review', 'identity_lookup_unavailable'); throw review(); }
        if (claimed.providerAttemptedAt) {
          if (!remote.found || remote.conflict) { await mark(claimed, claimId, 'requires_review', 'identity_not_confirmed'); throw review(); }
        } else {
          if (remote.found || remote.conflict) { await mark(claimed, claimId, 'blocked', 'existing_account'); throw existing(); }
          claimed = await transaction(claimed, ctx => {
            const current = ctx.invitation; assertClaim(ctx, current, claimId);
            return { invitation: { ...current, providerAttemptedAt: at(), updatedAt: at() } };
          });
          try { remote = await identity.create({ uid: claimed.uid, email: claimed.email, password, name: claimed.name }); }
          catch (error) { await mark(claimed, claimId, error.code === 'access_identity_conflict' ? 'blocked' : 'requires_review', error.code === 'access_identity_conflict' ? 'existing_account' : 'identity_creation_uncertain'); if (error.code === 'access_identity_conflict') throw existing(); throw review(); }
        }
        let activated;
        try { activated = await finalize(claimed, claimId, remote); }
        catch { await mark(claimed, claimId, 'requires_review', 'activation_finalize_uncertain').catch(() => {}); throw review(); }
        await audit(activated, 'tenant.access_activated');
        return completed(activated);
      } finally { password = null; }
    },
    async revokeAdmin(actor, tenantId, inviteId, raw) {
      const user = await admin(actor); storage(); assertId(tenantId); assertId(inviteId);
      if (!plain(raw) || Object.keys(raw).length !== 1 || raw.confirm !== true) throw invalid('Confirme a revogação do link.');
      const value = await repository.getTenantAccessInvite(inviteId);
      if (!value || value.tenantId !== tenantId) throw unavailable();
      const saved = await transaction(value, ctx => {
        const current = ctx.invitation;
        if (!current || current.tenantId !== tenantId) throw unavailable();
        if (current.status === 'activated' || current.providerAttemptedAt || current.status === 'provisioning') throw failure('Confira a ativação iniciada antes de revogar este acesso.', 'access_activation_requires_review', 409);
        return { invitation: { ...current, status: 'revoked', revokedAt: at(), updatedAt: at(), claimId: '', claimUntil: '', lastError: 'revoked' },
          ...(ctx.tenant.activeAccessInviteId === inviteId ? { tenant: { ...ctx.tenant, activeAccessInviteId: '', accessStatus: 'pending_access', updatedAt: at() } } : {}) };
      }, user.uid);
      await audit(saved, 'tenant.access_revoked', user.uid); return { invitation: adminView(saved) };
    },
  };
}
