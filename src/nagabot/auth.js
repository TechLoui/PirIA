import { createHash, randomBytes } from 'node:crypto';
import { panelPublicBase } from './panel-address.js';

const invalid = () => Object.assign(new Error('E-mail ou senha incorretos, ou acesso não liberado.'), { status: 401, code: 'AUTH_INVALID' });
const unavailable = () => Object.assign(new Error('Não foi possível verificar o acesso. Tente novamente.'), { status: 503, code: 'AUTH_UNAVAILABLE' });
const denied = () => Object.assign(new Error('Seu acesso está suspenso ou ainda não foi liberado.'), { status: 403, code: 'ACCESS_DENIED' });
const hash = value => createHash('sha256').update(value).digest('hex');
const invalidAuth = error => /^(?:auth\/)?(?:argument-error|invalid-session-cookie|session-cookie-expired|session-cookie-revoked|id-token-revoked|id-token-expired|invalid-id-token|user-disabled|user-not-found)$/.test(error.code || '');

/** First access only: never updates an existing account or resets a password. */
export function createTenantAccessIdentityAdapter({ firebaseAuth, demo = false, now = Date.now, timeoutMs = 15000 } = {}) {
  const accounts = new Map();
  const fault = (code, message, status = 503, requestMayHaveSucceeded = false) => Object.assign(new Error(message), { code, status, requestMayHaveSucceeded });
  const identity = ({ uid, email }) => {
    if (typeof uid !== 'string' || !/^[A-Za-z0-9_-]{1,128}$/.test(uid) || typeof email !== 'string' || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw fault('access_identity_invalid', 'Confira a identidade do acesso.', 422);
    return { uid, email: email.toLowerCase() };
  };
  const safe = user => ({ found: true, uid: user.uid, email: String(user.email || '').toLowerCase(), disabled: Boolean(user.disabled), createdAt: Number.isFinite(Date.parse(user.metadata?.creationTime || user.createdAt || '')) ? new Date(user.metadata?.creationTime || user.createdAt).toISOString() : '' });
  const deadline = async (work, uncertain = false) => {
    let timer;
    try { return await Promise.race([Promise.resolve().then(work), new Promise((_, reject) => { timer = setTimeout(() => reject(fault('access_identity_unavailable', 'Não foi possível confirmar a criação do acesso. Verifique o estado antes de tentar novamente.', 503, uncertain)), timeoutMs); })]); }
    finally { clearTimeout(timer); }
  };
  const configured = demo || Boolean(firebaseAuth?.getUser && firebaseAuth?.getUserByEmail && firebaseAuth?.createUser);
  const requireProvider = () => { if (!configured) throw fault('access_identity_not_configured', 'A criação de acessos ainda não está configurada.'); };
  return {
    configured, demo,
    async inspect(input) {
      requireProvider(); const { uid, email } = identity(input);
      if (demo) { const user = accounts.get(uid); return user ? safe(user) : [...accounts.values()].some(value => value.email === email) ? { found: false, conflict: true } : { found: false, conflict: false }; }
      try {
        return await deadline(async () => {
          try { return safe(await firebaseAuth.getUser(uid)); } catch (error) { if (error.code !== 'auth/user-not-found') throw error; }
          try { await firebaseAuth.getUserByEmail(email); return { found: false, conflict: true }; } catch (error) { if (error.code !== 'auth/user-not-found') throw error; }
          return { found: false, conflict: false };
        });
      } catch { throw fault('access_identity_unavailable', 'Não foi possível conferir o acesso neste momento.'); }
    },
    async create(input) {
      requireProvider(); const { uid, email } = identity(input), { password, name } = input;
      if (typeof password !== 'string' || password.length < 8 || password.length > 128 || Buffer.byteLength(password) > 256 || /[\x00-\x1f\x7f]/.test(password) || typeof name !== 'string' || !name.trim() || name.length > 120) throw fault('access_identity_rejected', 'Confira a senha e o nome do responsável.', 422);
      if (demo) {
        if (accounts.has(uid) || [...accounts.values()].some(value => value.email === email)) throw fault('access_identity_conflict', 'Este e-mail já tem uma conta. Entre com ela e solicite o vínculo à equipe.', 409);
        const user = { uid, email, disabled: false, createdAt: new Date(now()).toISOString() }; accounts.set(uid, user); return { ...safe(user), created: true };
      }
      try {
        const user = await deadline(() => firebaseAuth.createUser({ uid, email, password, displayName: name.trim(), emailVerified: false, disabled: false }), true);
        const result = safe(user);
        if (result.uid !== uid || result.email !== email || result.disabled || !result.createdAt) throw fault('access_identity_unavailable', 'A criação do acesso precisa de conferência.', 503, true);
        return { ...result, created: true };
      } catch (error) {
        if (['auth/email-already-exists','auth/uid-already-exists'].includes(error.code)) throw fault('access_identity_conflict', 'Este e-mail já tem uma conta. Entre com ela e solicite o vínculo à equipe.', 409);
        if (['auth/invalid-email','auth/invalid-password','auth/invalid-display-name','auth/invalid-uid'].includes(error.code)) throw fault('access_identity_rejected', 'O provedor recusou os dados de acesso. Confira o cadastro com a equipe.', 422);
        throw fault('access_identity_unavailable', 'Não foi possível confirmar a criação do acesso. Verifique o estado antes de tentar novamente.', 503, true);
      }
    },
  };
}

export function createNagabotAuth({ repository, firebaseAuth, env = {}, publicUrl, demo = false, fetchImpl = fetch, now = Date.now }) {
  const url = panelPublicBase(publicUrl), secure = url.protocol === 'https:', ttlMs = 8 * 60 * 60 * 1000;
  if (demo && (env.NODE_ENV === 'production' || !['localhost', '127.0.0.1', '[::1]'].includes(url.hostname))) throw new Error('Demonstração permitida apenas localmente.');
  if (!demo && (!firebaseAuth || !env.NAGABOT_FIREBASE_WEB_API_KEY || !env.NAGABOT_FIREBASE_PROJECT_ID)) throw new Error('Configure Firebase Auth próprio para habilitar usuários reais.');
  if (env.NODE_ENV === 'production' && !secure) throw new Error('Produção exige HTTPS.');
  const cookieName = secure ? '__Host-nagabot_session' : 'nagabot_session';
  const sessions = new Map();
  const bootstrapUids = new Set(String(env.NAGABOT_SUPERADMIN_UIDS || '').split(',').map(x => x.trim()).filter(Boolean));
  const cookieValue = req => {
    const entries = String(req.headers.cookie || '').split(';').map(s => s.trim()).filter(s => s.startsWith(cookieName + '='));
    if (entries.length !== 1) return null;
    const value = entries[0].slice(cookieName.length + 1);
    return value && value.length <= 4096 && /^[A-Za-z0-9_.-]+$/.test(value) ? value : null;
  };
  const setCookie = (res, value, maxAge = ttlMs) => res.cookie(cookieName, value, { httpOnly: true, secure, sameSite: 'strict', path: '/', maxAge });
  const profile = async (uid, email, bootstrap = false) => {
    let user = await repository.getUser(uid);
    if (!user && bootstrap && bootstrapUids.has(uid)) {
      user = { uid, email, platformRole: 'superadmin', memberships: {}, status: 'active', createdAt: new Date(now()).toISOString() };
      await repository.putUser(uid, user);
      await repository.appendAudit({ action: 'superadmin.bootstrap', actorUid: uid });
    }
    if (!user || user.status !== 'active') throw denied();
    return user;
  };
  const verifyClaims = (claims, session) => {
    const projectId = env.NAGABOT_FIREBASE_PROJECT_ID, uid = claims?.uid || claims?.sub;
    if (!uid || claims.sub !== uid || claims.aud !== projectId || claims.iss !== `https://${session ? 'session.firebase.google.com' : 'securetoken.google.com'}/${projectId}` || !Number.isFinite(claims.exp) || claims.exp * 1000 <= now()) throw invalid();
    return uid;
  };
  return {
    demo,
    accessIdentity: createTenantAccessIdentityAdapter({ firebaseAuth, demo, now }),
    async assertUserExists(uid, email) {
      if (demo) return;
      if (typeof uid !== 'string' || !/^[A-Za-z0-9_-]{1,128}$/.test(uid)) throw Object.assign(new Error('UID inválido.'), { status: 422, code: 'invalid_uid' });
      let user; try { user = await firebaseAuth.getUser(uid); } catch (error) { if (error.code === 'auth/user-not-found') throw Object.assign(new Error('Cadastre este usuário no Firebase Authentication próprio antes de liberar o acesso.'), { status: 422, code: 'firebase_user_missing' }); throw unavailable(); }
      if (user.disabled || typeof email !== 'string' || email.trim().toLowerCase() !== user.email?.toLowerCase()) throw Object.assign(new Error('O UID e e-mail devem corresponder a uma conta Firebase ativa.'), { status: 422, code: 'firebase_user_mismatch' });
    },
    async verify(req) {
      const value = cookieValue(req); if (!value) return null;
      if (demo) { const s = sessions.get(hash(value)); if (!s || s.expiresAt <= now()) { sessions.delete(hash(value)); return null; } return profile(s.uid); }
      try { const claims = await firebaseAuth.verifySessionCookie(value, true); const uid = verifyClaims(claims, true); if (await repository.isSessionRevoked(hash(value))) return null; return await profile(uid); }
      catch (error) { if (invalidAuth(error) || error.code === 'AUTH_INVALID') return null; if (error.code === 'ACCESS_DENIED') throw error; throw unavailable(); }
    },
    async demoLogin(_req, res) {
      if (!demo) throw Object.assign(new Error('Demonstração desabilitada.'), { status: 404, code: 'DEMO_DISABLED' });
      const uid = 'nagabot-demo-admin';
      if (!await repository.getUser(uid)) await repository.putUser(uid, { uid, email: 'demonstracao@nagabot.local', platformRole: 'superadmin', status: 'active', memberships: {} });
      for (const [key, value] of sessions) if (value.expiresAt <= now()) sessions.delete(key);
      if (sessions.size >= 200) throw Object.assign(new Error('Aguarde uma sessão expirar.'), { status: 429, code: 'SESSION_LIMIT' });
      const token = randomBytes(32).toString('base64url'); sessions.set(hash(token), { uid, expiresAt: now() + ttlMs }); setCookie(res, token);
      return profile(uid);
    },
    async login(req, res) {
      if (demo) throw Object.assign(new Error('Use o botão de demonstração local.'), { status: 409, code: 'DEMO_MODE' });
      const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '', password = req.body?.password;
      if (req.body) delete req.body.password;
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || typeof password !== 'string' || !password || Buffer.byteLength(password) > 256) throw invalid();
      let response;
      try { response = await fetchImpl('https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=' + encodeURIComponent(env.NAGABOT_FIREBASE_WEB_API_KEY), { method: 'POST', redirect: 'error', signal: AbortSignal.timeout(15000), headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password, returnSecureToken: true }) }); } catch { throw unavailable(); }
      if (!response.ok) { if (response.status >= 500 || response.status === 429) throw unavailable(); throw invalid(); }
      let raw, payload;
      try { raw = await response.text(); if (Buffer.byteLength(raw) > 65536) throw new Error(); payload = JSON.parse(raw); } catch { throw unavailable(); }
      const idToken = payload.idToken, localId = payload.localId; delete payload.idToken; delete payload.refreshToken;
      if (typeof idToken !== 'string' || !idToken || typeof localId !== 'string') throw invalid();
      let claims;
      try { claims = await firebaseAuth.verifyIdToken(idToken, true); } catch (error) { if (invalidAuth(error)) throw invalid(); throw unavailable(); }
      const uid = verifyClaims(claims, false);
      if (uid !== localId || claims.email?.toLowerCase() !== email || !Number.isFinite(claims.auth_time) || claims.auth_time * 1000 > now() + 30000 || now() - claims.auth_time * 1000 > 300000) throw invalid();
      const user = await profile(uid, email, true);
      let value; try { value = await firebaseAuth.createSessionCookie(idToken, { expiresIn: ttlMs }); } catch { throw unavailable(); }
      if (typeof value !== 'string' || !/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(value) || value.length > 4096) throw unavailable();
      setCookie(res, value); return user;
    },
    async logout(req, res) {
      const value = cookieValue(req);
      if (demo && value) sessions.delete(hash(value));
      // Revoke only this session, including after restart; no account-wide logout.
      if (!demo && value) { try { const claims = await firebaseAuth.verifySessionCookie(value, true); verifyClaims(claims, true); await repository.revokeSession(hash(value), new Date(claims.exp * 1000).toISOString()); } catch (error) { if (!invalidAuth(error) && error.code !== 'AUTH_INVALID') throw unavailable(); } }
      setCookie(res, '', 0);
    },
  };
}
