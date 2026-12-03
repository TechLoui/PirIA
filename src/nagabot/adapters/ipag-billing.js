import { createHmac, timingSafeEqual } from 'node:crypto';

const ORIGINS = Object.freeze({ sandbox: 'https://sandbox.ipag.com.br', production: 'https://api.ipag.com.br' });
const MAX_BYTES = 256 * 1024;
const knownErrors = new WeakSet();
const failure = (code, message, status = 502) => { const error = Object.assign(new Error(message), { code, status }); knownErrors.add(error); return error; };
const invalid = () => failure('IPAG_BILLING_INVALID_RESPONSE', 'O iPag retornou dados inválidos para esta assinatura.');
const id = value => typeof value === 'number' && Number.isSafeInteger(value) && value > 0 ? String(value) : typeof value === 'string' && /^[1-9]\d{0,19}$/.test(value) ? value : null;
const cents = value => {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value > 1_000_000) throw invalid();
  const result = Math.round(value * 100);
  if (Math.abs(value * 100 - result) > 0.00001) throw invalid();
  return result;
};
const date = value => {
  if (!value || value === '0000-00-00') return '';
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value) || !Number.isFinite(Date.parse(value)) || new Date(value).toISOString().slice(0, 10) !== value) throw invalid();
  return value;
};
const safePaymentUrl = (value, environment) => {
  if (!value) return '';
  if (typeof value !== 'string' || value.length > 2048) throw invalid();
  let parsed; try { parsed = new URL(value); } catch { throw invalid(); }
  if (parsed.origin !== ORIGINS[environment] || parsed.username || parsed.password || !/^\/(?:vpos|subscriptions)\/?$/.test(parsed.pathname) || /(?:api.?key|authorization|password|secret)/i.test(parsed.search)) throw invalid();
  return parsed.href;
};
const invoice = (raw, subscriptionId) => {
  if (raw === undefined || raw === null) return null;
  if (typeof raw !== 'object' || Array.isArray(raw) || !Number.isSafeInteger(raw.number) || raw.number < 1) throw invalid();
  if (raw.subscription_id !== undefined && id(raw.subscription_id) !== subscriptionId || raw.currency !== undefined && raw.currency !== 'BRL') throw invalid();
  const amountCents = cents(raw.amount);
  const payment = raw.payment;
  if (payment !== undefined && payment !== null && (typeof payment !== 'object' || Array.isArray(payment))) throw invalid();
  const paidAmountCents = payment?.amount !== undefined ? cents(payment.amount) : raw.paid_amount !== undefined ? cents(raw.paid_amount) : 0;
  // Unknown states (including future provider changes) never imply a payment.
  const status = ['pending', 'paid', 'overdue', 'refunded', 'partially_refunded', 'cancelled', 'failed'].includes(raw.status) ? raw.status : 'requires_review';
  return { number: raw.number, dueDate: date(raw.due_date), status, currency: 'BRL', amountCents, paidAmountCents, paidAt: date(payment?.paid_at || raw.payment_date), transactionId: id(payment?.transaction_id) || '' };
};

async function readJson(response) {
  const size = response.headers.get('content-length');
  if (!/^application\/json(?:\s*;|$)/i.test(response.headers.get('content-type') || '') || size !== null && (!/^\d+$/.test(size) || Number(size) > MAX_BYTES) || !response.body?.getReader) throw invalid();
  const reader = response.body.getReader(), chunks = []; let bytes = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read(); if (done) break;
      bytes += value.byteLength; if (bytes > MAX_BYTES) { await reader.cancel(); throw invalid(); }
      chunks.push(Buffer.from(value));
    }
  } finally { reader.releaseLock(); }
  try { return JSON.parse(Buffer.concat(chunks, bytes).toString('utf8')); } catch { throw invalid(); }
}

