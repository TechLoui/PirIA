import { mkdir, readdir, unlink } from 'node:fs/promises';
import path from 'node:path';
import { createFirestoreWhatsAppAuth } from './whatsapp-firestore-auth.js';

const personalJid = jid => typeof jid === 'string' && /^\d+(?::\d+)?@(s\.whatsapp\.net|lid)$/.test(jid);
const failure = (message, code, status = 503) => Object.assign(new Error(message), { code, status });
const errorCode = error => Number(error?.output?.statusCode || error?.statusCode || 0);
const phoneFromPN = jid => typeof jid === 'string' ? jid.match(/^([1-9]\d{9,14})(?::\d+)?@s\.whatsapp\.net$/)?.[1] || null : null;

async function trustedSenderPhone(key, socket) {
  const direct = phoneFromPN(key?.remoteJid);
  if (direct) return direct;
  if (!key?.remoteJid?.endsWith('@lid')) return null;
  const alternate = phoneFromPN(key.remoteJidAlt);
  if (alternate) return alternate;
  try {
    // Baileys' reverse lookup reads its local mapping cache/auth store only.
    const mapping = socket.signalRepository?.lidMapping;
    if (typeof mapping?.getPNForLID !== 'function') return null;
    return phoneFromPN(await mapping.getPNForLID(key.remoteJid));
  } catch { return null; }
}

function messageText(message) {
  let content = message;
  for (let depth = 0; content && depth < 5; depth++) {
    if (content.protocolMessage || content.reactionMessage) return '';
    if (typeof content.conversation === 'string') return content.conversation;
    if (typeof content.extendedTextMessage?.text === 'string') return content.extendedTextMessage.text;
    const nested = content.ephemeralMessage || content.viewOnceMessage || content.viewOnceMessageV2 || content.documentWithCaptionMessage;
    if (!nested) return '';
    content = nested.message;
  }
  return '';
}

