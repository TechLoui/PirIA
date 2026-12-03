import { randomUUID } from 'node:crypto';
import { assertId, failure, requireSuperadmin, resolveActor } from './policy.js';

const keys = ['planName', 'amountCents', 'currency', 'interval', 'environment', 'externalSubscriptionId', 'externalCustomerId', 'externalPlanId'];
const plain = value => value && typeof value === 'object' && !Array.isArray(value);
const externalId = value => {
  if (value === undefined || value === null || value === '') return '';
  if (typeof value !== 'string' || !/^[1-9]\d{0,19}$/.test(value)) throw failure('Informe IDs numéricos válidos do iPag.', 'invalid_billing_id');
  return value;
};
const safeErrors = Object.freeze({
  IPAG_BILLING_NOT_CONFIGURED: 'Configure a conta iPag da plataforma antes de sincronizar.',
  IPAG_BILLING_AUTH_FAILED: 'O iPag não autorizou a consulta da assinatura.',
  IPAG_BILLING_NOT_FOUND: 'Assinatura não localizada na conta iPag da plataforma.',
  IPAG_BILLING_RATE_LIMITED: 'O limite de consultas iPag foi atingido. Aguarde antes de sincronizar.',
  IPAG_BILLING_TIMEOUT: 'O iPag demorou para responder. Tente novamente.',
  IPAG_BILLING_INVALID_RESPONSE: 'O iPag retornou dados inválidos para esta assinatura.',
  billing_customer_mismatch: 'O cliente da assinatura iPag difere do cliente externo vinculado.',
});
const publicSubscription = (value, tenantId, environment = 'sandbox') => {
  const defaults = { tenantId, provider: 'ipag', planName: '', amountCents: 0, currency: 'BRL', interval: 'monthly', environment,
    externalSubscriptionId: '', externalCustomerId: '', externalPlanId: '', status: 'not_configured', paymentConfirmed: false,
    paymentUrl: '', nextDueDate: '', lastInvoice: null, lastSync: null, createdAt: null, updatedAt: null };
  return Object.fromEntries(Object.entries(defaults).map(([key, fallback]) => [key, structuredClone(value?.[key] ?? fallback)]));
};

