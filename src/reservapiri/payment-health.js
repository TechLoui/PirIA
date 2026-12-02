import https from 'node:https';
import fs from 'node:fs';
import tls from 'node:tls';
import { X509Certificate, createPrivateKey, randomBytes } from 'node:crypto';

const messages = {
  bank_timeout: 'O banco não respondeu no prazo. Tente novamente mais tarde.',
  bank_connection_failed: 'Não foi possível acessar o banco. Tente novamente mais tarde.',
  bank_tls_failed: 'Não foi possível validar a conexão segura com o banco.',
  bank_authentication_failed: 'O banco não aceitou a autenticação. Confira as credenciais no servidor.',
  bank_access_denied: 'O banco recusou o acesso. Confira as permissões da integração.',
  bank_response_invalid: 'O banco retornou uma resposta incompatível.',
  bank_service_unavailable: 'O serviço do banco está indisponível. Tente novamente mais tarde.',
  bank_operation_failed: 'Não foi possível concluir a operação no banco. A equipe deve conferir o resultado.',
  card_authorization_failed: 'A operadora não confirmou a autorização do cartão.',
  itau_payment_mismatch: 'O valor ou identificador informado pelo banco não corresponde à reserva.',
  itau_receipt_mismatch: 'O recebimento Pix ainda não corresponde ao total da reserva.',
  itau_charge_mismatch: 'O Itaú retornou uma cobrança incompatível. Confira no banco.',
  card_capture_canceled: 'Não foi possível concluir a cobrança; a autorização foi cancelada.',
  card_reconciliation_required: 'O resultado do pagamento precisa ser conferido pela equipe antes de uma nova tentativa.',
  card_requires_3ds: 'O cartão exige autenticação adicional; a autorização foi cancelada. Use Pix ou entre em contato com a central.',
  bank_certificate_invalid: 'O certificado e a chave do Itaú são inválidos ou não correspondem.',
  bank_certificate_expired: 'O certificado do Itaú está vencido ou ainda não é válido.',
  bank_configuration_invalid: 'A configuração dos endereços bancários é inválida. Confira o servidor.',
  bank_environment_mismatch: 'OAuth e transações da Rede apontam para ambientes diferentes. Confira os endereços no servidor.',
  bank_sandbox_environment: 'Os endereços apontam para sandbox: o acesso verificado é de teste, sem comprovar acesso de produção.',
  bank_not_configured: 'As credenciais necessárias ainda não estão configuradas no servidor.',
  bank_lookup_unconfirmed: 'A autenticação funcionou, mas o acesso de consulta Pix não foi confirmado.',
};
const makeError = (code, status = 502) => Object.assign(new Error(messages[code]), { code, status });
const paymentCodes = new Set(['card_authorization_failed', 'itau_payment_mismatch', 'itau_receipt_mismatch', 'itau_charge_mismatch', 'card_capture_canceled', 'card_reconciliation_required', 'card_requires_3ds']);
const issue = (code, at) => ({ code, message: messages[code], at, kind: paymentCodes.has(code) ? 'payment' : 'integration', severity: paymentCodes.has(code) || code === 'bank_sandbox_environment' ? 'warning' : 'error' });
const environmentFor = url => /sandbox/i.test(String(url || '')) ? 'sandbox' : 'production';
const httpStatus = value => Number.isInteger(value) && value >= 100 && value <= 599 ? value : undefined;
const isHttps = value => { try { const u = new URL(value); return u.protocol === 'https:' && !u.username && !u.password && !u.hash; } catch { return false; } };
const material = (b64, file) => b64 ? Buffer.from(b64, 'base64') : file ? fs.readFileSync(file) : null;

