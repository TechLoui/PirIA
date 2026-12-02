import test from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { createNagabotService } from '../src/nagabot/service.js';
import { createVault } from '../src/nagabot/vault.js';

const clone = value => value == null ? value : structuredClone(value);
async function fixture({ adapters = {}, clock } = {}) {
  const data = { tenants: new Map(), users: new Map(), integrations: new Map(), audit: [] };
  const key = (tid, kind, provider) => `${tid}:${kind}:${provider}`;
  const repository = {
    async getTenant(id) { return clone(data.tenants.get(id)); }, async listTenants() { return [...data.tenants.values()].map(clone); },
    async createTenant(value) { assert.ok(!data.tenants.has(value.id)); data.tenants.set(value.id, clone(value)); return clone(value); },
    async updateTenant(id, fn) { const value = await fn(clone(data.tenants.get(id))); data.tenants.set(id, clone(value)); return clone(value); },
    async getUser(id) { return clone(data.users.get(id)); }, async listUsers() { return [...data.users.values()].map(clone); }, async putUser(id, value) { data.users.set(id, clone(value)); },
    async getIntegration(tid, kind, provider) { return clone(data.integrations.get(key(tid, kind, provider))); },
    async putIntegration(tid, kind, provider, value) { data.integrations.set(key(tid, kind, provider), clone(value)); },
    async listIntegrations(tid) { return [...data.integrations.values()].filter(value => value.tenantId === tid).map(clone); },
    async appendAudit(value) { data.audit.push(clone(value)); },
  };
  const vault = createVault({ masterKey: randomBytes(32) }), service = createNagabotService({ repository, vault, adapters, ...(clock ? { now: clock } : {}) });
  await service.bootstrap({ uid: 'root', email: 'root@example.test' });
  const a = await service.createTenant('root', { name: 'Cliente A' }), b = await service.createTenant('root', { name: 'Cliente B' });
  await service.putUser('root', 'admin-a', { email: 'a@example.test', memberships: { [a.id]: 'admin' } });
  await service.putUser('root', 'operator-a', { email: 'operator@example.test', memberships: { [a.id]: 'operator' } });
  return { data, repository, service, vault, a, b };
}
const releasePayments = async (service, id) => { await service.updateTenant('root', id, { modules: { checkout: true }, paymentProviders: ['asaas'] }); return service.selectPaymentProvider('admin-a', id, { provider: 'asaas', accountType: 'existing' }); };
const saveAsaas = (service, id, apiKey = 'dummy-key', environment = 'production') => service.saveIntegration('admin-a', id, 'payments', 'asaas', { environment, credentials: { apiKey } });

test('perfil atendimento começa sem hospedagem, checkout ou credenciais do Zanotto', async () => {
  const { service, a } = await fixture();
  assert.equal(a.mode, 'atendimento'); assert.equal(a.modules.propriedades, false); assert.equal(a.modules.reservas, false); assert.equal(a.modules.checkout, false);
  assert.deepEqual(a.paymentProviders, []); assert.deepEqual(a.pmsProviders, []); assert.equal(a.salesEnabled, false);
  const state = await service.tenantState('admin-a', a.id);
  assert.deepEqual(state.integrations, []); assert.equal(state.salesReady, false);
  assert.ok(!JSON.stringify(state).includes('casa-elizabeth'));
  await assert.rejects(() => saveAsaas(service, a.id), { code: 'provider_not_allowed' });
});

test('usuários não atravessam organizações nem forjam concessões administrativas', async () => {
  const { service, a, b } = await fixture();
  await assert.rejects(() => service.tenantState('admin-a', b.id), { code: 'tenant_access_denied' });
  await assert.rejects(() => service.listTenants({ uid: 'admin-a', platformRole: 'superadmin' }), { code: 'superadmin_required' });
  await assert.rejects(() => service.updateTenant('admin-a', a.id, { modules: { checkout: true } }), { code: 'superadmin_required' });
  await assert.rejects(() => service.putUser('admin-a', 'promoted', { email: 'p@example.test', platformRole: 'superadmin' }), { code: 'superadmin_required' });
  assert.deepEqual((await service.session('admin-a')).tenants.map(value => value.id), [a.id]);
  await service.putUser('root', 'admin-a', { memberships: {} });
  await assert.rejects(() => service.tenantState('admin-a', a.id), { code: 'tenant_access_denied' });
});

