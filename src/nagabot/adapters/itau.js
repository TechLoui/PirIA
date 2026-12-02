import https from 'node:https';
import tls from 'node:tls';
import { randomBytes, randomUUID } from 'node:crypto';

const OAUTH_URL = 'https://sts.itau.com.br/api/oauth/token';
const PIX_ORIGIN = 'https://secure.api.itau';
const TIMEOUT_MS = 15_000;
const MAX_RESPONSE_BYTES = 64 * 1024;
const MAX_PEM_BYTES = 20_000;
const MESSAGES = Object.freeze({
  ITAU_INVALID_CONFIGURATION: 'Confira os dados e o ambiente da integração Itaú Pix.',
  ITAU_INVALID_CERTIFICATE: 'Confira o certificado e a chave privada da integração Itaú Pix.',
  ITAU_TIMEOUT: 'O Itaú demorou para responder. Tente novamente.',
  ITAU_AUTH_FAILED: 'O Itaú não autorizou a credencial desta integração.',
  ITAU_SCOPE_DENIED: 'O Itaú não autorizou a operação Pix desta integração. Confira as permissões.',
  ITAU_RATE_LIMITED: 'O limite de consultas do Itaú foi atingido. Aguarde antes de testar novamente.',
  ITAU_INVALID_RESPONSE: 'O Itaú retornou uma resposta inválida para o teste de conexão.',
  ITAU_CONNECTION_FAILED: 'Não foi possível validar a conexão com o Itaú.'
});

class ItauCheckError extends Error {
  constructor(code) {
    super(MESSAGES[code]);
    this.name = 'ItauCheckError';
    this.code = code;
    this.status = code === 'ITAU_TIMEOUT' ? 504 : code === 'ITAU_RATE_LIMITED' ? 503 :
      ['ITAU_INVALID_CONFIGURATION', 'ITAU_INVALID_CERTIFICATE', 'ITAU_AUTH_FAILED', 'ITAU_SCOPE_DENIED'].includes(code) ? 422 : 502;
  }
}

const failure = code => new ItauCheckError(code);
const safeText = (value, maximum) => typeof value === 'string' && value.length <= maximum && /^[\x21-\x7e]+$/.test(value);
const base64Body = value => {
  const compact = value.replace(/\r?\n/g, '');
  return /^[A-Za-z0-9+/]+={0,2}$/.test(compact) && compact.length % 4 === 0 && Buffer.from(compact, 'base64').toString('base64') === compact;
};
function certificatePem(value) {
  if (typeof value !== 'string' || Buffer.byteLength(value) > MAX_PEM_BYTES) return false;
  const blocks = [...value.trim().matchAll(/-----BEGIN CERTIFICATE-----\r?\n([A-Za-z0-9+/=\r\n]+)\r?\n-----END CERTIFICATE-----/g)];
  return blocks.length > 0 && blocks.every(block => base64Body(block[1])) &&
    value.trim().replace(/-----BEGIN CERTIFICATE-----\r?\n[A-Za-z0-9+/=\r\n]+\r?\n-----END CERTIFICATE-----/g, '').trim() === '';
}
function privateKeyPem(value) {
  if (typeof value !== 'string' || Buffer.byteLength(value) > MAX_PEM_BYTES) return false;
  const block = value.trim().match(/^-----BEGIN ((?:RSA |EC )?PRIVATE KEY)-----\r?\n([A-Za-z0-9+/=\r\n]+)\r?\n-----END \1-----$/);
  return Boolean(block && base64Body(block[2]));
}
function httpError(status) {
  return failure(status === 401 ? 'ITAU_AUTH_FAILED' : status === 403 ? 'ITAU_SCOPE_DENIED' :
    status === 429 ? 'ITAU_RATE_LIMITED' : 'ITAU_CONNECTION_FAILED');
}
function sanitized(error) {
  if (error instanceof ItauCheckError) return error;
  if (['AbortError', 'TimeoutError'].includes(error?.name)) return failure('ITAU_TIMEOUT');
  if (typeof error?.code === 'string' && /^(?:ERR_OSSL_|ERR_SSL_|ERR_CRYPTO_|ERR_TLS_|CERT_|DEPTH_ZERO_SELF_SIGNED_CERT|SELF_SIGNED_CERT_IN_CHAIN|UNABLE_TO_(?:GET_ISSUER_CERT|VERIFY_LEAF_SIGNATURE))/.test(error.code)) return failure('ITAU_INVALID_CERTIFICATE');
  return failure('ITAU_CONNECTION_FAILED');
}

/**
 * Read-only tenant-scoped diagnostic; no charge is created or changed.
 * OAuth/mTLS: https://devportal.itau.com.br/autenticacao-documentacao
 * Certificates: https://devportal.itau.com.br/como-obter-as-credenciais-e-gerar-o-certificado-dinamico
 * GET /cob/{txid} uses the inherited Pix Recebimentos/BACEN contract.
 * A random missing txid proves read access only; never payment homologation.
 */
