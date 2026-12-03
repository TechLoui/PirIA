import { createHash } from 'node:crypto';
import { isIP } from 'node:net';

const ORIGINS = Object.freeze({ sandbox: 'https://sandbox.ipag.com.br', production: 'https://api.ipag.com.br' });
const MAX_BYTES = 256 * 1024;
const MAX_CENTS = 100_000_000;
const knownErrors = new WeakSet();
const failure = (code, message, status = 502, requestMayHaveSucceeded = false) => {
  const error = Object.assign(new Error(message), { code, status, requestMayHaveSucceeded });
  knownErrors.add(error);
  return error;
};
const invalidInput = () => failure('IPAG_BOLETO_INVALID_INPUT', 'Confira os dados do pagador, valor, referência e vencimento do boleto.', 422);
const invalidResponse = () => failure('IPAG_BOLETO_INVALID_RESPONSE', 'A emissão precisa de conferência no iPag antes de uma nova tentativa.', 502, true);
const isObject = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const transactionId = value => typeof value === 'number' && Number.isSafeInteger(value) && value > 0 ? String(value) : typeof value === 'string' && /^[1-9]\d{0,19}$/.test(value) ? value : null;
const isDate = value => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value;
const text = (value, maximum, optional = false) => {
  if (optional && (value === undefined || value === '')) return '';
  if (typeof value !== 'string' || !value.trim() || value.trim().length > maximum || /[\x00-\x1f\x7f]/.test(value)) throw invalidInput();
  return value.trim();
};

function numericDocument(value) {
  if (typeof value !== 'string' || value.length > 24) throw invalidInput();
  // The boleto contract does not confirm acquiring-bank support for alphanumeric CNPJ. Never strip letters.
  if (/[a-z]/i.test(value)) throw failure('IPAG_BOLETO_ALPHANUMERIC_DOCUMENT_UNSUPPORTED', 'CNPJ alfanumérico ainda não homologado neste fluxo de boleto.', 422);
  if (!/^[\d.\-/\s]+$/.test(value)) throw invalidInput();
  const normalized = value.replace(/\D/g, '');
  if (!/^(?:\d{11}|\d{14})$/.test(normalized) || /^(\d)\1+$/.test(normalized)) throw invalidInput();
  const digit = base => {
    let sum = 0;
    for (let index = 0; index < base.length; index++) {
      const weight = normalized.length === 11 ? base.length + 1 - index : (base.length - 1 - index) % 8 + 2;
      sum += Number(base[index]) * weight;
    }
    const remainder = sum % 11;
    return remainder < 2 ? '0' : String(11 - remainder);
  };
  const base = normalized.slice(0, -2);
  if (normalized !== base + digit(base) + digit(base + digit(base))) throw invalidInput();
  return normalized;
}

function callbackUrl(value) {
  if (typeof value !== 'string' || value.length > 255 || /\s/.test(value)) return '';
  try {
    const url = new URL(value), host = url.hostname.toLowerCase();
    if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash || url.port || !host.includes('.') || isIP(host) || host.startsWith('[') || !/^[a-z0-9.-]+$/.test(host) || /(?:^|\.)(?:localhost|local|internal|lan|home|arpa|intranet|localdomain|test|invalid|example)$/.test(host)) return '';
    return url.href;
  } catch { return ''; }
}