test('atendente não configura segredos e cliente suspenso perde operações novas', async () => {
  const { service, a } = await fixture(); await releasePayments(service, a.id);
  await assert.rejects(() => service.saveIntegration('operator-a', a.id, 'payments', 'asaas', { environment: 'sandbox', credentials: { apiKey: 'dummy' } }), { code: 'tenant_access_denied' });
  await service.updateTenant('root', a.id, { status: 'suspended' });
  await assert.rejects(() => service.tenantState('admin-a', a.id), { code: 'tenant_suspended' });
  await assert.rejects(() => service.saveIntegration('root', a.id, 'payments', 'asaas', { environment: 'sandbox', credentials: { apiKey: 'dummy' } }), { code: 'tenant_suspended' });
});

test('cofre guarda segredo cifrado e diagnósticos não expõem credenciais ou respostas brutas', async () => {
  const secret = 'private-dummy-key-must-not-leak';
  const { service, repository, vault, data, a } = await fixture({ adapters: { payments: { asaas: { async test({ credentials }) { assert.equal(credentials.apiKey, secret); throw Object.assign(Error(`raw provider error ${secret}`), { code: secret }); } } } } });
  await releasePayments(service, a.id); const saved = await saveAsaas(service, a.id, secret);
  assert.ok(!JSON.stringify(saved).includes(secret)); assert.equal(saved.status, 'pending_test');
  const stored = await repository.getIntegration(a.id, 'payments', 'asaas'); assert.ok(stored.sealedCredentials); assert.ok(!JSON.stringify(stored).includes(secret));
  assert.deepEqual(vault.open(stored.sealedCredentials, { tenantId: a.id, kind: 'payments', provider: 'asaas', environment: 'production', version: stored.credentialVersion }), { apiKey: secret });
  const checked = await service.testIntegration('admin-a', a.id, 'payments', 'asaas'); assert.equal(checked.status, 'failed');
  const state = await service.tenantState('admin-a', a.id);
  assert.ok(!JSON.stringify({ checked, state, audit: data.audit }).includes(secret)); assert.ok(!JSON.stringify(state).includes('ciphertext'));
});

test('uma chave válida não libera vendas sem implementação de checkout e confirmação', async () => {
  const { service, a } = await fixture({ adapters: { payments: { asaas: { async test() { return { verified: true, capabilities: ['authenticate'] }; }, salesReady: false } } } });
  await releasePayments(service, a.id); await saveAsaas(service, a.id);
  const checked = await service.testIntegration('admin-a', a.id, 'payments', 'asaas'); assert.equal(checked.status, 'verified'); assert.equal(checked.lastTest.homologated, false);
  await assert.rejects(() => service.enableSales('admin-a', a.id), { code: 'sales_not_ready' });
  assert.equal((await service.tenantState('admin-a', a.id)).tenant.salesEnabled, false);
});

test('provedor ausente e documentação pendente permanecem indisponíveis, sem sucesso simulado', async () => {
  const { service, a } = await fixture(); await releasePayments(service, a.id); await saveAsaas(service, a.id);
  const checked = await service.testIntegration('admin-a', a.id, 'payments', 'asaas'); assert.equal(checked.status, 'failed'); assert.equal(checked.lastTest.error.code, 'adapter_not_implemented');
  await assert.rejects(() => service.enableSales('admin-a', a.id), { code: 'sales_not_ready' });
  await assert.rejects(() => service.updateTenant('root', a.id, { paymentProviders: ['ipag'] }), { code: 'provider_not_released' });
});

test('credencial alterada invalida teste, vendas e confirmação de versão anterior', async () => {
  const adapter = { salesReady: true, async test() { return { verified: true, homologated: true, capabilities: ['pix', 'payment_status'] }; }, createPayment() {}, getPayment() {} };
  const { service, a } = await fixture({ adapters: { payments: { asaas: adapter } } });
  await releasePayments(service, a.id); const first = await saveAsaas(service, a.id); await service.testIntegration('admin-a', a.id, 'payments', 'asaas');
  assert.equal((await service.enableSales('admin-a', a.id)).salesEnabled, true);
  const next = await saveAsaas(service, a.id, 'new-dummy-key'); assert.notEqual(next.credentialVersion, first.credentialVersion); assert.equal(next.lastTest, null); assert.equal(next.status, 'pending_test');
  await assert.rejects(() => service.enableSales('admin-a', a.id), { code: 'sales_not_ready' });
  assert.equal((await service.tenantState('admin-a', a.id)).tenant.salesEnabled, false);
});

