import { randomBytes } from 'node:crypto';
import { config } from '../config.js';
import { createCob, getCob } from '../itau.js';
import { authorize, capture, refund } from '../rede.js';
import { validateOneCard } from '../validation.js';
import { createPaymentHealth } from './payment-health.js';

const failure = (message, code, status = 422) => Object.assign(new Error(message), { code, status });
const assertAmount = amount => {
  if (!Number.isSafeInteger(amount) || amount <= 0) throw failure('Valor de pagamento inválido.', 'invalid_payment_amount');
};
const centsFromDecimal = value => {
  if (typeof value !== 'string' || !/^\d+\.\d{2}$/.test(value)) return null;
  const amount = Number(value.replace('.', ''));
  return Number.isSafeInteger(amount) ? amount : null;
};

/** Live charges require the server env gate and bank credentials; demo never calls a bank. */
export function createPayments({ mode = 'demo' } = {}, overrides = {}) {
  if (!['demo', 'live'].includes(mode)) throw failure('Modo de pagamento inválido.', 'invalid_payments_mode');
  const cfg = overrides.config || config;
  const env = overrides.env || process.env;
  const now = overrides.now || Date.now;
  const bank = overrides.itau || { createCob, getCob };
  const cards = overrides.rede || { authorize, capture, refund };
  const qrToDataURL = overrides.qrToDataURL || (async value => (await import('qrcode')).default.toDataURL(value, { width: 360, margin: 2, errorCorrectionLevel: 'M' }));
  const demo = mode === 'demo';
  const configuredMode = () => env.AGENTE_PAYMENTS_MODE ?? env.RESERVAPIRI_PAYMENTS_MODE;
  const health = overrides.health || createPaymentHealth({ config: cfg, env, now, ...overrides.healthOptions });
  const callBank = async (provider, operation, fn, mutation = false) => {
    try { return await fn(); }
    catch (error) { throw health.failure(provider, error, { operation, mutation }); }
  };
  const bankFailure = (provider, error, operation, mutation = false, cause) => health.failure(provider, error, { operation, mutation, cause });

  function liveEnabled() {
    if (configuredMode() !== 'live') throw failure('Pagamentos reais não estão habilitados no servidor.', 'live_payments_disabled', 503);
    if (cfg.rede.simulate || env.PAYMENT_SIMULATE === 'true') throw failure('Desative PAYMENT_SIMULATE antes de habilitar pagamentos reais.', 'live_payment_simulation_conflict', 503);
  }

  function integrations() {
    const gate = configuredMode() === 'live' && !cfg.rede.simulate && env.PAYMENT_SIMULATE !== 'true';
    const itauReady = Boolean(cfg.itau.clientId && cfg.itau.clientSecret && cfg.itau.pixKey && (cfg.itau.certB64 || cfg.itau.certPath) && (cfg.itau.keyB64 || cfg.itau.keyPath));
    const cardReady = Boolean(cfg.rede.clientId && cfg.rede.clientSecret);
    return { mode,
      pix: { provider: demo ? 'demo' : 'itau', configured: demo || gate && itauReady, ...health.status('itau', { enabled: gate, demo }) },
      card: { provider: demo ? 'demo' : 'rede', configured: demo || gate && cardReady, ...health.status('rede', { enabled: gate, demo }) },
      liveEnabled: !demo && gate, maxInstallments: cfg.rede.maxInstallments };
  }

  async function checkIntegrations(provider = 'all') {
    if (demo) throw failure('A demonstração não realiza verificações bancárias externas.', 'demo_bank_check_disabled', 409);
    liveEnabled();
    await health.check(provider);
    return integrations();
  }

  async function createPix({ id, amountCents, description }) {
    assertAmount(amountCents);
    if (typeof id !== 'string' || !id.trim()) throw failure('Identificador da reserva inválido.', 'invalid_payment_reference');
    const expiresAt = new Date(now() + (demo ? 900 : cfg.itau.expiracao) * 1_000).toISOString();
    if (demo) {
      const txid = `DEMO${randomBytes(12).toString('hex')}`;
      const copyPaste = `AGENTE ZANOTTO DEMONSTRACAO - SEM VALOR BANCARIO - ${id} - ${amountCents} centavos`;
      return { provider: 'demo', txid, copyPaste, qrDataUrl: await qrToDataURL(copyPaste), expiresAt, status: 'pending', amountCents, simulated: true };
    }
    liveEnabled();
    if (!integrations().pix.configured) throw failure('Configure as credenciais e o certificado Pix Itaú no servidor.', 'itau_not_configured', 503);
    // Stable by payment reference, so a retry after a network timeout uses the same bank charge.
    const { createHash } = await import('node:crypto');
    const txid = `RP${createHash('sha256').update(id).digest('hex').slice(0, 28)}`;
    const result = await callBank('itau', 'pix_create', () => bank.createCob({ txid, amountCents, solicitacaoPagador: String(description || `Agente Zanotto ${id}`).slice(0, 140) }), true);
    if (result?.txid !== txid || typeof result.pixCopiaECola !== 'string' || !result.pixCopiaECola) throw bankFailure('itau', failure('O Itaú retornou uma cobrança incompatível. Confira no banco.', 'itau_charge_mismatch', 502), 'pix_create', true);
    health.success('itau');
    return { provider: 'itau', txid, copyPaste: result.pixCopiaECola, qrDataUrl: await qrToDataURL(result.pixCopiaECola), expiresAt, status: 'pending', amountCents };
  }

  async function checkPix(payment) {
    assertAmount(payment?.amountCents);
    if (typeof payment?.txid !== 'string' || !payment.txid) throw failure('Cobrança inválida.', 'invalid_payment_reference');
    if (demo) {
      if (payment.provider !== 'demo') throw failure('Cobrança incompatível com a demonstração.', 'payment_provider_mismatch');
      // Only an authenticated administrative demo action may transition to paid.
      return { ...payment, status: payment.status === 'paid' ? 'paid' : Date.parse(payment.expiresAt) <= now() ? 'expired' : 'pending' };
    }
    liveEnabled();
    if (payment.provider !== 'itau') throw failure('Cobrança incompatível com o Pix Itaú.', 'payment_provider_mismatch');
    const result = await callBank('itau', 'pix_status', () => bank.getCob(payment.txid));
    if (result?.txid !== payment.txid || centsFromDecimal(result.valor?.original) !== payment.amountCents) {
      throw bankFailure('itau', failure('O valor ou identificador informado pelo banco não corresponde à reserva.', 'itau_payment_mismatch', 409), 'pix_status');
    }
    const bankStatus = String(result.status || '').toUpperCase();
    let status = 'pending';
    if (bankStatus === 'CONCLUIDA') {
      const receipts = Array.isArray(result.pix) ? result.pix : [];
      const totalReceived = receipts.reduce((total, receipt) => {
        const amount = centsFromDecimal(receipt.valor);
        return total + (amount !== null && (!receipt.txid || receipt.txid === payment.txid) ? amount : 0);
      }, 0);
      if (totalReceived !== payment.amountCents) throw bankFailure('itau', failure('O recebimento Pix ainda não corresponde ao total da reserva.', 'itau_receipt_mismatch', 409), 'pix_status');
      status = 'paid';
    } else if (bankStatus.startsWith('REMOVIDA')) status = 'canceled';
    else if (Date.parse(payment.expiresAt) <= now()) status = 'expired';
    health.success('itau');
    return { ...payment, status, ...(status === 'paid' ? { confirmedAt: new Date(now()).toISOString() } : {}) };
  }

  async function payCard({ id, amountCents, installments = 1, card }) {
    if (demo) throw failure('Na demonstração, confirme o pagamento pelo painel administrativo, sem informar cartão.', 'demo_use_admin_confirmation', 409);
    liveEnabled();
    assertAmount(amountCents);
    if (typeof id !== 'string' || !id.trim()) throw failure('Identificador da reserva inválido.', 'invalid_payment_reference');
    if (!integrations().card.configured) throw failure('Configure as credenciais e.Rede no servidor.', 'rede_not_configured', 503);
    const validated = validateOneCard({ ...card, installments }, cfg.rede.maxInstallments);
    const authorization = await callBank('rede', 'card_authorize', () => cards.authorize({ amountCents, reference: id, installments: validated.installments, card: validated }), true);
    if (authorization?.needs3DS) {
      if (!authorization.tid) throw bankFailure('rede', failure('O cartão exige autenticação adicional e o resultado precisa ser conferido pela equipe.', 'card_reconciliation_required', 502), 'card_authorize', true);
      try { await cards.refund(authorization.tid, amountCents); }
      catch (cause) { throw bankFailure('rede', Object.assign(failure('Não foi possível confirmar o cancelamento da autenticação adicional. A equipe deve conferir a transação antes de uma nova tentativa.', 'card_reconciliation_required', 502), { paymentReference: authorization.tid }), 'card_refund', true, cause); }
      throw bankFailure('rede', Object.assign(failure('O cartão exige autenticação adicional; a autorização foi cancelada. Use Pix ou entre em contato com a central.', 'card_requires_3ds', 409), { paymentReference: authorization.tid, paymentCanceled: true }), 'card_authorize', true);
    }
    if (!authorization?.ok || !authorization.tid) throw bankFailure('rede', failure('A operadora não confirmou a autorização.', 'card_reconciliation_required', 502), 'card_authorize', true);
    try {
      await cards.capture({ tid: authorization.tid, amountCents });
    } catch (captureError) {
      let canceled = false, cause = captureError;
      try { await cards.refund(authorization.tid, amountCents); canceled = true; } catch (refundError) { cause = refundError; }
      throw bankFailure('rede', Object.assign(failure(canceled ? 'Não foi possível concluir a cobrança; a autorização foi cancelada.' : 'Não foi possível confirmar o resultado. Confira a transação antes de tentar novamente.', canceled ? 'card_capture_canceled' : 'card_reconciliation_required', 502), { paymentReference: authorization.tid, ...(canceled ? { paymentCanceled: true } : {}) }), 'card_capture', true, canceled ? undefined : cause);
    }
    health.success('rede');
    return { provider: 'rede', tid: authorization.tid, amountCents, installments: validated.installments, status: 'paid', confirmedAt: new Date(now()).toISOString() };
  }

  return { mode, createPix, checkPix, payCard, integrations, checkIntegrations };
}
