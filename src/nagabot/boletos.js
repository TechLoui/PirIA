import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { assertId, failure, requireSuperadmin, resolveActor } from './policy.js';
import { platformBoletoProfileHash } from './repository.js';

const plain = value => value && typeof value === 'object' && !Array.isArray(value) && Object.getPrototypeOf(value) === Object.prototype;
const hash = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const date = value => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value;
const invalid = () => failure('Confira competência, valor, vencimento e descrição do boleto.', 'invalid_boleto_preview');
const incomplete = () => failure('Complete o CRM com nome de até 80 caracteres, CPF/CNPJ, e-mail de até 80 caracteres, telefone e endereço de cobrança compatível com o iPag (rua até 100, número até 10, cidade até 80 e complemento até 50 caracteres).', 'boleto_customer_incomplete');
const stale = () => failure('O cadastro ou a configuração foi alterado. Gere uma nova prévia.', 'boleto_preview_changed');
const unavailable = () => failure('Persistência de boletos indisponível. Confira o histórico antes de tentar novamente.', 'boleto_storage_unavailable', 503);
const uncertain = () => failure('A emissão precisa de conferência manual no iPag. Não emita novamente esta competência.', 'boleto_reconciliation_required');
const context = value => ({ tenantId: value.tenantId, kind: 'payments', provider: 'crm-boleto', environment: value.environment, version: value.customerVersion });
const todayInSaoPaulo = at => {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date(at)).map(part => [part.type, part.value]));
  return `${parts.year}-${parts.month}-${parts.day}`;
};
function input(raw, at) {
  if (!plain(raw) || Object.keys(raw).some(key => !['period', 'amountCents', 'dueDate', 'description'].includes(key)) || !/^20\d{2}-(?:0[1-9]|1[0-2])$/.test(raw.period) || !Number.isSafeInteger(raw.amountCents) || raw.amountCents < 1 || raw.amountCents > 100_000_000 || !date(raw.dueDate) || typeof raw.description !== 'string' || !raw.description.trim() || raw.description.trim().length > 160 || /[\x00-\x1f\x7f]/.test(raw.description)) throw invalid();
  const today = todayInSaoPaulo(at), last = new Date(Date.parse(today) + 180 * 86400000).toISOString().slice(0, 10);
  if (raw.dueDate < today || raw.dueDate > last) throw failure('Informe um vencimento entre hoje e os próximos 180 dias, no horário de São Paulo.', 'invalid_boleto_due_date');
  return { period: raw.period, amountCents: raw.amountCents, dueDate: raw.dueDate, description: raw.description.trim() };
}
function validNumericDocument(document, personType) {
  const length = personType === 'pf' ? 11 : personType === 'pj' ? 14 : 0;
  if (typeof document !== 'string' || document.length !== length || !/^\d+$/.test(document) || /^(\d)\1+$/.test(document)) return false;
  const digit = base => {
    const sum = [...base].reduce((total, item, index) => total + Number(item) * (length === 11 ? base.length + 1 - index : (base.length - 1 - index) % 8 + 2), 0), remainder = sum % 11;
    return remainder < 2 ? '0' : String(11 - remainder);
  };
  const base = document.slice(0, -2);
  return document === base + digit(base) + digit(base + digit(base));
}
function customerFromCrm(profile, vault, tenantId) {
  if (!profile?.sealedDocument || typeof profile.documentVersion !== 'string' || !vault?.open) throw incomplete();
  let document;
  try { ({ document } = vault.open(profile.sealedDocument, { tenantId, kind: 'payments', provider: 'crm-document', environment: 'sandbox', version: profile.documentVersion })); }
  catch { throw failure('Não foi possível conferir o documento privado do CRM.', 'boleto_document_unavailable', 503); }
  if (typeof document === 'string' && /[A-Z]/i.test(document)) throw failure('Confirme com o iPag o suporte ao CNPJ alfanumérico antes de emitir.', 'boleto_document_unsupported');
  const text = (value, max, optional = false) => typeof value === 'string' && value.length <= max && (optional || value.trim()) && !/[\x00-\x1f\x7f]/.test(value);
  if (!validNumericDocument(document, profile.personType) || !text(profile.legalName, 80) || !text(profile.email, 80) || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(profile.email) || typeof profile.phone !== 'string') throw incomplete();
  let phone = profile.phone;
  if (/^55\d{10,11}$/.test(phone)) phone = phone.slice(2);
  if (!/^\d{10,11}$/.test(phone)) throw incomplete();
  const address = profile.billingAddress, limits = { street: 100, number: 10, district: 80, city: 80, state: 2, zipcode: 8, complement: 50 };
  if (!plain(address) || Object.keys(address).some(key => !Object.hasOwn(limits, key)) || Object.entries(limits).some(([key, max]) => !text(address[key] ?? (key === 'complement' ? '' : undefined), max, key === 'complement')) || !/^(?:AC|AL|AP|AM|BA|CE|DF|ES|GO|MA|MT|MS|MG|PA|PB|PR|PE|PI|RJ|RN|RS|RO|RR|SC|SP|SE|TO)$/.test(address.state) || !/^\d{8}$/.test(address.zipcode)) throw incomplete();
  return { name: profile.legalName.trim(), document, email: profile.email, phone, address: Object.fromEntries(Object.keys(limits).map(key => [key, address[key] || ''])) };
}
function providerResult(raw, saved) {
  // Repeat the identity checks at the service boundary. A different adapter or
  // malformed transport result must never turn into a successful local charge.
  if (!plain(raw) || raw.provider !== 'ipag' || raw.environment !== saved.environment || raw.reference !== saved.reference || raw.amountCents !== saved.amountCents || raw.dueDate !== saved.dueDate || !['pending', 'requires_review'].includes(raw.status) || typeof raw.externalId !== 'string' || !/^[1-9]\d{0,19}$/.test(raw.externalId)) throw uncertain();
  const result = Object.fromEntries(['externalId', 'paymentUrl', 'digitableLine', 'barcode'].map(key => [key, raw[key] ?? '']));
  if (![result.paymentUrl, result.digitableLine, result.barcode].every(item => typeof item === 'string') || !/^(?:\d{47})?$/.test(result.digitableLine) || !/^(?:\d{44})?$/.test(result.barcode)) throw uncertain();
  if (result.paymentUrl) {
    let url; try { url = new URL(result.paymentUrl); } catch { throw uncertain(); }
    const origin = saved.environment === 'production' ? 'https://api.ipag.com.br' : 'https://sandbox.ipag.com.br', params = [...url.searchParams.entries()];
    if (result.paymentUrl.length > 2048 || url.origin !== origin || url.username || url.password || url.hash || url.pathname !== '/boleto' || params.length !== 1 || params[0][0] !== 't' || !/^[A-Za-z0-9_-]{16,128}$/.test(params[0][1])) throw uncertain();
  }
  return { status: raw.status, result };
}
const publicBoleto = value => ({
  ...Object.fromEntries(['id', 'tenantId', 'tenantName', 'provider', 'environment', 'period', 'amountCents', 'dueDate', 'description', 'reference', 'documentMasked', 'status', 'expiresAt', 'createdAt', 'updatedAt', 'lastErrorCode'].map(key => [key, value[key]])),
  externalId: value.result?.externalId || '', paymentUrl: value.result?.paymentUrl || '', digitableLine: value.result?.digitableLine || '', barcode: value.result?.barcode || '', paymentConfirmed: value.reconciliation?.paymentConfirmed === true,
  reconciliation: value.reconciliation ? Object.fromEntries(['at', 'source', 'statusCode', 'capturedAmountCents', 'paymentConfirmed', 'providerUpdatedAt', 'firstPaymentConfirmedAt'].map(key => [key, value.reconciliation[key] ?? ''])) : null,
});