function requestBody(input, callback) {
  if (!isObject(input) || typeof input.reference !== 'string' || !/^[A-Za-z0-9_-]{1,16}$/.test(input.reference) || !Number.isSafeInteger(input.amountCents) || input.amountCents < 1 || input.amountCents > MAX_CENTS || !isDate(input.dueDate)) throw invalidInput();
  const description = text(input.description, 255), customer = input.customer, address = customer?.address;
  if (!isObject(customer) || !isObject(address)) throw invalidInput();
  const document = numericDocument(customer.document);
  const email = text(customer.email, 80);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw invalidInput();
  if (typeof customer.phone !== 'string' || customer.phone.length > 25 || !/^[+\d()\s.-]+$/.test(customer.phone)) throw invalidInput();
  let phone = customer.phone.replace(/\D/g, '');
  if (/^55\d{10,11}$/.test(phone)) phone = phone.slice(2);
  if (!/^\d{10,11}$/.test(phone)) throw invalidInput();
  if (typeof address.zipcode !== 'string' || !/^\d{5}-?\d{3}$/.test(address.zipcode) || typeof address.state !== 'string' || !/^(?:AC|AL|AP|AM|BA|CE|DF|ES|GO|MA|MT|MS|MG|PA|PB|PR|PE|PI|RJ|RN|RS|RO|RR|SC|SP|SE|TO)$/.test(address.state)) throw invalidInput();
  const billingAddress = {
    street: text(address.street, 100), number: text(address.number, 10), district: text(address.district, 80),
    city: text(address.city, 80), state: address.state, zipcode: address.zipcode.replace('-', ''), country: 'BR',
  };
  const complement = text(address.complement, 50, true);
  if (complement) billingAddress.complement = complement;
  return {
    amount: input.amountCents / 100, order_id: input.reference, callback_url: callback,
    payment: { type: 'boleto', method: 'boleto', installments: 1, boleto: { due_date: input.dueDate } },
    customer: { name: text(customer.name, 80), cpf_cnpj: document, email, phone, billing_address: billingAddress },
    products: [{ name: description.slice(0, 100), description, unit_price: input.amountCents / 100, quantity: 1 }],
  };
}

function paymentUrl(value, environment) {
  if (value === undefined || value === null || value === '') return '';
  if (typeof value !== 'string' || value.length > 2048 || /\s/.test(value)) throw invalidResponse();
  let url;
  try { url = new URL(value); } catch { throw invalidResponse(); }
  const parameters = [...url.searchParams.entries()];
  if (url.origin !== ORIGINS[environment] || url.username || url.password || url.hash || url.pathname !== '/boleto' || parameters.length !== 1 || parameters[0][0] !== 't' || !/^[a-zA-Z0-9_-]{16,128}$/.test(parameters[0][1])) throw invalidResponse();
  return url.href;
}

const modulo10 = value => {
  let sum = 0;
  for (let index = value.length - 1, weight = 2; index >= 0; index--, weight = weight === 2 ? 1 : 2) {
    const product = Number(value[index]) * weight;
    sum += Math.floor(product / 10) + product % 10;
  }
  return String((10 - sum % 10) % 10);
};

function validDigitableLine(value, amountCents) {
  if (!/^\d{47}$/.test(value) || value[3] !== '9' || Number(value.slice(37)) !== amountCents || modulo10(value.slice(0, 9)) !== value[9] || modulo10(value.slice(10, 20)) !== value[20] || modulo10(value.slice(21, 31)) !== value[31]) return false;
  const barcode = value.slice(0, 4) + value[32] + value.slice(33) + value.slice(4, 9) + value.slice(10, 20) + value.slice(21, 31);
  let sum = 0, weight = 2;
  for (let index = barcode.length - 1; index >= 0; index--) {
    if (index === 4) continue;
    sum += Number(barcode[index]) * weight;
    weight = weight === 9 ? 2 : weight + 1;
  }
  const remainder = 11 - sum % 11;
  return barcode[4] === String(remainder === 0 || remainder === 10 || remainder === 11 ? 1 : remainder);
}

function normalizedResult(raw, input, environment) {
  const attributes = raw?.attributes, externalId = transactionId(raw?.id);
  if (!isObject(raw) || raw.resource !== 'transactions' || !externalId || !isObject(attributes) || attributes.order_id !== input.reference || typeof attributes.amount !== 'number' || !Number.isFinite(attributes.amount) || Math.abs(attributes.amount * 100 - input.amountCents) > 0.00001 || typeof attributes.method !== 'string' || !/^boleto[a-z0-9_]{0,20}$/.test(attributes.method) || !isObject(attributes.boleto) || attributes.boleto.due_date !== input.dueDate) throw invalidResponse();
  const boleto = attributes.boleto, link = paymentUrl(boleto.link, environment);
  let digitableLine = '';
  if (boleto.digitable_line !== undefined && boleto.digitable_line !== null && boleto.digitable_line !== '') {
    if (typeof boleto.digitable_line !== 'string' || boleto.digitable_line.length > 80 || !/^[\d.\s]+$/.test(boleto.digitable_line)) throw invalidResponse();
    digitableLine = boleto.digitable_line.replace(/\D/g, '');
    if (!validDigitableLine(digitableLine, input.amountCents)) throw invalidResponse();
  }
  return {
    externalId, reference: input.reference, amountCents: input.amountCents, dueDate: input.dueDate,
    status: attributes.status?.code === 2 && (link || digitableLine) ? 'pending' : 'requires_review',
    paymentUrl: link, digitableLine, barcode: '', environment, provider: 'ipag',
  };
}

