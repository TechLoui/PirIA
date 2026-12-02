import { randomUUID } from 'node:crypto';
import { assertId, failure, normalizeModules, requireSuperadmin, requireTenantRole, resolveActor } from './policy.js';
import { getProvider, normalizeKind, providerCatalog, validateCredentials } from './providers.js';

const text = (value, max = 160) => typeof value === 'string' ? value.trim().slice(0, max) : '';
const timestamp = now => new Date(now()).toISOString();
const emailOf = value => { const email = text(value, 254).toLowerCase(); if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw failure('Informe um e-mail válido.', 'invalid_email'); return email; };
const plain = value => value && typeof value === 'object' && !Array.isArray(value);
const safeIntegrationErrors = Object.freeze({
  ASAAS_INVALID_CONFIGURATION: 'Confira o ambiente e a credencial Asaas.',
  ASAAS_INVALID_RESPONSE: 'O Asaas retornou uma resposta inválida para o teste de conexão.',
  ASAAS_TIMEOUT: 'O Asaas demorou para responder. Tente novamente.',
  ASAAS_AUTH_FAILED: 'O Asaas não autorizou a credencial ou a consulta desta conta.',
  ASAAS_RATE_LIMITED: 'O limite de consultas Asaas foi atingido. Aguarde antes de testar novamente.',
  ASAAS_CONNECTION_FAILED: 'Não foi possível validar a conexão com o Asaas.',
});
const publicUser = user => ({ uid: user.uid || user.id, email: user.email, name: user.name || '', status: user.status, platformRole: user.platformRole || null, memberships: { ...(user.memberships || {}) } });
const publicIntegration = integration => {
  const { tenantId, kind, provider, environment, credentialVersion, status, lastTest, createdAt, updatedAt } = integration;
  return { tenantId, kind, provider, environment, credentialVersion, configured: Boolean(integration.sealedCredentials), status, lastTest: lastTest ? structuredClone(lastTest) : null, createdAt, updatedAt };
};

