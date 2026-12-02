import { config } from "./config.js";
import { logBankEvent } from "./bank-log.js";

/**
 * Cliente e.Rede (Rede/Itaú) — API v2 com OAuth 2.0 (Bearer).
 * O MESMO recurso /v2/transactions atende cartão (crédito) e PIX.
 *
 * SEGURANÇA / PCI:
 *  - Os dados do cartão só transitam em memória e seguem direto para a Rede
 *    via HTTPS. Eles NUNCA são gravados em disco, log ou banco.
 *  - Em produção o servidor DEVE rodar atrás de HTTPS.
 *  - Considere habilitar 3DS (autenticação) para reduzir chargebacks.
 */

class RedeError extends Error {
  constructor(message, returnCode, payload) {
    super(message);
    this.name = "RedeError";
    this.returnCode = returnCode;
    this.payload = payload;
  }
}

const parseJsonSafe = async (response) => {
  const text = await response.text();
  try {
    return text ? JSON.parse(text) : {};
  } catch {
    return { raw: text };
  }
};

/* ---- Simulação (PAYMENT_SIMULATE=true): finge aprovação sem chamar a Rede ---- */
const SIM_QR =
  "00020126580014br.gov.bcb.pix0136simulacao-casa-zanotto@pix5204000053039865802BR5911CasaZanotto6011PIRENOPOLIS62070503***6304SIMU";
const simPix = new Map(); // tid -> { amountCents, reference } (PIX simulado)

/* ===================== OAuth 2.0 (client_credentials) =====================
   Um único access_token (Bearer) é usado em todas as chamadas (cartão e PIX).
   Ele é temporário; renovamos automaticamente com 60s de folga.            */
let accessToken = { value: "", expiresAt: 0 };