/** Monthly fees paid by PirIA clients; independent of every guest checkout. */
export function createPlatformBillingService({ repository, adapter, now = Date.now, cooldownMs = 60000 } = {}) {
  if (!repository?.getPlatformSubscription || !repository?.updatePlatformSubscription) throw new Error('Repositório de mensalidades indisponível.');
  if (!Number.isInteger(cooldownMs) || cooldownMs < 1) throw new Error('Intervalo de sincronização inválido.');
  const admin = async actor => { const user = await resolveActor(repository, actor); requireSuperadmin(user); return user; };
  const tenantFor = async id => { assertId(id, 'Cliente'); const tenant = await repository.getTenant(id); if (!tenant) throw failure('Cliente não encontrado.', 'tenant_not_found', 404); return tenant; };
  const provider = () => ({ id: 'ipag', configured: adapter?.configured === true, environment: adapter?.environment || 'sandbox', remoteCreationAvailable: false,
    establishmentOnboardingAvailable: false, splitPaymentsAvailable: false, automaticReconciliationAvailable: false,
    invoiceHistoryAvailable: typeof repository.upsertPlatformBillingEvent === 'function' && typeof repository.listPlatformBillingEvents === 'function',
    hostedCheckoutSupported: true, setupMode: 'external_ipag', documentationUrl: 'https://developers.ipag.com.br/pt-br/billing/guide',
    setupSteps: ['Cadastre o plano mensal e o cliente na conta iPag da PirIA.', 'Crie a assinatura e use o checkout hospedado retornado pelo iPag para adesão do cliente.', 'Vincule os IDs da assinatura e do cliente à empresa na PirIA e sincronize para conferir os dados.'] });
  const audit = (user, action, tenantId) => repository.appendAudit({ action, actorUid: user.uid || user.id, tenantId, createdAt: new Date(now()).toISOString() });
  return {
    async listAdmin(actor) {
      await admin(actor);
      const [tenants, saved] = await Promise.all([repository.listTenants(), repository.listPlatformSubscriptions()]);
      const byTenant = new Map(saved.map(value => [value.tenantId, value]));
      const subscriptions = tenants.map(tenant => ({ ...publicSubscription(byTenant.get(tenant.id), tenant.id, provider().environment), tenantName: tenant.name, tenantStatus: tenant.status }));
      return { subscriptions, provider: provider(), summary: {
        total: subscriptions.length, configured: subscriptions.filter(value => value.externalSubscriptionId).length,
        pending: subscriptions.filter(value => ['not_configured', 'pending', 'requires_review'].includes(value.status) || value.environment === 'sandbox').length,
        paid: subscriptions.filter(value => value.paymentConfirmed === true).length,
        overdue: subscriptions.filter(value => value.status === 'overdue' && value.environment === 'production').length,
        monthlyAmountCents: subscriptions.filter(value => value.tenantStatus === 'active').reduce((sum, value) => sum + value.amountCents, 0),
      } };
    },
    async getTenant(actor, tenantId) {
      const user = await resolveActor(repository, actor), tenant = await tenantFor(tenantId);
      // A suspended customer's administrator can still inspect their own bill.
      if (user.platformRole !== 'superadmin' && user.memberships?.[tenant.id] !== 'admin') throw failure('Acesso não autorizado a este cliente.', 'tenant_access_denied', 403);
      return publicSubscription(await repository.getPlatformSubscription(tenantId), tenantId, provider().environment);
    },
    async saveSubscriptionAdmin(actor, tenantId, raw) {
      const user = await admin(actor); await tenantFor(tenantId);
      if (!plain(raw) || Object.keys(raw).some(key => !keys.includes(key))) throw failure('Informe somente o plano e o vínculo iPag da mensalidade.', 'invalid_billing');
      if (typeof raw.planName !== 'string' || raw.planName.trim().length < 2 || raw.planName.trim().length > 120 || /[\x00-\x1f]/.test(raw.planName)) throw failure('Informe o nome do plano.', 'invalid_billing_plan');
      if (!Number.isSafeInteger(raw.amountCents) || raw.amountCents < 0 || raw.amountCents > 100_000_000) throw failure('Informe o valor mensal em centavos.', 'invalid_billing_amount');
      if (raw.currency !== undefined && raw.currency !== 'BRL' || raw.interval !== undefined && raw.interval !== 'monthly' || !['sandbox', 'production'].includes(raw.environment)) throw failure('A mensalidade usa BRL, intervalo mensal e ambiente válido.', 'invalid_billing_interval');
      const externalSubscriptionId = externalId(raw.externalSubscriptionId), externalCustomerId = externalId(raw.externalCustomerId), externalPlanId = externalId(raw.externalPlanId);
      if (externalSubscriptionId && !externalCustomerId) throw failure('Vincule também o cliente iPag da assinatura para conferir a identidade.', 'billing_customer_required');
      const at = new Date(now()).toISOString();
      const record = await repository.updatePlatformSubscription(tenantId, previous => ({ tenantId, provider: 'ipag', planName: raw.planName.trim(), amountCents: raw.amountCents, currency: 'BRL', interval: 'monthly', environment: raw.environment,
        externalSubscriptionId, externalCustomerId, externalPlanId, status: externalSubscriptionId ? 'pending' : 'not_configured', paymentConfirmed: false,
        paymentUrl: '', nextDueDate: '', lastInvoice: null, lastSync: null, configVersion: randomUUID(), syncToken: null,
        lastSyncAttemptAt: previous?.lastSyncAttemptAt || null, createdAt: previous?.createdAt || at, updatedAt: at, updatedBy: user.uid || user.id }));
      await audit(user, 'platform_billing.configured', tenantId);
      return publicSubscription(record, tenantId, provider().environment);
    },
    async syncAdmin(actor, tenantId) {
      const user = await admin(actor); await tenantFor(tenantId);
      if (adapter?.configured !== true || typeof adapter?.getSubscription !== 'function') throw failure(safeErrors.IPAG_BILLING_NOT_CONFIGURED, 'IPAG_BILLING_NOT_CONFIGURED', 503);
      const token = randomUUID(), at = new Date(now()).toISOString();
      const claimed = await repository.updatePlatformSubscription(tenantId, current => {
        if (!current?.externalSubscriptionId || !current.externalCustomerId) throw failure('Vincule a assinatura e o cliente iPag antes de sincronizar.', 'billing_subscription_required', 409);
        if (current.environment !== adapter.environment) throw failure('O ambiente da assinatura difere do iPag configurado na plataforma.', 'billing_environment_mismatch', 409);
        const elapsed = current.lastSyncAttemptAt ? now() - Date.parse(current.lastSyncAttemptAt) : Infinity;
        if (current.syncToken && elapsed < Math.max(cooldownMs, 60000)) throw failure('A sincronização desta mensalidade está em andamento.', 'billing_sync_in_progress', 409);
        if (elapsed < cooldownMs) throw failure('Aguarde um minuto antes de consultar esta mensalidade novamente.', 'billing_sync_cooldown', 429);
        return { ...current, syncToken: token, lastSyncAttemptAt: at };
      });
      let remote, error, failed = false;
      try {
        remote = await adapter.getSubscription({ subscriptionId: claimed.externalSubscriptionId });
        if (remote.externalSubscriptionId !== claimed.externalSubscriptionId || remote.externalCustomerId !== claimed.externalCustomerId) throw failure(safeErrors.billing_customer_mismatch, 'billing_customer_mismatch', 409);
      } catch (caught) { error = caught; failed = true; }
      const saved = await repository.updatePlatformSubscription(tenantId, current => {
        if (!current || current.configVersion !== claimed.configVersion || current.syncToken !== token) throw failure('A configuração mudou durante a consulta. Sincronize novamente.', 'billing_configuration_changed', 409);
        const base = { ...current, syncToken: null, updatedAt: new Date(now()).toISOString() };
        if (failed) {
          const code = Object.hasOwn(safeErrors, error?.code) ? error.code : 'IPAG_BILLING_CONNECTION_FAILED';
          return { ...base, ...(code === 'billing_customer_mismatch' ? { status: 'requires_review', paymentConfirmed: false, paymentUrl: '', lastInvoice: null, nextDueDate: '' } : {}), lastSync: { at, status: 'failed', code, message: safeErrors[code] || 'Não foi possível consultar a assinatura no iPag.' } };
        }
        const mismatch = !remote.monthly || remote.amountCents !== current.amountCents || current.externalPlanId && remote.externalPlanId !== current.externalPlanId;
        return { ...base, status: mismatch ? 'requires_review' : remote.status, paymentConfirmed: !mismatch && current.environment === 'production' && remote.status === 'paid',
          paymentUrl: mismatch ? '' : remote.paymentUrl, nextDueDate: remote.nextDueDate, lastInvoice: remote.lastInvoice,
          lastSync: { at, status: 'success', ...(mismatch ? { code: 'billing_plan_mismatch', message: 'Confira valor, periodicidade e plano da assinatura iPag.' } : {}) } };
      });
      if (!failed && saved.lastSync?.status === 'success' && remote.lastInvoice && typeof repository.upsertPlatformBillingEvent === 'function') {
        await repository.upsertPlatformBillingEvent({ tenantId, provider: 'ipag', environment: saved.environment,
          externalSubscriptionId: saved.externalSubscriptionId, externalCustomerId: saved.externalCustomerId, externalPlanId: remote.externalPlanId || '',
          source: 'subscription_sync', configMatched: saved.lastSync.code !== 'billing_plan_mismatch' && saved.status !== 'requires_review',
          invoice: { ...remote.lastInvoice, currency: 'BRL' }, observedAt: at });
      }
      await audit(user, 'platform_billing.synced', tenantId);
      return publicSubscription(saved, tenantId, provider().environment);
    },
  };
}
