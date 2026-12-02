const ORIGINS = Object.freeze({
  sandbox: 'https://api-sandbox.asaas.com',
  production: 'https://api.asaas.com'
});
const TIMEOUT_MS = 15_000;
const MAX_RESPONSE_BYTES = 64 * 1024;

class AsaasCheckError extends Error {
  constructor(code, message, status = 502) {
    super(message);
    this.name = 'AsaasCheckError';
    this.code = code;
    this.status = status;
  }
}

const invalid = () => new AsaasCheckError('ASAAS_INVALID_CONFIGURATION', 'Confira o ambiente e a credencial da integração Asaas.', 422);
const invalidResponse = () => new AsaasCheckError('ASAAS_INVALID_RESPONSE', 'O Asaas retornou uma resposta inválida para o teste de conexão.');

async function readBalanceResponse(response) {
  const contentType = response.headers.get('content-type') || '';
  const length = response.headers.get('content-length');
  if (!/^application\/json(?:\s*;|$)/i.test(contentType) ||
      length !== null && (!/^\d+$/.test(length) || Number(length) > MAX_RESPONSE_BYTES) ||
      !response.body?.getReader) throw invalidResponse();
  const reader = response.body.getReader();
  const chunks = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > MAX_RESPONSE_BYTES) throw invalidResponse();
      chunks.push(Buffer.from(value));
    }
  } finally {
    reader.releaseLock();
  }
  let data;
  try { data = JSON.parse(Buffer.concat(chunks, size).toString('utf8')); }
  catch { throw invalidResponse(); }
  // Prove the response matches the read-only resource; never return its value.
  if (!data || typeof data !== 'object' || typeof data.balance !== 'number' || !Number.isFinite(data.balance)) throw invalidResponse();
}

/**
 * Read-only connection check, never a financial homologation or sale.
 * GET /v3/finance/balance: https://docs.asaas.com/reference/recuperar-saldo-da-conta
 * Auth/bases: https://docs.asaas.com/docs/autentica%C3%A7%C3%A3o-1
 */
export function createAsaasAdapter({ fetchImpl = fetch } = {}) {
  if (typeof fetchImpl !== 'function') throw new TypeError('O transporte da integração Asaas é inválido.');
  return Object.freeze({
    salesReady: false,
    async test({ tenantId, kind, provider, environment, credentials } = {}) {
      const apiKey = credentials?.apiKey;
      if (typeof tenantId !== 'string' || !/^[A-Za-z0-9_-]{1,128}$/.test(tenantId) ||
          kind !== 'payments' || provider !== 'asaas' || typeof environment !== 'string' || !Object.hasOwn(ORIGINS, environment) ||
          typeof apiKey !== 'string' || !/^[\x21-\x7e]{8,1024}$/.test(apiKey)) throw invalid();

      const controller = new AbortController();
      const timedOut = new AsaasCheckError('ASAAS_TIMEOUT', 'O Asaas demorou para responder. Tente novamente.', 504);
      let timer;
      const deadline = new Promise((_, reject) => {
        timer = setTimeout(() => { reject(timedOut); controller.abort(); }, TIMEOUT_MS);
      });
      try {
        const check = async () => {
          const response = await fetchImpl(`${ORIGINS[environment]}/v3/finance/balance`, {
            method: 'GET',
            headers: { Accept: 'application/json', 'User-Agent': 'Nagabot/1.0', access_token: apiKey },
            redirect: 'error',
            signal: controller.signal
          });
          if (response.status === 401 || response.status === 403) throw new AsaasCheckError('ASAAS_AUTH_FAILED', 'O Asaas não autorizou a credencial ou a consulta desta conta.', 422);
          if (response.status === 429) throw new AsaasCheckError('ASAAS_RATE_LIMITED', 'O limite de consultas do Asaas foi atingido. Aguarde antes de testar novamente.', 503);
          if (response.status !== 200 || response.redirected === true) throw new AsaasCheckError('ASAAS_CONNECTION_FAILED', 'Não foi possível validar a conexão com o Asaas.');
          await readBalanceResponse(response);
          return { verified: true, capabilities: ['authenticate'], homologated: false };
        };
        return await Promise.race([check(), deadline]);
      } catch (error) {
        if (error instanceof AsaasCheckError) throw error;
        if (error?.name === 'AbortError' || error?.name === 'TimeoutError') throw timedOut;
        // No upstream body, URL, request headers, cause or original error escapes.
        throw new AsaasCheckError('ASAAS_CONNECTION_FAILED', 'Não foi possível validar a conexão com o Asaas.');
      } finally {
        clearTimeout(timer);
        controller.abort();
      }
    }
  });
}
