import { createHash, timingSafeEqual } from 'node:crypto';
import { acquireFirebaseAdmin, FIREBASE_PROJECT_ID } from './firebase-admin.js';

const digest = value => createHash('sha256').update(value).digest('hex');
const normalizeEmail = value => typeof value === 'string' ? value.trim().toLowerCase() : '';
const failure = () => Object.assign(new Error('Não foi possível verificar o acesso no Firebase. Tente novamente em instantes.'), { code: 'AGENTE_AUTH_UNAVAILABLE', status: 503 });
const unauthorized = () => Object.assign(new Error('E-mail ou senha incorretos.'), { code: 'AGENTE_AUTH_INVALID', status: 401 });
const invalidTokenCodes = new Set(['auth/argument-error', 'auth/invalid-session-cookie', 'auth/session-cookie-expired', 'auth/session-cookie-revoked', 'auth/id-token-revoked', 'auth/id-token-expired', 'auth/invalid-id-token', 'auth/user-disabled', 'auth/user-not-found']);
const equal = (left, right) => { const a = Buffer.from(typeof left === 'string' ? left : ''), b = Buffer.from(typeof right === 'string' ? right : ''); return a.length === b.length && timingSafeEqual(a, b); };

/** Firebase Auth is the credential authority. Passwords/ID tokens stay in memory. */
export function createAdminAuth({ env = process.env, publicUrl, adminToken, now = Date.now, ttlMs = 8 * 60 * 60 * 1000,
  firebaseAuth, db, adminFactory = acquireFirebaseAdmin, fetchImpl = fetch } = {}) {
  const email = normalizeEmail(env.AGENTE_ADMIN_EMAIL), allowedUid = env.AGENTE_ADMIN_UID || '';
  const apiKey = env.AGENTE_FIREBASE_WEB_API_KEY || env.FIREBASE_WEB_API_KEY || '';
  const configured = Boolean(email && apiKey);
  if ((email || apiKey || env.AGENTE_AUTH_PROVIDER === 'firebase') && (!configured || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !/^[A-Za-z0-9_-]{20,200}$/.test(apiKey))) throw new Error('Configure AGENTE_ADMIN_EMAIL e AGENTE_FIREBASE_WEB_API_KEY para o Firebase Auth.');
  if (env.NODE_ENV === 'production' && !configured) throw new Error('Configure o acesso administrativo Firebase antes de iniciar em produção.');
  if ((env.AGENTE_FIREBASE_PROJECT_ID || FIREBASE_PROJECT_ID) !== FIREBASE_PROJECT_ID || db?.projectId && db.projectId !== FIREBASE_PROJECT_ID || env.FIREBASE_AUTH_EMULATOR_HOST || env.FIRESTORE_EMULATOR_HOST) throw new Error('O login administrativo exige o projeto Firebase grupo-zanotto.');
  if (allowedUid && (typeof allowedUid !== 'string' || !/^[^\s\x00-\x1f]{1,128}$/.test(allowedUid))) throw new Error('AGENTE_ADMIN_UID inválido.');
  if (!Number.isSafeInteger(ttlMs) || ttlMs < 300000 || ttlMs > 14 * 86400000) throw new Error('A sessão Firebase deve durar de 5 minutos a 14 dias.');
  const secure = new URL(publicUrl).protocol === 'https:';
  if (env.NODE_ENV === 'production' && !secure) throw new Error('O painel administrativo de produção exige uma URL HTTPS.');
  const cookieName = secure ? '__Host-agente_session' : 'agente_session';
  let servicesPromise, closed = false, verifications = 0;
  let lastCheckedAt = null, lastError = null;
  const verifiedAccess = () => { lastCheckedAt = new Date(now()).toISOString(); lastError = null; };
  const unavailableAccess = () => { lastError = { code: 'FIREBASE_AUTH_UNAVAILABLE', message: 'Não foi possível validar o acesso ao Firebase. Confira a conexão e as permissões do servidor.', at: new Date(now()).toISOString() }; };
  const services = async () => {
    if (closed) throw failure();
    if (firebaseAuth && db) return { auth: firebaseAuth, db };
    servicesPromise ||= adminFactory({ env }).catch(() => { servicesPromise = undefined; throw failure(); });
    return servicesPromise;
  };
  const cookieValue = req => {
    const matches = String(req.headers.cookie || '').split(';').map(value => value.trim()).filter(value => value.startsWith(`${cookieName}=`));
    if (matches.length !== 1) return null;
    const value = matches[0].slice(cookieName.length + 1);
    return value.length <= 4096 && /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(value) ? value : null;
  };
  const cookie = (res, value, maxAge) => res.cookie(cookieName, value, { httpOnly: true, secure, sameSite: 'strict', path: '/', maxAge });
  const revocation = (database, value) => database.collection('agenteZanotto').doc('main').collection('authSessionRevocations').doc(digest(value));
  const authorizedClaims = (claims, session) => {
    const uid = claims?.uid || claims?.sub;
    const issuer = session ? `https://session.firebase.google.com/${FIREBASE_PROJECT_ID}` : `https://securetoken.google.com/${FIREBASE_PROJECT_ID}`;
    if (!uid || claims.sub !== uid || claims.aud !== FIREBASE_PROJECT_ID || claims.iss !== issuer || normalizeEmail(claims.email) !== email || allowedUid && uid !== allowedUid || !Number.isFinite(claims.exp) || claims.exp * 1000 <= now()) throw unauthorized();
    return { uid, email, role: 'admin' };
  };
  const verify = async req => {
    const value = cookieValue(req); if (!value) return null;
    try {
      const { auth, db: database } = await services();
      const claims = await auth.verifySessionCookie(value, true);
      const user = authorizedClaims(claims, true);
      if ((await revocation(database, value).get()).exists) return null;
      verifiedAccess();
      return { value, claims, user, database };
    } catch (error) {
      if (error.code === 'AGENTE_AUTH_INVALID' || invalidTokenCodes.has(error.code)) return null;
      unavailableAccess();
      throw failure();
    }
  };
  const publicUser = () => ({ email, role: 'admin' });
  return {
    configured, provider: configured ? 'firebase' : 'development-token',
    getStatus() { return { provider: configured ? 'firebase' : 'development-token', configured, status: !configured ? 'pending' : lastError ? 'failed' : lastCheckedAt ? 'verified' : 'not_checked', verified: Boolean(configured && lastCheckedAt && !lastError), lastCheckedAt, lastError: lastError ? { ...lastError } : null, scope: 'session_validation', label: 'Firebase Authentication' }; },
    async login(req, res) {
      const password = req.body?.password;
      if (req.body && typeof req.body === 'object') delete req.body.password;
      if (!configured) return res.status(503).json({ error: 'O login Firebase ainda não foi configurado.' });
      const candidateEmail = normalizeEmail(req.body?.email);
      if (candidateEmail !== email || typeof password !== 'string' || !password || Buffer.byteLength(password) > 256) return res.status(401).json({ error: 'E-mail ou senha incorretos.' });
      if (verifications >= 2) return res.status(429).json({ error: 'Aguarde um instante e tente novamente.' });
      verifications++;
      try {
        let response;
        try { response = await fetchImpl(`https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=${encodeURIComponent(apiKey)}`, {
          method: 'POST', redirect: 'error', signal: AbortSignal.timeout(15000), headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: candidateEmail, password, returnSecureToken: true }),
        }); } catch { throw failure(); }
        if (!response.ok) {
          if (response.status === 429) return res.status(429).json({ error: 'Aguarde um instante e tente novamente.' });
          if (response.status >= 500) throw failure();
          return res.status(401).json({ error: 'E-mail ou senha incorretos.' });
        }
        if (Number(response.headers?.get?.('content-length')) > 131072) throw failure();
        let payload;
        try { const text = await response.text(); if (Buffer.byteLength(text) > 131072) throw failure(); payload = JSON.parse(text); } catch { throw failure(); }
        const idToken = payload.idToken, localId = payload.localId;
        delete payload.idToken; delete payload.refreshToken;
        if (typeof idToken !== 'string' || !idToken || typeof localId !== 'string') throw failure();
        const { auth, db: database } = await services();
        let claims;
        try { claims = await auth.verifyIdToken(idToken, true); } catch (error) { if (invalidTokenCodes.has(error.code)) throw unauthorized(); throw failure(); }
        const user = authorizedClaims(claims, false);
        if (user.uid !== localId || !Number.isFinite(claims.auth_time) || claims.auth_time * 1000 > now() + 30000 || now() - claims.auth_time * 1000 > 300000) throw unauthorized();
        const value = await auth.createSessionCookie(idToken, { expiresIn: ttlMs });
        if (typeof value !== 'string' || value.length > 4096 || !/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(value)) throw failure();
        // Confirm the Firestore revocation boundary is reachable before issuing
        // the cookie. A fresh signed Firebase session must not already be revoked.
        if ((await revocation(database, value).get()).exists || closed) throw failure();
        verifiedAccess();
        cookie(res, value, ttlMs);
        return res.json({ authenticated: true, user: publicUser() });
      } catch (error) {
        if (error.code === 'AGENTE_AUTH_INVALID') return res.status(401).json({ error: 'E-mail ou senha incorretos.' });
        unavailableAccess();
        throw failure();
      } finally { verifications--; }
    },
    async status(req, res) {
      if (!configured || !await verify(req)) return res.status(401).json({ authenticated: false, error: 'Entre para acessar o painel.' });
      return res.json({ authenticated: true, user: publicUser() });
    },
    async logout(req, res) {
      try {
        if (configured) {
          const session = await verify(req);
          if (session) await revocation(session.database, session.value).set({ revokedAt: new Date(now()), expiresAt: new Date(session.claims.exp * 1000) });
        }
      } catch { throw failure(); }
      cookie(res, '', 0);
      return res.json({ authenticated: false });
    },
    async require(req, res, next) {
      if (configured && await verify(req)) return next();
      if (!configured && env.NODE_ENV !== 'production' && !closed && adminToken && equal(req.headers.authorization, `Bearer ${adminToken}`)) return next();
      return res.status(401).json({ error: configured ? 'Entre para acessar o painel.' : 'Informe o token de acesso do painel.' });
    },
    async close() { if (closed) return; closed = true; if (servicesPromise) { const resource = await servicesPromise.catch(() => null); await resource?.release?.(); } },
  };
}
