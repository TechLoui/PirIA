import { randomUUID } from 'node:crypto';
import { assertId, failure, normalizeModules, requireSuperadmin, requireTenantRole, resolveActor, TENANT_MODES } from './policy.js';
import { getProvider, normalizeKind, providerCatalog, validateCredentials } from './providers.js';
import { safeTenantBranding } from './tenant-branding-view.js';
import { DEFAULT_PANEL_PUBLIC_URL } from './panel-address.js';

const text = (value, max = 160) => typeof value === 'string' ? value.trim().slice(0, max) : '';
const timestamp = now => new Date(now()).toISOString();
const emailOf = value => { const email = text(value, 254).toLowerCase(); if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw failure('Informe um e-mail válido.', 'invalid_email'); return email; };
const plain = value => value && typeof value === 'object' && !Array.isArray(value);
const safeIntegrationErrors = Object.freeze({
  ARTAX_INVALID_CONFIGURATION: 'Confira as credenciais Artax deste estabelecimento.',
  ARTAX_INVALID_RESPONSE: 'O Artax retornou dados inesperados para a consulta.',
  ARTAX_TIMEOUT: 'O Artax demorou para responder. Tente novamente em instantes.',
  ARTAX_AUTH_FAILED: 'O Artax não autorizou a chave deste estabelecimento.',
  ARTAX_RATE_LIMITED: 'Aguarde antes de repetir a consulta ao Artax.',
  ARTAX_CONNECTION_FAILED: 'Não foi possível consultar o Artax agora.',
  ARTAX_QUOTE_REVIEW_REQUIRED: 'As tarifas retornadas exigem conferência da equipe.',
  ASAAS_INVALID_CONFIGURATION: 'Confira o ambiente e a credencial Asaas.',
  ASAAS_INVALID_RESPONSE: 'O Asaas retornou uma resposta inválida para o teste de conexão.',
  ASAAS_TIMEOUT: 'O Asaas demorou para responder. Tente novamente.',
  ASAAS_AUTH_FAILED: 'O Asaas não autorizou a credencial ou a consulta desta conta.',
  ASAAS_RATE_LIMITED: 'O limite de consultas Asaas foi atingido. Aguarde antes de testar novamente.',
  ASAAS_CONNECTION_FAILED: 'Não foi possível validar a conexão com o Asaas.',
  ITAU_INVALID_CONFIGURATION: 'Confira o ambiente e as credenciais Pix Itaú.',
  ITAU_INVALID_CERTIFICATE: 'Confira o certificado e a chave privada mTLS do Itaú.',
  ITAU_TIMEOUT: 'O Itaú demorou para responder. Tente novamente.',
  ITAU_AUTH_FAILED: 'O Itaú não autorizou as credenciais desta conexão.',
  ITAU_SCOPE_DENIED: 'A credencial Itaú não tem permissão para consultar o Pix.',
  ITAU_RATE_LIMITED: 'O limite de consultas Itaú foi atingido. Aguarde antes de testar novamente.',
  ITAU_INVALID_RESPONSE: 'O Itaú retornou uma resposta inválida para o teste de conexão.',
  ITAU_CONNECTION_FAILED: 'Não foi possível validar a conexão com o Itaú.',
  PAYTOUR_INVALID_CONFIGURATION: 'Confira as credenciais de aplicativo e a loja Paytour.',
  PAYTOUR_INVALID_RESPONSE: 'O Paytour retornou dados inesperados para a conexão.',
  PAYTOUR_TIMEOUT: 'O Paytour demorou para responder. Tente novamente.',
  PAYTOUR_AUTH_FAILED: 'O Paytour não autorizou as credenciais deste aplicativo.',
  PAYTOUR_SCOPE_DENIED: 'O aplicativo não tem permissão para consultar esta loja Paytour.',
  PAYTOUR_RATE_LIMITED: 'O limite de consultas Paytour foi atingido. Aguarde antes de testar novamente.',
  PAYTOUR_CONNECTION_FAILED: 'Não foi possível validar a conexão com o Paytour.',
  PAYTOUR_STORE_MISMATCH: 'A credencial Paytour não corresponde à loja configurada.',
});
const publicUser = user => ({ uid: user.uid || user.id, email: user.email, name: user.name || '', status: user.status, platformRole: user.platformRole || null, memberships: { ...(user.memberships || {}) } });
const publicIntegration = (integration, tenant) => {
  const { tenantId, kind, provider, environment, credentialVersion, status, lastTest, createdAt, updatedAt } = integration;
  const requiresRetest = kind === 'payments' && Boolean(tenant) && (!tenant.paymentSelectionVersion || lastTest?.paymentSelectionVersion !== tenant.paymentSelectionVersion);
  return { tenantId, kind, provider, environment, credentialVersion, configured: Boolean(integration.sealedCredentials), status: requiresRetest && status === 'verified' ? 'pending_test' : status, lastTest: lastTest ? structuredClone(lastTest) : null, ...(kind === 'payments' && tenant ? { selected: provider === tenant.paymentProvider, requiresRetest } : {}), createdAt, updatedAt };
};
const withSelection = (tenant, publicUrl = DEFAULT_PANEL_PUBLIC_URL) => {
  const { businessProfile, mediaFiles, mediaUploads, branding, ...safe } = tenant;
  return { ...safe, branding: safeTenantBranding(tenant, publicUrl), profileStatus: businessProfile?.status || 'not_configured', profileUpdatedAt: businessProfile?.updatedAt || null, paymentProvider: tenant.paymentProvider || null, paymentAccountType: tenant.paymentAccountType || null };
};