test('sandbox e hospedagem sem PMS completo nunca habilitam vendas', async () => {
  const adapter = { salesReady: true, async test() { return { verified: true, homologated: true, capabilities: ['pix', 'payment_status'] }; }, createPayment() {}, getPayment() {} };
  const { service, a } = await fixture({ adapters: { payments: { asaas: adapter } } });
  await releasePayments(service, a.id); await saveAsaas(service, a.id, 'dummy', 'sandbox'); await service.testIntegration('admin-a', a.id, 'payments', 'asaas');
  await assert.rejects(() => service.enableSales('admin-a', a.id), { code: 'sales_not_ready' });
  await service.updateTenant('root', a.id, { mode: 'hospedagem', modules: { checkout: true }, paymentProviders: ['asaas'], pmsProviders: ['artax'] });
  await saveAsaas(service, a.id); await service.testIntegration('admin-a', a.id, 'payments', 'asaas');
  await assert.rejects(() => service.enableSales('admin-a', a.id), { code: 'sales_not_ready' });
});

test('mudança de versão durante teste e retorno tardio não verificam a credencial nova', async () => {
  let repositoryRef;
  const adapter = { async test({ tenantId, kind, provider }) { const current = await repositoryRef.getIntegration(tenantId, kind, provider); await repositoryRef.putIntegration(tenantId, kind, provider, { ...current, credentialVersion: 'changed-outside-test', status: 'pending_test' }); return { verified: true, homologated: true, capabilities: ['pix', 'payment_status'] }; } };
  const { service, repository, a } = await fixture({ adapters: { payments: { asaas: adapter } } }); repositoryRef = repository;
  await releasePayments(service, a.id); await saveAsaas(service, a.id);
  await assert.rejects(() => service.testIntegration('admin-a', a.id, 'payments', 'asaas'), { code: 'integration_version_changed' });
  assert.equal((await repository.getIntegration(a.id, 'payments', 'asaas')).status, 'pending_test');
});

test('retirar módulo remove provedores permitidos e nenhum cliente promove superadmin no formulário', async () => {
  const { service, a } = await fixture(); await releasePayments(service, a.id);
  const updated = await service.updateTenant('root', a.id, { modules: { checkout: false } }); assert.deepEqual(updated.paymentProviders, []); assert.equal(updated.salesEnabled, false);
  await assert.rejects(() => service.putUser('root', 'admin-a', { platformRole: 'superadmin' }), { code: 'invalid_user' });
  await assert.rejects(() => service.putUser('root', 'root', { status: 'suspended' }), { code: 'superadmin_protected' });
});

const releaseChoices = (service, id) => service.updateTenant('root', id, { modules: { checkout: true }, paymentProviders: ['asaas', 'itau'] });
const itauCredentials = { clientId: 'dummy-client-id', clientSecret: 'dummy-client-secret', pixKey: 'dummy-pix-key', certificatePem: 'dummy-certificate', privateKeyPem: 'dummy-private-key' };

test('permissão para vários bancos mantém somente um escolhido explicitamente, sem auto-seleção', async () => {
  const { service, a } = await fixture();
  const released = await releaseChoices(service, a.id);
  assert.deepEqual(released.paymentProviders, ['asaas', 'itau']); assert.equal(released.paymentProvider, null);
  const before = await service.paymentOnboarding('admin-a', a.id); assert.equal(before.status, 'select_provider'); assert.equal(before.provider, null);
  await assert.rejects(() => saveAsaas(service, a.id), { code: 'payment_provider_required' });
  await assert.rejects(() => service.testIntegration('admin-a', a.id, 'payments', 'asaas'), { code: 'payment_provider_required' });
  const selected = await service.selectPaymentProvider('admin-a', a.id, { provider: 'asaas', accountType: 'existing' });
  assert.equal(selected.tenant.paymentProvider, 'asaas'); assert.deepEqual(selected.tenant.paymentProviders, ['asaas', 'itau']); assert.equal(selected.paymentOnboarding.status, 'credentials_required');
  await assert.rejects(() => service.saveIntegration('admin-a', a.id, 'payments', 'itau', { environment: 'production', credentials: itauCredentials }), { code: 'provider_not_selected' });
  await assert.rejects(() => service.testIntegration('admin-a', a.id, 'payments', 'itau'), { code: 'provider_not_selected' });
  const state = await service.tenantState('admin-a', a.id); assert.equal(state.paymentOnboarding.provider, 'asaas'); assert.equal(state.tenant.paymentProvider, 'asaas');
  assert.ok((await service.session('admin-a')).providers.payments.some(provider => provider.id === 'asaas'));
});