async function readJson(response) {
  const size = response.headers?.get('content-length');
  if (!/^application\/json(?:\s*;|$)/i.test(response.headers?.get('content-type') || '') || size !== null && (!/^\d+$/.test(size) || Number(size) > MAX_BYTES) || !response.body?.getReader) throw invalidResponse();
  const reader = response.body.getReader(), chunks = [];
  let bytes = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > MAX_BYTES) {
        // Do not wait for a remote cancellation acknowledgement to enforce the deadline.
        void reader.cancel().catch(() => {});
        throw invalidResponse();
      }
      chunks.push(Buffer.from(value));
    }
  } finally { reader.releaseLock(); }
  try { return JSON.parse(Buffer.concat(chunks, bytes).toString('utf8')); } catch { throw invalidResponse(); }
}

function adapterState({ configured, environment, callback, liveEnabled, configVersion, emit, consult }) {
  const requiredConfiguration = [];
  if (!configured) requiredConfiguration.push('PIRIA_IPAG_BILLING_API_ID', 'PIRIA_IPAG_BILLING_API_KEY');
  if (!callback) requiredConfiguration.push('PIRIA_IPAG_BOLETO_CALLBACK_URL');
  if (environment === 'production' && !liveEnabled) requiredConfiguration.push('PIRIA_IPAG_BOLETO_LIVE_ENABLED');
  const state = {
    configured, environment, liveEnabled,
    issuanceAvailable: configured && Boolean(callback) && (environment === 'sandbox' || liveEnabled),
    issuanceBlockedReason: !configured ? 'not_configured' : !callback ? 'callback_not_configured' : environment === 'production' && !liveEnabled ? 'production_disabled' : '',
    requiredConfiguration: Object.freeze(requiredConfiguration), emit, consult,
  };
  // Only the server uses this to invalidate a reviewed draft after configuration changes.
  Object.defineProperty(state, 'configVersion', { value: configVersion, enumerable: false });
  return Object.freeze(state);
}

