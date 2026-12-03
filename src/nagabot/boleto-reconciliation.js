import { createHash, randomUUID } from 'node:crypto';
import express from 'express';
import rateLimit from 'express-rate-limit';
import { assertId, failure, requireSuperadmin, resolveActor } from './policy.js';
import { verifyIpagCallbackSignature } from './adapters/ipag-billing.js';

const plain = value => value && typeof value === 'object' && !Array.isArray(value);
const numericId = value => typeof value === 'number' && Number.isSafeInteger(value) && value > 0 ? String(value) : typeof value === 'string' && /^[1-9]\d{0,19}$/.test(value) ? value : '';
const allowedStates = ['pending', 'paid', 'cancelled', 'failed', 'disputed', 'requires_review'];
const unavailable = () => failure('A conferência de boletos está indisponível.', 'boleto_reconciliation_unavailable', 503);
const mismatch = () => failure('O retorno iPag não corresponde a este boleto. Confira a transação.', 'boleto_reconciliation_mismatch', 409);
const malformed = () => failure('Callback iPag inválido.', 'ipag_callback_invalid', 400);
const publicResult = value => ({ id: value.id, tenantId: value.tenantId, environment: value.environment, reference: value.reference,
  externalId: value.result?.externalId || '', amountCents: value.amountCents, dueDate: value.dueDate, status: value.status,
  paymentConfirmed: value.reconciliation?.paymentConfirmed === true, reconciliation: value.reconciliation ? Object.fromEntries(['at', 'source', 'statusCode', 'capturedAmountCents', 'paymentConfirmed', 'providerUpdatedAt', 'firstPaymentConfirmedAt'].map(key => [key, value.reconciliation[key] ?? ''])) : null });