test('operador e usuário de outro cliente não selecionam banco ou leem o onboarding de integração', async () => {
  const { service, a, b } = await fixture(); await releaseChoices(service, a.id); await releaseChoices(service, b.id);
  await assert.rejects(() => service.selectPaymentProvider('operator-a', a.id, { provider: 'asaas', accountType: 'existing' }), { code: 'tenant_access_denied' });
  await assert.rejects(() => service.paymentOnboarding('operator-a', a.id), { code: 'tenant_access_denied' });
  await assert.rejects(() => service.selectPaymentProvider('admin-a', b.id, { provider: 'asaas', accountType: 'existing' }), { code: 'tenant_access_denied' });
  await assert.rejects(() => service.paymentOnboarding('admin-a', b.id), { code: 'tenant_access_denied' });
  await assert.rejects(() => service.updateTenant('root', a.id, { paymentProvider: 'asaas' }), { code: 'invalid_tenant' });
  assert.equal((await service.tenantState('operator-a', a.id)).paymentOnboarding, null);
});

test('nova conta orienta ao cadastro oficial sem criar conta financeira e permite vincular depois', async () => {
  let externalCalls = 0;
  const { service, a } = await fixture({ adapters: { payments: { asaas: { async test() { externalCalls++; return { verified: true, capabilities: ['authenticate'], homologated: false }; } } } } });
  await releaseChoices(service, a.id);
  const selected = await service.selectPaymentProvider('admin-a', a.id, { provider: 'asaas', accountType: 'new' });
  assert.equal(externalCalls, 0); assert.equal(selected.paymentOnboarding.accountCreationMode, 'external'); assert.equal(selected.paymentOnboarding.apiAccountCreation, 'partner_required');
  assert.equal(selected.paymentOnboarding.accountType, 'new'); assert.equal(selected.paymentOnboarding.status, 'account_required');
  assert.ok(selected.paymentOnboarding.signupUrl.startsWith('https://www.asaas.com/')); assert.ok(selected.paymentOnboarding.steps.length > 0); assert.equal(selected.tenant.salesEnabled, false);
  await saveAsaas(service, a.id); assert.equal(externalCalls, 0);
  const checked = await service.testIntegration('admin-a', a.id, 'payments', 'asaas'); assert.equal(externalCalls, 1); assert.equal(checked.status, 'verified');
  assert.equal((await service.paymentOnboarding('admin-a', a.id)).status, 'connection_verified');
  await assert.rejects(() => service.enableSales('admin-a', a.id), { code: 'sales_not_ready' });
});

