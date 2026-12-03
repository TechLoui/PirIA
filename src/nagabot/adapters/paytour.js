const ORIGIN = 'https://api.paytour.com.br/v2';
const TIMEOUT_MS = 12_000;
const MAX_RESPONSE_BYTES = 256 * 1024;

class PaytourCheckError extends Error {
  constructor(code, message, status = 502) { super(message); this.name = 'PaytourCheckError'; this.code = code; this.status = status; }
}
const invalid = () => new PaytourCheckError('PAYTOUR_INVALID_CONFIGURATION', 'Confira as credenciais de aplicativo e o identificador da loja Paytour.', 422);
const invalidResponse = () => new PaytourCheckError('PAYTOUR_INVALID_RESPONSE', 'O Paytour retornou uma resposta inválida para o teste.');
const id = value => typeof value === 'string' && /^[1-9]\d{0,17}$/.test(value);
const token = value => typeof value === 'string' && /^[A-Za-z0-9._~+/=-]{8,8192}$/.test(value);

async function readJson(response) {
  if (response.status === 401) throw new PaytourCheckError('PAYTOUR_AUTH_FAILED', 'O Paytour não autorizou esta credencial.', 422);
  if (response.status === 403) throw new PaytourCheckError('PAYTOUR_SCOPE_DENIED', 'A aplicação Paytour não tem acesso à operação solicitada.', 422);
  if (response.status === 429) throw new PaytourCheckError('PAYTOUR_RATE_LIMITED', 'O limite de consultas Paytour foi atingido. Aguarde antes de testar.', 503);
  if (response.status !== 200 || response.redirected === true) throw new PaytourCheckError('PAYTOUR_CONNECTION_FAILED', 'Não foi possível validar a conexão com o Paytour.');
  const type = response.headers.get('content-type') || '', length = response.headers.get('content-length');
  if (!/^application\/json(?:\s*;|$)/i.test(type) || length !== null && (!/^\d+$/.test(length) || Number(length) > MAX_RESPONSE_BYTES) || !response.body?.getReader) throw invalidResponse();
  const reader = response.body.getReader(), chunks = []; let size = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read(); if (done) break;
      size += value.byteLength; if (size > MAX_RESPONSE_BYTES) throw invalidResponse();
      chunks.push(Buffer.from(value));
    }
  } finally { reader.releaseLock(); }
  try { return JSON.parse(Buffer.concat(chunks,size).toString('utf8')); } catch { throw invalidResponse(); }
}

/**
 * Explicit connection test only. Login is an authentication POST; the second
 * request reads a single minimal catalogue page. No orders or payments exist
 * in this adapter. https://admin.paytour.com.br/apiv2doc
 */
export function createPaytourAdapter({ fetchImpl = fetch, timeoutMs = TIMEOUT_MS } = {}) {
  if (typeof fetchImpl !== 'function' || !Number.isInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > TIMEOUT_MS) throw new TypeError('Transporte Paytour inválido.');
  return Object.freeze({
    salesReady: false,
    async test({ tenantId, kind, provider, environment, credentials } = {}) {
      const { appKey, appSecret, storeId } = credentials || {};
      if (typeof tenantId !== 'string' || !/^[A-Za-z0-9_-]{1,128}$/.test(tenantId) || kind !== 'pms' || provider !== 'paytour' || environment !== 'production' ||
          typeof appKey !== 'string' || !/^[\x21-\x39\x3b-\x7e]{1,1024}$/.test(appKey) || typeof appSecret !== 'string' || !/^[\x21-\x7e]{1,2048}$/.test(appSecret) || !id(storeId)) throw invalid();
      const controller = new AbortController(); let timer;
      const timedOut = new PaytourCheckError('PAYTOUR_TIMEOUT', 'O Paytour demorou para responder. Tente novamente.', 504);
      const deadline = new Promise((_, reject) => { timer = setTimeout(() => { controller.abort(); reject(timedOut); }, timeoutMs); });
      try {
        return await Promise.race([(async () => {
          const login = await fetchImpl(ORIGIN + '/lojas/login?grant_type=application', { method: 'POST', headers: { Accept: 'application/json', Authorization: 'Basic ' + Buffer.from(appKey + ':' + appSecret).toString('base64'), 'User-Agent': 'PirIA/1.0' }, redirect: 'error', signal: controller.signal });
          const session = await readJson(login);
          if (!token(session?.access_token) || typeof session?.token_type !== 'string' || session.token_type.toLowerCase() !== 'bearer' || !id(String(session?.loja?.id || ''))) throw invalidResponse();
          if (String(session.loja.id) !== storeId || session.aplicativo?.loja_id !== undefined && String(session.aplicativo.loja_id) !== storeId) throw new PaytourCheckError('PAYTOUR_STORE_MISMATCH', 'A credencial Paytour não pertence à loja informada.', 422);
          const response = await fetchImpl(ORIGIN + '/passeios?pagina=1&quantidade=1&minimalResponse=1', { method: 'GET', headers: { Accept: 'application/json', Authorization: 'Bearer ' + session.access_token, 'User-Agent': 'PirIA/1.0' }, redirect: 'error', signal: controller.signal });
          const catalogue = await readJson(response);
          if (!catalogue || !Array.isArray(catalogue.itens) || catalogue.itens.length > 100 || catalogue.itens.some(item => !item || typeof item !== 'object' || !id(String(item.id || '')))) throw invalidResponse();
          if (catalogue.itens.some(item => item.loja_id !== undefined && String(item.loja_id) !== storeId)) throw new PaytourCheckError('PAYTOUR_STORE_MISMATCH', 'A consulta Paytour não corresponde à loja configurada.', 422);
          return { verified: true, capabilities: ['authenticate', 'catalog_read'], homologated: false };
        })(), deadline]);
      } catch (error) {
        if (error instanceof PaytourCheckError) throw error;
        if (error?.name === 'AbortError' || error?.name === 'TimeoutError') throw timedOut;
        throw new PaytourCheckError('PAYTOUR_CONNECTION_FAILED', 'Não foi possível validar a conexão com o Paytour.');
      } finally { clearTimeout(timer); controller.abort(); }
    }
  });
}