/** Explicit one-boleto issuance. Construction/status reads never contact iPag. No retries or remote idempotency claims. */
export function createIpagBoletoAdapter({ apiId, apiKey, environment = 'sandbox', callbackUrl: callbackValue, liveEnabled = false, fetchImpl = fetch, timeoutMs = 15000 } = {}) {
  if (!Object.hasOwn(ORIGINS, environment) || typeof fetchImpl !== 'function' || !Number.isInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > 15000 || typeof liveEnabled !== 'boolean' || typeof apiId !== 'string' || !/^[\x21-\x39\x3b-\x7e]{1,256}$/.test(apiId) || typeof apiKey !== 'string' || !/^[\x21-\x7e]{8,1024}$/.test(apiKey)) throw failure('IPAG_BOLETO_INVALID_CONFIGURATION', 'Confira a configuração iPag da plataforma.', 422);
  const callback = callbackUrl(callbackValue);
  const configVersion = createHash('sha256').update(JSON.stringify([apiId, apiKey, environment, callback, liveEnabled])).digest('hex');
  return adapterState({ configured: true, environment, callback, liveEnabled, configVersion,
    async consult(input) {
      if (!isObject(input) || typeof input.reference !== 'string' || !/^[A-Za-z0-9_-]{1,16}$/.test(input.reference) || !Number.isSafeInteger(input.amountCents) || input.amountCents < 1 || input.amountCents > MAX_CENTS || !isDate(input.dueDate) || input.externalId !== undefined && input.externalId !== '' && !transactionId(input.externalId)) throw invalidInput();
      // Consultation is read-only, also in production. It never issues, captures,
      // cancels or retries a payment. A callback must finish inside iPag's 10s window.
      const query = input.externalId ? 'id=' + transactionId(input.externalId) : 'order_id=' + encodeURIComponent(input.reference);
      const controller = new AbortController(); let timer;
      const consultFailure = (code, status = 502) => failure(code, 'Não foi possível conferir este boleto no iPag. A emissão não será repetida.', status);
      const deadline = new Promise((_, reject) => { timer = setTimeout(() => { controller.abort(); reject(consultFailure('IPAG_BOLETO_CONSULT_TIMEOUT', 504)); }, Math.min(timeoutMs, 8000)); });
      try {
        return await Promise.race([(async () => {
          const response = await fetchImpl(`${ORIGINS[environment]}/service/consult?${query}`, {
            method: 'GET', headers: { Accept: 'application/json', 'Content-Type': 'application/json', Authorization: 'Basic ' + Buffer.from(apiId + ':' + apiKey).toString('base64'), 'x-api-version': '2', 'User-Agent': 'PiriTour/1.0' }, redirect: 'error', signal: controller.signal,
          });
          if ([401, 403].includes(response.status)) throw consultFailure('IPAG_BOLETO_AUTH_FAILED', 422);
          if (response.status === 404) throw consultFailure('IPAG_BOLETO_NOT_FOUND', 404);
          if (response.status === 429) throw consultFailure('IPAG_BOLETO_CONSULT_RATE_LIMITED', 503);
          if (response.status !== 200 || response.redirected) throw consultFailure('IPAG_BOLETO_CONSULT_FAILED');
          const raw = await readJson(response), attributes = raw?.attributes;
          const result = normalizedResult(raw, input, environment);
          if (input.externalId && result.externalId !== input.externalId) throw consultFailure('IPAG_BOLETO_CONSULT_MISMATCH', 409);
          const statusCode = attributes?.status?.code;
          if (!Number.isInteger(statusCode) || statusCode < 1 || statusCode > 99) throw consultFailure('IPAG_BOLETO_CONSULT_INVALID_RESPONSE');
          const amount = attributes.captured_amount;
          if (amount !== undefined && (typeof amount !== 'number' || !Number.isFinite(amount) || amount < 0 || amount > MAX_CENTS / 100 || Math.abs(amount * 100 - Math.round(amount * 100)) > 0.00001)) throw consultFailure('IPAG_BOLETO_CONSULT_INVALID_RESPONSE');
          const capturedAmountCents = amount === undefined ? 0 : Math.round(amount * 100);
          let status = ({ 1: 'pending', 2: 'pending', 3: 'cancelled', 7: 'failed', 9: 'disputed', 10: 'disputed' })[statusCode] || 'requires_review';
          // Status 8 alone never settles a different/partial amount.
          if (statusCode === 8 && capturedAmountCents === input.amountCents) status = 'paid';
          const timestamp = attributes.updated_at;
          const validTimestamp = typeof timestamp === 'string' && /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(timestamp) && Number.isFinite(Date.parse(timestamp.replace(' ', 'T') + 'Z')) && new Date(timestamp.replace(' ', 'T') + 'Z').toISOString().slice(0, 19) === timestamp.replace(' ', 'T');
          return { ...result, status, statusCode, capturedAmountCents, paymentConfirmed: environment === 'production' && status === 'paid', providerUpdatedAt: validTimestamp ? timestamp : '' };
        })(), deadline]);
      } catch (error) {
        if (knownErrors.has(error) && /^IPAG_BOLETO_(?:AUTH_FAILED|NOT_FOUND|CONSULT_)/.test(error.code)) throw error;
        throw consultFailure('IPAG_BOLETO_CONSULT_FAILED');
      } finally { clearTimeout(timer); controller.abort(); }
    },
    async emit(input) {
      if (!callback) throw failure('IPAG_BOLETO_CALLBACK_NOT_CONFIGURED', 'Configure e homologue o endereço de callback iPag antes de emitir boletos.', 503);
      if (environment === 'production' && !liveEnabled) throw failure('IPAG_BOLETO_PRODUCTION_DISABLED', 'A emissão de boletos em produção ainda não foi habilitada.', 503);
      const body = requestBody(input, callback);
      const expected = { reference: body.order_id, amountCents: input.amountCents, dueDate: body.payment.boleto.due_date };
      const controller = new AbortController();
      let timer;
      const timeout = failure('IPAG_BOLETO_TIMEOUT', 'A emissão precisa de conferência no iPag antes de uma nova tentativa.', 504, true);
      const deadline = new Promise((_, reject) => { timer = setTimeout(() => { controller.abort(); reject(timeout); }, timeoutMs); });
      try {
        const request = async () => {
          const response = await fetchImpl(`${ORIGINS[environment]}/service/payment`, {
            method: 'POST', headers: { Accept: 'application/json', 'Content-Type': 'application/json', Authorization: 'Basic ' + Buffer.from(apiId + ':' + apiKey).toString('base64'), 'x-api-version': '2', 'User-Agent': 'PiriTour/1.0' },
            body: JSON.stringify(body), redirect: 'error', signal: controller.signal,
          });
          if (response.redirected) throw invalidResponse();
          if ([401, 403].includes(response.status)) throw failure('IPAG_BOLETO_AUTH_FAILED', 'O iPag não autorizou a emissão do boleto.', 422);
          if (response.status === 406) throw failure('IPAG_BOLETO_REJECTED', 'O iPag rejeitou os dados do boleto. Confira o cadastro e a habilitação do método.', 422);
          if (response.status !== 200) throw failure('IPAG_BOLETO_CONNECTION_FAILED', 'A emissão precisa de conferência no iPag antes de uma nova tentativa.', 502, true);
          return normalizedResult(await readJson(response), expected, environment);
        };
        return await Promise.race([request(), deadline]);
      } catch (error) {
        if (knownErrors.has(error)) throw error;
        if (error?.name === 'AbortError' || error?.name === 'TimeoutError') throw timeout;
        throw failure('IPAG_BOLETO_CONNECTION_FAILED', 'A emissão precisa de conferência no iPag antes de uma nova tentativa.', 502, true);
      } finally { clearTimeout(timer); controller.abort(); }
    },
  });
}