/** Only GETs an existing local boleto. No callback payload can create or issue one. */
export function createPlatformBoletoReconciliationService({ repository, adapter, signatureKey = '', now = Date.now, cooldownMs = 60_000 } = {}) {
  if (!Number.isInteger(cooldownMs) || cooldownMs < 1 || cooldownMs > 3_600_000) throw Error('Intervalo de consulta inválido.');
  const available = () => adapter?.configured === true && typeof adapter.consult === 'function' && ['getPlatformBoleto', 'listPlatformBoletos', 'updatePlatformBoleto'].every(key => typeof repository?.[key] === 'function');
  const keyConfigured = typeof signatureKey === 'string' && signatureKey.length >= 8 && signatureKey.length <= 4000;
  const check = () => { if (!available()) throw unavailable(); };
  const admin = async actor => { const user = await resolveActor(repository, actor); requireSuperadmin(user); return user; };

  async function reconcile(id, { source, callbackHash = '', callbackExternalId = '', actorUid = '' }) {
    check(); assertId(id, 'Boleto');
    const token = randomUUID(), at = new Date(now()).toISOString();
    const claimed = await repository.updatePlatformBoleto(id, current => {
      if (!current || current.status === 'draft' || !current.issuedBy) throw failure('Emita o boleto antes de consultar a transação.', 'boleto_not_issued', 409);
      if (current.environment !== adapter.environment) throw failure('O ambiente deste boleto difere do iPag configurado.', 'boleto_reconciliation_environment_mismatch', 409);
      if (callbackHash && current.reconciliation?.lastCallbackHash === callbackHash) return current;
      if (callbackExternalId && current.result?.externalId && current.result.externalId !== callbackExternalId) throw mismatch();
      const lastAttempt = current.reconciliationAttempt, elapsed = lastAttempt ? now() - Date.parse(lastAttempt.at) : Infinity;
      if (lastAttempt?.token && elapsed < Math.max(cooldownMs, 60_000)) throw failure('A conferência deste boleto está em andamento.', 'boleto_reconciliation_in_progress', 503);
      if (source === 'admin' && elapsed < cooldownMs) throw failure('Aguarde um minuto antes de consultar este boleto novamente.', 'boleto_reconciliation_cooldown', 429);
      return { ...current, reconciliationAttempt: { token, at } };
    });
    if (callbackHash && claimed.reconciliation?.lastCallbackHash === callbackHash) return { duplicate: true, boleto: publicResult(claimed) };
    if (claimed.reconciliationAttempt?.token !== token) throw unavailable();
    let remote;
    try {
      remote = await adapter.consult({ reference: claimed.reference, amountCents: claimed.amountCents, dueDate: claimed.dueDate, externalId: claimed.result?.externalId || callbackExternalId || '' });
      if (!plain(remote) || remote.provider !== 'ipag' || remote.environment !== claimed.environment || remote.reference !== claimed.reference || remote.amountCents !== claimed.amountCents || remote.dueDate !== claimed.dueDate || !numericId(remote.externalId) || claimed.result?.externalId && claimed.result.externalId !== remote.externalId || callbackExternalId && callbackExternalId !== remote.externalId || !allowedStates.includes(remote.status) || !Number.isInteger(remote.statusCode) || remote.statusCode < 1 || remote.statusCode > 99 || !Number.isSafeInteger(remote.capturedAmountCents) || remote.capturedAmountCents < 0 || remote.capturedAmountCents > 100_000_000 || typeof remote.providerUpdatedAt !== 'string' || remote.providerUpdatedAt !== '' && !/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(remote.providerUpdatedAt)) throw mismatch();
      if (remote.status === 'paid' && (remote.statusCode !== 8 || remote.capturedAmountCents !== claimed.amountCents)) throw mismatch();
    } catch (error) {
      try { await repository.updatePlatformBoleto(id, current => current.reconciliationAttempt?.token === token ? { ...current, reconciliationAttempt: { token: '', at } } : current); } catch { /* The durable lock expires; a financial POST is never repeated. */ }
      if (error?.code === 'boleto_reconciliation_mismatch') throw error;
      throw failure('Não foi possível conferir o boleto no iPag. Tente a consulta novamente depois.', 'boleto_reconciliation_failed', 503);
    }
    if (source === 'admin') {
      try { await admin(actorUid); }
      catch (error) {
        await repository.updatePlatformBoleto(id, current => current.reconciliationAttempt?.token === token ? { ...current, reconciliationAttempt: { token: '', at } } : current);
        throw error;
      }
    }
    const observedAt = new Date(now()).toISOString();
    const saved = await repository.updatePlatformBoleto(id, current => {
      if (current.reconciliationAttempt?.token !== token) throw failure('Outra consulta atualizou este boleto. Confira o histórico.', 'boleto_reconciliation_changed', 409);
      const previous = current.reconciliation;
      const older = Boolean(previous?.providerUpdatedAt && remote.providerUpdatedAt && previous.providerUpdatedAt > remote.providerUpdatedAt);
      // A delayed pending observation never erases an already confirmed payment.
      const regressed = current.status === 'paid' && ['pending', 'requires_review'].includes(remote.status);
      const base = { ...current, reconciliationAttempt: { token: '', at } };
      if (older || regressed) return callbackHash && previous ? { ...base, reconciliation: { ...previous, lastCallbackHash: callbackHash } } : base;
      const result = { externalId: remote.externalId, paymentUrl: remote.paymentUrl || current.result?.paymentUrl || '', digitableLine: remote.digitableLine || current.result?.digitableLine || '', barcode: current.result?.barcode || '' };
      return { ...base, status: remote.status, result, updatedAt: observedAt, lastErrorCode: '',
        reconciliation: { at: observedAt, source, statusCode: remote.statusCode, capturedAmountCents: remote.capturedAmountCents,
          paymentConfirmed: current.environment === 'production' && remote.status === 'paid' && remote.statusCode === 8 && remote.capturedAmountCents === current.amountCents,
          firstPaymentConfirmedAt: previous?.firstPaymentConfirmedAt || (current.environment === 'production' && remote.status === 'paid' && remote.statusCode === 8 && remote.capturedAmountCents === current.amountCents ? observedAt : ''),
          providerUpdatedAt: remote.providerUpdatedAt, lastCallbackHash: callbackHash || previous?.lastCallbackHash || '' } };
    });
    if (repository.appendAudit) {
      try { await repository.appendAudit({ actorUid: actorUid || 'ipag-callback', action: 'platform_boleto.reconciled', boletoId: id, tenantId: saved.tenantId, source, at: observedAt }); }
      catch { /* The reconciled status is already durable; an audit outage cannot repeat I/O. */ }
    }
    return { duplicate: false, boleto: publicResult(saved) };
  }

  return Object.freeze({
    status() { return { manualReconciliationAvailable: available(), automaticReconciliationAvailable: available() && keyConfigured, callbackConfigured: keyConfigured, callbackSignatureVariable: 'PIRIA_IPAG_CALLBACK_SIGNATURE_KEY', environment: adapter?.environment || 'sandbox' }; },
    async syncAdmin(actor, tenantId, boletoId) {
      const user = await admin(actor); check(); assertId(tenantId, 'Cliente'); assertId(boletoId, 'Boleto');
      const boleto = await repository.getPlatformBoleto(boletoId);
      if (!boleto || boleto.tenantId !== tenantId) throw failure('Boleto não encontrado para este cliente.', 'boleto_not_found', 404);
      return (await reconcile(boletoId, { source: 'admin', actorUid: user.uid })).boleto;
    },
    async callback({ rawBody, signature, event } = {}) {
      check();
      if (!keyConfigured) throw failure('Configure a chave privada de assinatura de callbacks iPag.', 'ipag_callback_not_configured', 503);
      if (event !== 'TransactionCallback' || !verifyIpagCallbackSignature({ rawBody, signature, signatureKey })) throw malformed();
      let body; try { body = JSON.parse(rawBody.toString('utf8')); } catch { throw malformed(); }
      if (!plain(body) || body.resource !== 'transactions' || !numericId(body.id) || !plain(body.attributes) || typeof body.attributes.order_id !== 'string' || !/^[a-f0-9]{16}$/.test(body.attributes.order_id)) throw malformed();
      const callbackHash = createHash('sha256').update(rawBody).digest('hex');
      const found = typeof repository.findPlatformBoletoByReference === 'function' ? await repository.findPlatformBoletoByReference(body.attributes.order_id, adapter.environment) : null;
      const candidates = (typeof repository.findPlatformBoletoByReference === 'function' ? found ? [found] : [] : await repository.listPlatformBoletos()).filter(value => value.reference === body.attributes.order_id && value.environment === adapter.environment && value.status !== 'draft' && value.issuedBy);
      if (!candidates.length) return { accepted: true, ignored: true };
      if (candidates.length !== 1) throw failure('A referência exige conferência administrativa.', 'ipag_callback_reference_conflict', 409);
      const result = await reconcile(candidates[0].id, { source: 'callback', callbackHash, callbackExternalId: numericId(body.id) });
      // The provider receives no customer, tenant or payment details back.
      return { accepted: true, duplicate: result.duplicate };
    },
  });
}

/** Mount before session/Origin middleware; external iPag callbacks use raw HMAC authentication. */
export function createIpagBoletoCallbackRouter({ service } = {}) {
  const router = express.Router();
  router.use((_req, res, next) => { res.set('Cache-Control', 'no-store'); next(); });
  router.post('/', rateLimit({ windowMs: 60_000, limit: 60, standardHeaders: 'draft-7', legacyHeaders: false }),
    (req, res, next) => req.is('application/json') ? next() : res.status(415).json({ code: 'JSON_REQUIRED', error: 'Envie JSON.' }),
    express.raw({ type: 'application/json', limit: '256kb' }),
    (req, res, next) => Promise.resolve().then(() => service.callback({ rawBody: req.body, signature: req.get('x-ipag-signature'), event: req.get('x-ipag-event') })).then(value => res.status(200).json(value)).catch(next));
  return router;
}