/** One account: Firestore auth in production, legacy multi-file auth only in local JSON mode. */
export function createWhatsApp({ authDir, onMessage = async () => {}, env = process.env }, overrides = {}) {
  if (typeof authDir !== 'string' || !path.isAbsolute(authDir) || path.resolve(authDir) === path.parse(authDir).root) {
    throw new Error('Configure um diretório absoluto e exclusivo para a sessão do WhatsApp.');
  }
  const timers = overrides.timers || globalThis;
  const now = overrides.now || Date.now;
  const loadSdk = overrides.loadSdk || (async () => {
    const [baileys, pino] = await Promise.all([import('@whiskeysockets/baileys'), import('pino')]);
    return { baileys, logger: pino.default({ level: 'silent' }) };
  });
  const qrToDataURL = overrides.qrToDataURL || (async value => (await import('qrcode')).default.toDataURL(value, { width: 320, margin: 2, errorCorrectionLevel: 'M' }));
  const provider = env.AGENTE_STORE || 'firestore';
  if (!['firestore', 'json'].includes(provider) || provider === 'json' && env.NODE_ENV === 'production') throw failure('A sessão WhatsApp em produção exige Firestore; JSON é permitido somente em desenvolvimento explícito.', 'AGENTE_WHATSAPP_AUTH_INVALID_PROVIDER');
  const remoteAuth = provider === 'firestore';
  const authFactory = overrides.createFirestoreAuth || createFirestoreWhatsAppAuth;
  let authPersistence = null, authFailure = null;
  let socket = null, pending = null, generation = 0, enabled = false, retries = 0, retryTimer = null;
  let state = { status: 'disconnected', qrDataUrl: null, phone: null, lastError: null };
  let qrValidUntil = 0, qrRevision = 0, saveTail = Promise.resolve(), cleanupTail = Promise.resolve(), commandTail = Promise.resolve();
  const seen = new Map();
  const live = (id, current) => enabled && generation === id && socket === current;
  const getStatus = () => ({ ...state, qrDataUrl: state.status === 'qr' && now() < qrValidUntil ? state.qrDataUrl : null });

  function failAuth(error) {
    if (authFailure) return;
    authFailure = failure('Não foi possível confirmar a sessão do WhatsApp. Os envios estão bloqueados até reconectar com o armazenamento disponível.', error?.code?.startsWith('AGENTE_WHATSAPP_AUTH_') ? error.code : 'AGENTE_WHATSAPP_AUTH_UNAVAILABLE');
    enabled = false; generation++; qrRevision++;
    if (retryTimer) timers.clearTimeout(retryTimer);
    retryTimer = null;
    const current = socket; socket = null;
    state = { status: 'disconnected', qrDataUrl: null, phone: null, lastError: authFailure.message };
    current?.end?.(authFailure);
  }

  async function durableAuth() {
    await saveTail;
    if (authFailure) throw authFailure;
    try { await authPersistence?.flush?.(); } catch (error) { failAuth(error); throw authFailure; }
  }

  async function getRemoteAuth(baileys, legacyDir = authDir) {
    if (!authPersistence) authPersistence = await authFactory({ env, legacyDir, baileys, ...overrides.firestoreAuthOptions, onError: failAuth });
    return authPersistence;
  }

  function clearCredentials() {
    const operation = cleanupTail.then(async () => {
      await saveTail;
      if (remoteAuth) {
        const auth = await getRemoteAuth(undefined, null);
        await auth.clear();
        await auth.close();
        authPersistence = null; authFailure = null;
        return;
      }
      // Delete files only inside the fixed authDir, never follow nested directories.
      for (const entry of await readdir(authDir, { withFileTypes: true }).catch(() => [])) {
        if (entry.isFile() && entry.name.endsWith('.json')) await unlink(path.join(authDir, entry.name));
      }
    });
    cleanupTail = operation.catch(() => {});
    return operation;
  }

  async function start(id) {
    const { baileys, logger } = await loadSdk();
    if (!enabled || generation !== id) return;
    let persistence;
    if (remoteAuth) persistence = await getRemoteAuth(baileys);
    else { await mkdir(authDir, { recursive: true, mode: 0o700 }); persistence = await baileys.useMultiFileAuthState(authDir); }
    const { state: auth, saveCreds } = persistence;
    if (!enabled || generation !== id) return;
    const fetchVersion = baileys.fetchLatestWaWebVersion || baileys.fetchLatestBaileysVersion;
    const resolved = await fetchVersion({ signal: AbortSignal.timeout(10_000) });
    if (!enabled || generation !== id) return;
    if (!Array.isArray(resolved?.version) || resolved.version.length !== 3) throw failure('Não foi possível obter a versão do WhatsApp. Tente conectar novamente.', 'whatsapp_version_unavailable');
    const current = baileys.default({
      version: resolved.version,
      logger,
      browser: baileys.Browsers.ubuntu('Chrome'),
      auth: { creds: auth.creds, keys: baileys.makeCacheableSignalKeyStore(auth.keys, logger) },
      markOnlineOnConnect: false,
      syncFullHistory: false,
      shouldSyncHistoryMessage: () => false,
      shouldIgnoreJid: jid => !personalJid(jid),
      connectTimeoutMs: 20_000,
      defaultQueryTimeoutMs: 20_000,
      qrTimeout: 60_000,
      printQRInTerminal: false,
      getMessage: async () => undefined,
    });
    socket = current;
    current.ev.on('creds.update', () => {
      if (!live(id, current)) return;
      saveTail = saveTail.then(() => saveCreds()).catch(failAuth);
    });
    current.ev.on('connection.update', update => {
      void handleConnection(update, id, current, baileys).catch(() => {
        if (live(id, current)) state.lastError = 'Não foi possível atualizar a conexão. Tente conectar novamente.';
      });
    });
    current.ev.on('messages.upsert', ({ type, messages }) => {
      if (!live(id, current) || type !== 'notify') return;
      for (const message of messages || []) {
        const jid = message.key?.remoteJid, messageId = message.key?.id;
        if (!messageId || message.key?.fromMe || !personalJid(jid) || message.key?.participant) continue;
        const text = messageText(message.message).trim();
        if (!text || text.length > 16_000) continue;
        const key = `${jid}:${messageId}`;
        if (seen.has(key)) continue;
        seen.set(key, now());
        while (seen.size > 2_000) seen.delete(seen.keys().next().value);
        Promise.resolve().then(async () => {
          if (!live(id, current)) return;
          await durableAuth();
          const phone = await trustedSenderPhone(message.key, current);
          if (live(id, current)) return onMessage({ id: messageId, jid, phone, text, name: String(message.pushName || '').slice(0, 100) });
        }).catch(() => {
          if (live(id, current)) state.lastError = 'Uma mensagem não pôde ser processada. Confira a conversa no painel.';
        });
      }
    });
  }

  async function handleConnection(update, id, current, baileys) {
    if (!live(id, current)) return;
    if (update.qr) {
      const revision = ++qrRevision;
      const qr = await qrToDataURL(update.qr);
      if (!live(id, current) || qrRevision !== revision) return;
      qrValidUntil = now() + 60_000;
      state = { status: 'qr', qrDataUrl: qr, phone: null, lastError: null };
    }
    if (update.connection === 'open') {
      await durableAuth();
      if (!live(id, current)) return;
      qrRevision++;
      retries = 0;
      state = { status: 'connected', qrDataUrl: null, phone: String(current.user?.id || '').split('@')[0].split(':')[0] || null, lastError: null };
    }
    if (update.connection !== 'close') return;
    qrRevision++;
    const code = errorCode(update.lastDisconnect?.error);
    socket = null;
    state.qrDataUrl = null;
    const terminal = [baileys.DisconnectReason?.loggedOut || 401, baileys.DisconnectReason?.connectionReplaced || 440, baileys.DisconnectReason?.badSession || 500].includes(code);
    if (terminal || retries >= 5) {
      enabled = false;
      state = { status: 'disconnected', qrDataUrl: null, phone: null, lastError: terminal ? 'Sessão encerrada. Conecte novamente pelo QR Code.' : 'Não foi possível reconectar após cinco tentativas. Conecte novamente pelo painel.' };
      if (code === (baileys.DisconnectReason?.loggedOut || 401)) await clearCredentials();
      return;
    }
    retries++;
    state.status = 'connecting';
    state.lastError = 'Conexão interrompida. Tentando reconectar.';
    const delay = code === (baileys.DisconnectReason?.restartRequired || 515) ? 300 : Math.min(30_000, 1_000 * 2 ** (retries - 1));
    retryTimer = timers.setTimeout(() => {
      retryTimer = null;
      if (enabled && generation === id) runStart(id);
    }, delay);
    retryTimer?.unref?.();
  }

  function runStart(id) {
    pending = start(id).catch(error => {
      if (error.code?.startsWith('AGENTE_WHATSAPP_AUTH_')) { failAuth(error); return; }
      if (generation !== id) return;
      enabled = false;
      state = { status: 'disconnected', qrDataUrl: null, phone: null, lastError: 'Não foi possível iniciar o WhatsApp. Confira a conexão e tente novamente.' };
    }).finally(() => { pending = null; });
    return pending;
  }

  async function connect() {
    await cleanupTail;
    if (enabled && (socket || pending || retryTimer)) { await pending; return getStatus(); }
    if (authFailure) { await authPersistence?.close?.().catch(() => {}); authPersistence = null; authFailure = null; }
    enabled = true;
    retries = 0;
    state = { status: 'connecting', qrDataUrl: null, phone: null, lastError: null };
    await runStart(++generation);
    return getStatus();
  }

  async function stop({ logout }) {
    enabled = false;
    generation++;
    qrRevision++;
    if (retryTimer) timers.clearTimeout(retryTimer);
    retryTimer = null;
    const current = socket;
    socket = null;
    state = { status: 'disconnected', qrDataUrl: null, phone: null, lastError: null };
    if (logout && current) await current.logout().catch(() => {});
    current?.end?.(new Error('Sessão encerrada pelo painel.'));
    await pending;
    if (logout) await clearCredentials();
    else if (remoteAuth && authPersistence) { try { await durableAuth(); } finally { await authPersistence.close(); authPersistence = null; } }
    return getStatus();
  }

  async function send(jid, { text, imageUrl, imageBuffer, caption } = {}) {
    if (!personalJid(jid)) throw failure('Destinatário inválido. Use uma conversa individual.', 'invalid_whatsapp_recipient', 422);
    await durableAuth();
    if (state.status !== 'connected' || !socket) throw failure('Conecte o WhatsApp pelo QR Code antes de enviar.', 'whatsapp_disconnected');
    let body;
    if (imageBuffer || imageUrl) {
      if (imageBuffer && (!Buffer.isBuffer(imageBuffer) || imageBuffer.length > 10 * 1024 * 1024)) throw failure('Imagem inválida.', 'invalid_whatsapp_image', 422);
      if (imageUrl) {
        let url;
        try { url = new URL(imageUrl); } catch { throw failure('URL da imagem inválida.', 'invalid_whatsapp_image', 422); }
        if (url.protocol !== 'https:') throw failure('A imagem precisa usar HTTPS.', 'invalid_whatsapp_image', 422);
      }
      body = { image: imageBuffer || { url: imageUrl }, caption: String(caption || text || '').slice(0, 4_000) };
    } else {
      if (typeof text !== 'string' || !text.trim() || text.length > 16_000) throw failure('Mensagem inválida.', 'invalid_whatsapp_message', 422);
      body = { text };
    }
    const result = await socket.sendMessage(jid, body);
    await durableAuth();
    if (!result?.key?.id) throw failure('O WhatsApp não confirmou o envio.', 'whatsapp_send_unconfirmed');
    return { id: result.key.id, sent: true };
  }

  async function setTyping(jid, active = true) {
    if (!personalJid(jid) || typeof active !== 'boolean' || state.status !== 'connected' || !socket) return false;
    const current = socket;
    try {
      await durableAuth();
      if (socket !== current || state.status !== 'connected') return false;
      if (active) {
        // Connection opens as unavailable; announce an active session before chatstate.
        await current.sendPresenceUpdate('available');
        if (socket !== current || state.status !== 'connected') return false;
      }
      await current.sendPresenceUpdate(active ? 'composing' : 'paused', jid);
      return socket === current && state.status === 'connected';
    } catch { return false; }
  }

  const command = action => {
    const operation = commandTail.then(action);
    commandTail = operation.catch(() => {});
    return operation;
  };
  return { connect: () => command(connect), disconnect: () => command(() => stop({ logout: true })), close: () => command(() => stop({ logout: false })), send, setTyping, getStatus };
}