export const getAccessToken = async () => {
  const { clientId, clientSecret, oauthUrl } = config.rede;
  if (!clientId || !clientSecret || !oauthUrl) {
    throw new RedeError("Credenciais da Rede (clientId/clientSecret/oauthUrl) não configuradas.", "config");
  }

  const now = Date.now();
  if (accessToken.value && accessToken.expiresAt > now + 60_000) return accessToken.value;

  const basic = Buffer.from(`${clientId}:${clientSecret}`, "utf8").toString("base64");
  const response = await fetch(oauthUrl, {
    method: "POST",
    headers: { Authorization: `Basic ${basic}`, "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "client_credentials" }),
    signal: AbortSignal.timeout(25_000), redirect: "error"
  });
  const data = await parseJsonSafe(response);

  if (!response.ok || !data.access_token || !data.expires_in) {
    logBankEvent('rede', 'oauth', { http: response.status, code: data.error });
    throw new RedeError(data.error_description || "Falha na autenticação OAuth da Rede.", data.error || String(response.status));
  }

  accessToken = { value: data.access_token, expiresAt: now + Number(data.expires_in) * 1000 };
  return accessToken.value;
};

/** Monta os headers com o Bearer (gera/renova o token sob demanda). */
const authHeaders = async (extra = {}) => ({
  Authorization: `Bearer ${await getAccessToken()}`,
  Accept: "application/json",
  ...extra
});

/* ============================ CARTÃO (crédito) ============================ */

/**
 * PRÉ-AUTORIZA um pagamento de crédito (capture=false): apenas reserva o limite,
 * sem cobrar. A cobrança só acontece na captura (depois da reserva criada).
 *
 * Retornos:
 *  - { ok:true, tid, ... }                -> aprovado (returnCode 00)
 *  - { needs3DS:true, threeDSUrl, tid }   -> exige autenticação 3DS (220)
 *  - lança RedeError                      -> recusado/erro
 */
export const authorize = async ({ amountCents, reference, installments = 1, card }) => {
  if (config.rede.simulate) {
    const tid = "SIMC" + Date.now();
    logBankEvent('rede', 'card_authorize', { status: 'SIMULATED', code: '00' });
    return { ok: true, tid, nsu: "SIMNSU", authorizationCode: "SIM123", reference, returnCode: "00", installments, amountCents };
  }

  const requestBody = {
    capture: false, // pré-autorização (recomendado para reservas)
    kind: "credit",
    reference,
    amount: amountCents,
    installments,
    cardHolderName: card.holderName,
    cardNumber: card.number,
    expirationMonth: card.expirationMonth,
    expirationYear: card.expirationYear,
    securityCode: card.securityCode
  };
  // Só envia softDescriptor se habilitado (senão a Rede recusa com returnCode 63).
  if (config.rede.sendSoftDescriptor && config.rede.softDescriptor) {
    requestBody.softDescriptor = config.rede.softDescriptor;
  }

  const response = await fetch(config.rede.transactionsUrl, {
    method: "POST",
    headers: await authHeaders({ "Content-Type": "application/json" }),
    body: JSON.stringify(requestBody),
    signal: AbortSignal.timeout(25_000), redirect: "error"
  });
  const data = await parseJsonSafe(response);

  // 220 = exige autenticação 3DS (a resposta traz a URL de autenticação).
  if (data.returnCode === "220") {
    const threeDSUrl = data.threeDSecure?.url || data.authentication?.url || data.url || data.urls?.[0]?.href;
    return { needs3DS: true, threeDSUrl, tid: data.tid, reference: data.reference };
  }

  const approved = response.ok && data.returnCode === "00";
  if (!approved) {
    logBankEvent('rede', 'card_authorize', { http: response.status, code: data.returnCode });
    throw new RedeError(data.returnMessage || "Pagamento não autorizado pela operadora.", data.returnCode, data);
  }

  return {
    ok: true,
    tid: data.tid,
    nsu: data.nsu,
    authorizationCode: data.authorizationCode,
    reference: data.reference,
    returnCode: data.returnCode,
    installments,
    amountCents
  };
};

/** CAPTURA uma pré-autorização (PUT) — só aqui o cliente é efetivamente cobrado. */
export const capture = async ({ tid, amountCents }) => {
  if (config.rede.simulate) {
    logBankEvent('rede', 'card_capture', { status: 'SIMULATED', code: '00' });
    return { returnCode: "00", simulated: true };
  }
  const response = await fetch(`${config.rede.transactionsUrl}/${tid}`, {
    method: "PUT",
    headers: await authHeaders({ "Content-Type": "application/json" }),
    body: JSON.stringify({ amount: amountCents }),
    signal: AbortSignal.timeout(25_000), redirect: "error"
  });
  const data = await parseJsonSafe(response);
  if (!(response.ok && data.returnCode === "00")) {
    logBankEvent('rede', 'card_capture', { http: response.status, code: data.returnCode }, 'error');
    throw new RedeError(data.returnMessage || "Falha ao capturar o pagamento.", data.returnCode, data);
  }
  return data;
};

/**
 * CANCELA / ESTORNA uma transação. Para uma pré-autorização (não capturada),
 * libera o limite sem o cliente ser cobrado. returnCode 359 = cancelado.
 */
export const refund = async (tid, amountCents) => {
  if (config.rede.simulate) {
    logBankEvent('rede', 'card_refund', { status: 'SIMULATED', code: '00' });
    return { returnCode: "00", simulated: true };
  }
  const response = await fetch(`${config.rede.transactionsUrl}/${tid}/refunds`, {
    method: "POST",
    headers: await authHeaders({ "Content-Type": "application/json" }),
    body: JSON.stringify({ amount: amountCents }),
    signal: AbortSignal.timeout(25_000), redirect: "error"
  });
  const data = await parseJsonSafe(response);
  const ok = response.ok && (data.returnCode === "00" || data.returnCode === "359");
  if (!ok) {
    logBankEvent('rede', 'card_refund', { http: response.status, code: data.returnCode }, 'error');
    throw new RedeError(data.returnMessage || "Falha ao cancelar o pagamento.", data.returnCode, data);
  }
  return data;
};

/* ================================== PIX ================================== */

/**
 * Cria uma cobrança PIX (kind:"pix") e retorna o QR Code (copia-e-cola + imagem).
 * `expiresAt` é um Date (no máx. 15 dias à frente, conforme a Rede).
 */
export const createPix = async ({ amountCents, reference, expiresAt }) => {
  if (config.rede.simulate) {
    const tid = "SIMP" + Date.now();
    simPix.set(tid, { amountCents, reference });
    logBankEvent('rede', 'pix_create', { status: 'SIMULATED', code: '00' });
    return { tid, reference, returnCode: "00", qrCode: SIM_QR, qrImage: "", expiration: expiresAt.toISOString().slice(0, 19), amountCents };
  }

  const requestBody = {
    kind: "pix",
    reference,
    amount: amountCents,
    qrCode: { dateTimeExpiration: expiresAt.toISOString().slice(0, 19) }
  };

  const response = await fetch(config.rede.transactionsUrl, {
    method: "POST",
    headers: await authHeaders({ "Content-Type": "application/json" }),
    body: JSON.stringify(requestBody),
    signal: AbortSignal.timeout(25_000), redirect: "error"
  });
  const data = await parseJsonSafe(response);

  if (!response.ok || data.returnCode !== "00" || !data.tid) {
    logBankEvent('rede', 'pix_create', { http: response.status, code: data.returnCode });
    throw new RedeError(data.returnMessage || "Não foi possível gerar o PIX.", data.returnCode, data);
  }

  const qr = data.qrCodeResponse || {};
  return {
    tid: data.tid,
    reference: data.reference,
    returnCode: data.returnCode,
    qrCode: qr.qrCodeData || "", // copia-e-cola (EMV)
    qrImage: qr.qrCodeImage || "", // imagem base64 (PNG)
    expiration: qr.dateTimeExpiration || null,
    amountCents
  };
};

/** Consulta uma transação pelo TID (Bearer). Usado para confirmar o PIX. */
export const getPixTransaction = async (tid) => {
  if (config.rede.simulate) {
    const s = simPix.get(tid) || {};
    return { status: "Approved", amount: s.amountCents, reference: s.reference, tid, simulated: true };
  }
  const response = await fetch(`${config.rede.transactionsUrl}/${tid}`, {
    method: "GET",
    headers: await authHeaders(),
    signal: AbortSignal.timeout(25_000), redirect: "error"
  });
  const data = await parseJsonSafe(response);
  const st = data?.qrCodeResponse?.status || data?.authorization?.status || data?.status;
  const rc = data?.qrCodeResponse?.returnCode || data?.returnCode;
  logBankEvent('rede', 'pix_status', { http: response.status, status: st, code: rc }, response.ok ? 'log' : 'warn');
  if (!response.ok) {
    throw new RedeError(data.returnMessage || data?.qrCodeResponse?.returnMessage || "Falha ao consultar a transação PIX.", rc, data);
  }
  return data;
};

/**
 * Normaliza o status do PIX. Na API v2 o status vem DENTRO de qrCodeResponse
 * (ex.: { qrCodeResponse: { status: "Pending" | "Approved" | "Canceled" } }).
 * Cobre também authorization.status e o topo, por segurança.
 */
export const pixStatusOf = (tx) =>
  String(tx?.qrCodeResponse?.status || tx?.authorization?.status || tx?.status || "").trim();
/**
 * Bloco de dados do PIX (amount/reference/tid).
 * Não-pago: vem em qrCodeResponse. PAGO: vem em authorization (sem qrCodeResponse).
 */
export const pixData = (tx) => tx?.authorization || tx?.qrCodeResponse || tx || {};

export { RedeError };