export function createNagabotService({ repository, vault, adapters = {}, now = Date.now, cooldownMs = 60000, publicUrl = DEFAULT_PANEL_PUBLIC_URL } = {}) {
  if (!repository || !vault?.seal || !vault?.open) throw Error('Nagabot exige repositório e cofre.');
  const queues = new Map(), checks = new Map();
  const selectTenant = tenant => withSelection(tenant, publicUrl);
  const actorFor = actor => resolveActor(repository, actor);
  const audit = (user, action, tenantId, metadata = {}) => repository.appendAudit({ id: randomUUID(), actorUid: user.uid || user.id, action, tenantId: tenantId || null, metadata, createdAt: timestamp(now) });
  const lock = async (key, work) => {
    const previous = queues.get(key) || Promise.resolve();
    const running = previous.catch(() => {}).then(work); queues.set(key, running);
    try { return await running; } finally { if (queues.get(key) === running) queues.delete(key); }
  };
  const tenantFor = async (user, id, roles) => { assertId(id, 'Cliente'); const tenant = await repository.getTenant(id); requireTenantRole(user, tenant, roles); return tenant; };
  const providerAllowed = (tenant, kind, provider, { requireSelected = true } = {}) => {
    const metadata = getProvider(kind, provider);
    if (kind === 'payments' && metadata.released !== true) throw failure('Este provedor ainda não foi liberado na plataforma.', 'provider_not_released', 409);
    if (!(kind === 'payments' ? tenant.paymentProviders : tenant.pmsProviders)?.includes(provider)) throw failure('Este provedor não foi liberado para o cliente.', 'provider_not_allowed', 403);
    if (kind === 'payments' && !tenant.modules?.checkout || kind === 'pms' && (!tenant.modules?.reservas || tenant.mode === 'hospedagem' && !tenant.modules?.propriedades)) throw failure('O módulo necessário não foi liberado.', 'module_not_allowed', 403);
    if (kind === 'pms' && metadata.verticals?.length && !metadata.verticals.includes(tenant.mode)) throw failure('Este sistema de reservas não atende ao perfil selecionado.', 'provider_vertical_mismatch');
    if (kind === 'payments' && requireSelected && (!tenant.paymentSelectionVersion || tenant.paymentProvider !== provider)) throw failure(tenant.paymentProvider && tenant.paymentProvider !== provider ? 'Use somente o banco escolhido para este cliente.' : 'Escolha o banco antes de vincular ou testar credenciais.', tenant.paymentProvider && tenant.paymentProvider !== provider ? 'provider_not_selected' : 'payment_provider_required', 409);
  };
  const adapterFor = (kind, provider) => adapters[kind]?.[provider] || adapters[`${kind}:${provider}`];
  const contextFor = integration => ({ tenantId: integration.tenantId, kind: integration.kind, provider: integration.provider, environment: integration.environment, version: integration.credentialVersion });
  const providersList = (raw, kind, previous = []) => {
    if (raw === undefined) return [...previous];
    if (!Array.isArray(raw) || raw.length > 10 || raw.some(value => typeof value !== 'string') || new Set(raw).size !== raw.length) throw failure('Selecione provedores válidos.', 'invalid_providers');
    for (const id of raw) { const provider = getProvider(kind, id); if (kind === 'payments' && provider.released !== true) throw failure('Este provedor ainda não foi liberado na plataforma.', 'provider_not_released', 409); }
    return [...raw];
  };
  const normalizeTenant = (raw, previous) => {
    if (!plain(raw) || Object.keys(raw).some(key => !['name', 'mode', 'status', 'modules', 'paymentProviders', 'pmsProviders'].includes(key))) throw failure('Informe somente os dados de cadastro do cliente.', 'invalid_tenant');
    const name = text(raw.name ?? previous?.name);
    if (name.length < 2) throw failure('Informe o nome do cliente.', 'invalid_tenant_name');
    const mode = raw.mode ?? previous?.mode ?? 'atendimento';
    if (!TENANT_MODES.includes(mode)) throw failure('Perfil de cliente inválido.', 'invalid_tenant_mode');
    const status = raw.status ?? previous?.status ?? 'active';
    if (!['active', 'suspended'].includes(status)) throw failure('Status de cliente inválido.', 'invalid_tenant_status');
    const switched = previous && mode !== previous.mode;
    const modules = normalizeModules(raw.modules === undefined ? {} : raw.modules, mode, switched ? undefined : previous?.modules);
    let paymentProviders = providersList(raw.paymentProviders, 'payments', previous?.paymentProviders);
    let pmsProviders = providersList(raw.pmsProviders, 'pms', previous?.pmsProviders);
    if (!modules.checkout) { if (raw.paymentProviders?.length) throw failure('Libere checkout antes de selecionar bancos.', 'module_dependency'); paymentProviders = []; }
    if (!modules.reservas || mode === 'hospedagem' && !modules.propriedades) { if (raw.pmsProviders?.length) throw failure('Libere os módulos de reservas necessários antes de selecionar o sistema.', 'module_dependency'); pmsProviders = []; }
    const incompatible = pmsProviders.filter(id => { const provider = getProvider('pms', id); return provider.verticals?.length && !provider.verticals.includes(mode); });
    if (incompatible.length && raw.pmsProviders !== undefined) throw failure('O sistema de reservas selecionado não atende ao perfil do cliente.', 'provider_vertical_mismatch');
    pmsProviders = pmsProviders.filter(id => !incompatible.includes(id));
    return { name, mode, status, modules, paymentProviders, pmsProviders };
  };
  const salesProof = async tenant => {
    if (tenant.status !== 'active' || !tenant.modules?.checkout || !tenant.paymentProvider || !tenant.paymentSelectionVersion || !tenant.paymentProviders?.includes(tenant.paymentProvider)) return false;
    if (!providerCatalog().payments.some(provider => provider.id === tenant.paymentProvider && provider.released === true)) return false;
    const selected = await repository.getIntegration(tenant.id, 'payments', tenant.paymentProvider);
    const ready = (entry, kind, capabilities, methods) => {
      const adapter = adapterFor(kind, entry.provider), test = entry.lastTest;
      return entry.kind === kind && entry.environment === 'production' && entry.status === 'verified' && test?.credentialVersion === entry.credentialVersion && test?.verified === true && test?.homologated === true && adapter?.salesReady === true && methods.every(method => typeof adapter[method] === 'function') && capabilities.every(capability => test.capabilities?.includes(capability));
    };
    if (!selected || selected.lastTest?.paymentSelectionVersion !== tenant.paymentSelectionVersion || !ready(selected, 'payments', ['pix', 'payment_status'], ['createPayment', 'getPayment'])) return false;
    const integrations = tenant.modules?.reservas ? await repository.listIntegrations(tenant.id) : [];
    if ((tenant.mode === 'hospedagem' || tenant.modules?.reservas) && (!tenant.modules.reservas || tenant.mode === 'hospedagem' && !tenant.modules.propriedades || !integrations.some(entry => tenant.pmsProviders.includes(entry.provider) && ready(entry, 'pms', ['availability', 'quote', 'reservation_create'], ['getAvailability', 'getQuote', 'createReservation'])))) return false;
    return true;
  };
  const onboardingFor = async (tenant, role) => {
    const allowedProviders = providerCatalog().payments.filter(provider => provider.released === true && tenant.paymentProviders?.includes(provider.id));
    const provider = allowedProviders.find(item => item.id === tenant.paymentProvider) || null;
    const stored = provider ? await repository.getIntegration(tenant.id, 'payments', provider.id) : null;
    const integration = stored ? publicIntegration(stored, tenant) : null;
    const configured = Boolean(integration?.configured), requiresRetest = configured && Boolean(integration.requiresRetest);
    const salesReady = await salesProof(tenant);
    const enabled = tenant.status === 'active' && Boolean(tenant.modules?.checkout);
    const metadata = provider?.onboarding || {};
    let status = !enabled ? 'disabled' : !provider ? 'select_provider' : !provider.fields.length ? 'contract_pending' : !configured ? tenant.paymentAccountType === 'new' ? 'account_required' : 'credentials_required' : requiresRetest || !integration.lastTest ? 'pending_test' : integration.status === 'failed' ? 'failed' : salesReady ? tenant.salesEnabled ? 'sales_enabled' : 'sales_ready' : integration.status === 'verified' ? 'connection_verified' : 'pending_test';
    return { provider: tenant.paymentProvider || null, paymentProvider: tenant.paymentProvider || null, accountType: tenant.paymentAccountType || null, status, canConfigure: enabled && role !== 'operator' && Boolean(provider?.fields.length), allowedProviders, steps: tenant.paymentAccountType === 'new' ? metadata.newAccountSteps || [] : metadata.existingAccountSteps || [], signupUrl: metadata.signupUrl || null, accountUrl: metadata.signupUrl || null, credentialGuideUrl: metadata.credentialGuideUrl || null, developerUrl: metadata.developerUrl || null, accountCreationMode: metadata.accountCreationMode || 'external', apiAccountCreation: metadata.apiAccountCreation || 'partner_required', integration, requiresRetest, salesReady, salesEnabled: Boolean(tenant.salesEnabled && salesReady) };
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
      return { user: publicUser(user), tenants: all.filter(Boolean).map(tenant => ({ id: tenant.id, name: tenant.name, mode: tenant.mode, status: tenant.status, modules: tenant.modules, paymentProviders: tenant.paymentProviders, paymentProvider: tenant.paymentProvider || null, paymentAccountType: tenant.paymentAccountType || null, pmsProviders: tenant.pmsProviders, salesEnabled: tenant.salesEnabled, branding: safeTenantBranding(tenant, publicUrl) })), providers: providerCatalog() };
    },
    async listTenants(actor) { const user = await actorFor(actor); requireSuperadmin(user); return (await repository.listTenants()).map(selectTenant); },
    async createTenant(actor, raw) {
      const user = await actorFor(actor); requireSuperadmin(user);
      const tenant = { ...normalizeTenant(raw), id: randomUUID(), paymentProvider: null, paymentAccountType: null, paymentSelectionVersion: null, salesEnabled: false, createdAt: timestamp(now), updatedAt: timestamp(now) };
      await repository.createTenant(tenant); await audit(user, 'tenant.created', tenant.id, { mode: tenant.mode }); return tenant;
    },
    async updateTenant(actor, id, raw) {
      const user = await actorFor(actor); requireSuperadmin(user); assertId(id);
      return lock(id, async () => {
        const before = await repository.getTenant(id); if (!before) throw failure('Cliente não encontrado.', 'tenant_not_found', 404);
        const patch = normalizeTenant(raw, before);
        const changedAccess = JSON.stringify([before.mode, before.status, before.modules, before.paymentProviders, before.pmsProviders]) !== JSON.stringify([patch.mode, patch.status, patch.modules, patch.paymentProviders, patch.pmsProviders]);
        const updated = await repository.updateTenant(id, current => ({ ...current, ...patch, ...(!patch.modules.checkout || !patch.paymentProviders.includes(current.paymentProvider) ? { paymentProvider: null, paymentAccountType: null, paymentSelectionVersion: null } : {}), ...(changedAccess ? { salesEnabled: false } : {}), updatedAt: timestamp(now) }));
        await audit(user, 'tenant.updated', id, { accessChanged: changedAccess }); return selectTenant(updated);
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
      const integrations = (await repository.listIntegrations(id)).map(integration => publicIntegration(integration, tenant));
      const salesReady = await salesProof(tenant);
      return { tenant: { ...selectTenant(tenant), salesEnabled: Boolean(tenant.salesEnabled && salesReady) }, role, integrations: role === 'operator' ? [] : integrations, providers: providerCatalog(), salesReady, paymentOnboarding: role === 'operator' ? null : await onboardingFor(tenant, role) };
    },
    async paymentOnboarding(actor, tenantId) {
      const user = await actorFor(actor), tenant = await tenantFor(user, tenantId, ['admin']);
      return onboardingFor(tenant, requireTenantRole(user, tenant, ['admin']));
    },
    async selectPaymentProvider(actor, tenantId, raw) {
      const user = await actorFor(actor); assertId(tenantId);
      if (!plain(raw) || Object.keys(raw).some(key => !['provider', 'accountType', 'confirmChange'].includes(key)) || !['new', 'existing'].includes(raw.accountType) || raw.confirmChange !== undefined && typeof raw.confirmChange !== 'boolean') throw failure('Escolha um banco e informe se já possui conta.', 'invalid_payment_selection');
      return lock(tenantId, async () => {
        const tenant = await tenantFor(user, tenantId, ['admin']); providerAllowed(tenant, 'payments', raw.provider, { requireSelected: false });
        if (tenant.status !== 'active') throw failure('Este cliente está suspenso.', 'tenant_suspended', 403);
        const selectionVersion = randomUUID();
        const updated = await repository.updateTenant(tenantId, current => {
          requireTenantRole(user, current, ['admin']); providerAllowed(current, 'payments', raw.provider, { requireSelected: false });
          if (current.status !== 'active') throw failure('Este cliente está suspenso.', 'tenant_suspended', 403);
          if (current.paymentProvider && current.paymentProvider !== raw.provider && raw.confirmChange !== true) throw failure('Confirme a troca do banco. As credenciais anteriores serão preservadas e um novo teste será necessário.', 'payment_provider_change_confirmation_required', 409);
          const changed = current.paymentProvider !== raw.provider || current.paymentAccountType !== raw.accountType || !current.paymentSelectionVersion;
          return { ...current, paymentProvider: raw.provider, paymentAccountType: raw.accountType, paymentSelectionVersion: changed ? selectionVersion : current.paymentSelectionVersion, ...(changed ? { salesEnabled: false } : {}), updatedAt: timestamp(now) };
        });
        await audit(user, 'payment.provider_selected', tenantId, { provider: raw.provider, accountType: raw.accountType, changed: tenant.paymentProvider !== updated.paymentProvider || tenant.paymentAccountType !== updated.paymentAccountType });
        return { tenant: selectTenant(updated), paymentOnboarding: await onboardingFor(updated, requireTenantRole(user, updated, ['admin'])) };
      });
    },
    async saveIntegration(actor, tenantId, rawKind, provider, raw) {
      const user = await actorFor(actor), kind = normalizeKind(rawKind); assertId(tenantId);
      return lock(tenantId, async () => {
        const tenant = await tenantFor(user, tenantId, ['admin']); providerAllowed(tenant, kind, provider);
        if (tenant.status !== 'active') throw failure('Este cliente está suspenso.', 'tenant_suspended', 403);
        if (!plain(raw) || Object.keys(raw).some(key => !['environment', 'credentials'].includes(key)) || !['sandbox', 'production'].includes(raw.environment)) throw failure('Selecione ambiente e credenciais válidos.', 'invalid_integration');
        const metadata = getProvider(kind, provider);
        if (metadata.environments && !metadata.environments.includes(raw.environment)) throw failure('Este ambiente ainda não está disponível para o provedor escolhido.', 'invalid_environment', 422);
        const credentials = validateCredentials(metadata, raw.credentials), previous = await repository.getIntegration(tenantId, kind, provider), credentialVersion = randomUUID();
        const integration = { id: previous?.id || randomUUID(), tenantId, kind, provider, environment: raw.environment, credentialVersion, status: 'pending_test', lastTest: null, createdAt: previous?.createdAt || timestamp(now), updatedAt: timestamp(now) };
        integration.sealedCredentials = vault.seal(credentials, contextFor(integration));
        await repository.updateTenant(tenantId, current => ({ ...current, salesEnabled: false, updatedAt: timestamp(now) }));
        await repository.putIntegration(tenantId, kind, provider, integration); checks.delete(`${tenantId}:${kind}:${provider}`);
        await audit(user, 'integration.saved', tenantId, { kind, provider, environment: raw.environment }); return publicIntegration(integration, tenant);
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
        const latestTenant = await repository.getTenant(tenantId);
        if (kind === 'payments' && (latestTenant?.paymentProvider !== provider || latestTenant.paymentSelectionVersion !== tenant.paymentSelectionVersion)) throw failure('O banco escolhido mudou durante a verificação. Faça um novo teste.', 'payment_selection_changed', 409);
        providerAllowed(latestTenant, kind, provider);
        const lastTest = { verified: !issue, homologated: !issue && result?.homologated === true, credentialVersion: current.credentialVersion, ...(kind === 'payments' ? { paymentSelectionVersion: tenant.paymentSelectionVersion } : {}), capabilities: !issue && Array.isArray(result?.capabilities) ? result.capabilities.filter(value => typeof value === 'string' && /^[a-z_]{1,50}$/.test(value)).slice(0, 20) : [], checkedAt: timestamp(now), ...(issue ? { error: issue } : {}) };
        const updated = { ...current, status: issue ? 'failed' : 'verified', lastTest, updatedAt: timestamp(now) };
        if (issue) await repository.updateTenant(tenantId, value => ({ ...value, salesEnabled: false, updatedAt: timestamp(now) }));
        await repository.putIntegration(tenantId, kind, provider, updated); await audit(user, 'integration.tested', tenantId, { kind, provider, status: updated.status }); return publicIntegration(updated, latestTenant);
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