export function createNagabotService({ repository, vault, adapters = {}, now = Date.now, cooldownMs = 60000 } = {}) {
  if (!repository || !vault?.seal || !vault?.open) throw Error('Nagabot exige repositório e cofre.');
  const queues = new Map(), checks = new Map();
  const actorFor = actor => resolveActor(repository, actor);
  const audit = (user, action, tenantId, metadata = {}) => repository.appendAudit({ id: randomUUID(), actorUid: user.uid || user.id, action, tenantId: tenantId || null, metadata, createdAt: timestamp(now) });
  const lock = async (key, work) => {
    const previous = queues.get(key) || Promise.resolve();
    const running = previous.catch(() => {}).then(work); queues.set(key, running);
    try { return await running; } finally { if (queues.get(key) === running) queues.delete(key); }
  };
  const tenantFor = async (user, id, roles) => { assertId(id, 'Cliente'); const tenant = await repository.getTenant(id); requireTenantRole(user, tenant, roles); return tenant; };
  const providerAllowed = (tenant, kind, provider) => {
    getProvider(kind, provider);
    if (!(kind === 'payments' ? tenant.paymentProviders : tenant.pmsProviders)?.includes(provider)) throw failure('Este provedor não foi liberado para o cliente.', 'provider_not_allowed', 403);
    if (kind === 'payments' && !tenant.modules?.checkout || kind === 'pms' && (!tenant.modules?.propriedades || !tenant.modules?.reservas)) throw failure('O módulo necessário não foi liberado.', 'module_not_allowed', 403);
  };
  const adapterFor = (kind, provider) => adapters[kind]?.[provider] || adapters[`${kind}:${provider}`];
  const contextFor = integration => ({ tenantId: integration.tenantId, kind: integration.kind, provider: integration.provider, environment: integration.environment, version: integration.credentialVersion });
  const providersList = (raw, kind, previous = []) => {
    if (raw === undefined) return [...previous];
    if (!Array.isArray(raw) || raw.length > 10 || raw.some(value => typeof value !== 'string') || new Set(raw).size !== raw.length) throw failure('Selecione provedores válidos.', 'invalid_providers');
    for (const id of raw) getProvider(kind, id);
    return [...raw];
  };
  const normalizeTenant = (raw, previous) => {
    if (!plain(raw) || Object.keys(raw).some(key => !['name', 'mode', 'status', 'modules', 'paymentProviders', 'pmsProviders'].includes(key))) throw failure('Informe somente os dados de cadastro do cliente.', 'invalid_tenant');
    const name = text(raw.name ?? previous?.name);
    if (name.length < 2) throw failure('Informe o nome do cliente.', 'invalid_tenant_name');
    const mode = raw.mode ?? previous?.mode ?? 'atendimento';
    if (!['atendimento', 'hospedagem'].includes(mode)) throw failure('Perfil de cliente inválido.', 'invalid_tenant_mode');
    const status = raw.status ?? previous?.status ?? 'active';
    if (!['active', 'suspended'].includes(status)) throw failure('Status de cliente inválido.', 'invalid_tenant_status');
    const switched = previous && mode !== previous.mode;
    const modules = normalizeModules(raw.modules === undefined ? {} : raw.modules, mode, switched ? undefined : previous?.modules);
    let paymentProviders = providersList(raw.paymentProviders, 'payments', previous?.paymentProviders);
    let pmsProviders = providersList(raw.pmsProviders, 'pms', previous?.pmsProviders);
    if (!modules.checkout) { if (raw.paymentProviders?.length) throw failure('Libere checkout antes de selecionar bancos.', 'module_dependency'); paymentProviders = []; }
    if (!modules.propriedades || !modules.reservas) { if (raw.pmsProviders?.length) throw failure('Libere propriedades e reservas antes de selecionar PMS.', 'module_dependency'); pmsProviders = []; }
    return { name, mode, status, modules, paymentProviders, pmsProviders };
  };
  const salesProof = async tenant => {
    if (tenant.status !== 'active' || !tenant.modules?.checkout) return false;
    const integrations = await repository.listIntegrations(tenant.id);
    const ready = (entry, kind, capabilities, methods) => {
      const adapter = adapterFor(kind, entry.provider), test = entry.lastTest;
      return entry.kind === kind && entry.environment === 'production' && entry.status === 'verified' && test?.credentialVersion === entry.credentialVersion && test?.verified === true && test?.homologated === true && adapter?.salesReady === true && methods.every(method => typeof adapter[method] === 'function') && capabilities.every(capability => test.capabilities?.includes(capability));
    };
    if (!integrations.some(entry => tenant.paymentProviders.includes(entry.provider) && ready(entry, 'payments', ['pix', 'payment_status'], ['createPayment', 'getPayment']))) return false;
    if (tenant.mode === 'hospedagem' && (!tenant.modules.propriedades || !tenant.modules.reservas || !integrations.some(entry => tenant.pmsProviders.includes(entry.provider) && ready(entry, 'pms', ['availability', 'quote', 'reservation_create'], ['getAvailability', 'getQuote', 'createReservation'])))) return false;
    return true;
  };
  return {
    async bootstrap({ uid, email }) {
      assertId(uid, 'Usuário'); email = emailOf(email);
      const existing = await repository.getUser(uid);
      if (existing) { if (existing.platformRole !== 'superadmin') throw failure('O usuário de bootstrap já existe sem o papel de administrador geral.', 'bootstrap_conflict', 409); return publicUser(existing); }
      const user = { id: uid, uid, email, name: 'Administrador geral', status: 'active', platformRole: 'superadmin', memberships: {}, createdAt: timestamp(now), updatedAt: timestamp(now) };
      await repository.putUser(uid, user); await audit(user, 'platform.bootstrap', null); return publicUser(user);
    },
    async session(uid) {
      const user = await actorFor(uid), all = user.platformRole === 'superadmin' ? await repository.listTenants() : await Promise.all(Object.keys(user.memberships || {}).map(id => repository.getTenant(id)));
      return { user: publicUser(user), tenants: all.filter(Boolean).map(tenant => ({ id: tenant.id, name: tenant.name, mode: tenant.mode, status: tenant.status, modules: tenant.modules, paymentProviders: tenant.paymentProviders, pmsProviders: tenant.pmsProviders, salesEnabled: tenant.salesEnabled })) };
    },
    async listTenants(actor) { const user = await actorFor(actor); requireSuperadmin(user); return repository.listTenants(); },
    async createTenant(actor, raw) {
      const user = await actorFor(actor); requireSuperadmin(user);
      const tenant = { ...normalizeTenant(raw), id: randomUUID(), salesEnabled: false, createdAt: timestamp(now), updatedAt: timestamp(now) };
      await repository.createTenant(tenant); await audit(user, 'tenant.created', tenant.id, { mode: tenant.mode }); return tenant;
    },
    async updateTenant(actor, id, raw) {
      const user = await actorFor(actor); requireSuperadmin(user); assertId(id);
      return lock(id, async () => {
        const before = await repository.getTenant(id); if (!before) throw failure('Cliente não encontrado.', 'tenant_not_found', 404);
        const patch = normalizeTenant(raw, before);
        const changedAccess = JSON.stringify([before.mode, before.status, before.modules, before.paymentProviders, before.pmsProviders]) !== JSON.stringify([patch.mode, patch.status, patch.modules, patch.paymentProviders, patch.pmsProviders]);
        const updated = await repository.updateTenant(id, current => ({ ...current, ...patch, ...(changedAccess ? { salesEnabled: false } : {}), updatedAt: timestamp(now) }));
        await audit(user, 'tenant.updated', id, { accessChanged: changedAccess }); return updated;
      });
    },
    async listUsers(actor) { const user = await actorFor(actor); requireSuperadmin(user); return (await repository.listUsers()).map(publicUser); },
    async putUser(actor, uid, raw) {
      const user = await actorFor(actor); requireSuperadmin(user); assertId(uid, 'Usuário');
      if (!plain(raw) || Object.keys(raw).some(key => !['email', 'name', 'status', 'memberships'].includes(key))) throw failure('Dados de usuário inválidos.', 'invalid_user');
      return lock(`user:${uid}`, async () => {
        const previous = await repository.getUser(uid), email = emailOf(raw.email ?? previous?.email);
        const status = raw.status ?? previous?.status ?? 'active'; if (!['active', 'suspended'].includes(status)) throw failure('Status de usuário inválido.', 'invalid_user_status');
        const memberships = raw.memberships ?? previous?.memberships ?? {};
        if (!plain(memberships) || Object.keys(memberships).length > 100 || Object.values(memberships).some(role => !['admin', 'operator'].includes(role))) throw failure('Associações de usuário inválidas.', 'invalid_memberships');
        for (const id of Object.keys(memberships)) { assertId(id, 'Cliente'); if (!await repository.getTenant(id)) throw failure('Cliente da associação não encontrado.', 'tenant_not_found', 404); }
        if (previous?.platformRole === 'superadmin' && status !== 'active') throw failure('Administradores gerais não podem ser suspensos por este formulário.', 'superadmin_protected', 409);
        const updated = { ...previous, id: uid, uid, email, name: text(raw.name ?? previous?.name), status, platformRole: previous?.platformRole || null, memberships: { ...memberships }, createdAt: previous?.createdAt || timestamp(now), updatedAt: timestamp(now) };
        await repository.putUser(uid, updated); await audit(user, previous ? 'user.updated' : 'user.created', null, { targetUid: uid }); return publicUser(updated);
      });
    },
    async tenantState(actor, id) {
      const user = await actorFor(actor), tenant = await tenantFor(user, id), role = requireTenantRole(user, tenant);
      const integrations = (await repository.listIntegrations(id)).map(publicIntegration);
      const salesReady = await salesProof(tenant);
      return { tenant: { ...tenant, salesEnabled: Boolean(tenant.salesEnabled && salesReady) }, role, integrations: role === 'operator' ? [] : integrations, providers: providerCatalog(), salesReady };
    },
    async saveIntegration(actor, tenantId, rawKind, provider, raw) {
      const user = await actorFor(actor), kind = normalizeKind(rawKind); assertId(tenantId);
      return lock(tenantId, async () => {
        const tenant = await tenantFor(user, tenantId, ['admin']); providerAllowed(tenant, kind, provider);
        if (tenant.status !== 'active') throw failure('Este cliente está suspenso.', 'tenant_suspended', 403);
        if (!plain(raw) || Object.keys(raw).some(key => !['environment', 'credentials'].includes(key)) || !['sandbox', 'production'].includes(raw.environment)) throw failure('Selecione ambiente e credenciais válidos.', 'invalid_integration');
        const credentials = validateCredentials(getProvider(kind, provider), raw.credentials), previous = await repository.getIntegration(tenantId, kind, provider), credentialVersion = randomUUID();
        const integration = { id: previous?.id || randomUUID(), tenantId, kind, provider, environment: raw.environment, credentialVersion, status: 'pending_test', lastTest: null, createdAt: previous?.createdAt || timestamp(now), updatedAt: timestamp(now) };
        integration.sealedCredentials = vault.seal(credentials, contextFor(integration));
        await repository.updateTenant(tenantId, current => ({ ...current, salesEnabled: false, updatedAt: timestamp(now) }));
        await repository.putIntegration(tenantId, kind, provider, integration); checks.delete(`${tenantId}:${kind}:${provider}`);
        await audit(user, 'integration.saved', tenantId, { kind, provider, environment: raw.environment }); return publicIntegration(integration);
      });
    },
    async testIntegration(actor, tenantId, rawKind, provider) {
      const user = await actorFor(actor), kind = normalizeKind(rawKind); assertId(tenantId);
      return lock(tenantId, async () => {
        const tenant = await tenantFor(user, tenantId, ['admin']); providerAllowed(tenant, kind, provider);
        if (tenant.status !== 'active') throw failure('Este cliente está suspenso.', 'tenant_suspended', 403);
        const current = await repository.getIntegration(tenantId, kind, provider);
        if (!current?.sealedCredentials) throw failure('Cadastre as credenciais antes do teste.', 'integration_not_configured', 409);
        const key = `${tenantId}:${kind}:${provider}`, last = checks.get(key);
        if (last !== undefined && now() - last < cooldownMs) throw failure('Aguarde um minuto antes de repetir a verificação.', 'integration_check_cooldown', 429);
        checks.set(key, now());
        const adapter = adapterFor(kind, provider);
        let result, issue;
        try {
          if (typeof adapter?.test !== 'function') throw failure('Este conector ainda depende de implementação e homologação.', 'adapter_not_implemented', 503);
          const credentials = vault.open(current.sealedCredentials, contextFor(current));
          result = await adapter.test({ tenantId, kind, provider, environment: current.environment, credentials });
          if (result?.verified !== true) throw failure('O provedor não confirmou o acesso.', 'integration_test_failed', 502);
        } catch (error) { issue = error?.code === 'adapter_not_implemented' ? { code: 'adapter_not_implemented', message: 'Conector pendente de implementação e homologação.' } : Object.hasOwn(safeIntegrationErrors, error?.code || '') ? { code: error.code, message: safeIntegrationErrors[error.code] } : { code: 'integration_test_failed', message: 'Não foi possível validar a conexão. Confira as credenciais e tente novamente.' }; }
        const latest = await repository.getIntegration(tenantId, kind, provider);
        if (!latest || latest.credentialVersion !== current.credentialVersion) throw failure('A credencial mudou durante a verificação. Faça um novo teste.', 'integration_version_changed', 409);
        const lastTest = { verified: !issue, homologated: !issue && result?.homologated === true, credentialVersion: current.credentialVersion, capabilities: !issue && Array.isArray(result?.capabilities) ? result.capabilities.filter(value => typeof value === 'string' && /^[a-z_]{1,50}$/.test(value)).slice(0, 20) : [], checkedAt: timestamp(now), ...(issue ? { error: issue } : {}) };
        const updated = { ...current, status: issue ? 'failed' : 'verified', lastTest, updatedAt: timestamp(now) };
        if (issue) await repository.updateTenant(tenantId, value => ({ ...value, salesEnabled: false, updatedAt: timestamp(now) }));
        await repository.putIntegration(tenantId, kind, provider, updated); await audit(user, 'integration.tested', tenantId, { kind, provider, status: updated.status }); return publicIntegration(updated);
      });
    },
    async enableSales(actor, tenantId) {
      const user = await actorFor(actor); assertId(tenantId);
      return lock(tenantId, async () => {
        const tenant = await tenantFor(user, tenantId, ['admin']);
        if (!await salesProof(tenant)) throw failure('Vendas bloqueadas: libere checkout e conclua os testes e a homologação dos conectores de produção necessários.', 'sales_not_ready', 409);
        const updated = await repository.updateTenant(tenantId, current => ({ ...current, salesEnabled: true, updatedAt: timestamp(now) }));
        await audit(user, 'sales.enabled', tenantId); return updated;
      });
    },
  };
}