export function createItauAdapter({ requestImpl = https.request, now = Date.now } = {}) {
  if (typeof requestImpl !== 'function' || typeof now !== 'function') throw new TypeError('O transporte da integração Itaú é inválido.');
  return Object.freeze({
    salesReady: false,
    async test({ tenantId, kind, provider, environment, credentials } = {}) {
      const config = {
        clientId: credentials?.clientId, clientSecret: credentials?.clientSecret, pixKey: credentials?.pixKey,
        certificatePem: credentials?.certificatePem, privateKeyPem: credentials?.privateKeyPem, caPem: credentials?.caPem
      };
      if (typeof tenantId !== 'string' || !/^[A-Za-z0-9_-]{1,128}$/.test(tenantId) || kind !== 'payments' || provider !== 'itau' || environment !== 'production' ||
          !safeText(config.clientId, 200) || !/^[A-Za-z0-9._~-]+$/.test(config.clientId) || !safeText(config.clientSecret, 2000) || !safeText(config.pixKey, 200)) throw failure('ITAU_INVALID_CONFIGURATION');
      if (!certificatePem(config.certificatePem) || !privateKeyPem(config.privateKeyPem) ||
          config.caPem !== undefined && config.caPem !== '' && !certificatePem(config.caPem)) throw failure('ITAU_INVALID_CERTIFICATE');

      const controller = new AbortController();
      const active = new Set();
      const deadlineAt = now() + TIMEOUT_MS;
      let timer;
      const deadline = new Promise((_, reject) => {
        timer = setTimeout(() => { reject(failure('ITAU_TIMEOUT')); controller.abort(); }, TIMEOUT_MS);
      });
      const transport = (url, { method, headers, body, readOAuthBody }) => new Promise((resolve, reject) => {
        if (controller.signal.aborted || now() >= deadlineAt) { reject(failure('ITAU_TIMEOUT')); return; }
        let request, response, settled = false;
        const finish = (error, value) => {
          if (settled) return;
          settled = true;
          if (error) { reject(error); response?.destroy?.(); request?.destroy?.(); }
          else resolve(value);
        };
        try {
          const target = new URL(url);
          request = requestImpl(target, {
            protocol: 'https:', port: 443, servername: target.hostname, method, headers,
            cert: config.certificatePem, key: config.privateKeyPem,
            ...(config.caPem ? { ca: [...tls.rootCertificates, config.caPem] } : {}),
            rejectUnauthorized: true, agent: false, signal: controller.signal
          }, incoming => {
            response = incoming;
            response.on('error', error => finish(error));
            response.on('aborted', () => finish(failure('ITAU_CONNECTION_FAILED')));
            const status = response.statusCode;
            if (!Number.isInteger(status) || readOAuthBody && status !== 200 || !readOAuthBody && ![200, 404].includes(status)) { finish(httpError(status)); return; }
            if (!readOAuthBody) {
              // Deliberately never read an existing/missing charge's body or PII.
              finish(null, { status }); response.destroy(); request?.destroy?.(); return;
            }
            const contentType = response.headers?.['content-type'];
            const contentLength = response.headers?.['content-length'];
            if (typeof contentType !== 'string' || !/^application\/json(?:\s*;|$)/i.test(contentType) ||
                contentLength !== undefined && (!/^\d+$/.test(String(contentLength)) || Number(contentLength) > MAX_RESPONSE_BYTES)) { finish(failure('ITAU_INVALID_RESPONSE')); return; }
            let size = 0;
            const chunks = [];
            response.on('data', chunk => {
              if (settled) return;
              const bytes = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
              size += bytes.length;
              if (size > MAX_RESPONSE_BYTES) { finish(failure('ITAU_INVALID_RESPONSE')); return; }
              chunks.push(bytes);
            });
            response.on('end', () => {
              if (settled) return;
              try {
                const data = JSON.parse(Buffer.concat(chunks, size).toString('utf8'));
                const token = data?.access_token;
                if (typeof token !== 'string' || token.length > 16_000 || !/^[A-Za-z0-9._~+/-]+={0,2}$/.test(token) ||
                    data.token_type !== undefined && (typeof data.token_type !== 'string' || data.token_type.toLowerCase() !== 'bearer')) throw failure('ITAU_INVALID_RESPONSE');
                finish(null, token);
              } catch { finish(failure('ITAU_INVALID_RESPONSE')); }
            });
          });
          active.add(request);
          request.on('error', error => finish(error));
          request.on('timeout', () => finish(failure('ITAU_TIMEOUT')));
          if (body) request.write(body);
          request.end();
        } catch (error) { finish(error); }
      });

      try {
        const run = async () => {
          const body = new URLSearchParams({ grant_type: 'client_credentials', client_id: config.clientId, client_secret: config.clientSecret }).toString();
          const token = await transport(OAUTH_URL, { method: 'POST', headers: {
            Accept: 'application/json', 'User-Agent': 'Nagabot/1.0', 'Content-Type': 'application/x-www-form-urlencoded', 'Content-Length': Buffer.byteLength(body)
          }, body, readOAuthBody: true });
          const txid = randomBytes(16).toString('hex');
          await transport(`${PIX_ORIGIN}/pix_recebimentos/v2/cob/${txid}`, { method: 'GET', headers: {
            Accept: 'application/json', 'User-Agent': 'Nagabot/1.0', Authorization: `Bearer ${token}`,
            'x-itau-apikey': config.clientId, 'x-itau-correlationID': randomUUID(), 'x-itau-flowID': '1'
          }, readOAuthBody: false });
          return { verified: true, capabilities: ['authenticate', 'pix_read'], homologated: false };
        };
        return await Promise.race([run(), deadline]);
      } catch (error) { throw sanitized(error); }
      finally {
        clearTimeout(timer);
        controller.abort();
        for (const request of active) { try { request.destroy(); } catch {} }
        active.clear();
      }
    }
  });
}