/** Manual monthly charge workflow. Drafts and status reads perform no financial I/O. */
export function createPlatformBoletoService({ repository, vault, adapter, reconciliation, now = Date.now, previewTtlMs = 15 * 60_000 } = {}) {
  if (!Number.isInteger(previewTtlMs) || previewTtlMs < 1 || previewTtlMs > 15 * 60_000) throw new Error('Validade da prévia inválida.');
  const admin = async actor => { const user = await resolveActor(repository, actor); requireSuperadmin(user); return user; };
  const storage = () => { if (!['getPlatformBoleto', 'listPlatformBoletos', 'createPlatformBoleto', 'reservePlatformBoleto', 'finishPlatformBoleto', 'getTenantCrm'].every(key => typeof repository?.[key] === 'function')) throw unavailable(); };
  const tenantFor = async id => { assertId(id, 'Cliente'); const tenant = await repository.getTenant(id); if (!tenant) throw failure('Cliente não encontrado.', 'tenant_not_found', 404); return tenant; };
  const configHash = () => hash([adapter?.environment || 'sandbox', adapter?.configured === true, adapter?.issuanceAvailable === true, adapter?.liveEnabled === true, adapter?.configVersion || 'unconfigured']);
  const provider = () => {
    const reason = adapter?.issuanceBlockedReason || (adapter?.issuanceAvailable === true ? '' : 'not_configured');
    const reasons = { not_configured: 'Configure a conta iPag da plataforma antes de emitir.', callback_not_configured: 'Configure e homologue o endereço de callback iPag antes de emitir.', production_disabled: 'A emissão em produção precisa ser habilitada após a homologação.' };
    return { id: 'ipag', configured: adapter?.configured === true, environment: adapter?.environment || 'sandbox', issuanceAvailable: adapter?.issuanceAvailable === true, issueEnabled: adapter?.issuanceAvailable === true, liveEnabled: adapter?.liveEnabled === true, reason, disabledReason: reasons[reason] || '', requiredConfiguration: Array.isArray(adapter?.requiredConfiguration) ? adapter.requiredConfiguration.filter(value => /^PIRIA_IPAG_[A-Z_]+$/.test(value)) : [], automaticReconciliationAvailable: reconciliation?.status?.().automaticReconciliationAvailable === true, manualReconciliationAvailable: reconciliation?.status?.().manualReconciliationAvailable === true, callbackConfigured: reconciliation?.status?.().callbackConfigured === true };
  };
  const store = async work => { try { return await work(); } catch (error) { if (['boleto_preview_expired', 'boleto_preview_changed', 'superadmin_required', 'PAGINATION_REQUIRED'].includes(error?.code)) throw error; throw unavailable(); } };
  const audit = async (user, action, value) => { if (repository.appendAudit) await repository.appendAudit({ actorUid: user.uid, action, tenantId: value.tenantId, boletoId: value.id, at: new Date(now()).toISOString() }); };
  return {
    async listAdmin(actor, tenantId) {
      await admin(actor); storage(); if (tenantId !== undefined) await tenantFor(tenantId);
      const saved = await store(() => repository.listPlatformBoletos(tenantId ? { tenantId } : undefined));
      const boletos = saved.map(publicBoleto);
      return { boletos, provider: provider(), summary: { total: boletos.length, drafts: boletos.filter(value => value.status === 'draft').length, pending: boletos.filter(value => value.status === 'pending').length, needsReconciliation: boletos.filter(value => ['issuing', 'requires_review', 'needs_reconciliation'].includes(value.status)).length, paid: boletos.filter(value => value.paymentConfirmed === true).length } };
    },
    async previewAdmin(actor, tenantId, raw) {
      const user = await admin(actor); storage(); const tenant = await tenantFor(tenantId), at = now(), terms = input(raw, at), profile = await repository.getTenantCrm(tenantId), customer = customerFromCrm(profile, vault, tenantId);
      if (!vault?.seal) throw failure('Armazenamento privado de boletos indisponível.', 'boleto_vault_unavailable', 503);
      const id = randomUUID(), environment = provider().environment, value = {
        id, tenantId, tenantName: tenant.name || '', provider: 'ipag', environment, ...terms, reference: randomBytes(8).toString('hex'),
        documentMasked: (profile.personType === 'pf' ? '***.***.***-' : '**.***.***/****-') + customer.document.slice(-2), customerVersion: id,
        profileHash: platformBoletoProfileHash(tenant, profile), configHash: configHash(), status: 'draft', expiresAt: new Date(at + previewTtlMs).toISOString(),
        createdAt: new Date(at).toISOString(), updatedAt: new Date(at).toISOString(), createdBy: user.uid, issuedBy: null, lastErrorCode: '', result: null,
      };
      // Seal before persistence/reservation. No plaintext customer snapshot enters storage.
      value.sealedCustomer = vault.seal(customer, context(value));
      const saved = await store(() => repository.createPlatformBoleto(value));
      await store(() => audit(user, 'platform_boleto.previewed', saved));
      return { preview: { id: saved.id, tenantId, tenantName: saved.tenantName, ...terms, customer: { name: customer.name, documentMasked: saved.documentMasked, email: customer.email, phone: customer.phone, address: customer.address }, expiresAt: saved.expiresAt, environment }, provider: provider() };
    },
    async issueAdmin(actor, tenantId, previewId, raw) {
      const user = await admin(actor); storage(); assertId(previewId, 'Prévia');
      if (!plain(raw) || Object.keys(raw).length !== 1 || raw.confirm !== true) throw failure('Confirme explicitamente a emissão da prévia revisada.', 'boleto_confirmation_required');
      const saved = await store(() => repository.getPlatformBoleto(previewId));
      if (!saved || saved.tenantId !== tenantId) throw failure('Prévia não encontrada para este cliente.', 'boleto_preview_not_found', 404);
      if (saved.status !== 'draft') return publicBoleto(saved);
      if (Date.parse(saved.expiresAt) <= now()) throw failure('A prévia expirou. Gere uma nova prévia.', 'boleto_preview_expired');
      if (saved.configHash !== configHash()) throw stale();
      if (!provider().issuanceAvailable || typeof adapter?.emit !== 'function') throw failure('A emissão está indisponível. Confira a configuração iPag da plataforma.', 'boleto_provider_unavailable');
      const tenant = await tenantFor(tenantId), profile = await repository.getTenantCrm(tenantId);
      if (saved.profileHash !== platformBoletoProfileHash(tenant, profile)) throw stale();
      let customer;
      try { customer = vault.open(saved.sealedCustomer, context(saved)); } catch { throw failure('Não foi possível conferir o pagador da prévia.', 'boleto_document_unavailable', 503); }
      const reservation = await store(() => repository.reservePlatformBoleto(previewId, { at: new Date(now()).toISOString(), actorUid: user.uid, profileHash: saved.profileHash }));
      if (!reservation.reserved) return publicBoleto(reservation.boleto);
      try { await audit(user, 'platform_boleto.issuance_requested', saved); }
      catch {
        await store(() => repository.finishPlatformBoleto(previewId, previous => ({ ...previous, status: 'draft', issuedBy: null, updatedAt: new Date(now()).toISOString(), lastErrorCode: 'boleto_issue_rejected' })));
        throw unavailable();
      }
      let result;
      try {
        const remote = await adapter.emit({ reference: saved.reference, amountCents: saved.amountCents, dueDate: saved.dueDate, description: saved.description, customer });
        result = providerResult(remote, saved);
      } catch (error) {
        // Unknown exceptions default to uncertainty. Only explicit adapter
        // preflight/definite rejections may safely release this local key.
        const knownDefinite = error?.requestMayHaveSucceeded === false && /^IPAG_BOLETO_(?:INVALID_INPUT|ALPHANUMERIC_DOCUMENT_UNSUPPORTED|INVALID_CONFIGURATION|NOT_CONFIGURED|CALLBACK_NOT_CONFIGURED|PRODUCTION_DISABLED|AUTH_FAILED|REJECTED)$/.test(error.code || '');
        const failed = await store(() => repository.finishPlatformBoleto(previewId, previous => ({ ...previous, status: knownDefinite ? 'draft' : 'needs_reconciliation', issuedBy: knownDefinite ? null : previous.issuedBy, updatedAt: new Date(now()).toISOString(), lastErrorCode: knownDefinite ? 'boleto_issue_rejected' : 'boleto_reconciliation_required' })));
        if (knownDefinite) throw failure('A emissão foi rejeitada. Confira o CRM e a configuração antes de revisar a prévia.', 'boleto_issue_rejected');
        return publicBoleto(failed);
      }
      let issued;
      try { issued = await repository.finishPlatformBoleto(previewId, previous => ({ ...previous, ...result, updatedAt: new Date(now()).toISOString(), lastErrorCode: '' })); }
      catch {
        // If persistence fails after POST, the pre-existing reservation still
        // blocks every subsequent issue, even if this second write also fails.
        try { await repository.finishPlatformBoleto(previewId, previous => ({ ...previous, status: 'needs_reconciliation', updatedAt: new Date(now()).toISOString(), lastErrorCode: 'boleto_reconciliation_required' })); } catch { /* Durable 'issuing' reservation remains closed. */ }
        throw uncertain();
      }
      try { await audit(user, 'platform_boleto.issued', issued); } catch { /* Charge is already durably recorded; never repeat provider I/O. */ }
      return publicBoleto(issued);
    },
  };
}