/** Deliberately separate from transaction clients: fresh OAuth and a GET only. No redirects. */
export function requestBankDiagnostic(url, { method = 'GET', headers = {}, body, cert, key, ca, signal, timeoutMs = 20_000 } = {}) {
  return new Promise((resolve, reject) => {
    if (!isHttps(url)) return reject(makeError('bank_configuration_invalid', 503));
    const req = https.request(new URL(url), { method, headers, cert, key, ca, signal, rejectUnauthorized: true }, res => {
      const chunks = []; let bytes = 0;
      res.on('data', chunk => {
        bytes += chunk.length;
        if (bytes > 128 * 1024) req.destroy(makeError('bank_response_invalid'));
        else chunks.push(chunk);
      });
      res.on('error', reject);
      res.on('end', () => {
        let data;
        try { data = JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch { data = null; }
        resolve({ status: res.statusCode, data });
      });
    });
    req.setTimeout(timeoutMs, () => req.destroy(makeError('bank_timeout', 504)));
    req.on('error', reject);
    if (body) req.write(body);
    req.end();
  });
}

function classify(error, operation) {
  if (Object.hasOwn(messages, error?.code)) return error.code;
  if (['ETIMEDOUT', 'ESOCKETTIMEDOUT', 'ABORT_ERR'].includes(error?.code) || ['AbortError', 'TimeoutError'].includes(error?.name)) return 'bank_timeout';
  if (['CERT_HAS_EXPIRED', 'ERR_TLS_CERT_ALTNAME_INVALID', 'UNABLE_TO_VERIFY_LEAF_SIGNATURE', 'UNABLE_TO_GET_ISSUER_CERT_LOCALLY', 'SELF_SIGNED_CERT_IN_CHAIN', 'DEPTH_ZERO_SELF_SIGNED_CERT', 'ERR_SSL_TLSV1_ALERT_UNKNOWN_CA'].includes(error?.code)) return 'bank_tls_failed';
  if (['ECONNREFUSED', 'ECONNRESET', 'ENOTFOUND', 'EAI_AGAIN', 'ENETUNREACH', 'EHOSTUNREACH'].includes(error?.code)) return 'bank_connection_failed';
  if (error?.status === 401 || error?.returnCode === 'invalid_client' || error?.returnCode === 'invalid_grant') return 'bank_authentication_failed';
  if (error?.status === 403) return 'bank_access_denied';
  if (typeof error?.status === 'number' && error.status >= 500) return 'bank_service_unavailable';
  if (operation === 'card_authorize' && error?.name === 'RedeError' && /^\d{2,3}$/.test(error.returnCode || '')) return 'card_authorization_failed';
  return 'bank_operation_failed';
}

/** In-memory diagnostics, never token/response storage. GET/state are entirely offline. */
export function createPaymentHealth({ config, env = process.env, now = Date.now, request = requestBankDiagnostic,
  validateCertificate, random = randomBytes, cooldownMs = 60_000, deadlineMs = 25_000 } = {}) {
  const results = new Map(), errors = new Map(), inflight = new Map(), started = new Map();
  const credentialSource = env.RAILWAY_ENVIRONMENT || env.RAILWAY_ENVIRONMENT_ID ? 'railway' : 'server';
  function configured(provider) {
    const c = provider === 'itau' ? config.itau : config.rede;
    return Boolean(c?.clientId && c.clientSecret && (provider !== 'itau' || c.pixKey && (c.certB64 || c.certPath) && (c.keyB64 || c.keyPath)));
  }
  function configurationIssue(provider) {
    const c = provider === 'itau' ? config.itau : config.rede;
    if (!isHttps(c?.oauthUrl) || !isHttps(provider === 'itau' ? c?.baseUrl : c?.transactionsUrl)) return 'bank_configuration_invalid';
    if (provider === 'rede' && environmentFor(c.oauthUrl) !== environmentFor(c.transactionsUrl)) return 'bank_environment_mismatch';
    return null;
  }
  const configurationValid = provider => configured(provider) && !configurationIssue(provider);
  function environment(provider) {
    const c = provider === 'itau' ? config.itau : config.rede;
    return environmentFor(c?.oauthUrl) === 'sandbox' || environmentFor(provider === 'itau' ? c?.baseUrl : c?.transactionsUrl) === 'sandbox' ? 'sandbox' : 'production';
  }
  function status(provider, { enabled = true, demo = false } = {}) {
    const last = results.get(provider);
    const configError = configurationIssue(provider);
    const lastError = errors.get(provider) || (configured(provider) && configError ? issue(configError, null) : !demo && environment(provider) === 'sandbox' ? issue('bank_sandbox_environment', null) : null);
    const verification = last ? { ...last, http: { ...last.http } } : { status: 'not_checked', checkedAt: null, code: null, message: 'Acesso bancário ainda não verificado.', scope: provider === 'itau' ? 'pix_lookup' : 'authentication', http: {} };
    if (inflight.has(provider)) verification.status = 'checking';
    const ready = configured(provider), valid = configurationValid(provider);
    return { credentialsPresent: ready, configurationValid: valid, credentialSource, environment: environment(provider),
      status: demo ? 'demo' : !ready ? 'not_configured' : !enabled ? 'disabled' : inflight.has(provider) ? 'checking' : lastError ? lastError.severity === 'warning' ? 'attention' : 'failed' : last?.status === 'verified' ? 'verified' : 'configured',
      verified: !demo && enabled && !inflight.has(provider) && lastError?.severity !== 'error' && last?.status === 'verified',
      lastCheckedAt: last?.checkedAt || null, lastError: lastError ? { ...lastError } : null, verification,
      notice: 'A verificação comprova autenticação/acesso; não homologa cobrança, captura ou reserva no Artax.' };
  }
  function failure(provider, original, { operation, mutation = false, cause } = {}) {
    const code = classify(original, operation), error = makeError(code, original?.status === 409 ? 409 : code === 'bank_timeout' ? 504 : 502);
    error.provider = provider;
    // These references remain internal to the payment engine for reconciliation, never diagnostics.
    if (typeof original?.paymentReference === 'string') error.paymentReference = original.paymentReference;
    if (typeof original?.paymentCanceled === 'boolean') error.paymentCanceled = original.paymentCanceled;
    if (typeof original?.outcomeUnknown === 'boolean') error.outcomeUnknown = original.outcomeUnknown;
    else if (mutation) error.outcomeUnknown = !original?.paymentCanceled;
    // A transaction may require reconciliation while its underlying connection also failed.
    // Preserve the payment outcome/code for the engine, and report only a known safe cause.
    const causeCode = cause ? classify(cause, operation) : null;
    const diagnosticCode = causeCode && causeCode !== 'bank_operation_failed' && !paymentCodes.has(causeCode) ? causeCode : code;
    errors.set(provider, issue(diagnosticCode, new Date(now()).toISOString()));
    return error;
  }
  function success(provider) { errors.delete(provider); }
  const checkHttp = response => {
    if (response.status === 401) throw makeError('bank_authentication_failed');
    if (response.status === 403) throw makeError('bank_access_denied');
    if (response.status >= 500) throw makeError('bank_service_unavailable');
  };
  async function probe(provider) {
    const checkedAt = new Date(now()).toISOString(), http = {}, scope = provider === 'itau' ? 'pix_lookup' : 'authentication';
    if (!configured(provider)) {
      const result = { status: 'not_configured', checkedAt, code: 'bank_not_configured', message: messages.bank_not_configured, scope, http };
      results.set(provider, result); errors.delete(provider); return;
    }
    const controller = new AbortController();
    let timer;
    const deadline = new Promise((_, reject) => { timer = setTimeout(() => { controller.abort(); reject(makeError('bank_timeout', 504)); }, deadlineMs); });
    try {
      await Promise.race([(async () => {
        const configError = configurationIssue(provider);
        if (configError) throw makeError(configError, 503);
        const c = provider === 'itau' ? config.itau : config.rede;
        let cert, key, ca;
        if (provider === 'itau') {
          try {
            cert = material(c.certB64, c.certPath); key = material(c.keyB64, c.keyPath);
            const extraCa = material(c.caB64, c.caPath);
            ca = extraCa ? [...tls.rootCertificates, extraCa.toString('utf8')] : undefined;
            if (validateCertificate) await validateCertificate({ cert, key, now: now() });
            else {
              const x509 = new X509Certificate(cert);
              if (!x509.checkPrivateKey(createPrivateKey(key))) throw makeError('bank_certificate_invalid', 503);
              if (Date.parse(x509.validFrom) > now() || Date.parse(x509.validTo) <= now()) throw makeError('bank_certificate_expired', 503);
            }
          } catch (error) { throw Object.hasOwn(messages, error?.code) ? error : makeError('bank_certificate_invalid', 503); }
        }
        const body = new URLSearchParams({ grant_type: 'client_credentials', ...(provider === 'itau' ? { client_id: c.clientId, client_secret: c.clientSecret } : {}) }).toString();
        const oauth = await request(c.oauthUrl, { method: 'POST', cert, key, ca, signal: controller.signal,
          headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json', 'Content-Length': Buffer.byteLength(body),
            ...(provider === 'rede' ? { Authorization: `Basic ${Buffer.from(`${c.clientId}:${c.clientSecret}`).toString('base64')}` } : {}) }, body });
        http.oauth = httpStatus(oauth.status); checkHttp(oauth);
        if (oauth.status !== 200 || typeof oauth.data?.access_token !== 'string' || !oauth.data.access_token) throw makeError('bank_response_invalid');
        if (controller.signal.aborted) throw makeError('bank_timeout');
        if (provider === 'itau') {
          const txid = `RPTST${random(12).toString('hex')}`;
          const lookup = await request(`${c.baseUrl.replace(/\/$/, '')}/cob/${txid}`, { cert, key, ca, signal: controller.signal, headers: {
            Authorization: `Bearer ${oauth.data.access_token}`, 'x-itau-apikey': c.clientId,
            'x-itau-correlationID': random(16).toString('hex'), 'x-itau-flowID': '1', Accept: 'application/json' } });
          http.lookup = httpStatus(lookup.status); checkHttp(lookup);
          if (lookup.status !== 404) throw makeError('bank_lookup_unconfirmed');
        }
      })(), deadline]);
      success(provider);
      results.set(provider, { status: 'verified', checkedAt, code: null, message: provider === 'itau' ? 'OAuth e acesso de consulta Pix verificados, sem criar cobrança.' : 'OAuth verificado, sem autorizar ou capturar cartão.', scope, http });
    } catch (original) {
      const error = failure(provider, original);
      results.set(provider, { status: 'failed', checkedAt, code: error.code, message: error.message, scope, http: { ...http } });
    } finally { clearTimeout(timer); controller.abort(); }
  }
  function check(provider = 'all') {
    if (!['itau', 'rede', 'all'].includes(provider)) throw Object.assign(new Error('Provedor de pagamento inválido.'), { code: 'invalid_payment_provider', status: 422 });
    const providers = provider === 'all' ? ['itau', 'rede'] : [provider];
    for (const name of providers) {
      if (!inflight.has(name) && started.has(name) && now() - started.get(name) < cooldownMs) {
        throw Object.assign(new Error('Aguarde um minuto antes de verificar este banco novamente.'), { code: 'payment_check_cooldown', status: 429 });
      }
    }
    return Promise.all(providers.map(name => {
      if (inflight.has(name)) return inflight.get(name);
      started.set(name, now());
      const pending = probe(name).finally(() => inflight.delete(name));
      inflight.set(name, pending); return pending;
    }));
  }
  return { status, check, failure, success };
}