test('trocar banco exige confirmação, preserva credencial histórica e exige novo teste ao voltar', async () => {
  let tick = Date.now();
  const adapter = { salesReady: true, async test() { return { verified: true, homologated: true, capabilities: ['pix', 'payment_status'] }; }, createPayment() {}, getPayment() {} };
  const { service, repository, a } = await fixture({ adapters: { payments: { asaas: adapter } }, clock: () => tick });
  await releaseChoices(service, a.id); await service.selectPaymentProvider('admin-a', a.id, { provider: 'asaas', accountType: 'existing' });
  await saveAsaas(service, a.id, 'historical-dummy-key'); await service.testIntegration('admin-a', a.id, 'payments', 'asaas');
  const original = await repository.getIntegration(a.id, 'payments', 'asaas');
  assert.equal((await service.enableSales('admin-a', a.id)).salesEnabled, true);
  await assert.rejects(() => service.selectPaymentProvider('admin-a', a.id, { provider: 'itau', accountType: 'existing' }), { code: 'payment_provider_change_confirmation_required' });
  assert.equal((await repository.getTenant(a.id)).paymentProvider, 'asaas');
  const changed = await service.selectPaymentProvider('admin-a', a.id, { provider: 'itau', accountType: 'existing', confirmChange: true });
  assert.equal(changed.tenant.paymentProvider, 'itau'); assert.equal(changed.tenant.salesEnabled, false);
  assert.deepEqual(await repository.getIntegration(a.id, 'payments', 'asaas'), original);
  await assert.rejects(() => service.enableSales('admin-a', a.id), { code: 'sales_not_ready' });
  const returned = await service.selectPaymentProvider('admin-a', a.id, { provider: 'asaas', accountType: 'existing', confirmChange: true });
  assert.equal(returned.paymentOnboarding.status, 'pending_test'); assert.equal(returned.paymentOnboarding.requiresRetest, true);
  assert.equal(returned.paymentOnboarding.integration.status, 'pending_test');
  await assert.rejects(() => service.enableSales('admin-a', a.id), { code: 'sales_not_ready' });
  assert.deepEqual((await repository.getIntegration(a.id, 'payments', 'asaas')).sealedCredentials, original.sealedCredentials);
  tick += 61000; await service.testIntegration('admin-a', a.id, 'payments', 'asaas');
  assert.equal((await service.enableSales('admin-a', a.id)).salesEnabled, true);
});

test('revogar o banco escolhido limpa a seleção e adicionar permissão não restaura teste ou vendas', async () => {
  const { service, repository, a } = await fixture(); await releaseChoices(service, a.id);
  await service.selectPaymentProvider('admin-a', a.id, { provider: 'asaas', accountType: 'existing' }); await saveAsaas(service, a.id);
  const old = await repository.getIntegration(a.id, 'payments', 'asaas');
  const updated = await service.updateTenant('root', a.id, { paymentProviders: ['itau'] });
  assert.equal(updated.paymentProvider, null); assert.equal(updated.paymentSelectionVersion, null); assert.equal(updated.salesEnabled, false);
  assert.deepEqual(await repository.getIntegration(a.id, 'payments', 'asaas'), old);
  await service.updateTenant('root', a.id, { paymentProviders: ['asaas', 'itau'] });
  await assert.rejects(() => service.testIntegration('admin-a', a.id, 'payments', 'asaas'), { code: 'payment_provider_required' });
  await assert.rejects(() => service.enableSales('admin-a', a.id), { code: 'sales_not_ready' });
});

test('ambiente sem contrato e provedor não liberado são recusados antes de gravar credenciais', async () => {
  const { service, repository, data, a } = await fixture(); await releaseChoices(service, a.id);
  await service.selectPaymentProvider('admin-a', a.id, { provider: 'itau', accountType: 'existing' });
  await assert.rejects(() => service.saveIntegration('admin-a', a.id, 'payments', 'itau', { environment: 'sandbox', credentials: itauCredentials }), { code: 'invalid_environment' });
  assert.equal(await repository.getIntegration(a.id, 'payments', 'itau'), undefined);
  data.tenants.get(a.id).paymentProviders.push('ipag');
  await assert.rejects(() => service.selectPaymentProvider('admin-a', a.id, { provider: 'ipag', accountType: 'existing', confirmChange: true }), { code: 'provider_not_released' });
  assert.equal((await service.paymentOnboarding('admin-a', a.id)).allowedProviders.some(provider => provider.id === 'ipag'), false);
});

test('resultado atrasado do teste não valida seleção de banco alterada fora da requisição', async () => {
  let repositoryRef;
  const adapter = { async test({ tenantId }) { await repositoryRef.updateTenant(tenantId, tenant => ({ ...tenant, paymentProvider: 'itau', paymentSelectionVersion: 'changed-selection' })); return { verified: true, homologated: true, capabilities: ['pix', 'payment_status'] }; } };
  const { service, repository, a } = await fixture({ adapters: { payments: { asaas: adapter } } }); repositoryRef = repository;
  await releaseChoices(service, a.id); await service.selectPaymentProvider('admin-a', a.id, { provider: 'asaas', accountType: 'existing' }); await saveAsaas(service, a.id);
  await assert.rejects(() => service.testIntegration('admin-a', a.id, 'payments', 'asaas'), { code: 'payment_selection_changed' });
  assert.equal((await repository.getIntegration(a.id, 'payments', 'asaas')).lastTest, null);
});