/** Platform subscription lookup only. No charge, customer or subscription creation. */
export function createIpagBillingAdapter({ apiId, apiKey, environment = 'sandbox', fetchImpl = fetch, timeoutMs = 15000 } = {}) {
  if (!Object.hasOwn(ORIGINS, environment) || typeof fetchImpl !== 'function' || !Number.isInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > 15000) throw failure('IPAG_BILLING_INVALID_CONFIGURATION', 'Confira a configuração iPag da plataforma.', 422);
  if (typeof apiId !== 'string' || !/^[\x21-\x39\x3b-\x7e]{1,256}$/.test(apiId) || typeof apiKey !== 'string' || !/^[\x21-\x7e]{8,1024}$/.test(apiKey)) throw failure('IPAG_BILLING_INVALID_CONFIGURATION', 'Confira a configuração iPag da plataforma.', 422);
  return Object.freeze({
    configured: true, environment,
    async getSubscription({ subscriptionId } = {}) {
      if (!id(subscriptionId)) throw failure('IPAG_BILLING_INVALID_ID', 'Informe um ID de assinatura iPag válido.', 422);
      const controller = new AbortController(); let timer;
      const timeout = failure('IPAG_BILLING_TIMEOUT', 'O iPag demorou para responder. Tente novamente.', 504);
      const deadline = new Promise((_, reject) => { timer = setTimeout(() => { controller.abort(); reject(timeout); }, timeoutMs); });
      try {
        const request = async () => {
          const response = await fetchImpl(`${ORIGINS[environment]}/service/v2/subscriptions/${subscriptionId}`, {
            method: 'GET', headers: { Accept: 'application/json', Authorization: 'Basic ' + Buffer.from(apiId + ':' + apiKey).toString('base64'), 'x-api-version': '2', 'User-Agent': 'PirIA/1.0' }, redirect: 'error', signal: controller.signal,
          });
          if ([401, 403].includes(response.status)) throw failure('IPAG_BILLING_AUTH_FAILED', 'O iPag não autorizou a consulta da assinatura.', 422);
          if (response.status === 404) throw failure('IPAG_BILLING_NOT_FOUND', 'Assinatura não localizada na conta iPag da plataforma.', 404);
          if (response.status === 429) throw failure('IPAG_BILLING_RATE_LIMITED', 'O limite de consultas iPag foi atingido. Aguarde antes de sincronizar.', 503);
          if (response.status !== 200 || response.redirected) throw failure('IPAG_BILLING_CONNECTION_FAILED', 'Não foi possível consultar a assinatura no iPag.');
          const raw = await readJson(response), attributes = raw?.attributes;
          if (!raw || raw.resource !== 'subscriptions' || id(raw.id) !== String(subscriptionId) || !attributes || typeof attributes !== 'object' || Array.isArray(attributes) || typeof attributes.is_active !== 'boolean') throw invalid();
          const externalCustomerId = id(attributes.customer?.id);
          if (!externalCustomerId) throw invalid();
          const remoteStatus = ['pending', 'paid', 'overdue'].includes(attributes.status) ? attributes.status : 'requires_review';
          return { externalSubscriptionId: String(subscriptionId), externalCustomerId, externalPlanId: id(attributes.plan?.id) || '',
            amountCents: cents(attributes.amount), currency: 'BRL', monthly: attributes.frequency === 'monthly' && [1, '1'].includes(attributes.interval) || attributes.interval === 'month' && [1, '1'].includes(attributes.frequency),
            isActive: attributes.is_active, status: attributes.is_active ? remoteStatus : 'inactive',
            paymentUrl: safePaymentUrl(attributes.links?.payment, environment), nextDueDate: date(attributes.next_due_date), lastInvoice: invoice(attributes.last_invoice, String(subscriptionId)),
          };
        };
        return await Promise.race([request(), deadline]);
      } catch (error) {
        if (knownErrors.has(error)) throw error;
        if (error?.name === 'AbortError' || error?.name === 'TimeoutError') throw timeout;
        throw failure('IPAG_BILLING_CONNECTION_FAILED', 'Não foi possível consultar a assinatura no iPag.');
      } finally { clearTimeout(timer); controller.abort(); }
    },
  });
}

export function createConfiguredIpagBillingAdapter({ env = process.env, demo = false, fetchImpl = fetch } = {}) {
  const environment = ['sandbox', 'production'].includes(env.PIRIA_IPAG_BILLING_ENVIRONMENT) ? env.PIRIA_IPAG_BILLING_ENVIRONMENT : 'sandbox';
  const validEnvironment = env.PIRIA_IPAG_BILLING_ENVIRONMENT === undefined || ['sandbox', 'production'].includes(env.PIRIA_IPAG_BILLING_ENVIRONMENT);
  if (!demo && validEnvironment && env.PIRIA_IPAG_BILLING_API_ID && env.PIRIA_IPAG_BILLING_API_KEY) {
    try { return createIpagBillingAdapter({ apiId: env.PIRIA_IPAG_BILLING_API_ID, apiKey: env.PIRIA_IPAG_BILLING_API_KEY, environment, fetchImpl }); } catch { /* Status-only configuration; secrets never escape. */ }
  }
  return Object.freeze({ configured: false, environment, async getSubscription() { throw failure('IPAG_BILLING_NOT_CONFIGURED', 'Configure a conta iPag da plataforma antes de sincronizar.', 503); } });
}

/** Validates the documented transaction callback bytes; it does not settle billing. */
export function verifyIpagCallbackSignature({ rawBody, signature, signatureKey } = {}) {
  if (!Buffer.isBuffer(rawBody) || rawBody.length > MAX_BYTES || typeof signature !== 'string' || !/^[a-fA-F0-9]{64}$/.test(signature) || typeof signatureKey !== 'string' || signatureKey.length < 8 || signatureKey.length > 4000) return false;
  const expected = createHmac('sha256', signatureKey).update(rawBody).digest();
  return timingSafeEqual(expected, Buffer.from(signature, 'hex'));
}