export function createConfiguredIpagBoletoAdapter({ env = process.env, demo = false, fetchImpl = fetch } = {}) {
  const environment = ['sandbox', 'production'].includes(env.PIRIA_IPAG_BILLING_ENVIRONMENT) ? env.PIRIA_IPAG_BILLING_ENVIRONMENT : 'sandbox';
  const validEnvironment = env.PIRIA_IPAG_BILLING_ENVIRONMENT === undefined || ['sandbox', 'production'].includes(env.PIRIA_IPAG_BILLING_ENVIRONMENT);
  const liveEnabled = env.PIRIA_IPAG_BOLETO_LIVE_ENABLED === 'true';
  if (!demo && validEnvironment && env.PIRIA_IPAG_BILLING_API_ID && env.PIRIA_IPAG_BILLING_API_KEY) {
    try {
      return createIpagBoletoAdapter({ apiId: env.PIRIA_IPAG_BILLING_API_ID, apiKey: env.PIRIA_IPAG_BILLING_API_KEY, environment, callbackUrl: env.PIRIA_IPAG_BOLETO_CALLBACK_URL, liveEnabled, fetchImpl });
    } catch { /* Configuration status must never expose credentials or validation details. */ }
  }
  return adapterState({ configured: false, environment, callback: '', liveEnabled: false, configVersion: 'unconfigured', async emit() { throw failure('IPAG_BOLETO_NOT_CONFIGURED', 'Configure a conta iPag da plataforma antes de emitir boletos.', 503); }, async consult() { throw failure('IPAG_BOLETO_NOT_CONFIGURED', 'Configure a conta iPag da plataforma antes de consultar boletos.', 503); } });
}
